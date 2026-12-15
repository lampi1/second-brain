// Unit tests for Opzione 1 backend/shared functionality: shared/chat-unread.ts (chatFinishedAt, isChatUnread),
// ChatManager.markSeen persistence across restarts and superseding on a new finished turn/report, and
// OrchestratorWake.takeHeldForCatchUp / restoreHeldFromCatchUp + createCatchUp (orchestrator:catchUp).
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { catchUpAttention, chatFinishedAt, isChatUnread } from '../../../src/shared/chat-unread';
import type { ChatSummary, HeldNewsItem } from '../../../src/shared/contract';
import { ChatManager } from '../../../src/main/chats/manager';
import { plainOwner } from '../../../src/main/agents/catalog';
import { OrchestratorWake } from '../../../src/main/chats/orchestrator-wake';
import { createCatchUp } from '../../../src/main/wiring-shared';
import type { HarnessSession, SessionSink } from '../../../src/main/chats/session';

const dirs: string[] = [], managers: ChatManager[] = [];
afterEach(async () => {
  for (const m of managers.splice(0)) await m.shutdown();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const tmpDir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-unread-')); dirs.push(d); return d; };
const chat = (id: string, o: Partial<ChatSummary> = {}): ChatSummary => ({
  id, harness: 'claude', origin: 'app', title: `Chat ${id}`, cwd: 'C:\\repo', sessionId: null, model: null, effort: null, permissionMode: null,
  state: 'idle', costUsd: 0, pending: 0, isOrchestrator: false, lastText: '', updatedAt: 100, browserTabIds: [], ...o,
});

describe('chatFinishedAt and isChatUnread', () => {
  it('detects finished turns and reports, ignores interrupted/busy/Orchestrator, and clears once seenAt catches up', () => {
    expect(isChatUnread(chat('o', { isOrchestrator: true, lastResult: { at: 500, isError: false } }))).toBe(false);
    expect(isChatUnread(chat('busy', { state: 'running', lastResult: { at: 500, isError: false } }))).toBe(false);
    expect(isChatUnread(chat('cut', { lastResult: { at: 500, isError: true, interrupted: true } }))).toBe(false);
    const done = chat('w', { lastResult: { at: 500, isError: false } });
    expect(chatFinishedAt(done)).toBe(500);
    expect(isChatUnread(done)).toBe(true);
    expect(isChatUnread({ ...done, seenAt: 500 })).toBe(false);
    expect(isChatUnread({ ...done, seenAt: 500, delegation: { role: 'artisan', goal: 'x', doneWhen: ['ok'], at: 1, result: { outcome: 'done', summary: 'ok', at: 600, doneWhen: [] } } })).toBe(true);
  });
});

describe('catchUpAttention', () => {
  const held = (id: string | null, kind: HeldNewsItem['kind']): HeldNewsItem => ({
    orchestratorId: 'orch',
    chatId: id,
    title: id ?? 'Thread',
    kind,
    at: 100,
    why: 'quiet',
  });

  it('excludes started events, delegated child chats, closed chats, and deduplicates by chatId', () => {
    const chats: Record<string, ChatSummary> = {
      root1: chat('root1', { lastResult: { at: 500, isError: false } }),
      root2: chat('root2', { lastResult: { at: 500, isError: false } }),
      rootSeen: chat('rootSeen', { lastResult: { at: 500, isError: false }, seenAt: 500 }),
      rootClosed: chat('rootClosed', { closedAt: 600, lastResult: { at: 500, isError: false } }),
      child1: chat('child1', { parentId: 'root1', lastResult: { at: 500, isError: false } }),
      child2: chat('child2', { parentId: 'root2', lastResult: { at: 500, isError: false } }),
    };

    const items: HeldNewsItem[] = [
      held('root1', 'started'),
      held('root1', 'done'),
      held('root1', 'mail'),
      held('child1', 'done'),
      held('child2', 'started'),
      held(null, 'stalled'),
      held(null, 'mail'),
    ];

    // held: root1 (deduped, started skipped) + 2 null-chatId items (stalled + mail); child1 skipped -> 3
    // unread: root2 only (root1 already in held, rootSeen seen, rootClosed closed, child1/child2 have parentId) -> 1
    expect(catchUpAttention(items, chats)).toEqual({ held: 3, unread: 1, total: 4 });
    expect(catchUpAttention(items, Object.values(chats))).toEqual({ held: 3, unread: 1, total: 4 });
  });

  it('counts unread root chat when its only held event was started', () => {
    const chats = {
      root1: chat('root1', { lastResult: { at: 500, isError: false } }),
    };
    expect(catchUpAttention([held('root1', 'started')], chats)).toEqual({ held: 0, unread: 1, total: 1 });
  });
});

describe('ChatManager.markSeen persistence and superseding', () => {
  const makeManager = (dir: string, turns: number[]) => {
    const m = new ChatManager({
      userData: dir,
      emitter: { emit() {} },
      coldEveryMs: 0,
      runEveryMs: 0,
      env: { CLAUDE_CONFIG_DIR: path.join(dir, 'home') },
      sessionFactory: (_h, _o, s: SessionSink) => {
        let state = 'idle';
        return {
          harness: 'claude', sessionId: null, pid: null, root: null, alive: true,
          get busy() { return state === 'running'; },
          start() { s.changed({ state: 'idle' }); },
          send() {
            const at = turns.shift() ?? Date.now();
            state = 'running'; s.changed({ state: 'running' });
            s.item({ kind: 'assistant', id: `a-${at}`, at, text: 'Completato' }, false);
            s.item({ kind: 'result', id: `r-${at}`, at, isError: false, costUsd: 0, durationMs: 1, turns: 1 }, false);
            state = 'idle'; s.changed({ state: 'idle' });
          },
          close: async () => { state = 'closed'; s.changed({ state: 'closed' }); s.exit({ code: 0, error: null }); },
          killNow() {}, interrupt: async () => {}, answer: () => false,
          rename: async () => {}, setModel: async () => {}, setEffort: async () => {}, setPermissionMode: async () => {},
          contextUsage: async () => null, usage: async () => null,
        } as unknown as HarnessSession;
      },
    });
    managers.push(m);
    return m;
  };

  it('persists seenAt across reload and clears it when a later finished turn lands', async () => {
    const dir = tmpDir();
    const t1 = Date.now() - 5_000, t2 = Date.now() + 10_000;
    const m1 = makeManager(dir, [t1, t2]);
    const worker = await m1.create({ harness: 'claude', cwd: dir, title: 'Artisan · fix' }, 'agent',
      { owner: { ...plainOwner('claude', null), source: 'catalog', id: 'artisan', version: 1 }, instructions: 'Fix.', policy: null });
    await m1.send(worker.id, 'Fai la modifica');
    expect(isChatUnread(m1.list().find(c => c.id === worker.id)!)).toBe(true);

    const marked = m1.markSeen(worker.id);
    expect(marked.seenAt).toBeGreaterThanOrEqual(t1);
    expect(isChatUnread(marked)).toBe(false);
    await m1.shutdown();

    const m2 = makeManager(dir, [t2]);
    const restored = m2.list().find(c => c.id === worker.id)!;
    expect(restored.seenAt).toBe(marked.seenAt);
    expect(isChatUnread(restored)).toBe(false);

    // a newer finished turn clears old seenAt so the agent is unread again
    await m2.send(worker.id, 'Secondo turno');
    const afterSecondTurn = m2.list().find(c => c.id === worker.id)!;
    expect(afterSecondTurn.seenAt).toBeUndefined();
    expect(isChatUnread(afterSecondTurn)).toBe(true);
  });
});

describe('OrchestratorWake catch-up and createCatchUp', () => {
  it('pops held wake events, ticks mail, sends prompt, and restores held events on send failure', async () => {
    const orch = chat('orch', { isOrchestrator: true, title: 'Orchestrator', state: 'waiting', pending: 1 });
    const worker = chat('w1', { title: 'Scout · ricerca', state: 'running' });
    const unread = chat('u1', { title: 'Artisan · fix', lastResult: { at: 2000, isError: false } });
    const seen = chat('s1', { title: 'Scout · seen', lastResult: { at: 2000, isError: false }, seenAt: 2000 });
    const closedUnread = chat('c1', { title: 'Artisan · closed', closedAt: 2100, lastResult: { at: 2000, isError: false } });
    const allChats = [orch, worker, unread, seen, closedUnread];
    const wake = new OrchestratorWake({
      list: () => allChats,
      enabled: () => true,
      send: async () => {},
      now: () => 2000,
    });
    wake.observe('chat:updated', orch);
    wake.observe('chat:updated', worker);
    wake.observe('chat:updated', { ...worker, state: 'idle', lastResult: { at: 2000, isError: false }, lastText: 'Trovato bug.' });
    expect(wake.queued()).toHaveLength(1);

    let sendFail = true;
    const sent: { id: string; text: string }[] = [];
    const tickMail = vi.fn(async () => {});
    const markSeen = vi.fn((id: string) => allChats.find(c => c.id === id)!);
    const catchUp = createCatchUp(
      {
        list: () => allChats,
        send: async (id, text) => { if (sendFail) throw new Error('busy'); sent.push({ id, text }); },
        markSeen,
      },
      wake,
      tickMail,
    );

    await expect(catchUp()).rejects.toThrow('busy');
    expect(wake.queued()).toHaveLength(1); // restored cleanly on failure
    expect(tickMail).not.toHaveBeenCalled();
    expect(markSeen).not.toHaveBeenCalled();

    sendFail = false;
    const res = await catchUp();
    expect(res).toEqual({ chatId: 'orch', flushed: 1 });
    expect(wake.queued()).toHaveLength(0);
    expect(tickMail).toHaveBeenCalledTimes(1);
    expect(markSeen).toHaveBeenCalledTimes(1);
    expect(markSeen).toHaveBeenCalledWith('u1');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.id).toBe('orch');
    expect(sent[0]!.text).toContain('«Aggiornami»');
    expect(sent[0]!.text).toContain('Scout · ricerca');
  });

  it('includes unread root chats predating last digest in the prompt, deduplicates held events, and marks seen only after send succeeds', async () => {
    const orch = chat('orch', { isOrchestrator: true, title: 'Orchestrator', state: 'waiting', pending: 1 });
    const heldUnread = chat('h1', { title: 'Scout · held', state: 'running' });
    const oldUnread = chat('u-old', {
      title: 'Artisan · old digest',
      lastResult: { at: 500, isError: false },
      lastText: 'Fix completato prima del digest.',
    });
    const childUnread = chat('c-unread', {
      parentId: 'u-old',
      title: 'Child · unread',
      lastResult: { at: 500, isError: false },
    });
    const allChats = [orch, heldUnread, oldUnread, childUnread];
    const wake = new OrchestratorWake({
      list: () => allChats,
      enabled: () => true,
      send: async () => {},
      now: () => 2000,
    });
    wake.observe('chat:updated', orch);
    wake.observe('chat:updated', heldUnread);
    const heldDone = { ...heldUnread, state: 'idle' as const, lastResult: { at: 2000, isError: false }, lastText: 'Held done.' };
    allChats[1] = heldDone;
    wake.observe('chat:updated', heldDone);

    let sendFail = true;
    const sent: string[] = [];
    const markSeen = vi.fn((id: string) => allChats.find(c => c.id === id)!);
    const catchUp = createCatchUp(
      {
        list: () => allChats,
        send: async (_id, text) => { if (sendFail) throw new Error('busy'); sent.push(text); },
        markSeen,
      },
      wake,
    );

    await expect(catchUp()).rejects.toThrow('busy');
    expect(markSeen).not.toHaveBeenCalled();

    sendFail = false;
    const res = await catchUp();
    expect(res).toEqual({ chatId: 'orch', flushed: 1 });
    expect(sent).toHaveLength(1);
    const [prompt] = sent;
    expect(prompt).toContain('Novità in coda incluse ora:');
    expect(prompt).toContain('Scout · held');
    expect(prompt).toContain('Chat non lette incluse ora:');
    expect(prompt).toContain('Artisan · old digest');
    expect(prompt).toContain('Fix completato prima del digest.');
    // heldUnread must not be duplicated in the unread section; childUnread must be excluded
    const unreadSection = prompt!.split('Chat non lette incluse ora:')[1]!;
    expect(unreadSection).not.toContain('Scout · held');
    expect(unreadSection).not.toContain('Child · unread');
    expect(markSeen).toHaveBeenCalledWith('h1');
    expect(markSeen).toHaveBeenCalledWith('u-old');
    expect(markSeen).toHaveBeenCalledWith('c-unread');
  });

  it('snapshots unread chats before send and skips chats that finish or advance chatFinishedAt while send is in flight', async () => {
    const orch = chat('orch', { isOrchestrator: true, title: 'Orchestrator', state: 'waiting', pending: 1 });
    const unchangedRoot = chat('unchanged-root', { title: 'Artisan · unchanged', lastResult: { at: 500, isError: false } });
    const unchangedChild = chat('unchanged-child', { parentId: 'unchanged-root', title: 'Scout · child', lastResult: { at: 500, isError: false } });
    const advancedChat = chat('advanced', { title: 'Artisan · advanced', lastResult: { at: 500, isError: false } });
    const inFlightChat = chat('in-flight', { title: 'Scout · running', state: 'running' });

    const allChats = [orch, unchangedRoot, unchangedChild, advancedChat, inFlightChat];
    const wake = new OrchestratorWake({
      list: () => allChats,
      enabled: () => true,
      send: async () => {},
      now: () => 2000,
    });

    let resolveSend!: () => void;
    const sendPromise = new Promise<void>(resolve => { resolveSend = resolve; });
    const markSeen = vi.fn((id: string) => allChats.find(c => c.id === id)!);
    const catchUp = createCatchUp(
      {
        list: () => allChats,
        send: () => sendPromise,
        markSeen,
      },
      wake,
    );

    const pending = catchUp();
    await Promise.resolve();
    expect(markSeen).not.toHaveBeenCalled();

    // Mutate state while chats.send is in flight:
    // 1. in-flight finishes -> was not in pre-send snapshot
    allChats[4] = { ...inFlightChat, state: 'idle', lastResult: { at: 2500, isError: false } };
    // 2. advanced finishes a newer turn -> chatFinishedAt changed since snapshot
    allChats[3] = { ...advancedChat, lastResult: { at: 3000, isError: false } };

    resolveSend();
    await pending;

    expect(markSeen).toHaveBeenCalledTimes(2);
    expect(markSeen).toHaveBeenCalledWith('unchanged-root');
    expect(markSeen).toHaveBeenCalledWith('unchanged-child');
    expect(markSeen).not.toHaveBeenCalledWith('advanced');
    expect(markSeen).not.toHaveBeenCalledWith('in-flight');
  });
});
