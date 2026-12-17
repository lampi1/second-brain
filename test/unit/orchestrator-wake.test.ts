// Unit tests of main/chats/orchestrator-wake.ts ("Eventi all'Orchestrator"): a work chat that fails, or a result to route,
// wakes the Orchestrator in one grouped message labelled as the app's; a plain turn end, a start, a question, a permission or a
// command is quiet and rides along with its next turn (2026-11-07); a chat at most once every perChatMs; into the
// Orchestrator's running turn, never while it waits for the user (a failure only); off with the setting; the Orchestrator's
// own turns never.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatSummary, PendingRequest } from '../../src/shared/contract';
import { APP_EVENT_LABEL, awayNote, OrchestratorWake, wakeLine, wakeMessage, type WakeSubmissionReceipt } from '../../src/main/chats/orchestrator-wake';

const chat = (p: Partial<ChatSummary> & { id: string }): ChatSummary => ({
  harness: 'claude', origin: 'app', title: p.id, cwd: 'C:/x', sessionId: null, model: null, effort: null, permissionMode: null,
  state: 'idle', costUsd: 0, pending: 0, isOrchestrator: false, lastText: '', updatedAt: 0, browserTabIds: [], ...p,
});

function make(opts: { enabled?: boolean } = {}) {
  const sent: { chatId: string; text: string }[] = [];
  let on = opts.enabled ?? true;
  const w = new OrchestratorWake({ send: async (chatId, text) => { sent.push({ chatId, text }); }, enabled: () => on, groupMs: 1000, perChatMs: 10_000, now: () => Date.now() });
  const up = (p: Partial<ChatSummary> & { id: string }) => w.observe('chat:updated', chat(p));
  up({ id: 'orchestrator', isOrchestrator: true, title: 'Orchestrator', state: 'idle' });
  /** a work chat's whole turn */
  const finish = (id: string, lastText: string, extra: Partial<ChatSummary> = {}) => { up({ id, state: 'running' }); up({ id, state: 'idle', lastText, ...extra }); };
  /** a work chat's turn that stops on an error (loud: it wakes the Orchestrator) */
  const fail = (id: string, lastError: string) => { up({ id, state: 'running' }); up({ id, state: 'error', lastError }); };
  /** the Orchestrator's next turn (the user writes to it): quiet news goes into it */
  const turn = () => up({ id: 'orchestrator', isOrchestrator: true, title: 'Orchestrator', state: 'running' });
  return { w, sent, up, finish, fail, turn, setOn: (v: boolean) => { on = v; } };
}

