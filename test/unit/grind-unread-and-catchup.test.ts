// Opzione 1 UI tests (2026-12-13): Grindhouse unread indicator + markChatSeen on ChatTile strips, and Orchestrator
// CatchUpButton ("Aggiornami") live attention count + orchestrator:catchUp invocation.
import type * as React from 'react';
import type { ReactElement, ReactNode } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatSummary } from '../../src/shared/contract';
import type { PlanInfo } from '../../src/shared/plan';

const mocks = vi.hoisted(() => ({
  markChatSeen: vi.fn(),
  catchUpOrchestrator: vi.fn(async () => ({})),
  setFocused: vi.fn(),
  setChatExpanded: vi.fn(),
  invoke: vi.fn(async () => ({ items: [{ id: 'n1', kind: 'child', title: 'Done', text: 'Ok', at: 10, chatId: 'c1' }] })),
  planRows: [] as PlanInfo[],
  state: {
    chats: {} as Record<string, ChatSummary>,
    items: {} as Record<string, unknown[]>,
    pending: [] as unknown[],
    tabs: [] as unknown[],
    ready: true,
    info: { brainRoot: 'C:/brain', engines: [] },
    settings: { engineOn: {}, engines: {} },
  },
  expanded: {} as Record<string, boolean>,
  focused: null as string | null,
  hooks: { values: [] as unknown[], refs: [] as { current: unknown }[], effects: [] as (() => void)[], cursor: 0, refCursor: 0 },
}));

