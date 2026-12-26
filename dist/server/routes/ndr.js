import { Router } from 'express';
import { z } from 'zod';
import { getDb, addTimelineEvent } from '../db.js';
import { config } from '../config.js';
import { startConversation, handleCustomerMessage, getConversation, getConversationMessages, getConversationTimeline, getConversationTmsKey, sendOneReminder, storeConversationTmsKey, } from '../agent.js';
import { TmsClient, createSandboxTenant } from '../tmsClient.js';
import { buildVoiceRescueScript, logVoiceRescueCall } from '../voice.js';
import { maskPii } from '../safety.js';
export const ndrRouter = Router();
// List conversations with rich filters for Ops Console
ndrRouter.get('/', (req, res) => {
    const db = getDb();
    const { status, reason, brand, language, search } = req.query;
    const clauses = [];
    const args = [];
    if (status && status !== 'all') {
        clauses.push('status = ?');
        args.push(String(status));
    }
    if (reason && reason !== 'all') {
        clauses.push('reason_code = ?');
        args.push(String(reason));
    }
    if (brand && brand !== 'all') {
        clauses.push('brand = ?');
        args.push(String(brand));
    }
    if (language && language !== 'all') {
        clauses.push('language = ?');
        args.push(String(language));
    }
    if (search && String(search).trim()) {
        const q = `%${String(search).trim()}%`;
        clauses.push('(awb LIKE ? OR customer_name LIKE ? OR brand LIKE ? OR customer_city LIKE ?)');
        args.push(q, q, q, q);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
        .prepare(`SELECT * FROM conversations ${where} ORDER BY updated_at DESC LIMIT 200`)
        .all(...args);
    res.json({ conversations: rows });
});
// Get full conversation detail: metadata + messages + timeline
ndrRouter.get('/:id', (req, res) => {
    const conv = getConversation(req.params.id);
    if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
    }
    const messages = getConversationMessages(conv.id);
    const timeline = getConversationTimeline(conv.id);
    res.json({ conversation: conv, messages, timeline });
});
// Start a new conversation (either from live TMS sandbox or custom demo NDR)
ndrRouter.post('/start-sandbox', async (req, res) => {
    const schema = z.object({
        reason_code: z
            .enum(['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'FUTURE_DELIVERY_REQUESTED', 'CUSTOMER_REFUSED', 'COD_NOT_READY'])
            .default('CUSTOMER_NOT_REACHABLE'),
        language: z.enum(['en', 'hinglish', 'hi', 'ta']).default('en'),
        customer_name: z.string().min(1).default('Priya Nair'),
        tms_api_key: z.string().optional(),
        use_live_tms: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten() });
        return;
    }
    try {
        let apiKey = parsed.data.tms_api_key || config.tmsApiKey;
        let ndr;
        if (parsed.data.use_live_tms) {
            if (!apiKey) {
                const tenant = await createSandboxTenant(`dellivery-demo-${Date.now()}`);
                apiKey = tenant.api_key;
            }
            const client = new TmsClient({ apiKey, enableChaos: true });
            ndr = await client.createSandboxNdr({
                reason_code: parsed.data.reason_code,
                language: parsed.data.language,
                customer_name: parsed.data.customer_name,
            });
        }
        else {
            const randAwb = `DLVDEMO${Math.floor(100000 + Math.random() * 900000)}`;
            ndr = {
                ndr_id: `NDRDEMO${Math.floor(10000 + Math.random() * 90000)}`,
                awb: randAwb,
                brand: 'Wakefit',
                reason_code: parsed.data.reason_code,
                courier_remark: 'Demo simulated failure',
                attempt_no: 1,
                attempted_at: new Date().toISOString(),
                payment_mode: 'COD',
                cod_amount: 899,
                customer: { name: parsed.data.customer_name, phone: '9876543210', preferred_language: parsed.data.language },
                address: { line1: '42, Indiranagar 100ft Rd', city: 'Bengaluru', pincode: '560038' },
                items: [{ sku: 'SKU-DEMO', name: 'Ergonomic Cushion', qty: 1 }],
            };
        }
        const started = await startConversation({
            ndr,
            tmsApiKey: apiKey || undefined,
            source: parsed.data.use_live_tms ? 'live_sandbox' : 'local_demo',
        });
        if (apiKey)
            storeConversationTmsKey(started.conversationId, apiKey);
        const conv = getConversation(started.conversationId);
        res.status(201).json({
            conversation_id: started.conversationId,
            conversation: conv,
            messages: started.messages,
            live_tms: Boolean(parsed.data.use_live_tms),
        });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create sandbox NDR' });
    }
});
// Send a customer message (used by WhatsApp Web Simulator)
ndrRouter.post('/:id/customer-message', async (req, res) => {
    const schema = z.object({ text: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Message text required' });
        return;
    }
    const conv = getConversation(req.params.id);
    if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
    }
    try {
        const apiKey = getConversationTmsKey(conv.id) || config.tmsApiKey || '';
        const tmsClient = apiKey ? new TmsClient({ apiKey, enableChaos: true }) : null;
        const result = await handleCustomerMessage({
            conversationId: conv.id,
            text: parsed.data.text,
            tmsClient,
        });
        res.json({
            replies: result.messages,
            action: result.action,
            conversation: getConversation(conv.id),
            messages: getConversationMessages(conv.id),
            timeline: getConversationTimeline(conv.id),
        });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to process message' });
    }
});
// Toggle Human Takeover (M5)
ndrRouter.post('/:id/takeover', (req, res) => {
    const schema = z.object({ active: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Boolean "active" required' });
        return;
    }
    const conv = getConversation(req.params.id);
    if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
    }
    const db = getDb();
    const nextStatus = parsed.data.active
        ? 'human_takeover'
        : conv.outcome_action && ['reattempt', 'address_update', 'prepaid', 'rto'].includes(conv.outcome_action)
            ? 'resolved'
            : 'open';
    db.prepare(`UPDATE conversations SET human_takeover = ?, status = ?, updated_at = ? WHERE id = ?`).run(parsed.data.active ? 1 : 0, nextStatus, new Date().toISOString(), conv.id);
    addTimelineEvent({
        conversationId: conv.id,
        awb: conv.awb,
        eventType: parsed.data.active ? 'HUMAN_TAKEOVER_ON' : 'HUMAN_TAKEOVER_OFF',
        title: parsed.data.active ? 'Human ops agent took over chat' : 'Handed conversation back to AI agent',
        detail: parsed.data.active ? 'AI auto-replies paused until released.' : 'AI auto-replies resumed.',
        actor: 'ops',
    });
    res.json({ conversation: getConversation(conv.id), timeline: getConversationTimeline(conv.id) });
});
// Human ops manual reply (M5)
ndrRouter.post('/:id/ops-reply', (req, res) => {
    const schema = z.object({ text: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Reply text required' });
        return;
    }
    const conv = getConversation(req.params.id);
    if (!conv) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
    }
    if (conv.opted_out === 1) {
        res.status(409).json({ error: 'Cannot message customer: opted out (STOP).' });
        return;
    }
    const db = getDb();
    const masked = maskPii(parsed.data.text);
    db.prepare(`
    INSERT INTO messages (conversation_id, role, raw_text, masked_text, pii_redacted, redactions_json, channel, created_at)
    VALUES (?, 'ops', ?, ?, ?, ?, 'whatsapp', ?)
  `).run(conv.id, parsed.data.text, masked.masked, masked.hadPii ? 1 : 0, JSON.stringify(masked.redactions), new Date().toISOString());
    db.prepare(`UPDATE conversations SET human_takeover = 1, updated_at = ? WHERE id = ?`).run(new Date().toISOString(), conv.id);
    addTimelineEvent({
        conversationId: conv.id,
        awb: conv.awb,
        eventType: 'OPS_REPLY_SENT',
        title: 'Human ops agent replied',
        detail: masked.masked.slice(0, 120),
        actor: 'ops',
    });
    res.json({
        conversation: getConversation(conv.id),
        messages: getConversationMessages(conv.id),
        timeline: getConversationTimeline(conv.id),
    });
});
// Send max-1 reminder (M3)
ndrRouter.post('/:id/reminder', (req, res) => {
    const result = sendOneReminder(req.params.id);
    if (!result.sent) {
        res.status(409).json({ error: result.reason || 'Reminder not sent' });
        return;
    }
    res.json({
        ...result,
        conversation: getConversation(req.params.id),
        messages: getConversationMessages(req.params.id),
        timeline: getConversationTimeline(req.params.id),
    });
});
// Bonus: Voice Rescue script + TwiML preview
ndrRouter.get('/:id/voice-script', (req, res) => {
    const script = buildVoiceRescueScript(req.params.id);
    if (!script) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
    }
    res.json(script);
});
// Bonus: Log simulated / real outbound voice rescue call
ndrRouter.post('/:id/voice-call', (req, res) => {
    const schema = z.object({
        outcome: z.enum(['answered_reattempt', 'answered_address', 'answered_rto', 'no_answer']).default('answered_reattempt'),
        duration_sec: z.number().int().min(1).max(600).default(28),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid voice call outcome' });
        return;
    }
    logVoiceRescueCall({
        conversationId: req.params.id,
        outcome: parsed.data.outcome,
        durationSec: parsed.data.duration_sec,
    });
    res.json({
        ok: true,
        conversation: getConversation(req.params.id),
        timeline: getConversationTimeline(req.params.id),
    });
});
// Quick pincode check endpoint (Bonus)
ndrRouter.get('/tools/pincode/:pincode', async (req, res) => {
    const pin = req.params.pincode.trim();
    const apiKey = req.query.tms_api_key || config.tmsApiKey;
    if (apiKey) {
        try {
            const client = new TmsClient({ apiKey });
            const result = await client.checkPincode(pin);
            res.json({ ...result, source: 'tms_live' });
            return;
        }
        catch {
            // fall through to structural check
        }
    }
    const valid = /^\d{6}$/.test(pin);
    const serviceable = valid && /^[1-8]\d{5}$/.test(pin);
    res.json({ pincode: pin, valid, serviceable, source: 'structural_fallback' });
});
