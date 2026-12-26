import { getDb } from './db.js';

export type BrandTone = 'warm' | 'formal' | 'casual' | 'concise';
export type AllowedAction = 'reattempt' | 'address_update' | 'prepaid' | 'rto';
export type SupportedLanguage = 'en' | 'hinglish' | 'hi' | 'ta';

export interface BrandConfig {
  brand: string;
  tone: BrandTone;
  allowedActions: AllowedAction[];
  languages: SupportedLanguage[];
  reminderDelayMinutes: number;
  voiceFallbackEnabled: boolean;
  maxReattemptDays: number;
  rtoCostInr: number;
  updatedAt: string;
}

export const KNOWN_BRANDS: Array<Omit<BrandConfig, 'updatedAt'>> = [
  { brand: 'Wakefit', tone: 'warm', allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages: ['en', 'hinglish', 'hi', 'ta'], reminderDelayMinutes: 30, voiceFallbackEnabled: true, maxReattemptDays: 3, rtoCostInr: 200 },
  { brand: 'Plum', tone: 'warm', allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages: ['en', 'hinglish', 'hi', 'ta'], reminderDelayMinutes: 30, voiceFallbackEnabled: true, maxReattemptDays: 3, rtoCostInr: 165 },
  { brand: 'Bewakoof', tone: 'casual', allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages: ['en', 'hinglish', 'hi', 'ta'], reminderDelayMinutes: 25, voiceFallbackEnabled: true, maxReattemptDays: 3, rtoCostInr: 155 },
  { brand: 'Snitch', tone: 'casual', allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages: ['en', 'hinglish', 'hi', 'ta'], reminderDelayMinutes: 25, voiceFallbackEnabled: true, maxReattemptDays: 3, rtoCostInr: 170 },
  { brand: 'boAt', tone: 'concise', allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages: ['en', 'hinglish', 'hi', 'ta'], reminderDelayMinutes: 20, voiceFallbackEnabled: true, maxReattemptDays: 3, rtoCostInr: 185 },
  { brand: 'Lenskart Lite', tone: 'formal', allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages: ['en', 'hinglish', 'hi', 'ta'], reminderDelayMinutes: 30, voiceFallbackEnabled: true, maxReattemptDays: 3, rtoCostInr: 190 },
  { brand: 'Sugar Cosmetics', tone: 'warm', allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages: ['en', 'hinglish', 'hi', 'ta'], reminderDelayMinutes: 30, voiceFallbackEnabled: true, maxReattemptDays: 3, rtoCostInr: 160 },
  { brand: 'Mamaearth', tone: 'warm', allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages: ['en', 'hinglish', 'hi', 'ta'], reminderDelayMinutes: 30, voiceFallbackEnabled: true, maxReattemptDays: 3, rtoCostInr: 165 },
  { brand: 'The Souled Store', tone: 'casual', allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages: ['en', 'hinglish', 'hi', 'ta'], reminderDelayMinutes: 30, voiceFallbackEnabled: true, maxReattemptDays: 3, rtoCostInr: 175 },
  { brand: 'Bombay Shaving Co', tone: 'formal', allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages: ['en', 'hinglish', 'hi', 'ta'], reminderDelayMinutes: 30, voiceFallbackEnabled: true, maxReattemptDays: 3, rtoCostInr: 170 },
];

export function ensureBrandConfigsSeeded(): void {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO brand_configs
      (brand, tone, allowed_actions_json, languages_json, reminder_delay_minutes, voice_fallback_enabled, max_reattempt_days, rto_cost_inr, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const now = new Date().toISOString();
  for (const b of KNOWN_BRANDS) {
    stmt.run(
      b.brand,
      b.tone,
      JSON.stringify(b.allowedActions),
      JSON.stringify(b.languages),
      b.reminderDelayMinutes,
      b.voiceFallbackEnabled ? 1 : 0,
      b.maxReattemptDays,
      b.rtoCostInr,
      now
    );
  }
}

function rowToBrandConfig(row: Record<string, unknown>): BrandConfig {
  return {
    brand: String(row.brand),
    tone: String(row.tone) as BrandTone,
    allowedActions: JSON.parse(String(row.allowed_actions_json)) as AllowedAction[],
    languages: JSON.parse(String(row.languages_json)) as SupportedLanguage[],
    reminderDelayMinutes: Number(row.reminder_delay_minutes),
    voiceFallbackEnabled: Boolean(row.voice_fallback_enabled),
    maxReattemptDays: Number(row.max_reattempt_days),
    rtoCostInr: Number(row.rto_cost_inr),
    updatedAt: String(row.updated_at),
  };
}

export function listBrandConfigs(): BrandConfig[] {
  ensureBrandConfigsSeeded();
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM brand_configs ORDER BY brand ASC`).all() as Array<Record<string, unknown>>;
  return rows.map(rowToBrandConfig);
}

export function getBrandConfig(brand: string): BrandConfig {
  ensureBrandConfigsSeeded();
  const db = getDb();
  const row = db.prepare(`SELECT * FROM brand_configs WHERE LOWER(brand) = LOWER(?)`).get(brand) as
    | Record<string, unknown>
    | undefined;
  if (row) return rowToBrandConfig(row);
  return {
    brand,
    tone: 'warm',
    allowedActions: ['reattempt', 'address_update', 'prepaid', 'rto'],
    languages: ['en', 'hinglish', 'hi', 'ta'],
    reminderDelayMinutes: 30,
    voiceFallbackEnabled: true,
    maxReattemptDays: 3,
    rtoCostInr: 175,
    updatedAt: new Date().toISOString(),
  };
}

export function upsertBrandConfig(input: Omit<BrandConfig, 'updatedAt'>): BrandConfig {
  ensureBrandConfigsSeeded();
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO brand_configs
      (brand, tone, allowed_actions_json, languages_json, reminder_delay_minutes, voice_fallback_enabled, max_reattempt_days, rto_cost_inr, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(brand) DO UPDATE SET
      tone = excluded.tone,
      allowed_actions_json = excluded.allowed_actions_json,
      languages_json = excluded.languages_json,
      reminder_delay_minutes = excluded.reminder_delay_minutes,
      voice_fallback_enabled = excluded.voice_fallback_enabled,
      max_reattempt_days = excluded.max_reattempt_days,
      rto_cost_inr = excluded.rto_cost_inr,
      updated_at = excluded.updated_at
  `).run(
    input.brand,
    input.tone,
    JSON.stringify(input.allowedActions),
    JSON.stringify(input.languages),
    input.reminderDelayMinutes,
    input.voiceFallbackEnabled ? 1 : 0,
    Math.min(3, Math.max(0, input.maxReattemptDays)),
    input.rtoCostInr,
    now
  );
  return getBrandConfig(input.brand);
}
