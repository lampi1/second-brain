// The Orchestrator's context rollover inside the chat manager (ADR 0369; topics retired by ADR 0383), on an in-process
// fake ACP engine (no real process, no tokens): an idle ACP Orchestrator past its budget starts a fresh session whose
// first message carries the role text and the brief of the conversation, an old [Topic] prefix left out. The rule
// itself (rolloverDue) is tested apart.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ChatManager } from '../../../src/main/chats/manager';
import type { HarnessSession, SessionOptions, SessionSink } from '../../../src/main/chats/session';
import { HandoffStore } from '../../../src/main/chats/handoff';
import { BRIEF_START } from '../../../src/main/agents/orchestrator-brief';
import { ROLLOVER_NOTE, ROLLOVER_POLICY, rolloverDue } from '../../../src/main/chats/orchestrator-rollover';
import type { PendingRequest } from '../../../src/shared/contract';
import { tmp } from './helpers';

const managers: ChatManager[] = [];
afterEach(async () => { for (const m of managers.splice(0)) await m.shutdown(); });

describe('rolloverDue', () => {
  const acp = ROLLOVER_POLICY.acp!;
  it('rolls an idle ACP engine past its budget only', () => {
    const base = { kind: 'acp', contextTokens: acp.budget, idle: true };
    expect(rolloverDue(base)).toBe('budget');
    expect(rolloverDue({ ...base, contextTokens: acp.budget - 1 })).toBeNull();
  });
  it('never while busy, under Remote Control, with an unknown context, or on Claude/Codex (their own compaction)', () => {
    const base = { kind: 'acp', contextTokens: 500_000, idle: true };
    expect(rolloverDue({ ...base, idle: false })).toBeNull();
    expect(rolloverDue({ ...base, remote: true })).toBeNull();
    expect(rolloverDue({ ...base, contextTokens: 0 })).toBeNull();
    expect(rolloverDue({ ...base, contextTokens: Number.NaN })).toBeNull();
    for (const kind of ['claude', 'codex', 'api']) expect(rolloverDue({ ...base, kind })).toBeNull();
  });
  it('rolls only a session grown since its first turn, and a fresh session takes its minimum of messages first', () => {
    const ctx = acp.budget + 5_000, base = { kind: 'acp', contextTokens: ctx, idle: true };
    // a fresh session already this large (the role, the brief, the engine's tools) does not roll for that alone
    expect(rolloverDue({ ...base, baseTokens: ctx, turns: acp.minTurns })).toBeNull();
    expect(rolloverDue({ ...base, baseTokens: ctx - acp.minGrowth + 1, turns: acp.minTurns })).toBeNull();
    expect(rolloverDue({ ...base, baseTokens: ctx - acp.minGrowth, turns: acp.minTurns })).toBe('budget');
    // fewer messages than the minimum since the last rollover: never, whatever the size
    expect(rolloverDue({ ...base, contextTokens: 900_000, baseTokens: 5_000, turns: acp.minTurns - 1 })).toBeNull();
    // nothing known of the session (a restart, a session the app did not start): its reported size decides
    expect(rolloverDue(base)).toBe('budget');
  });
});

interface FixtureOpts { userData?: string; closeGate?: Promise<void>; failStart?: () => boolean; onClose?: (s: SessionSink) => void }

/** An Orchestrator on a fake ACP engine: each message is answered at once and reports `context()` tokens. */
function fixture(fo: FixtureOpts = {}) {
  const userData = fo.userData ?? tmp('roll-ud'), cwd = tmp('roll-cwd'), brain = tmp('roll-brain');
  fs.writeFileSync(path.join(brain, 'now.md'), '- restyle · angoli 3/4/6px\n');
  const sent: string[] = [], starts: SessionOptions[] = [];
  let ctx = 10_000, n = 0;
  const m = new ChatManager({
    userData, coldEveryMs: 0, runEveryMs: 0, orchestratorEssentials: () => fs.readFileSync(path.join(brain, 'now.md'), 'utf8'),
    emitter: { emit() {} },
    sessionFactory: (_h, o: SessionOptions, s: SessionSink) => {
      starts.push(o);
      let alive = true;
      const id = o.sessionId ?? `ses_${starts.length}`;
      return {
        harness: 'opencode', sessionId: id, pid: null, root: null, get alive() { return alive; }, busy: false,
        start() {
          if (fo.failStart?.()) { alive = false; s.exit({ code: 1, error: 'Avvio non riuscito.' }); return; }
          s.changed({ sessionId: id, state: 'idle' });
        },
        send(text: string) {
          sent.push(text); n++;
          s.changed({ state: 'running' });
          s.item({ kind: 'assistant', id: `a${n}`, at: Date.now(), text: `risposta ${n}` }, false);
          s.item({ kind: 'result', id: `r${n}`, at: Date.now(), costUsd: 0, durationMs: 1, turns: 1, isError: false }, false);
          s.changed({ state: 'idle', contextTokens: ctx, contextMaxTokens: 1_000_000, contextEstimated: false });
        },
        async close() { if (fo.closeGate) await fo.closeGate; alive = false; s.changed({ state: 'closed' }); s.exit({ code: 0, error: null }); fo.onClose?.(s); },
        killNow() {}, interrupt: async () => {}, answer: () => false, rename: async () => {}, setModel: async () => {}, setEffort: async () => {}, setPermissionMode: async () => {}, contextUsage: async () => null, usage: async () => null,
      } as unknown as HarnessSession;
    },
  });
  managers.push(m);
  return { m, cwd, userData, sent, starts, setContext: (v: number) => { ctx = v; } };
}