vi.mock('react', async original => ({
  ...await original<typeof React>(),
  memo: (fn: unknown) => fn,
  useState: (initial: unknown) => {
    const i = mocks.hooks.cursor++;
    if (!(i in mocks.hooks.values)) mocks.hooks.values[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [mocks.hooks.values[i], (value: unknown) => { mocks.hooks.values[i] = typeof value === 'function' ? (value as (prev: unknown) => unknown)(mocks.hooks.values[i]) : value; }];
  },
  useRef: (initial: unknown) => mocks.hooks.refs[mocks.hooks.refCursor++] ??= { current: initial },
  useEffect: (fn: () => void) => { mocks.hooks.effects.push(fn); },
  useInsertionEffect: () => {},
  useLayoutEffect: () => {},
  useMemo: (fn: () => unknown) => fn(),
  useCallback: <T,>(fn: T) => fn,
  useSyncExternalStore: (_sub: unknown, get: () => unknown) => get(),
}));
vi.mock('../../src/renderer/sb', () => ({ sb: { invoke: mocks.invoke, on: () => () => {} } }));
vi.mock('../../src/renderer/store/store', () => ({
  useApp: (fn: (s: typeof mocks.state) => unknown) => fn(mocks.state),
  closeChat: vi.fn(),
  markChatSeen: mocks.markChatSeen,
  catchUpOrchestrator: mocks.catchUpOrchestrator,
  ensureOrchestrator: vi.fn(),
  send: vi.fn(),
  stop: vi.fn(),
}));
vi.mock('../../src/renderer/store/plans', () => ({
  usePlans: () => ({ rows: mocks.planRows, error: null, retry: vi.fn() }),
}));
vi.mock('../../src/renderer/store/ui', () => ({
  ui: { use: (fn: (s: unknown) => unknown) => fn({ focused: mocks.focused, focusReq: null, prefs: { chatExpanded: mocks.expanded, treeCollapsed: {}, agentView: {}, agentSplit: {} }, closing: [] }) },
  setFocused: mocks.setFocused,
  setChatExpanded: mocks.setChatExpanded,
  setAgentView: vi.fn(),
  setAgentSplit: vi.fn(),
  DEFAULT_SPLIT: 0.42,
  requestFocus: vi.fn(),
}));
vi.mock('../../src/renderer/lib/run-estimates', () => ({ useRunEstimates: () => null }));
vi.mock('../../src/renderer/lib/viewports', () => ({ schedule: vi.fn(), suspendViews: vi.fn() }));
vi.mock('../../src/renderer/store/handoffs', () => ({ useHandoffTabs: () => [] }));
vi.mock('../../src/renderer/components/BrowserTile', () => ({ BrowserTile: () => null }));
vi.mock('../../src/renderer/components/FullTools', () => ({ FullTools: () => null }));
vi.mock('../../src/renderer/actions', () => ({ admitNow: vi.fn(), awaitingCard: () => false, clearOrchestratorNow: vi.fn(), go: vi.fn(), openPlans: vi.fn(), reqKey: vi.fn(), toggleMaximize: vi.fn() }));
vi.mock('../../src/renderer/lib/later', () => ({ openQueue: vi.fn(), requestPostponed: () => false }));
vi.mock('../../src/renderer/lib/clock', () => ({ useNow: () => 10_000 }));
vi.mock('../../src/renderer/lib/child-requests', () => ({ childRequestsFor: () => [], requestHost: () => null }));
vi.mock('../../src/renderer/lib/engines', () => ({ engineName: () => 'Claude Code', useEngines: () => [], useAllEngines: () => [] }));
vi.mock('../../src/renderer/lib/pairs', () => ({ usePair: () => ({ cls: '' }), pairHover: () => ({}) }));
vi.mock('../../src/renderer/components/ChatInput', () => ({ ChatInput: () => null, setDraft: vi.fn() }));
vi.mock('../../src/renderer/components/ChatTranscript', () => ({ ChatTranscript: () => null }));
vi.mock('../../src/renderer/components/ChatMenu', () => ({ ChatMenu: () => null, TitleInput: () => null }));
vi.mock('../../src/renderer/components/ContextBar', () => ({ ChatLinks: () => null, ContextMeter: () => null, ContextNotice: () => null, isLong: () => false, useWarnTokens: () => 200000 }));
vi.mock('../../src/renderer/components/AutoCloseNotice', () => ({ AutoCloseNotice: () => null }));
vi.mock('../../src/renderer/components/RunSurface', () => ({ RunChips: () => null, RunOutcomeControl: () => null }));
vi.mock('../../src/renderer/components/RunEstimate', () => ({ StripEstimate: () => null }));
vi.mock('../../src/renderer/components/StrategyPanel', () => ({ StrategyPanel: () => null }));
vi.mock('../../src/renderer/components/ChatLinkChips', () => ({ ChatLinkChips: () => null }));
vi.mock('../../src/renderer/components/StripActivity', () => ({ StripActivity: () => null }));
vi.mock('../../src/renderer/components/QuestionsWindow', () => ({ InWindowLine: () => null, OrchestratorAsks: () => null }));
vi.mock('../../src/renderer/components/AwayToggle', () => ({ AwayButton: () => null, AwayLine: () => null }));
vi.mock('../../src/renderer/components/RemoteControl', () => ({ RemoteButton: () => null, RemoteLine: () => null }));
vi.mock('../../src/renderer/components/ChatItems', () => ({ ItemList: () => null, turnActivity: () => null, Typing: () => null }));
vi.mock('../../src/renderer/components/ModelChip', () => ({ ModelChip: () => null }));
vi.mock('../../src/renderer/components/AgentIdentity', () => ({ AgentIdentity: () => null }));
vi.mock('../../src/renderer/components/HelpTip', () => ({ HelpTip: () => null }));
vi.mock('../../src/renderer/components/AgentAvatar', () => ({ AgentAvatar: () => null }));
vi.mock('../../src/renderer/components/AgentSprite', () => ({ AgentSprite: () => null, spriteIdOf: () => 'artisan', SpriteCtx: { Provider: ({ children }: { children: unknown }) => children } }));
vi.mock('../../src/renderer/components/ChildStrips', () => ({ ChildStrips: () => null }));
vi.mock('../../src/renderer/components/MorningBlock', () => ({ MorningLine: () => null }));

import { setLang } from '../../src/renderer/i18n';
import { ChatTile } from '../../src/renderer/components/ChatTile';
import { CatchUpButton } from '../../src/renderer/components/OrchestratorTile';

let heldCb: ((s: { items: unknown[] }) => void) | null = null;
vi.stubGlobal('window', {
  matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  sb: {
    invoke: mocks.invoke,
    on: (ch: string, fn: (s: { items: unknown[] }) => void) => {
      if (ch === 'orchestrator:heldChanged') heldCb = fn;
      return () => { if (ch === 'orchestrator:heldChanged') heldCb = null; };
    },
  },
});

function walk(node: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(walk);
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type === 'function') return walk((el.type as (p: Record<string, unknown>) => ReactNode)(el.props));
  return [el, ...walk(el.props.children as ReactNode)];
}

