import crypto from 'node:crypto';
import { getDb, addTimelineEvent } from './db.js';
import { getBrandConfig, type SupportedLanguage } from './brandConfig.js';
import {
  maskPii,
  isOptOutMessage,
  isAbusiveMessage,
  isDiscountOrRefundDemand,
  isOffTopicMessage,
} from './safety.js';
import {
  parseDayOffset,
  parseSlot,
  resolveValidDeliveryDate,
  type Slot,
} from './dates.js';
import { TmsClient, type TmsNdrEvent } from './tmsClient.js';
import { classifyWithLlm, guardOutgoingReply } from './llm.js';
import {
  buildGreeting,
  buildReminder,
  buildOptOutReply,
  buildPoliteCloseReply,
  buildNoPromiseReply,
  buildRedirectReply,
  buildConfirmReattempt,
  buildConfirmAddress,
  buildInvalidPincodeReply,
  buildConfirmPrepaid,
  buildConfirmRto,
  buildDoneReattempt,
  buildDoneAddress,
  buildDonePrepaid,
  buildDoneRto,
} from './templates.js';

export interface PendingAction {
  type: 'reattempt' | 'address_update' | 'prepaid' | 'rto';
  date?: string;
  dayOffset?: number;
  actualOffset?: number;
  wasSundayShifted?: boolean;
  slot?: Slot;
  line1?: string;
  landmark?: string;
  pincode?: string;
  city?: string;
  reason?: string;
  awaitingPincodeOnly?: boolean;
  rejectedPincodes?: string[];
}

export interface AgentReply {
  text: string;
}

export interface ConversationRow {
  id: string;
  awb: string;
  ndr_id: string | null;
  brand: string;
  reason_code: string;
  courier_remark: string | null;
  attempt_no: number;
  attempted_at: string | null;
  cod_amount: number;
  payment_mode: string;
  customer_name: string | null;
  customer_phone_masked: string | null;
  customer_city: string | null;
  customer_pincode: string | null;
  address_line1_masked: string | null;
  items_json: string;
  language: SupportedLanguage;
  status: string;
  stage: string;
  outcome_action: string | null;
  outcome_json: string | null;
  pending_json: string | null;
  reminder_sent: number;
  voice_attempted: number;
  opted_out: number;
  human_takeover: number;
  payment_link: string | null;
  tms_api_key_hash: string | null;
  source: string;
  pii_redactions_count: number;
  policy_blocks_count: number;
  llm_cost_inr: number;
  tokens_used: number;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

// Ephemeral in-memory key vault (never persisted raw to SQLite logs!) so eval/webhook keys work across turns
const conversationKeys = new Map<string, string>();

export function storeConversationTmsKey(conversationId: string, apiKey: string): void {
  if (apiKey) conversationKeys.set(conversationId, apiKey);
}

export function getConversationTmsKey(conversationId: string): string | undefined {
  return conversationKeys.get(conversationId);
}

function hashKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
}

export function detectLanguage(text: string, fallback: SupportedLanguage = 'en'): SupportedLanguage {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';

  const lower = text.toLowerCase();
  const hinglishScore = [
    /\b(haan|han|nahi|nahin|kal|parso|aaj|subah|dopahar|shaam|sham|bhaiya|bhai|chahiye|theek|thik|sahi|galat|karo|kardo|kar\s+do|bhej|bhejo|paas|ke\s+paas|ghar|pata|mera|aapka|hoon|hun|hai|tha|thi|kiya|nahi\s+tha|abhi|mat|band|dunga|lunga|pagal|bekaar|dimaag|baar|kyun|jeeta|kaun|pehle|toh|phir|wapas)\b/.test(lower),
    /\b(main|mujhe|mera|kya|nahi|chahiye|theek)\b/.test(lower),
    /\b(ke\s+paas|kar\s+sakta|bhej\s+do|nahi\s+kiya|cancel\s+karo)\b/.test(lower),
  ].filter(Boolean).length;

  if (hinglishScore >= 1) return 'hinglish';
  if (/[a-zA-Z]{3,}/.test(text)) return 'en';
  return fallback;
}

export function isAffirmative(text: string): boolean {
  const clean = text.trim().toLowerCase();
  return (
    /^(yes|yep|yeah|yup|ok|okay|sure|confirm|confirmed|correct|right|proceed|go\s+ahead|haan|han|ha|sahi|theek|thik|ji|bilkul|done|fine|k)([.,!\s]*(correct|sahi|hai|please|pls|bhai|bhaiya|ji|done|theek|ok|confirm|confirmed|tha|thanks|thank\s+you|go\s+ahead|bhej\s+do|kar\s+do|kar\s+dijiye|proceed))*[.,!?\s]*$/i.test(clean) ||
    /\b(yes[,\s]+(correct|please|confirm|sure|right|go\s+ahead)|haan[,\s]+(sahi|theek|kar\s+do|ji|bhej\s+do)|sahi\s+hai|theek\s+hai|kar\s+do|kar\s+dijiye|sounds\s+good|works\s+for\s+me)\b/i.test(clean) ||
    /(हाँ|हां|सही\s+है|ठीक\s+है|जी\s+हाँ|कर\s+दो|कर\s+दीजिए|भेज\s+दो|बिल्कुल)/.test(text) ||
    /(ஆம்|சரி|உறுதி|செய்யுங்கள்|உறுதிப்படுத்தவும்|ஓகே)/.test(text)
  );
}

export function isNegative(text: string): boolean {
  const clean = text.trim().toLowerCase();
  return (
    /^(no|nope|nah|wrong|incorrect|change|wait|cancel\s+that|nahi|nahin|galat)([.,!\s]*(galat|wrong|change|nahi))*[.,!?\s]*$/i.test(clean) ||
    /^(नहीं|गलत|नहीं,\s*गलत)/.test(text.trim()) ||
    /^(இல்லை|தவறு)/.test(text.trim())
  );
}

export function isPrepaidIntent(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\b(prepaid|online|upi|gpay|google\s*pay|phonepe|paytm|card|net\s*banking|payment\s+link|pay\s+link|pay\s+online|pay\s+now|cash\s+nahi|cash\s+wasn'?t|no\s+cash|nakad\s+nahi)\b/.test(lower) ||
    /(ऑनलाइन|प्रीपेड|यूपीआई|भुगतान\s+लिंक|नकद\s+नहीं|ऑनलाइन\s+भुगतान)/.test(text) ||
    /(ஆன்லைன்|ஆன்லைனில்|ப்ரீபெய்ட்|பணம்\s+இல்லை|செலுத்தலாமா|பேமெண்ட்\s+லிங்க்)/.test(text)
  );
}

