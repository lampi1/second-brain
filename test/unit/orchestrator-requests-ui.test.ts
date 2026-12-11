// Tracked Orchestrator requests UI & focus notice routing (ADR 0384): silent kinds, focus-respecting notice
// suppression in other chats, SSR panel priority order, seen toggle, and zero leftover topic strings.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SILENT_KINDS } from '../../src/renderer/lib/notify';
import { isFocusedInOtherChat, shouldShowRequestToast } from '../../src/renderer/lib/request-notice';
import type { RequestStateNotice, TrackedRequest } from '../../src/shared/contract';

vi.mock('../../src/renderer/actions', () => ({ openTrackedRequest: vi.fn() }));
vi.mock('../../src/renderer/store/store', () => ({ useApp: vi.fn(), markRequestSeen: vi.fn() }));
vi.mock('../../src/renderer/store/ui', () => ({
  ui: { use: (fn: (s: unknown) => unknown) => fn({ requestsOpen: true }) },
  setRequestsOpen: vi.fn(),
  toggleRequestsOpen: vi.fn(),
}));

import { useApp } from '../../src/renderer/store/store';
import { OrchestratorRequestsButton, OrchestratorRequestsPanel } from '../../src/renderer/components/OrchestratorRequests';

const reqs: TrackedRequest[] = [
  { id: 'r-needs', title: 'Domanda deploy test', prompt: 'p1', state: 'needs_you', reason: 'Confermi?', createdAt: 100, updatedAt: 500, stateAt: 500, unseen: false, orchestratorChatId: 'o1', threadIds: ['c1'], needsChatId: 'c1', threads: [{ chatId: 'c1', title: 'Deploy', state: 'waiting' }] },
  { id: 'r-fin', title: 'Fix fattura completato', prompt: 'p2', state: 'finished', previousOutcome: 'finished', reason: '12 test ok', createdAt: 100, updatedAt: 400, stateAt: 400, unseen: true, orchestratorChatId: 'o1', threadIds: ['c2'], resultChatId: 'c2', threads: [{ chatId: 'c2', title: 'Fattura', state: 'idle' }] },
  { id: 'r-work', title: 'Analisi log', prompt: 'p3', state: 'working', createdAt: 100, updatedAt: 300, stateAt: 300, unseen: false, orchestratorChatId: 'o1', threadIds: ['c3'], threads: [{ chatId: 'c3', title: 'Scout log', state: 'running' }] },
  { id: 'r-seen', title: 'Vecchia vista', prompt: 'p4', state: 'seen', previousOutcome: 'finished', createdAt: 100, updatedAt: 200, stateAt: 200, unseen: false, orchestratorChatId: 'o1', threadIds: [], threads: [] },
];

describe('tracked Orchestrator requests UI & focus routing', () => {
  it('keeps request-* kinds in SILENT_KINDS so NotificationCenter never double-toasts them', () => {
    expect(SILENT_KINDS.has('request-finished')).toBe(true);
    expect(SILENT_KINDS.has('request-needs-you')).toBe(true);
    expect(SILENT_KINDS.has('request-blocked')).toBe(true);
  });

  it('keeps request notices quiet when focused in another work chat', () => {
    const notice: RequestStateNotice = { id: 'r1', title: 'Done', state: 'finished', orchestratorChatId: 'o1', at: 1000, attentionCount: 1 };
    expect(isFocusedInOtherChat({ focusMode: 'c1', maximized: null, focused: 'chat:c1', later: false }, 'o1', 'c1')).toBe(true);
    expect(shouldShowRequestToast(notice, { focusMode: 'c1', maximized: null, focused: 'chat:c1', later: false }, 'c1')).toBe(false);
    expect(shouldShowRequestToast(notice, { focusMode: null, maximized: null, focused: 'orchestrator', later: false }, 'o1')).toBe(true);
    expect(shouldShowRequestToast({ ...notice, state: 'needs_you' }, { focusMode: null, maximized: null, focused: 'orchestrator', later: true }, 'o1')).toBe(false);
  });

  it('renders ordered active requests, seen toggle, attention badge, and zero topic words', () => {
    const state = { requests: reqs };
    vi.mocked(useApp).mockImplementation(selector => selector(state as unknown as Parameters<typeof selector>[0]));
    const btnHtml = renderToStaticMarkup(createElement(OrchestratorRequestsButton));
    expect(btnHtml).toContain('data-testid="orchestrator-requests-count"');
    expect(btnHtml).toContain('>2<');

    const panelHtml = renderToStaticMarkup(createElement(OrchestratorRequestsPanel));
    expect(panelHtml).toContain('data-testid="orchestrator-requests-seen-toggle"');
    const iNeeds = panelHtml.indexOf('data-testid="orch-req-r-needs"');
    const iFin = panelHtml.indexOf('data-testid="orch-req-r-fin"');
    const iWork = panelHtml.indexOf('data-testid="orch-req-r-work"');
    expect(iNeeds).toBeGreaterThan(-1);
    expect(iFin).toBeGreaterThan(iNeeds);
    expect(iWork).toBeGreaterThan(iFin);
    expect(panelHtml).not.toContain('data-testid="orch-req-r-seen"');
    expect(panelHtml).not.toMatch(/topic|argoment/i);
  });
});
