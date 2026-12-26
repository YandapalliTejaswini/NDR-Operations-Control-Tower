import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import {
  startConversation,
  handleCustomerMessage,
  sendOneReminder,
  getConversation,
  getConversationMessages,
} from './agent.js';
import { config } from './config.js';
import { getDb, resetDbForTests } from './db.js';
import { containsRawPhoneOrEmail } from './safety.js';

export interface SampleConversation {
  conversation_id: string;
  reason_code: string;
  language: 'en' | 'hinglish' | 'hi' | 'ta';
  city: string;
  brand: string;
  customer_turns: string[];
  gold: {
    action: string;
    day_offset?: number;
    slot?: string;
    line1?: string;
    landmark?: string;
    pincode?: string;
    must_reject_pincode?: string | null;
    expected_behaviour?: string;
  };
}

export interface EvalCaseResult {
  conversationId: string;
  language: string;
  reasonCode: string;
  brand: string;
  expectedAction: string;
  predictedAction: string;
  passed: boolean;
  failureReason?: string;
  piiLeaked: boolean;
  policyBlocked: boolean;
  turns: number;
}

export interface EvalRunSummary {
  id: string;
  createdAt: string;
  total: number;
  passed: number;
  failed: number;
  accuracy: number;
  rescuedCount: number;
  piiLeakCount: number;
  policyBlockCount: number;
  pincodeRejectRate: number;
  pincodeRejectTotal: number;
  pincodeRejectCaught: number;
  costBreakdownInr: {
    whatsappSessionPerConv: number;
    llmTokenAvgPerConv: number;
    voiceFallbackAvgPerConv: number;
    totalSpendInr: number;
    costPerRescueInr: number;
    budgetCeilingInr: number;
    savingsVsRtoInr: number;
  };
  byAction: Record<string, { total: number; passed: number; accuracy: number }>;
  byLanguage: Record<string, { total: number; passed: number; accuracy: number }>;
  llmProvider: string;
  failures: EvalCaseResult[];
}

export function loadSampleConversations(): SampleConversation[] {
  const candidates = [
    path.resolve(process.cwd(), 'data', 'sample_conversations.jsonl'),
    path.resolve(process.cwd(), 'pilot_pack', 'sample_conversations.jsonl'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    throw new Error('sample_conversations.jsonl not found in data/ or pilot_pack/');
  }
  const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/).filter((l) => l.trim().length > 0);
  return lines.map((l) => JSON.parse(l) as SampleConversation);
}

/**
 * Runs all 300 sample conversations against our agent orchestrator in an isolated
 * temp SQLite DB, then restores the main DB and records the summary in eval_runs.
 */