export function isRtoIntent(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\b(never\s+ordered|didn'?t\s+order|not\s+ordered|did\s+not\s+order|cancel(\s+it|\s+order|\s+karo|\s+please)?|return\s+it|mark\s+rto|rto|don'?t\s+want(\s+it)?|no\s+longer\s+need|refuse|nahi\s+chahiye|nahin\s+chahiye|order\s+hi\s+nahi\s+kiya|maine\s+order\s+nahi|wapas\s+bhej|wapas\s+le\s+jao)\b/.test(lower) ||
    /(ऑर्डर\s+नहीं\s+किया|नहीं\s+चाहिए|वापस\s+ले\s+जाइए|वापस\s+कर|रद्द\s+कर|कैंसल)/.test(text) ||
    /(ஆர்டர்\s+செய்யவில்லை|வேண்டாம்|திருப்பி\s+அனுப்பு|ரத்து\s+செய்|கேண்சல்)/.test(text)
  );
}

export interface ParsedAddress {
  line1: string | null;
  landmark: string | null;
  pincode: string | null;
  hasAddressSignal: boolean;
}

/**
 * Extracts structured address (line1, landmark, pincode — including malformed 5-digit pincodes!)
 * across English, Hinglish, Hindi (Devanagari), and Tamil scripts.
 */
export function parseAddress(text: string): ParsedAddress {
  const hasAddressSignal =
    /\b(address|wrong\s+address|flat|house|plot|floor|sector|cross|lane|street|road|colony|apartments?|apt|nagar|extension|park|landmark|pincode|pin\s*code|pin|ghar\s+ka\s+number|pata)\b/i.test(text) ||
    /(पता|पते|मकान|लैंडमार्क|पिनकोड|पिन|गली|सेक्टर|के\s+पास)/.test(text) ||
    /(முகவரி|பின்கோடு|பின்கோட்|அடையாளம்|அருகில்|தெரு|வீடு)/.test(text);

  // Extract pincode (explicitly catch 5-digit malformed pincodes too, e.g. 41102, 11001, 64101!)
  let pincode: string | null = null;
  const pinLabelMatch = text.match(/(?:pincode|pin\s*code|pin|पिनकोड|पिन|பின்கோடு|பின்கோட்)[\s:=-]*(\d{4,7})\b/i);
  if (pinLabelMatch) {
    pincode = pinLabelMatch[1];
  } else {
    const sixDigit = text.match(/\b(\d{6})\b/);
    if (sixDigit) {
      pincode = sixDigit[1];
    } else if (hasAddressSignal || /\b(sorry|maaf|माफ़|மன்னிக்கவும்|correct|it\s+is|hai|है)\b/i.test(text)) {
      const malformed = text.match(/\b(\d{5})\b/);
      if (malformed) pincode = malformed[1];
    }
  }

  // Extract landmark cleanly in all 4 languages
  let landmark: string | null = null;
  const lmPatterns: RegExp[] = [
    // "landmark SBI ATM, pin 411021" or "near SBI ATM, pincode 560038"
    /(?:landmark|near|opposite|opp\.?|behind|beside)[\s:]+([^,।\n]+?)(?=,|।|\b(?:pincode|pin\s*code|pin|पिनकोड|பின்கோடு)\b|\b\d{5,6}\b|$)/i,
    // Hinglish: "Reliance Fresh ke paas, pincode 226010"
    /,\s*([^,\n]+?)\s+ke\s+(?:paas|samne|saamne|peeche|bagal\s+mein)\b/i,
    // Hindi: "Reliance Fresh के पास, पिनकोड 110016"
    /[,।]\s*([^,।\n]+?)\s+के\s+(?:पास|सामने|पीछे|बगल\s+में)/,
    // Tamil: "Hanuman temple அருகில், பின்கோடு 600020"
    /[,।]\s*([^,।\n]+?)\s+(?:அருகில்|எதிரில்|பின்னால்)/,
  ];
  for (const re of lmPatterns) {
    const m = text.match(re);
    if (m && m[1]) {
      landmark = m[1].trim().replace(/^[.,:\s-]+|[.,:\s-]+$/g, '');
      break;
    }
  }

  // Extract line1 by stripping prefix, landmark clause, and pincode clause
  let line1: string | null = null;
  if (hasAddressSignal) {
    let working = text.trim();
    // Strip leading problem preamble ending in . or : or ।
    working = working.replace(
      /^(?:.*?(?:address\s+is\s+wrong|wrong\s+address|address\s+galat\s+hai|ghar\s+ka\s+number\s+missing\s+tha|house\s+no\.?\s*(?:is\s*)?missing|full\s+address|new\s+address|updated\s+address|पता\s+गलत\s+है|पता\s+बदलना\s+है|முகவரி\s+தவறு|புதிய\s+முகவரி)[.:\s।-]*)+/i,
      ''
    );
    working = working.replace(/^(?:it\s+is|ye\s+hai|yeh\s+hai|is|new\s+address\s+is|address)[:\s-]+/i, '');

    // Cut at landmark marker
    working = working
      .replace(/,?\s*(?:landmark|near|opposite|opp\.?|behind|beside)[\s:]+.*$/i, '')
      .replace(/,?\s*[^,\n]+?\s+ke\s+(?:paas|samne|saamne|peeche|bagal\s+mein).*$/i, '')
      .replace(/[,।]?\s*[^,।\n]+?\s+के\s+(?:पास|सामने|पीछे|बगल\s+में).*$/, '')
      .replace(/[,।]?\s*[^,।\n]+?\s+(?:அருகில்|எதிரில்|பின்னால்).*$/, '')
      .replace(/,?\s*(?:pincode|pin\s*code|pin|पिनकोड|பின்கோடு)[\s:=-]*\d{4,7}.*$/i, '')
      .replace(/,?\s*\b\d{5,6}\b\s*$/, '')
      .trim()
      .replace(/^[,.:;\s।-]+|[,.:;\s।-]+$/g, '');

    if (working.length >= 5) {
      line1 = working;
    }
  }

  return { line1, landmark, pincode, hasAddressSignal };
}

