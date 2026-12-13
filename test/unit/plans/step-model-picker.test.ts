// Per-step engine, model and effort override via ModelPicker ('planStep' scope, 2026-12-13): excludes off and
// untrusted engines, saves a custom TaskRouting onto the todo step via plans:change, and resets back to the role
// default with routing: null.
import type * as React from 'react';
import type { ReactElement, ReactNode } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentCatalog } from '../../../src/shared/agents';

const hook = vi.hoisted(() => ({
  values: [] as unknown[],
  refs: [] as { current: unknown }[],
  cursor: 0,
  refCursor: 0,
  invoke: vi.fn(async () => ({})),
  toast: vi.fn(),
  catalog: {
    profiles: [
      { id: 'artisan', name: 'Artisan', engine: 'claude', model: 'claude-sonnet-4-6', effort: 'high' },
    ],
    models: [
      { engine: 'claude', label: 'Claude Code', enabled: true, trusted: true, effort: true, maxContext: true, source: 'registry', installed: true, authenticated: true, defaultModel: true, modelSelectable: true, modelReason: null, models: [{ id: 'claude-sonnet-4-6', name: 'Sonnet 4.6', efforts: ['low', 'medium', 'high'] }, { id: 'claude-opus-4-6', name: 'Opus 4.6', efforts: ['medium', 'high', 'max'] }] },
      { engine: 'codex', label: 'Codex', enabled: true, trusted: true, effort: true, maxContext: true, source: 'registry', installed: true, authenticated: true, defaultModel: true, modelSelectable: true, modelReason: null, models: [{ id: 'gpt-5.3-codex', name: 'GPT-5.3 Codex', efforts: ['low', 'medium', 'high', 'xhigh'] }] },
      { engine: 'cursor', label: 'Cursor', enabled: true, trusted: false, effort: false, maxContext: false, source: 'registry', installed: true, authenticated: true, defaultModel: true, modelSelectable: true, modelReason: null, models: [{ id: 'cursor-1', name: 'Cursor' }] },
      { engine: 'opencode', label: 'OpenCode', enabled: false, trusted: true, effort: false, maxContext: false, source: 'registry', installed: true, authenticated: true, defaultModel: true, modelSelectable: true, modelReason: null, models: [{ id: 'oc-1', name: 'OpenCode' }] },
    ],
  } as unknown as AgentCatalog,
}));

vi.mock('react', async original => ({
  ...await original<typeof React>(),
  useState: (initial: unknown) => {
    const i = hook.cursor++;
    if (!(i in hook.values)) hook.values[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [hook.values[i], (value: unknown) => { hook.values[i] = typeof value === 'function' ? (value as (prev: unknown) => unknown)(hook.values[i]) : value; }];
  },
  useRef: (initial: unknown) => hook.refs[hook.refCursor++] ??= { current: initial },
  useEffect: () => {},
  useMemo: (fn: () => unknown) => fn(),
}));
vi.mock('../../../src/renderer/sb', () => ({ sb: { invoke: hook.invoke, on: () => () => {} } }));
vi.mock('../../../src/renderer/store/agents', () => ({
  useAgents: () => ({ catalog: hook.catalog, error: null }),
  refreshAgents: vi.fn(),
  refreshModelLists: vi.fn(),
  saveAgent: vi.fn(),
}));
vi.mock('../../../src/renderer/store/store', () => ({
  useApp: () => ({ engines: [] }),
  setChat: vi.fn(),
}));
vi.mock('../../../src/renderer/store/ui', () => ({ toast: hook.toast }));
vi.mock('../../../src/renderer/lib/engines', () => ({
  engineName: (h: string) => ({ claude: 'Claude Code', codex: 'Codex', cursor: 'Cursor', opencode: 'OpenCode' }[h] ?? h),
}));
vi.mock('../../../src/renderer/components/ui', () => ({
  Popover: ({ open, children, label, testid }: { open: boolean; children: ReactNode; label: string; testid: string }) =>
    (open ? { type: 'div', key: null, props: { 'aria-label': label, 'data-testid': testid, children } } : null) as unknown as ReactElement,
}));

import { setLang } from '../../../src/renderer/i18n';
import { ModelPicker, startOf } from '../../../src/renderer/components/ModelPicker';

vi.stubGlobal('window', { sb: { invoke: hook.invoke, on: () => () => {} } });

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
  hook.values = [];
  hook.refs = [];
  hook.invoke.mockReset().mockResolvedValue({});
  hook.toast.mockReset();
});

