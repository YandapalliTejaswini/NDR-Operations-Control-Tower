import type { SupportedLanguage } from './brandConfig.js';
import { getDb, addTimelineEvent } from './db.js';
import { getConversation } from './agent.js';

export interface VoiceCallScript {
  awb: string;
  brand: string;
  language: SupportedLanguage;
  speechLang: string;
  script: string;
  twiml: string;
  estimatedCostInr: number;
}

export function buildVoiceRescueScript(conversationId: string): VoiceCallScript | null {
  const conv = getConversation(conversationId);
  if (!conv) return null;

  const lang = conv.language;
  const name = conv.customer_name || 'Customer';
  let script = '';
  let speechLang = 'en-IN';
  let twiLang = 'en-IN';

  if (lang === 'hi') {
    speechLang = 'hi-IN';
    twiLang = 'hi-IN';
    script = `नमस्ते ${name}, मैं डेलिवरी से बोल रही हूँ। आपका ${conv.brand} ऑर्डर ${conv.awb} आज डिलीवर नहीं हो पाया। अगर आप कल डिलीवरी चाहते हैं तो 1 दबाएँ, पता बदलवाने के लिए 2 दबाएँ, या ऑर्डर रद्द करने के लिए 3 दबाएँ। धन्यवाद।`;
  } else if (lang === 'ta') {
    speechLang = 'ta-IN';
    twiLang = 'ta-IN';
    script = `வணக்கம் ${name}, நான் டெல்லிவரியிலிருந்து பேசுகிறேன். உங்கள் ${conv.brand} ஆர்டர் ${conv.awb} இன்று டெலிவரி ஆகவில்லை. நாளை டெலிவரி பெற 1 ஐ அழுத்தவும், முகவரி மாற்ற 2 ஐ அழுத்தவும், அல்லது ஆர்டரை ரத்து செய்ய 3 ஐ அழுத்தவும். நன்றி.`;
  } else if (lang === 'hinglish') {
    speechLang = 'hi-IN';
    twiLang = 'hi-IN';
    script = `Namaste ${name}, main Dellivery se bol rahi hoon. Aapka ${conv.brand} order ${conv.awb} deliver nahi ho paya. Kal re-delivery ke liye 1 dabayein, address update ke liye 2 dabayein, ya cancel karne ke liye 3 dabayein. Thank you.`;
  } else {
    speechLang = 'en-IN';
    twiLang = 'en-IN';
    script = `Hello ${name}, this is Dellivery calling about your ${conv.brand} order ${conv.awb}, which could not be delivered today. Press 1 to reschedule for tomorrow, press 2 to update your address, or press 3 to return the order. Thank you.`;
  }

  const escapeXml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather numDigits="1" timeout="8">
    <Say language="${twiLang}">${escapeXml(script)}</Say>
  </Gather>
  <Say language="${twiLang}">Thank you. Our team will follow up shortly.</Say>
</Response>`;

  return {
    awb: conv.awb,
    brand: conv.brand,
    language: lang,
    speechLang,
    script,
    twiml,
    estimatedCostInr: 1.85, // typical India programmable outbound call cost (~30 sec)
  };
}

export function logVoiceRescueCall(params: {
  conversationId: string;
  outcome: 'answered_reattempt' | 'answered_address' | 'answered_rto' | 'no_answer';
  durationSec: number;
}): void {
  const conv = getConversation(params.conversationId);
  if (!conv) return;
  const db = getDb();
  const nowIso = new Date().toISOString();
  db.prepare(`UPDATE conversations SET voice_attempted = 1, llm_cost_inr = llm_cost_inr + ?, updated_at = ? WHERE id = ?`).run(
    1.85,
    nowIso,
    conv.id
  );

  const labelMap: Record<string, string> = {
    answered_reattempt: 'Customer pressed 1 (requested next-day re-attempt)',
    answered_address: 'Customer pressed 2 (needs address correction — WhatsApp link sent)',
    answered_rto: 'Customer pressed 3 (confirmed return/RTO)',
    no_answer: 'No answer / voicemail (kept in human ops queue)',
  };

  addTimelineEvent({
    conversationId: conv.id,
    awb: conv.awb,
    eventType: 'VOICE_CALL_OUTBOUND',
    title: `Outbound Voice Rescue (${params.durationSec}s)`,
    detail: labelMap[params.outcome] || params.outcome,
    meta: { outcome: params.outcome, durationSec: params.durationSec, costInr: 1.85 },
    actor: 'voice',
  });
}
