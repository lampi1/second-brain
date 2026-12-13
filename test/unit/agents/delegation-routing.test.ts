// Unit tests for per-task routing on agent_delegate (#511): taskRoutingOf validation, catalog.resolve taskRouting
// (model override, engine-only level filter and tierModel fallback, no USER_ASKED / ignoreError / price ceiling),
// tasksJson parsing, tree exclude enforcement, and reviewOf author-family refusal.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentCatalogService } from '../../../src/main/agents/catalog';
import { delegationTools } from '../../../src/main/agents/delegation';
import { taskRoutingOf } from '../../../src/main/agents/discovery';
import type { AgentModelChoice, AgentRun } from '../../../src/shared/agents';
import type { ChatSummary, NewChat } from '../../../src/shared/contract';
import { USER_ASKED } from '../../../src/shared/model-presets';
import { DELEGATION_DEFAULTS } from '../../../src/shared/roles';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const tmpDir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-del-routing-')); dirs.push(d); return d; };

const MODELS: AgentModelChoice[] = [
  { engine: 'claude', label: 'Claude', enabled: true, trusted: true, effort: true, defaultModel: true, modelSelectable: true, modelReason: null, source: 'observed',
    models: [{ id: 'claude-sonnet-4-6', name: 'Sonnet 4.6', efforts: ['low', 'medium', 'high'] }], installed: true, authenticated: true },
  { engine: 'codex', label: 'Codex', enabled: true, trusted: true, effort: true, defaultModel: true, modelSelectable: true, modelReason: null, source: 'observed',
    models: [{ id: 'gpt-5.4', name: 'GPT 5.4', efforts: ['medium', 'high'] }], installed: true, authenticated: true },
  { engine: 'cursor', label: 'Cursor', enabled: true, trusted: true, effort: false, defaultModel: true, modelSelectable: true, modelReason: null, source: 'observed',
    models: [{ id: 'composer-1', name: 'Composer 1' }], installed: true, authenticated: true },
  { engine: 'antigravity', label: 'Antigravity', enabled: true, trusted: true, effort: true, defaultModel: true, modelSelectable: true, modelReason: null, source: 'observed',
    models: [{ id: 'claude-opus-4-6', name: 'Opus 4.6' }, { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' }], installed: true, authenticated: true },
];

describe('taskRoutingOf', () => {
  it('accepts valid engine-only, model-only, and combined routing objects', () => {
    expect(taskRoutingOf(undefined, MODELS, 'claude')).toBeUndefined();
    expect(taskRoutingOf({ engine: 'codex' }, MODELS, 'claude')).toEqual({ engine: 'codex' });
    expect(taskRoutingOf({ engine: 'codex', effort: 'high' }, MODELS, 'claude')).toEqual({ engine: 'codex', effort: 'high' });
    expect(taskRoutingOf({ model: 'gpt-5.4' }, MODELS, 'claude')).toEqual({ engine: 'codex', model: 'gpt-5.4' });
    expect(taskRoutingOf({ engine: 'claude', model: 'claude-sonnet-4-6', effort: 'low' }, MODELS, 'claude')).toEqual({ engine: 'claude', model: 'claude-sonnet-4-6', effort: 'low' });
  });

  it('rejects empty, unknown fields, unknown engine, unsupported effort, and unknown model', () => {
    expect(() => taskRoutingOf({}, MODELS, 'claude')).toThrow(/engine or model required/);
    expect(() => taskRoutingOf({ engine: 'codex', extra: 1 }, MODELS, 'claude')).toThrow(/routing:/);
    expect(() => taskRoutingOf({ engine: 'bogus' }, MODELS, 'claude')).toThrow(/routing\.engine/);
    expect(() => taskRoutingOf({ engine: 'cursor', effort: 'high' }, MODELS, 'claude')).toThrow(/does not support effort/);
    expect(() => taskRoutingOf({ engine: 'codex', effort: 'bogus' }, MODELS, 'claude')).toThrow(/routing\.effort/);
    expect(() => taskRoutingOf({ model: 'nope-model' }, MODELS, 'claude')).toThrow(/userModel/);
  });
});

describe('catalog.resolve with taskRouting', () => {
  it('supports model override, engine-only level filter/fallback, and skips USER_ASKED, ignoreError, and price ceiling', () => {
    const dir = tmpDir();
    let sawIgnoreError = false;
    const cat = new AgentCatalogService({
      userData: dir,
      models: () => MODELS,
      tierModel: e => e === 'cursor' ? 'composer-1' : e === 'codex' ? 'gpt-5.4' : 'claude-sonnet-4-6',
      price: m => m === 'gpt-5.4' ? 10 : 2,
      room: (_e, _m, _a, o) => { if (o?.ignoreError) sawIgnoreError = true; return { state: 'ok', why: '', resetsAt: null }; },
    });

    // model override: no USER_ASKED, no ignoreError, no delegator price ceiling
    const r1 = cat.resolve({
      harness: 'claude', cwd: dir, roleId: 'scout',
      taskRouting: { engine: 'codex', model: 'gpt-5.4', effort: 'high' },
      delegator: { role: 'strategist', model: 'claude-sonnet-4-6' },
    } as NewChat);
    expect(r1.request.harness).toBe('codex');
    expect(r1.request.model).toBe('gpt-5.4');
    expect(r1.request.effort).toBe('high');
    expect(r1.presetChoice?.route).not.toContain(USER_ASKED);
    expect(sawIgnoreError).toBe(false);

    // engine-only fallback to tierModel when engine is not in level
    const r2 = cat.resolve({ harness: 'claude', cwd: dir, roleId: 'scout', taskRouting: { engine: 'cursor' } } as NewChat);
    expect(r2.request.harness).toBe('cursor');
    expect(r2.request.model).toBe('composer-1');
  });
});

describe('agent_delegate routing validation and forwarding', () => {
  function harness(o: { parentRouting?: { exclude?: string[] }; authorRun?: Partial<AgentRun>; authorChat?: Partial<ChatSummary> } = {}) {
    const dir = tmpDir();
    const cat = new AgentCatalogService({ userData: dir, models: () => MODELS, tierModel: e => e === 'codex' ? 'gpt-5.4' : 'claude-sonnet-4-6' });
    const created: NewChat[] = [];
    const presetCalls: unknown[] = [];
    const parent = {
      id: 'strat', title: 'Plan', harness: 'claude', cwd: dir, state: 'running', isOrchestrator: false,
      agent: { id: 'strategist', source: 'catalog', version: 1, revision: 1 },
      run: { runId: 'r-strat', chatId: 'strat' },
      ...(o.parentRouting ? { routing: o.parentRouting } : {}),
    } as unknown as ChatSummary;
    const childImpl = {
      id: 'impl1', title: 'Impl', harness: 'claude', model: 'claude-sonnet-4-6', cwd: dir, parentId: 'strat', state: 'idle', isOrchestrator: false,
      agent: { id: 'artisan', source: 'catalog', version: 1, revision: 1 },
      run: { runId: 'r-impl', chatId: 'impl1', ...o.authorRun },
      ...o.authorChat,
    } as unknown as ChatSummary;
    const runs: AgentRun[] = [{ runId: 'r-impl', chatId: 'impl1', agentId: 'artisan', version: 1, goal: '', startedBy: 'orchestrator', startedAt: 1, model: 'claude-sonnet-4-6', ...o.authorRun } as AgentRun];
    const tools = delegationTools({
      chats: {
        list: () => [parent, childImpl],
        create: async req => { created.push(req); return { id: 'kid-new', title: req.title ?? '', harness: req.harness, model: req.model ?? null, cwd: req.cwd, state: 'idle' } as unknown as ChatSummary; },
        agentPolicy: () => null,
        reportDelegation: () => ({ parentId: 'strat', delivered: true }),
        limitNotice: () => {},
        send: async () => {},
        ladderAsk: () => ({ asked: 'q1' }),
        ladderReply: async () => ({ answered: 'q1', askUser: false }),
      },
      roles: () => cat.list(),
      settings: () => DELEGATION_DEFAULTS,
      engineRefusal: () => null,
      label: 'Delegated',
      runs: () => runs,
      presetChoice: (roleId, ask, delegator, opts) => { presetCalls.push(opts); return cat.presetChoice(roleId, ask, delegator, opts); },
    });
    const delegate = tools.find(t => t.name === 'agent_delegate')!;
    const call = (args: Record<string, unknown>) => delegate.run(args, { params: { chatId: 'strat' } } as never);
    return { call, created, presetCalls };
  }

  const contract = { goal: 'Check diff', doneWhen: ['Report findings'] };

  it('forwards valid routing via tasks and tasksJson to presetChoice and chats.create', async () => {
    const h = harness();
    await h.call({ tasks: [{ role: 'scout', title: 'Scout · codex', contract, routing: { engine: 'codex', model: 'gpt-5.4' } }] });
    expect(h.presetCalls.at(-1)).toMatchObject({ taskRouting: { engine: 'codex', model: 'gpt-5.4' } });
    expect(h.created.at(-1)).toMatchObject({ taskRouting: { engine: 'codex', model: 'gpt-5.4' }, harness: 'codex' });

    await h.call({ tasksJson: JSON.stringify([{ role: 'scout', title: 'Scout · cursor', contract, routing: { engine: 'cursor' } }]) });
    expect(h.created.at(-1)).toMatchObject({ taskRouting: { engine: 'cursor' }, harness: 'cursor' });
  });

  it('refuses invalid routing and routing.engine excluded by the work tree', async () => {
    const h = harness({ parentRouting: { exclude: ['codex'] } });
    await expect(h.call({ tasks: [{ role: 'scout', title: 'Scout · bad', contract, routing: { model: 'unknown' } }] })).rejects.toThrow(/userModel/);
    await expect(h.call({ tasks: [{ role: 'scout', title: 'Scout · excl', contract, routing: { engine: 'codex' } }] })).rejects.toThrow(/excluded for this work tree/);
  });

  it('refuses routing targeting the same model family on reviewOf (model or single-family engine)', async () => {
    const h = harness();
    await expect(h.call({
      tasks: [{ role: 'sentinel', title: 'Rev · same model', contract, reviewOf: 'r-impl', routing: { engine: 'antigravity', model: 'claude-opus-4-6' } }],
    })).rejects.toThrow(/same model family/);
    await expect(h.call({
      tasks: [{ role: 'sentinel', title: 'Rev · same engine', contract, reviewOf: 'r-impl', routing: { engine: 'claude' } }],
    })).rejects.toThrow(/same model family/);

    // multi-family engine without model or different family model is allowed
    await h.call({
      tasks: [{ role: 'sentinel', title: 'Rev · codex', contract, reviewOf: 'r-impl', routing: { engine: 'codex' } }],
    });
    expect(h.created.at(-1)).toMatchObject({ harness: 'codex', reviewOf: 'r-impl' });
  });

  it('refuses the whole multi-task call before creating sibling chats when reviewOf or exclude leaves no usable candidate', async () => {
    // Antigravity only has claude-opus-4-6 here, while r-impl was written by claude
    const sameFamModels: AgentModelChoice[] = [
      MODELS[0]!,
      { ...MODELS[3]!, models: [{ id: 'claude-opus-4-6', name: 'Opus 4.6' }] },
    ];
    const dir = tmpDir();
    const cat = new AgentCatalogService({ userData: dir, models: () => sameFamModels, tierModel: () => 'claude-sonnet-4-6' });
    const created: NewChat[] = [];
    const parent = {
      id: 'strat', title: 'Plan', harness: 'claude', cwd: dir, state: 'running', isOrchestrator: false,
      agent: { id: 'strategist', source: 'catalog', version: 1, revision: 1 },
      run: { runId: 'r-strat', chatId: 'strat' },
    } as unknown as ChatSummary;
    const childImpl = {
      id: 'impl1', title: 'Impl', harness: 'claude', model: 'claude-sonnet-4-6', cwd: dir, parentId: 'strat', state: 'idle', isOrchestrator: false,
      agent: { id: 'artisan', source: 'catalog', version: 1, revision: 1 },
      run: { runId: 'r-impl', chatId: 'impl1', model: 'claude-sonnet-4-6' },
    } as unknown as ChatSummary;
    const runs: AgentRun[] = [{ runId: 'r-impl', chatId: 'impl1', agentId: 'artisan', version: 1, goal: '', startedBy: 'orchestrator', startedAt: 1, model: 'claude-sonnet-4-6' } as AgentRun];
    const delegate = delegationTools({
      chats: {
        list: () => [parent, childImpl],
        create: async req => { created.push(req); return { id: 'kid', title: req.title ?? '', harness: req.harness, model: req.model ?? null, cwd: req.cwd, state: 'idle' } as unknown as ChatSummary; },
        agentPolicy: () => null,
        reportDelegation: () => ({ parentId: 'strat', delivered: true }),
        limitNotice: () => {},
        send: async () => {},
        ladderAsk: () => ({ asked: 'q1' }),
        ladderReply: async () => ({ answered: 'q1', askUser: false }),
      },
      roles: () => cat.list(),
      settings: () => DELEGATION_DEFAULTS,
      engineRefusal: () => null,
      label: 'Delegated',
      runs: () => runs,
      presetChoice: (roleId, ask, delegator, opts) => cat.presetChoice(roleId, ask, delegator, opts),
    }).find(t => t.name === 'agent_delegate')!;

    await expect(delegate.run({
      tasks: [
        { role: 'scout', title: 'Scout · ok', contract },
        { role: 'sentinel', title: 'Rev · no cross-family', contract, reviewOf: 'r-impl', routing: { engine: 'antigravity' } },
      ],
    }, { params: { chatId: 'strat' } } as never)).rejects.toThrow(/another family|other family|same or unverified/i);
    expect(created).toHaveLength(0);

    await expect(delegate.run({
      tasks: [
        { role: 'scout', title: 'Scout · ok', contract },
        { role: 'sentinel', title: 'Rev · no cross-family card', contract, reviewOf: 'r-impl' },
      ],
    }, { params: { chatId: 'strat' } } as never)).rejects.toThrow(/another family|other family|same or unverified/i);
    expect(created).toHaveLength(0);

    // treeExclude excluding the only available engine refuses the whole batch before starting tasks[0]
    (parent as unknown as { routing?: { exclude?: string[] } }).routing = { exclude: ['claude', 'antigravity'] };
    await expect(delegate.run({
      tasks: [
        { role: 'scout', title: 'Scout · blocked by tree', contract },
        { role: 'artisan', title: 'Artisan · ok if alone', contract },
      ],
    }, { params: { chatId: 'strat' } } as never)).rejects.toThrow(/excluded for this work tree/i);
    expect(created).toHaveLength(0);
  });

  it('uses per-step routing fallback in agent_delegate and overrides/inherits in agent_assign_task', async () => {
    const dir = tmpDir();
    const cat = new AgentCatalogService({ userData: dir, models: () => MODELS, tierModel: e => e === 'codex' ? 'gpt-5.4' : 'claude-sonnet-4-6' });
    const created: NewChat[] = [];
    const assignedCalls: unknown[] = [];
    const elsewhereCalls: unknown[] = [];
    const plan = {
      phase: 'running' as const, at: 1, clarified: [],
      steps: [
        { id: 's1', title: 'Step codex', role: 'artisan' as const, state: 'todo' as const, routing: { engine: 'codex', model: 'gpt-5.4', effort: 'high' as const } },
        { id: 's2', title: 'Step claude', role: 'artisan' as const, state: 'todo' as const, routing: { engine: 'claude', model: 'claude-sonnet-4-6', effort: 'low' as const } },
      ],
    };
    const parent = {
      id: 'strat', title: 'Plan', harness: 'claude', cwd: dir, state: 'running', isOrchestrator: false,
      agent: { id: 'strategist', source: 'catalog', version: 1, revision: 1 },
      run: { runId: 'r-strat', chatId: 'strat' },
      plan,
    } as unknown as ChatSummary;
    const claudeChild = {
      id: 'child-art', title: 'Artisan', harness: 'claude', model: 'claude-sonnet-4-6', effort: 'high', cwd: dir, parentId: 'strat', state: 'idle', isOrchestrator: false,
      agent: { id: 'artisan', source: 'catalog', version: 1, revision: 1 },
      delegation: { role: 'artisan', goal: 'old', doneWhen: ['ok'], at: 1 },
      run: { runId: 'r-art', chatId: 'child-art', taskVersion: 1 },
    } as unknown as ChatSummary;
    const tools = delegationTools({
      chats: {
        list: () => [parent, claudeChild],
        create: async req => { created.push(req); return { id: 'kid-step', title: req.title ?? '', harness: req.harness, model: req.model ?? null, cwd: req.cwd, state: 'idle' } as unknown as ChatSummary; },
        assignTask: async (_id, _prompt, opts) => { assignedCalls.push(opts); },
        assignElsewhere: async (_id, _prompt, opts, dest) => { elsewhereCalls.push({ opts, dest }); return { id: 'linked-codex', cwd: dir, harness: dest.on?.harness ?? 'codex' } as unknown as ChatSummary; },
        planOf: () => plan,
        planDelegated: () => {},
        userEvents: () => ({ latestSeq: 0, acknowledgedSeq: 0, events: [] }),
        agentPolicy: () => null,
        reportDelegation: () => ({ parentId: 'strat', delivered: true }),
        limitNotice: () => {},
        send: async () => {},
        ladderAsk: () => ({ asked: 'q1' }),
        ladderReply: async () => ({ answered: 'q1', askUser: false }),
      },
      roles: () => cat.list(),
      settings: () => DELEGATION_DEFAULTS,
      engineRefusal: () => null,
      label: 'Delegated',
      runs: () => [],
      presetChoice: (roleId, ask, delegator, opts) => cat.presetChoice(roleId, ask, delegator, opts),
    });
    const del = tools.find(t => t.name === 'agent_delegate')!;
    const assign = tools.find(t => t.name === 'agent_assign_task')!;

    // agent_delegate picks step 1's routing when t.routing is omitted, and rejects conflicting caller t.routing
    await del.run({
      tasks: [
        { role: 'artisan', title: 'Step 1 · inherited', step: 1, contract },
        { role: 'artisan', title: 'Step 2 · matching', step: 2, routing: { engine: 'claude', model: 'claude-sonnet-4-6', effort: 'low' }, contract },
      ],
    }, { params: { chatId: 'strat' } } as never);
    expect(created[0]).toMatchObject({ harness: 'codex', taskRouting: { engine: 'codex', model: 'gpt-5.4', effort: 'high' } });
    expect(created[1]).toMatchObject({ harness: 'claude', taskRouting: { engine: 'claude', model: 'claude-sonnet-4-6', effort: 'low' } });

    await expect(del.run({
      tasks: [{ role: 'artisan', title: 'Step 2 · conflict', step: 2, routing: { engine: 'codex', model: 'gpt-5.4' }, contract }],
    }, { params: { chatId: 'strat' } } as never)).rejects.toThrow(/conflicts with the user-selected override/);

    // agent_assign_task: rejects conflicting a.routing, and applies user's step 2 override when a.routing is omitted
    await expect(assign.run({ chatId: 'child-art', roleId: 'artisan', mode: 'continue', step: 2, routing: { engine: 'codex', model: 'gpt-5.4' }, contract }, { params: { chatId: 'strat' } } as never))
      .rejects.toThrow(/conflicts with the user-selected override/);

    await assign.run({ chatId: 'child-art', roleId: 'artisan', mode: 'continue', step: 2, contract }, { params: { chatId: 'strat' } } as never);
    expect(assignedCalls.at(-1)).toMatchObject({ preset: { switchTo: { model: 'claude-sonnet-4-6', effort: 'low' } } });

    // agent_assign_task: cross-engine step moves to linked chat via assignElsewhere (`on`)
    await assign.run({ chatId: 'child-art', roleId: 'artisan', mode: 'continue', step: 1, contract }, { params: { chatId: 'strat' } } as never);
    expect(elsewhereCalls.at(-1)).toMatchObject({ dest: { on: { harness: 'codex', model: 'gpt-5.4', effort: 'high' } } });
  });
});
