// Open DecisionCard/RequestPanel image unification (ADR 0382): whether AskContext mounts on the card or not,
// the open card renders ONE single mergeQuestionImages slice (brief first, case/slash-deduped, capped at 8), and
// AskContext never renders a duplicate AskImages block alongside BriefEvidence.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { ChatItem, PendingRequest } from '../../src/shared/contract';

const storeState: { items: Record<string, ChatItem[]>; chats: Record<string, Record<string, unknown>> } = {
  items: {},
  chats: {},
};

vi.mock('../../src/renderer/store/store', () => ({
  useApp: (sel: (s: typeof storeState) => unknown) => sel(storeState),
  app: { get: () => ({ pending: [] }) },
  answer: vi.fn(),
  loadItems: vi.fn(),
}));
vi.mock('../../src/renderer/actions', () => ({ claimFocus: () => false, focusChat: vi.fn(), reqKey: (r: { id: string }) => r.id }));
vi.mock('../../src/renderer/lib/engines', () => ({ engineOf: () => null }));
vi.mock('../../src/renderer/lib/clock', () => ({ useNow: () => 100 }));
vi.mock('../../src/renderer/lib/markdown', () => ({ renderMarkdown: (s: string) => s, markdownParts: () => [] }));
vi.mock('../../src/renderer/lib/voice', () => ({ useVoiceQuestion: () => undefined }));
vi.mock('../../src/renderer/components/CodeBlock', () => ({ CodeBlock: () => null }));
vi.mock('../../src/renderer/components/CommandRequest', () => ({ CommandRequest: () => null }));
vi.mock('../../src/renderer/components/AgentAvatar', () => ({ AgentAvatar: () => null }));
vi.mock('../../src/renderer/components/SlideDeck', () => ({ SlideDeck: () => null }));
vi.mock('../../src/renderer/components/GenUi', () => ({ AskArtifacts: () => null, UiPreview: () => null, openFile: vi.fn() }));
vi.mock('../../src/renderer/components/ui', () => ({ Kbd: () => null }));
vi.mock('../../src/renderer/sb', () => ({ sb: { invoke: vi.fn(() => Promise.resolve({ kind: 'missing', reason: 'mock' })) } }));

import { RequestPanel } from '../../src/renderer/components/RequestPanel';

const figcaptions = (html: string): string[] =>
  Array.from(html.matchAll(/<figcaption[^>]*>([^<]*)<\/figcaption>/g), m => m[1]!);