const settle = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };

beforeAll(() => setLang('it'));
beforeEach(() => {
  mocks.hooks.values = [];
  mocks.hooks.refs = [];
  mocks.hooks.effects = [];
  mocks.markChatSeen.mockReset();
  mocks.catchUpOrchestrator.mockReset().mockResolvedValue({});
  mocks.invoke.mockClear();
  mocks.state.chats = {};
  mocks.planRows = [];
  mocks.expanded = {};
  mocks.focused = null;
  heldCb = null;
});

const finishedChat = (id: string, extra: Partial<ChatSummary> = {}): ChatSummary => ({
  id,
  title: 'Artisan · Fix tests',
  cwd: '',
  state: 'idle',
  harness: 'claude',
  lastText: 'Fatto',
  lastResult: { at: 5000, interrupted: false, costUsd: 0 },
  createdAt: 1000,
  updatedAt: 5000,
  run: { runId: `r_${id}`, startedBy: 'orchestrator', goal: 'Fix', endedAt: 5000, outcome: 'done', counters: { reopened: 0 } },
  ...extra,
}) as unknown as ChatSummary;

const renderTile = (chatId: string) => {
  mocks.hooks.cursor = mocks.hooks.refCursor = 0;
  mocks.hooks.effects = [];
  const tree = ChatTile({ chatId });
  for (const fx of mocks.hooks.effects) fx();
  const all = walk(tree);
  const byId = (id: string) => all.find(e => e.props['data-testid'] === id || e.props.testid === id);
  return { all, byId };
};

describe('Grindhouse unread finished strips', () => {
  it('marks unread finished strips with «Da leggere», invokes markChatSeen on quick button and when opened', () => {
    mocks.state.chats = {
      c_unread: finishedChat('c_unread'),
      c_root_unread: { ...finishedChat('c_root_unread'), run: { runId: 'r_root', startedBy: 'orchestrator', goal: 'Mappa 3D', startedAt: 1000, costUsd: 1, tokens: null, counters: { questions: 0, permissions: 0, commands: 0, reopened: 0, contextPeak: null } } } as unknown as ChatSummary,
      c_seen: finishedChat('c_seen', { seenAt: 5000 }),
    };

    const unread = renderTile('c_unread');
    expect(unread.byId('tile-chat-c_unread')!.props['data-unread']).toBe('');
    expect(unread.byId('strip-unread-c_unread')!.props.children).toBe('Da leggere');
    const rootUnread = renderTile('c_root_unread');
    expect(rootUnread.byId('tile-chat-c_root_unread')!.props['data-unread']).toBe('');
    expect(rootUnread.byId('strip-unread-c_root_unread')!.props.children).toBe('Da leggere');
    const quickBtn = unread.byId('chat-mark-seen-c_unread');
    expect(quickBtn).toBeDefined();
    (quickBtn!.props.onClick as (e: { stopPropagation: () => void }) => void)({ stopPropagation: () => {} });
    expect(mocks.markChatSeen).toHaveBeenCalledWith('c_unread');

    mocks.hooks.values = [];
    mocks.hooks.refs = [];
    const seen = renderTile('c_seen');
    expect(seen.byId('tile-chat-c_seen')!.props['data-unread']).toBeUndefined();
    expect(seen.byId('strip-unread-c_seen')).toBeUndefined();

    // Expanding/opening an unread finished chat calls markChatSeen via effect.
    mocks.markChatSeen.mockClear();
    mocks.hooks.values = [];
    mocks.hooks.refs = [];
    mocks.expanded = { c_unread: true };
    renderTile('c_unread');
    expect(mocks.markChatSeen).toHaveBeenCalledWith('c_unread');
  });
});