describe('ModelPicker planStep scope', () => {
  it('initializes pick state from resolved step routing', () => {
    expect(startOf({
      kind: 'planStep',
      planId: 'pl_1',
      stepId: 's1',
      stepTitle: 'Scrivi test',
      resolved: { engine: 'codex', model: 'gpt-5.3-codex', effort: 'xhigh', overridden: true },
    })).toEqual({ engine: 'codex', id: 'gpt-5.3-codex', effort: 'xhigh' });
  });

  it('excludes off/untrusted engines, saves custom routing, and resets override to role default', async () => {
    const onClose = vi.fn();
    const render = () => {
      hook.cursor = hook.refCursor = 0;
      const root = ModelPicker({
        anchor: { current: null },
        open: true,
        onClose,
        testid: 'step-picker',
        scope: {
          kind: 'planStep',
          planId: 'pl_9',
          stepId: 'step_2',
          stepTitle: 'Implementa cache',
          resolved: { engine: 'claude', model: 'claude-sonnet-4-6', effort: 'high', overridden: true },
        },
      });
      const all = walk(root);
      const byId = (id: string) => all.find(e => e.props['data-testid'] === id || e.props.testid === id);
      return { all, byId };
    };

    let view = render();
    // Ready/trusted engines appear; untrusted (cursor) and off (opencode) are excluded.
    expect(view.byId('step-picker-row-codex-gpt-5.3-codex')).toBeDefined();
    expect(view.byId('step-picker-row-cursor-cursor-1')).toBeUndefined();
    expect(view.byId('step-picker-row-opencode-oc-1')).toBeUndefined();

    // Select codex gpt-5.3-codex -> pick effort xhigh -> apply to step.
    (view.byId('step-picker-row-codex-gpt-5.3-codex')!.props.onClick as () => void)();
    view = render();
    (view.byId('step-picker-effort-xhigh')!.props.onClick as () => void)();
    view = render();
    (view.byId('step-picker-apply-step')!.props.onClick as () => void)();
    await settle();

    expect(hook.invoke).toHaveBeenCalledWith('plans:change', {
      id: 'pl_9',
      change: { steps: [{ op: 'set', step: 'step_2', routing: { engine: 'codex', model: 'gpt-5.3-codex', effort: 'xhigh' } }] },
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    // Reset override back to role default with routing: null.
    hook.invoke.mockClear();
    onClose.mockClear();
    view = render();
    (view.byId('step-picker-reset-step')!.props.onClick as () => void)();
    await settle();

    expect(hook.invoke).toHaveBeenCalledWith('plans:change', {
      id: 'pl_9',
      change: { steps: [{ op: 'set', step: 'step_2', routing: null }] },
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hides tree-excluded engines such as codex when excludedEngines is supplied', () => {
    hook.cursor = hook.refCursor = 0;
    const root = ModelPicker({
      anchor: { current: null },
      open: true,
      onClose: vi.fn(),
      testid: 'step-picker',
      scope: {
        kind: 'planStep',
        planId: 'pl_9',
        stepId: 'step_2',
        stepTitle: 'Implementa cache',
        resolved: { engine: 'claude', model: 'claude-sonnet-4-6', effort: 'high', overridden: false },
        excludedEngines: ['codex'],
      },
    });
    const all = walk(root);
    const byId = (id: string) => all.find(e => e.props['data-testid'] === id || e.props.testid === id);
    expect(byId('step-picker-row-claude-claude-sonnet-4-6')).toBeDefined();
    expect(byId('step-picker-row-codex-gpt-5.3-codex')).toBeUndefined();
  });
});
