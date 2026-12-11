// Daily opening card (ADR 0386, issue #503): pure types and dated-line parser for brain-configured deadlines and
// reminders read once per day on app or Orchestrator open with zero model calls. Shared by main (daily-opening/service.ts)
// and the renderer (store/daily-opening.ts, DailyOpeningCard.tsx); contract.ts re-exports these types with 'brain:dailyOpening'.

export type DailyOpeningOp = 'open' | 'get' | 'dismiss';
export type DailyOpeningUrgency = 'overdue' | 'today' | 'upcoming';
export type DailyOpeningError = 'invalidConfig' | 'missingFile' | 'unreadable';

export interface DailyOpeningConfig {
  /** Relative path inside the brain folder (e.g. "scadenze.md"). */
  file: string;
  /** Lookahead window in days (0 = overdue and today only; default DEFAULT_DAILY_OPENING_DAYS). */
  days: number;
}

export interface DailyOpeningItem {
  /** 1-based line number in the brain file (used to open the exact line in the file viewer). */
  line: number;
  /** ISO calendar date YYYY-MM-DD parsed from the line. */
  date: string;
  urgency: DailyOpeningUrgency;
  /** Calendar day difference relative to today (negative = overdue, 0 = today, positive = in N days). */
  daysDelta: number;
  /** Optional short category tag when written as `- YYYY-MM-DD · category · text`. */
  category?: string;
  /** Cleaned display text for the card row. */
  text: string;
}

export interface DailyOpeningCard {
  /** Local day YYYY-MM-DD when the card was built. */
  today: string;
  /** Brain-relative file path from brain.json dailyOpening.file. */
  file: string;
  /** Absolute path for opening in the read-only file viewer (empty when config is invalid). */
  filePath: string;
  /** Configured lookahead window in days. */
  days: number;
  /** Due items sorted earliest-first, capped at MAX_DAILY_OPENING_ITEMS. */
  items: DailyOpeningItem[];
  /** Total matching items before the display cap. */
  total: number;
  /** Present when brain.json dailyOpening is malformed or the target file cannot be read. */
  error?: DailyOpeningError;
}

export interface DailyOpeningState {
  /** True when brain.json defines dailyOpening. */
  configured: boolean;
  /** True when the card should be shown now (not dismissed today and has items or an error). */
  show: boolean;
  /** Card data when show is true (or on explicit `get` while configured). */
  card: DailyOpeningCard | null;
}

export const DEFAULT_DAILY_OPENING_DAYS = 7;
export const MAX_DAILY_OPENING_DAYS = 365;
export const MAX_DAILY_OPENING_ITEMS = 12;

const MS_PER_DAY = 86_400_000;
const MAX_LINE_CHARS = 140;
const MAX_CATEGORY_CHARS = 24;
const FENCE_RE = /^[ \t]*(?:`{3,}|~{3,})/;
const BULLET_RE = /^\s*(?:[-*+]|\d+\.)\s+/;
const CHECKBOX_RE = /^\[([xX ])\]\s+/;
const DATE_LINE_RE = /^(\d{4}-\d{2}-\d{2})(?:\s*(?:·|\||:|-|–|—)\s*|\s+)(.+)$/;
const PURE_MD_LINK_RE = /^\[([^\]]+)\]\((?:[^()\s]+|\([^)]*\))+\)$/;
const MD_LINK_RE = /\[([^\]]+)\]\((?:[^()\s]+|\([^)]*\))+\)/g;

/** Strict YYYY-MM-DD parser returning UTC epoch days, or null for impossible calendar dates (e.g. 2026-02-30). */
export function parseIsoDay(raw: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return Math.floor(ms / MS_PER_DAY);
}

const cleanInline = (s: string): string =>
  s.replace(MD_LINK_RE, '$1').replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim();

const cut = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

function parseItemBody(rawRest: string): { category?: string; text: string } | null {
  const parts = rawRest.split(/\s*·\s*/).map(p => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    // Drop trailing source-link segments like `· [mail](https://...)` or `· [polizza](...)`
    while (parts.length > 1 && PURE_MD_LINK_RE.test(parts[parts.length - 1]!)) parts.pop();
  }
  let category: string | undefined;
  if (parts.length > 1) {
    const first = cleanInline(parts[0]!);
    if (first && first.length <= MAX_CATEGORY_CHARS && !/[:/]/.test(first) && !PURE_MD_LINK_RE.test(parts[0]!)) {
      category = first;
      parts.shift();
    }
  }
  const text = cut(cleanInline(parts.join(' · ')), MAX_LINE_CHARS);
  return text ? { ...(category ? { category } : {}), text } : null;
}

/**
 * Parses dated lines (`- YYYY-MM-DD ...`, `- [ ] YYYY-MM-DD ...`, or `YYYY-MM-DD ...`) from a brain file,
 * keeping items due today, overdue, or within `days` calendar days, sorted earliest-first.
 */
export function parseDailyOpeningLines(text: string, today: string, days: number): { items: DailyOpeningItem[]; total: number } {
  const todayDays = parseIsoDay(today);
  if (todayDays === null) return { items: [], total: 0 };
  const windowDays = Number.isSafeInteger(days) ? Math.min(Math.max(days, 0), MAX_DAILY_OPENING_DAYS) : DEFAULT_DAILY_OPENING_DAYS;
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
  const matched: DailyOpeningItem[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    if (FENCE_RE.test(raw)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('<!--')) continue;
    let body = trimmed.replace(BULLET_RE, '');
    const cb = CHECKBOX_RE.exec(body);
    if (cb) {
      if (cb[1]!.toLowerCase() === 'x') continue;
      body = body.slice(cb[0].length);
    }
    const dm = DATE_LINE_RE.exec(body);
    if (!dm) continue;
    const date = dm[1]!;
    const itemDays = parseIsoDay(date);
    if (itemDays === null) continue;
    const daysDelta = itemDays - todayDays;
    if (daysDelta > windowDays) continue;
    const parsed = parseItemBody(dm[2]!);
    if (!parsed) continue;
    const urgency: DailyOpeningUrgency = daysDelta < 0 ? 'overdue' : daysDelta === 0 ? 'today' : 'upcoming';
    matched.push({ line: i + 1, date, urgency, daysDelta, ...parsed });
  }
  matched.sort((a, b) => a.date.localeCompare(b.date) || a.line - b.line);
  return { items: matched.slice(0, MAX_DAILY_OPENING_ITEMS), total: matched.length };
}
