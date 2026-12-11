// Unit tests for the daily opening card (ADR 0386, issue #503): pure dated-line parser (shared/daily-opening.ts),
// service lifecycle, path confinement, once-per-day dismissal across restarts (main/daily-opening/service.ts),
// contract registration, and app_guide discoverability. Deterministic (fixed timestamps, temp dirs, no sleeps/processes).
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { INVOKE_CHANNELS } from '../../src/shared/contract';
import { MAX_DAILY_OPENING_ITEMS, parseDailyOpeningLines, parseIsoDay } from '../../src/shared/daily-opening';
import { DailyOpeningService } from '../../src/main/daily-opening/service';
import { entries } from '../../src/main/appctl/guide';
import { DEFAULTS, schema } from '../../src/main/brain/config';

const dirs: string[] = [];
const tmp = (prefix: string): string => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  dirs.push(d);
  return d;
};

afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('parseDailyOpeningLines (pure)', () => {
  it('validates strict calendar ISO dates', () => {
    expect(parseIsoDay('2026-12-11')).not.toBeNull();
    expect(parseIsoDay('2026-02-30')).toBeNull();
    expect(parseIsoDay('2026-13-01')).toBeNull();
    expect(parseIsoDay('11-12-2026')).toBeNull();
  });

  it('parses overdue, today, and upcoming items within N days while skipping completed, undated, and fenced lines', () => {
    const md = [
      '# Scadenze',
      '```markdown',
      '- 2026-12-11 · code · Inside fenced block',
      '```',
      '- 2026-12-08 · bolletta · Fastweb fattura 9,95 € · [mail](https://example.com/mail/1)',
      '- 2026-12-11 · casa · Conferma convocazione · [link](https://example.com/a)',
      '- [ ] 2026-12-14 · bolletta · TARI saldo **97,00 €**',
      '- [x] 2026-12-11 · casa · Voce già chiusa',
      '- [X] 2026-12-10 · casa · Altra voce chiusa',
      '* 2026-12-18 · limite · Esattamente tra 7 giorni',
      '- 2026-12-19 · futuro · Oltre finestra (8 giorni)',
      '- ? · camper · Senza data',
      '- 2026-02-30 · invalid · Impossible date',
    ].join('\n');

    const { items, total } = parseDailyOpeningLines(md, '2026-12-11', 7);
    expect(total).toBe(4);
    expect(items).toEqual([
      { line: 5, date: '2026-12-08', urgency: 'overdue', daysDelta: -3, category: 'bolletta', text: 'Fastweb fattura 9,95 €' },
      { line: 6, date: '2026-12-11', urgency: 'today', daysDelta: 0, category: 'casa', text: 'Conferma convocazione' },
      { line: 7, date: '2026-12-14', urgency: 'upcoming', daysDelta: 3, category: 'bolletta', text: 'TARI saldo 97,00 €' },
      { line: 10, date: '2026-12-18', urgency: 'upcoming', daysDelta: 7, category: 'limite', text: 'Esattamente tra 7 giorni' },
    ]);
  });

  it('supports days = 0 (overdue and today only) and preserves inline markdown link labels', () => {
    const md = [
      '2026-12-10: Overdue item',
      '2026-12-11 - Renew [Domain](https://example.com) today',
      '2026-12-12 - Tomorrow item',
    ].join('\n');
    const { items, total } = parseDailyOpeningLines(md, '2026-12-11', 0);
    expect(total).toBe(2);
    expect(items.map(i => ({ date: i.date, urgency: i.urgency, text: i.text }))).toEqual([
      { date: '2026-12-10', urgency: 'overdue', text: 'Overdue item' },
      { date: '2026-12-11', urgency: 'today', text: 'Renew Domain today' },
    ]);
  });

  it('caps displayed items at MAX_DAILY_OPENING_ITEMS while reporting full total', () => {
    const lines = Array.from({ length: MAX_DAILY_OPENING_ITEMS + 5 }, (_, i) => `- 2026-12-11 · Item ${i + 1}`);
    const { items, total } = parseDailyOpeningLines(lines.join('\n'), '2026-12-11', 7);
    expect(total).toBe(MAX_DAILY_OPENING_ITEMS + 5);
    expect(items).toHaveLength(MAX_DAILY_OPENING_ITEMS);
    expect(items[0]!.text).toBe('Item 1');
  });
});