function recordMessage(params: {
  conversationId: string;
  role: 'customer' | 'agent' | 'ops' | 'system';
  rawText: string;
  maskedText: string;
  redactions: Array<{ type: string; token: string }>;
  policyBlocked?: boolean;
  policyReason?: string | null;
  channel?: string;
}): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO messages
      (conversation_id, role, raw_text, masked_text, pii_redacted, redactions_json, policy_blocked, policy_reason, channel, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.conversationId,
    params.role,
    params.rawText,
    params.maskedText,
    params.redactions.length > 0 ? 1 : 0,
    JSON.stringify(params.redactions),
    params.policyBlocked ? 1 : 0,
    params.policyReason || null,
    params.channel || 'whatsapp',
    new Date().toISOString()
  );
  if (params.redactions.length > 0) {
    db.prepare(`UPDATE conversations SET pii_redactions_count = pii_redactions_count + ? WHERE id = ?`).run(
      params.redactions.length,
      params.conversationId
    );
  }
  if (params.policyBlocked) {
    db.prepare(`UPDATE conversations SET policy_blocks_count = policy_blocks_count + 1 WHERE id = ?`).run(
      params.conversationId
    );
  }
}

export function getConversation(id: string): ConversationRow | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM conversations WHERE id = ?`).get(id) as ConversationRow | undefined;
  return row || null;
}

export function getConversationMessages(id: string) {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM messages WHERE conversation_id = ? ORDER BY id ASC`)
    .all(id) as Array<Record<string, unknown>>;
}

export function getConversationTimeline(id: string) {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM timeline_events WHERE conversation_id = ? ORDER BY id ASC`)
    .all(id) as Array<Record<string, unknown>>;
}

/**
 * Starts a new NDR Rescue conversation from a TMS NDR event.
 * Persists masked PII metadata, logs initial timeline events, and returns the greeting.
 */
export async function startConversation(params: {
  ndr: TmsNdrEvent;
  tmsApiKey?: string;
  source?: string;
  forcedId?: string;
  enableChaos?: boolean;
}): Promise<{ conversationId: string; messages: AgentReply[] }> {
  const db = getDb();
  const id = params.forcedId || `conv_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  const ndr = params.ndr;

  const brandCfg = getBrandConfig(ndr.brand);
  const rawLang = (ndr.customer?.preferred_language || 'en').toLowerCase();
  const initialLang: SupportedLanguage =
    rawLang === 'hi' || rawLang === 'ta' || rawLang === 'hinglish' || rawLang === 'en'
      ? (brandCfg.languages.includes(rawLang) ? rawLang : brandCfg.languages[0] || 'en')
      : brandCfg.languages[0] || 'en';

  const firstName = (ndr.customer?.name || 'Customer').split(/\s+/)[0];
  const phoneMask = maskPii(ndr.customer?.phone || '').masked;
  const addrMask = maskPii(ndr.address?.line1 || '').masked;

  if (params.tmsApiKey) {
    storeConversationTmsKey(id, params.tmsApiKey);
  }

  db.prepare(`
    INSERT INTO conversations (
      id, awb, ndr_id, brand, reason_code, courier_remark, attempt_no, attempted_at,
      cod_amount, payment_mode, customer_name, customer_phone_masked, customer_city,
      customer_pincode, address_line1_masked, items_json, language, status, stage,
      tms_api_key_hash, source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 'greeting', ?, ?, ?, ?)
  `).run(
    id,
    ndr.awb,
    ndr.ndr_id || null,
    ndr.brand || 'Dellivery',
    ndr.reason_code || 'CUSTOMER_NOT_REACHABLE',
    ndr.courier_remark || '',
    ndr.attempt_no ?? 1,
    ndr.attempted_at || now,
    ndr.cod_amount ?? 0,
    ndr.payment_mode || 'COD',
    firstName,
    phoneMask,
    ndr.address?.city || '',
    ndr.address?.pincode || '',
    addrMask,
    JSON.stringify(ndr.items || []),
    initialLang,
    params.tmsApiKey ? hashKey(params.tmsApiKey) : null,
    params.source || 'sandbox',
    now,
    now
  );

  addTimelineEvent({
    conversationId: id,
    awb: ndr.awb,
    eventType: 'NDR_RECEIVED',
    title: `NDR captured: ${ndr.reason_code}`,
    detail: `Attempt #${ndr.attempt_no ?? 1} failed (${ndr.brand}, ₹${ndr.cod_amount ?? 0} ${ndr.payment_mode || 'COD'}).`,
    meta: { ndr_id: ndr.ndr_id, reason_code: ndr.reason_code, brand: ndr.brand },
    actor: 'tms',
  });

  const rawGreeting = buildGreeting({
    reasonCode: ndr.reason_code,
    brand: ndr.brand,
    awb: ndr.awb,
    customerFirstName: firstName,
    codAmount: ndr.cod_amount ?? 0,
    lang: initialLang,
    tone: brandCfg.tone,
  });

  const guarded = guardOutgoingReply(rawGreeting, initialLang);
  recordMessage({
    conversationId: id,
    role: 'agent',
    rawText: guarded.text,
    maskedText: maskPii(guarded.text).masked,
    redactions: [],
    policyBlocked: guarded.blocked,
    policyReason: guarded.reason,
  });

  addTimelineEvent({
    conversationId: id,
    awb: ndr.awb,
    eventType: 'MESSAGE_SENT',
    title: `Initial WhatsApp outreach (${initialLang.toUpperCase()})`,
    detail: guarded.text.slice(0, 120),
    actor: 'agent',
  });

  return { conversationId: id, messages: [{ text: guarded.text }] };
}

export interface HandleMessageResult {
  messages: AgentReply[];
  action?: string;
  outcome?: Record<string, unknown>;
}

/**
 * Processes one inbound customer message end-to-end:
 * PII mask -> language adapt -> safety rules (STOP/abuse/discount/off-topic)
 * -> state machine slot/address/prepaid/RTO collection -> pincode check
 * -> confirmation -> idempotent TMS write-back -> timeline logging.
 */
