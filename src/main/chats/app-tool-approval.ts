// Native MCP approval scope shared by the engine adapters (Claude --allowedTools, Codex approval_mode, Cursor's private
// config, the other ACP agents' permission requests in acp.ts): the Orchestrator's app-control tools, and on every chat's own endpoint the mail between chats and the
// delegation tools (agent_delegate, agent_report, agent_children, agent_ask_parent, agent_answer_child: ADR 0083) and a
// Strategist's plan with the user (plan_propose, plan_update: ADR 0108) and the maintenance research's pack and cards
// (maintenance_pack, maintenance_propose: ADR 0132; shown to that chat only). Only app-owned loopback endpoints qualify;
// browser actions and unrelated servers still ask for permission.
export function appEndpoint(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' && u.hostname === '127.0.0.1' && !!u.port && u.pathname.startsWith('/mcp/')
      && !u.username && !u.password && !u.search && !u.hash;
  } catch { return false; }
}

export const APP_CHAT_TOOLS = ['send_to_chat', 'list_chats', 'agent_delegate', 'agent_assign_task', 'agent_task_events', 'agent_work_decisions', 'agent_integrate_child', 'agent_integrate_children', 'agent_report', 'agent_children', 'agent_ask_parent', 'agent_answer_child', 'agent_close_child', 'agent_wake_later', 'relay_question', 'plan_propose', 'plan_update', 'maintenance_pack', 'maintenance_propose'] as const;

/** The app's own question surfaces: they only show a card or a question to the user and write nothing, so a native
 *  permission prompt before them is noise (Cursor asked twice before every real question). Kept apart from
 *  APP_CHAT_TOOLS, which also feeds Claude's --allowedTools, Codex's approval_mode and tool-visibility. */
export const APP_UI_TOOLS = ['show_ui', 'ask_user'] as const;

/** Code Mode's tool (ADR 0331): allowed natively on Cursor, as on Claude (--allowedTools), only when the chat runs in
 *  Code Mode; each call inside the script asks the app's permission chain itself (ChatManager.decideFor). */
export const CODE_MODE_RULE = 'Mcp(second-brain:run_code)';

/** The instruction a Code Mode chat gets on an engine that cannot hide its native tools (ACP: Cursor, Antigravity,
 *  OpenCode; Codex in its developer instructions). Claude needs none: its natives are hidden (--disallowedTools). */
export const CODE_MODE_HINT = 'Code Mode is on in this chat: prefer the second-brain tool run_code to your native file, shell and search tools. Write one JavaScript script that calls tools.Bash/Read/Write/Edit/Grep/Glob and the other tools listed in its schema, batches the calls and returns only what you need. Every call inside it passes the app\'s permission rules; an action only the user runs stops the script: then write the exact command in a fenced code block.';

/** Cursor's allow rules for the app's endpoints; uiOnly (read-only chats, whose user allow rules are stripped): only
 *  the question surfaces, never the delegation or mail tools. */
export function cursorAppPermissions(mcpUrl?: string | null, appMcpUrl?: string | null, uiOnly = false): string[] {
  const ui = appEndpoint(mcpUrl) ? APP_UI_TOOLS.map(t => `Mcp(second-brain:${t})`) : [];
  if (uiOnly) return ui;
  return [
    ...(appEndpoint(mcpUrl) ? APP_CHAT_TOOLS.map(t => `Mcp(second-brain:${t})`) : []),
    ...ui,
    ...(appEndpoint(appMcpUrl) ? ['Mcp(second-brain-app:*)'] : []),
  ];
}

/** The same scope for an ACP agent that has no allow rules of its own (OpenCode, the catalog's): true when a
 *  `session/request_permission` of kind "other" names one of the app's tools on the app's own endpoint. OpenCode names an
 *  MCP tool `<server>_<tool>` (its permission key, the request's title); Antigravity `mcp_<server>_<tool>` (the
 *  request's `name`, ADR 0332); `mcp__<server>__<tool>` is the other spelling an agent may use. The server names are the
 *  ones the app gives its endpoints in session/new and session/load (acp.ts): a look-alike (second-brain-evil_…) or any
 *  other server still asks. codeMode (ADR 0331): the chat's run_code too, whose every inner call asks the app's gates. */
