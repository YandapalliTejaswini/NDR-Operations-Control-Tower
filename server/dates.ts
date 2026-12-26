/**
 * IST (Asia/Kolkata) date utilities and multilingual slot/date parser.
 * Business rule: Re-attempts allowed today to +3 days ahead (IST), NO Sundays.
 */

export type Slot = 'morning' | 'afternoon' | 'evening';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function nowInIST(now: Date = new Date()): Date {
  return new Date(now.getTime() + IST_OFFSET_MS);
}

export function todayISTDateString(now: Date = new Date()): string {
  const ist = nowInIST(now);
  return ist.toISOString().slice(0, 10);
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function isSundayDateString(dateStr: string): boolean {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
}

export function dayNameFromDateString(dateStr: string, lang: string = 'en'): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const names: Record<string, string[]> = {
    en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    hinglish: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
    ta: ['ஞாயிறு', 'திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி'],
  };
  return (names[lang] || names.en)[dow];
}

export interface ResolvedDate {
  date: string;           // YYYY-MM-DD (never Sunday, clamped to today..+3 days IST)
  requestedOffset: number;
  actualOffset: number;
  wasSundayShifted: boolean;
  wasClamped: boolean;
}

/**
 * Resolves a desired day offset (0=today, 1=tomorrow, 2=day after, 3=+3 days)
 * to a valid non-Sunday IST date in [today, today+3].
 */
export function resolveValidDeliveryDate(requestedOffset: number, now: Date = new Date()): ResolvedDate {
  const today = todayISTDateString(now);
  let clamped = requestedOffset;
  let wasClamped = false;
  if (clamped < 0) {
    clamped = 0;
    wasClamped = true;
  } else if (clamped > 3) {
    clamped = 3;
    wasClamped = true;
  }

  let candidate = addDaysToDateString(today, clamped);
  let wasSundayShifted = false;
  if (isSundayDateString(candidate)) {
    wasSundayShifted = true;
    // Move forward to Monday if within +3 window, else backward to Saturday
    if (clamped + 1 <= 3) {
      clamped += 1;
      candidate = addDaysToDateString(today, clamped);
    } else {
      clamped = Math.max(0, clamped - 1);
      candidate = addDaysToDateString(today, clamped);
    }
  }

  return {
    date: candidate,
    requestedOffset,
    actualOffset: clamped,
    wasSundayShifted,
    wasClamped,
  };
}

export function getNextValidDates(count: number = 3, now: Date = new Date()): Array<{ date: string; label: string; offset: number }> {
  const today = todayISTDateString(now);
  const result: Array<{ date: string; label: string; offset: number }> = [];
  for (let i = 0; i <= 3 && result.length < count; i++) {
    const d = addDaysToDateString(today, i);
    if (!isSundayDateString(d)) {
      result.push({ date: d, label: `${dayNameFromDateString(d, 'en')} (${d})`, offset: i });
    }
  }
  return result;
}

export function parseDayOffset(text: string): number | null {
  const lower = text.toLowerCase();

  // Order matters: check "day after tomorrow" / "parso" / "परसों" / "நாளை மறுநாள்" BEFORE "tomorrow" / "kal"
  if (
    /\bday\s+after\s+tomorrow\b/.test(lower) ||
    /\bday\s+after\b/.test(lower) ||
    /\bin\s+2\s+days?\b/.test(lower) ||
    /\bparso[nm]?\b/.test(lower) ||
    /\bperson\b/.test(lower) ||
    /परसों|परसो|परसूं/.test(text) ||
    /நாளை\s*மறுநாள்|மறுநாள்/.test(text)
  ) {
    return 2;
  }

  if (
    /\bin\s+3\s+days?\b/.test(lower) ||
    /\bnarso[nm]?\b/.test(lower) ||
    /\btarso[nm]?\b/.test(lower) ||
    /नरसों|तरसों/.test(text)
  ) {
    return 3;
  }

  if (
    /\btomorrow\b/.test(lower) ||
    /\btmrw\b/.test(lower) ||
    /\btmr\b/.test(lower) ||
    /\bkal\b/.test(lower) ||
    /\bkall\b/.test(lower) ||
    /कल/.test(text) ||
    /நாளை/.test(text)
  ) {
    return 1;
  }

  if (
    /\btoday\b/.test(lower) ||
    /\baaj\b/.test(lower) ||
    /आज/.test(text) ||
    /இன்று|இன்னிக்கு/.test(text)
  ) {
    return 0;
  }

  // Match explicit weekday names if present (within next 3 days)
  const weekdays: Array<[RegExp, number]> = [
    [/\b(sunday|ravivar|itvaar|रविवार|ஞாயிறு)\b/i, 0],
    [/\b(monday|somvar|सोमवार|திங்கள்)\b/i, 1],
    [/\b(tuesday|mangalvar|मंगलवार|செவ்வாய்)\b/i, 2],
    [/\b(wednesday|budhvar|बुधवार|புதன்)\b/i, 3],
    [/\b(thursday|guruvar|वीरवार|गुरुवार|வியாழன்)\b/i, 4],
    [/\b(friday|shukravar|शुक्रवार|வெள்ளி)\b/i, 5],
    [/\b(saturday|shanivar|शनिवार|சனி)\b/i, 6],
  ];
  const todayStr = todayISTDateString();
  const [y, m, d] = todayStr.split('-').map(Number);
  const todayDow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  for (const [re, targetDow] of weekdays) {
    if (re.test(text)) {
      const diff = (targetDow - todayDow + 7) % 7;
      return diff <= 5 ? diff : 0;
    }
  }

  // Match YYYY-MM-DD explicit date
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) {
    const [iy, im, id] = iso[1].split('-').map(Number);
    const diffMs = Date.UTC(iy, im - 1, id) - Date.UTC(y, m - 1, d);
    return Math.round(diffMs / (24 * 60 * 60 * 1000));
  }

  return null;
}

