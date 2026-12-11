// The input tokens an ACP Orchestrator reads per turn, with and without its budget rollover (ADR 0369; topics retired
// by ADR 0383), on a fixed transcript fixture (test/fixtures/orchestrator-topics/antigravity-day.json, a day recorded
// when topics existed: only its turns are read): no live call, no engine. Without: the session only grows (ACP engines
// have no compaction), every model call re-reads it. With: the real rollover rule and brief (orchestrator-rollover.ts,
// orchestrator-brief.ts) run on the same day; a rollover starts the context again from the role text and the brief.
// Same engine model on both sides: a call reads the context so far, a turn's tool outputs and reply grow it. The numbers
// are printed for the ADR and pinned loosely.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChatItem } from '../../../src/shared/contract';
import { orchestratorRole } from '../../../src/main/agents/orchestrator-role';
import { orchestratorBrief } from '../../../src/main/agents/orchestrator-brief';
import { ROLLOVER_NOTE, rolloverDue } from '../../../src/main/chats/orchestrator-rollover';

interface Turn { min: number; text: string; reply: string; toolChars: number; calls: number; from?: string; opens?: { id: string; title: string; cwd: string } }
const fx = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../fixtures/orchestrator-topics/antigravity-day.json'), 'utf8')) as { start: number; baseTokens: number; turns: Turn[] };
const tok = (chars: number): number => Math.round(chars / 4);
/** the hints the app puts under his message (where, open asks, the estimate): about this much */
const HINTS = 400;
const ESSENTIALS = 'me.md:\n' + 'x'.repeat(700) + '\nnow.md:\n' + 'y'.repeat(700);

function day(rollover: boolean) {
  const items: ChatItem[] = [], chats: { id: string; title: string; cwd: string }[] = [], role = orchestratorRole();
  let ctx = fx.baseTokens + tok(role.length), rollovers = 0, n = 0;
  // the session a rollover started, as the manager tracks it (manager-rollover.ts orchestratorRollover): the user's
  // messages into it and its size after its first turn
  let fresh: { turns: number; base?: number } | null = null;
  const perTurn: number[] = [];
  for (const t of fx.turns) {
    const now = fx.start + t.min * 60_000;
    if (!t.from) {
      if (fresh && fresh.base === undefined && fresh.turns > 0) fresh.base = ctx;
      const reason = rollover ? rolloverDue({ kind: 'acp', contextTokens: ctx, idle: true, ...(fresh ? { turns: fresh.turns, ...(fresh.base ? { baseTokens: fresh.base } : {}) } : {}) }) : null;
      if (reason) {
        rollovers++;
        const brief = orchestratorBrief({ items, chats: chats.map(c => ({ id: c.id, title: c.title, state: 'idle' })), essentials: ESSENTIALS });
        ctx = fx.baseTokens + tok(role.length + ROLLOVER_NOTE.length + brief.length);
        fresh = { turns: 1 };
      } else if (fresh) fresh.turns++;
    }
    ctx += tok(t.text.length + HINTS);
    const growth = tok(t.toolChars + t.reply.length);
    let input = 0;
    for (let j = 0; j < t.calls; j++) input += ctx + Math.round(growth * j / t.calls);
    ctx += growth;
    perTurn.push(input);
    n++;
    items.push({ kind: 'user', id: `u${n}`, at: now, text: t.text, ...(t.from ? { from: t.from } : {}) });
    items.push({ kind: 'assistant', id: `a${n}`, at: now + 1000, text: t.reply });
    if (t.opens) chats.push(t.opens);
  }
  const sorted = [...perTurn].sort((a, b) => a - b), q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
  return { total: perTurn.reduce((a, b) => a + b, 0), p50: q(0.5), p90: q(0.9), max: sorted.at(-1)!, endContext: ctx, rollovers };
}

describe('input tokens of an ACP Orchestrator day (fixture, no live calls)', () => {
  it('drop with the budget rollover alone, which starts a fresh session now and then, never every other message', () => {
    const before = day(false), after = day(true);
    const k = (n: number) => `${Math.round(n / 1000)}k`;
    console.log(`[ADR 0383 fixture] turns ${fx.turns.length} · no rollover: total ${k(before.total)}, p50 ${k(before.p50)}, p90 ${k(before.p90)}, max ${k(before.max)}, context at the end ${k(before.endContext)} · budget rollover: total ${k(after.total)}, p50 ${k(after.p50)}, p90 ${k(after.p90)}, max ${k(after.max)}, context at the end ${k(after.endContext)}, rollovers ${after.rollovers}`);
    expect(after.total).toBeLessThan(before.total);
    expect(after.max).toBeLessThan(before.max);
    expect(after.endContext).toBeLessThan(before.endContext);
    expect(after.rollovers).toBeGreaterThan(0);
    expect(after.rollovers).toBeLessThan(fx.turns.length / 3);
  });
});