describe('DailyOpeningService', () => {
  const day1 = new Date(2026, 11, 11, 9, 0, 0).getTime(); // 2026-12-11 09:00 local
  const day1Later = new Date(2026, 11, 11, 18, 0, 0).getTime();
  const day2 = new Date(2026, 11, 12, 8, 30, 0).getTime(); // 2026-12-12 08:30 local

  it('returns unconfigured when brainRoot is null, brain.json is missing, or dailyOpening is absent', () => {
    const data = tmp('sb-do-data-');
    const brain = tmp('sb-do-brain-');
    const stateFile = path.join(data, 'daily-opening.json');

    expect(new DailyOpeningService({ file: stateFile, brainRoot: () => null, env: {} }).handle()).toEqual({ configured: false, show: false, card: null });
    expect(new DailyOpeningService({ file: stateFile, brainRoot: () => brain, env: {} }).handle()).toEqual({ configured: false, show: false, card: null });

    fs.writeFileSync(path.join(brain, 'brain.json'), JSON.stringify({ machinery: 'product-v1' }));
    expect(new DailyOpeningService({ file: stateFile, brainRoot: () => brain, env: {} }).handle()).toEqual({ configured: false, show: false, card: null });
  });

  it('reads configured due items once per day, hides after dismiss across restarts, and returns next day', () => {
    const data = tmp('sb-do-data-');
    const brain = tmp('sb-do-brain-');
    const stateFile = path.join(data, 'daily-opening.json');
    fs.writeFileSync(path.join(brain, 'brain.json'), JSON.stringify({ machinery: 'product-v1', dailyOpening: { file: 'scadenze.md', days: 5 } }));
    fs.writeFileSync(path.join(brain, 'scadenze.md'), [
      '- 2026-12-11 · casa · Conferma assemblea',
      '- 2026-12-15 · bolletta · Pagare TARI',
      '- 2026-12-25 · camper · Lontano',
    ].join('\n'));

    let clock = day1;
    const svc1 = new DailyOpeningService({ file: stateFile, brainRoot: () => brain, now: () => clock, env: {} });
    const opened = svc1.handle({ op: 'open' });
    expect(opened.configured).toBe(true);
    expect(opened.show).toBe(true);
    expect(opened.card?.items).toHaveLength(2);
    expect(opened.card?.filePath).toBe(path.join(brain, 'scadenze.md'));

    // Dismiss hides for the rest of the day, including across a new service instance (restart)
    const dismissed = svc1.handle({ op: 'dismiss' });
    expect(dismissed).toEqual({ configured: true, show: false, card: null });

    clock = day1Later;
    const svc2 = new DailyOpeningService({ file: stateFile, brainRoot: () => brain, now: () => clock, env: {} });
    expect(svc2.handle({ op: 'open' })).toEqual({ configured: true, show: false, card: null });

    // Next local day shows again
    clock = day2;
    const nextDay = svc2.handle({ op: 'open' });
    expect(nextDay.show).toBe(true);
    expect(nextDay.card?.items).toHaveLength(2);
  });

  it('hides the card when zero items are due within the window', () => {
    const data = tmp('sb-do-data-');
    const brain = tmp('sb-do-brain-');
    fs.writeFileSync(path.join(brain, 'brain.json'), JSON.stringify({ dailyOpening: { file: 'scadenze.md', days: 3 } }));
    fs.writeFileSync(path.join(brain, 'scadenze.md'), '- 2026-12-31 · bolletta · Fine anno\n');

    const svc = new DailyOpeningService({ file: path.join(data, 'daily-opening.json'), brainRoot: () => brain, now: () => day1, env: {} });
    expect(svc.handle({ op: 'open' })).toEqual({ configured: true, show: false, card: null });
    const got = svc.handle({ op: 'get' });
    expect(got.configured).toBe(true);
    expect(got.show).toBe(false);
    expect(got.card?.items).toEqual([]);
  });

  it('rejects traversal outside brainRoot and surfaces missingFile / invalidConfig errors safely', () => {
    const data = tmp('sb-do-data-');
    const brain = tmp('sb-do-brain-');
    const stateFile = path.join(data, 'daily-opening.json');

    fs.writeFileSync(path.join(brain, 'brain.json'), JSON.stringify({ dailyOpening: { file: '../secret.md', days: 7 } }));
    const svc = new DailyOpeningService({ file: stateFile, brainRoot: () => brain, now: () => day1, env: {} });
    const bad = svc.handle({ op: 'open' });
    expect(bad.show).toBe(true);
    expect(bad.card?.error).toBe('invalidConfig');
    expect(bad.card?.filePath).toBe('');

    fs.writeFileSync(path.join(brain, 'brain.json'), JSON.stringify({ dailyOpening: { file: 'missing.md', days: 7 } }));
    const missing = svc.handle({ op: 'open' });
    expect(missing.show).toBe(true);
    expect(missing.card?.error).toBe('missingFile');
  });

  it('respects SB_TEST gate unless SB_DAILY_OPENING=1', () => {
    const data = tmp('sb-do-data-');
    const brain = tmp('sb-do-brain-');
    fs.writeFileSync(path.join(brain, 'brain.json'), JSON.stringify({ dailyOpening: { file: 'scadenze.md' } }));
    fs.writeFileSync(path.join(brain, 'scadenze.md'), '- 2026-12-11 · Test item\n');

    const gated = new DailyOpeningService({ file: path.join(data, 's1.json'), brainRoot: () => brain, now: () => day1, env: { SB_TEST: '1' } });
    expect(gated.handle({ op: 'open' })).toEqual({ configured: true, show: false, card: null });

    const enabled = new DailyOpeningService({ file: path.join(data, 's2.json'), brainRoot: () => brain, now: () => day1, env: { SB_TEST: '1', SB_DAILY_OPENING: '1' } });
    expect(enabled.handle({ op: 'open' }).show).toBe(true);
  });
});

describe('contract and app_guide coverage', () => {
  it('registers brain:dailyOpening on INVOKE_CHANNELS and documents daily opening in app_guide', () => {
    expect(INVOKE_CHANNELS).toContain('brain:dailyOpening');
    const all = entries(null, { window: () => null, settings: { schema, get: () => DEFAULTS }, tools: () => [] }, 'it');
    expect(all.some(e => e.kind === 'concept' && /apertura giornaliera|scadenze/i.test(e.title) && /dailyOpening/.test(e.text))).toBe(true);
  });
});