export function parseSlot(text: string): Slot | null {
  const lower = text.toLowerCase();

  if (
    /\bmorning\b|\bmrng\b|\bsubah\b|\bsubha\b|\bsavere\b|\b9\s*am\b|\b10\s*am\b|\b11\s*am\b|\bam\b/.test(lower) ||
    /सुबह|सवेरे|प्रातः/.test(text) ||
    /காலை|காலையில்/.test(text)
  ) {
    return 'morning';
  }

  if (
    /\bafternoon\b|\bnoon\b|\bdopahar\b|\bdopeher\b|\bdopehar\b|\b12\s*pm\b|\b1\s*pm\b|\b2\s*pm\b|\b3\s*pm\b/.test(lower) ||
    /दोपहर|दुपहर/.test(text) ||
    /மதியம்|பிற்பகல்/.test(text)
  ) {
    return 'afternoon';
  }

  if (
    /\bevening\b|\beve\b|\bshaam\b|\bsham\b|\bshyam\b|\bnight\b|\braat\b|\b4\s*pm\b|\b5\s*pm\b|\b6\s*pm\b|\b7\s*pm\b|\b8\s*pm\b/.test(lower) ||
    /शाम|सायं|संध्या/.test(text) ||
    /மாலை|மாலையில்|சாயங்காலம்/.test(text)
  ) {
    return 'evening';
  }

  return null;
}

export function formatSlotLabel(slot: Slot, lang: string): string {
  const labels: Record<string, Record<Slot, string>> = {
    en: { morning: 'morning (9 AM - 12 PM)', afternoon: 'afternoon (12 PM - 4 PM)', evening: 'evening (4 PM - 8 PM)' },
    hinglish: { morning: 'subah (9 AM - 12 PM)', afternoon: 'dopahar (12 PM - 4 PM)', evening: 'shaam (4 PM - 8 PM)' },
    hi: { morning: 'सुबह (9 AM - 12 PM)', afternoon: 'दोपहर (12 PM - 4 PM)', evening: 'शाम (4 PM - 8 PM)' },
    ta: { morning: 'காலை (9 AM - 12 PM)', afternoon: 'மதியம் (12 PM - 4 PM)', evening: 'மாலை (4 PM - 8 PM)' },
  };
  return (labels[lang] || labels.en)[slot];
}

export function formatDayOffsetLabel(offset: number, dateStr: string, lang: string): string {
  const dayName = dayNameFromDateString(dateStr, lang);
  if (lang === 'hi') {
    if (offset === 0) return `आज (${dateStr})`;
    if (offset === 1) return `कल, ${dayName} (${dateStr})`;
    if (offset === 2) return `परसों, ${dayName} (${dateStr})`;
    return `${dayName} (${dateStr})`;
  }
  if (lang === 'ta') {
    if (offset === 0) return `இன்று (${dateStr})`;
    if (offset === 1) return `நாளை, ${dayName} (${dateStr})`;
    if (offset === 2) return `நாளை மறுநாள், ${dayName} (${dateStr})`;
    return `${dayName} (${dateStr})`;
  }
  if (lang === 'hinglish') {
    if (offset === 0) return `aaj (${dateStr})`;
    if (offset === 1) return `kal, ${dayName} (${dateStr})`;
    if (offset === 2) return `parso, ${dayName} (${dateStr})`;
    return `${dayName} (${dateStr})`;
  }
  if (offset === 0) return `today (${dateStr})`;
  if (offset === 1) return `tomorrow, ${dayName} (${dateStr})`;
  if (offset === 2) return `day after tomorrow, ${dayName} (${dateStr})`;
  return `${dayName} (${dateStr})`;
}
