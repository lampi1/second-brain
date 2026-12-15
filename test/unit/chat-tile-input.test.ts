// Render the real tile's input: every chat can be written to, delegated workers too (the owner, 2026-11-10: «permettimi
// anche di scrivere ad ogni agente»); the Orchestrator stays the usual way.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ChatSummary } from '../../src/shared/contract';
vi.mock('../../src/renderer/sb', () => ({ sb: {} }));
vi.mock('../../src/renderer/store/store', () => ({ useApp: vi.fn(), closeChat: vi.fn(), markChatSeen: vi.fn(), send: vi.fn(), stop: vi.fn() }));
vi.mock('../../src/renderer/store/ui', () => ({ ui: { use: (fn: (s: unknown) => unknown) => fn({ prefs: { chatExpanded: {}, treeCollapsed: {}, agentView: {}, agentSplit: {} }, closing: [] }) }, setFocused: vi.fn(), setChatExpanded: vi.fn(), setAgentView: vi.fn(), setAgentSplit: vi.fn(), DEFAULT_SPLIT: 0.42 }));
vi.mock('../../src/renderer/lib/run-estimates', () => ({ useRunEstimates: () => null }));
vi.mock('../../src/renderer/lib/viewports', () => ({ schedule: vi.fn(), suspendViews: vi.fn() }));
vi.mock('../../src/renderer/store/handoffs', () => ({ useHandoffTabs: () => [] }));
vi.mock('../../src/renderer/components/BrowserTile', () => ({ BrowserTile: () => null }));
vi.mock('../../src/renderer/components/FullTools', () => ({ FullTools: () => null }));
vi.mock('../../src/renderer/actions', () => ({ admitNow: vi.fn(), reqKey: vi.fn(), toggleMaximize: vi.fn() }));
vi.mock('../../src/renderer/lib/later', () => ({ openQueue: vi.fn(), requestPostponed: () => false }));
vi.mock('../../src/renderer/lib/clock', () => ({ useNow: () => 1000 }));
vi.mock('../../src/renderer/lib/child-requests', () => ({ childRequestsFor: () => [], requestHost: () => null }));
vi.mock('../../src/renderer/components/ChatInput', () => ({ ChatInput: ({ testid }: { testid: string }) => createElement('textarea', { 'data-testid': testid }), setDraft: vi.fn() }));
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
import { useApp } from '../../src/renderer/store/store';
import { ChatTile } from '../../src/renderer/components/ChatTile';
import { setLang } from '../../src/renderer/i18n';

function render(startedBy?: 'user' | 'orchestrator' | 'parent' | 'app') {
  const chat = { id: 'guide', title: 'First interview', cwd: '', state: 'idle', harness: 'claude', lastText: '',
    ...(startedBy ? { run: { runId: 'r1', startedBy, goal: 'Continue', counters: { reopened: 0 } } } : {}) } as ChatSummary;
  vi.mocked(useApp).mockImplementation(selector => selector({ chats: { guide: chat }, pending: [], tabs: [] } as unknown as Parameters<typeof selector>[0]));
  setLang('en');
  try { return renderToStaticMarkup(createElement(ChatTile, { chatId: 'guide', embedded: true })); }
  finally { setLang('it'); }
}

describe('chat tile input', () => {
  it('the first-run guide without a task run can receive an answer', () => {
    expect(render()).toContain('data-testid="chat-input-guide"');
  });
  // «Incarico corrente» is gone from the open chat (ADR 0367, the owner: useless); the input stays, with no rating footer
  it.each(['user', 'orchestrator', 'parent', 'app'] as const)('a %s-started chat keeps its input, with no «current assignment» box or rating footer', startedBy => {
    const html = render(startedBy);
    expect(html).toContain('data-testid="chat-input-guide"');
    expect(html).not.toContain('task-context');
    expect(html).not.toContain('Current assignment');
    expect(html).not.toContain('run-outcome');
    expect(html).not.toContain('<footer');
  });
});

describe('chat strip head (ADR 0366)', () => {
  const strip = (row?: 'lead' | 'kid' | 'done', over: Partial<ChatSummary> = {}, still?: boolean) => {
    const chat = { id: 'w', title: 'AI-DLC · U5 verifica', cwd: '', state: 'idle', harness: 'claude', lastText: '',
      agent: { id: 'artisan', name: 'Artisan' }, ...over } as unknown as ChatSummary;
    vi.mocked(useApp).mockImplementation(selector => selector({ chats: { w: chat }, pending: [], tabs: [] } as unknown as Parameters<typeof selector>[0]));
    return renderToStaticMarkup(createElement(ChatTile, { chatId: 'w', row, still }));
  };
  it('a closed chat is one row: the title, «Role · what it does now», the state word, the ⓘ and the actions', () => {
    const html = strip();
    expect(html).toContain('<header class="tile-head gs-row">');
    expect(html).toMatch(/data-testid="chat-expand-w">AI-DLC · U5 verifica<\/button><\/h3><span class="gs-now"><span class="gs-role"[^>]*>Artisan<\/span>/);
    expect(html).toMatch(/<span class="gs-state">.*data-testid="chat-status-w"[^>]*>finito<\/span><\/span>/);
    expect(html).toContain('data-testid="strip-info-w"');
    // stop and close stay on every strip (the owner, 2026-11-14); no help mark, no skill chips, no bench
    expect(html).toContain('chat-x-w'); expect(html).not.toContain('chat-help-w');
    expect(html).not.toContain('skill-chips'); expect(html).not.toContain('bench-');
  });
  it('draws the lead at 56 px, a helper at 44 px and a finished line at 32 px, still', () => {
    expect(strip('lead')).toMatch(/<svg[^>]* height="56"/);
    expect(strip('kid')).toMatch(/<svg[^>]* height="44"/);
    const done = strip('done');
    expect(done).toMatch(/<svg[^>]* height="32"/);
    expect(done).toContain('class="agent-sprite is-still"');
    expect(strip('lead')).not.toContain('is-still');
  });
  it('stands still when told (waiting, stalled, idle): only a working strip moves', () => {
    expect(strip('lead', {}, true)).toContain('class="agent-sprite is-still"');
    expect(strip('kid', {}, true)).toContain('class="agent-sprite is-still"');
    expect(strip('kid', {}, false)).not.toContain('is-still');
  });
  it('wears the permission badge only off the default mode, and the sub-agents as «↳ n»', () => {
    expect(strip('lead', { permissionMode: 'default' })).not.toContain('strip-perm-w');
    expect(strip('lead')).not.toContain('strip-perm-w');
    expect(strip('lead', { permissionMode: 'bypassPermissions' })).toMatch(/data-testid="strip-perm-w">[^<]+</);
    const kids = { active: 1, observedActive: 1, children: [{ key: 'a', kind: 'agent', state: 'running', task: 'x', startedAt: 1, observedAt: 1 }] };
    expect(strip('lead', { agentChildren: kids } as unknown as Partial<ChatSummary>)).toContain('data-testid="strip-subs-w"');
    expect(strip('lead')).not.toContain('strip-subs-w');
  });
});
