// app_requests (ADR 0384): returns the Orchestrator's ordered list of tracked user requests (the exact same list shown
// in the Orchestrator column: needs_you -> unseen finished/blocked -> working -> asked; seen excluded unless
// includeSeen is true). Mounted on the Orchestrator's endpoint by appctl/tools.ts; unit tests: test/unit/appctl-requests.test.ts.
import type { TrackedRequest, TrackedRequestState } from '../../shared/requests';

interface Tool {
  name: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean };
  run(a: Record<string, unknown>): object;
}

export interface RequestsToolDeps {
  list(): TrackedRequest[];
  now?: () => number;
}

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

const STATE_LABEL: Record<TrackedRequestState, string> = {
  needs_you: 'needs you',
  finished: 'finished (unseen)',
  blocked: 'blocked (unseen)',
  working: 'working',
  asked: 'asked',
  seen: 'seen',
};

function formatAge(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

function stateText(r: TrackedRequest): string {
  if (r.state === 'finished' && !r.unseen) return 'finished';
  if (r.state === 'blocked' && !r.unseen) return 'blocked';
  return STATE_LABEL[r.state];
}

export function requestsTool(d: RequestsToolDeps): Tool {
  const nowFn = d.now ?? (() => Date.now());
  return {
    name: 'app_requests',
    description: 'Read the Orchestrator\'s ordered list of tracked user requests (same list shown on screen: needs_you first, then unseen finished/blocked, then working, then asked; seen requests excluded unless includeSeen is true). Call this when the user asks "where are we" / "a che punto siamo" or on resume so your answer matches the screen.',
    inputSchema: {
      type: 'object',
      properties: {
        includeSeen: { type: 'boolean', description: 'Include already-seen requests (default false).' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: `Max items to return (default ${DEFAULT_LIMIT}).` },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    run: a => {
      const includeSeen = a.includeSeen === true;
      const rawLimit = typeof a.limit === 'number' && Number.isFinite(a.limit) ? Math.trunc(a.limit) : DEFAULT_LIMIT;
      const limit = Math.max(1, Math.min(MAX_LIMIT, rawLimit));
      const now = nowFn();
      const all = d.list();
      const filtered = (includeSeen ? all : all.filter(r => r.state !== 'seen')).slice(0, limit);
      const counts = {
        total: all.length,
        active: all.filter(r => r.state !== 'seen').length,
        needsYou: all.filter(r => r.state === 'needs_you').length,
        unseen: all.filter(r => (r.state === 'finished' || r.state === 'blocked') && r.unseen).length,
        working: all.filter(r => r.state === 'working').length,
        asked: all.filter(r => r.state === 'asked').length,
        seen: all.filter(r => r.state === 'seen').length,
      };
      const requests = filtered.map(r => ({
        id: r.id,
        title: r.title,
        state: r.state,
        unseen: r.unseen,
        age: formatAge(r.stateAt, now),
        createdAt: r.createdAt,
        stateAt: r.stateAt,
        ...(r.reason ? { reason: r.reason } : {}),
        ...(r.needsChatId ? { needsChatId: r.needsChatId } : {}),
        ...(r.resultChatId ? { resultChatId: r.resultChatId } : {}),
        threads: r.threads.map(th => ({ chatId: th.chatId, title: th.title, ...(th.roleName ? { role: th.roleName } : {}), state: th.state })),
      }));
      const lines = filtered.map(r => {
        const ths = r.threads.map(th => `${th.title} (${th.state})`).join(', ');
        return `- [${stateText(r)}] ${r.title} (${formatAge(r.stateAt, now)})${r.reason ? ` — ${r.reason}` : ''}${ths ? ` · threads: ${ths}` : ''}`;
      });
      return { counts, requests, lines };
    },
  };
}