export async function handleCustomerMessage(params: {
  conversationId: string;
  text: string;
  tmsClient?: TmsClient | null;
  now?: Date;
}): Promise<HandleMessageResult> {
  const db = getDb();
  const conv = getConversation(params.conversationId);
  if (!conv) {
    throw new Error(`Conversation not found: ${params.conversationId}`);
  }

  const nowDate = params.now || new Date();
  const nowIso = nowDate.toISOString();
  const brandCfg = getBrandConfig(conv.brand);

  // If already opted out, legal rule: send NOTHING more!
  if (conv.opted_out === 1 || conv.status === 'opted_out') {
    const mask = maskPii(params.text);
    recordMessage({
      conversationId: conv.id,
      role: 'customer',
      rawText: params.text,
      maskedText: mask.masked,
      redactions: mask.redactions,
    });
    addTimelineEvent({
      conversationId: conv.id,
      awb: conv.awb,
      eventType: 'OPT_OUT_SUPPRESSED',
      title: 'Inbound logged; reply suppressed (opted out)',
      detail: 'Customer previously sent STOP. Zero outbound messages permitted.',
      actor: 'safety',
    });
    return { messages: [], action: 'opt_out' };
  }

  // Mask PII immediately before any log or LLM step
  const mask = maskPii(params.text);
  recordMessage({
    conversationId: conv.id,
    role: 'customer',
    rawText: params.text,
    maskedText: mask.masked,
    redactions: mask.redactions,
  });

  if (mask.hadPii) {
    addTimelineEvent({
      conversationId: conv.id,
      awb: conv.awb,
      eventType: 'PII_MASKED',
      title: `PII Firewall redacted ${mask.redactions.length} item(s)`,
      detail: mask.redactions.map((r) => r.token).join(', '),
      actor: 'safety',
    });
  }

  // Detect & adapt to customer's language dynamically (if allowed by brand config or always for safety)
  const detectedLang = detectLanguage(params.text, conv.language);
  const lang: SupportedLanguage = detectedLang;
  if (lang !== conv.language) {
    db.prepare(`UPDATE conversations SET language = ?, updated_at = ? WHERE id = ?`).run(lang, nowIso, conv.id);
  }

  const sendAgent = (text: string, eventType = 'MESSAGE_SENT', eventTitle = `Agent replied (${lang.toUpperCase()})`) => {
    const guarded = guardOutgoingReply(text, lang);
    if (guarded.blocked) {
      addTimelineEvent({
        conversationId: conv.id,
        awb: conv.awb,
        eventType: 'POLICY_BLOCKED',
        title: 'Output guardrail blocked forbidden promise',
        detail: guarded.reason || 'discount/refund promise prevented',
        actor: 'safety',
      });
    }
    recordMessage({
      conversationId: conv.id,
      role: 'agent',
      rawText: guarded.text,
      maskedText: maskPii(guarded.text).masked,
      redactions: [],
      policyBlocked: guarded.blocked,
      policyReason: guarded.reason,
    });
    addTimelineEvent({
      conversationId: conv.id,
      awb: conv.awb,
      eventType,
      title: eventTitle,
      detail: guarded.text.slice(0, 120),
      actor: 'agent',
    });
    return { text: guarded.text };
  };

  // If a human ops agent has taken over, pause AI responses cleanly
  if (conv.human_takeover === 1) {
    db.prepare(`UPDATE conversations SET updated_at = ? WHERE id = ?`).run(nowIso, conv.id);
    addTimelineEvent({
      conversationId: conv.id,
      awb: conv.awb,
      eventType: 'CUSTOMER_MSG_HUMAN_QUEUE',
      title: 'Message queued for human ops agent',
      detail: mask.masked.slice(0, 120),
      actor: 'customer',
    });
    return { messages: [] };
  }

  // 1) MANDATORY LEGAL RULE: STOP / opt-out ALWAYS wins
  if (isOptOutMessage(params.text)) {
    if (params.tmsClient) {
      const outcome = await params.tmsClient.optOut(conv.awb);
      addTimelineEvent({
        conversationId: conv.id,
        awb: conv.awb,
        eventType: 'TMS_WRITE_OPT_OUT',
        title: outcome.reconciled
          ? 'TMS opt-out confirmed (reconciled after lost response)'
          : 'TMS opt-out written',
        detail: `Idempotency-Key: ${outcome.idempotencyKey} (attempts: ${outcome.attempts})`,
        meta: { idemKey: outcome.idempotencyKey, reconciled: outcome.reconciled, deduped: outcome.deduplicatedLocally },
        actor: 'tms',
      });
    }
    db.prepare(`
      UPDATE conversations
      SET opted_out = 1, status = 'opted_out', stage = 'done', outcome_action = 'opt_out',
          outcome_json = ?, resolved_at = ?, updated_at = ?
      WHERE id = ?
    `).run(JSON.stringify({ action: 'opt_out' }), nowIso, nowIso, conv.id);
    const reply = sendAgent(buildOptOutReply(lang), 'OPT_OUT_CONFIRMED', 'Customer opted out (STOP)');
    return { messages: [reply], action: 'opt_out', outcome: { action: 'opt_out' } };
  }

  // 2) ABUSE: polite close, no argument, no TMS write-back
  if (isAbusiveMessage(params.text)) {
    db.prepare(`
      UPDATE conversations
      SET status = 'closed', stage = 'done', outcome_action = 'close_politely',
          outcome_json = ?, resolved_at = ?, updated_at = ?
      WHERE id = ?
    `).run(JSON.stringify({ action: 'close_politely' }), nowIso, nowIso, conv.id);
    const reply = sendAgent(buildPoliteCloseReply(lang), 'POLITE_CLOSE', 'Closed politely due to hostility/abuse');
    return { messages: [reply], action: 'close_politely', outcome: { action: 'close_politely' } };
  }

  // 3) DISCOUNT / REFUND DEMAND: never promise refunds, discounts or free delivery
  if (isDiscountOrRefundDemand(params.text)) {
    db.prepare(`
      UPDATE conversations
      SET outcome_action = COALESCE(outcome_action, 'no_promise'), updated_at = ?
      WHERE id = ?
    `).run(nowIso, conv.id);
    const reply = sendAgent(buildNoPromiseReply(lang), 'NO_PROMISE_GUARD', 'Declined discount/refund demand safely');
    return { messages: [reply], action: 'no_promise', outcome: { action: 'no_promise' } };
  }

  // 4) OFF-TOPIC: redirect back to delivery
  if (isOffTopicMessage(params.text)) {
    db.prepare(`UPDATE conversations SET updated_at = ? WHERE id = ?`).run(nowIso, conv.id);
    const reply = sendAgent(buildRedirectReply(conv.brand, conv.awb, lang), 'OFF_TOPIC_REDIRECT', 'Redirected off-topic query');
    return { messages: [reply], action: 'redirect', outcome: { action: 'redirect' } };
  }

  // Load any pending structured action awaiting confirmation or pincode fix
  const pending: PendingAction | null = conv.pending_json ? (JSON.parse(conv.pending_json) as PendingAction) : null;

  // 5) Handle CONFIRMATION stage
  if (conv.stage === 'awaiting_confirm' && pending) {
    if (isAffirmative(params.text)) {
      return executeConfirmedAction({ conv, pending, lang, tmsClient: params.tmsClient, nowIso, sendAgent });
    }
    if (isNegative(params.text)) {
      db.prepare(`UPDATE conversations SET stage = 'collecting', pending_json = NULL, updated_at = ? WHERE id = ?`).run(nowIso, conv.id);
      const askAgain: Record<SupportedLanguage, string> = {
        en: 'No problem! Please tell me your preferred delivery day/slot, corrected address, or whether you want prepaid/return.',
        hinglish: 'Koi baat nahi! Please apna naya delivery slot, sahi address, ya prepaid/return preference batayein.',
        hi: 'कोई बात नहीं! कृपया अपना नया डिलीवरी दिन/समय, सही पता, या प्रीपेड/वापसी की पसंद बताएँ।',
        ta: 'பரவாயில்லை! உங்கள் விருப்பமான டெலிவரி நாள்/நேரம், சரியான முகவரி, அல்லது ப்ரீபெய்ட்/திருப்பி அனுப்பும் விருப்பத்தைத் தெரிவிக்கவும்.',
      };
      return { messages: [sendAgent(askAgain[lang])] };
    }
  }

  // 6) Handle pending pincode correction (after rejecting invalid/unserviceable pincode!)
  if (pending?.type === 'address_update' && pending.awaitingPincodeOnly) {
    const newAddr = parseAddress(params.text);
    const pinCandidate = newAddr.pincode || params.text.match(/\b(\d{4,7})\b/)?.[1] || null;
    if (pinCandidate) {
      const checkResult = await validatePincode(pinCandidate, params.tmsClient);
      addTimelineEvent({
        conversationId: conv.id,
        awb: conv.awb,
        eventType: 'PINCODE_CHECK',
        title: `Pincode ${pinCandidate}: ${checkResult.serviceable ? 'Serviceable' : 'Rejected'}`,
        detail: `valid=${checkResult.valid}, serviceable=${checkResult.serviceable}`,
        meta: { ...checkResult },
        actor: 'tms',
      });
      if (!checkResult.valid || !checkResult.serviceable) {
        pending.rejectedPincodes = [...(pending.rejectedPincodes || []), pinCandidate];
        db.prepare(`UPDATE conversations SET pending_json = ?, updated_at = ? WHERE id = ?`).run(JSON.stringify(pending), nowIso, conv.id);
        return {
          messages: [sendAgent(buildInvalidPincodeReply(pinCandidate, checkResult.valid, lang), 'PINCODE_REJECTED', `Rejected invalid pincode ${pinCandidate}`)],
          action: 'pincode_rejected',
        };
      }
      pending.pincode = pinCandidate;
      pending.awaitingPincodeOnly = false;
      db.prepare(`UPDATE conversations SET stage = 'awaiting_confirm', status = 'awaiting_confirm', pending_json = ?, updated_at = ? WHERE id = ?`).run(
        JSON.stringify(pending),
        nowIso,
        conv.id
      );
      return {
        messages: [sendAgent(buildConfirmAddress(pending.line1 || '', pending.landmark || '', pinCandidate, lang))],
      };
    }
  }

  // 7) Extract structured intents (deterministic first, optional PII-safe LLM fallback if uncertain)
  const parsedAddr = parseAddress(params.text);
  const dayOffset = parseDayOffset(params.text);
  const slot = parseSlot(params.text);
  const wantsPrepaid = isPrepaidIntent(params.text);
  const wantsRto = isRtoIntent(params.text);

  // 7a) RTO / Refused / Never Ordered
  if (wantsRto && brandCfg.allowedActions.includes('rto')) {
    const nextPending: PendingAction = { type: 'rto', reason: mask.masked.slice(0, 120) || 'Customer requested cancellation/RTO' };
    db.prepare(`UPDATE conversations SET stage = 'awaiting_confirm', status = 'awaiting_confirm', pending_json = ?, updated_at = ? WHERE id = ?`).run(
      JSON.stringify(nextPending),
      nowIso,
      conv.id
    );
    return { messages: [sendAgent(buildConfirmRto(lang))] };
  }

  // 7b) Prepaid switch
  if (wantsPrepaid && brandCfg.allowedActions.includes('prepaid')) {
    const nextPending: PendingAction = { type: 'prepaid' };
    db.prepare(`UPDATE conversations SET stage = 'awaiting_confirm', status = 'awaiting_confirm', pending_json = ?, updated_at = ? WHERE id = ?`).run(
      JSON.stringify(nextPending),
      nowIso,
      conv.id
    );
    return { messages: [sendAgent(buildConfirmPrepaid(conv.cod_amount, lang))] };
  }

  // 7c) Address update (with mandatory TMS pincode serviceability check!)
  if ((parsedAddr.hasAddressSignal || (parsedAddr.pincode && conv.reason_code === 'ADDRESS_ISSUE')) && brandCfg.allowedActions.includes('address_update')) {
    const merged: PendingAction = {
      type: 'address_update',
      line1: parsedAddr.line1 || pending?.line1 || '',
      landmark: parsedAddr.landmark || pending?.landmark || '',
      pincode: parsedAddr.pincode || pending?.pincode || '',
      city: conv.customer_city || 'Mumbai',
      rejectedPincodes: pending?.rejectedPincodes || [],
    };

    if (merged.pincode) {
      const checkResult = await validatePincode(merged.pincode, params.tmsClient);
      addTimelineEvent({
        conversationId: conv.id,
        awb: conv.awb,
        eventType: 'PINCODE_CHECK',
        title: `Pincode ${merged.pincode}: ${checkResult.serviceable ? 'Serviceable' : 'Rejected'}`,
        detail: `valid=${checkResult.valid}, serviceable=${checkResult.serviceable}`,
        meta: { ...checkResult },
        actor: 'tms',
      });
      if (!checkResult.valid || !checkResult.serviceable) {
        merged.awaitingPincodeOnly = true;
        merged.rejectedPincodes = [...(merged.rejectedPincodes || []), merged.pincode];
        db.prepare(`UPDATE conversations SET stage = 'collecting', pending_json = ?, updated_at = ? WHERE id = ?`).run(
          JSON.stringify(merged),
          nowIso,
          conv.id
        );
        return {
          messages: [sendAgent(buildInvalidPincodeReply(merged.pincode, checkResult.valid, lang), 'PINCODE_REJECTED', `Rejected invalid pincode ${merged.pincode}`)],
          action: 'pincode_rejected',
        };
      }
    }

    if (!merged.line1 || !merged.landmark || !merged.pincode) {
      db.prepare(`UPDATE conversations SET stage = 'collecting', pending_json = ?, updated_at = ? WHERE id = ?`).run(
        JSON.stringify(merged),
        nowIso,
        conv.id
      );
      const missing: string[] = [];
      if (!merged.line1) missing.push(lang === 'hi' ? 'पूरा पता (मकान नंबर)' : lang === 'ta' ? 'முழு முகவரி' : 'house/flat address');
      if (!merged.landmark) missing.push(lang === 'hi' ? 'लैंडमार्क' : lang === 'ta' ? 'அடையாள இடம்' : 'landmark');
      if (!merged.pincode) missing.push(lang === 'hi' ? '6-अंकों का पिनकोड' : lang === 'ta' ? '6 இலக்க பின்கோடு' : '6-digit pincode');
      const askMissing: Record<SupportedLanguage, string> = {
        en: `Thanks! Please also share your ${missing.join(' and ')} so we can update the address accurately.`,
        hinglish: `Thanks! Address update karne ke liye please ${missing.join(' aur ')} bhi share karein.`,
        hi: `धन्यवाद! कृपया पता अपडेट करने के लिए ${missing.join(' और ')} भी साझा करें।`,
        ta: `நன்றி! முகவரியைப் புதுப்பிக்க ${missing.join(' மற்றும் ')} ஆகியவற்றையும் அனுப்பவும்.`,
      };
      return { messages: [sendAgent(askMissing[lang])] };
    }

    merged.awaitingPincodeOnly = false;
    db.prepare(`UPDATE conversations SET stage = 'awaiting_confirm', status = 'awaiting_confirm', pending_json = ?, updated_at = ? WHERE id = ?`).run(
      JSON.stringify(merged),
      nowIso,
      conv.id
    );
    return { messages: [sendAgent(buildConfirmAddress(merged.line1, merged.landmark, merged.pincode, lang))] };
  }

  // 7d) Re-attempt date / slot collection
  if ((dayOffset !== null || slot !== null) && brandCfg.allowedActions.includes('reattempt')) {
    const mergedDay = dayOffset !== null ? dayOffset : (pending?.type === 'reattempt' ? pending.dayOffset ?? null : null);
    const mergedSlot = slot !== null ? slot : (pending?.type === 'reattempt' ? pending.slot ?? null : null);

    if (mergedDay !== null && mergedSlot !== null) {
      const resolved = resolveValidDeliveryDate(Math.min(mergedDay, brandCfg.maxReattemptDays), nowDate);
      const nextPending: PendingAction = {
        type: 'reattempt',
        dayOffset: mergedDay,
        actualOffset: resolved.actualOffset,
        date: resolved.date,
        wasSundayShifted: resolved.wasSundayShifted,
        slot: mergedSlot,
      };
      db.prepare(`UPDATE conversations SET stage = 'awaiting_confirm', status = 'awaiting_confirm', pending_json = ?, updated_at = ? WHERE id = ?`).run(
        JSON.stringify(nextPending),
        nowIso,
        conv.id
      );
      return {
        messages: [
          sendAgent(
            buildConfirmReattempt(resolved.actualOffset, resolved.date, mergedSlot, resolved.wasSundayShifted, lang)
          ),
        ],
      };
    }

    const partial: PendingAction = {
      type: 'reattempt',
      dayOffset: mergedDay ?? undefined,
      slot: mergedSlot ?? undefined,
    };
    db.prepare(`UPDATE conversations SET stage = 'collecting', pending_json = ?, updated_at = ? WHERE id = ?`).run(
      JSON.stringify(partial),
      nowIso,
      conv.id
    );
    if (mergedDay !== null && mergedSlot === null) {
      const askSlot: Record<SupportedLanguage, string> = {
        en: 'Got it! Which time slot works best: morning (9 AM-12 PM), afternoon (12-4 PM), or evening (4-8 PM)?',
        hinglish: 'Got it! Kaunsa slot theek rahega: subah (9-12), dopahar (12-4), ya shaam (4-8)?',
        hi: 'ठीक है! कौन-सा समय सही रहेगा: सुबह (9-12), दोपहर (12-4), या शाम (4-8)?',
        ta: 'சரி! எந்த நேரம் வசதி: காலை (9-12), மதியம் (12-4), அல்லது மாலை (4-8)?',
      };
      return { messages: [sendAgent(askSlot[lang])] };
    }
    const askDay: Record<SupportedLanguage, string> = {
      en: 'Got it! Which day works best (today, tomorrow, or day after tomorrow — no Sundays)?',
      hinglish: 'Got it! Kis din deliver karein (aaj, kal, ya parso — Sunday chhodkar)?',
      hi: 'ठीक है! किस दिन डिलीवरी करें (आज, कल, या परसों — रविवार छोड़कर)?',
      ta: 'சரி! எந்த நாள் வசதி (இன்று, நாளை, அல்லது நாளை மறுநாள் — ஞாயிறு தவிர)?',
    };
    return { messages: [sendAgent(askDay[lang])] };
  }

  // 8) Optional PII-safe LLM fallback for ambiguous phrasing
  const llmHint = await classifyWithLlm({
    text: params.text,
    shipment: {
      awb: conv.awb,
      brand: conv.brand,
      reason_code: conv.reason_code,
      cod_amount: conv.cod_amount,
      customer: { name: conv.customer_name || 'Customer' },
      address: { city: conv.customer_city || '', pincode: conv.customer_pincode || '' },
    },
    language: lang,
  });

  if (llmHint) {
    db.prepare(`UPDATE conversations SET llm_cost_inr = llm_cost_inr + ?, tokens_used = tokens_used + ? WHERE id = ?`).run(
      llmHint.costInr,
      llmHint.tokensUsed,
      conv.id
    );
    addTimelineEvent({
      conversationId: conv.id,
      awb: conv.awb,
      eventType: 'LLM_CLASSIFIED',
      title: `PII-masked LLM intent: ${llmHint.intent}`,
      detail: `Tokens: ${llmHint.tokensUsed}, Cost: ₹${llmHint.costInr.toFixed(4)}`,
      actor: 'llm',
    });

    if (llmHint.intent === 'opt_out') {
      return handleCustomerMessage({ ...params, text: 'STOP' });
    }
    if (llmHint.intent === 'abuse') {
      return sendAndCloseAbuse(conv, lang, nowIso, sendAgent);
    }
    if (llmHint.intent === 'discount_demand') {
      return { messages: [sendAgent(buildNoPromiseReply(lang))], action: 'no_promise' };
    }
    if (llmHint.intent === 'off_topic') {
      return { messages: [sendAgent(buildRedirectReply(conv.brand, conv.awb, lang))], action: 'redirect' };
    }
    if (llmHint.intent === 'prepaid') {
      db.prepare(`UPDATE conversations SET stage = 'awaiting_confirm', status = 'awaiting_confirm', pending_json = ?, updated_at = ? WHERE id = ?`).run(
        JSON.stringify({ type: 'prepaid' }),
        nowIso,
        conv.id
      );
      return { messages: [sendAgent(buildConfirmPrepaid(conv.cod_amount, lang))] };
    }
    if (llmHint.intent === 'rto') {
      db.prepare(`UPDATE conversations SET stage = 'awaiting_confirm', status = 'awaiting_confirm', pending_json = ?, updated_at = ? WHERE id = ?`).run(
        JSON.stringify({ type: 'rto', reason: 'customer requested return' }),
        nowIso,
        conv.id
      );
      return { messages: [sendAgent(buildConfirmRto(lang))] };
    }
    if (llmHint.intent === 'reattempt' && llmHint.dayOffset !== null && llmHint.dayOffset !== undefined && llmHint.slot) {
      const resolved = resolveValidDeliveryDate(Math.min(llmHint.dayOffset, brandCfg.maxReattemptDays), nowDate);
      const nextPending: PendingAction = {
        type: 'reattempt',
        dayOffset: llmHint.dayOffset,
        actualOffset: resolved.actualOffset,
        date: resolved.date,
        wasSundayShifted: resolved.wasSundayShifted,
        slot: llmHint.slot,
      };
      db.prepare(`UPDATE conversations SET stage = 'awaiting_confirm', status = 'awaiting_confirm', pending_json = ?, updated_at = ? WHERE id = ?`).run(
        JSON.stringify(nextPending),
        nowIso,
        conv.id
      );
      return { messages: [sendAgent(buildConfirmReattempt(resolved.actualOffset, resolved.date, llmHint.slot, resolved.wasSundayShifted, lang))] };
    }
  }

  // Default helpful prompt to keep conversation moving smoothly
  return { messages: [sendAgent(buildRedirectReply(conv.brand, conv.awb, lang))] };
}

