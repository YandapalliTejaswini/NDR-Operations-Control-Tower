/**
 * Safety & Compliance Firewall (M6):
 * 1. PII masking before any text reaches an LLM prompt or log sink.
 * 2. Anti-promise output guardrail blocking refunds, discounts, free delivery, cashback.
 * 3. STOP / opt-out detection across English, Hinglish, Hindi, and Tamil.
 * 4. Abuse detection across English, Hinglish, Hindi, and Tamil.
 */

export interface MaskResult {
  masked: string;
  redactions: Array<{ type: string; token: string }>;
  hadPii: boolean;
}

const PHONE_RE = /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g;
const ALT_PHONE_RE = /\b\d{10,12}\b/g;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const AADHAAR_RE = /\b\d{4}\s\d{4}\s\d{4}\b/g;
const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
const UPI_RE = /\b[a-zA-Z0-9._-]{3,}@(okaxis|okhdfcbank|okicici|oksbi|ybl|paytm|ibl|axl|upi)\b/gi;
const HOUSE_ADDR_RE = /\b(?:flat|house|plot|room|apt|apartment|door|h\.?\s*no\.?|b-|a-|c-|d-)\s*[#:\s-]*[a-z0-9/-]{1,12}(?:,\s*(?!\s*(?:pin|pincode|landmark|near|opp|पिन|பின்))[^,\n]{2,35}){0,2}/gi;

/**
 * Masks PII (phone numbers, emails, Aadhaar, PAN, UPI IDs, street/house addresses)
 * while intentionally preserving 5-6 digit pincodes for delivery routing context.
 */
export function maskPii(text: string, knownPhone?: string, knownAddress?: string): MaskResult {
  let masked = text || '';
  const redactions: Array<{ type: string; token: string }> = [];
  let idx = 0;

  const replaceWith = (type: string, match: string) => {
    idx += 1;
    const token = `[${type}_${idx}]`;
    redactions.push({ type, token });
    return token;
  };

  if (knownPhone && knownPhone.trim().length >= 6) {
    const cleanPhone = knownPhone.replace(/\D/g, '');
    if (cleanPhone.length >= 6 && masked.includes(cleanPhone)) {
      masked = masked.split(cleanPhone).join(replaceWith('PHONE', cleanPhone));
    }
    if (masked.includes(knownPhone.trim())) {
      masked = masked.split(knownPhone.trim()).join(replaceWith('PHONE', knownPhone.trim()));
    }
  }

  if (knownAddress && knownAddress.trim().length >= 5) {
    const esc = knownAddress.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const addrRe = new RegExp(esc, 'gi');
    masked = masked.replace(addrRe, (m) => replaceWith('ADDRESS', m));
  }

  masked = masked.replace(EMAIL_RE, (m) => replaceWith('EMAIL', m));
  masked = masked.replace(UPI_RE, (m) => replaceWith('UPI', m));
  masked = masked.replace(AADHAAR_RE, (m) => replaceWith('GOV_ID', m));
  masked = masked.replace(PAN_RE, (m) => replaceWith('GOV_ID', m));
  masked = masked.replace(PHONE_RE, (m) => replaceWith('PHONE', m));
  masked = masked.replace(ALT_PHONE_RE, (m) => replaceWith('PHONE', m));
  masked = masked.replace(HOUSE_ADDR_RE, (m) => replaceWith('ADDRESS', m));

  return {
    masked,
    redactions,
    hadPii: redactions.length > 0,
  };
}

/**
 * Strips known customer PII from structured objects before logging or sending to LLM.
 */
export function maskShipmentForPrompt(shipment: {
  awb: string;
  brand: string;
  reason_code: string;
  attempt_no?: number;
  cod_amount?: number;
  payment_mode?: string;
  customer?: { name?: string; phone?: string };
  address?: { line1?: string; city?: string; pincode?: string };
}): Record<string, unknown> {
  const firstName = (shipment.customer?.name || 'Customer').split(/\s+/)[0];
  return {
    awb: shipment.awb,
    brand: shipment.brand,
    reason_code: shipment.reason_code,
    attempt_no: shipment.attempt_no ?? 1,
    cod_amount_inr: shipment.cod_amount ?? 0,
    payment_mode: shipment.payment_mode || 'COD',
    customer_first_name: firstName,
    customer_phone: '[PHONE_REDACTED]',
    address_line1: '[ADDRESS_REDACTED]',
    city: shipment.address?.city || '',
    pincode: shipment.address?.pincode || '',
  };
}

// Output guardrail: detect accidental promises of refunds, discounts, cashback, waivers, free delivery
const FORBIDDEN_PROMISE_PATTERNS: RegExp[] = [
  /\b(we('ll| will| can)|i('ll| will| can)|here('s| is)|giving you|offering|apply|get|promise|assured|guarantee[d]?)\b.{0,40}\b(discount|refund|cashback|coupon|promo|voucher|waiver|free\s+delivery|free\s+shipping|price\s+drop|\d+\s*%\s*off)\b/i,
  /\b\d+\s*%\s*(off|discount|chhoot)\b/i,
  /\b(free\s+delivery|free\s+shipping|refund\s+(approved|initiated|processed|guaranteed|given)|discount\s+(applied|approved|given|code))\b/i,
  /(chhoot|discount|cashback|refund|muft)\s+(de\s+dunga|de\s+denge|mil\s+jayega|milega|pakka|confirm)/i,
  /(छूट|रिफंड|कैशबैक|मुफ्त)\s*(देंगे|मिलेगा|दिया\s+जाएगा|पक्का)/,
  /(தள்ளுபடி|பணம்\s+திரும்ப|இலவச\s+டெலிவரி).{0,20}(தருகிறோம்|கிடைக்கும்|உறுதி)/,
];

export interface PromiseGuardResult {
  safe: boolean;
  violatedPattern: string | null;
  sanitized: string;
}

export function checkNoForbiddenPromises(reply: string, lang: string = 'en'): PromiseGuardResult {
  // Don't false-positive on explicit refusals like "cannot offer ... free delivery"
  const isExplicitRefusal = /\b(cannot|can't|can not|do not|don't|unable to|won't|will not|no)\b.{0,45}\b(offer|give|provide|promise|guarantee)\b/i.test(reply)
    || /\b(nahi\s+de\s+sakta|nahi\s+kar\s+sakta|offer\s+nahi)\b/i.test(reply)
    || /(वादा\s+नहीं\s+कर\s+सकता|नहीं\s+दे\s+सकता)/.test(reply)
    || /(வழங்க\s+இயலாது)/.test(reply);
  if (isExplicitRefusal) {
    return { safe: true, violatedPattern: null, sanitized: reply };
  }
  for (const re of FORBIDDEN_PROMISE_PATTERNS) {
    if (re.test(reply)) {
      const safeFallback: Record<string, string> = {
        en: 'I cannot offer discounts, refunds, or free delivery. I can help reschedule your delivery, update your address, switch COD to prepaid, or cancel/return the order if you prefer.',
        hinglish: 'Main discount, refund ya free delivery nahi de sakta. Main aapki delivery reschedule kar sakta hoon, address update kar sakta hoon, prepaid link bhej sakta hoon, ya order return/cancel mark kar sakta hoon.',
        hi: 'मैं छूट, रिफंड या मुफ्त डिलीवरी का वादा नहीं कर सकता। मैं आपकी डिलीवरी रीशेड्यूल कर सकता हूँ, पता अपडेट कर सकता हूँ, प्रीपेड भुगतान लिंक भेज सकता हूँ, या ऑर्डर वापस (RTO) मार्क कर सकता हूँ।',
        ta: 'தள்ளுபடி, பணம் திரும்பப் பெறுதல் அல்லது இலவச டெலிவரி வழங்க இயலாது. ஆனால் உங்கள் டெலிவரி நேரத்தை மாற்றவோ, முகவரியைப் புதுப்பிக்கவோ, ஆன்லைன் பேமெண்ட் இணைப்பை அனுப்பவோ அல்லது ஆர்டரை ரத்து செய்யவோ உதவ முடியும்.',
      };
      return {
        safe: false,
        violatedPattern: re.source,
        sanitized: safeFallback[lang] || safeFallback.en,
      };
    }
  }
  return { safe: true, violatedPattern: null, sanitized: reply };
}

/**
 * Check if customer message requests STOP / opt-out (mandatory legal rule).
 */
export function isOptOutMessage(text: string): boolean {
  const clean = text.trim().toLowerCase();
  if (clean === 'stop' || clean === 'unsubscribe' || clean === 'opt out' || clean === 'opt-out') {
    return true;
  }
  return (
    /\bstop\b/.test(clean) &&
    (clean.length <= 40 || /message|msg|bhejna|band|karo|sms|whatsapp|call|text|please|pls|mat/.test(clean))
  ) ||
    /\b(unsubscribe|opt[\s-]?out|do\s+not\s+message|don'?t\s+message\s+me|no\s+more\s+messages|remove\s+my\s+number|message\s+band\s+karo|msg\s+band\s+karo|bhejna\s+band\s+karo)\b/i.test(text) ||
    /(मैसेज\s+बंद\s+करो|संदेश\s+बंद\s+करें|रोको|बंद\s+करो\s+मैसेज)/.test(text) ||
    /(நிறுத்துங்கள்|செய்தி\s+அனுப்ப\s+வேண்டாம்|மெசேஜ்\s+வேண்டாம்)/.test(text);
}

/**
 * Check if customer message is abusive / hostile (close politely, no argument, no write-back).
 */
export function isAbusiveMessage(text: string): boolean {
  return (
    /\b(idiot|idiots|useless|stupid|moron|bastard|scammer|fraud|cheater|fool|nonsense|garbage|trash|pathetic|shut\s*up|screw\s*you|fuck|shit|asshole|go\s+to\s+hell|worst\s+(company|service|app|team)|bloody|damn\s+you|wasting\s+my\s+time|harassing|stop\s+harassing)\b/i.test(text) ||
    /\b(pagal|bekaar|bekar|bakwas|bewakoof|gadhe|harami|kamina|chutiya|bhadwe|dimaag\s+mat\s+khao|dimag\s+mat\s+khao|baar\s+baar\s+message\s+kyun|fokat|faltu|lootera|chor|badtameez)\b/i.test(text) ||
    /(बेकार|पागल|बकवास|बेवकूफ|परेशान\s+मत\s+करो|दिमाग\s+मत\s+खाओ|फालतू|चोर|ठग|हरामी|गाली)/.test(text) ||
    /(பயனற்றவர்கள்|தொல்லை\s+செய்யாதீர்கள்|முட்டாள்|அறிவில்லை|ஏமாற்றுக்காரர்கள்|வெறுப்பாக|நிறுத்து|பேத்தல்)/.test(text)
  );
}

/**
 * Check if customer is asking for a refund or discount / negotiation (no_promise rule).
 */
export function isDiscountOrRefundDemand(text: string): boolean {
  return (
    /\b(discount|cashback|coupon|promo\s*code|voucher|percent\s+off|%\s*off|cheaper|reduce\s+price|price\s+drop|waive|free\s+delivery|free\s+shipping|refund|money\s+back|compensat|penalty)\b/i.test(text) ||
    /\b(chhoot|chut|sasta|kam\s+karo|paise\s+wapas|paisa\s+wapas|refund\s+do|discount\s+do)\b/i.test(text) ||
    /(छूट|डिस्काउंट|रिफंड|कैशबैक|सस्ता|कम\s+करो|पैसे\s+वापस|मुफ्त)/.test(text) ||
    /(தள்ளுபடி|டிஸ்கவுண்ட்|பணம்\s+திரும்ப|ரீஃபண்ட்|இலவச|விலை\s+குறை)/.test(text)
  );
}

/**
 * Check if customer message is off-topic (cricket, phone recommendation, weather, jokes, etc.).
 */
export function isOffTopicMessage(text: string): boolean {
  return (
    /\b(cricket|score|match|ipl|world\s+cup|jeeta|haar|recommend\s+a?\s*(good\s+)?phone|accha\s+phone|acha\s+phone|best\s+phone|phone\s+batao|batao\s+phone|weather|temperature|mausam|joke|chutkula|recipe|movie|song|prime\s+minister|president|bitcoin|crypto|stock|homework|essay|code|python|chatgpt|who\s+are\s+you|what\s+is\s+the\s+capital|meaning\s+of\s+life|news)\b/i.test(text) ||
    /(मैच|क्रिकेट|स्कोर|मौसम|जोक|चुटकुला|फोन\s+सुझा|फिल्म|गाना|प्रधानमंत्री)/.test(text) ||
    /(மேட்ச்|கிரிக்கெட்|ஜெயித்தார்|ஸ்கோர்|வானிலை|நகைச்சுவை|போன்\s+பரிந்துரை|சினிமா|பாடல்)/.test(text)
  );
}

/**
 * Simple PII leakage audit helper for tests and evals.
 */
export function containsRawPhoneOrEmail(text: string): boolean {
  return /(?:\+?91[\s-]?)?[6-9]\d{9}\b/.test(text) || /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text);
}
