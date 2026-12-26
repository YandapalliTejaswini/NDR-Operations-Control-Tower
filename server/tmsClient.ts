import crypto from 'node:crypto';
import { config } from './config.js';
import { getDb, logTmsRequest } from './db.js';

export interface TmsNdrEvent {
  ndr_id: string;
  awb: string;
  brand: string;
  reason_code: string;
  courier_remark: string;
  attempt_no: number;
  attempted_at: string;
  payment_mode: string;
  cod_amount: number;
  status?: string;
  customer: {
    name: string;
    phone: string;
    preferred_language: string | null;
  };
  address: {
    line1: string;
    landmark?: string;
    city: string;
    pincode: string;
  };
  items: Array<{ sku: string; name: string; qty: number }>;
}

export interface TmsShipment {
  awb: string;
  brand: string;
  status: string;
  payment_mode: string;
  cod_amount: number;
  address: { line1: string; landmark?: string; city: string; pincode: string };
  next_attempt: { date: string; slot: string } | null;
  opted_out: boolean;
  payment_link?: string | null;
  timeline?: Array<{ at: string; event: string; detail: string }>;
}

export interface TmsPincodeResult {
  pincode: string;
  valid: boolean;
  serviceable: boolean;
}

export interface TmsPaginatedResponse<T> {
  data: T[];
  page: number;
  per_page: number;
  total: number;
  next_page: number | null;
}

export interface ChaosConfig {
  enabled: boolean;
  error500Rate: number;      // 0..1
  lostResponseRate: number;  // 0..1 (simulates write succeeding on server while client sees network timeout!)
  rateLimit429Rate: number;  // 0..1
}

export const chaosState: ChaosConfig = {
  enabled: false,
  error500Rate: 0.25,
  lostResponseRate: 0.3,
  rateLimit429Rate: 0.1,
};

export interface WriteOutcome<T> {
  data: T;
  idempotencyKey: string;
  attempts: number;
  reconciled: boolean;
  deduplicatedLocally: boolean;
}

/**
 * Per-key sliding-window rate limiter ensuring we stay safely under TMS 30 req/min limit.
 */
class SlidingWindowLimiter {
  private timestamps = new Map<string, number[]>();
  private readonly windowMs = 60_000;

  async waitForSlot(key: string, maxPerMin: number): Promise<void> {
    while (true) {
      const now = Date.now();
      const bucketKey = crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
      const list = (this.timestamps.get(bucketKey) || []).filter((t) => now - t < this.windowMs);
      if (list.length < maxPerMin) {
        list.push(now);
        this.timestamps.set(bucketKey, list);
        return;
      }
      const oldest = list[0];
      const waitMs = Math.max(250, this.windowMs - (now - oldest) + 100);
      await sleep(Math.min(waitMs, 5_000));
    }
  }
}

const limiter = new SlidingWindowLimiter();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildDeterministicIdemKey(
  awb: string,
  action: 'reattempt' | 'address' | 'prepaid' | 'rto' | 'opt-out',
  canonicalPayload: Record<string, unknown>
): string {
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalPayload))
    .digest('hex')
    .slice(0, 12);
  return `${action}:${awb}:${hash}`;
}

export interface TmsClientOptions {
  baseUrl?: string;
  apiKey: string;
  rateLimitPerMin?: number;
  maxRetries?: number;
  requestTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  enableChaos?: boolean;
  disableRateLimit?: boolean;
}

