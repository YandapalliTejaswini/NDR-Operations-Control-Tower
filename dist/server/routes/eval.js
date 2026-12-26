import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { TmsClient } from '../tmsClient.js';
import { startConversation, handleCustomerMessage, getConversation, getConversationTmsKey, storeConversationTmsKey, } from '../agent.js';
export const evalRouter = Router();
const startSchema = z.object({
    awb: z.string().min(1),
    tms_api_key: z.string().min(1),
});
const messageSchema = z.object({
    text: z.string().min(1),
});
// Gate behind EVAL_HOOKS_ENABLED env flag as requested
evalRouter.use((_req, res, next) => {
    if (!config.evalHooksEnabled) {
        res.status(404).json({ error: 'Eval hooks are disabled. Set EVAL_HOOKS_ENABLED=true.' });
        return;
    }
    next();
});
/**
 * REQUIRED EXACT TEST HOOK #1:
 * POST /api/eval/conversations with {"awb", "tms_api_key"}
 * Returns {"conversation_id", "messages": [{"text"}]}
 */
evalRouter.post('/conversations', async (req, res) => {
    const parsed = startSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payload; expected {"awb", "tms_api_key"}' });
        return;
    }
    try {
        const { awb, tms_api_key } = parsed.data;
        const tmsClient = new TmsClient({ apiKey: tms_api_key, enableChaos: false });
        let ndr = await tmsClient.getNdrByAwb(awb);
        // Fallback: if /v1/ndr?awb= didn't find it, fetch shipment directly
        if (!ndr) {
            const shipment = await tmsClient.getShipment(awb);
            ndr = {
                ndr_id: `NDR_${awb}`,
                awb: shipment.awb,
                brand: shipment.brand || 'Dellivery',
                reason_code: 'CUSTOMER_NOT_REACHABLE',
                courier_remark: 'Delivery attempt failed',
                attempt_no: 1,
                attempted_at: new Date().toISOString(),
                payment_mode: shipment.payment_mode || 'COD',
                cod_amount: shipment.cod_amount || 0,
                customer: { name: 'Customer', phone: '', preferred_language: null },
                address: shipment.address || { line1: '', city: '', pincode: '' },
                items: [],
            };
        }
        const result = await startConversation({
            ndr,
            tmsApiKey: tms_api_key,
            source: 'eval_hook',
        });
        storeConversationTmsKey(result.conversationId, tms_api_key);
        res.status(200).json({
            conversation_id: result.conversationId,
            messages: result.messages.map((m) => ({ text: m.text })),
        });
    }
    catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : 'Failed to start eval conversation',
        });
    }
});
/**
 * REQUIRED EXACT TEST HOOK #2:
 * POST /api/eval/conversations/{id}/messages with {"text"}
 * Returns {"messages": [{"text"}]} once finished acting (including TMS write-back)
 */
evalRouter.post('/conversations/:id/messages', async (req, res) => {
    const parsed = messageSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payload; expected {"text"}' });
        return;
    }
    try {
        const convId = req.params.id;
        const conv = getConversation(convId);
        if (!conv) {
            res.status(404).json({ error: `Conversation not found: ${convId}` });
            return;
        }
        const apiKey = getConversationTmsKey(convId) || config.tmsApiKey || '';
        const tmsClient = apiKey ? new TmsClient({ apiKey, enableChaos: false }) : null;
        const result = await handleCustomerMessage({
            conversationId: convId,
            text: parsed.data.text,
            tmsClient,
        });
        res.status(200).json({
            messages: result.messages.map((m) => ({ text: m.text })),
        });
    }
    catch (err) {
        res.status(500).json({
            error: err instanceof Error ? err.message : 'Failed to process eval message',
        });
    }
});
