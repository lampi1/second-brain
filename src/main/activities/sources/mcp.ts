// «Attività pianificate» (ADR 0374): the generic reader of an app-managed MCP connector, at zero tokens. A source is
// described by data: the connector's server id (static or resolved dynamically), one read-only tool, how to build its
// arguments and how to map its answer to ActivityItems (the shape Gmail's reader also returns). outlookConfig and
// teamsConfig are the two shipped descriptions (Outlook: outlook_list_emails, supporting both msoutlook-mcp plain-text
// blocks and JSON; Teams: teamsConfig for compatibility + createTeamsReader in teams.ts). The call goes through the
// app's own MCP client (injected as `call`, tools/call). A connector the health machine holds back (needs-login /
// broken, src/main/mcp-servers/health.ts) is NOT called: the run ends as a visible error at once, so there is no retry
// storm; a refused login or AUTH_REQUIRED error says to press «Accedi». Never throws for an expected failure. Used by
// service.ts via the integrator's wiring; tests: test/unit/activities-sources.test.ts.
import { ACTIVITY_SOURCE_NAME, type Activity, type ActivityCursor, type ActivityItem, type ActivityReadResult, type ActivitySource, type ActivitySourceReader } from '../../../shared/activities';

export interface McpCallResult { content: unknown[]; isError?: boolean; structuredContent?: unknown }
/** tools/call of one server through the app's MCP client (opens the connector as a chat would, closes it after). */
export type McpCall = (server: string, tool: string, args: Record<string, unknown>) => Promise<McpCallResult>;

export interface McpSourceConfig {
  source: ActivitySource;
  server: string | (() => string | null);
  tool: string;
  args: (activity: Activity, cursor: ActivityCursor, now: number) => Record<string, unknown>;
  map: (payload: unknown, now: number) => ActivityItem[];
}
export interface McpReaderDeps {
  call: McpCall;
  /** why the server is held back (needs-login / broken) in the user's words, null = it may be called */
  held?: (server: string) => string | null;
}

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const str = (v: unknown): string => (typeof v === 'string' ? v : '');
export const first = (o: Record<string, unknown>, keys: string[]): unknown => keys.map(k => o[k]).find(v => v !== undefined && v !== null && v !== '');

/** The answer's payload: structuredContent, else the text parts as JSON, else the plain text. */
export function payloadOf(r: McpCallResult): unknown {
  if (r.structuredContent !== undefined) return r.structuredContent;
  const text = r.content.map(c => (isObj(c) && c.type === 'text' ? str(c.text) : '')).filter(Boolean).join('\n');
  try { return JSON.parse(text); } catch { return text; }
}

const LIST_KEYS = ['value', 'items', 'emails', 'messages', 'unread', 'mentions', 'activities', 'chats', 'results'];
/** The array of rows of an answer: the answer itself, or its first list under a usual key. */
export function rowsOf(payload: unknown): Record<string, unknown>[] {
  const list = Array.isArray(payload) ? payload : isObj(payload) ? LIST_KEYS.map(k => payload[k]).find(Array.isArray) : undefined;
  return Array.isArray(list) ? list.filter(isObj) : [];
}

/** ms of a time given as ISO text or a number (seconds or ms); `fallback` when it is neither. */
export function timeOf(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e11 ? v * 1000 : v;
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isNaN(t) ? fallback : t;
}

/** «Name <address>», the name or the address of a sender given as text or as {name, address} / {emailAddress: {...}}. */
export function senderOf(v: unknown): string {
  if (typeof v === 'string') return v;
  if (!isObj(v)) return '';
  const o = isObj(v.emailAddress) ? v.emailAddress : isObj(v.user) ? v.user : v;
  const name = str(o.name) || str(o.displayName), address = str(o.address) || str(o.email);
  return name && address ? `${name} <${address}>` : name || address;
}

const MSG_SPLIT = /^---\s*Message\s+\d+\s*---\s*$/m;