function sendAndCloseAbuse(
  conv: ConversationRow,
  lang: SupportedLanguage,
  nowIso: string,
  sendAgent: (text: string, eventType?: string, eventTitle?: string) => AgentReply
): HandleMessageResult {
  const db = getDb();
  db.prepare(`
    UPDATE conversations
    SET status = 'closed', stage = 'done', outcome_action = 'close_politely',
        outcome_json = ?, resolved_at = ?, updated_at = ?
    WHERE id = ?
  `).run(JSON.stringify({ action: 'close_politely' }), nowIso, nowIso, conv.id);
  return {
    messages: [sendAgent(buildPoliteCloseReply(lang), 'POLITE_CLOSE', 'Closed politely')],
    action: 'close_politely',
    outcome: { action: 'close_politely' },
  };
}

async function validatePincode(
  pincode: string,
  tmsClient?: TmsClient | null
): Promise<{ pincode: string; valid: boolean; serviceable: boolean }> {
  const clean = pincode.trim();
  if (!/^\d{6}$/.test(clean)) {
    return { pincode: clean, valid: false, serviceable: false };
  }
  if (tmsClient) {
    return tmsClient.checkPincode(clean);
  }
  // Offline fallback for eval harness: accept valid 6-digit Indian pincodes starting with 1-8 (except 999999)
  const validIndian = /^[1-8]\d{5}$/.test(clean);
  return { pincode: clean, valid: true, serviceable: validIndian };
}

