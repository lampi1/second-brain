// Unit tests for cross-family review enforcement (#511): authorOfReview lookup, catalog.resolve excludeAuthor
// (cross-engine matching, threshold pressure, NoEngine on off/allOut, price cap, allowSameFamily), creditMove and
// engineNowOf reviewAuthor forwarding, and app_create_chat allowSameFamily auth + moveToCard exclusion.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentCatalogService, NoEngine } from '../../../src/main/agents/catalog';
import { creditMove } from '../../../src/main/agents/credit-wait';
import { delegationTools } from '../../../src/main/agents/delegation';
import { engineNowOf } from '../../../src/main/agents/engine-now';
import { authorOfReview, chatRoutingConstraints, type ReviewAuthor } from '../../../src/main/agents/one-review';
import { AgentRunStore, readRun } from '../../../src/main/agents/runs';
import { appControlTools } from '../../../src/main/appctl/tools';
import { closeAppDbs } from '../../../src/main/app-db';
import { noteUserAnswered } from '../../../src/main/appctl/user-words';
import { routeChat, type RouteRequest } from '../../../src/main/brain/routing';
import { DELEGATION_DEFAULTS } from '../../../src/shared/roles';
import type { BrainService, BrowserService, ChatService } from '../../../src/main/services';
import type { AgentModelChoice, AgentRun } from '../../../src/shared/agents';
import type { ChatSummary, NewChat } from '../../../src/shared/contract';
import type { Room } from '../../../src/shared/model-levels';

