// Lifecycle, notice-once guarantees, follow-up joining, manual seen/unseen, and restart persistence for RequestTracker.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RequestTracker, type RequestFeedInput } from '../../../src/main/agents/request-tracker';
import type { ChatSummary, PendingRequest, RequestStateNotice } from '../../../src/shared/contract';

const tmps: string[] = [];
afterEach(() => {
  for (const d of tmps.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function chat(partial: Partial<ChatSummary> & { id: string }): ChatSummary {
  return {
    title: partial.id,
    harness: 'claude',
    origin: 'app',
    cwd: '/repo',
    sessionId: null,
    model: null,
    effort: null,
    permissionMode: null,
    state: 'idle',
    pending: 0,
    isOrchestrator: false,
    lastText: '',
    updatedAt: 1_000_000,
    browserTabIds: [],
    costUsd: 0,
    ...partial,
  };
}

function makeHarness() {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-req-'));
  tmps.push(userData);
  let t = 1_000_000;
  let chats: ChatSummary[] = [
    chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, updatedAt: t }),
  ];
  let pending: PendingRequest[] = [];
  const emitted: { channel: string; payload: unknown }[] = [];
  const feeds: RequestFeedInput[] = [];

  const create = () => new RequestTracker({
    userData,
    chats: () => chats,
    pending: () => pending,
    emit: (channel, payload) => emitted.push({ channel, payload }),
    publishFeed: events => feeds.push(...events),
    now: () => t,
  });

  const notices = () => emitted.filter(e => e.channel === 'orchestrator:requestNotice').map(e => e.payload as RequestStateNotice);

  return {
    userData,
    step: (ms: number) => { t += ms; },
    setChats: (next: ChatSummary[]) => { chats = next; },
    setPending: (next: PendingRequest[]) => { pending = next; },
    feeds,
    notices,
    create,
  };
}

describe('RequestTracker', () => {
  it('ignores non-requests, tracks full worker lifecycle, and fires notices once per real transition', () => {
    const h = makeHarness();
    const tracker = h.create();

    tracker.onUserMessage({ orchestratorChatId: 'orch', text: 'Grazie mille!' });
    tracker.onUserMessage({ orchestratorChatId: 'orch', text: 'A che punto siamo?' });
    expect(tracker.list()).toEqual([]);

    h.step(1000);
    const created = tracker.onUserMessage({ orchestratorChatId: 'orch', text: 'Controlla il bug dei rimborsi nel pacchetto F24' });
    expect(created?.state).toBe('asked');
    expect(h.notices()).toHaveLength(0);

    // Worker chat spawned & touched by Orchestrator -> working
    h.step(1000);
    h.setChats([
      chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, updatedAt: 1_002_000 }),
      chat({ id: 'w1', title: 'Fix rimborsi', state: 'running', updatedAt: 1_002_000 }),
    ]);
    tracker.onOrchestratorTouchedChat('w1');
    expect(tracker.list()[0]?.state).toBe('working');
    expect(tracker.list()[0]?.threadIds).toEqual(['w1']);

    // Pending question -> needs_you (fires ONCE)
    h.step(1000);
    h.setPending([{ id: 'q1', chatId: 'w1', type: 'question', tool: 'AskUserQuestion', title: 'Confermi esecuzione su test?', detail: '', input: {}, at: 1_003_000 }]);
    tracker.onPendingChanged();
    tracker.onPendingChanged();
    expect(tracker.list()[0]?.state).toBe('needs_you');
    expect(h.notices()).toHaveLength(1);
    expect(h.notices()[0]?.state).toBe('needs_you');
    expect(h.feeds.map(f => f.kind)).toEqual(['request-needs-you']);

    // Answer resolved -> back to working
    h.step(1000);
    h.setPending([]);
    tracker.onPendingChanged();
    expect(tracker.list()[0]?.state).toBe('working');

    // Worker finishes -> finished + unseen (fires ONCE)
    h.step(1000);
    const w1Done = chat({ id: 'w1', title: 'Fix rimborsi', state: 'idle', lastText: '12 test verdi', updatedAt: 1_005_000 });
    h.setChats([
      chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, updatedAt: 1_005_000 }),
      w1Done,
    ]);
    tracker.onChatUpdated(w1Done);
    const fin = tracker.list()[0]!;
    expect(fin.state).toBe('finished');
    expect(fin.unseen).toBe(true);
    expect(fin.reason).toBe('12 test verdi');
    expect(h.notices()).toHaveLength(2);
    expect(h.notices()[1]?.state).toBe('finished');
    expect(h.feeds.map(f => f.kind)).toEqual(['request-needs-you', 'request-finished']);
    expect(tracker.attentionCount()).toBe(1);

    // Mark seen & then mark unseen: preserves outcome and NEVER re-fires notice
    tracker.markSeen(fin.id, true);
    expect(tracker.list()[0]?.state).toBe('seen');
    expect(tracker.list()[0]?.unseen).toBe(false);
    expect(tracker.attentionCount()).toBe(0);

    tracker.markSeen(fin.id, false);
    expect(tracker.list()[0]?.state).toBe('finished');
    expect(tracker.list()[0]?.unseen).toBe(true);
    expect(tracker.attentionCount()).toBe(1);
    expect(h.notices()).toHaveLength(2);

    // Simulated restart: fresh tracker on same userData emits ZERO notices
    const hNoticesBefore = h.notices().length;
    const restarted = h.create();
    expect(restarted.list()[0]?.state).toBe('finished');
    expect(restarted.list()[0]?.unseen).toBe(true);
    expect(h.notices()).toHaveLength(hNoticesBefore);
  });

  it('handles direct Orchestrator answers without worker threads and blocked failures', () => {
    const h = makeHarness();
    const tracker = h.create();

    const r1 = tracker.onUserMessage({ orchestratorChatId: 'orch', text: 'Spiegami come funziona il rollover' })!;
    tracker.onTurnEnd({ chatId: 'orch', isError: false });
    expect(tracker.list().find(r => r.id === r1.id)?.state).toBe('finished');
    expect(h.notices().map(n => n.state)).toEqual(['finished']);

    h.step(500_000);
    const r2 = tracker.onUserMessage({ orchestratorChatId: 'orch', text: 'Controlla il deploy in ambiente QA' })!;
    tracker.onTurnEnd({ chatId: 'orch', isError: true });
    const blocked = tracker.list().find(r => r.id === r2.id)!;
    expect(blocked.state).toBe('blocked');
    expect(h.notices().map(n => n.state)).toEqual(['finished', 'blocked']);
  });

  it('joins follow-up messages into the active request', () => {
    const h = makeHarness();
    const tracker = h.create();

    const first = tracker.onUserMessage({ orchestratorChatId: 'orch', text: 'Apri una PR per la validazione IBAN' })!;
    h.step(20_000);
    const joined = tracker.onUserMessage({ orchestratorChatId: 'orch', text: 'e aggiungi anche i messaggi italiani' })!;
    expect(tracker.list()).toHaveLength(1);
    expect(joined.id).toBe(first.id);
    expect(joined.updatedAt).toBeGreaterThan(first.updatedAt);
  });

  it('never emits request-finished when Orchestrator or worker enters waiting with no user-facing pending request (#514)', () => {
    const h = makeHarness();
    const tracker = h.create();

    const r1 = tracker.onUserMessage({ orchestratorChatId: 'orch', text: 'Leggi i file del repository e verifica' })!;
    h.step(500);
    // Orchestrator starts running
    const running = chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, state: 'running', updatedAt: 1_000_500 });
    h.setChats([running]);
    tracker.onChatUpdated(running);
    expect(tracker.list().find(r => r.id === r1.id)?.state).toBe('working');

    // Transient waiting with empty pending() (e.g. runtime-host auto-permit or mid-turn gate check)
    h.step(10);
    const waitingNoPending = chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, state: 'waiting', pending: 0, updatedAt: 1_000_510 });
    h.setChats([waitingNoPending]);
    tracker.onChatUpdated(waitingNoPending);
    expect(tracker.list().find(r => r.id === r1.id)?.state).toBe('working');
    expect(h.notices()).toHaveLength(0);
    expect(h.feeds).toHaveLength(0);

    // Resumes running
    h.step(10);
    h.setChats([chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, state: 'running', updatedAt: 1_000_520 })]);
    tracker.onChatUpdated();
    expect(tracker.list().find(r => r.id === r1.id)?.state).toBe('working');
    expect(h.notices()).toHaveLength(0);

    // Non-auto-permitted permission shows up in pending() -> needs_you (never finished)
    h.step(100);
    h.setPending([{ id: 'p1', chatId: 'orch', type: 'permission', tool: 'Write', title: 'Write file', detail: '', input: {}, at: 1_000_620 }]);
    h.setChats([chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, state: 'waiting', pending: 1, updatedAt: 1_000_620 })]);
    tracker.onPendingChanged();
    tracker.onChatUpdated();
    expect(tracker.list().find(r => r.id === r1.id)?.state).toBe('needs_you');
    expect(h.notices().map(n => n.state)).toEqual(['needs_you']);

    // User answers: pending clears before state flips back to running -> stays working (never finished)
    h.step(500);
    h.setPending([]);
    h.setChats([chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, state: 'waiting', pending: 0, updatedAt: 1_001_120 })]);
    tracker.onPendingChanged();
    expect(tracker.list().find(r => r.id === r1.id)?.state).toBe('working');
    expect(h.notices().map(n => n.state)).toEqual(['needs_you']);

    // Real turn end -> finished once
    h.step(500);
    h.setChats([chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, state: 'idle', lastText: 'Fatto', updatedAt: 1_001_620 })]);
    tracker.onTurnEnd({ chatId: 'orch', isError: false });
    expect(tracker.list().find(r => r.id === r1.id)?.state).toBe('finished');
    expect(h.notices().map(n => n.state)).toEqual(['needs_you', 'finished']);
    expect(h.feeds.map(f => f.kind)).toEqual(['request-needs-you', 'request-finished']);
  });

  it('keeps worker thread in working when thread state is waiting without user-facing pending request (#514)', () => {
    const h = makeHarness();
    const tracker = h.create();

    const r1 = tracker.onUserMessage({ orchestratorChatId: 'orch', text: 'Controlla il servizio di stampa' })!;
    h.step(500);
    h.setChats([
      chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, state: 'idle', updatedAt: 1_000_500 }),
      chat({ id: 'w1', title: 'Scout', state: 'running', updatedAt: 1_000_500 }),
    ]);
    tracker.onOrchestratorTouchedChat('w1');
    expect(tracker.list().find(r => r.id === r1.id)?.state).toBe('working');

    // Worker hits auto-permitted tool over runtime host -> waiting with pending: 0
    h.step(10);
    const wWaiting = chat({ id: 'w1', title: 'Scout', state: 'waiting', pending: 0, updatedAt: 1_000_510 });
    h.setChats([
      chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, state: 'idle', updatedAt: 1_000_500 }),
      wWaiting,
    ]);
    tracker.onChatUpdated(wWaiting);
    expect(tracker.list().find(r => r.id === r1.id)?.state).toBe('working');
    expect(h.notices()).toHaveLength(0);

    // Worker finishes -> finished once
    h.step(500);
    const wDone = chat({ id: 'w1', title: 'Scout', state: 'idle', lastText: 'Tutto ok', updatedAt: 1_001_010 });
    h.setChats([
      chat({ id: 'orch', title: 'Orchestrator', isOrchestrator: true, state: 'idle', updatedAt: 1_000_500 }),
      wDone,
    ]);
    tracker.onChatUpdated(wDone);
    expect(tracker.list().find(r => r.id === r1.id)?.state).toBe('finished');
    expect(h.notices().map(n => n.state)).toEqual(['finished']);
  });
});
