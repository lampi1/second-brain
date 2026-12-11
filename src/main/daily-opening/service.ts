// Daily opening card service (ADR 0386, issue #503): reads brain.json `dailyOpening` ({ file, days }) and parses
// dated lines from that brain file on demand with zero model calls and zero background watchers. Tracks once-per-day
// dismissal per brain folder in userData/daily-opening.json. Off in test suites unless SB_DAILY_OPENING=1.
// Built by wiring.ts and demo-wiring.ts; IPC 'brain:dailyOpening' in ipc-handlers/brain.ts; pure parser in shared/daily-opening.ts.
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_DAILY_OPENING_DAYS,
  MAX_DAILY_OPENING_DAYS,
  parseDailyOpeningLines,
  type DailyOpeningCard,
  type DailyOpeningOp,
  type DailyOpeningState,
} from '../../shared/daily-opening';
import { readLocal, writeLocal } from '../agents/local-store';
import { localDay } from '../jobs/scheduler';
import { errText, log } from '../log';

const MAX_BYTES = 2_000_000;
const MAX_ROOT_HISTORY = 20;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

interface StoredDismissals {
  version: 1;
  dismissed: Record<string, string>;
}

export interface DailyOpeningDeps {
  /** Local state file under userData (e.g. daily-opening.json). */
  file: string;
  /** Current brain root folder, or null when no brain is configured. */
  brainRoot(): string | null;
  now?(): number;
  env?: NodeJS.ProcessEnv;
}

type ConfigRead =
  | { kind: 'none' }
  | { kind: 'invalid'; file: string; days: number }
  | { kind: 'ok'; file: string; filePath: string; days: number };

