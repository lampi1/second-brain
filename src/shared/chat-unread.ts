// Unread state for settled non-Orchestrator chats (Opzione 1): a finished turn or report newer than seenAt marks the
// agent unread in the Grindhouse/Orchestrator until the user opens it or calls chat:markSeen; catchUpAttention aggregates
// non-noisy held items and open root unread chats without double-counting. Used by main/appctl/digest.ts,
// main/chats/manager.ts, main/demo.ts, main/wiring-shared.ts and the renderer unread/catch-up indicators.
import type { ChatSummary, HeldNewsItem } from './contract';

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

export type CatchUpChat = Pick<
  ChatSummary,
  'id' | 'closedAt' | 'parentId' | 'isOrchestrator' | 'state' | 'queued' | 'lastResult' | 'run' | 'delegation' | 'seenAt'
>;

export interface CatchUpAttention {
  held: number;
  unread: number;
  total: number;
}

/** Counts actionable "Aggiornami" attention items across held news and open unread chats, excluding 'started',
 *  delegated child chats (`parentId`), and plans, and deduplicating by `chatId`. */
export function catchUpAttention(
  heldItems: readonly Pick<HeldNewsItem, 'chatId' | 'kind'>[],
  chats: Readonly<Record<string, CatchUpChat>> | readonly CatchUpChat[],
): CatchUpAttention {
  const list = Array.isArray(chats) ? chats : Object.values(chats);
  const byId = Array.isArray(chats) ? new Map(list.map(c => [c.id, c] as const)) : null;
  const getChat = (id: string): CatchUpChat | undefined =>
    byId ? byId.get(id) : (chats as Readonly<Record<string, CatchUpChat>>)[id];

  const seenChatIds = new Set<string>();
  let held = 0;
  for (const item of heldItems) {
    if (item.kind === 'started') continue;
    if (item.chatId) {
      if (getChat(item.chatId)?.parentId) continue;
      if (seenChatIds.has(item.chatId)) continue;
      seenChatIds.add(item.chatId);
    }
    held++;
  }

  let unread = 0;
  for (const c of list) {
    if (!c || c.closedAt || c.parentId || seenChatIds.has(c.id)) continue;
    if (!isChatUnread(c)) continue;
    seenChatIds.add(c.id);
    unread++;
  }

  return { held, unread, total: held + unread };
}
