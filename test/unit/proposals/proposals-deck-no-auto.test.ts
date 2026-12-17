// Verifies ProposalsDeck does not render the removed «Applicate da sole» (data-testid="pd-auto") section even when
// auto-applied items and saved counts are present in the proposals state. Used by vitest unit suite.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ProposalsState } from '../../../src/shared/proposals';
import type * as ProposalsLib from '../../../src/renderer/lib/proposals';

vi.mock('../../../src/renderer/sb', () => ({ sb: { invoke: vi.fn(() => new Promise(() => {})), on: () => () => {} } }));

const stateWithAuto: ProposalsState = {
  at: 1791700000000,
  items: [],
  problems: [],
  auto: [
    {
      id: 'auto-1',
      card: 'candidate:demo-1',
      at: 1791700000000,
      group: 'skill',
      source: 'candidate',
      title: 'Release notes format',
      canUndo: true,
    },
  ],
  saved: 4,
};

vi.mock('../../../src/renderer/lib/proposals', async importOriginal => {
  const actual = await importOriginal<typeof ProposalsLib>();
  return {
    ...actual,
    useDeck: () => ({
      data: stateWithAuto,
      loading: false,
      error: null,
      count: 0,
      decided: [],
      refused: null,
    }),
  };
});

import { ProposalsDeck } from '../../../src/renderer/components/brain-model/ProposalsDeck';

describe('ProposalsDeck', () => {
  it('does not render data-testid="pd-auto" even when auto items and saved count are present', () => {
    const html = renderToStaticMarkup(createElement(ProposalsDeck));
    expect(html).toContain('data-testid="proposals-deck"');
    expect(html).not.toContain('data-testid="pd-auto"');
    expect(html).not.toContain('pd-auto-saved');
    expect(html).not.toContain('Release notes format');
  });
});
