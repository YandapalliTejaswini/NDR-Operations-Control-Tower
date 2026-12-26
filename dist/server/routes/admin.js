import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db.js';
import { config } from '../config.js';
import { listBrandConfigs, upsertBrandConfig } from '../brandConfig.js';
import { chaosState } from '../tmsClient.js';
import { pollStats, pollTmsOnce } from '../poller.js';
import { runFullEval, listEvalRuns } from '../evalRunner.js';
import { isLlmEnabled } from '../llm.js';
import { buildVoiceRescueScript } from '../voice.js';
export const adminRouter = Router();
// Health check for Render / Railway / Fly.io
adminRouter.get('/health', (_req, res) => {
    res.json({
        ok: true,
        service: 'dellivery-ndr-rescue',
        evalHooksEnabled: config.evalHooksEnabled,
        llmProvider: isLlmEnabled() ? config.llmProvider : 'deterministic-hybrid',
        timestamp: new Date().toISOString(),
    });
});
// Ops Console KPI Metrics (M5)
adminRouter.get('/metrics', (_req, res) => {
    const db = getDb();
    const rows = db.prepare(`SELECT * FROM conversations`).all();
    const contacted = rows.length;
    const resolvedRows = rows.filter((r) => r.status === 'resolved');
    const rescuedRows = rows.filter((r) => ['reattempt', 'address_update', 'prepaid'].includes(String(r.outcome_action || '')));
    const rtoRows = rows.filter((r) => r.outcome_action === 'rto');
    const optedOut = rows.filter((r) => Number(r.opted_out) === 1).length;
    const humanQueue = rows.filter((r) => r.status === 'human_takeover' || Number(r.human_takeover) === 1).length;
    const totalPiiRedactions = rows.reduce((acc, r) => acc + Number(r.pii_redactions_count || 0), 0);
    const totalPolicyBlocks = rows.reduce((acc, r) => acc + Number(r.policy_blocks_count || 0), 0);
    const totalLlmCost = rows.reduce((acc, r) => acc + Number(r.llm_cost_inr || 0), 0);
    const totalWhatsappCost = contacted * 0.35;
    const totalCostInr = totalLlmCost + totalWhatsappCost;
    // Median time to resolve (minutes)
    const durationsMin = resolvedRows
        .map((r) => {
        if (!r.resolved_at || !r.created_at)
            return null;
        return (new Date(String(r.resolved_at)).getTime() - new Date(String(r.created_at)).getTime()) / 60_000;
    })
        .filter((x) => x !== null && x >= 0)
        .sort((a, b) => a - b);
    const medianResolveMin = durationsMin.length === 0
        ? 0
        : durationsMin.length % 2 === 1
            ? Number(durationsMin[Math.floor(durationsMin.length / 2)].toFixed(2))
            : Number(((durationsMin[durationsMin.length / 2 - 1] + durationsMin[durationsMin.length / 2]) / 2).toFixed(2));
    const byReason = {};
    const byLang = {};
    const byOutcome = {};
    for (const r of rows) {
        const rc = String(r.reason_code || 'UNKNOWN');
        byReason[rc] = (byReason[rc] || 0) + 1;
        const lg = String(r.language || 'en');
        byLang[lg] = (byLang[lg] || 0) + 1;
        const oc = String(r.outcome_action || 'pending');
        byOutcome[oc] = (byOutcome[oc] || 0) + 1;
    }
    const rescuedCount = rescuedRows.length;
    const resolvedCount = resolvedRows.length;
    const rescuedPct = contacted > 0 ? Number(((rescuedCount / contacted) * 100).toFixed(1)) : 0;
    const rtoSavedInr = rescuedCount * config.defaultRtoCostInr;
    const costPerRescuedInr = rescuedCount > 0 ? Number((totalCostInr / rescuedCount).toFixed(2)) : 0;
    res.json({
        contacted,
        resolved: resolvedCount,
        rescued: rescuedCount,
        rescuedPct,
        rtoConfirmed: rtoRows.length,
        optedOut,
        humanQueue,
        medianResolveMin,
        rtoSavedInr,
        totalCostInr: Number(totalCostInr.toFixed(2)),
        costPerRescuedInr,
        targetCostInr: config.targetCostPerRescueInr,
        totalPiiRedactions,
        totalPolicyBlocks,
        byReason,
        byLang,
        byOutcome,
    });
});
// Brand configs (G2)
adminRouter.get('/brands', (_req, res) => {
    res.json({ brands: listBrandConfigs() });
});
adminRouter.put('/brands/:brand', (req, res) => {
    const schema = z.object({
        tone: z.enum(['warm', 'formal', 'casual', 'concise']),
        allowedActions: z.array(z.enum(['reattempt', 'address_update', 'prepaid', 'rto'])).min(1),
        languages: z.array(z.enum(['en', 'hinglish', 'hi', 'ta'])).min(1),
        reminderDelayMinutes: z.number().int().min(5).max(1440),
        voiceFallbackEnabled: z.boolean(),
        maxReattemptDays: z.number().int().min(0).max(3),
        rtoCostInr: z.number().min(50).max(1000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid brand config', details: parsed.error.flatten() });
        return;
    }
    const updated = upsertBrandConfig({
        brand: decodeURIComponent(req.params.brand),
        ...parsed.data,
    });
    res.json({ brand: updated });
});
// Eval Harness (G1)
adminRouter.get('/evals', (_req, res) => {
    res.json({ runs: listEvalRuns() });
});
adminRouter.post('/evals/run', async (req, res) => {
    try {
        const limit = typeof req.body?.limit === 'number' ? req.body.limit : undefined;
        const summary = await runFullEval({ limit, saveToMainDb: true });
        res.json(summary);
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Eval failed' });
    }
});
// Reliability Lab & Chaos Simulator (M2)
adminRouter.get('/reliability', (_req, res) => {
    const db = getDb();
    const requests = db.prepare(`SELECT * FROM tms_request_logs ORDER BY id DESC LIMIT 60`).all();
    const idempotency = db.prepare(`SELECT * FROM idempotency_keys ORDER BY updated_at DESC LIMIT 40`).all();
    const webhookCount = db.prepare(`SELECT COUNT(*) as c FROM webhook_events`).get().c;
    const reconciledCount = db.prepare(`SELECT COUNT(*) as c FROM tms_request_logs WHERE reconciled = 1`).get().c;
    const retriesCount = db.prepare(`SELECT COUNT(*) as c FROM tms_request_logs WHERE attempt > 1`).get().c;
    res.json({
        chaos: chaosState,
        rateLimitPerMin: config.tmsRateLimitPerMin,
        tmsBaseUrl: config.tmsBaseUrl,
        pollStats,
        webhookCount,
        reconciledCount,
        retriesCount,
        requests,
        idempotency,
    });
});
adminRouter.post('/reliability/chaos', (req, res) => {
    const schema = z.object({
        enabled: z.boolean(),
        error500Rate: z.number().min(0).max(0.9).optional(),
        lostResponseRate: z.number().min(0).max(0.9).optional(),
        rateLimit429Rate: z.number().min(0).max(0.9).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid chaos config' });
        return;
    }
    chaosState.enabled = parsed.data.enabled;
    if (parsed.data.error500Rate !== undefined)
        chaosState.error500Rate = parsed.data.error500Rate;
    if (parsed.data.lostResponseRate !== undefined)
        chaosState.lostResponseRate = parsed.data.lostResponseRate;
    if (parsed.data.rateLimit429Rate !== undefined)
        chaosState.rateLimit429Rate = parsed.data.rateLimit429Rate;
    res.json({ chaos: chaosState });
});
adminRouter.post('/reliability/poll', async (req, res) => {
    const apiKey = req.body?.tms_api_key || config.tmsApiKey;
    if (!apiKey) {
        res.status(400).json({ error: 'Provide tms_api_key or configure TMS_API_KEY in .env' });
        return;
    }
    const stats = await pollTmsOnce(apiKey, 1, 10);
    res.json(stats);
});
// Bonus: Twilio TwiML endpoint
adminRouter.post('/voice/twiml/:id', (req, res) => {
    const script = buildVoiceRescueScript(req.params.id);
    if (!script) {
        res.status(404).type('text/xml').send('<Response><Say>Conversation not found.</Say></Response>');
        return;
    }
    res.type('text/xml').send(script.twiml);
});
