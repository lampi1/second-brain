// Unread state for settled non-Orchestrator chats (Opzione 1): a finished turn or report newer than seenAt marks the
// agent unread in the Grindhouse/Orchestrator until the user opens it or calls chat:markSeen. Used by
// main/appctl/digest.ts, main/chats/manager.ts, main/demo.ts and the renderer unread indicators.
import type { ChatSummary } from './contract';

const BUSY_STATES = new Set<ChatSummary['state']>(['starting', 'running', 'waiting']);

/** Latest non-interrupted finish or explicit agent report timestamp on a chat (0 = never settled). */
export function chatFinishedAt(c: Pick<ChatSummary, 'lastResult' | 'run' | 'delegation'>): number {
  return Math.max(
    c.lastResult && !c.lastResult.interrupted ? c.lastResult.at : 0,
    c.run?.report?.at ?? 0,
    c.delegation?.result?.at ?? 0,
  );
}

/** Whether a non-Orchestrator chat has finished work newer than its last `seenAt`. */
export function isChatUnread(
  c: Pick<ChatSummary, 'isOrchestrator' | 'state' | 'queued' | 'lastResult' | 'run' | 'delegation' | 'seenAt'>,
): boolean {
  if (c.isOrchestrator || BUSY_STATES.has(c.state) || !!c.queued) return false;
  const at = chatFinishedAt(c);
  return at > 0 && (c.seenAt === undefined || at > c.seenAt);
}