function rootKey(root: string): string {
  const resolved = path.resolve(root);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** Confines a brain-relative path inside `root` without traversal or symlinks. */
function confineBrainPath(root: string, relative: string): string {
  if (!relative || path.isAbsolute(relative) || relative.split(/[\\/]/).some(p => !p || p === '..' || p === '.') || /[:\x00-\x1f]/.test(relative)) {
    throw new Error('Use a relative brain path without traversal.');
  }
  const base = fs.realpathSync(root);
  let cursor = base;
  for (const part of relative.split(/[\\/]/)) {
    cursor = path.join(cursor, part);
    try {
      if (fs.lstatSync(cursor).isSymbolicLink()) throw new Error('Brain links are not allowed.');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }
  return cursor;
}

function readBoundedUtf8(filePath: string): { kind: 'ok'; text: string } | { kind: 'missing' } | { kind: 'unreadable' } {
  try {
    const stat = fs.lstatSync(filePath);
    if (stat.isSymbolicLink() || !stat.isFile() || stat.size > MAX_BYTES) return { kind: 'unreadable' };
    return { kind: 'ok', text: fs.readFileSync(filePath, 'utf8') };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'missing' };
    return { kind: 'unreadable' };
  }
}

function readBrainConfig(root: string): ConfigRead {
  let brainJsonPath: string;
  try {
    brainJsonPath = confineBrainPath(root, 'brain.json');
  } catch {
    return { kind: 'none' };
  }
  const raw = readBoundedUtf8(brainJsonPath);
  if (raw.kind !== 'ok') return { kind: 'none' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.text.replace(/^\uFEFF/, ''));
  } catch {
    return { kind: 'none' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { kind: 'none' };
  const entry = (parsed as Record<string, unknown>).dailyOpening;
  if (entry === undefined || entry === null || entry === false) return { kind: 'none' };
  if (typeof entry !== 'object' || Array.isArray(entry)) {
    return { kind: 'invalid', file: '', days: DEFAULT_DAILY_OPENING_DAYS };
  }
  const rec = entry as Record<string, unknown>;
  const file = typeof rec.file === 'string' ? rec.file.trim() : '';
  const daysRaw = rec.days;
  const days = daysRaw === undefined
    ? DEFAULT_DAILY_OPENING_DAYS
    : (typeof daysRaw === 'number' && Number.isSafeInteger(daysRaw) && daysRaw >= 0 && daysRaw <= MAX_DAILY_OPENING_DAYS ? daysRaw : -1);
  if (!file || days < 0) {
    return { kind: 'invalid', file, days: days >= 0 ? days : DEFAULT_DAILY_OPENING_DAYS };
  }
  try {
    const filePath = confineBrainPath(root, file);
    return { kind: 'ok', file, filePath, days };
  } catch {
    return { kind: 'invalid', file, days };
  }
}

export class DailyOpeningService {
  private st: StoredDismissals = { version: 1, dismissed: {} };

  constructor(private readonly d: DailyOpeningDeps) {
    try {
      const raw = readLocal(d.file) as Partial<StoredDismissals> | undefined;
      if (raw?.version === 1 && raw.dismissed && typeof raw.dismissed === 'object' && !Array.isArray(raw.dismissed)) {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(raw.dismissed)) {
          if (typeof v === 'string' && DAY_RE.test(v)) clean[k] = v;
        }
        this.st = { version: 1, dismissed: clean };
      }
    } catch { /* corrupt local file: start fresh without overwriting until next dismiss */ }
  }

  private now(): number { return this.d.now?.() ?? Date.now(); }

  private enabled(): boolean {
    const env = this.d.env ?? process.env;
    return !env.SB_TEST || env.SB_DAILY_OPENING === '1';
  }

  private save(): void {
    const entries = Object.entries(this.st.dismissed);
    if (entries.length > MAX_ROOT_HISTORY) {
      this.st.dismissed = Object.fromEntries(entries.slice(entries.length - MAX_ROOT_HISTORY));
    }
    try {
      writeLocal(this.d.file, this.st);
    } catch (e) {
      log.warn('brain', 'daily opening dismissal not saved', { cause: errText(e), hint: 'check the app data folder is writable' });
    }
  }

  handle(arg?: { op?: DailyOpeningOp }): DailyOpeningState {
    const op: DailyOpeningOp = arg?.op === 'get' || arg?.op === 'dismiss' ? arg.op : 'open';
    const root = this.d.brainRoot();
    if (!root) return { configured: false, show: false, card: null };
    const cfg = readBrainConfig(root);
    if (cfg.kind === 'none') return { configured: false, show: false, card: null };

    const today = localDay(this.now());
    const key = rootKey(root);
    if (op === 'dismiss') {
      this.st.dismissed[key] = today;
      this.save();
      return { configured: true, show: false, card: null };
    }

    const dismissedToday = this.st.dismissed[key] === today;
    if (op === 'open' && (!this.enabled() || dismissedToday)) {
      return { configured: true, show: false, card: null };
    }

    const card = this.buildCard(cfg, today);
    const hasContent = card.items.length > 0 || !!card.error;
    const show = this.enabled() && !dismissedToday && hasContent;
    return { configured: true, show, card: show || op === 'get' ? card : null };
  }

  private buildCard(cfg: Exclude<ConfigRead, { kind: 'none' }>, today: string): DailyOpeningCard {
    if (cfg.kind === 'invalid') {
      return { today, file: cfg.file, filePath: '', days: cfg.days, items: [], total: 0, error: 'invalidConfig' };
    }
    const read = readBoundedUtf8(cfg.filePath);
    if (read.kind === 'missing') {
      return { today, file: cfg.file, filePath: cfg.filePath, days: cfg.days, items: [], total: 0, error: 'missingFile' };
    }
    if (read.kind === 'unreadable') {
      return { today, file: cfg.file, filePath: cfg.filePath, days: cfg.days, items: [], total: 0, error: 'unreadable' };
    }
    const { items, total } = parseDailyOpeningLines(read.text, today, cfg.days);
    return { today, file: cfg.file, filePath: cfg.filePath, days: cfg.days, items, total };
  }
}
