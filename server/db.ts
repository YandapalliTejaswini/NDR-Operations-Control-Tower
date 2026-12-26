import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dir = path.dirname(config.databasePath);
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(config.databasePath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  dbInstance = db;
  return db;
}

export function resetDbForTests(dbPath: string): DatabaseSync {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore
    }
    dbInstance = null;
  }
  const dir = path.dirname(dbPath);
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      awb TEXT NOT NULL,
      ndr_id TEXT,
      brand TEXT NOT NULL,
      reason_code TEXT NOT NULL,
      courier_remark TEXT,
      attempt_no INTEGER DEFAULT 1,
      attempted_at TEXT,
      cod_amount REAL DEFAULT 0,
      payment_mode TEXT DEFAULT 'COD',
      customer_name TEXT,
      customer_phone_masked TEXT,
      customer_city TEXT,
      customer_pincode TEXT,
      address_line1_masked TEXT,
      items_json TEXT DEFAULT '[]',
      language TEXT DEFAULT 'en',
      status TEXT NOT NULL DEFAULT 'open',
      stage TEXT NOT NULL DEFAULT 'greeting',
      outcome_action TEXT,
      outcome_json TEXT,
      pending_json TEXT,
      reminder_sent INTEGER DEFAULT 0,
      voice_attempted INTEGER DEFAULT 0,
      opted_out INTEGER DEFAULT 0,
      human_takeover INTEGER DEFAULT 0,
      payment_link TEXT,
      tms_api_key_hash TEXT,
      source TEXT DEFAULT 'sandbox',
      pii_redactions_count INTEGER DEFAULT 0,
      policy_blocks_count INTEGER DEFAULT 0,
      llm_cost_inr REAL DEFAULT 0,
      tokens_used INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_conv_awb ON conversations(awb);
    CREATE INDEX IF NOT EXISTS idx_conv_status ON conversations(status);
    CREATE INDEX IF NOT EXISTS idx_conv_brand ON conversations(brand);
    CREATE INDEX IF NOT EXISTS idx_conv_updated ON conversations(updated_at DESC);

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL,
      raw_text TEXT NOT NULL,
      masked_text TEXT NOT NULL,
      pii_redacted INTEGER DEFAULT 0,
      redactions_json TEXT DEFAULT '[]',
      policy_blocked INTEGER DEFAULT 0,
      policy_reason TEXT,
      channel TEXT DEFAULT 'whatsapp',
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id, id);

    CREATE TABLE IF NOT EXISTS timeline_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id TEXT NOT NULL,
      awb TEXT NOT NULL,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT,
      meta_json TEXT,
      actor TEXT NOT NULL DEFAULT 'agent',
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tl_conv ON timeline_events(conversation_id, id);
    CREATE INDEX IF NOT EXISTS idx_tl_awb ON timeline_events(awb, id);

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      idem_key TEXT PRIMARY KEY,
      awb TEXT NOT NULL,
      action TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      response_json TEXT,
      attempts INTEGER DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tms_request_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      status_code INTEGER,
      attempt INTEGER DEFAULT 1,
      latency_ms INTEGER DEFAULT 0,
      idem_key TEXT,
      error TEXT,
      reconciled INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS brand_configs (
      brand TEXT PRIMARY KEY,
      tone TEXT NOT NULL DEFAULT 'warm',
      allowed_actions_json TEXT NOT NULL,
      languages_json TEXT NOT NULL,
      reminder_delay_minutes INTEGER NOT NULL DEFAULT 30,
      voice_fallback_enabled INTEGER NOT NULL DEFAULT 1,
      max_reattempt_days INTEGER NOT NULL DEFAULT 3,
      rto_cost_inr REAL NOT NULL DEFAULT 175,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      event_id TEXT PRIMARY KEY,
      event_type TEXT,
      awb TEXT,
      payload_json TEXT,
      processed INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS eval_runs (
      id TEXT PRIMARY KEY,
      total INTEGER NOT NULL,
      passed INTEGER NOT NULL,
      accuracy REAL NOT NULL,
      cost_per_rescue_inr REAL NOT NULL,
      llm_provider TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS runtime_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

export function addTimelineEvent(params: {
  conversationId: string;
  awb: string;
  eventType: string;
  title: string;
  detail?: string;
  meta?: Record<string, unknown>;
  actor?: string;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO timeline_events (conversation_id, awb, event_type, title, detail, meta_json, actor, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.conversationId,
    params.awb,
    params.eventType,
    params.title,
    params.detail || '',
    params.meta ? JSON.stringify(params.meta) : null,
    params.actor || 'agent',
    new Date().toISOString()
  );
}

export function logTmsRequest(entry: {
  method: string;
  path: string;
  statusCode: number | null;
  attempt: number;
  latencyMs: number;
  idemKey?: string;
  error?: string;
  reconciled?: boolean;
}): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO tms_request_logs (method, path, status_code, attempt, latency_ms, idem_key, error, reconciled, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      entry.method,
      entry.path,
      entry.statusCode,
      entry.attempt,
      entry.latencyMs,
      entry.idemKey || null,
      entry.error || null,
      entry.reconciled ? 1 : 0,
      new Date().toISOString()
    );
  } catch {
    // avoid logging failures crashing business flow
  }
}

export function getRuntimeState(key: string): string | null {
  const db = getDb();
  const row = db.prepare(`SELECT value FROM runtime_state WHERE key = ?`).get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setRuntimeState(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO runtime_state (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value);
}
