// «Attività pianificate» (ADR 0374): the real zero-token Teams reader (`@shayanline/msteams-mcp`). Reads
// `teams_get_activity` (skipping `reaction` noise) and, unless `mentionsOnly`, also checks `teams_get_unread` and
// fetches up to TEAMS_UNREAD_MAX threads with `teams_get_thread` (`markRead: false`, skipping `isFromMe`). Combines and
// deduplicates items by key (preferring `mentionsMe: true` and richer metadata). Never calls write tools, never marks
// messages read. Re-exported from mcp.ts; tests: test/unit/activities-sources.test.ts.
import type { ActivityItem, ActivityReadResult, ActivitySourceReader } from '../../../shared/activities';
import {
  MCP_READ_ONLY_TOOLS,
  disconnectedError,
  extractMcpError,
  failureText,
  first,
  isObj,
  payloadOf,
  resolveServer,
  rowsOf,
  senderOf,
  str,
  timeOf,
  type McpCallResult,
  type McpReaderDeps,
} from './mcp';

export const TEAMS_ACTIVITY_LIMIT = 30;
export const TEAMS_UNREAD_MAX = 10;
export const TEAMS_THREAD_LIMIT = 5;

interface UnreadConv { conversationId: string; displayName: string; lastMessageFrom: string }

function parseTeamsActivity(payload: unknown, now: number): ActivityItem[] {
  const rows = isObj(payload) && Array.isArray(payload.activities) ? payload.activities.filter(isObj) : rowsOf(payload);
  const out: ActivityItem[] = [];
  for (const o of rows) {
    const type = str(o.type);
    if (type === 'reaction') continue;
    const key = str(first(o, ['id', 'activityId', 'messageId']));
    if (!key) continue;
    const url = str(first(o, ['activityLink', 'webUrl', 'url']));
    out.push({
      key,
      at: timeOf(first(o, ['timestamp', 'createdDateTime', 'createdAt', 'at', 'date']), now),
      from: senderOf(first(o, ['sender', 'from', 'author'])),
      title: str(first(o, ['topic', 'chatTopic', 'title', 'subject'])) || 'Teams',
      text: str(first(o, ['content', 'text', 'preview', 'body', 'message'])),
      unread: true,
      mentionsMe: type === 'mention',
      ...(url ? { url } : {}),
    });
  }
  return out;
}

function asConvs(list: unknown): UnreadConv[] {
  if (!Array.isArray(list)) return [];
  const out: UnreadConv[] = [];
  for (const raw of list) {
    if (!isObj(raw)) continue;
    const conversationId = str(first(raw, ['conversationId', 'id', 'chatId']));
    if (!conversationId) continue;
    out.push({
      conversationId,
      displayName: str(first(raw, ['displayName', 'topic', 'name', 'title'])),
      lastMessageFrom: senderOf(first(raw, ['lastMessageFrom', 'from', 'sender'])),
    });
  }
  return out;
}

function selectUnreadConversations(payload: unknown, subjectWords: readonly string[]): UnreadConv[] {
  if (!isObj(payload)) return [];
  const seen = new Set<string>();
  const all: UnreadConv[] = [];
  for (const c of [...asConvs(payload.chats), ...asConvs(payload.channels)]) {
    if (seen.has(c.conversationId)) continue;
    seen.add(c.conversationId);
    all.push(c);
  }
  const needles = subjectWords.map(w => w.toLowerCase()).filter(Boolean);
  if (!needles.length) return all.slice(0, TEAMS_UNREAD_MAX);
  const matching: UnreadConv[] = [];
  const rest: UnreadConv[] = [];
  for (const c of all) {
    const name = c.displayName.toLowerCase();
    (needles.some(n => name.includes(n)) ? matching : rest).push(c);
  }
  return [...matching, ...rest].slice(0, TEAMS_UNREAD_MAX);
}

function parseTeamsThread(payload: unknown, conv: UnreadConv, now: number): ActivityItem[] {
  const rows = isObj(payload) && Array.isArray(payload.messages) ? payload.messages.filter(isObj) : rowsOf(payload);
  const out: ActivityItem[] = [];
  for (const m of rows) {
    if (m.isFromMe === true) continue;
    const key = str(first(m, ['id', 'messageId']));
    if (!key) continue;
    const url = str(first(m, ['messageLink', 'webUrl', 'url']));
    out.push({
      key,
      at: timeOf(first(m, ['timestamp', 'createdDateTime', 'createdAt', 'at', 'date']), now),
      from: senderOf(first(m, ['sender', 'from', 'author'])) || conv.lastMessageFrom,
      title: conv.displayName || 'Teams',
      text: str(first(m, ['content', 'text', 'preview', 'body', 'message'])),
      unread: true,
      mentionsMe: false,
      ...(url ? { url } : {}),
    });
  }
  return out;
}