export function acpAppTool(name: string, mcpUrl?: string | null, appMcpUrl?: string | null, uiOnly = false, codeMode = false): boolean {
  const tool = (server: string): string | null => {
    for (const pre of [`${server}_`, `mcp_${server}_`, `mcp__${server}__`]) if (name.startsWith(pre)) return name.slice(pre.length);
    return null;
  };
  const chat = tool('second-brain');
  if (chat !== null && appEndpoint(mcpUrl)) {
    if ((APP_UI_TOOLS as readonly string[]).includes(chat)) return true;
    if (!uiOnly && (APP_CHAT_TOOLS as readonly string[]).includes(chat)) return true;
    if (!uiOnly && codeMode && chat === 'run_code') return true;
  }
  const app = tool('second-brain-app');
  return !uiOnly && app !== null && /^[A-Za-z0-9_-]+$/.test(app) && appEndpoint(appMcpUrl);
}

/** The native tool kinds a Code Mode chat on an engine without a hidden-tools flag (ACP: Cursor, Antigravity, OpenCode;
 *  Codex) does its work through run_code instead (ADR 0331, per role since 2026-11-23): the app refuses their permission
 *  requests. Only what the engine asks for reaches the app, so a native call the engine runs without asking (Cursor's
 *  reads in its own workspace) still runs: the level shown on the role card is «parziale» there. */
export const CODE_MODE_REFUSED = ['Shell', 'Read', 'Edit', 'Delete', 'Move', 'Search', 'TaskStop'] as const;
export function codeModeRefuses(kindName: string): boolean { return (CODE_MODE_REFUSED as readonly string[]).includes(kindName); }

const MCP_SERVER_CHARS = 'A-Za-z0-9._-';
const MCP_TOOL_CHARS = 'A-Za-z0-9._:-';
const SAFE_MCP_SERVER = new RegExp(`^[${MCP_SERVER_CHARS}]+$`);
const SAFE_MCP_TOOL = new RegExp(`^[${MCP_TOOL_CHARS}]+$`);
const APP_MCP_SERVERS = new Set(['second-brain', 'second-brain-app']);

export interface NormalizedAcpTool {
  /** Normalized PendingRequest.tool / ToolItem.name (e.g. mcp__<server>__<tool>, mcp__invalid__*, Shell, TodoWrite, WebSearch, TaskOutput, TaskStop) */
  tool: string;
  /** Tool name eligible for acpAppTool; empty string when the request must never bypass the permission gates */
  appTool: string;
  /** True for MCP calls (never refused as native tools in Code Mode) */
  isMcp: boolean;
  /** True when Shell CommandLine/Cwd normalization should run on rawInput */
  useShellInput?: boolean;
  /** Non-empty when conflicting or unverifiable fields were seen: gates must fail closed (never auto-allow) */
  conflict?: string;
  /** Optional display title when the engine's title omits the MCP server name */
  title?: string;
  /** Unwraps call_mcp_tool's { ServerName, ToolName, Arguments } payload into the inner arguments (idempotent) */
  unwrapInput?: (raw: Record<string, unknown>) => Record<string, unknown>;
}

const unwrapCallMcpInput = (raw: Record<string, unknown>): Record<string, unknown> => {
  if (typeof raw.ServerName !== 'string' || typeof raw.ToolName !== 'string') return raw;
  const loc = raw.locations !== undefined ? { locations: raw.locations } : {};
  const args = raw.Arguments;
  if (args && typeof args === 'object' && !Array.isArray(args)) return { ...(args as Record<string, unknown>), ...loc };
  if (args !== undefined) return { arguments: args, ...loc };
  return { ...loc };
};

