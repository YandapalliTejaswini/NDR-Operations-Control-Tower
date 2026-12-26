import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { getDb } from './db.js';
import { ensureBrandConfigsSeeded } from './brandConfig.js';
import { startBackgroundPoller } from './poller.js';
import { evalRouter } from './routes/eval.js';
import { ndrRouter } from './routes/ndr.js';
import { webhooksRouter } from './routes/webhooks.js';
import { adminRouter } from './routes/admin.js';
import { startConversation, handleCustomerMessage, sendOneReminder } from './agent.js';
import { isLlmEnabled } from './llm.js';
export function createApp() {
    getDb();
    ensureBrandConfigsSeeded();
    const app = express();
    app.use(cors());
    app.use(express.json({ limit: '1mb' }));
    // Required exact automated test hooks
    app.use('/api/eval', evalRouter);
    // Ops console, WhatsApp simulator & Voice endpoints
    app.use('/api/ndr', ndrRouter);
    // TMS webhook receiver
    app.use('/api/webhooks', webhooksRouter);
    // Metrics, brand configs, eval runner, chaos simulator, health
    app.use('/api', adminRouter);
    // Serve built React SPA in production
    const clientDist = path.resolve(process.cwd(), 'dist', 'client');
    if (fs.existsSync(clientDist)) {
        app.use(express.static(clientDist));
        app.get('*', (req, res) => {
            if (req.path.startsWith('/api/')) {
                res.status(404).json({ error: 'API route not found' });
                return;
            }
            res.sendFile(path.join(clientDist, 'index.html'));
        });
    }
    return app;
}
async function seedInitialDemoIfEmpty() {
    const db = getDb();
    const count = db.prepare(`SELECT COUNT(*) as c FROM conversations`).get().c;
    if (count > 0)
        return;
    // Seed 6 rich, realistic multilingual showcase conversations across all failure reasons
    const demoSpecs = [
        {
            ndr: {
                ndr_id: 'NDRDEMO1001', awb: 'DLVIND100041', brand: 'Wakefit',
                reason_code: 'ADDRESS_ISSUE', courier_remark: 'House number missing, landmark unclear',
                attempt_no: 2, attempted_at: new Date(Date.now() - 1800_000).toISOString(),
                payment_mode: 'COD', cod_amount: 1499,
                customer: { name: 'Rohan Deshmukh', phone: '9820112233', preferred_language: 'hinglish' },
                address: { line1: 'Shanti Apartments, Sector 21', city: 'Pune', pincode: '411021' },
                items: [{ sku: 'WKF-09', name: 'Memory Foam Pillow', qty: 1 }],
            },
            turns: [
                'Address galat hai. Flat 302, Shanti Apartments, Sector 21, SBI ATM ke paas, pincode 41102',
                'Sorry, 411021 hai',
                'Haan sahi hai',
            ],
        },
        {
            ndr: {
                ndr_id: 'NDRDEMO1002', awb: 'DLVIND100042', brand: 'boAt',
                reason_code: 'COD_NOT_READY', courier_remark: 'Customer requested online payment',
                attempt_no: 1, attempted_at: new Date(Date.now() - 2400_000).toISOString(),
                payment_mode: 'COD', cod_amount: 1299,
                customer: { name: 'Karthik Sundaram', phone: '9840998877', preferred_language: 'ta' },
                address: { line1: '18, Anna Nagar West', city: 'Chennai', pincode: '600040' },
                items: [{ sku: 'BT-AIR', name: 'Airdopes 141', qty: 1 }],
            },
            turns: ['பணம் இல்லை. ஆன்லைனில் செலுத்தலாமா?', 'ஆம், சரி'],
        },
        {
            ndr: {
                ndr_id: 'NDRDEMO1003', awb: 'DLVIND100043', brand: 'Plum',
                reason_code: 'FUTURE_DELIVERY_REQUESTED', courier_remark: 'Customer travelling',
                attempt_no: 1, attempted_at: new Date(Date.now() - 3200_000).toISOString(),
                payment_mode: 'COD', cod_amount: 749,
                customer: { name: 'Ananya Verma', phone: '9811445566', preferred_language: 'hi' },
                address: { line1: 'B-17, Green Park Extension', city: 'Delhi', pincode: '110016' },
                items: [{ sku: 'PLM-12', name: 'Vitamin C Serum', qty: 1 }],
            },
            turns: ['हाँ चाहिए, परसों शाम में आ जाइए।', 'हाँ, सही है'],
        },
        {
            ndr: {
                ndr_id: 'NDRDEMO1004', awb: 'DLVIND100044', brand: 'Snitch',
                reason_code: 'CUSTOMER_NOT_REACHABLE', courier_remark: 'Phone switched off',
                attempt_no: 2, attempted_at: new Date(Date.now() - 4200_000).toISOString(),
                payment_mode: 'COD', cod_amount: 999,
                customer: { name: 'Vikram Singh', phone: '9988776655', preferred_language: 'en' },
                address: { line1: '44, Koramangala 4th Block', city: 'Bengaluru', pincode: '560034' },
                items: [{ sku: 'SN-88', name: 'Oversized Linen Shirt', qty: 1 }],
            },
            turns: [],
            remind: true,
        },
        {
            ndr: {
                ndr_id: 'NDRDEMO1005', awb: 'DLVIND100045', brand: 'Mamaearth',
                reason_code: 'CUSTOMER_REFUSED', courier_remark: 'Customer asked for discount',
                attempt_no: 1, attempted_at: new Date(Date.now() - 1200_000).toISOString(),
                payment_mode: 'COD', cod_amount: 599,
                customer: { name: 'Neha Kapoor', phone: '9711223344', preferred_language: 'en' },
                address: { line1: '21, Civil Lines', city: 'Lucknow', pincode: '226001' },
                items: [{ sku: 'ME-33', name: 'Onion Hair Oil', qty: 2 }],
            },
            turns: ['Give me 20% discount and I will accept it'],
        },
        {
            ndr: {
                ndr_id: 'NDRDEMO1006', awb: 'DLVIND100046', brand: 'Bewakoof',
                reason_code: 'CUSTOMER_NOT_REACHABLE', courier_remark: 'Gate closed, unreachable',
                attempt_no: 2, attempted_at: new Date(Date.now() - 900_000).toISOString(),
                payment_mode: 'COD', cod_amount: 499,
                customer: { name: 'Arjun Mehta', phone: '9822334455', preferred_language: 'en' },
                address: { line1: '108, Bandra West', city: 'Mumbai', pincode: '400050' },
                items: [{ sku: 'BW-11', name: 'Graphic Tee', qty: 1 }],
            },
            turns: ['STOP'],
        },
    ];
    for (const spec of demoSpecs) {
        const { conversationId } = await startConversation({ ndr: spec.ndr, source: 'demo_seed' });
        if (spec.remind) {
            sendOneReminder(conversationId);
        }
        else {
            for (const turn of spec.turns) {
                await handleCustomerMessage({ conversationId, text: turn });
            }
        }
    }
}
// Start server when run directly (not when imported by tests)
const isMain = process.argv[1] && path.resolve(process.argv[1]).includes(path.join('server', 'index'));
if (isMain) {
    const app = createApp();
    void seedInitialDemoIfEmpty().then(() => {
        app.listen(config.port, '0.0.0.0', () => {
            console.log(`Dellivery NDR Rescue OS running on http://localhost:${config.port}`);
            console.log(`  EVAL_HOOKS_ENABLED=${config.evalHooksEnabled} | LLM_PROVIDER=${isLlmEnabled() ? config.llmProvider : 'deterministic-hybrid'}`);
            startBackgroundPoller();
        });
    });
}