const countImgGroups = (html: string): number =>
  (html.match(/data-testid="[^"]*-imgs"/g) ?? []).length;

const fileLinkLabels = (html: string): string[] =>
  Array.from(html.matchAll(/data-testid="[^"]*-ctx-link-\d+"[^>]*>[\s\S]*?<span>([^<]*)<\/span>/g), m => m[1]!);

function makeFixture(opts: { isOrchestrator: boolean; inlinePaths: string[]; briefImages: { path: string; caption: string }[] }): PendingRequest {
  storeState.chats = {
    c1: { id: 'c1', title: 'Worker', isOrchestrator: opts.isOrchestrator },
  };
  storeState.items = {
    c1: [
      { kind: 'user', id: 'u1', at: 1, text: 'Controlla' } as ChatItem,
      { kind: 'assistant', id: 'a1', at: 2, text: 'Ho catturato C:\\shots\\prose-only.png nella chat.' } as ChatItem,
      {
        kind: 'artifact',
        id: 'art-b1',
        key: 'b1',
        at: 3,
        title: 'Visual check',
        summary: 'Summary',
        target: 'next-ask',
        askId: 'q1',
        ui: {
          component: 'brief',
          props: {
            done: ['Captured shots'],
            ifYes: 'Proceed',
            ifNo: 'Stop',
            images: opts.briefImages,
          },
        },
      } as unknown as ChatItem,
    ],
  };
  return {
    id: 'q1',
    chatId: 'c1',
    type: 'question',
    tool: 'AskUserQuestion',
    title: 'Approvi le schermate?',
    detail: '',
    input: {},
    at: 4,
    questions: [{
      question: `Approvi le schermate? ${opts.inlinePaths.map((p, i) => `![Inline ${i + 1}](${p})`).join(' ')}`,
      multiSelect: false,
      options: [{ label: 'Sì (consigliato)' }, { label: 'No' }],
    }],
  } as unknown as PendingRequest;
}

it('renders one canonical 8-image brief-first list with 4 brief + 8 inline images, both with and without AskContext', () => {
  const briefImages = [1, 2, 3, 4].map(i => ({ path: `C:\\shots\\brief-${i}.png`, caption: `Brief ${i}` }));
  const inline8 = [1, 2, 3, 4, 5, 6, 7, 8].map(i => `C:\\shots\\inline-${i}.png`);
  const expected = ['Brief 1', 'Brief 2', 'Brief 3', 'Brief 4', 'Inline 1', 'Inline 2', 'Inline 3', 'Inline 4'];

  // Case 1: work chat in window (AskContext mounted alongside BriefEvidence)
  const reqWithCtx = makeFixture({ isOrchestrator: false, briefImages, inlinePaths: inline8 });
  const htmlWithCtx = renderToStaticMarkup(createElement(RequestPanel, { req: reqWithCtx, variant: 'window', testid: 'rp', ctxOpen: true }));
  expect(htmlWithCtx).toContain('data-testid="rp-ctx"');
  expect(countImgGroups(htmlWithCtx)).toBe(1);
  expect(figcaptions(htmlWithCtx)).toEqual(expected);
  // Shown inline images 1-4 are not duplicated as file links; overflow inline images 5-8 remain reachable as file links
  const links = fileLinkLabels(htmlWithCtx);
  for (let i = 1; i <= 4; i++) expect(links).not.toContain(`inline-${i}.png`);
  for (let i = 5; i <= 8; i++) expect(links).toContain(`inline-${i}.png`);

  // Case 2: Orchestrator ownAbove in window (AskContext not mounted)
  const reqNoCtx = makeFixture({ isOrchestrator: true, briefImages, inlinePaths: inline8 });
  const htmlNoCtx = renderToStaticMarkup(createElement(RequestPanel, { req: reqNoCtx, variant: 'window', testid: 'rp', ctxOpen: true }));
  expect(htmlNoCtx).not.toContain('data-testid="rp-ctx"');
  expect(countImgGroups(htmlNoCtx)).toBe(1);
  expect(figcaptions(htmlNoCtx)).toEqual(expected);
  // Brief block stays the single owner (never reversed extraImages-before-brief)
  expect(htmlNoCtx.indexOf('data-testid="rp-brief"')).toBeLessThan(htmlNoCtx.indexOf('data-testid="rp-imgs"'));

  // Case 3: overlapping duplicate in mixed slash/case/file:// form is deduplicated cleanly
  const inlineWithOverlap = ['file:///C:/shots/brief-2.png', 'C:/shots/BRIEF-4.PNG', ...inline8.slice(0, 6)];
  const expectedOverlap = ['Brief 1', 'Brief 2', 'Brief 3', 'Brief 4', 'Inline 3', 'Inline 4', 'Inline 5', 'Inline 6'];
  const reqDupWithCtx = makeFixture({ isOrchestrator: false, briefImages, inlinePaths: inlineWithOverlap });
  const htmlDupWithCtx = renderToStaticMarkup(createElement(RequestPanel, { req: reqDupWithCtx, variant: 'window', testid: 'rp', ctxOpen: true }));
  expect(countImgGroups(htmlDupWithCtx)).toBe(1);
  expect(figcaptions(htmlDupWithCtx)).toEqual(expectedOverlap);

  const reqDupNoCtx = makeFixture({ isOrchestrator: true, briefImages, inlinePaths: inlineWithOverlap });
  const htmlDupNoCtx = renderToStaticMarkup(createElement(RequestPanel, { req: reqDupNoCtx, variant: 'window', testid: 'rp', ctxOpen: true }));
  expect(countImgGroups(htmlDupNoCtx)).toBe(1);
  expect(figcaptions(htmlDupNoCtx)).toEqual(expectedOverlap);
});