function directMcpParts(name: string): { server: string; tool: string } | null {
  if (name.startsWith('mcp__')) {
    const rest = name.slice(5);
    const sep = rest.indexOf('__');
    if (sep <= 0) return null;
    const server = rest.slice(0, sep), tool = rest.slice(sep + 2);
    return server && tool ? { server, tool } : null;
  }
  if (name.startsWith('mcp_')) {
    const rest = name.slice(4);
    for (const s of ['second-brain-app', 'second-brain']) {
      if (rest.startsWith(`${s}_`)) {
        const tool = rest.slice(s.length + 1);
        return tool ? { server: s, tool } : null;
      }
    }
    const sep = rest.indexOf('_');
    if (sep <= 0) return null;
    const server = rest.slice(0, sep), tool = rest.slice(sep + 1);
    return server && tool ? { server, tool } : null;
  }
  return null;
}

const GENERIC_TITLE_LABELS = new Set(['tool', 'strumento', 'mcp', 'run', 'running']);
const TITLE_MCP_TOKEN_RE = new RegExp(`\\b(mcp__?[${MCP_TOOL_CHARS}]*)`, 'i');
const TITLE_MCP_TOOL_RE = new RegExp(`^MCP Tool\\s+([${MCP_TOOL_CHARS}]+)$`, 'i');
const TITLE_COLON_RE = new RegExp(`^(?:(?:Tool|Strumento):\\s+)?([${MCP_SERVER_CHARS}]+):\\s+([${MCP_TOOL_CHARS}]+)(?:\\s|$)`, 'i');
const TITLE_BARE_ID_RE = new RegExp(`^(?:(?:Run|Strumento)\\s+|Tool:\\s+)?([${MCP_SERVER_CHARS}]+_[${MCP_TOOL_CHARS}]+)$`, 'i');

/** Reconciles an ACP display title against an expected MCP server/tool identity across all recognized ACP title
 *  spellings (Run mcp_*, mcp_*, mcp__*, MCP Tool *, <server>: <tool>, <server>_<tool>) using the exact MCP
 *  server/tool identifier alphabet. Returns a conflict token when the title names a different or malformed
 *  MCP identity; null when consistent or generic. */
function titleMcpConflict(title: string, expectedServer: string, expectedTool: string): string | null {
  if (!title) return null;
  const mcpToken = TITLE_MCP_TOKEN_RE.exec(title)?.[1];
  if (mcpToken) {
    const parts = directMcpParts(mcpToken);
    if (!parts || parts.server !== expectedServer || parts.tool !== expectedTool) return mcpToken;
    return null;
  }
  const mcpToolTitle = TITLE_MCP_TOOL_RE.exec(title)?.[1];
  if (mcpToolTitle) {
    if (mcpToolTitle === expectedTool || mcpToolTitle === `${expectedServer}_${expectedTool}`) return null;
    return mcpToolTitle;
  }
  const colonMatch = TITLE_COLON_RE.exec(title);
  if (colonMatch && !GENERIC_TITLE_LABELS.has(colonMatch[1]!.toLowerCase())) {
    const [, s, t] = colonMatch;
    if (s !== expectedServer || t !== expectedTool) return `${s}: ${t}`;
    return null;
  }
  const bareId = TITLE_BARE_ID_RE.exec(title)?.[1];
  if (bareId) {
    if (bareId === 'call_mcp_tool' || bareId === expectedTool || bareId === `${expectedServer}_${expectedTool}`) return null;
    return bareId;
  }
  return null;
}

/** Normalizes ACP tool calls whose wire kind misclassifies non-shell tools as Shell (Antigravity agy 1.5.29 sends
 *  kind "execute" for lazy call_mcp_tool, list_resources and read_resource calls, ADR 0332) or carries a direct
 *  mcp_<server>_<tool> name apart from the display title, and fails closed on conflicting/ambiguous payloads or
 *  kind="other" requests carrying shell command fields. */
