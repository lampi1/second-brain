// A busy chat refuses agent_assign_task (manager-work.ts assignRefused); the chat that asked is written to by the app,
// once, when the busy one goes idle (notifyAssignWaiters, called from applyPatch), so its next step never stops silently
// (2026-11-30). Skipped when the waiter is closed or its run has ended; kept and retried while the chat is still busy at idle.
// A real ChatManager with fake engines, as in ladder.test.ts; time is the test's (fake timers).
import { afterEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ChatManager } from '../../../src/main/chats/manager';
import type { HarnessSession, SessionSink } from '../../../src/main/chats/session';
import { closeAppDbs } from '../../../src/main/app-db';
import { isWorkRole, ROLE_DEFAULTS } from '../../../src/shared/roles';

const roots: string[] = [], managers: ChatManager[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const m of managers.splice(0)) await m.shutdown();
  closeAppDbs();
  for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
const tmp = (): string => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'sb-waiters-'))); roots.push(d); return d; };
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise<void>(r => setImmediate(r)); };

async function team() {
  const dir = tmp(), cwd = tmp(), sent = new Map<string, string[]>(), sinks = new Map<string, SessionSink>();
  const m = new ChatManager({ userData: dir, emitter: { emit: () => {} } as never, coldEveryMs: 0, runEveryMs: 0,
    resolveAgent: ((req: { harness: string; roleId?: string }) => req.roleId && isWorkRole(req.roleId)
      ? { request: req, owner: { id: req.roleId, name: ROLE_DEFAULTS[req.roleId].name, purpose: '', engine: 'claude', model: null, revision: 1, source: 'catalog', version: 1 }, instructions: '', policy: null }
      : { request: req, owner: { id: 'plain', name: 'Chat', purpose: '', engine: req.harness, model: null, revision: 0, source: 'plain' }, instructions: '', policy: null }) as never,
    sessionFactory: (_h, o, s: SessionSink) => {
      sinks.set(o.chatId, s);
      return {
        harness: 'claude', sessionId: null, pid: null, root: null, alive: true, busy: false,
        start() { if (!o.sessionId) s.changed({ sessionId: crypto.randomUUID() }); s.changed({ state: 'idle' }); },
        send(text: string) { sent.set(o.chatId, [...(sent.get(o.chatId) ?? []), text]); },
        close: async () => { s.changed({ state: 'closed' }); s.exit({ code: 0, error: null }); }, killNow() {}, interrupt: async () => {},
        answer: () => true, rename: async () => {}, setModel: async () => {}, setEffort: async () => {}, setPermissionMode: async () => {}, contextUsage: async () => null, usage: async () => null,
      } as unknown as HarnessSession;
    } });
  managers.push(m);
  await m.create({ harness: 'claude', cwd, orchestrator: true });
  const strategist = await m.create({ harness: 'claude', cwd, title: 'Ordini', roleId: 'strategist' } as never, 'agent');
  const worker = await m.create({ harness: 'claude', cwd, parentId: strategist.id, title: 'Ordini · Log', delegation: { role: 'scout', goal: 'Leggi i log', doneWhen: ['fatto'], at: Date.now() } } as never, 'agent');
  sinks.get(worker.id)!.changed({ state: 'running' });
  const rec = (id: string) => (m as unknown as { chats: Map<string, { s: Record<string, unknown> & { run?: { endedAt?: number } }; assignWaiters?: Set<string>; assignWaitTimer?: unknown }> }).chats.get(id)!;
  const refuse = () => m.assignTask(worker.id, 'Leggi anche il log di ieri', { source: { kind: 'chat', chatId: strategist.id } });
  const told = () => (sent.get(strategist.id) ?? []).filter(t => t.includes('ha finito il lavoro e ora è libera'));
  return { m, s: strategist, k: worker, sinks, rec, refuse, told };
}

describe('assignment refused because the chat is busy', () => {
  it('the refusal says the app will write, and the asking chat is told once when the busy one goes idle', async () => {
    const { s, k, sinks, rec, refuse, told } = await team();
    await expect(refuse()).rejects.toThrow(/The app will write to you when this chat is free/);
    await expect(refuse()).rejects.toThrow(/agent_wake_later/);
    expect([...rec(k.id).assignWaiters!]).toEqual([s.id]);
    expect(told()).toEqual([]);
    sinks.get(k.id)!.changed({ state: 'idle' });
    await flush();
    expect(told()).toHaveLength(1);
    expect(told()[0]).toContain(`(${k.id})`);
    expect(told()[0]).toContain('agent_assign_task');
    expect(rec(k.id).assignWaiters).toBeUndefined();
    // idle again later: nobody is waiting any more, nothing more is sent
    sinks.get(k.id)!.changed({ state: 'running' });
    sinks.get(k.id)!.changed({ state: 'idle' });
    await flush();
    expect(told()).toHaveLength(1);
  });

  it('a waiter that was closed, or whose run has ended, is skipped', async () => {
    for (const how of ['closed', 'ended'] as const) {
      const { s, k, sinks, rec, refuse, told } = await team();
      await expect(refuse()).rejects.toThrow();
      if (how === 'closed') rec(s.id).s.closedAt = Date.now(); else rec(s.id).s.run!.endedAt = Date.now();
      sinks.get(k.id)!.changed({ state: 'idle' });
      await flush();
      expect([how, told()]).toEqual([how, []]);
    }
  });

  it('the busy chat itself closed: nobody is told and the waiters are dropped', async () => {
    const { k, sinks, rec, refuse, told } = await team();
    await expect(refuse()).rejects.toThrow();
    rec(k.id).s.closedAt = Date.now();
    sinks.get(k.id)!.changed({ state: 'idle' });
    await flush();
    expect(told()).toEqual([]);
    expect(rec(k.id).assignWaiters).toBeUndefined();
  });

  it('still busy at idle (an open question): the waiters are kept and tried again later', async () => {
    const { s, k, sinks, rec, refuse, told } = await team();
    await expect(refuse()).rejects.toThrow();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const r = rec(k.id) as unknown as { pending: Map<string, unknown> };
    r.pending.set('q1', {});
    sinks.get(k.id)!.changed({ state: 'idle' });
    await flush();
    expect(told()).toEqual([]);
    expect([...rec(k.id).assignWaiters!]).toEqual([s.id]);
    expect(rec(k.id).assignWaitTimer).toBeDefined();
    // the question is gone, the retry finds the chat free
    r.pending.delete('q1');
    await vi.advanceTimersByTimeAsync(15_000);
    await flush();
    expect(told()).toHaveLength(1);
    expect(rec(k.id).assignWaiters).toBeUndefined();
    expect(rec(k.id).assignWaitTimer).toBeUndefined();
  });
});
