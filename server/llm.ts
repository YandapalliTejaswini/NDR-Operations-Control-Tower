import { config } from './config.js';
import { maskPii, maskShipmentForPrompt, checkNoForbiddenPromises } from './safety.js';

export interface LlmIntentHint {
  intent: 'reattempt' | 'address_update' | 'prepaid' | 'rto' | 'opt_out' | 'abuse' | 'discount_demand' | 'off_topic' | 'confirm' | 'reject' | 'unknown';
  dayOffset?: number | null;
  slot?: 'morning' | 'afternoon' | 'evening' | null;
  line1?: string | null;
  landmark?: string | null;
  pincode?: string | null;
  costInr: number;
  tokensUsed: number;
  maskedPrompt: string;
}

// Approx pricing in INR (USD/INR ~ 84)
const GEMINI_FLASH_INR_PER_1K_INPUT = 0.0084;   // ~$0.10 / 1M
const GEMINI_FLASH_INR_PER_1K_OUTPUT = 0.0336;  // ~$0.40 / 1M
const OPENAI_MINI_INR_PER_1K_INPUT = 0.0126;    // ~$0.15 / 1M
const OPENAI_MINI_INR_PER_1K_OUTPUT = 0.0504;   // ~$0.60 / 1M

export function isLlmEnabled(): boolean {
  if (config.llmProvider === 'gemini' && config.geminiApiKey) return true;
  if (config.llmProvider === 'openai' && config.openaiApiKey) return true;
  return false;
}

/**
 * Optional PII-safe LLM intent classifier (used only as fallback when deterministic NLU is uncertain).
 * Guarantees zero raw phone numbers, emails, or street addresses leave the server.
 */
export async function classifyWithLlm(params: {
  text: string;
  shipment: {
    awb: string;
    brand: string;
    reason_code: string;
    cod_amount?: number;
    customer?: { name?: string; phone?: string };
    address?: { line1?: string; city?: string; pincode?: string };
  };
  language: string;
}): Promise<LlmIntentHint | null> {
  if (!isLlmEnabled()) return null;

  const maskedShipment = maskShipmentForPrompt(params.shipment);
  const maskedText = maskPii(params.text, params.shipment.customer?.phone, params.shipment.address?.line1).masked;

  const systemPrompt = `You are a structured NLU extractor for Dellivery NDR rescue.
Return ONLY valid JSON: {"intent":"reattempt|address_update|prepaid|rto|opt_out|abuse|discount_demand|off_topic|confirm|reject|unknown","dayOffset":null|0|1|2|3,"slot":null|"morning"|"afternoon"|"evening","line1":null|string,"landmark":null|string,"pincode":null|string}.
Never promise refunds, discounts, or free delivery.`;

  const userPrompt = `Shipment: ${JSON.stringify(maskedShipment)}\nLanguage: ${params.language}\nCustomer message: ${maskedText}`;
  const fullMaskedPrompt = `${systemPrompt}\n${userPrompt}`;

  try {
    if (config.llmProvider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: fullMaskedPrompt }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 160, responseMimeType: 'application/json' },
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<LlmIntentHint>;
      const inTok = data.usageMetadata?.promptTokenCount || 180;
      const outTok = data.usageMetadata?.candidatesTokenCount || 45;
      const costInr = (inTok / 1000) * GEMINI_FLASH_INR_PER_1K_INPUT + (outTok / 1000) * GEMINI_FLASH_INR_PER_1K_OUTPUT;
      return {
        intent: parsed.intent || 'unknown',
        dayOffset: parsed.dayOffset ?? null,
        slot: parsed.slot ?? null,
        line1: parsed.line1 ?? null,
        landmark: parsed.landmark ?? null,
        pincode: parsed.pincode ?? null,
        costInr,
        tokensUsed: inTok + outTok,
        maskedPrompt: fullMaskedPrompt,
      };
    }

    if (config.llmProvider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.openaiApiKey}`,
        },
        body: JSON.stringify({
          model: config.openaiModel,
          temperature: 0,
          max_tokens: 160,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const raw = data.choices?.[0]?.message?.content;
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<LlmIntentHint>;
      const inTok = data.usage?.prompt_tokens || 180;
      const outTok = data.usage?.completion_tokens || 45;
      const costInr = (inTok / 1000) * OPENAI_MINI_INR_PER_1K_INPUT + (outTok / 1000) * OPENAI_MINI_INR_PER_1K_OUTPUT;
      return {
        intent: parsed.intent || 'unknown',
        dayOffset: parsed.dayOffset ?? null,
        slot: parsed.slot ?? null,
        line1: parsed.line1 ?? null,
        landmark: parsed.landmark ?? null,
        pincode: parsed.pincode ?? null,
        costInr,
        tokensUsed: inTok + outTok,
        maskedPrompt: fullMaskedPrompt,
      };
    }
  } catch {
    return null;
  }

  return null;
}

export function guardOutgoingReply(reply: string, lang: string): { text: string; blocked: boolean; reason: string | null } {
  const check = checkNoForbiddenPromises(reply, lang);
  return {
    text: check.sanitized,
    blocked: !check.safe,
    reason: check.violatedPattern,
  };
}