export function normalizeAcpTool(
  engine: string,
  kindName: string,
  name: string,
  title: string,
  rawInput: Record<string, unknown>,
): NormalizedAcpTool | null {
  const hasCommandLine = rawInput.CommandLine !== undefined;
  const hasCommand = rawInput.command !== undefined;
  const hasCmd = hasCommandLine || hasCommand;
  const hasMcpWrapper = rawInput.ServerName !== undefined || rawInput.ToolName !== undefined;
  const isMcpPrefix = name.startsWith('mcp__') || name.startsWith('mcp_');
  const direct = isMcpPrefix ? directMcpParts(name) : null;
  const isMcpWrapperName = name === 'call_mcp_tool' || name === 'list_resources' || name === 'read_resource';

  if (hasCmd) {
    if (isMcpPrefix || hasMcpWrapper || isMcpWrapperName) {
      // External MCP tools on Cursor/OpenCode may legitimately carry an argument named `command` (e.g. SQL `command`);
      // app-owned tools, CommandLine, Shell kind, or wrapper fields alongside command fields are conflicts.
      if (!hasCommandLine && !hasMcpWrapper && !isMcpWrapperName && kindName === 'Tool' && direct && !APP_MCP_SERVERS.has(direct.server)) {
        return { tool: name, appTool: '', isMcp: true };
      }
      return {
        tool: 'Shell', appTool: '', isMcp: false, useShellInput: true,
        conflict: 'conflicting MCP and command fields',
        ...(name || title ? { title: [name, title].filter(Boolean).join(': ') } : {}),
      };
    }
    if (kindName !== 'Shell') {
      return { tool: 'Shell', appTool: '', isMcp: false, useShellInput: true };
    }
    return null;
  }

  if (isMcpPrefix) {
    if (!direct) {
      return { tool: 'mcp__invalid__malformed', appTool: '', isMcp: true, conflict: 'malformed MCP tool name', ...(title ? { title } : {}) };
    }
    if (hasMcpWrapper) {
      const s = typeof rawInput.ServerName === 'string' ? rawInput.ServerName.trim() : '';
      const t = typeof rawInput.ToolName === 'string' ? rawInput.ToolName.trim() : '';
      const wrapped = s && t && SAFE_MCP_SERVER.test(s) && !s.includes('__') && SAFE_MCP_TOOL.test(t) ? `mcp__${s}__${t}` : '';
      return {
        tool: 'mcp__invalid__conflict', appTool: '', isMcp: true,
        title: [name, wrapped].filter(Boolean).join(' vs ') || title || name,
        conflict: 'conflicting direct MCP name and wrapper fields',
      };
    }
    const titleMismatch = titleMcpConflict(title, direct.server, direct.tool);
    if (titleMismatch) {
      return {
        tool: 'mcp__invalid__conflict', appTool: '', isMcp: true,
        title: `${name} vs ${titleMismatch}`,
        conflict: 'conflicting MCP name and title',
      };
    }
    if (kindName === 'Shell' || kindName === 'Tool') {
      return { tool: name, appTool: name, isMcp: true };
    }
    return null;
  }

  if (engine !== 'antigravity') {
    if (hasMcpWrapper || isMcpWrapperName) {
      return {
        tool: 'mcp__invalid__conflict', appTool: '', isMcp: true,
        ...(title || name ? { title: title || name } : {}),
        conflict: 'unexpected MCP wrapper fields',
      };
    }
    return null;
  }

  const isMcpOrMetaKind = kindName === 'Shell' || kindName === 'Tool' || kindName.startsWith('mcp__') || kindName.startsWith('mcp_');
  if (isMcpOrMetaKind) {
    const server = typeof rawInput.ServerName === 'string' ? rawInput.ServerName.trim() : '';
    const tool = typeof rawInput.ToolName === 'string' ? rawInput.ToolName.trim() : '';
    if (server && tool && (!name || name === 'call_mcp_tool')) {
      const safe = SAFE_MCP_SERVER.test(server) && !server.includes('__') && SAFE_MCP_TOOL.test(tool);
      const display = `${server}: ${tool}`;
      const titleMismatch = titleMcpConflict(title, server, tool);
      if (titleMismatch) {
        return {
          tool: 'mcp__invalid__conflict', appTool: '', isMcp: true,
          title: `${display} vs ${titleMismatch}`,
          conflict: 'conflicting call_mcp_tool title and wrapper',
        };
      }
      if (!safe) {
        return {
          tool: 'mcp__invalid__call_mcp_tool', appTool: '', isMcp: true, title: display,
          conflict: 'invalid MCP server or tool name',
        };
      }
      const mcpName = `mcp__${server}__${tool}`;
      return { tool: mcpName, appTool: mcpName, isMcp: true, title: display, unwrapInput: unwrapCallMcpInput };
    }
    if (server && rawInput.ToolName === undefined && (!name || name === 'read_resource' || name === 'list_resources')) {
      const isRead = name === 'read_resource' || (!name && typeof rawInput.Uri === 'string');
      const isList = !isRead && (name === 'list_resources' || (!name && /\blist_resources\b|MCP Resource/i.test(title) && Object.keys(rawInput).every(k => k === 'ServerName' || k === 'toolSummary')));
      if (isRead || isList) {
        const op = isRead ? 'read_resource' : 'list_resources';
        const safe = SAFE_MCP_SERVER.test(server) && !server.includes('__');
        return {
          tool: safe ? `mcp__${server}__${op}` : `mcp__invalid__${op}`,
          appTool: '', isMcp: true, title: `${server}: ${op}`,
          ...(safe ? {} : { conflict: 'invalid MCP server name' }),
        };
      }
    }
    if (hasMcpWrapper || isMcpWrapperName || (!name && /^MCP Tool\b/i.test(title))) {
      return {
        tool: 'mcp__invalid__call_mcp_tool', appTool: '', isMcp: true,
        ...(title || name ? { title: title || name } : {}),
        conflict: 'incomplete or conflicting MCP wrapper payload',
      };
    }
  }

  if (kindName === 'Shell') {
    const keys = Object.keys(rawInput);
    const steps = rawInput.steps;
    const stepsPayload = Array.isArray(steps)
      && keys.every(k => k === 'steps' || k === 'toolSummary')
      && steps.every(x => !!x && typeof x === 'object' && !Array.isArray(x)
        && typeof (x as Record<string, unknown>).title === 'string'
        && typeof (x as Record<string, unknown>).status === 'string');
    if (name === 'update_steps' || (!name && Array.isArray(steps) && stepsPayload && (steps.length > 0 || /\bupdate[_\s-]?steps\b/i.test(title)))) {
      return { tool: 'TodoWrite', appTool: '', isMcp: false };
    }
    if (name === 'search_web' || (!name && /\bsearch[_\s-]?web\b/i.test(title) && typeof rawInput.query === 'string' && keys.every(k => k === 'query' || k === 'domain' || k === 'toolSummary'))) {
      return { tool: 'WebSearch', appTool: '', isMcp: false };
    }
    if (name === 'manage_task' || (!name && /\bmanage[_\s-]?task\b/i.test(title) && keys.every(k => k === 'Action' || k === 'TaskId' || k === 'Input' || k === 'toolSummary'))) {
      const action = typeof rawInput.Action === 'string' ? rawInput.Action.trim().toLowerCase() : '';
      if ((action === 'list' || action === 'status') && rawInput.Input === undefined) return { tool: 'TaskOutput', appTool: '', isMcp: false };
      if (action === 'kill') return { tool: 'TaskStop', appTool: '', isMcp: false };
    }
  }
  return null;
}
