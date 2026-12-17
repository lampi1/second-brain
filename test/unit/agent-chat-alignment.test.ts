// Alignment and breadcrumb removal for opened agent chats (AgentStrips.tsx, ChatTile.tsx, agent-strips.css,
// strategy.css, app.css): verifies that ChatNav/.bench-bar is gone, ChildStrips moves directly under .tile-head
// inside ChatTile, and the CSS rules flush-align the opened chat frame, header, dividers and composer with the
// Orchestrator column across active and closed states. Run via `npm test` and `npm run check:quick`.
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ChatSummary } from '../../src/shared/contract';

const mocks = vi.hoisted(() => ({
  expanded: {} as Record<string, boolean>,
  opened: null as string | null,
  chats: {} as Record<string, ChatSummary>,
  order: [] as string[],
}));

vi.mock('../../src/renderer/sb', () => ({ sb: {} }));
vi.mock('../../src/renderer/store/store', () => ({
  app: { get: () => ({ chats: mocks.chats, order: mocks.order, tabs: [], pending: [], items: {} }) },
  useApp: (fn: (s: unknown) => unknown) => fn({ ready: true, order: mocks.order, chats: mocks.chats, tabs: [], pending: [], items: {} }),
  closeChat: vi.fn(),
  markChatSeen: vi.fn(),
  send: vi.fn(),
  stop: vi.fn(),
}));
vi.mock('../../src/renderer/store/state', () => ({
  isBusy: (c: ChatSummary) => c.state === 'running' || c.state === 'starting',
  showsWork: (c: ChatSummary) => c.state === 'running' || c.state === 'starting',
  sameList: (a: unknown[], b: unknown[]) => a === b,
}));
vi.mock('../../src/renderer/store/ui', () => ({
  ui: {
    use: (fn: (s: unknown) => unknown) => fn({
      focused: null,
      focusReq: null,
      focusMode: null,
      maximized: null,
      opened: mocks.opened,
      hidden: [],
      hiddenTabs: [],
      closing: [],
      prefs: {
        chatPanelsV: 2,
        chatExpanded: mocks.expanded,
        treeCollapsed: {},
        agentView: {},
        agentSplit: {},
      },
    }),
  },
  setPrefs: vi.fn(),
  setFocused: vi.fn(),
  setChatExpanded: vi.fn(),
  setAgentView: vi.fn(),
  setAgentSplit: vi.fn(),
  DEFAULT_SPLIT: 0.42,
}));
vi.mock('../../src/renderer/store/handoffs', () => ({ useHandoffTabs: () => [] }));
vi.mock('../../src/renderer/store/auto-close', () => ({ autoCloseState: { use: () => undefined } }));
vi.mock('../../src/renderer/lib/run-estimates', () => ({ useRunEstimates: () => null }));
vi.mock('../../src/renderer/lib/viewports', () => ({ schedule: vi.fn(), suspendViews: vi.fn(() => () => {}) }));
vi.mock('../../src/renderer/lib/leave-ghost', () => ({ leaveGhost: vi.fn() }));
vi.mock('../../src/renderer/lib/later', () => ({ openQueue: vi.fn(), requestPostponed: () => false }));
vi.mock('../../src/renderer/lib/clock', () => ({ useNow: () => 10_000, useDayStart: () => 0 }));
vi.mock('../../src/renderer/lib/child-requests', () => ({ childRequestsFor: () => [], requestHost: () => null }));
vi.mock('../../src/renderer/actions', () => ({ admitNow: vi.fn(), go: vi.fn(), noteOpenChat: vi.fn(), reqKey: vi.fn(), toggleMaximize: vi.fn() }));
vi.mock('../../src/renderer/components/BrowserTile', () => ({ BrowserTile: () => null }));
vi.mock('../../src/renderer/components/FullTools', () => ({ FullTools: () => null }));
vi.mock('../../src/renderer/components/ChatInput', () => ({ ChatInput: ({ testid }: { testid: string }) => createElement('div', { className: 'composer', 'data-testid': testid }), setDraft: vi.fn() }));
vi.mock('../../src/renderer/components/ChatTranscript', () => ({ ChatTranscript: () => null }));
vi.mock('../../src/renderer/components/ChatMenu', () => ({ ChatMenu: () => null, TitleInput: () => null }));
vi.mock('../../src/renderer/components/ContextBar', () => ({ ChatLinks: () => null, ContextMeter: () => null, ContextNotice: () => null, isLong: () => false, useWarnTokens: () => 200000 }));
vi.mock('../../src/renderer/components/AutoCloseNotice', () => ({ AutoCloseNotice: () => null }));
vi.mock('../../src/renderer/components/RunSurface', () => ({ RunChips: () => null }));
vi.mock('../../src/renderer/components/RunEstimate', () => ({ StripEstimate: () => null }));
vi.mock('../../src/renderer/components/StrategyPanel', () => ({ StrategyPanel: () => null }));
vi.mock('../../src/renderer/components/ChatLinkChips', () => ({ ChatLinkChips: () => null }));
vi.mock('../../src/renderer/components/StripActivity', () => ({ StripActivity: () => null }));
vi.mock('../../src/renderer/components/QuestionsWindow', () => ({ InWindowLine: () => null }));
vi.mock('../../src/renderer/components/DelegationCard', () => ({ DelegationCard: () => null }));
vi.mock('../../src/renderer/components/MorningBlock', () => ({ GrindhouseEmpty: () => null }));
vi.mock('../../src/renderer/components/ChildStrips', () => ({
  ChildStrips: ({ chatId }: { chatId: string }) => createElement('div', { className: 'child-strips', 'data-testid': `child-strips-${chatId}` }),
}));

