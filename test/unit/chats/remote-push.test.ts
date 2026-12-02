// The app takes each question to the phone while Remote Control is on (remote-push.ts, ADR 0376): only then, only a
// work chat's question the user sees, once; one behind another relayed question goes with the next sweep; a question
// that is not a plain Sì/No goes with its options.
import { describe, expect, it } from 'vitest';
import type { ChatSummary, PendingRequest } from '../../../src/shared/contract';
import { freeQuestionText, RemoteQuestionPush, remoteOrchestrator } from '../../../src/main/chats/remote-push';

const orch = (status: string, on = true) => ({ id: 'o', title: 'Orchestrator', isOrchestrator: true, remoteControl: { on, url: null, bridgeSessionId: null, status } }) as unknown as ChatSummary;
const work = { id: 'w', title: 'Air · Concorrenza' } as unknown as ChatSummary;
const q = (id: string, at = 1, extra: Partial<PendingRequest> = {}): PendingRequest => ({ id, chatId: 'w', type: 'question', tool: 'AskUserQuestion', title: 'Aggiungo il lock?', detail: '', input: {}, at,
  questions: [{ question: 'Aggiungo il lock?', multiSelect: false, options: [{ label: 'Sì' }, { label: 'No' }] }], ...extra });

function setup(status = 'connected', pending: PendingRequest[] = [q('r1')]) {
  const told: string[] = [];
  let busy = false;
  const state = { chats: [orch(status), work], pending };
  const held = new Set<string>();
  let relayed = (_c: string) => 'r1';
  const push = new RemoteQuestionPush({ chats: () => state.chats, pending: () => state.pending,
    relay: chatId => ({ write: 'Write to the user as plain text (do not call AskUserQuestion): «Air · Concorrenza chiede: Aggiungo il lock? Rispondi sì o no.»', requestId: relayed(chatId) }),
    busy: () => busy, holds: (c, r) => held.has(`${c}/${r}`),
    tell: (_o, t) => { told.push(t); } });
  return { push, told, state, held, setBusy: (b: boolean) => { busy = b; }, setRelayed: (fn: (c: string) => string) => { relayed = fn; } };
}

describe('questions taken to Remote Control', () => {
  it('only while Remote Control is on and its bridge is up', () => {
    expect(remoteOrchestrator([orch('connected')])?.id).toBe('o');
    expect(remoteOrchestrator([orch('ready')])?.id).toBe('o');
    expect(remoteOrchestrator([orch('paused')])?.id).toBe('o'); // its engine starts and reattaches the bridge
    expect(remoteOrchestrator([orch('failed')])).toBeNull();
    expect(remoteOrchestrator([orch('connected', false)])).toBeNull();
    const off = setup('off');
    expect(off.push.waiting('w', q('r1'))).toBe(false);
    expect(off.told).toEqual([]);
  });
  it('takes a work chat\'s question once, with the relay text', () => {
    const s = setup();
    expect(s.push.waiting('w', q('r1'))).toBe(true);
    expect(s.push.waiting('w', q('r1'))).toBe(false);
    expect(s.push.retry()).toBe(0);
    expect(s.told).toHaveLength(1);
    expect(s.told[0]).toContain('Controllo remoto');
    expect(s.told[0]).toContain('«Air · Concorrenza»');
  });
  it('never a question held by an agent above, answered elsewhere, or the Orchestrator\'s own', () => {
    const s = setup('connected', [q('held', 1, { ladder: 'strategist' }), q('own', 1, { chatId: 'o' })]);
    expect(s.push.waiting('w', q('held'))).toBe(false);
    expect(s.push.waiting('w', q('gone'))).toBe(false);
    expect(s.push.waiting('o', q('own', 1, { chatId: 'o' }))).toBe(false);
    expect(s.told).toEqual([]);
  });
  it('one behind another relayed question goes with the next sweep, oldest first', () => {
    const s = setup('connected', [q('r2', 2), q('r1', 1)]);
    s.setBusy(true);
    expect(s.push.waiting('w', q('r2', 2))).toBe(false);
    s.setBusy(false);
    let n = 0;
    s.setRelayed(() => ['r1', 'r2'][n++]!);
    expect(s.push.retry()).toBe(2);
    expect(s.told).toHaveLength(2);
  });
  it('never one the Orchestrator relayed itself; a command the chat left first goes first, its question later', () => {
    const s = setup();
    s.held.add('w/r1');
    expect(s.push.waiting('w', q('r1'))).toBe(false);
    expect(s.push.retry()).toBe(0);
    const c = setup();
    c.setRelayed(() => 'cmd-1');
    expect(c.push.waiting('w', q('r1'))).toBe(true); // the command went
    c.setRelayed(() => 'r1');
    expect(c.push.retry()).toBe(1); // then the question
    expect(c.told).toHaveLength(2);
  });
  it('a failed delivery is tried again by the next sweep', async () => {
    let fail = true;
    const told: string[] = [];
    const push = new RemoteQuestionPush({ chats: () => [orch('connected'), work], pending: () => [q('r1')],
      relay: () => ({ write: 'w', requestId: 'r1' }), busy: () => false, holds: () => false,
      tell: async (_o, t) => { if (fail) throw new Error('engine down'); told.push(t); } });
    expect(push.waiting('w', q('r1'))).toBe(true);
    await new Promise(r => setImmediate(r));
    fail = false;
    expect(push.retry()).toBe(1);
    await new Promise(r => setImmediate(r));
    expect(told).toHaveLength(1);
  });
  it('a question that is not a plain Sì/No goes with its options', () => {
    const multi = q('m', 1, { questions: [{ question: 'Quale ramo?', multiSelect: false, options: [{ label: 'main' }, { label: 'dev' }] }] });
    const told: string[] = [];
    const push = new RemoteQuestionPush({ chats: () => [orch('connected'), work], pending: () => [multi],
      relay: () => { throw new Error('Only a single Sì/No question is relayed.'); }, busy: () => false, holds: () => false, tell: (_o, t) => { told.push(t); } });
    expect(push.waiting('w', multi)).toBe(true);
    expect(told[0]).toBe(freeQuestionText('Air · Concorrenza', multi));
    expect(told[0]).toContain('«main», «dev»');
    expect(told[0]).toContain('non usare AskUserQuestion');
    expect(told[0]).toContain('app_resolve_question');
  });
});