/** Parses `outlook-msoutlook-mcp` plain-text email blocks separated by `--- Message N ---`. */
function parseOutlookText(text: string, now: number): ActivityItem[] {
  const parts = text.replace(/\r\n/g, '\n').split(MSG_SPLIT);
  if (parts.length <= 1) return [];
  const items: ActivityItem[] = [];
  for (const block of parts.slice(1)) {
    const fields: Record<string, string> = {};
    const previewLines: string[] = [];
    let inPreview = false;
    for (const rawLine of block.split('\n')) {
      if (inPreview) { previewLines.push(rawLine); continue; }
      const line = rawLine.trim();
      if (!line) continue;
      const colon = line.indexOf(':');
      if (colon <= 0) continue;
      const key = line.slice(0, colon).trim().toLowerCase();
      const val = line.slice(colon + 1).trim();
      if (key === 'preview') {
        inPreview = true;
        if (val) previewLines.push(val);
      } else {
        fields[key] = val;
      }
    }
    const id = fields['id'] ?? '';
    if (!id) continue;
    const readVal = (fields['read'] ?? '').toLowerCase();
    const unread = readVal === 'no' || readVal === 'false';
    const url = fields['web url'] ?? '';
    items.push({
      key: id,
      at: timeOf(fields['date'], now),
      from: fields['from'] ?? '',
      title: fields['subject'] ?? '',
      text: previewLines.join('\n').trim(),
      unread,
      mentionsMe: false,
      ...(url ? { url } : {}),
    });
  }
  return items;
}

export function mapOutlook(payload: unknown, now: number): ActivityItem[] {
  if (typeof payload === 'string') {
    if (MSG_SPLIT.test(payload)) return parseOutlookText(payload, now);
    const trimmed = payload.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try { return mapOutlook(JSON.parse(trimmed), now); } catch { return []; }
    }
    return [];
  }
  return rowsOf(payload).flatMap(o => {
    const id = str(first(o, ['id', 'messageId']));
    if (!id) return [];
    const unread = o.isRead === false || o.unread === true || o.is_read === false;
    const url = str(first(o, ['webLink', 'webUrl', 'web_url']));
    return [{
      key: id,
      at: timeOf(first(o, ['receivedDateTime', 'received', 'date', 'sentDateTime']), now),
      from: senderOf(first(o, ['from', 'sender'])),
      title: str(first(o, ['subject', 'title'])),
      text: str(first(o, ['bodyPreview', 'preview', 'snippet', 'body'])),
      unread,
      mentionsMe: false,
      ...(url ? { url } : {}),
    }];
  });
}

export function mapTeams(payload: unknown, now: number): ActivityItem[] {
  return rowsOf(payload).flatMap(o => {
    const id = str(first(o, ['id', 'messageId']));
    if (!id) return [];
    const mention = first(o, ['mentionsMe', 'isMention', 'mentioned', 'mention']);
    return [{
      key: id,
      at: timeOf(first(o, ['createdDateTime', 'createdAt', 'timestamp', 'at', 'date']), now),
      from: senderOf(first(o, ['from', 'sender', 'author'])),
      title: str(first(o, ['chatTopic', 'topic', 'chat', 'channel', 'title', 'subject'])),
      text: str(first(o, ['text', 'content', 'preview', 'body', 'message'])),
      unread: o.isRead === false || o.unread === true || (o.isRead === undefined && o.unread === undefined),
      mentionsMe: mention === true,
      ...(str(o.webUrl) ? { url: str(o.webUrl) } : {}),
    }];
  });
}

/** Outlook through outlook-msoutlook-mcp: the newest 50 of the Inbox (only unread when the filter says so); never marks read. */
export const outlookConfig = (server: string | (() => string | null) = 'outlook-msoutlook-mcp'): McpSourceConfig => ({
  source: 'outlook', server, tool: 'outlook_list_emails', map: mapOutlook,
  args: a => ({ top: 50, unread_only: a.filter.unreadOnly, mark_read: false }),
});

/** Teams through teams-msteams-mcp: the unread chat messages and mentions. */
export const teamsConfig = (server: string | (() => string | null) = 'teams-msteams-mcp', tool = 'teams_get_unread'): McpSourceConfig => ({
  source: 'teams', server, tool, map: mapTeams, args: () => ({}),
});

/** Resolves a static or dynamic connector server id; null means disconnected. */
export function resolveServer(server: string | (() => string | null)): string | null {
  const id = typeof server === 'function' ? server() : server;
  return id && id.trim() ? id : null;
}