import { AgentStrips } from '../../src/renderer/components/AgentStrips';
import { ChatTile } from '../../src/renderer/components/ChatTile';

const STYLES = path.resolve(import.meta.dirname, '..', '..', 'src', 'renderer', 'styles');
const readCss = (file: string) => fs.readFileSync(path.join(STYLES, file), 'utf8');

function sampleChat(id: string, state: ChatSummary['state'] = 'running'): ChatSummary {
  return {
    id,
    title: 'Fix totale ordine',
    cwd: 'C:\\progetti\\shop',
    state,
    harness: 'claude',
    lastText: 'Working',
    updatedAt: 5_000,
    costUsd: 0,
    pending: 0,
    isOrchestrator: false,
    browserTabIds: [],
    agent: { id: 'artisan', name: 'Artisan', purpose: '', avatar: { kind: 'character', value: 'artisan' }, engine: 'claude', model: 'claude-opus-5-5', revision: 1, version: 1, source: 'catalog' },
  } as unknown as ChatSummary;
}

describe('agent chat alignment', () => {
  it('omits ChatNav (.bench-bar) and renders ChildStrips inside ChatTile directly below .tile-head when open', () => {
    mocks.chats = { c1: sampleChat('c1', 'running') };
    mocks.order = ['c1'];
    mocks.expanded = { c1: true };
    mocks.opened = 'c1';

    const html = renderToStaticMarkup(createElement(AgentStrips));
    expect(html).toContain('class="agent-strips bench-open"');
    expect(html).not.toContain('bench-bar');
    expect(html).not.toContain('bench-nav');
    expect(html).not.toContain('bench-back');
    expect(html).toMatch(/<\/header><div class="child-strips" data-testid="child-strips-c1"><\/div>/);
    expect(html).toMatch(/<svg[^>]* height="50"/);
  });

  it('does not render ChildStrips in collapsed strip or embedded delegation tile', () => {
    mocks.chats = { c1: sampleChat('c1', 'closed') };
    mocks.order = ['c1'];
    mocks.expanded = {};
    mocks.opened = null;

    const stripHtml = renderToStaticMarkup(createElement(ChatTile, { chatId: 'c1', row: 'lead' }));
    expect(stripHtml).not.toContain('child-strips-c1');

    const embeddedHtml = renderToStaticMarkup(createElement(ChatTile, { chatId: 'c1', embedded: true }));
    expect(embeddedHtml).not.toContain('child-strips-c1');
  });

  it('flushes opened chat workspace/frame and aligns header, PIANO divider, and composer with Orchestrator', () => {
    const stripsCss = readCss('agent-strips.css');
    const strategyCss = readCss('strategy.css');
    const appCss = readCss('app.css');

    expect(stripsCss).not.toContain('.bench-bar');
    expect(stripsCss).not.toContain('.bench-nav-btn');
    expect(stripsCss).not.toContain('.bench-crumbs');
    expect(stripsCss).toContain('.workspace:has(.agent-strips.bench-open) { padding:var(--orchestrator-t, 0px) var(--orchestrator-r, 0px) var(--orchestrator-b, 0px) 0; }');
    expect(stripsCss).toContain('.page-frame:has(.agent-strips.bench-open) { border:0; border-radius:0; }');
    expect(stripsCss).toContain('scrollbar-gutter:auto;');
    expect(stripsCss).toMatch(/\.agent-strips\.bench-open \.bench-open-chat > \.agent-pane \{[^}]*border-bottom:0;/);
    expect(stripsCss).toMatch(/\.agent-strips\.bench-open \.chat-tile\.is-expanded > \.tile-head \{[^}]*padding:8px 10px;[^}]*border-bottom:1px solid var\(--border\);/);
    expect(stripsCss).toMatch(/\.agent-strips\.bench-open \.composer \{[^}]*padding:8px 10px 10px;[^}]*border-top:1px solid var\(--border\);/);

    expect(strategyCss).toMatch(/\.sp-card\.sp-progress \{[^}]*\}/);
    expect(strategyCss).not.toMatch(/\.sp-card\.sp-progress \{[^}]*border-top:/);

    expect(appCss).toMatch(/\.composer-row \{[^}]*min-height:\s*26px;/);
    expect(appCss).toMatch(/\.composer-hint \{[^}]*height:\s*26px;/);
  });
});
