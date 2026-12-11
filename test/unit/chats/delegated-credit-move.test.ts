// A credit move (ADR 0354, continueChat sameWorktree) of a delegated child through the real DelegateWorktrees
// (chats/manager.ts prepareDelegation). The contract's classes choose the folder on that path too (ADR 0355, #472): a
// read-only child stays in the shared folder even when place is copy, while a writer keeps the worktree it has. Git is
// the scripted fake from worktree-continuation.test.ts: no process and no checkout.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as ChildProcess from 'node:child_process';
import type { HarnessSession, SessionOptions, SessionSink } from '../../../src/main/chats/session';
import { plainOwner } from '../../../src/main/agents/catalog';
import type { ToolClass } from '../../../src/shared/agents';

const git = vi.hoisted(() => ({ trees: new Map<string, { head: string; branch: string }>(), common: '' }));
vi.mock('node:child_process', async original => ({
  ...await original<typeof ChildProcess>(),
  execFile: (_file: string, args: string[], _options: unknown, done: (error: (Error & { code?: number }) | null, stdout: string) => void) => {
    const at = args.indexOf('-C'), cwd = args[at + 1]!;
    const rest = args.slice(at + 2); while (rest[0] === '-c') rest.splice(0, 2);
    const root = [...git.trees.keys()].filter(r => cwd === r || cwd.startsWith(r + path.sep)).sort((a, b) => b.length - a.length)[0];
    const tree = root ? git.trees.get(root) : undefined;
    const ok = (out = '') => queueMicrotask(() => done(null, out));
    const fail = (code: number) => queueMicrotask(() => done(Object.assign(new Error(`git exit ${code}`), { code }), ''));
    switch (rest[0]) {
      case 'config': fail(1); break;
      case 'rev-parse': if (tree) ok(`${root}\n${git.common}\n${tree.head}\n`); else fail(128); break;
      case 'status': ok(''); break;
      case 'symbolic-ref': ok(`${tree!.branch}\n`); break;
      case 'merge-base': ok(); break;
      case 'worktree': git.trees.set(rest[4]!, { branch: rest[3]!, head: rest[5]! }); ok(); break;
      default: fail(129);
    }
    return { stdin: null };
  },
}));

const { ChatManager } = await import('../../../src/main/chats/manager');
const { DelegateWorktrees } = await import('../../../src/main/agents/worktrees');

const roots: string[] = [];
const managers: InstanceType<typeof ChatManager>[] = [];
afterEach(async () => {
  git.trees.clear();
  for (const m of managers.splice(0)) await m.shutdown();
  for (const d of roots.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const HEAD = 'a'.repeat(40);

function world() {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-credit-ud-'));
  const repo = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'sb-credit-repo-')));
  roots.push(userData, repo);
  git.common = path.join(repo, '.git');
  git.trees.set(repo, { head: HEAD, branch: 'main' });
  const worktrees = new DelegateWorktrees(path.join(userData, 'worktrees.json'));
  const m = new ChatManager({
    userData,
    emitter: { emit() {} },
    coldEveryMs: 0,
    engineOn: () => true,
    codeMode: () => true,
    mcpUrlFor: (id: string) => `http://127.0.0.1:4000/mcp/chat/${id}`,
    env: { CLAUDE_CONFIG_DIR: path.join(userData, 'home') },
    prepareDelegation: worktrees.prepare,
    sessionFactory: (_harness, o: SessionOptions, s: SessionSink) => ({
      harness: _harness, sessionId: null, pid: null, root: null, alive: true, busy: false,
      start() { s.changed({ state: 'idle' }); },
      send() {},
      close: async () => { s.changed({ state: 'closed' }); s.exit({ code: 0, error: null }); },
      killNow() {},
      interrupt: async () => {},
      answer: () => true,
      rename: async () => {},
      setModel: async () => {},
      setEffort: async () => {},
      setPermissionMode: async () => {},
      contextUsage: async () => null,
      usage: async () => null,
      toolContext: () => ({ files: [], inline: null, cwd: o.cwd, env: {} }),
    }) as unknown as HarnessSession,
  });
  managers.push(m);
  return { m, repo, worktrees };
}

async function child(tools: ToolClass[]) {
  const w = world();
  const parent = await w.m.create({ harness: 'claude', cwd: w.repo, prompt: 'parent' }, 'user');
  const first = await w.m.create({
    harness: 'claude', cwd: w.repo, place: 'copy', parentId: parent.id, prompt: 'child',
    delegation: { role: 'scout', goal: 'g', doneWhen: ['ok'], at: 1, tools },
  }, 'agent', { owner: { ...plainOwner('claude', null), id: 'scout' }, instructions: 'Scout.', policy: null });
  return { ...w, first };
}

describe('a credit move keeps the folder the contract chose (ADR 0354, ADR 0355)', () => {
  it('a read-only child with no role policy continues in the shared folder', async () => {
    const { m, repo, worktrees, first } = await child(['read', 'shell-read', 'web']);
    expect(first.cwd).toBe(repo);
    expect(worktrees.allocatedRoots()).toHaveLength(0);
    const next = await m.continueChat(first.id, { allowStart: false, ask: false, sameWorktree: true, on: { harness: 'codex', model: null, effort: null } });
    expect(next.cwd).toBe(repo);
    expect(worktrees.allocatedRoots()).toHaveLength(0);
  });

  it('a writer child continues in the worktree it already has', async () => {
    const { m, repo, worktrees, first } = await child(['read', 'edit', 'shell']);
    expect(first.cwd).not.toBe(repo);
    expect(worktrees.allocatedRoots()).toHaveLength(1);
    const next = await m.continueChat(first.id, { allowStart: false, ask: false, sameWorktree: true, on: { harness: 'codex', model: null, effort: null } });
    expect(next.cwd).toBe(first.cwd);
    expect(worktrees.allocatedRoots()).toHaveLength(1);
  });
});