describe('Orchestrator CatchUpButton («Aggiornami»)', () => {
  it('excludes started events, delegated child chats, closed chats, and plans, deduplicates by chatId, and shows breakdown tooltip', async () => {
    mocks.state.chats = {
      c1: finishedChat('c1'), // held + unread -> counted once (held)
      c_u1: finishedChat('c_u1'), // open unread root -> counted once (unread)
      c_child: finishedChat('c_child', { parentId: 'c1' }), // delegated child -> excluded
      c_u_closed: finishedChat('c_u_closed', { closedAt: 6000 }), // closed -> excluded
      c_s1: finishedChat('c_s1', { seenAt: 6000 }), // already seen -> excluded
    };
    mocks.planRows = [
      { id: 'pl_1', title: 'P1', state: 'toApprove', steps: 1, done: 0, now: 0, blocked: 0, partial: 0, check: 0, percent: 0, ready: 0, createdAt: 1, updatedAt: 1, can: [] },
    ];
    mocks.invoke.mockResolvedValueOnce({
      items: [
        { id: 'n0', kind: 'started', title: 'Started', text: 'Go', at: 5, chatId: 'c_u1' },
        { id: 'n1', kind: 'done', title: 'Done', text: 'Ok', at: 10, chatId: 'c1' },
        { id: 'n2', kind: 'mail', title: 'Mail', text: 'Msg', at: 11, chatId: 'c1' },
        { id: 'n3', kind: 'done', title: 'Child done', text: 'Ok', at: 12, chatId: 'c_child' },
      ],
    });

    const renderBtn = () => {
      mocks.hooks.cursor = mocks.hooks.refCursor = 0;
      const fxBefore = mocks.hooks.effects.length;
      const all = walk(CatchUpButton());
      for (const fx of mocks.hooks.effects.slice(fxBefore)) fx();
      const byId = (id: string) => all.find(e => e.props['data-testid'] === id);
      return { byId };
    };

    let view = renderBtn();
    await settle(); // flush orchestrator:held promise
    view = renderBtn();
    // 1 held (c1 deduped; started & child excluded) + 1 unread (c_u1; c1 deduped, child/closed/seen excluded) + 0 plans = 2
    expect(view.byId('orchestrator-catchup-badge')!.props.children).toBe(2);
    expect(view.byId('orchestrator-catchup')!.props.title).toContain('1 novità in coda · 1 agente da leggere');

    // Live update from orchestrator:heldChanged updates count and tooltip.
    heldCb?.({ items: [{ id: 'n1', kind: 'done', chatId: 'c1' }, { id: 'n2', kind: 'done', chatId: 'c2' }] });
    view = renderBtn();
    expect(view.byId('orchestrator-catchup-badge')!.props.children).toBe(3);
    expect(view.byId('orchestrator-catchup')!.props.title).toContain('2 novità in coda · 1 agente da leggere');

    // Marking chats seen + clearing held clears the badge cleanly.
    heldCb?.({ items: [] });
    mocks.state.chats = {
      c1: finishedChat('c1', { seenAt: 6000 }),
      c_u1: finishedChat('c_u1', { seenAt: 6000 }),
    };
    view = renderBtn();
    expect(view.byId('orchestrator-catchup-badge')).toBeUndefined();
    expect(view.byId('orchestrator-catchup')!.props.title).not.toContain('(');

    (view.byId('orchestrator-catchup')!.props.onClick as () => void)();
    await settle();
    expect(mocks.catchUpOrchestrator).toHaveBeenCalledTimes(1);
  });
});
