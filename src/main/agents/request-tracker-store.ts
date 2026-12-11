// Persistence for the Orchestrator's tracked requests in <userData>/orchestrator-requests.json (ADR 0384).
// Keeps active and recent seen requests across restarts using atomic writes from agents/local-store.ts (never silently
// overwrites a corrupt file; caps stored rows). Used by agents/request-tracker.ts; unit tests: test/unit/agents/request-tracker.test.ts.
import path from 'node:path';
import type { TrackedRequest, TrackedRequestState } from '../../shared/requests';
import { cleanOrphanTmps, readLocal, writeLocal } from './local-store';
import { errText, log } from '../log';

export interface StoredTrackedRequest extends TrackedRequest {
  startedWorking?: boolean;
  orchestratorTurnOutcome?: 'ok' | 'error' | 'interrupted';
}

const VALID_STATES = new Set<TrackedRequestState>(['asked', 'working', 'needs_you', 'finished', 'blocked', 'seen']);
export const MAX_STORED_REQUESTS = 100;

function validRequest(raw: unknown): StoredTrackedRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id || typeof r.title !== 'string' || typeof r.orchestratorChatId !== 'string') return null;
  if (typeof r.state !== 'string' || !VALID_STATES.has(r.state as TrackedRequestState)) return null;
  if (typeof r.createdAt !== 'number' || typeof r.updatedAt !== 'number' || typeof r.stateAt !== 'number') return null;
  return {
    id: r.id,
    title: r.title,
    prompt: typeof r.prompt === 'string' ? r.prompt : r.title,
    state: r.state as TrackedRequestState,
    ...(r.previousOutcome === 'finished' || r.previousOutcome === 'blocked' ? { previousOutcome: r.previousOutcome } : {}),
    ...(typeof r.reason === 'string' && r.reason ? { reason: r.reason } : {}),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    stateAt: r.stateAt,
    unseen: r.unseen === true,
    orchestratorChatId: r.orchestratorChatId,
    ...(typeof r.userItemId === 'string' ? { userItemId: r.userItemId } : {}),
    threadIds: Array.isArray(r.threadIds) ? r.threadIds.filter((x): x is string => typeof x === 'string') : [],
    threads: Array.isArray(r.threads) ? r.threads.filter((x): x is StoredTrackedRequest['threads'][number] => !!x && typeof x === 'object' && typeof (x as { chatId?: unknown }).chatId === 'string') : [],
    ...(typeof r.needsChatId === 'string' ? { needsChatId: r.needsChatId } : {}),
    ...(typeof r.resultChatId === 'string' ? { resultChatId: r.resultChatId } : {}),
    ...(typeof r.lastSeenAt === 'number' ? { lastSeenAt: r.lastSeenAt } : {}),
    ...(r.startedWorking === true ? { startedWorking: true } : {}),
    ...(r.orchestratorTurnOutcome === 'ok' || r.orchestratorTurnOutcome === 'error' || r.orchestratorTurnOutcome === 'interrupted' ? { orchestratorTurnOutcome: r.orchestratorTurnOutcome } : {}),
  };
}

/** Keeps all non-seen requests plus newest seen requests up to MAX_STORED_REQUESTS. */
export function pruneRequests(list: readonly StoredTrackedRequest[], max = MAX_STORED_REQUESTS): StoredTrackedRequest[] {
  if (list.length <= max) return [...list];
  const active = list.filter(r => r.state !== 'seen').sort((a, b) => b.updatedAt - a.updatedAt);
  const seen = list.filter(r => r.state === 'seen').sort((a, b) => b.updatedAt - a.updatedAt);
  return [...active, ...seen].slice(0, max);
}

export class RequestTrackerStore {
  readonly file: string | null;
  constructor(userData: string | null) {
    this.file = userData ? path.join(userData, 'orchestrator-requests.json') : null;
    if (this.file) cleanOrphanTmps(this.file);
  }

  load(): StoredTrackedRequest[] {
    if (!this.file) return [];
    try {
      const raw = readLocal(this.file);
      if (raw === undefined) return [];
      const arr = Array.isArray(raw) ? raw : (raw as { requests?: unknown }).requests;
      if (!Array.isArray(arr)) return [];
      return arr.map(validRequest).filter((x): x is StoredTrackedRequest => x !== null);
    } catch (e) {
      log.warn('agents', 'orchestrator requests store unreadable', { cause: errText(e), hint: 'starting with an empty tracked requests list' });
      return [];
    }
  }

  save(requests: readonly StoredTrackedRequest[]): void {
    if (!this.file) return;
    try {
      writeLocal(this.file, { version: 1, requests: pruneRequests(requests) });
    } catch (e) {
      log.warn('agents', 'orchestrator requests not saved', { cause: errText(e), hint: 'check userData directory permissions' });
    }
  }
}
