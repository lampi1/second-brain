// RunSurface exports only RunChips (no RunOutcomeControl rating row) and renders run provenance chips cleanly.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AgentRun } from '../../src/shared/agents';

vi.mock('../../src/renderer/store/agents', () => ({
  useAgents: () => ({ catalog: { profiles: [{ id: 'artisan', trial: { version: 3 } }] } }),
}));

import * as RunSurface from '../../src/renderer/components/RunSurface';

describe('RunSurface', () => {
  it('does not export RunOutcomeControl and renders RunChips provenance badges', () => {
    expect('RunOutcomeControl' in RunSurface).toBe(false);
    const run = {
      runId: 'r1',
      chatId: 'c1',
      agentId: 'artisan',
      version: 3,
      goal: 'Test',
      startedBy: 'orchestrator',
      startedAt: 1,
      costUsd: 0,
      tokens: null,
      counters: { questions: 0, permissions: 0, commands: 0, reopened: 0, contextPeak: null },
    } as AgentRun;
    const html = renderToStaticMarkup(createElement(RunSurface.RunChips, { run }));
    expect(html).toContain('data-testid="run-chips"');
    expect(html).toContain('v3');
    expect(html).toContain('auto');
    expect(html).toContain('In prova');
  });
});