describe('the Orchestrator\'s rollover in the chat manager', () => {
  it('rolls an idle ACP Orchestrator past its budget into a fresh session seeded with the role and the brief', async () => {
    const f = fixture();
    const budget = ROLLOVER_POLICY.acp!.budget;
    const o = await f.m.create({ harness: 'opencode', cwd: f.cwd, orchestrator: true, prompt: 'controlla perché air-mcp-test risponde 401' });
    expect(f.sent[0]).toContain('[Role supplied by the app: Orchestrator]');
    expect(f.sent[0]).not.toContain(BRIEF_START); // nothing to carry yet
    // an old message with a [Topic] prefix (written when topics existed) stays in the history
    await f.m.send(o.id, '[Air 401] e il token è stato rinnovato?');
    expect(f.sent[1]).not.toContain('[Role supplied by the app');
    // this turn ends past the budget: the next message starts a fresh session
    f.setContext(budget + 1);
    await f.m.send(o.id, 'e i log del server?');
    expect(f.starts).toHaveLength(1);
    await f.m.send(o.id, 'il login ora funziona?');
    expect(f.starts).toHaveLength(2);
    expect(f.starts[1]!.sessionId).toBeNull(); // session/new, never a load of the old one
    expect(f.starts[1]!.resume).toBe(false);
    const seeded = f.sent.at(-1)!;
    expect(seeded).toContain('[Role supplied by the app: Orchestrator]');
    expect(seeded).toContain(ROLLOVER_NOTE);
    expect(seeded).toContain(BRIEF_START);
    expect(seeded).toContain('restyle · angoli 3/4/6px'); // now.md essentials
    expect(seeded).toContain('- user: controlla perché air-mcp-test risponde 401');
    expect(seeded).toContain('- user: e il token è stato rinnovato?'); // the old prefix left out
    expect(seeded).not.toContain('[Air 401]');
    expect(seeded).not.toContain('Current topic');
    expect(seeded.endsWith('il login ora funziona?') || seeded.includes('il login ora funziona?\n')).toBe(true);
    expect(f.m.items(o.id).some(i => i.kind === 'system' && !!i.continued)).toBe(true);
    expect(f.m.list().find(c => c.id === o.id)!.contextTokens).toBe(budget + 1); // reported by the new turn
    // still under the budget over its baseline: same session
    await f.m.send(o.id, 'aggiungi anche gli allegati');
    expect(f.starts).toHaveLength(2);
    // grown past the budget since the fresh session's first turn: fresh again, once it took its minimum
    f.setContext(2 * budget + 1);
    await f.m.send(o.id, 'e mandala domattina');
    expect(f.starts).toHaveLength(2);
    await f.m.send(o.id, 'grazie, e ricordamelo');
    expect(f.starts).toHaveLength(3);
    expect(f.sent.at(-1)).toContain(BRIEF_START);
  });

  it('a fresh session already large does not roll again on every message: its growth counts', async () => {
    const f = fixture();
    f.setContext(ROLLOVER_POLICY.acp!.budget + 10_000); // the engine's own overhead, whatever the history
    const o = await f.m.create({ harness: 'opencode', cwd: f.cwd, orchestrator: true, prompt: 'controlla perché air-mcp-test risponde 401' });
    await f.m.send(o.id, 'e il token è stato rinnovato?');
    expect(f.starts).toHaveLength(2); // a session the app knows nothing of: its size decides
    for (const t of ['e il login?', 'e i log del server?', 'e la cache?', 'e il deploy?', 'e i test?', 'ok, chiudi tu']) await f.m.send(o.id, t);
    expect(f.starts).toHaveLength(2);
    // it grows past the budget over its baseline: rolled again
    f.setContext(2 * ROLLOVER_POLICY.acp!.budget + 10_000);
    await f.m.send(o.id, 'riassumi');
    await f.m.send(o.id, 'grazie');
    expect(f.starts).toHaveLength(3);
  });

  it('rolls on the first message after a restart when the resumed session is over its budget, and ignores any topics file on disk', async () => {
    const a = fixture();
    const o = await a.m.create({ harness: 'opencode', cwd: a.cwd, orchestrator: true, prompt: 'controlla perché air-mcp-test risponde 401' });
    a.setContext(ROLLOVER_POLICY.acp!.budget + 1);
    await a.m.send(o.id, 'e il token è stato rinnovato?');
    expect(a.starts).toHaveLength(1);
    await a.m.shutdown();
    const topicsPath = path.join(a.userData, 'orchestrator-topics.json');
    const rawTopics = JSON.stringify({ topics: [{ label: 'Argomento Storico', createdAt: 1, lastAt: 1, chatIds: [], open: true }], items: [] });
    fs.writeFileSync(topicsPath, rawTopics);
    const b = fixture({ userData: a.userData });
    expect(b.m.list().find(c => c.id === o.id)!.contextTokens).toBe(ROLLOVER_POLICY.acp!.budget + 1);
    await b.m.send(o.id, 'e adesso il login funziona?');
    expect(b.starts).toHaveLength(1);
    expect(b.starts[0]!.sessionId).toBeNull(); // a fresh session, never the large one resumed
    expect(b.sent.at(-1)).toContain(ROLLOVER_NOTE);
    expect(b.sent.at(-1)).toContain(BRIEF_START);
    expect(b.sent.at(-1)).not.toContain('Argomento Storico');
    expect(fs.readFileSync(topicsPath, 'utf8')).toBe(rawTopics);
  });

  it('a fresh session that does not start puts back the old one and the chat\'s own hand-off note', async () => {
    for (const before of [true, false, 'unreadable'] as const) {
      let fail = false;
      const f = fixture({ failStart: () => fail });
      const o = await f.m.create({ harness: 'opencode', cwd: f.cwd, orchestrator: true, prompt: 'controlla perché air-mcp-test risponde 401' });
      const notes = new HandoffStore(f.userData);
      if (before === true) notes.write(o.id, { title: 'Orchestrator', text: 'la nota di prima', at: 1234, source: 'chat' });
      // a note the app cannot parse (read() says null, as for none): kept byte for byte, never deleted
      if (before === 'unreadable') { fs.mkdirSync(notes.dir, { recursive: true }); fs.writeFileSync(notes.pathOf(o.id), 'scritta a mano\n'); }
      f.setContext(ROLLOVER_POLICY.acp!.budget + 1);
      await f.m.send(o.id, 'e il token è stato rinnovato?');
      fail = true;
      await f.m.send(o.id, 'e il login?').catch(() => null);
      expect(f.starts.length).toBeGreaterThanOrEqual(2); // the fresh session was tried
      expect(f.m.list().find(c => c.id === o.id)!.contextTokens).toBe(ROLLOVER_POLICY.acp!.budget + 1);
      if (before === true) expect(notes.read(o.id)).toMatchObject({ text: 'la nota di prima', at: 1234, source: 'chat' });
      else if (before === 'unreadable') expect(fs.readFileSync(notes.pathOf(o.id), 'utf8')).toBe('scritta a mano\n');
      else expect(fs.existsSync(notes.pathOf(o.id))).toBe(false);
    }
  });

  it('a question that comes while the old session closes keeps it, and its hand-off note as it was', async () => {
    let ask = false, oid = '';
    // the chat's own record, as the manager holds it: a question lands on it while the old session closes
    const rec = (m: ChatManager) => (m as unknown as { chats: Map<string, { pending: Map<string, PendingRequest> }> }).chats.get(oid)!;
    const hold: { m?: ChatManager } = {};
    const f = fixture({ onClose: () => { if (ask) rec(hold.m!).pending.set('q-late', { id: 'q-late', chatId: oid, type: 'question', tool: 'AskUserQuestion', title: 'procedo?', detail: '', input: {}, at: Date.now() }); } });
    hold.m = f.m;
    const o = await f.m.create({ harness: 'opencode', cwd: f.cwd, orchestrator: true, prompt: 'controlla perché air-mcp-test risponde 401' });
    oid = o.id;
    const notes = new HandoffStore(f.userData);
    notes.write(o.id, { title: 'Orchestrator', text: 'la nota di prima', at: 1234, source: 'chat' });
    const raw = fs.readFileSync(notes.pathOf(o.id), 'utf8');
    f.setContext(ROLLOVER_POLICY.acp!.budget + 1);
    await f.m.send(o.id, 'e il token è stato rinnovato?');
    ask = true;
    await f.m.send(o.id, 'e il login?').catch(() => null);
    expect(rec(f.m).pending.has('q-late')).toBe(true); // the abort path: a question came while it closed
    expect(f.starts.map(s => s.sessionId)).toEqual([null, 'ses_1']); // the old session resumed, never a fresh one
    expect(fs.readFileSync(notes.pathOf(o.id), 'utf8')).toBe(raw);
  });
});
