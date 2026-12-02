// End-to-end in-process test of plain-text Remote Control question relay (ADR 0376 amended 2026-12-02):
// one worker question emits exactly one pending:added (1 PC card, worker chatId for «Apri chat ↗»); while Remote
// Control is on, RemoteQuestionPush sends the Orchestrator a plain-text relay instruction (no AskUserQuestion); a
// spontaneous Orchestrator copy is blocked by heldAsRepeat; typing «sì» from Remote Control delivers the answer to the
// worker and closes the single PC card; answering on PC leaves no stale relay or blocked Orchestrator panel.
// Fake engine sessions, temp folders only; zero real timers/processes/network (docs/agents/rules.md §7).
import { afterEach, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Answer, PendingRequest } from '../../../src/shared/contract';
import { ChatManager } from '../../../src/main/chats/manager';
import { QuestionRelay } from '../../../src/main/chats/relay';
import { RemoteQuestionPush } from '../../../src/main/chats/remote-push';
import type { HarnessSession, SessionSink } from '../../../src/main/chats/session';

const roots: string[] = [];
const managers: ChatManager[] = [];
afterEach(async () => {
  for (const m of managers.splice(0)) await m.shutdown();
  for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});
const tmp = (): string => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-remote-text-')); roots.push(d); return d; };

const yesNoReq = (id: string, question: string): Omit<PendingRequest, 'chatId'> => ({
  id, type: 'question', tool: 'AskUserQuestion', title: question, detail: question, input: {}, at: Date.now(),
  questions: [{ question, multiSelect: false, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }],
});

async function setup() {
  const added: PendingRequest[] = [];
  const resolved: { chatId: string; requestId: string }[] = [];
  const toldToOrch: string[] = [];
  const sinks = new Map<string, SessionSink>();
  const answers = new Map<string, { id: string; answer: Answer }[]>();
  const pushRef: { current?: RemoteQuestionPush } = {};

  const manager = new ChatManager({
    userData: tmp(),
    coldEveryMs: 0,
    emitter: {
      emit: (ch, p) => {
        if (ch === 'pending:added') added.push(p as PendingRequest);
        else if (ch === 'pending:resolved') resolved.push(p as { chatId: string; requestId: string });
      },
    },
    onWaiting: (chatId, p) => { pushRef.current?.waiting(chatId, p); },
    sessionFactory: (_h, o: { chatId: string; sessionId?: string | null }, s: SessionSink) => {
      sinks.set(o.chatId, s);
      const list: { id: string; answer: Answer }[] = [];
      answers.set(o.chatId, list);
      return {
        harness: 'claude', sessionId: null, pid: null, root: null, alive: true, busy: false,
        start() { if (!o.sessionId) s.changed({ sessionId: crypto.randomUUID() }); s.changed({ state: 'idle' }); },
        send() {},
        close: async () => { s.changed({ state: 'closed' }); s.exit({ code: 0, error: null }); },
        killNow() {},
        interrupt: async () => {},
        answer: (id: string, answer: Answer) => { list.push({ id, answer }); return true; },
        setRemoteControl: async () => ({ url: 'https://claude.ai/code/session_test', bridgeSessionId: 'cse_test', status: 'connected' }),
        rename: async () => {}, setModel: async () => {}, setEffort: async () => {}, setPermissionMode: async () => {},
        contextUsage: async () => null, usage: async () => null,
      } as unknown as HarnessSession;
    },
  });
  managers.push(manager);

  const relay = new QuestionRelay({
    chats: () => manager.list(),
    pending: () => manager.pending(),
    items: id => manager.items(id),
    answer: (chatId, requestId, a, by) => manager.answer(chatId, requestId, a, by),
    notify: (_o, text) => { toldToOrch.push(text); },
  });
  const push = new RemoteQuestionPush({
    chats: () => manager.list(),
    pending: () => manager.pending(),
    relay: (orchId, chatId) => relay.relay(orchId, chatId),
    busy: orchId => relay.busy(orchId),
    holds: (chatId, requestId) => relay.holds(chatId, requestId),
    tell: (_o, text) => { toldToOrch.push(text); },
  });
  pushRef.current = push;

  const orch = await manager.create({ harness: 'claude', cwd: tmp(), orchestrator: true });
  await manager.remoteControl(orch.id, true);
  const work = await manager.create({ harness: 'claude', cwd: tmp(), title: 'Stratega · Auth' });
  return { manager, relay, push, orch, work, added, resolved, toldToOrch, sinks, answers };
}