export class TmsClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly rateLimitPerMin: number;
  private readonly maxRetries: number;
  private readonly requestTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly enableChaos: boolean;
  private readonly disableRateLimit: boolean;

  constructor(opts: TmsClientOptions) {
    this.baseUrl = (opts.baseUrl || config.tmsBaseUrl).replace(/\/$/, '');
    this.apiKey = opts.apiKey;
    this.rateLimitPerMin = opts.rateLimitPerMin ?? config.tmsRateLimitPerMin;
    this.maxRetries = opts.maxRetries ?? 6;
    this.requestTimeoutMs = opts.requestTimeoutMs ?? 12_000;
    this.fetchImpl = opts.fetchImpl || fetch;
    this.enableChaos = opts.enableChaos ?? false;
    this.disableRateLimit = opts.disableRateLimit ?? false;
  }

  private async requestJson<T>(
    method: string,
    path: string,
    opts?: {
      body?: Record<string, unknown>;
      idemKey?: string;
      checkReconcile?: () => Promise<T | null>;
    }
  ): Promise<{ data: T; attempts: number; reconciled: boolean }> {
    let lastError: Error | null = null;
    let simulatedDropFired = false;

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      if (!this.disableRateLimit) {
        await limiter.waitForSlot(this.apiKey, this.rateLimitPerMin);
      }

      // Optional chaos simulator for Reliability Lab live demos (only when toggled on)
      if (this.enableChaos && chaosState.enabled && attempt === 1) {
        const roll = Math.random();
        if (roll < chaosState.rateLimit429Rate) {
          logTmsRequest({ method, path, statusCode: 429, attempt, latencyMs: 12, idemKey: opts?.idemKey, error: 'CHAOS: Simulated 429 Rate Limit' });
          await sleep(400 + Math.random() * 300);
          continue;
        }
        if (roll < chaosState.rateLimit429Rate + chaosState.error500Rate) {
          logTmsRequest({ method, path, statusCode: 500, attempt, latencyMs: 18, idemKey: opts?.idemKey, error: 'CHAOS: Simulated 500 Upstream Timeout' });
          await sleep(300 + Math.random() * 250);
          continue;
        }
      }

      const start = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);
      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.apiKey}`,
      };
      if (opts?.body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      if (opts?.idemKey) {
        headers['Idempotency-Key'] = opts.idemKey;
      }

      try {
        const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
          method,
          headers,
          body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
          signal: controller.signal,
        });
        clearTimeout(timer);
        const latencyMs = Date.now() - start;

        // Chaos: simulate lost response *after* the server actually applied the write
        if (
          this.enableChaos &&
          chaosState.enabled &&
          method === 'POST' &&
          res.ok &&
          !simulatedDropFired &&
          Math.random() < chaosState.lostResponseRate
        ) {
          simulatedDropFired = true;
          logTmsRequest({
            method,
            path,
            statusCode: null,
            attempt,
            latencyMs,
            idemKey: opts?.idemKey,
            error: 'CHAOS: Simulated lost response after server write succeeded',
          });
          throw new Error('CHAOS_LOST_RESPONSE');
        }

        if (res.status === 429) {
          const retryAfter = Number(res.headers.get('retry-after') || 2);
          const backoffMs = Math.max(retryAfter * 1000, 400 * 2 ** (attempt - 1)) + Math.random() * 250;
          logTmsRequest({ method, path, statusCode: 429, attempt, latencyMs, idemKey: opts?.idemKey, error: `Rate limited; retry in ${Math.round(backoffMs)}ms` });
          lastError = new Error(`TMS 429 Rate limited on ${method} ${path}`);
          await sleep(Math.min(backoffMs, 10_000));
          continue;
        }

        if (res.status >= 500) {
          const text = await res.text().catch(() => '');
          const backoffMs = Math.min(8_000, 350 * 2 ** (attempt - 1)) + Math.random() * 250;
          logTmsRequest({ method, path, statusCode: res.status, attempt, latencyMs, idemKey: opts?.idemKey, error: text.slice(0, 160) || `HTTP ${res.status}` });
          lastError = new Error(`TMS ${res.status} on ${method} ${path}: ${text.slice(0, 120)}`);
          // On 5xx write failures, attempt reconciliation check on later retries to detect succeeded-but-lost writes
          if (opts?.checkReconcile && attempt >= 2) {
            const existing = await opts.checkReconcile().catch(() => null);
            if (existing) {
              logTmsRequest({ method, path, statusCode: 200, attempt, latencyMs: Date.now() - start, idemKey: opts?.idemKey, reconciled: true });
              return { data: existing, attempts: attempt, reconciled: true };
            }
          }
          await sleep(backoffMs);
          continue;
        }

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          logTmsRequest({ method, path, statusCode: res.status, attempt, latencyMs, idemKey: opts?.idemKey, error: errText.slice(0, 180) });
          throw new TmsClientError(`TMS ${res.status} on ${method} ${path}: ${errText}`, res.status, errText);
        }

        const rawText = await res.text();
        if (!rawText || !rawText.trim()) {
          // Ambiguous empty response on write -> reconcile or retry with same Idempotency-Key
          logTmsRequest({ method, path, statusCode: res.status, attempt, latencyMs, idemKey: opts?.idemKey, error: 'Empty response body (possible lost response)' });
          if (opts?.checkReconcile) {
            const existing = await opts.checkReconcile().catch(() => null);
            if (existing) {
              logTmsRequest({ method, path, statusCode: 200, attempt, latencyMs: Date.now() - start, idemKey: opts?.idemKey, reconciled: true });
              return { data: existing, attempts: attempt, reconciled: true };
            }
          }
          lastError = new Error(`Empty response body on ${method} ${path}`);
          await sleep(300 * 2 ** (attempt - 1));
          continue;
        }

        const parsed = JSON.parse(rawText) as T;
        logTmsRequest({ method, path, statusCode: res.status, attempt, latencyMs, idemKey: opts?.idemKey });
        return { data: parsed, attempts: attempt, reconciled: false };
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof TmsClientError && err.statusCode < 500 && err.statusCode !== 429) {
          throw err;
        }
        const message = err instanceof Error ? err.message : String(err);
        lastError = err instanceof Error ? err : new Error(message);
        if (message !== 'CHAOS_LOST_RESPONSE') {
          logTmsRequest({ method, path, statusCode: null, attempt, latencyMs: Date.now() - start, idemKey: opts?.idemKey, error: message.slice(0, 180) });
        }

        // Lost-response protection: verify via GET /v1/shipments/{awb} before assuming failure!
        if (opts?.checkReconcile) {
          const existing = await opts.checkReconcile().catch(() => null);
          if (existing) {
            logTmsRequest({ method, path, statusCode: 200, attempt, latencyMs: Date.now() - start, idemKey: opts?.idemKey, reconciled: true });
            return { data: existing, attempts: attempt, reconciled: true };
          }
        }

        const backoffMs = Math.min(6_000, 350 * 2 ** (attempt - 1)) + Math.random() * 200;
        if (attempt < this.maxRetries) {
          await sleep(backoffMs);
        }
      }
    }

    throw lastError || new Error(`TMS request failed after ${this.maxRetries} retries: ${method} ${path}`);
  }

  /**
   * Executes an idempotent write-back persisted in SQLite so retries / restarts
   * NEVER double-book re-attempts or mutate the TMS twice for the same intent.
   */
  private async idempotentWrite<T extends Record<string, unknown>>(params: {
    awb: string;
    action: 'reattempt' | 'address' | 'prepaid' | 'rto' | 'opt-out';
    endpoint: string;
    payload: Record<string, unknown>;
    verifyApplied: (shipment: TmsShipment) => boolean;
  }): Promise<WriteOutcome<T>> {
    const idemKey = buildDeterministicIdemKey(params.awb, params.action, params.payload);
    const db = getDb();
    const now = new Date().toISOString();

    // Check local idempotency ledger first — prevents duplicate calls even across retries/replays
    const existingRow = db
      .prepare(`SELECT status, response_json, attempts FROM idempotency_keys WHERE idem_key = ?`)
      .get(idemKey) as { status: string; response_json: string | null; attempts: number } | undefined;

    if (existingRow && existingRow.status === 'succeeded' && existingRow.response_json) {
      return {
        data: JSON.parse(existingRow.response_json) as T,
        idempotencyKey: idemKey,
        attempts: existingRow.attempts,
        reconciled: false,
        deduplicatedLocally: true,
      };
    }

    db.prepare(`
      INSERT INTO idempotency_keys (idem_key, awb, action, endpoint, payload_json, status, attempts, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'pending', 1, ?, ?)
      ON CONFLICT(idem_key) DO UPDATE SET
        attempts = idempotency_keys.attempts + 1,
        updated_at = excluded.updated_at
    `).run(idemKey, params.awb, params.action, params.endpoint, JSON.stringify(params.payload), now, now);

    try {
      const result = await this.requestJson<T>('POST', params.endpoint, {
        body: params.payload,
        idemKey,
        checkReconcile: async () => {
          const shipment = await this.getShipment(params.awb);
          if (params.verifyApplied(shipment)) {
            return shipment as unknown as T;
          }
          return null;
        },
      });

      db.prepare(`
        UPDATE idempotency_keys
        SET status = 'succeeded', response_json = ?, attempts = ?, last_error = NULL, updated_at = ?
        WHERE idem_key = ?
      `).run(JSON.stringify(result.data), result.attempts, new Date().toISOString(), idemKey);

      return {
        data: result.data,
        idempotencyKey: idemKey,
        attempts: result.attempts,
        reconciled: result.reconciled,
        deduplicatedLocally: false,
      };
    } catch (err) {
      db.prepare(`
        UPDATE idempotency_keys
        SET status = 'failed', last_error = ?, updated_at = ?
        WHERE idem_key = ?
      `).run(err instanceof Error ? err.message.slice(0, 300) : String(err), new Date().toISOString(), idemKey);
      throw err;
    }
  }

  async getNdrByAwb(awb: string): Promise<TmsNdrEvent | null> {
    const res = await this.requestJson<TmsPaginatedResponse<TmsNdrEvent>>(
      'GET',
      `/v1/ndr?awb=${encodeURIComponent(awb)}`
    );
    return res.data.data[0] || null;
  }

  async listNdrsPage(page: number = 1, perPage: number = 50, status: 'open' | 'closed' = 'open'): Promise<TmsPaginatedResponse<TmsNdrEvent>> {
    const res = await this.requestJson<TmsPaginatedResponse<TmsNdrEvent>>(
      'GET',
      `/v1/ndr?status=${status}&page=${page}&per_page=${perPage}`
    );
    return res.data;
  }

  async fetchNdrsPaginated(maxPages: number = 3, perPage: number = 50, status: 'open' | 'closed' = 'open'): Promise<TmsNdrEvent[]> {
    const collected: TmsNdrEvent[] = [];
    let page: number | null = 1;
    let count = 0;
    while (page !== null && count < maxPages) {
      const resp = await this.listNdrsPage(page, perPage, status);
      collected.push(...(resp.data || []));
      page = resp.next_page ?? null;
      count += 1;
    }
    return collected;
  }

  async getShipment(awb: string): Promise<TmsShipment> {
    const res = await this.requestJson<TmsShipment>('GET', `/v1/shipments/${encodeURIComponent(awb)}`);
    return res.data;
  }

  async checkPincode(pincode: string): Promise<TmsPincodeResult> {
    const clean = pincode.trim();
    if (!/^\d{6}$/.test(clean)) {
      return { pincode: clean, valid: false, serviceable: false };
    }
    const res = await this.requestJson<TmsPincodeResult>('GET', `/v1/pincodes/${encodeURIComponent(clean)}`);
    return res.data;
  }

  async scheduleReattempt(awb: string, date: string, slot: 'morning' | 'afternoon' | 'evening', note: string): Promise<WriteOutcome<TmsShipment & Record<string, unknown>>> {
    return this.idempotentWrite({
      awb,
      action: 'reattempt',
      endpoint: `/v1/shipments/${encodeURIComponent(awb)}/reattempt`,
      payload: { date, slot, note },
      verifyApplied: (s) =>
        s.status === 'REATTEMPT_SCHEDULED' &&
        s.next_attempt?.date === date &&
        s.next_attempt?.slot === slot,
    });
  }

  async updateAddress(
    awb: string,
    payload: { line1: string; landmark: string; city: string; pincode: string }
  ): Promise<WriteOutcome<TmsShipment & Record<string, unknown>>> {
    return this.idempotentWrite({
      awb,
      action: 'address',
      endpoint: `/v1/shipments/${encodeURIComponent(awb)}/address`,
      payload,
      verifyApplied: (s) =>
        s.address?.pincode === payload.pincode &&
        s.address?.line1.trim().toLowerCase() === payload.line1.trim().toLowerCase(),
    });
  }

  async switchToPrepaid(awb: string): Promise<WriteOutcome<TmsShipment & Record<string, unknown>>> {
    return this.idempotentWrite({
      awb,
      action: 'prepaid',
      endpoint: `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`,
      payload: { mode: 'prepaid' },
      verifyApplied: (s) => s.payment_mode === 'PREPAID_PENDING' || s.payment_mode === 'PREPAID' || Boolean(s.payment_link),
    });
  }

  async confirmRto(awb: string, reason: string): Promise<WriteOutcome<TmsShipment & Record<string, unknown>>> {
    return this.idempotentWrite({
      awb,
      action: 'rto',
      endpoint: `/v1/shipments/${encodeURIComponent(awb)}/rto`,
      payload: { reason },
      verifyApplied: (s) => s.status === 'RTO_CONFIRMED',
    });
  }

  async optOut(awb: string): Promise<WriteOutcome<TmsShipment & Record<string, unknown>>> {
    return this.idempotentWrite({
      awb,
      action: 'opt-out',
      endpoint: `/v1/shipments/${encodeURIComponent(awb)}/opt-out`,
      payload: {},
      verifyApplied: (s) => s.opted_out === true,
    });
  }

  async createSandboxNdr(payload: {
    reason_code: string;
    language: string;
    customer_name: string;
  }): Promise<TmsNdrEvent> {
    const res = await this.requestJson<TmsNdrEvent>('POST', '/v1/sandbox/ndr', { body: payload });
    return res.data;
  }

  async registerWebhook(url: string): Promise<Record<string, unknown>> {
    const res = await this.requestJson<Record<string, unknown>>('POST', '/v1/webhooks', { body: { url } });
    return res.data;
  }
}

export class TmsClientError extends Error {
  constructor(message: string, public readonly statusCode: number, public readonly body: string) {
    super(message);
    this.name = 'TmsClientError';
  }
}

export async function createSandboxTenant(name: string, baseUrl: string = config.tmsBaseUrl): Promise<{ tenant_id: string; api_key: string; ndr_events: number }> {
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/v1/sandbox/tenants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) {
    throw new Error(`Failed to create sandbox tenant: ${res.status}`);
  }
  return (await res.json()) as { tenant_id: string; api_key: string; ndr_events: number };
}