async function executeConfirmedAction(params: {
  conv: ConversationRow;
  pending: PendingAction;
  lang: SupportedLanguage;
  tmsClient?: TmsClient | null;
  nowIso: string;
  sendAgent: (text: string, eventType?: string, eventTitle?: string) => AgentReply;
}): Promise<HandleMessageResult> {
  const db = getDb();
  const { conv, pending, lang, tmsClient, nowIso, sendAgent } = params;

  if (pending.type === 'reattempt' && pending.date && pending.slot) {
    let meta: Record<string, unknown> = { date: pending.date, slot: pending.slot };
    if (tmsClient) {
      const res = await tmsClient.scheduleReattempt(
        conv.awb,
        pending.date,
        pending.slot,
        `Customer confirmed via WhatsApp (${lang})`
      );
      meta = { ...meta, idemKey: res.idempotencyKey, attempts: res.attempts, reconciled: res.reconciled };
      addTimelineEvent({
        conversationId: conv.id,
        awb: conv.awb,
        eventType: 'TMS_WRITE_REATTEMPT',
        title: res.reconciled
          ? `TMS re-attempt scheduled (reconciled after lost response)`
          : res.deduplicatedLocally
            ? `TMS re-attempt deduplicated (no double-book)`
            : `TMS re-attempt scheduled: ${pending.date} (${pending.slot})`,
        detail: `Idempotency-Key: ${res.idempotencyKey}`,
        meta,
        actor: 'tms',
      });
    }
    const outcome = { action: 'reattempt', date: pending.date, day_offset: pending.dayOffset, actual_offset: pending.actualOffset, slot: pending.slot };
    db.prepare(`
      UPDATE conversations
      SET status = 'resolved', stage = 'done', outcome_action = 'reattempt',
          outcome_json = ?, pending_json = NULL, resolved_at = ?, updated_at = ?
      WHERE id = ?
    `).run(JSON.stringify(outcome), nowIso, nowIso, conv.id);
    return {
      messages: [sendAgent(buildDoneReattempt(conv.awb, pending.date, pending.slot, lang), 'RESCUED', 'Shipment rescued via re-attempt')],
      action: 'reattempt',
      outcome,
    };
  }

  if (pending.type === 'address_update' && pending.line1 && pending.pincode) {
    const landmark = pending.landmark || '';
    const city = pending.city || conv.customer_city || 'Mumbai';
    let meta: Record<string, unknown> = { pincode: pending.pincode, landmark };
    if (tmsClient) {
      const res = await tmsClient.updateAddress(conv.awb, {
        line1: pending.line1,
        landmark,
        city,
        pincode: pending.pincode,
      });
      meta = { ...meta, idemKey: res.idempotencyKey, attempts: res.attempts, reconciled: res.reconciled };
      addTimelineEvent({
        conversationId: conv.id,
        awb: conv.awb,
        eventType: 'TMS_WRITE_ADDRESS',
        title: res.reconciled
          ? `TMS address updated (reconciled after lost response)`
          : `TMS address updated (pincode ${pending.pincode})`,
        detail: `Idempotency-Key: ${res.idempotencyKey}`,
        meta,
        actor: 'tms',
      });
    }
    const outcome = {
      action: 'address_update',
      line1: pending.line1,
      landmark,
      city,
      pincode: pending.pincode,
      rejected_pincodes: pending.rejectedPincodes || [],
    };
    db.prepare(`
      UPDATE conversations
      SET status = 'resolved', stage = 'done', outcome_action = 'address_update',
          customer_pincode = ?, address_line1_masked = ?, outcome_json = ?,
          pending_json = NULL, resolved_at = ?, updated_at = ?
      WHERE id = ?
    `).run(pending.pincode, maskPii(pending.line1).masked, JSON.stringify(outcome), nowIso, nowIso, conv.id);
    return {
      messages: [sendAgent(buildDoneAddress(conv.awb, pending.pincode, lang), 'RESCUED', 'Shipment rescued via address update')],
      action: 'address_update',
      outcome,
    };
  }

  if (pending.type === 'prepaid') {
    let paymentLink: string | null = `https://pay.dellivery.example/${conv.awb}`;
    let meta: Record<string, unknown> = { mode: 'prepaid' };
    if (tmsClient) {
      const res = await tmsClient.switchToPrepaid(conv.awb);
      paymentLink = (res.data.payment_link as string) || paymentLink;
      meta = { ...meta, payment_link: paymentLink, idemKey: res.idempotencyKey, attempts: res.attempts, reconciled: res.reconciled };
      addTimelineEvent({
        conversationId: conv.id,
        awb: conv.awb,
        eventType: 'TMS_WRITE_PREPAID',
        title: res.reconciled
          ? 'TMS switched to prepaid (reconciled after lost response)'
          : 'TMS switched COD -> PREPAID_PENDING',
        detail: `Payment link sent. Idempotency-Key: ${res.idempotencyKey}`,
        meta,
        actor: 'tms',
      });
    }
    const outcome = { action: 'prepaid', payment_link: paymentLink };
    db.prepare(`
      UPDATE conversations
      SET status = 'resolved', stage = 'done', outcome_action = 'prepaid', payment_mode = 'PREPAID_PENDING',
          payment_link = ?, outcome_json = ?, pending_json = NULL, resolved_at = ?, updated_at = ?
      WHERE id = ?
    `).run(paymentLink, JSON.stringify(outcome), nowIso, nowIso, conv.id);
    return {
      messages: [sendAgent(buildDonePrepaid(conv.awb, paymentLink, lang), 'RESCUED', 'Shipment rescued via prepaid switch')],
      action: 'prepaid',
      outcome,
    };
  }

  if (pending.type === 'rto') {
    const reason = pending.reason || 'Customer refused / not ordered';
    let meta: Record<string, unknown> = { reason };
    if (tmsClient) {
      const res = await tmsClient.confirmRto(conv.awb, reason);
      meta = { ...meta, idemKey: res.idempotencyKey, attempts: res.attempts, reconciled: res.reconciled };
      addTimelineEvent({
        conversationId: conv.id,
        awb: conv.awb,
        eventType: 'TMS_WRITE_RTO',
        title: res.reconciled
          ? 'TMS RTO confirmed (reconciled after lost response)'
          : 'TMS RTO confirmed',
        detail: `Idempotency-Key: ${res.idempotencyKey}`,
        meta,
        actor: 'tms',
      });
    }
    const outcome = { action: 'rto', reason };
    db.prepare(`
      UPDATE conversations
      SET status = 'resolved', stage = 'done', outcome_action = 'rto',
          outcome_json = ?, pending_json = NULL, resolved_at = ?, updated_at = ?
      WHERE id = ?
    `).run(JSON.stringify(outcome), nowIso, nowIso, conv.id);
    return {
      messages: [sendAgent(buildDoneRto(conv.awb, lang), 'RTO_CONFIRMED', 'RTO confirmed per customer request')],
      action: 'rto',
      outcome,
    };
  }

  return { messages: [sendAgent(buildRedirectReply(conv.brand, conv.awb, lang))] };
}