function pickTitle(a: string, b: string): string {
  const aReal = a && a !== 'Teams' ? a : '';
  const bReal = b && b !== 'Teams' ? b : '';
  if (aReal && bReal) return bReal.length > aReal.length ? bReal : aReal;
  return aReal || bReal || a || b;
}

function mergeTeamsItem(a: ActivityItem, b: ActivityItem): ActivityItem {
  const url = a.url || b.url;
  return {
    key: a.key,
    at: a.at || b.at,
    from: b.from.length > a.from.length ? b.from : a.from,
    title: pickTitle(a.title, b.title),
    text: b.text.length > a.text.length ? b.text : a.text,
    unread: a.unread || b.unread,
    mentionsMe: a.mentionsMe || b.mentionsMe,
    ...(url ? { url } : {}),
  };
}

function isFailedResult(r: McpCallResult, payload: unknown): boolean {
  return r.isError === true || (isObj(payload) && payload.success === false);
}

/** Real zero-token Teams reader: activity feed + bounded unread thread reads (never marks read). */
export function createTeamsReader(deps: McpReaderDeps & { server?: string | (() => string | null) }): ActivitySourceReader {
  return {
    source: 'teams',
    async read(activity, _cursor, now): Promise<ActivityReadResult> {
      const server = resolveServer(deps.server ?? 'teams-msteams-mcp');
      if (!server) return { items: [], error: disconnectedError('teams') };
      const held = deps.held?.(server);
      if (held) return { items: [], error: held };

      const callReadOnly = (tool: (typeof MCP_READ_ONLY_TOOLS)[number], args: Record<string, unknown>): Promise<McpCallResult> => {
        if (!(MCP_READ_ONLY_TOOLS as readonly string[]).includes(tool)) {
          throw new Error(`lo strumento ${tool} non è di sola lettura: le attività non lo chiamano`);
        }
        if (tool === 'teams_get_thread' && args.markRead !== false) {
          throw new Error('teams_get_thread deve usare markRead: false');
        }
        return deps.call(server, tool, args);
      };

      const byKey = new Map<string, ActivityItem>();
      const addItem = (item: ActivityItem): void => {
        const prev = byKey.get(item.key);
        byKey.set(item.key, prev ? mergeTeamsItem(prev, item) : item);
      };

      let actRes: McpCallResult;
      try {
        actRes = await callReadOnly('teams_get_activity', { limit: TEAMS_ACTIVITY_LIMIT });
      } catch (e) {
        return { items: [], error: failureText('teams', e) };
      }
      const actPayload = payloadOf(actRes);
      if (isFailedResult(actRes, actPayload)) return { items: [], error: extractMcpError(actRes) };
      for (const item of parseTeamsActivity(actPayload, now)) addItem(item);

      if (!activity.filter.mentionsOnly) {
        let unreadRes: McpCallResult;
        try {
          unreadRes = await callReadOnly('teams_get_unread', {});
        } catch (e) {
          return { items: [], error: failureText('teams', e) };
        }
        const unreadPayload = payloadOf(unreadRes);
        if (isFailedResult(unreadRes, unreadPayload)) return { items: [], error: extractMcpError(unreadRes) };

        const convs = selectUnreadConversations(unreadPayload, activity.filter.subjectWords);
        let threadSuccesses = 0;
        let firstThreadError: string | null = null;
        for (const conv of convs) {
          try {
            const threadRes = await callReadOnly('teams_get_thread', {
              conversationId: conv.conversationId,
              limit: TEAMS_THREAD_LIMIT,
              markRead: false,
              order: 'desc',
            });
            const threadPayload = payloadOf(threadRes);
            if (isFailedResult(threadRes, threadPayload)) {
              firstThreadError ??= extractMcpError(threadRes);
              continue;
            }
            threadSuccesses++;
            for (const item of parseTeamsThread(threadPayload, conv, now)) addItem(item);
          } catch (e) {
            firstThreadError ??= failureText('teams', e);
          }
        }
        if (convs.length > 0 && threadSuccesses === 0 && byKey.size === 0 && firstThreadError) {
          return { items: [], error: firstThreadError };
        }
      }

      return { items: [...byKey.values()] };
    },
  };
}
