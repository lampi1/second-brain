// The Orchestrator's topic tabs (TopicBar.tsx, ADR 0375): the state each tab shows (in progress while a chat of the
// topic works, waits or follows its plan; done once all its chats finished; nothing without chats) and the tabs' order
// (the picked one, then the topics touched in the last day, newest first; older ones only in the menu).
import { describe, expect, it, vi } from 'vitest';
vi.mock('../../src/renderer/sb', () => ({ sb: {} }));
import { tabLabels, topicState, TAB_RECENT_MS } from '../../src/renderer/components/TopicBar';

const NOW = 1_800_000_000_000;
const chat = (o: Record<string, unknown>) => ({ state: 'idle', pending: 0, ...o }) as never;

describe('the topic tabs', () => {
  it('say the state of each topic\'s work', () => {
    const chats = {
      run: chat({ state: 'running' }), wait: chat({ state: 'idle', pending: 1 }), idle: chat({}),
      plan: chat({ plan: { steps: [{ state: 'done' }, { state: 'now' }] } }), planDone: chat({ plan: { steps: [{ state: 'done' }, { state: 'cancelled' }] } }),
      gone: chat({ state: 'running', closedAt: 1 }), waited: chat({ state: 'running', userWait: { since: 1, doneAt: 2 } }),
    };
    expect(topicState([], chats)).toBeNull();
    expect(topicState(['missing'], chats)).toBeNull();
    expect(topicState(['run'], chats)).toBe('run');
    expect(topicState(['idle', 'wait'], chats)).toBe('run');
    expect(topicState(['plan'], chats)).toBe('run');
    expect(topicState(['idle', 'planDone', 'gone', 'waited'], chats)).toBe('done');
  });
  it('put the picked topic first, then the ones touched in the last day, newest first', () => {
    const stored = [
      { label: 'Vecchio', lastAt: NOW - TAB_RECENT_MS - 1, open: true },
      { label: 'Air su Linux · prestazioni', lastAt: NOW - 10, open: true },
      { label: 'Redis gestito su Azure', lastAt: NOW - 5, open: true },
      { label: 'Chiuso', lastAt: NOW - 1, open: false },
    ];
    expect(tabLabels(stored, [], '', NOW)).toEqual(['Redis gestito su Azure', 'Air su Linux · prestazioni']);
    expect(tabLabels(stored, [], 'Vecchio', NOW)).toEqual(['Vecchio', 'Redis gestito su Azure', 'Air su Linux · prestazioni']);
    expect(tabLabels([], ['Fatture', 'Login Air'], '', NOW)).toEqual(['Login Air', 'Fatture']);
  });
});