export function disconnectedError(source: ActivitySource): string {
  return `${ACTIVITY_SOURCE_NAME[source]} non è collegato: aggiungilo in Impostazioni → Connettori`;
}

function errorMessageOf(payload: unknown, content: unknown[]): string {
  if (typeof payload === 'string') return payload.trim();
  if (isObj(payload)) {
    for (const k of ['error', 'message', 'detail', 'msg', 'reason']) {
      const v = payload[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (isObj(v)) {
        const nested = str(v.message) || str(v.error) || str(v.detail);
        if (nested.trim()) return nested.trim();
      }
    }
    try { return JSON.stringify(payload); } catch { /* ignore */ }
  }
  const rawText = content.map(c => (isObj(c) && c.type === 'text' ? str(c.text) : '')).filter(Boolean).join(' ').trim();
  if (rawText) return rawText;
  if (payload !== undefined && payload !== null) {
    try { return JSON.stringify(payload); } catch { /* ignore */ }
  }
  return '';
}

const AUTH_ERROR_CODE = /^(AUTH_REQUIRED|AUTH_EXPIRED|UNAUTHENTICATED|UNAUTHORIZED)$/i;
const AUTH_ERROR_TEXT = /\b(auth(?:entication|orization)?\s*(?:required|expired|failed)|token\s*(?:expired|invalid|missing)|sessione?\s*(?:scaduta|expired)|not\s*authenticated|unauthorized|login\s*required|sign[- ]?in)\b|401|403/i;

/** Extracts a readable Italian error from a tool-level MCP error (`isError` or `{ success: false }`), never `[object Object]`. */
export function extractMcpError(r: McpCallResult): string {
  const payload = payloadOf(r);
  const errorCode = isObj(payload) ? str(payload.errorCode) || str(payload.code) : '';
  const msg = errorMessageOf(payload, r.content);
  if (AUTH_ERROR_CODE.test(errorCode) || AUTH_ERROR_TEXT.test(msg)) {
    return 'accesso scaduto: premi «Accedi» o rifai il login del connettore in Impostazioni → Connettori';
  }
  return `il connettore ha risposto con un errore: ${(msg || 'errore sconosciuto').slice(0, 200)}`;
}

/** What a call failure says in the user's words: the client's errors carry `code` (auth, network, timeout, spawn, ...). */
export function failureText(source: ActivitySource, e: unknown): string {
  const code = isObj(e) ? e.code : undefined;
  const msg = e instanceof Error ? e.message : String(e);
  if (code === 'auth') return 'accesso scaduto: premi «Accedi» sulla scheda del connettore in Impostazioni → Connettori';
  if (code === 'network' || code === 'timeout') return `il connettore non risponde (${msg})`;
  return `lettura non riuscita: ${msg} (${source})`;
}

/** The only tools this reader may call (like Gmail's READ_ONLY_TOOLS): a config naming any other tool is refused before any call. */
export const MCP_READ_ONLY_TOOLS = ['outlook_list_emails', 'teams_get_unread', 'teams_get_activity', 'teams_get_thread'] as const;

export function mcpReader(cfg: McpSourceConfig, deps: McpReaderDeps): ActivitySourceReader {
  return {
    source: cfg.source,
    async read(activity, cursor, now): Promise<ActivityReadResult> {
      if (!(MCP_READ_ONLY_TOOLS as readonly string[]).includes(cfg.tool)) return { items: [], error: `lo strumento ${cfg.tool} non è di sola lettura: le attività non lo chiamano` };
      const server = resolveServer(cfg.server);
      if (!server) return { items: [], error: disconnectedError(cfg.source) };
      const held = deps.held?.(server);
      if (held) return { items: [], error: held };
      try {
        const r = await deps.call(server, cfg.tool, cfg.args(activity, cursor, now));
        const payload = payloadOf(r);
        if (r.isError || (isObj(payload) && payload.success === false)) return { items: [], error: extractMcpError(r) };
        return { items: cfg.map(payload, now) };
      } catch (e) { return { items: [], error: failureText(cfg.source, e) }; }
    },
  };
}

export { createTeamsReader, TEAMS_UNREAD_MAX } from './teams';
