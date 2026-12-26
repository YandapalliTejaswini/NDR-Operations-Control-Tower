import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { resetDbForTests } from '../server/db.js';
import { TmsClient } from '../server/tmsClient.js';

function withTempDb(fn: () => Promise<void>) {
  return async () => {
    const tmp = path.join(os.tmpdir(), `tms-test-${Date.now()}-${Math.random()}.sqlite`);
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

test('TmsClient retries 500s and deduplicates idempotent re-attempt writes', withTempDb(async () => {
  let postCalls = 0;
  const seenKeys: string[] = [];

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === 'POST' && url.endsWith('/reattempt')) {
      postCalls += 1;
      const hdrs = init.headers as Record<string, string>;
      seenKeys.push(hdrs['Idempotency-Key']);
      if (postCalls === 1) {
        return new Response('{"error":"upstream"}', { status: 500 });
      }
      return new Response(
        JSON.stringify({ awb: 'DLV1', status: 'REATTEMPT_SCHEDULED', next_attempt: { date: '2026-12-28', slot: 'evening' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ awb: 'DLV1', status: 'NDR' }), { status: 200 });
  }) as typeof fetch;

  const client = new TmsClient({
    baseUrl: 'https://mock-tms.local',
    apiKey: 'test-key',
    fetchImpl: mockFetch,
    disableRateLimit: true,
    maxRetries: 4,
  });

  const first = await client.scheduleReattempt('DLV1', '2026-12-28', 'evening', 'ok');
  assert.equal(first.attempts, 2);
  assert.equal(seenKeys[0], seenKeys[1], 'must send identical Idempotency-Key on retry');

  // Replay identical call -> deduplicated locally with ZERO extra network calls
  const second = await client.scheduleReattempt('DLV1', '2026-12-28', 'evening', 'ok');
  assert.equal(second.deduplicatedLocally, true);
  assert.equal(postCalls, 2, 'must not fire a duplicate POST after success');
}));

test('TmsClient reconciles lost response after server write succeeded (0 double-bookings)', withTempDb(async () => {
  let postCalls = 0;
  let serverApplied = false;

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === 'POST' && url.endsWith('/reattempt')) {
      postCalls += 1;
      serverApplied = true;
      // Simulate connection reset / dropped response AFTER server committed!
      throw new Error('ECONNRESET: socket hang up');
    }
    if (init?.method === 'GET' && url.includes('/v1/shipments/DLV2')) {
      return new Response(
        JSON.stringify(
          serverApplied
            ? { awb: 'DLV2', status: 'REATTEMPT_SCHEDULED', next_attempt: { date: '2026-12-28', slot: 'morning' } }
            : { awb: 'DLV2', status: 'NDR', next_attempt: null }
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  const client = new TmsClient({
    baseUrl: 'https://mock-tms.local',
    apiKey: 'test-key-2',
    fetchImpl: mockFetch,
    disableRateLimit: true,
    maxRetries: 4,
  });

  const outcome = await client.scheduleReattempt('DLV2', '2026-12-28', 'morning', 'confirm');
  assert.equal(outcome.reconciled, true, 'must reconcile via GET /shipments/{awb}');
  assert.equal(postCalls, 1, 'must NOT issue a duplicate POST after verifying write landed');
  assert.equal(outcome.data.status, 'REATTEMPT_SCHEDULED');
}));

test('TmsClient paginates until next_page is null', withTempDb(async () => {
  const mockFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('page=1')) {
      return new Response(JSON.stringify({ data: [{ awb: 'A1' }, { awb: 'A2' }], page: 1, per_page: 2, total: 3, next_page: 2 }), { status: 200 });
    }
    return new Response(JSON.stringify({ data: [{ awb: 'A3' }], page: 2, per_page: 2, total: 3, next_page: null }), { status: 200 });
  }) as typeof fetch;

  const client = new TmsClient({
    baseUrl: 'https://mock-tms.local',
    apiKey: 'test-key-3',
    fetchImpl: mockFetch,
    disableRateLimit: true,
  });

  const items = await client.fetchNdrsPaginated(5, 2, 'open');
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((x) => x.awb), ['A1', 'A2', 'A3']);
}));
