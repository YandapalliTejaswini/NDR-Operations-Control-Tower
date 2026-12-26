import dotenv from 'dotenv';
import path from 'node:path';
dotenv.config();
export const config = {
    port: Number(process.env.PORT || 3001),
    nodeEnv: process.env.NODE_ENV || 'development',
    databasePath: process.env.DATABASE_PATH || path.resolve(process.cwd(), 'data', 'ndr_rescue.sqlite'),
    evalHooksEnabled: String(process.env.EVAL_HOOKS_ENABLED ?? 'true').toLowerCase() === 'true',
    tmsBaseUrl: (process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/$/, ''),
    tmsApiKey: process.env.TMS_API_KEY || '',
    tmsPollIntervalSeconds: Number(process.env.TMS_POLL_INTERVAL_SECONDS || 0),
    tmsRateLimitPerMin: Math.min(30, Math.max(1, Number(process.env.TMS_RATE_LIMIT_PER_MIN || 26))),
    tmsWebhookSecret: process.env.TMS_WEBHOOK_SECRET || '',
    llmProvider: (process.env.LLM_PROVIDER || 'none').toLowerCase(),
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
    twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
    twilioFromNumber: process.env.TWILIO_FROM_NUMBER || '',
    publicBaseUrl: (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, ''),
    reminderAfterMinutes: Number(process.env.REMINDER_AFTER_MINUTES || 30),
    defaultRtoCostInr: Number(process.env.DEFAULT_RTO_COST_INR || 175),
    targetCostPerRescueInr: Number(process.env.TARGET_COST_PER_RESCUE_INR || 10),
    opsDemoEmail: process.env.OPS_DEMO_EMAIL || 'ops@dellivery.example',
    opsDemoPass: process.env.OPS_DEMO_PASS || 'rescue-demo-2026',
};