const dirs: string[] = [];
afterEach(() => { closeAppDbs(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const tmpDir = (prefix: string) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); dirs.push(d); return d; };

const engine = (id: string, ids: string[], enabled = true): AgentModelChoice => ({
  engine: id, label: id, enabled, trusted: true, effort: true, defaultModel: true, modelSelectable: true,
  modelReason: null, source: 'observed', models: ids.map(m => ({ id: m, name: m })), installed: true, authenticated: true,
});

function makeCatalog(o: {
  models?: AgentModelChoice[];
  room?: (engine: string, model: string | null) => Room;
  price?: (model: string) => number | null;
} = {}) {
  const dir = tmpDir('sb-review-family-');
  const models = o.models ?? [
    engine('claude', ['claude-sonnet-4-6']),
    engine('antigravity', ['claude-opus-4-6', 'gemini-2.5-pro']),
    engine('codex', ['gpt-5.4']),
  ];
  const cat = new AgentCatalogService({
    userData: dir,
    models: () => models,
    tierModel: e => e === 'claude' ? 'claude-sonnet-4-6' : e === 'codex' ? 'gpt-5.4' : 'gemini-2.5-pro',
    room: o.room ?? (() => ({ state: 'ok', why: '', resetsAt: null })),
    ...(o.price ? { price: o.price } : {}),
  });
  return cat;
}

function setLevels(cat: AgentCatalogService, roleId: string, base: { engine: string; model: string | null }[]) {
  const p = cat.list().profiles.find(x => x.id === roleId)!;
  cat.save({
    instructions: p.instructions, engine: p.engine, model: p.model, tools: p.tools,
    permissionCeiling: p.permissionCeiling, tier: p.tier, tierMax: p.tierMax, launches: p.launches, skills: p.skills,
    levels: { base },
  } as never, roleId);
}

describe('authorOfReview', () => {
  it('resolves engine and model from runs or chat summaries', () => {
    const runs = [{ runId: 'r1', chatId: 'c1', agentId: 'artisan', version: 1, goal: '', startedBy: 'orchestrator', startedAt: 1, model: 'claude-sonnet-4-6' }] as AgentRun[];
    const chats = [{ id: 'c1', harness: 'claude', model: 'claude-opus-4-6' }] as unknown as ChatSummary[];
    expect(authorOfReview('r1', runs, chats)).toEqual({ engine: 'claude', model: 'claude-sonnet-4-6' });

    const chatOnly = [{ id: 'c2', harness: 'codex', agent: { engine: 'codex', model: 'gpt-5.4' }, run: { runId: 'r2', chatId: 'c2' } }] as unknown as ChatSummary[];
    expect(authorOfReview('r2', [], chatOnly)).toEqual({ engine: 'codex', model: 'gpt-5.4' });
    expect(authorOfReview('missing', runs, chats)).toBeNull();
    expect(authorOfReview(undefined, runs, chats)).toBeNull();
  });
});

describe('catalog.resolve with excludeAuthor', () => {
  it('skips same-family models across engines and picks another family', () => {
    const cat = makeCatalog();
    setLevels(cat, 'sentinel', [
      { engine: 'claude', model: 'claude-sonnet-4-6' },
      { engine: 'antigravity', model: 'claude-opus-4-6' },
      { engine: 'codex', model: 'gpt-5.4' },
    ]);
    const res = cat.resolve(
      { harness: 'claude', cwd: os.tmpdir(), roleId: 'sentinel' } as NewChat,
      { excludeAuthor: { engine: 'claude', model: 'claude-sonnet-4-6' } },
    );
    expect(res.request.harness).toBe('codex');
    expect(res.request.model).toBe('gpt-5.4');
    expect(res.presetChoice?.skipped).toEqual([
      expect.objectContaining({ engine: 'claude', kind: 'review' }),
      expect.objectContaining({ engine: 'antigravity', kind: 'review' }),
    ]);
  });

  it('prefers an over-threshold other-family engine over an excluded same-family engine', () => {
    const cat = makeCatalog({
      room: e => e === 'codex' ? { state: 'over', why: '7g al 85%, soglia 80%', resetsAt: null } : { state: 'ok', why: '', resetsAt: null },
    });
    setLevels(cat, 'sentinel', [
      { engine: 'claude', model: 'claude-sonnet-4-6' },
      { engine: 'codex', model: 'gpt-5.4' },
    ]);
    const res = cat.resolve(
      { harness: 'claude', cwd: os.tmpdir(), roleId: 'sentinel' } as NewChat,
      { excludeAuthor: { engine: 'claude', model: 'claude-sonnet-4-6' } },
    );
    expect(res.request.harness).toBe('codex');
    expect(res.request.model).toBe('gpt-5.4');
  });

  it('throws NoEngine when all other-family engines are off or allOut', () => {
    const catOff = makeCatalog({
      models: [engine('claude', ['claude-sonnet-4-6'], true), engine('codex', ['gpt-5.4'], false)],
    });
    setLevels(catOff, 'sentinel', [{ engine: 'claude', model: 'claude-sonnet-4-6' }, { engine: 'codex', model: 'gpt-5.4' }]);
    expect(() => catOff.resolve(
      { harness: 'claude', cwd: os.tmpdir(), roleId: 'sentinel' } as NewChat,
      { excludeAuthor: { engine: 'claude', model: 'claude-sonnet-4-6' } },
    )).toThrowError(NoEngine);

    const catOut = makeCatalog({
      room: e => e === 'codex' ? { state: 'out', why: '5h al 100%', resetsAt: Date.now() + 60_000 } : { state: 'ok', why: '', resetsAt: null },
    });
    setLevels(catOut, 'sentinel', [{ engine: 'claude', model: 'claude-sonnet-4-6' }, { engine: 'codex', model: 'gpt-5.4' }]);
    expect(() => catOut.resolve(
      { harness: 'claude', cwd: os.tmpdir(), roleId: 'sentinel' } as NewChat,
      { excludeAuthor: { engine: 'claude', model: 'claude-sonnet-4-6' } },
    )).toThrowError(/chiedi all’utente/);
  });

  it('does not let delegator price cap pick an excluded same-family model', () => {
    const cat = makeCatalog({
      price: m => m === 'gpt-5.4' ? 10 : m === 'claude-sonnet-4-6' ? 3 : 1,
    });
    setLevels(cat, 'sentinel', [
      { engine: 'claude', model: 'claude-sonnet-4-6' },
      { engine: 'codex', model: 'gpt-5.4' },
    ]);
    const res = cat.resolve(
      { harness: 'claude', cwd: os.tmpdir(), roleId: 'sentinel', delegator: { role: 'strategist', model: 'claude-sonnet-4-6' } } as NewChat,
      { excludeAuthor: { engine: 'claude', model: 'claude-sonnet-4-6' } },
    );
    expect(res.request.harness).toBe('codex');
  });

  it('allows same-family when req.allowSameFamily is true', () => {
    const cat = makeCatalog();
    setLevels(cat, 'sentinel', [{ engine: 'claude', model: 'claude-sonnet-4-6' }, { engine: 'codex', model: 'gpt-5.4' }]);
    const res = cat.resolve(
      { harness: 'claude', cwd: os.tmpdir(), roleId: 'sentinel', allowSameFamily: true } as NewChat,
      { excludeAuthor: { engine: 'claude', model: 'claude-sonnet-4-6' } },
    );
    expect(res.request.harness).toBe('claude');
  });
});

describe('creditMove and engineNowOf reviewAuthor forwarding', () => {
  it('forwards excludeAuthor when c.run.reviewOf is set', () => {
    const author: ReviewAuthor = { engine: 'claude', model: 'claude-sonnet-4-6' };
    const seenCredit: unknown[] = [];
    const reviewChat = {
      id: 'rev1', harness: 'codex', cwd: os.tmpdir(), state: 'idle', isOrchestrator: false,
      agent: { id: 'sentinel', source: 'catalog', version: 1, revision: 1 },
      run: { runId: 'r-rev', chatId: 'rev1', reviewOf: 'r-author' },
      creditWait: { model: 'gpt-5.4', at: 100, why: 'limit', card: 'codex:gpt-5.4' },
    } as unknown as ChatSummary;

    creditMove(reviewChat, () => undefined, {
      reviewAuthor: id => id === 'r-author' ? author : null,
      card: (_role, _ask, o) => {
        seenCredit.push(o.excludeAuthor);
        return { engine: 'antigravity', model: 'gemini-2.5-pro', effort: null };
      },
    });
    expect(seenCredit).toEqual([author]);

    const seenNow: unknown[] = [];
    engineNowOf(reviewChat, {
      ordered: () => true,
      reviewAuthor: id => id === 'r-author' ? author : null,
      cardNow: (_role, _ask, o) => {
        seenNow.push(o.excludeAuthor);
        return { engine: 'antigravity', model: 'gemini-2.5-pro', effort: null };
      },
    });
    expect(seenNow).toEqual([author]);
  });
});

describe('app_create_chat allowSameFamily and excludeAuthor', () => {
  it('requires authenticated Orchestrator and reviewOf for allowSameFamily, and passes excludeAuthor otherwise', async () => {
    const dir = tmpDir('sb-appctl-review-');
    const cat = makeCatalog();
    setLevels(cat, 'sentinel', [{ engine: 'claude', model: 'claude-sonnet-4-6' }, { engine: 'codex', model: 'gpt-5.4' }]);
    const created: NewChat[] = [];
    const resolvedOpts: unknown[] = [];
    const authorChat = { id: 'impl1', title: 'Impl', harness: 'claude', model: 'claude-sonnet-4-6', cwd: dir, state: 'idle', isOrchestrator: false, run: { runId: 'r-impl', chatId: 'impl1' } } as unknown as ChatSummary;
    const orcChat = { id: 'orc', title: 'Orchestrator', harness: 'claude', cwd: dir, state: 'idle', isOrchestrator: true } as unknown as ChatSummary;
    const chats = {
      list: () => [orcChat, authorChat],
      create: async (req: NewChat) => { created.push(req); return { id: 'rev-new', title: req.title ?? '', harness: req.harness, model: req.model ?? null, cwd: req.cwd, state: 'idle' } as unknown as ChatSummary; },
    } as unknown as ChatService;
    const brain = {
      info: () => ({ brainRoot: dir }),
      settings: () => ({ engineOn: { claude: true, codex: true, antigravity: true }, engines: { claude: true, codex: true, antigravity: true }, orchestratorChats: { harness: 'claude', models: {}, effort: null } }),
      route: (req: RouteRequest) => routeChat(req, null, null, 7),
    } as unknown as BrainService;

    const plainCreate = appControlTools({
      chats, browser: {} as BrowserService, brain, window: () => null, emitUi: () => {}, version: '0',
      agents: () => cat.list(), resolveRole: (req, o) => { resolvedOpts.push(o); return cat.resolve(req, o); },
    }).find(t => t.name === 'app_create_chat')!;
    await expect(plainCreate.run({ title: 'Rev · check', roleId: 'sentinel', prompt: 'review', reviewOf: 'r-impl', allowSameFamily: true })).rejects.toThrow(/Invalid or unauthorized|only for an authenticated/);

    const authedCreate = appControlTools({
      chats, browser: {} as BrowserService, brain, window: () => null, emitUi: () => {}, version: '0',
      agents: () => cat.list(), resolveRole: (req, o) => { resolvedOpts.push(o); return cat.resolve(req, o); },
      runFeedback: { runList: () => [{ runId: 'r-impl', chatId: 'impl1', agentId: 'artisan', version: 1, goal: '', startedBy: 'orchestrator', startedAt: 1, model: 'claude-sonnet-4-6' }] } as never,
    }, 'orc').find(t => t.name === 'app_create_chat')!;

    await expect(authedCreate.run({ title: 'Rev · no link', roleId: 'sentinel', prompt: 'review', allowSameFamily: true })).rejects.toThrow(/reviewOf/);

    const r1 = await authedCreate.run({ title: 'Rev · cross', roleId: 'sentinel', prompt: 'review', reviewOf: 'r-impl' }) as { harness: string };
    expect(r1.harness).toBe('codex');
    expect(resolvedOpts.at(-1)).toMatchObject({ excludeAuthor: { engine: 'claude', model: 'claude-sonnet-4-6' } });

    // Finding 2: allowSameFamily requires host-recorded user Sì naming both reviewOf and same-family exception
    await expect(authedCreate.run({ title: 'Rev · no yes', roleId: 'sentinel', prompt: 'review', reviewOf: 'r-impl', freshReview: true, allowSameFamily: true })).rejects.toThrow(/allowSameFamily requires a recent user Sì/);
    noteUserAnswered('orc', Date.now(), 'Consentire stessa famiglia per altro-run?');
    await expect(authedCreate.run({ title: 'Rev · wrong run', roleId: 'sentinel', prompt: 'review', reviewOf: 'r-impl', freshReview: true, allowSameFamily: true })).rejects.toThrow(/allowSameFamily requires a recent user Sì/);
    noteUserAnswered('orc', Date.now(), 'Consentire per r-impl senza eccezione?');
    await expect(authedCreate.run({ title: 'Rev · missing words', roleId: 'sentinel', prompt: 'review', reviewOf: 'r-impl', freshReview: true, allowSameFamily: true })).rejects.toThrow(/allowSameFamily requires a recent user Sì/);

    noteUserAnswered('orc', Date.now(), 'Consentire stessa famiglia per r-impl?');
    const r2 = await authedCreate.run({ title: 'Rev · same', roleId: 'sentinel', prompt: 'review', reviewOf: 'r-impl', freshReview: true, allowSameFamily: true }) as { harness: string };
    expect(r2.harness).toBe('claude');
    expect(created.at(-1)).toMatchObject({ allowSameFamily: true, reviewOf: 'r-impl' });

    // replay fails because the host-recorded decision was consumed
    await expect(authedCreate.run({ title: 'Rev · replay', roleId: 'sentinel', prompt: 'review', reviewOf: 'r-impl', freshReview: true, allowSameFamily: true })).rejects.toThrow(/allowSameFamily requires a recent user Sì/);
  });
});

describe('Finding 1: cross-family check on review chat reuse and continuation', () => {
  it('refuses app_assign_task, app_continue_chat, and agent_assign_task on same family, and allows app_assign_task when engineNow moves off-family', async () => {
    const dir = tmpDir('sb-f1-reuse-');
    const cat = makeCatalog();
    const sentinel = cat.list().profiles.find(p => p.id === 'sentinel')!;
    const runs = [
      { runId: 'r_impl1', chatId: 'impl1', agentId: 'artisan', version: 1, goal: '', startedBy: 'orchestrator', startedAt: 1, engine: 'codex', model: 'gpt-5.4' },
      { runId: 'r_impl2', chatId: 'impl1', agentId: 'artisan', version: 1, goal: '', startedBy: 'orchestrator', startedAt: 2, engine: 'claude', model: 'claude-sonnet-4-6' },
      { runId: 'r_rev1', chatId: 'rev1', agentId: 'sentinel', version: sentinel.activeVersion, goal: '', startedBy: 'orchestrator', startedAt: 3, reviewOf: 'r_impl1', report: { summary: 'ok' } },
    ] as unknown as AgentRun[];
    const implChat = { id: 'impl1', title: 'Impl', harness: 'claude', model: 'claude-sonnet-4-6', cwd: dir, state: 'idle', isOrchestrator: false, run: runs[1] } as unknown as ChatSummary;
    const revChat = { id: 'rev1', title: 'Rev', harness: 'claude', model: 'claude-sonnet-4-6', cwd: dir, state: 'idle', isOrchestrator: false,
      agent: { id: 'sentinel', source: 'catalog', version: sentinel.activeVersion, revision: sentinel.updatedAt }, run: runs[2], delegation: { role: 'sentinel', goal: 'rev', doneWhen: ['ok'], at: 1, result: { outcome: 'done' } } } as unknown as ChatSummary;
    const orcChat = { id: 'orc', title: 'Orchestrator', harness: 'claude', cwd: dir, state: 'idle', isOrchestrator: true } as unknown as ChatSummary;
    let movedTo: { harness: string; model: string | null; effort: null } | null = null;
    const chats = {
      list: () => [orcChat, implChat, revChat],
      engineNow: (_id: string, _rev?: string) => movedTo,
      assignTask: async () => {},
      assignElsewhere: async () => ({ id: 'rev2', title: 'Rev 2', harness: movedTo?.harness ?? 'codex', cwd: dir, state: 'idle' } as unknown as ChatSummary),
      continueChat: async () => ({ id: 'rev2', title: 'Rev 2', harness: 'claude', cwd: dir, state: 'idle' } as unknown as ChatSummary),
      handoff: async () => ({ chatId: 'rev1', path: 'h.md', source: 'app', at: 1, text: 'h' }),
    } as unknown as ChatService;
    const brain = {
      info: () => ({ brainRoot: dir }),
      settings: () => ({ engineOn: { claude: true, codex: true }, engines: { claude: true, codex: true }, orchestratorChats: { harness: 'claude', models: {}, effort: null } }),
      route: (req: RouteRequest) => routeChat(req, null, null, 7),
    } as unknown as BrainService;
    const tools = appControlTools({
      chats, browser: {} as BrowserService, brain, window: () => null, emitUi: () => {}, version: '0',
      agents: () => cat.list(), resolveRole: (req, o) => cat.resolve(req, o),
      runFeedback: { runList: () => runs } as never,
    }, 'orc');

    const assign = tools.find(t => t.name === 'app_assign_task')!;
    await expect(assign.run({ chatId: 'rev1', roleId: 'sentinel', cwd: dir, mode: 'continue', prompt: 're-review', reviewOf: 'r_impl2' })).rejects.toThrow(/freshReview/);

    // If engineNow(rev1, r_impl2) moves to codex, app_assign_task succeeds
    movedTo = { harness: 'codex', model: 'gpt-5.4', effort: null };
    const okRes = await assign.run({ chatId: 'rev1', roleId: 'sentinel', cwd: dir, mode: 'continue', prompt: 're-review', reviewOf: 'r_impl2' }) as { harness: string };
    expect(okRes.harness).toBe('codex');

    // app_continue_chat refuses when rev1 reviews r_impl2 on same family
    movedTo = null;
    (revChat.run as AgentRun).reviewOf = 'r_impl2';
    const cont = tools.find(t => t.name === 'app_continue_chat')!;
    await expect(cont.run({ chatId: 'rev1' })).rejects.toThrow(/freshReview/);

    // agent_assign_task refuses same-family review reuse
    const strat = { id: 'strat', title: 'Plan', harness: 'claude', cwd: dir, state: 'running', isOrchestrator: false,
      agent: { id: 'strategist', source: 'catalog', version: 1, revision: 1 }, run: { runId: 'r_s', chatId: 'strat' } } as unknown as ChatSummary;
    const childRev = { ...revChat, parentId: 'strat' } as unknown as ChatSummary;
    const dTools = delegationTools({
      chats: {
        list: () => [strat, implChat, childRev],
        assignTask: async () => {},
        userEvents: () => ({ latestSeq: 0, entries: [] }) as never,
        create: async () => childRev,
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
    });
    const dAssign = dTools.find(t => t.name === 'agent_assign_task')!;
    await expect(dAssign.run({ chatId: 'rev1', roleId: 'sentinel', mode: 'continue', contract: { goal: 're-review', doneWhen: ['ok'] } }, { params: { chatId: 'strat' } } as never)).rejects.toThrow(/freshReview/);
  });
});

describe('Finding 3: fail-closed on unresolved author and AgentRun.engine persistence', () => {
  it('persists engine on AgentRunStore/readRun and resolves authorOfReview after chat pruning', () => {
    const dir = tmpDir('sb-f3-runs-');
    const store = new AgentRunStore(path.join(dir, 'runs.json'));
    const created = store.start({ chatId: 'c-pruned', agentId: 'artisan', version: 1, goal: 'g', startedBy: 'orchestrator', startedAt: 10, costKnown: true, engine: 'codex', model: 'gpt-5.4' });
    expect(created.engine).toBe('codex');
    const parsed = readRun(JSON.parse(JSON.stringify(created)));
    expect(parsed?.engine).toBe('codex');
    expect(readRun({ ...created, engine: 'Bad Engine!' })).toBeNull();
    // even with chat pruned from chats, authorOfReview resolves engine + model from run
    expect(authorOfReview(created.runId, [parsed!], [])).toEqual({ engine: 'codex', model: 'gpt-5.4' });
  });

  it('fails closed in app_create_chat, delegation, creditMove, and engineNowOf when reviewOf author is unresolvable', async () => {
    const dir = tmpDir('sb-f3-closed-');
    const cat = makeCatalog();
    const orcChat = { id: 'orc', title: 'Orchestrator', harness: 'claude', cwd: dir, state: 'idle', isOrchestrator: true } as unknown as ChatSummary;
    const chats = {
      list: () => [orcChat],
      create: async () => ({ id: 'n1', title: 'x', harness: 'codex', cwd: dir, state: 'idle' }) as unknown as ChatSummary,
    } as unknown as ChatService;
    const brain = {
      info: () => ({ brainRoot: dir }),
      settings: () => ({ engineOn: { claude: true, codex: true }, engines: { claude: true, codex: true }, orchestratorChats: { harness: 'claude', models: {}, effort: null } }),
      route: (req: RouteRequest) => routeChat(req, null, null, 7),
    } as unknown as BrainService;
    const create = appControlTools({
      chats, browser: {} as BrowserService, brain, window: () => null, emitUi: () => {}, version: '0',
      agents: () => cat.list(), resolveRole: (req, o) => cat.resolve(req, o),
      runFeedback: { runList: () => [] } as never,
    }, 'orc').find(t => t.name === 'app_create_chat')!;
    await expect(create.run({ title: 'Rev · missing', roleId: 'sentinel', prompt: 'review', reviewOf: 'r_unknown' })).rejects.toThrow(/Cannot verify the author model/);

    const reviewChat = {
      id: 'rev1', harness: 'codex', cwd: dir, state: 'idle', isOrchestrator: false,
      agent: { id: 'sentinel', source: 'catalog', version: 1, revision: 1 },
      run: { runId: 'r-rev', chatId: 'rev1', reviewOf: 'r_unknown' },
      creditWait: { model: 'gpt-5.4', at: 100, why: 'limit', card: 'codex:gpt-5.4' },
    } as unknown as ChatSummary;
    expect(creditMove(reviewChat, () => undefined, { reviewAuthor: () => null, card: () => { throw new Error('should not call card'); } })).toBeNull();
    expect(engineNowOf(reviewChat, { ordered: () => true, reviewAuthor: () => null, cardNow: () => { throw new Error('should not call cardNow'); } })).toBeNull();
  });
});

describe('Finding 4: chatRoutingConstraints shared by credit-wait and engine-now', () => {
  it('collects ancestor routing.exclude and reviewOf excludeAuthor in engineNowOf', () => {
    const root = { id: 'root', parentId: null, routing: { exclude: ['antigravity'] } } as unknown as ChatSummary;
    const child = {
      id: 'rev1', parentId: 'root', harness: 'codex', cwd: os.tmpdir(), state: 'idle', isOrchestrator: false,
      agent: { id: 'sentinel', source: 'catalog', version: 1, revision: 1 },
      run: { runId: 'r-rev', chatId: 'rev1', reviewOf: 'r-author' },
    } as unknown as ChatSummary;
    const byId = new Map([[root.id, root], [child.id, child]]);
    const author: ReviewAuthor = { engine: 'claude', model: 'claude-sonnet-4-6' };
    expect(chatRoutingConstraints(child, id => byId.get(id), () => author)).toEqual({ exclude: ['antigravity'], excludeAuthor: author });

    let seenOpts: { exclude?: readonly string[]; excludeAuthor?: ReviewAuthor } | undefined;
    const res = engineNowOf(child, {
      ordered: () => true,
      chatOf: id => byId.get(id),
      reviewAuthor: () => author,
      cardNow: (_role, _ask, o) => {
        seenOpts = o;
        return { engine: 'cursor', model: 'composer-1', effort: null };
      },
    });
    expect(seenOpts).toMatchObject({ exclude: ['antigravity'], excludeAuthor: author });
    expect(res).toMatchObject({ harness: 'cursor', model: 'composer-1' });
  });
});
