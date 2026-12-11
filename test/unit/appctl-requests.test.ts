// app_requests Orchestrator tool (ADR 0384): returns the exact same ordered list, counts, and opt-in seen items.
import { describe, expect, it } from 'vitest';
import { requestsTool } from '../../src/main/appctl/requests';
import { sortRequests, type TrackedRequest } from '../../src/shared/requests';

const sample: TrackedRequest[] = [
  { id: 'r-seen', title: 'Old seen item', prompt: 'p1', state: 'seen', previousOutcome: 'finished', createdAt: 100, updatedAt: 200, stateAt: 200, unseen: false, orchestratorChatId: 'o1', threadIds: [], threads: [] },
  { id: 'r-work', title: 'Working task', prompt: 'p2', state: 'working', createdAt: 300, updatedAt: 400, stateAt: 400, unseen: false, orchestratorChatId: 'o1', threadIds: ['w1'], threads: [] },
  { id: 'r-needs', title: 'Needs answer', prompt: 'p3', state: 'needs_you', reason: 'Approve staging?', createdAt: 500, updatedAt: 600, stateAt: 600, unseen: false, orchestratorChatId: 'o1', threadIds: ['w2'], needsChatId: 'w2', threads: [] },
  { id: 'r-fin', title: 'Finished unseen', prompt: 'p4', state: 'finished', previousOutcome: 'finished', reason: 'All done', createdAt: 700, updatedAt: 800, stateAt: 800, unseen: true, orchestratorChatId: 'o1', threadIds: ['w3'], resultChatId: 'w3', threads: [] },
];

describe('app_requests tool', () => {
  it('returns active requests in exact screen order and hides seen unless requested', async () => {
    const tool = requestsTool({ list: () => sortRequests(sample), now: () => 1000 });
    const res = tool.run({}) as { counts: Record<string, number>; requests: TrackedRequest[]; lines: string[] };
    expect(res.requests.map(r => r.id)).toEqual(['r-needs', 'r-fin', 'r-work']);
    expect(res.counts.needsYou).toBe(1);
    expect(res.counts.unseen).toBe(1);
    expect(res.counts.seen).toBe(1);
    expect(res.lines[0]).toContain('[needs you]');

    const all = tool.run({ includeSeen: true, limit: 2 }) as { requests: TrackedRequest[] };
    expect(all.requests.map(r => r.id)).toEqual(['r-needs', 'r-fin']);

    const full = tool.run({ includeSeen: true }) as { requests: TrackedRequest[] };
    expect(full.requests.map(r => r.id)).toEqual(['r-needs', 'r-fin', 'r-work', 'r-seen']);
  });
});
