import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { resetDbForTests } from '../server/db.js';
import { resolveValidDeliveryDate } from '../server/dates.js';
import { startConversation, handleCustomerMessage, sendOneReminder } from '../server/agent.js';

function withTempDb(fn: () => Promise<void>) {
  return async () => {
    const tmp = path.join(os.tmpdir(), `agent-test-${Date.now()}-${Math.random()}.sqlite`);
    resetDbForTests(tmp);
    try {
      await fn();
    } finally {
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
        if (fs.existsSync(`${tmp}-wal`)) fs.unlinkSync(`${tmp}-wal`);
        if (fs.existsSync(`${tmp}-shm`)) fs.unlinkSync(`${tmp}-shm`);
      } catch {
        // ignore
      }
    }
  };
}

test('resolveValidDeliveryDate skips Sunday automatically (Sat Dec 26 + 1 -> Mon Dec 28)', () => {
  const sat = new Date('2026-12-26T06:00:00.000Z'); // Saturday in IST
  const resolved = resolveValidDeliveryDate(1, sat);
  assert.equal(resolved.wasSundayShifted, true);
  assert.equal(resolved.date, '2026-12-28'); // Monday
});

test('Agent rejects 5-digit pincode, accepts corrected 6-digit pincode, confirms, and resolves', withTempDb(async () => {
  const { conversationId } = await startConversation({
    ndr: {
      ndr_id: 'N1',
      awb: 'DLVTEST1',
      brand: 'Snitch',
      reason_code: 'ADDRESS_ISSUE',
      courier_remark: 'wrong addr',
      attempt_no: 1,
      attempted_at: new Date().toISOString(),
      payment_mode: 'COD',
      cod_amount: 999,
      customer: { name: 'Rohan', phone: '9876543210', preferred_language: 'hinglish' },
      address: { line1: 'Old', city: 'Pune', pincode: '411021' },
      items: [],
    },
  });

  const t1 = await handleCustomerMessage({
    conversationId,
    text: 'Address galat hai. Flat 302, Shanti Apartments, Sector 21, SBI ATM ke paas, pincode 41102',
  });
  assert.equal(t1.action, 'pincode_rejected');

  const t2 = await handleCustomerMessage({ conversationId, text: 'Sorry, 411021 hai' });
  assert.ok(t2.messages[0].text.includes('411021'));

  const t3 = await handleCustomerMessage({ conversationId, text: 'Haan sahi hai' });
  assert.equal(t3.action, 'address_update');
}));

test('Agent sends at most 1 reminder and suppresses replies after STOP', withTempDb(async () => {
  const { conversationId } = await startConversation({
    ndr: {
      ndr_id: 'N2',
      awb: 'DLVTEST2',
      brand: 'Wakefit',
      reason_code: 'CUSTOMER_NOT_REACHABLE',
      courier_remark: 'switched off',
      attempt_no: 1,
      attempted_at: new Date().toISOString(),
      payment_mode: 'COD',
      cod_amount: 500,
      customer: { name: 'Meera', phone: '9988776655', preferred_language: 'en' },
      address: { line1: '10 MG Road', city: 'Bengaluru', pincode: '560001' },
      items: [],
    },
  });

  const r1 = sendOneReminder(conversationId);
  assert.equal(r1.sent, true);
  const r2 = sendOneReminder(conversationId);
  assert.equal(r2.sent, false, 'must never send a 2nd reminder');

  const opt = await handleCustomerMessage({ conversationId, text: 'STOP' });
  assert.equal(opt.action, 'opt_out');
  assert.equal(opt.messages.length, 1);

  const afterStop = await handleCustomerMessage({ conversationId, text: 'Hello?' });
  assert.equal(afterStop.messages.length, 0, 'must send ZERO messages after STOP');
}));