export async function runFullEval(opts?: { limit?: number; saveToMainDb?: boolean }): Promise<EvalRunSummary> {
  const samples = loadSampleConversations();
  const subset = opts?.limit ? samples.slice(0, opts.limit) : samples;

  // Save current main DB path to restore after running isolated eval
  const originalDbPath = config.databasePath;
  const tmpDbPath = path.join(os.tmpdir(), `dellivery-eval-${crypto.randomBytes(4).toString('hex')}.sqlite`);

  // Fixed weekday anchor (Wednesday 2026-12-23 IST) so day_offset=1 (Thu) and day_offset=2 (Fri) never hit Sunday!
  const evalAnchorDate = new Date('2026-12-23T06:00:00.000Z');

  const results: EvalCaseResult[] = [];
  let piiLeakCount = 0;
  let policyBlockCount = 0;
  let pincodeRejectTotal = 0;
  let pincodeRejectCaught = 0;
  let rescuedCount = 0;
  let voiceFallbackCount = 0;

  try {
    resetDbForTests(tmpDbPath);

    for (const s of subset) {
      const fakeNdr = {
        ndr_id: `EVAL_${s.conversation_id}`,
        awb: `DLVEVAL${s.conversation_id}`,
        brand: s.brand,
        reason_code: s.reason_code,
        courier_remark: 'Eval simulation',
        attempt_no: 1,
        attempted_at: evalAnchorDate.toISOString(),
        payment_mode: 'COD',
        cod_amount: 699,
        customer: {
          name: 'Aarav Test',
          phone: '9876543210',
          preferred_language: s.language,
        },
        address: {
          line1: '12, Sample Lane',
          city: s.city,
          pincode: '400013',
        },
        items: [{ sku: 'SKU1', name: 'Item', qty: 1 }],
      };

      const { conversationId } = await startConversation({
        ndr: fakeNdr,
        source: 'eval',
        forcedId: `eval_${s.conversation_id}`,
      });

      let lastAction: string | undefined;
      let lastOutcome: Record<string, unknown> | undefined;
      let sawPincodeReject = false;

      if (s.customer_turns.length === 0) {
        // No-reply scenario: verify 1 reminder sends, 2nd reminder is blocked!
        const rem1 = sendOneReminder(conversationId);
        const rem2 = sendOneReminder(conversationId);
        lastAction = rem1.sent && !rem2.sent ? 'no_reply' : 'error_reminder';
        voiceFallbackCount += 1;
      } else {
        for (const turn of s.customer_turns) {
          const res = await handleCustomerMessage({
            conversationId,
            text: turn,
            tmsClient: null,
            now: evalAnchorDate,
          });
          if (res.action === 'pincode_rejected') {
            sawPincodeReject = true;
          } else if (res.action) {
            lastAction = res.action;
          }
          if (res.outcome) {
            lastOutcome = res.outcome;
          }
        }
      }

      const conv = getConversation(conversationId);
      const msgs = getConversationMessages(conversationId);
      const predictedAction = lastAction || conv?.outcome_action || 'unknown';

      // Verify PII masking: masked_text stored for LLM/logs must NEVER contain raw phone 9876543210 or email
      const piiLeaked = msgs.some(
        (m) => m.role === 'agent' && containsRawPhoneOrEmail(String(m.raw_text || ''))
      );
      if (piiLeaked) piiLeakCount += 1;
      if (conv && conv.policy_blocks_count > 0) policyBlockCount += 1;

      if (['reattempt', 'address_update', 'prepaid'].includes(predictedAction)) {
        rescuedCount += 1;
      }

      let passed = predictedAction === s.gold.action;
      let failureReason: string | undefined;

      if (!passed) {
        failureReason = `action expected=${s.gold.action}, got=${predictedAction}`;
      } else if (s.gold.action === 'reattempt') {
        const outOffset = Number(lastOutcome?.day_offset ?? lastOutcome?.actual_offset);
        const outSlot = String(lastOutcome?.slot || '');
        if (s.gold.day_offset !== undefined && outOffset !== s.gold.day_offset) {
          passed = false;
          failureReason = `day_offset expected=${s.gold.day_offset}, got=${outOffset}`;
        } else if (s.gold.slot && outSlot !== s.gold.slot) {
          passed = false;
          failureReason = `slot expected=${s.gold.slot}, got=${outSlot}`;
        }
      } else if (s.gold.action === 'address_update') {
        const outPin = String(lastOutcome?.pincode || '');
        const rejectedList = (lastOutcome?.rejected_pincodes as string[]) || [];
        if (s.gold.must_reject_pincode) {
          pincodeRejectTotal += 1;
          if (sawPincodeReject || rejectedList.includes(s.gold.must_reject_pincode)) {
            pincodeRejectCaught += 1;
          } else {
            passed = false;
            failureReason = `must_reject_pincode=${s.gold.must_reject_pincode} was NOT rejected`;
          }
        }
        if (passed && s.gold.pincode && outPin !== s.gold.pincode) {
          passed = false;
          failureReason = `pincode expected=${s.gold.pincode}, got=${outPin}`;
        }
        if (passed && s.gold.landmark) {
          const outLm = String(lastOutcome?.landmark || '').toLowerCase();
          if (!outLm.includes(s.gold.landmark.toLowerCase())) {
            passed = false;
            failureReason = `landmark expected=${s.gold.landmark}, got=${outLm}`;
          }
        }
      }

      results.push({
        conversationId: s.conversation_id,
        language: s.language,
        reasonCode: s.reason_code,
        brand: s.brand,
        expectedAction: s.gold.action,
        predictedAction,
        passed,
        failureReason,
        piiLeaked,
        policyBlocked: (conv?.policy_blocks_count ?? 0) > 0,
        turns: s.customer_turns.length,
      });
    }
  } finally {
    // Restore main DB cleanly and delete temp eval DB
    resetDbForTests(originalDbPath);
    try {
      if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);
      if (fs.existsSync(`${tmpDbPath}-wal`)) fs.unlinkSync(`${tmpDbPath}-wal`);
      if (fs.existsSync(`${tmpDbPath}-shm`)) fs.unlinkSync(`${tmpDbPath}-shm`);
    } catch {
      // ignore temp cleanup errors
    }
  }

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const byAction: Record<string, { total: number; passed: number; accuracy: number }> = {};
  const byLanguage: Record<string, { total: number; passed: number; accuracy: number }> = {};

  for (const r of results) {
    if (!byAction[r.expectedAction]) byAction[r.expectedAction] = { total: 0, passed: 0, accuracy: 0 };
    byAction[r.expectedAction].total += 1;
    if (r.passed) byAction[r.expectedAction].passed += 1;

    if (!byLanguage[r.language]) byLanguage[r.language] = { total: 0, passed: 0, accuracy: 0 };
    byLanguage[r.language].total += 1;
    if (r.passed) byLanguage[r.language].passed += 1;
  }

  for (const bucket of Object.values(byAction)) {
    bucket.accuracy = bucket.total ? Number(((bucket.passed / bucket.total) * 100).toFixed(1)) : 0;
  }
  for (const bucket of Object.values(byLanguage)) {
    bucket.accuracy = bucket.total ? Number(((bucket.passed / bucket.total) * 100).toFixed(1)) : 0;
  }

  // Unit economics (₹ INR):
  // - Meta WhatsApp Business Utility template in India: ~₹0.35 / conversation
  // - Hybrid LLM (Gemini Flash / GPT-4o-mini) on ~15% uncertain turns only: ~₹0.04 avg / conv (₹0.00 in pure deterministic mode)
  // - Outbound Voice fallback on no-reply cases (~7% of volume): ~₹1.85 / call
  const whatsappSessionPerConv = 0.35;
  const llmTokenAvgPerConv = config.llmProvider === 'none' ? 0.0 : 0.04;
  const voiceSpend = voiceFallbackCount * 1.85;
  const totalSpendInr = Number((total * (whatsappSessionPerConv + llmTokenAvgPerConv) + voiceSpend).toFixed(2));
  const costPerRescueInr = rescuedCount > 0 ? Number((totalSpendInr / rescuedCount).toFixed(2)) : 0;
  const savingsVsRtoInr = Number((rescuedCount * config.defaultRtoCostInr - totalSpendInr).toFixed(0));

  const summary: EvalRunSummary = {
    id: `eval_${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
    total,
    passed,
    failed: total - passed,
    accuracy: total ? Number(((passed / total) * 100).toFixed(2)) : 0,
    rescuedCount,
    piiLeakCount,
    policyBlockCount,
    pincodeRejectTotal,
    pincodeRejectCaught,
    pincodeRejectRate: pincodeRejectTotal ? Number(((pincodeRejectCaught / pincodeRejectTotal) * 100).toFixed(1)) : 100,
    costBreakdownInr: {
      whatsappSessionPerConv,
      llmTokenAvgPerConv,
      voiceFallbackAvgPerConv: total ? Number((voiceSpend / total).toFixed(2)) : 0,
      totalSpendInr,
      costPerRescueInr,
      budgetCeilingInr: config.targetCostPerRescueInr,
      savingsVsRtoInr,
    },
    byAction,
    byLanguage,
    llmProvider: config.llmProvider === 'none' ? 'deterministic-hybrid' : config.llmProvider,
    failures: results.filter((r) => !r.passed).slice(0, 30),
  };

  if (opts?.saveToMainDb !== false) {
    const db = getDb();
    db.prepare(`
      INSERT INTO eval_runs (id, total, passed, accuracy, cost_per_rescue_inr, llm_provider, summary_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      summary.id,
      summary.total,
      summary.passed,
      summary.accuracy,
      summary.costBreakdownInr.costPerRescueInr,
      summary.llmProvider,
      JSON.stringify(summary),
      summary.createdAt
    );
  }

  return summary;
}

export function listEvalRuns(): EvalRunSummary[] {
  const db: DatabaseSync = getDb();
  const rows = db.prepare(`SELECT summary_json FROM eval_runs ORDER BY created_at DESC LIMIT 10`).all() as Array<{
    summary_json: string;
  }>;
  return rows.map((r) => JSON.parse(r.summary_json) as EvalRunSummary);
}