describe('plain-text Remote Control relay (no duplicate PC card)', () => {
  it('emits 1 PC card for the worker, relays plain text to Orchestrator, blocks spontaneous AskUserQuestion, and delivers typed sì from Remote Control', async () => {
    const s = await setup();
    const q = 'Applico la migrazione sul database locale?';
    s.sinks.get(s.work.id)!.pending(yesNoReq('w1', q));

    // Exactly 1 PC card (for the worker chat so «Apri chat ↗» targets s.work.id)
    expect(s.added).toHaveLength(1);
    expect(s.added[0]!.chatId).toBe(s.work.id);
    expect(s.manager.pending().map(p => `${p.chatId}/${p.id}`)).toEqual([`${s.work.id}/w1`]);

    // RemoteQuestionPush sent plain text (explicitly forbidding AskUserQuestion)
    expect(s.toldToOrch).toHaveLength(1);
    expect(s.toldToOrch[0]).toContain('do not call AskUserQuestion');
    expect(s.toldToOrch[0]).toContain(`Stratega · Auth chiede: ${q} Rispondi sì o no.`);

    // Even if the Orchestrator ignores instructions and calls AskUserQuestion with a speaker prefix, heldAsRepeat blocks it
    s.sinks.get(s.orch.id)!.pending(yesNoReq('o1', `Stratega · Auth chiede: ${q}`));
    expect(s.added).toHaveLength(1);
    expect(s.manager.pending().map(p => `${p.chatId}/${p.id}`)).toEqual([`${s.work.id}/w1`]);

    // Typing «sì» from Remote Control delivers the answer to the asking worker and clears the single PC card
    expect(await s.relay.userSaid(s.orch.id, 'sì', 'remote')).toBe(true);
    expect(s.answers.get(s.work.id)).toEqual([{ id: 'w1', answer: { kind: 'question', answers: { [q]: 'Sì (consigliato)' } } }]);
    expect(s.manager.pending()).toEqual([]);
    expect(s.resolved).toContainEqual({ chatId: s.work.id, requestId: 'w1', by: 'phone' });
  });

  it('answering on PC closes the single card cleanly with no blocked Orchestrator panel and clears relay busy state', async () => {
    const s = await setup();
    const q = 'Aggiungo i test di regressione?';
    s.sinks.get(s.work.id)!.pending(yesNoReq('w2', q));
    expect(s.added).toHaveLength(1);
    expect(s.relay.busy(s.orch.id)).toBe(true);

    await s.manager.answer(s.work.id, 'w2', { kind: 'question', answers: { [q]: 'No' } }, 'pc');
    expect(s.manager.pending()).toEqual([]);
    expect(s.relay.busy(s.orch.id)).toBe(false);
    // A late typed «sì» from mobile after PC already answered is ignored harmlessly
    expect(await s.relay.userSaid(s.orch.id, 'sì', 'remote')).toBe(false);
    expect(s.answers.get(s.work.id)).toHaveLength(1);
  });

  it('switch guard: after A closes on PC and the sweep arms B, a late phone «sì» is refused and B stays open until shown again', async () => {
    const s = await setup();
    const workB = await s.manager.create({ harness: 'claude', cwd: tmp(), title: 'Dev · Release' });
    const qA = 'Pulisco la cache locale?';
    const qB = 'Lancio il tag della release?';

    // Worker A asks first (pushed to phone), Worker B asks right after (waits behind A)
    s.sinks.get(s.work.id)!.pending(yesNoReq('a1', qA));
    s.sinks.get(workB.id)!.pending(yesNoReq('b1', qB));
    expect(s.toldToOrch).toHaveLength(1);
    expect(s.toldToOrch[0]).toContain('Stratega · Auth');

    // User answers A on PC; next sweep automatically arms B and Orchestrator prints B
    await s.manager.answer(s.work.id, 'a1', { kind: 'question', answers: { [qA]: 'Sì (consigliato)' } }, 'pc');
    expect(s.push.retry()).toBe(1);
    expect(s.toldToOrch).toHaveLength(2);
    expect(s.toldToOrch[1]).toContain('Dev · Release');
    s.sinks.get(s.orch.id)!.item({ kind: 'assistant', id: 'a-b1', at: Date.now(), text: `Dev · Release chiede: ${qB} Rispondi sì o no.` }, false);

    // Late «sì» from phone (intended for A) is refused and NEVER delivered to B
    expect(await s.relay.userSaid(s.orch.id, 'sì', 'remote')).toBe(false);
    expect(s.answers.get(workB.id)).toEqual([]);
    expect(s.manager.pending().map(p => `${p.chatId}/${p.id}`)).toEqual([`${workB.id}/b1`]);
    expect(s.toldToOrch.at(-1)).toContain('NON è arrivata a «Dev · Release»');
    expect(s.toldToOrch.at(-1)).toContain('Stratega · Auth');

    // A second «sì» in the window between relay_question re-arm and the new assistant message is STILL refused
    s.relay.relay(s.orch.id, workB.id);
    expect(await s.relay.userSaid(s.orch.id, 'sì', 'remote')).toBe(false);
    expect(s.answers.get(workB.id)).toEqual([]);
    expect(s.toldToOrch.at(-1)).toContain('non gli hai ancora mostrato di nuovo la domanda');

    // Orchestrator re-relays B AND publishes the new assistant message; confirming «sì» now reaches B
    s.relay.relay(s.orch.id, workB.id);
    s.sinks.get(s.orch.id)!.item({ kind: 'assistant', id: 'a-b2', at: Date.now(), text: `Dev · Release chiede: ${qB} Rispondi sì o no.` }, false);
    expect(await s.relay.userSaid(s.orch.id, 'sì', 'remote')).toBe(true);
    expect(s.answers.get(workB.id)).toEqual([{ id: 'b1', answer: { kind: 'question', answers: { [qB]: 'Sì (consigliato)' } } }]);
    expect(s.manager.pending()).toEqual([]);
  });
});
