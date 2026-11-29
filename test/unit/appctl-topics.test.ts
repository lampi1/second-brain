// The Orchestrator's topic tool (appctl/topics.ts, ADR 0377) on the real store and service: list, rename (its messages
// and chats follow, the light model never renames it back), merge, close (off the tabs, back with a new message), reopen.
import { describe, expect, it } from 'vitest';
import { OrchestratorTopicStore } from '../../src/main/agents/orchestrator-topic-store';
import { OrchestratorTopicService } from '../../src/main/agents/orchestrator-topic-service';
import { topicsTool } from '../../src/main/appctl/topics';

const NOW = 1_800_000_000_000;
function setup() {
  let now = NOW;
  const store = new OrchestratorTopicStore(null, () => now);
  const svc = new OrchestratorTopicService({ store, now: () => now });
  const renamed: [string, string][] = [];
  svc.setRenamed((f, t) => renamed.push([f, t]));
  store.touch('Secondo performance guadagnamo', NOW, 'performance su linux', 'provisional');
  store.mark('e secondo te in performance ne guadagnamo?', NOW, 'Secondo performance guadagnamo', 'new', 'u1');
  store.touch('Air Linux', NOW + 1, 'air', 'provisional');
  store.mark('e su linux air va?', NOW + 1, 'Air Linux', 'new', 'u2');
  store.touch('Redis Azure', NOW + 2, 'redis', 'user');
  const tool = topicsTool({ list: () => svc.list('o').topics, messages: l => svc.messages(l), rename: (f, t) => svc.rename('o', f, t), setOpen: (l, o) => svc.setOpen('o', l, o) });
  return { store, svc, tool, renamed, at: (t: number) => { now = t; } };
}
const run = (tool: ReturnType<typeof topicsTool>, a: Record<string, unknown>) => tool.run(a) as Record<string, unknown>;

describe('app_topics', () => {
  it('lists every topic with its messages', () => {
    const { tool } = setup();
    const out = run(tool, { action: 'list' }).topics as { topic: string; messages: number; open: boolean }[];
    expect(out.map(t => t.topic)).toEqual(['Redis Azure', 'Air Linux', 'Secondo performance guadagnamo']);
    expect(out.find(t => t.topic === 'Air Linux')).toMatchObject({ messages: 1, open: true });
  });
  it('renames: the messages follow, and the app never renames it back', () => {
    const { tool, store, renamed } = setup();
    run(tool, { action: 'rename', topic: 'secondo performance guadagnamo', to: 'Air su Linux · prestazioni' });
    expect(renamed).toEqual([['Secondo performance guadagnamo', 'Air su Linux · prestazioni']]);
    expect(store.recall('x', NOW, 'u1')?.topic).toBe('Air su Linux · prestazioni');
    expect(store.rename('Air su Linux · prestazioni', 'Altro')).toBeNull();
    expect(store.unnamed()).toEqual([{ label: 'Air Linux', gist: 'air' }]);
    expect(() => run(tool, { action: 'rename', topic: 'Nessuno', to: 'X y' })).toThrow(/sconosciuto/);
    expect(() => run(tool, { action: 'rename', topic: 'AIR LINUX', to: 'x'.repeat(40) })).toThrow(/troppo lungo/);
  });
  it('merges several into one, a user topic too', () => {
    const { tool, store } = setup();
    const out = run(tool, { action: 'merge', topics: ['Secondo performance guadagnamo', 'Air Linux', 'Redis Azure'], into: 'Air Linux' });
    expect(out.merged).toEqual({ from: ['Secondo performance guadagnamo', 'Air Linux', 'Redis Azure'], into: 'Air Linux' });
    expect(store.list().map(t => t.label)).toEqual(['Air Linux']);
    expect(store.messages('Air Linux')).toBe(2);
  });
  it('closes: off the open ones, back with a new message or reopen', () => {
    const t = setup();
    run(t.tool, { action: 'close', topics: ['Air Linux', 'Redis Azure'] });
    expect(t.store.openLabels()).toEqual(['Secondo performance guadagnamo']);
    // the closing turn's own replies and a chat linked to it keep it closed; a later message of his opens it
    t.at(NOW + 100);
    t.store.touch('Air Linux', NOW + 100, 'ok grazie');
    t.store.linkChat('c1', 'Air Linux');
    expect(t.store.openLabels()).not.toContain('Air Linux');
    t.at(NOW + 20 * 60_000);
    t.store.touch('Air Linux', NOW + 20 * 60_000, 'e air su linux allora?');
    expect(t.store.openLabels()).toContain('Air Linux');
    // a newer topic merged into a closed one opens it
    run(t.tool, { action: 'close', topics: ['Redis Azure'] });
    t.store.touch('Redis prezzi', NOW + 30 * 60_000, 'quanto costa redis', 'provisional');
    run(t.tool, { action: 'merge', topics: ['Redis prezzi'], into: 'Redis Azure' });
    expect(t.store.openLabels()).toContain('Redis Azure');
    run(t.tool, { action: 'close', topics: ['Redis Azure'] });
    run(t.tool, { action: 'reopen', topic: 'Redis Azure' });
    expect(t.store.openLabels()).toContain('Redis Azure');
  });
});
