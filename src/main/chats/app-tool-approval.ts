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
export const CODE_MODE_REFUSED = ['Shell', 'Read', 'Edit', 'Delete', 'Move', 'Search'] as const;
export function codeModeRefuses(kindName: string): boolean { return (CODE_MODE_REFUSED as readonly string[]).includes(kindName); }

const SAFE_MCP_SERVER = /^[A-Za-z0-9._-]+$/;
const SAFE_MCP_TOOL = /^[A-Za-z0-9._:-]+$/;

export interface NormalizedAcpTool {
  /** Normalized PendingRequest.tool / ToolItem.name (e.g. mcp__<server>__<tool>, Tool, TodoWrite, WebSearch, TaskOutput) */
  tool: string;
  /** Tool name eligible for acpAppTool; empty string when the request must never bypass the permission gates */
  appTool: string;
  /** True for MCP calls (never refused as native tools in Code Mode) */
  isMcp: boolean;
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

/** Normalizes ACP tool calls whose wire kind misclassifies non-shell tools as Shell (Antigravity agy 1.5.29 sends
 *  kind "execute" for lazy call_mcp_tool, list_resources and read_resource calls, ADR 0332) or carries a direct
 *  mcp_<server>_<tool> name apart from the display title. Any call carrying CommandLine or command stays untouched so
 *  real shell commands (including empty ones) keep fail-closed command gating. */
export function normalizeAcpTool(
  engine: string,
  kindName: string,
  name: string,
  title: string,
  rawInput: Record<string, unknown>,
): NormalizedAcpTool | null {
  if (kindName === 'Shell' && (rawInput.CommandLine !== undefined || rawInput.command !== undefined)) return null;
  if ((kindName === 'Shell' || kindName === 'Tool') && (name.startsWith('mcp__') || name.startsWith('mcp_'))) {
    return { tool: name, appTool: name, isMcp: true };
  }
  if (engine !== 'antigravity') return null;
  if (kindName === 'Shell' || kindName === 'Tool') {
    const server = typeof rawInput.ServerName === 'string' ? rawInput.ServerName.trim() : '';
    const tool = typeof rawInput.ToolName === 'string' ? rawInput.ToolName.trim() : '';
    if (server && tool && (!name || name === 'call_mcp_tool')) {
      const safe = SAFE_MCP_SERVER.test(server) && !server.includes('__') && SAFE_MCP_TOOL.test(tool);
      const display = `${server}: ${tool}`;
      if (!safe) return { tool: 'Tool', appTool: '', isMcp: true, title: display };
      const mcpName = `mcp__${server}__${tool}`;
      return { tool: mcpName, appTool: mcpName, isMcp: true, title: display, unwrapInput: unwrapCallMcpInput };
    }
    if (server && rawInput.ToolName === undefined) {
      const isRead = name === 'read_resource' || (!name && typeof rawInput.Uri === 'string');
      const isList = !isRead && (name === 'list_resources' || (!name && /\blist_resources\b|MCP Resource/i.test(title) && Object.keys(rawInput).every(k => k === 'ServerName' || k === 'toolSummary')));
      if (isRead || isList) {
        const op = isRead ? 'read_resource' : 'list_resources';
        const safe = SAFE_MCP_SERVER.test(server) && !server.includes('__');
        return { tool: safe ? `mcp__${server}__${op}` : 'Tool', appTool: '', isMcp: true, title: `${server}: ${op}` };
      }
    }
  }
  if (kindName === 'Shell') {
    if (name === 'update_steps') return { tool: 'TodoWrite', appTool: '', isMcp: false };
    if (name === 'search_web') return { tool: 'WebSearch', appTool: '', isMcp: false };
    if (name === 'manage_task') {
      const action = typeof rawInput.Action === 'string' ? rawInput.Action.trim().toLowerCase() : '';
      if (action === 'list' || action === 'status') return { tool: 'TaskOutput', appTool: '', isMcp: false };
      if (action === 'kill') return { tool: 'TaskStop', appTool: '', isMcp: false };
    }
  }
  return null;
}