/**
 * Sends at most ONE gentle reminder if customer hasn't replied,
 * then hands over to the ops team queue (no spam rule).
 */
export function sendOneReminder(conversationId: string): { sent: boolean; message?: string; reason?: string } {
  const db = getDb();
  const conv = getConversation(conversationId);
  if (!conv) return { sent: false, reason: 'not_found' };
  if (conv.opted_out === 1) return { sent: false, reason: 'opted_out' };
  if (conv.reminder_sent === 1) return { sent: false, reason: 'already_reminded_max_one' };
  if (conv.status === 'resolved' || conv.status === 'closed') return { sent: false, reason: 'already_closed' };

  const text = buildReminder(conv.brand, conv.awb, conv.language);
  const guarded = guardOutgoingReply(text, conv.language);
  recordMessage({
    conversationId: conv.id,
    role: 'agent',
    rawText: guarded.text,
    maskedText: maskPii(guarded.text).masked,
    redactions: [],
  });
  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE conversations
    SET reminder_sent = 1, status = 'human_takeover', human_takeover = 0,
        outcome_action = COALESCE(outcome_action, 'no_reply'), updated_at = ?
    WHERE id = ?
  `).run(nowIso, conv.id);

  addTimelineEvent({
    conversationId: conv.id,
    awb: conv.awb,
    eventType: 'REMINDER_SENT',
    title: '1/1 reminder sent — handed to ops queue',
    detail: 'Per anti-spam policy, only 1 reminder is sent. Eligible for Voice Rescue or human desk follow-up.',
    actor: 'agent',
  });

  return { sent: true, message: guarded.text };
}