describe('OrchestratorWake', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('tells the Orchestrator once, quietly, when the user\'s ✕ cut open work short, and drops it on a reopen', async () => {
    const { w, up, sent, turn } = make();
    up({ id: 'strat', title: 'Piano export', state: 'running', work: { status: 'assigned', updatedAt: 1 } });
    up({ id: 'strat', title: 'Piano export', state: 'closed', closedAt: 10, closedBy: 'user', closedWith: 'incarico assegnato, turno in corso · run r1' });
    expect(w.queued().map(e => e.kind)).toEqual(['user-closed']);
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toEqual([]); // quiet: it never wakes the Orchestrator's work by itself
    expect(w.heldNews().map(h => h.kind)).toEqual(['user-closed']);
    turn(); // the Orchestrator's next turn takes it, once
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent.map(m => m.text).join('\n')).toMatch(/Piano export.*chiusa con ✕.*incarico assegnato, turno in corso · run r1.*app_reopen_chat/);
    expect(w.queued()).toEqual([]);
    // «Annulla»: reopened before it went → nothing to tell
    up({ id: 'other', title: 'Altra', state: 'running', work: { status: 'assigned', updatedAt: 1 } });
    up({ id: 'other', title: 'Altra', state: 'closed', closedAt: 20, closedBy: 'user', closedWith: 'turno in corso' });
    expect(w.queued().map(e => e.chatId)).toEqual(['other']);
    up({ id: 'other', title: 'Altra', state: 'idle' });
    expect(w.queued()).toEqual([]);
    // a chat the ✕ closed with nothing open, a delegated chat and the auto-close tell nothing
    up({ id: 'idle1', state: 'idle' }); up({ id: 'idle1', state: 'closed', closedAt: 30, closedBy: 'user' });
    up({ id: 'kid', parentId: 'strat2', state: 'running' }); up({ id: 'kid', parentId: 'strat2', state: 'closed', closedAt: 30, closedBy: 'user', closedWith: 'turno in corso' });
    expect(w.queued().filter(e => e.kind === 'user-closed')).toEqual([]);
    w.stop();
  });

  it('uses the turn-start receipt when a report and engine result arrive before idle', async () => {
    const { w, up, sent } = make();
    const run: NonNullable<ChatSummary['run']> = { runId: 'current', chatId: 'worker', agentId: 'scout', version: 1, goal: 'Read', startedAt: 10, startedBy: 'orchestrator', costUsd: null, tokens: null,
      counters: { questions: 0, permissions: 0, commands: 0, reopened: 0, contextPeak: null },
      report: { at: 20, via: 'agent_report', outcome: 'done', verified: 'yes', summary: 'Ready', canonical: {
        runId: 'current', taskId: 'task', taskVersion: 1, at: 20, outcome: 'done', summary: 'Ready', output: 'Full result', doneWhen: [],
      } } };
    const receipt = { at: 30, isError: false };
    up({ id: 'worker', state: 'running' });
    up({ id: 'worker', state: 'running', run, lastResult: receipt });
    up({ id: 'worker', state: 'idle', run, lastResult: receipt });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toEqual([]);
    // A later turn in the same run did not report: its completion is still news.
    up({ id: 'worker', state: 'running', run, lastResult: receipt });
    up({ id: 'worker', state: 'idle', run, lastResult: { ...receipt, at: 40 } });
    expect(w.queued().some(e => e.kind === 'done')).toBe(true);
    w.stop();
  });

  it('does not let an old quiet report hide a queued turn that never left running', () => {
    const { w, up } = make();
    const run: NonNullable<ChatSummary['run']> = { runId: 'current', chatId: 'worker', agentId: 'scout', version: 1, goal: 'Read', startedAt: 10, startedBy: 'orchestrator', costUsd: null, tokens: null,
      counters: { questions: 0, permissions: 0, commands: 0, reopened: 0, contextPeak: null },
      report: { at: 20, via: 'agent_report', outcome: 'done', verified: 'yes', summary: 'Ready' } };
    up({ id: 'worker', state: 'running' });
    up({ id: 'worker', state: 'running', run, lastResult: { at: 30, isError: false } });
    w.cleanReport({ chatId: 'worker', title: 'Worker', role: 'Scout', summary: 'Ready', at: 20 });
    up({ id: 'worker', state: 'running', run, lastResult: { at: 40, isError: false } });
    up({ id: 'worker', state: 'idle', run, lastResult: { at: 40, isError: false } });
    expect(w.queued().some(e => e.kind === 'done' && !e.report)).toBe(true);
    w.stop();
  });

  it('keeps a post-report engine failure even when its receipt precedes idle', () => {
    const { w, up } = make();
    const run: NonNullable<ChatSummary['run']> = { runId: 'current', chatId: 'worker', agentId: 'scout', version: 1, goal: 'Read', startedAt: 10, startedBy: 'orchestrator', costUsd: null, tokens: null,
      counters: { questions: 0, permissions: 0, commands: 0, reopened: 0, contextPeak: null },
      report: { at: 20, via: 'agent_report', outcome: 'done', verified: 'yes', summary: 'Ready' } };
    const lastResult = { at: 30, costUsd: 0, durationMs: 1, turns: 1, isError: true };
    up({ id: 'worker', state: 'running' });
    up({ id: 'worker', state: 'running', run, lastResult });
    up({ id: 'worker', state: 'idle', run, lastResult });
    expect(w.queued().some(e => e.kind === 'error')).toBe(true);
    w.stop();
  });

  it('keeps two user messages with distinct event IDs and retries a failed delivery', async () => {
    let attempts = 0;
    const w = new OrchestratorWake({ enabled: () => true, groupMs: 10, perChatMs: 20,
      send: async () => { attempts++; if (attempts === 1) throw new Error('temporary failure'); } });
    w.observe('chat:updated', chat({ id: 'o', isOrchestrator: true }));
    w.observe('chat:updated', chat({ id: 'c', state: 'running' }));
    for (const text of ['first instruction', 'second instruction']) w.userMessage({ chatId: 'c', title: 'C', role: null, parentTitle: null, text });
    expect(new Set(w.queued().map(event => event.eventId)).size).toBe(2);
    w.observe('chat:updated', chat({ id: 'c', state: 'error', lastError: 'boom' }));
    await vi.advanceTimersByTimeAsync(10);
    expect(attempts).toBe(1);
    expect(w.queued()).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(20);
    expect(attempts).toBe(2);
    expect(w.queued()).toHaveLength(0);
    w.stop();
  });

  it('waits for an actual submission receipt after queue admission and preserves full user instructions', async () => {
    const receipts: WakeSubmissionReceipt[] = [], sent: string[] = [];
    const w = new OrchestratorWake({ enabled: () => true, receiptAcknowledgement: true, groupMs: 10, perChatMs: 20,
      send: async (_id, text, receipt) => { sent.push(text); receipts.push(receipt!); } });
    w.observe('chat:updated', chat({ id: 'o', isOrchestrator: true }));
    w.observe('chat:updated', chat({ id: 'c', state: 'running' }));
    const full = `${'x'.repeat(2500)} IMPORTANT FINAL CONSTRAINT`;
    w.userMessage({ eventId: 'event-1', seq: 1, chatId: 'c', title: 'C', role: null, parentTitle: null, text: full });
    w.observe('chat:updated', chat({ id: 'c', state: 'error', lastError: 'boom' }));
    await vi.advanceTimersByTimeAsync(100);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain(full);
    expect(w.queued()).toHaveLength(2);
    receipts[0]!.failed(new Error('queued engine failed'));
    await vi.advanceTimersByTimeAsync(20);
    expect(sent).toHaveLength(2);
    expect(w.queued()).toHaveLength(2);
    receipts[1]!.submitted(); receipts[1]!.submitted();
    expect(w.queued()).toHaveLength(0);
    w.stop();
  });

  it('a finished or started chat never opens an Orchestrator turn: one labelled line rides into its next turn (2026-11-07)', async () => {
    const { w, sent, up, finish, turn } = make();
    finish('qa', 'Report pronto: 8 test su 9.');
    up({ id: 'kid', state: 'running', parentId: 'qa', agent: { id: 'scout', name: 'Scout' } as ChatSummary['agent'] });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toEqual([]);
    expect(w.queued().map(e => e.kind).sort()).toEqual(['done', 'started']);
    turn();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.chatId).toBe('orchestrator');
    expect(sent[0]!.text.startsWith(APP_EVENT_LABEL)).toBe(true);
    expect(sent[0]!.text).toContain('- «qa» (Claude): ha finito il turno. Ultima riga: «Report pronto: 8 test su 9.»');
  });

  it('several chats in one message; error, question, permission and command say what happened', async () => {
    const { w, sent, up, finish } = make();
    up({ id: 'sms', harness: 'cursor', state: 'running' });
    up({ id: 'sms', harness: 'cursor', state: 'error', lastError: 'ECONNRESET' });
    up({ id: 'qa', state: 'running' });
    w.observe('pending:added', { id: 'q1', chatId: 'qa', type: 'question', tool: 'AskUserQuestion', title: 'Domanda', detail: '', input: {}, at: 1, questions: [{ question: 'Apro il bug?', options: [], multiSelect: false }] } satisfies PendingRequest);
    up({ id: 'fb', state: 'running' });
    w.observe('pending:added', { id: 'p1', chatId: 'fb', type: 'permission', tool: 'Bash', title: 'Bash · npm test', detail: 'npm test', input: {}, at: 1 } satisfies PendingRequest);
    finish('map', 'Fatto. Ora lancia:');
    w.observe('pending:added', { id: 'cmd-a-0', chatId: 'map', type: 'command', tool: 'Esegui', title: 'Comando da eseguire', detail: 'npm run check', input: {}, at: 1, command: { itemId: 'a', code: 'npm run check', lang: 'powershell' } } satisfies PendingRequest);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(1);
    const t = sent[0]!.text;
    expect(t).toContain('«sms» (Cursor): si è fermata su un errore: ECONNRESET');
    expect(t).toContain('«qa» (Claude): aspetta una risposta dell\'utente:');
    expect(t).toContain('"question":"Apro il bug?"');
    expect(t).toContain('«fb» (Claude): aspetta un permesso dell\'utente:');
    expect(t).toContain('Bash · npm test');
    // Requests have their own identity and cannot replace another event from the same worker.
    expect(t).toContain('«map» (Claude): ha lasciato all\'utente un comando da eseguire:');
    expect(t).toContain('Richiesta originale cmd-a-0');
    expect(t).not.toContain('Remote Control non supporta');
    // a command waits for the PC (#370)
    expect(t).toContain('si decide solo lì');
  });

  it('original requests stay quiet until the next loud news or Orchestrator turn, then ride along', async () => {
    const { w, sent, up, fail } = make();
    up({ id: 'qa', state: 'running' });
    w.observe('pending:added', { id: 'q1', chatId: 'qa', type: 'question', tool: 'AskUserQuestion', title: 'Domanda', detail: '', input: {}, at: 1, questions: [{ question: 'Apro il bug?', options: [], multiSelect: false }] } satisfies PendingRequest);
    up({ id: 'fb', state: 'running' });
    w.observe('pending:added', { id: 'p1', chatId: 'fb', type: 'permission', tool: 'Bash', title: 'Bash · npm test', detail: 'npm test', input: {}, at: 1 } satisfies PendingRequest);
    // Idle Orchestrator is not woken just for requests already visible in the UI.
    up({ id: 'orchestrator', isOrchestrator: true, state: 'idle' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(0);
    expect(w.queued()).toHaveLength(2);
    // A real failure wakes immediately and carries the queued requests along.
    fail('map', 'ECONNRESET');
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
    expect(w.queued()).toEqual([]);
    expect(sent[0]!.text).toContain('Richiesta originale q1');
    expect(sent[0]!.text).toContain('Richiesta originale p1');
    expect(sent[0]!.text).toContain('«map» (Claude): si è fermata su un errore: ECONNRESET');
    expect(sent[0]!.text).toContain('"question":"Apro il bug?"');
    expect(sent[0]!.text).toContain('«fb» (Claude): aspetta un permesso');
    expect(sent[0]!.text).not.toContain('app_digest'); // what to do with the news is in its rules (WAKE_RULE), once per session
  });

  it('plain commands stay quiet; a command after a failure wakes and carries them along', async () => {
    const { w, sent, up, finish, turn } = make();
    finish('map', 'Fatto. Ora lancia:');
    w.observe('pending:added', { id: 'cmd-a-0', chatId: 'map', type: 'command', tool: 'Esegui', title: 'Comando da eseguire', detail: 'npm run check', input: {}, at: 1, command: { itemId: 'a', code: 'npm run check', lang: 'powershell' } } satisfies PendingRequest);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(0);
    // Answered before delivery, the question becomes a quiet "finished".
    up({ id: 'qa', state: 'running' });
    w.observe('pending:added', { id: 'q1', chatId: 'qa', type: 'question', tool: 'AskUserQuestion', title: 'Domanda', detail: '', input: {}, at: 1, questions: [{ question: 'Apro il bug?', options: [], multiSelect: false }] } satisfies PendingRequest);
    up({ id: 'qa', state: 'idle', lastText: 'Bug aperto.' });
    w.observe('pending:resolved', { chatId: 'qa', requestId: 'q1' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(0);
    // a chat that fails and leaves a command (asks.ts settles after the failure) still wakes, after the group window
    up({ id: 'sms', state: 'running' });
    up({ id: 'sms', state: 'error', lastError: 'ECONNRESET' });
    w.observe('pending:added', { id: 'cmd-b-0', chatId: 'sms', type: 'command', tool: 'Esegui', title: 'Comando da eseguire', detail: 'npm ci', input: {}, at: 1, command: { itemId: 'b', code: 'npm ci', lang: 'powershell' } } satisfies PendingRequest);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('Richiesta originale cmd-b-0');
    expect(sent[0]!.text).toContain('Richiesta originale cmd-a-0');
    expect(sent[0]!.text).toContain('npm run check'); // the command itself, not only «Comando da eseguire»
    expect(sent[0]!.text).toContain('npm ci');
    expect(sent[0]!.text).not.toContain('Richiesta originale q1');
    expect(sent[0]!.text).toContain('«qa» (Claude): ha finito il turno. Ultima riga: «Bug aperto.»');
    turn();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
  });

  it('a chat on the app\'s code reports to the shared coordinator like any other', async () => {
    const { w, sent, up, turn } = make();
    up({ id: 'fix', cwd: 'C:/repo', state: 'running' });
    w.observe('pending:added', { id: 'q1', chatId: 'fix', type: 'question', tool: 'AskUserQuestion', title: 'Domanda', detail: '', input: {}, at: 1, questions: [{ question: 'Unisco?', options: [], multiSelect: false }] } satisfies PendingRequest);
    turn();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('Unisco?');
  });

  it('a turn that ended with an error result is an error', async () => {
    const { sent, finish } = make();
    finish('qa', 'Crediti esauriti', { lastResult: { at: 5, isError: true } });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent[0]!.text).toContain('«qa» (Claude): si è fermata su un errore: Crediti esauriti');
  });

  it('at most one message per chat in perChatMs: later news waits, then goes', async () => {
    const { sent, fail } = make();
    fail('qa', 'uno');
    await vi.advanceTimersByTimeAsync(1000);
    fail('qa', 'due');
    fail('qa', 'tre');
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(6000);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.text).toContain('si è fermata su un errore: tre');
    expect(sent[1]!.text).not.toContain('«due»');
  });

  it('into the Orchestrator\'s running turn at once; while it waits for the user only a failure; the rest when it is free', async () => {
    const { w, sent, up, finish } = make();
    up({ id: 'orchestrator', isOrchestrator: true, state: 'running' });
    finish('qa', 'fatto');
    await vi.advanceTimersByTimeAsync(10);
    expect(sent).toHaveLength(1); // no new turn: it joins the one running
    up({ id: 'orchestrator', isOrchestrator: true, state: 'waiting', pending: 1 });
    finish('dev', 'fatto anche io');
    await vi.advanceTimersByTimeAsync(3000);
    expect(sent).toHaveLength(1); // it waits for the user: no interruption
    expect(w.held()).toBe(1); // held by its gate (the e2e waits on it)
    up({ id: 'fail', state: 'running' }); up({ id: 'fail', state: 'error', lastError: 'ECONNRESET' });
    await vi.advanceTimersByTimeAsync(10);
    expect(sent).toHaveLength(2); // a failure goes at once
    expect(sent[1]!.text).toContain('ECONNRESET');
    expect(sent[1]!.text).not.toContain('fatto anche io');
    up({ id: 'orchestrator', isOrchestrator: true, state: 'idle', pending: 0 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toHaveLength(2); // free again: a plain "finished" is quiet, it waits for its next turn
    up({ id: 'orchestrator', isOrchestrator: true, state: 'running' });
    await vi.advanceTimersByTimeAsync(10);
    expect(sent).toHaveLength(3);
    expect(sent[2]!.text).toContain('fatto anche io');
  });

  it('a Cursor Orchestrator (no message mid-turn) gets nothing while it works', async () => {
    const { sent, up, finish } = make();
    up({ id: 'orchestrator', isOrchestrator: true, state: 'running', harness: 'cursor' });
    up({ id: 'fail', state: 'running' }); up({ id: 'fail', state: 'error', lastError: 'x' });
    finish('qa', 'fatto');
    await vi.advanceTimersByTimeAsync(3000);
    expect(sent).toEqual([]);
    up({ id: 'orchestrator', isOrchestrator: true, state: 'idle', harness: 'cursor' });
    await vi.advanceTimersByTimeAsync(10);
    expect(sent).toHaveLength(1);
  });

  it('a closed Orchestrator is woken (the message resumes it)', async () => {
    const { sent, up, fail } = make();
    up({ id: 'orchestrator', isOrchestrator: true, state: 'closed' });
    fail('qa', 'boom');
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(1);
  });

  it('a finished chat the app closed itself keeps its quiet news for the next Orchestrator turn; one the user closed does not', async () => {
    const { w, sent, up, finish, turn } = make();
    finish('auto', 'PR pronta');
    up({ id: 'auto', state: 'closed', closedAt: 1, closedBy: 'auto' });
    finish('mano', 'fatto');
    up({ id: 'mano', state: 'closed', closedAt: 1, closedBy: 'user' });
    // auto-closed, then closed again by the user (✕): the user saw it, the news goes
    finish('poi', 'chiusa a mano');
    up({ id: 'poi', state: 'closed', closedAt: 1, closedBy: 'auto' });
    up({ id: 'poi', state: 'closed', closedAt: 2, closedBy: 'user' });
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(sent).toEqual([]);
    turn();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('PR pronta');
    expect(sent[0]!.text).not.toContain('«mano»');
    expect(sent[0]!.text).not.toContain('chiusa a mano');
    expect(w.queued()).toEqual([]);
  });

  it('after a restart a closed chat\'s quiet "finished" from the outbox goes: its closedBy may be a legacy default', async () => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-wake-'));
    try {
      const orch = chat({ id: 'orchestrator', isOrchestrator: true, title: 'Orchestrator', state: 'idle' });
      const first = new OrchestratorWake({ send: async () => {}, enabled: () => true, groupMs: 1000, perChatMs: 0, userData, list: () => [orch] });
      first.observe('chat:updated', chat({ id: 'old', state: 'running' }));
      first.observe('chat:updated', chat({ id: 'old', state: 'idle', lastText: 'finito prima del riavvio' }));
      first.observe('chat:updated', chat({ id: 'old', state: 'closed', closedAt: 1, closedBy: 'auto' }));
      expect(first.queued().map(e => e.kind)).toEqual(['done']); // kept in this run, and in the outbox
      first.stop();
      const sent: string[] = [];
      let o = orch;
      const closed = chat({ id: 'old', state: 'closed', closedAt: 1, closedBy: 'auto' }); // store.ts: a missing closedBy loads as 'auto'
      const next = new OrchestratorWake({ send: async (_id, text) => { sent.push(text); }, enabled: () => true, groupMs: 1000, perChatMs: 0, userData, list: () => [o, closed] });
      expect(next.queued().map(e => e.kind)).toEqual(['done']);
      o = { ...orch, state: 'running' };
      next.observe('chat:updated', o);
      await vi.advanceTimersByTimeAsync(0);
      expect(sent.join('\n')).not.toContain('finito prima del riavvio');
      expect(next.queued()).toEqual([]);
      next.stop();
    } finally { fs.rmSync(userData, { recursive: true, force: true }); }
  });

  it('stalled news is not kept across a restart: the driver tells it again if the thread is still stalled', () => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-wake-'));
    try {
      const orch = chat({ id: 'orchestrator', isOrchestrator: true, title: 'Orchestrator', state: 'waiting' });
      const first = new OrchestratorWake({ send: async () => {}, enabled: () => true, groupMs: 1000, perChatMs: 0, userData, list: () => [orch] });
      first.observe('chat:updated', orch);
      first.stalledWork({ threadId: 'w1', title: 'Esportazione CSV', detail: 'fermo' });
      expect(first.queued().map(e => e.kind)).toEqual(['stalled']);
      first.stop();
      const next = new OrchestratorWake({ send: async () => {}, enabled: () => true, groupMs: 1000, perChatMs: 0, userData, list: () => [orch] });
      expect(next.queued()).toEqual([]);
      next.stop();
    } finally { fs.rmSync(userData, { recursive: true, force: true }); }
  });

  it('nothing when off, without an Orchestrator, for the Orchestrator itself, a hand-off turn or an archived chat', async () => {
    const off = make({ enabled: false });
    off.finish('qa', 'fatto');
    await vi.advanceTimersByTimeAsync(2000);
    expect(off.sent).toEqual([]);

    const { w, sent, up, finish } = make();
    finish('orchestrator', 'l’Orchestrator ha finito', { isOrchestrator: true });
    up({ id: 'h', state: 'running', handoffBusy: true });
    up({ id: 'h', state: 'idle', handoffBusy: true, lastText: 'passaggio scritto' });
    finish('arch', 'x');
    up({ id: 'arch', state: 'closed', closedAt: 1 });
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toEqual([]);
    expect(w.queued()).toEqual([]);

    const none = new OrchestratorWake({ send: async () => { throw new Error('no'); }, enabled: () => true, groupMs: 10 });
    none.observe('chat:updated', chat({ id: 'qa', state: 'running' }));
    none.observe('chat:updated', chat({ id: 'qa', state: 'idle' }));
    expect(none.queued()).toEqual([]);
  });

  it('an Orchestrator that did not change since the app started is found in the chat list', async () => {
    const sent: string[] = [];
    const w = new OrchestratorWake({ send: async id => { sent.push(id); }, enabled: () => true, groupMs: 10, list: () => [chat({ id: 'orchestrator', isOrchestrator: true, state: 'idle' })] });
    w.observe('chat:updated', chat({ id: 'qa', state: 'running' }));
    w.observe('chat:updated', chat({ id: 'qa', state: 'error', lastError: 'boom' }));
    await vi.advanceTimersByTimeAsync(10);
    expect(sent).toEqual(['orchestrator']);
  });

  it('approved work no chat moves wakes an idle Orchestrator with the thread, grouped, and shows in the held news (ADR 0238)', async () => {
    const { w, sent } = make();
    expect(w.stalledWork({ threadId: 'w1', title: 'Esportazione CSV', detail: 'Fase Sviluppo, nulla si muove da 15 min.' })).toBe(true);
    expect(w.heldNews()).toEqual([expect.objectContaining({ chatId: null, kind: 'stalled', title: 'Esportazione CSV' })]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('- Filo «Esportazione CSV»: lavoro approvato fermo. Fase Sviluppo');
    expect(w.queued()).toEqual([]);
    const off = make({ enabled: false });
    expect(off.w.stalledWork({ threadId: 'w1', title: 't', detail: 'd' })).toBe(false);
  });

  it('a scheduled activity\'s proposal wakes the Orchestrator as one grouped wake, and two runs of the same activity are both told, none overwritten (ADR 0374)', async () => {
    const { w, sent } = make();
    expect(w.activityNews({ id: 'r1', activityId: 'a1', title: 'Posta di Rossi', text: 'Prima.' })).toBe(true);
    expect(w.activityNews({ id: 'r2', activityId: 'a1', title: 'Posta di Rossi', text: 'Seconda: 2 mail nuove.' })).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('Novità dalle attività pianificate:');
    expect(sent[0]!.text).not.toContain('Novità dalle chat di lavoro:');
    expect(sent[0]!.text).toContain('Prima.');
    expect(sent[0]!.text).toContain('- Attività «Posta di Rossi»: Seconda: 2 mail nuove.');
    expect(sent[0]!.text).not.toContain('lavoro approvato fermo');
    expect(make({ enabled: false }).w.activityNews({ id: 'r1', activityId: 'a1', title: 't', text: 'x' })).toBe(false);
  });

  it('wakeMessage splits chat events and scheduled activity events into separate headings', () => {
    const activityOnly = wakeMessage([
      { chatId: 'activity:a1:r1', title: 'Posta', harness: 'claude', kind: 'stalled', detail: '1 proposta', at: 1, activity: true },
    ]);
    expect(activityOnly).toContain('Novità dalle attività pianificate:');
    expect(activityOnly).not.toContain('Novità dalle chat di lavoro:');
    expect(activityOnly).toContain('- Attività «Posta»: 1 proposta');

    const mixed = wakeMessage([
      { chatId: 'c1', title: 'Fix', harness: 'claude', kind: 'error', detail: 'boom', at: 1 },
      { chatId: 'activity:a1:r1', title: 'Posta', harness: 'claude', kind: 'stalled', detail: '1 proposta', at: 2, activity: true },
    ]);
    expect(mixed).toContain('Novità dalle chat di lavoro:\n- «Fix» (Claude): si è fermata su un errore: boom');
    expect(mixed).toContain('Novità dalle attività pianificate:\n- Attività «Posta»: 1 proposta');
  });

  it('stalled news the thread outgrew is withdrawn before it goes (ADR 0238)', async () => {
    const { w, sent } = make();
    w.stalledWork({ threadId: 'w1', title: 'Esportazione CSV', detail: 'fermo' });
    w.unstalled('w1');
    expect(w.queued()).toEqual([]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toEqual([]);
  });

  it('a turn the user stopped himself is not told', async () => {
    const { sent, finish } = make();
    finish('qa', 'interrotto', { lastResult: { at: 7, isError: false, interrupted: true } });
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toEqual([]);
  });

  it('an engine that boots and goes idle ran no turn: nothing told (a new chat, a reopen, a chat leaving for the CPU queue)', async () => {
    const { w, sent, up, finish } = make();
    up({ id: 'os', state: 'starting' });
    up({ id: 'os', state: 'idle' });
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toEqual([]);
    expect(w.queued()).toEqual([]);
    // its first real turn still is (quiet news)
    finish('os', 'Fatto.');
    expect(w.queued().map(e => e.kind)).toEqual(['done']);
  });

  it('a hand-off turn is not a turn of the chat', async () => {
    const { sent, up } = make();
    up({ id: 'qa', state: 'idle' });
    up({ id: 'qa', state: 'idle', handoffBusy: true });
    up({ id: 'qa', state: 'running', handoffBusy: true });
    up({ id: 'qa', state: 'running' });
    up({ id: 'qa', state: 'idle', lastText: 'PASSAGGIO>>>' });
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toEqual([]);
  });

  it('a question answered before the news went is told as what the chat did next', async () => {
    const { w, sent, up } = make();
    up({ id: 'orchestrator', isOrchestrator: true, state: 'running' });
    up({ id: 'qa', state: 'running' });
    w.observe('pending:added', { id: 'q1', chatId: 'qa', type: 'question', tool: 'AskUserQuestion', title: 'Domanda', detail: '', input: {}, at: 1, questions: [{ question: 'Apro il bug?', options: [], multiSelect: false }] } satisfies PendingRequest);
    w.observe('pending:resolved', { chatId: 'qa', requestId: 'q1' });
    up({ id: 'qa', state: 'idle', lastText: 'Bug aperto.' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('«qa» (Claude): ha finito il turno. Ultima riga: «Bug aperto.»');
    expect(sent[0]!.text).not.toContain('aspetta');
  });

  it('an update of an idle Orchestrator does not cut the grouping window short', async () => {
    const { w, sent, up } = make();
    up({ id: 'a', state: 'idle' }); up({ id: 'b', state: 'idle' });
    w.cleanReport({ chatId: 'a', title: 'a', role: 'Artisan', summary: 'uno', workflow: true });
    await vi.advanceTimersByTimeAsync(300);
    up({ id: 'orchestrator', isOrchestrator: true, state: 'idle', contextTokens: 5000 });
    await vi.advanceTimersByTimeAsync(300);
    w.cleanReport({ chatId: 'b', title: 'b', role: 'Artisan', summary: 'due', workflow: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('«a»');
    expect(sent[0]!.text).toContain('«b»');
  });

  it('long last lines are cut', () => {
    expect(wakeLine({ chatId: 'a', title: 'A', harness: 'claude', kind: 'done', detail: 'x'.repeat(500), at: 0 }).length).toBeLessThan(260);
  });

  it('the news go to the open Orchestrator, also after it was replaced (Pulisci)', async () => {
    const sent: string[] = [];
    // "nuova" replaced "vecchia", which is closed now
    const list = [chat({ id: 'vecchia', isOrchestrator: true, state: 'closed', closedAt: 1 }), chat({ id: 'nuova', isOrchestrator: true, state: 'idle' })];
    const w = new OrchestratorWake({ send: async id => { sent.push(id); }, enabled: () => true, groupMs: 10, list: () => list });
    w.observe('chat:updated', list[0]!);
    w.observe('chat:updated', chat({ id: 'w', state: 'running' }));
    w.observe('chat:updated', chat({ id: 'w', state: 'error', lastError: 'boom' }));
    await vi.advanceTimersByTimeAsync(10);
    expect(sent).toEqual(['nuova']);
  });
});

describe('the user writes in a work chat (ADR 0083)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('quiet news with his words, role and parent: no wake by itself, rides along with the next delivery, held meanwhile, kept beside the chat\'s finish', async () => {
    const { w, sent, up } = make();
    up({ id: 'strat', title: 'Piano', state: 'idle' });
    up({ id: 'kid', title: 'Log', state: 'idle', parentId: 'strat', agent: { id: 'scout', name: 'Scout' } as ChatSummary['agent'] });
    await vi.advanceTimersByTimeAsync(5000);
    sent.length = 0;
    w.userMessage({ chatId: 'kid', title: 'Log', role: 'Scout', parentTitle: 'Piano', text: `Solo marzo, per favore. ${'y'.repeat(500)}` });
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toEqual([]);
    expect(w.heldNews().map(h => h.kind)).toEqual(['started', 'user-message']);
    const kidRow = { title: 'Log', parentId: 'strat', agent: { id: 'scout', name: 'Scout' } as ChatSummary['agent'] };
    up({ id: 'kid', state: 'running', ...kidRow });
    up({ id: 'kid', state: 'idle', lastText: 'testo del figlio che non deve passare', ...kidRow });
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toEqual([]); // its "finished" is quiet too (2026-11-07)
    up({ id: 'orchestrator', isOrchestrator: true, state: 'running' });
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
    const t = sent[0]!.text;
    expect(t).toContain("«Log» (Scout, delegata da «Piano»): l'utente ci ha scritto direttamente");
    expect(t).toContain('«Solo marzo, per favore.');
    expect(t).not.toContain('non disfare'); // the rule is in the Orchestrator's frame, not in every note
    expect(t).toContain('«Log» (Scout, delegata da «Piano»): ha finito il turno.');
    expect(t).not.toContain('testo del figlio');
    expect(t.length).toBeLessThan(1200);
    expect(w.queued()).toEqual([]);
  });

  it('a delegated chat that just finished never wakes the Orchestrator by itself (its result goes to its parent)', async () => {
    const { w, sent, up } = make();
    up({ id: 'strat', title: 'Piano', state: 'idle' });
    const kidRow = { title: 'Log', parentId: 'strat', agent: { id: 'scout', name: 'Scout' } as ChatSummary['agent'] };
    up({ id: 'kid', state: 'idle', ...kidRow });
    await vi.advanceTimersByTimeAsync(5000);
    sent.length = 0;
    up({ id: 'kid', state: 'running', ...kidRow });
    up({ id: 'kid', state: 'idle', lastText: 'fatto', ...kidRow });
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toEqual([]);
    expect(w.queued().map(e => e.kind)).toEqual(['done']); // it rides along with the next news
  });

  it('a chat that gave its result with agent_report in the turn adds no "finished" (the result already went)', async () => {
    const { w, sent, up } = make();
    up({ id: 'a', title: 'Ordini', state: 'idle' });
    await vi.advanceTimersByTimeAsync(5000);
    sent.length = 0;
    up({ id: 'a', state: 'running' });
    up({ id: 'a', state: 'idle', lastText: 'ecco il risultato', run: { report: { at: Date.now(), outcome: 'done', verified: 'yes', summary: 's', via: 'agent_report' } } as unknown as ChatSummary['run'] });
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toEqual([]);
    expect(w.queued()).toEqual([]);
    // a run-report block in the reply reached no one: its "finished" still goes
    up({ id: 'a', state: 'running' });
    up({ id: 'a', state: 'idle', lastText: 'run-report', lastResult: { at: Date.now() } as ChatSummary['lastResult'], run: { report: { at: Date.now() + 1, outcome: 'done', verified: 'yes', summary: 's' } } as unknown as ChatSummary['run'] });
    await vi.advanceTimersByTimeAsync(5000);
    expect(w.queued().map(e => e.kind)).toEqual(['done']); // reached no one: its quiet "finished" still waits
  });

  it('nothing for the Orchestrator\'s own chat, nor with the events off', async () => {
    const { w, setOn } = make();
    w.userMessage({ chatId: 'orchestrator', title: 'Orchestrator', role: null, parentTitle: null, text: 'ciao' });
    expect(w.queued()).toEqual([]);
    setOn(false);
    w.userMessage({ chatId: 'x', title: 'x', role: null, parentTitle: null, text: 'ciao' });
    expect(w.queued()).toEqual([]);
  });
});

describe('OrchestratorWake: quiet results and app-started chats (token plan 2026-10-20)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('a root chat\'s clean result is quiet: no turn of its own, it rides into the next one with its summary', async () => {
    const { w, sent, up, finish } = make();
    up({ id: 'fix', title: 'App · fix', state: 'running' });
    expect(w.cleanReport({ chatId: 'fix', title: 'App · fix', role: 'Artisan', summary: 'Fix su main, 14 test verdi' })).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toEqual([]);
    expect(w.heldNews()).toHaveLength(1);
    // the user writes: the Orchestrator works, the result goes into its turn
    up({ id: 'orchestrator', isOrchestrator: true, title: 'Orchestrator', state: 'running' });
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('- «App · fix» (Artisan): ha consegnato: «Fix su main, 14 test verdi»');
    // its own turn end adds nothing (the report was its result)
    finish('other', 'x');
    expect(w.queued().some(e => e.chatId === 'fix')).toBe(false);
  });

  it('#492 point 4 (review): a result the user asked about wakes once, its one-line note in the same message', async () => {
    const { w, sent, up } = make();
    up({ id: 'fix', title: 'Ordini · fix', state: 'running' });
    expect(w.cleanReport({ chatId: 'fix', title: 'Ordini · fix', role: 'Artisan', summary: 'Totale corretto', asked: true })).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('ha consegnato: «Totale corretto»');
    expect(sent[0]!.text).toContain("L'utente ti aveva chiesto di «Ordini · fix»: diglielo ora in UNA riga breve");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(1);
  });

  it('a clean report keeps its own slot: a later error of the same chat never hides it', async () => {
    const { w, up, sent } = make();
    up({ id: 'fix', title: 'App · fix', state: 'running' });
    w.cleanReport({ chatId: 'fix', title: 'App · fix', role: 'Artisan', summary: 'Fix su main' });
    up({ id: 'fix', title: 'App · fix', state: 'error', lastError: 'boom' });
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('ha consegnato: «Fix su main»');
    expect(sent[0]!.text).toContain('si è fermata su un errore: boom');
    expect(w.queued()).toEqual([]);
  });

  it('a root chat\'s correction (ADR 0224) replaces its quiet result and stays quiet, its turn end included (ADR 0223)', async () => {
    const { w, sent, up, turn } = make();
    up({ id: 'fix', title: 'App · fix', state: 'running' });
    w.cleanReport({ chatId: 'fix', title: 'App · fix', role: 'Artisan', summary: 'Fix su main' });
    up({ id: 'fix', title: 'App · fix', state: 'idle', lastText: 'fatto' });
    // the correcting turn: manager-delegation.ts marks the summary «Correzione n/2»
    up({ id: 'fix', title: 'App · fix', state: 'running' });
    w.cleanReport({ chatId: 'fix', title: 'App · fix', role: 'Artisan', summary: 'Correzione 1/2: Fix su main, 2 test in più' });
    up({ id: 'fix', title: 'App · fix', state: 'idle', lastText: 'corretto' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toEqual([]);
    expect(w.queued().filter(e => e.chatId === 'fix')).toHaveLength(1);
    turn();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('«Correzione 1/2: Fix su main, 2 test in più»');
    expect(sent[0]!.text).not.toContain('«Fix su main»');
  });

  it('off or without an Orchestrator it is not taken: the caller sends the result as before', () => {
    const { w, setOn } = make();
    setOn(false);
    expect(w.cleanReport({ chatId: 'fix', title: 'fix', role: 'Artisan', summary: 's' })).toBe(false);
  });

  it('a chat the app started (a sampled review) never wakes it when it finishes; a failure still does', async () => {
    const { sent, up } = make();
    const run = { runId: 'r', agentId: 'sentinel', version: 1, startedAt: 0, startedBy: 'app' } as unknown as ChatSummary['run'];
    up({ id: 'rev', state: 'running', run });
    up({ id: 'rev', state: 'idle', lastText: 'verdetto', run });
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toEqual([]);
    up({ id: 'rev', state: 'running', run });
    up({ id: 'rev', state: 'error', lastError: 'boom', run });
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toHaveLength(1);
  });
});

describe('workflow completion wake', () => {
  it('wakes for a linked clean report so automatic review can continue', async () => {
    vi.useFakeTimers();
    try {
      const { w, up, sent } = make(); up({ id: 'implementation', state: 'idle' });
      w.cleanReport({ chatId: 'implementation', title: 'Implementation', role: 'Artisan', summary: 'Ready for review', workflow: true });
      await vi.advanceTimersByTimeAsync(1100);
      expect(sent).toHaveLength(1); expect(sent[0]!.text).toContain('Ready for review'); w.stop();
    } finally { vi.useRealTimers(); }
  });
});

it('a worker Sì/No question tells the Orchestrator to relay it away from the PC; the rest waits for the PC (#370)', () => {
  const yn: Pick<PendingRequest, 'type' | 'tool' | 'chatId' | 'questions'> = { type: 'question', tool: 'AskUserQuestion', chatId: 'qa', questions: [{ question: 'Apro il bug?', multiSelect: false, options: [{ label: 'Sì (consigliato)', description: 'lo apro' }, { label: 'No' }] }] };
  expect(awayNote(yn)).toContain('relay_question {"chatId":"qa"}');
  expect(awayNote(yn)).toContain('pulsanti Sì/No');
  expect(awayNote({ ...yn, questions: [{ question: 'Quale?', multiSelect: false, options: [{ label: 'A' }, { label: 'B' }] }] })).not.toContain('relay_question');
  expect(awayNote({ ...yn, tool: 'mcp__x__ask' })).not.toContain('relay_question');
  expect(awayNote({ ...yn, tool: 'app_ladder_question' })).toContain('relay_question {"chatId":"qa"}'); // the app's card (ADR 0344)
  expect(awayNote({ type: 'permission', tool: 'Bash', chatId: 'fb' })).toContain('si decide solo lì');
});
