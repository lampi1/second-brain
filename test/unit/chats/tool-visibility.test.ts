// Which chat-endpoint tools a chat sees (src/main/chats/tool-visibility.ts, ChatManager.chatToolShown): the research's
// two tools only for the research, the Orchestrator's own endpoint tools hidden; the compact tool metadata of an engine
// with a tight MCP schema budget (Antigravity, compactMcpTool).
import { describe, expect, it } from 'vitest';
import { COMPACT_BUDGET, compactChatTools, compactMcpTool, compactProtected, fitCompact, needView, toolListSize, toolShownToChat, toolShownToUnknown, toolShownToWarm } from '../../../src/main/chats/tool-visibility';
import { appAsks } from '../../../src/main/engines/registry';
import { requiredTools } from '../../../src/shared/role-tools';
import { browserTools } from '../../../src/main/browser/tools';
import { delegationTools } from '../../../src/main/agents/delegation';
import { strategyTools } from '../../../src/main/agents/strategy-tools';
import { workDecisionTools } from '../../../src/main/agents/work-decisions';
import { agentCatalogTool } from '../../../src/main/agents/discovery';
import { askTools } from '../../../src/main/chats/ask-tool';
import { mailTools } from '../../../src/main/chats/mail';
import { artifactSaveTool } from '../../../src/main/library/tools';
import { brainSearchTool } from '../../../src/main/search/hybrid/tool';
import { memoryTools } from '../../../src/main/rules/memory-tool';
import { brainQueriesTool, chatQueryAddTool } from '../../../src/main/brain/queries-tools';
import { brainScriptsTool, chatScriptAddTool } from '../../../src/main/brain/scripts-tools';
import { showUiTool } from '../../../src/main/genui/artifacts';
import { runCodeTool } from '../../../src/main/code-mode/tool';
import type { McpTool } from '../../../src/main/mcp/server';

const chat = (o: Record<string, unknown> = {}): Parameters<typeof toolShownToChat>[0] => ({ isOrchestrator: false, parentId: null, ...o }) as never;

describe('tool visibility', () => {
  it('the research sees its two tools and no agent_* tool; nobody else sees them', () => {
    expect(toolShownToChat(chat({ research: true }), undefined, 'maintenance_propose')).toBe(true);
    expect(toolShownToChat(chat({ research: true }), undefined, 'agent_report')).toBe(false);
    expect(toolShownToChat(chat(), undefined, 'maintenance_pack')).toBe(false);
    expect(toolShownToUnknown('maintenance_pack')).toBe(false);
    expect(toolShownToUnknown('agent_report')).toBe(true);
  });
  it('the Orchestrator, a root chat and a role that launches nobody', () => {
    expect(toolShownToChat(chat({ isOrchestrator: true }), undefined, 'agent_delegate')).toBe(false);
    expect(toolShownToChat(chat(), undefined, 'agent_ask_parent')).toBe(false);
    expect(toolShownToChat(chat({ parentId: 'p' }), undefined, 'agent_ask_parent')).toBe(true);
    expect(toolShownToChat(chat(), [], 'agent_delegate')).toBe(false);
    expect(toolShownToChat(chat(), undefined, 'agent_delegate')).toBe(true);
    expect(toolShownToChat(chat(), undefined, 'plan_propose')).toBe(false);
  });
  it('ask_user only for a chat on an ACP engine (OpenCode, Cursor), Orchestrator included', () => {
    expect(toolShownToChat(chat(), undefined, 'ask_user')).toBe(false);
    expect(toolShownToChat(chat(), undefined, 'ask_user', true)).toBe(true);
    expect(toolShownToChat(chat({ isOrchestrator: true }), undefined, 'ask_user', true)).toBe(true);
    expect(toolShownToChat(chat({ research: true }), undefined, 'ask_user', true)).toBe(false);
    expect(toolShownToUnknown('ask_user')).toBe(false);
    expect(toolShownToWarm({ role: 'strategist', launches: ['scout'] }, 'ask_user')).toBe(false);
    // which engines: every ACP engine; Cursor too, whose AskQuestion its ACP sessions do not offer the model (real
    // run 2026-10-31: «The AskQuestion tool is unavailable»); never Claude or Codex
    expect([appAsks({ kind: 'acp' }), appAsks({ kind: 'acp', cursorExtras: true }), appAsks({ kind: 'claude' }), appAsks({ kind: 'codex' }), appAsks(null)]).toEqual([true, true, false, false, false]);
  });
  it('a waiting engine sees what its role\'s root chat would', () => {
    expect(toolShownToWarm({ role: 'scout', launches: [] }, 'agent_delegate')).toBe(false);
    expect(toolShownToWarm({ role: 'strategist', launches: ['scout'] }, 'agent_delegate')).toBe(true);
    expect(toolShownToWarm({ role: 'scout', launches: null }, 'agent_ask_parent')).toBe(false);
    expect(toolShownToWarm({ role: 'scout', launches: null, child: { ancestors: [] } }, 'agent_ask_parent')).toBe(true);
  });
  it('only the Orchestrator and the Strategist delegate: Scout, Artisan, Sentinel and Herald never see agent_delegate or agent_assign_task, stale launches or not (2026-11-23)', () => {
    for (const role of ['scout', 'artisan', 'sentinel', 'herald']) {
      const c = chat({ agent: { id: role, source: 'catalog' } });
      for (const tool of ['agent_delegate', 'agent_assign_task', 'agent_children']) {
        expect([role, tool, toolShownToChat(c, ['scout', 'sentinel'], tool)]).toEqual([role, tool, false]);
        expect([role, tool, toolShownToWarm({ role, launches: ['scout', 'sentinel'] }, tool)]).toEqual([role, tool, false]);
      }
      expect(toolShownToChat(chat({ agent: { id: role, source: 'catalog' }, parentId: 'p' }), [], 'agent_report')).toBe(true);
    }
    expect(toolShownToChat(chat({ agent: { id: 'strategist', source: 'catalog' } }), ['scout'], 'agent_delegate')).toBe(true);
    expect(toolShownToChat(chat({ agent: { id: 'strategist', source: 'catalog' } }), ['scout'], 'agent_assign_task')).toBe(true);
    // a plain chat (no catalog role) keeps what its launches say
    expect(toolShownToChat(chat({ agent: { id: 'plain', source: 'plain' } }), ['scout'], 'agent_delegate')).toBe(true);
  });
});

describe('compact tool metadata (Antigravity, ADR 0332)', () => {
  const long = 'x'.repeat(2000);
  const schema = {
    type: 'object', required: ['title', 'mode'], description: long,
    properties: {
      title: { type: 'string', description: long },
      mode: { type: 'string', enum: ['a', 'b'], description: long },
      items: { type: 'array', items: { type: 'object', properties: { n: { type: 'number', description: long } } } },
    },
  };
  const tool = { name: 'agent_report', description: long, inputSchema: schema, run: () => ({ content: [] }) } as never;
  it('clips every description and keeps names, types, enums and required fields', () => {
    const c = compactMcpTool(tool);
    expect(c.name).toBe('agent_report');
    expect(c.description.length).toBeLessThanOrEqual(180);
    expect(c.description.endsWith('…')).toBe(true);
    const p = c.inputSchema as typeof schema;
    expect(p.required).toEqual(['title', 'mode']);
    expect(p.properties.mode.enum).toEqual(['a', 'b']);
    expect(p.properties.title.type).toBe('string');
    expect(p.properties.title.description.length).toBeLessThanOrEqual(80);
    expect(p.properties.items.items.properties.n.description.length).toBeLessThanOrEqual(80);
    expect(JSON.stringify(c.inputSchema).length).toBeLessThan(JSON.stringify(schema).length / 5);
    expect(c.run).toBe((tool as { run: unknown }).run);
  });
  it("compacts a per-caller schema too; short text and run_code's schema stay as they are", () => {
    const per = compactMcpTool({ ...(tool as object), inputSchemaFor: () => schema } as never);
    expect(((per.inputSchemaFor!({}) as typeof schema).properties.title.description).length).toBeLessThanOrEqual(80);
    expect(compactMcpTool({ ...(tool as object), description: 'breve' } as never).description).toBe('breve');
    const rc = compactMcpTool({ ...(tool as object), name: 'run_code' } as never);
    expect(rc.inputSchema).toBe(schema);
    expect(rc.description.length).toBeLessThanOrEqual(180);
  });
});

describe('the core tools stay small on a compact engine (#463)', () => {
  it('agent_report keeps every field with descriptions of at most 40 characters', () => {
    const long = 'x'.repeat(200);
    const t = { name: 'agent_report', description: long, inputSchema: { type: 'object', properties: { outcome: { type: 'string', enum: ['done'], description: long } } } } as never;
    const c = compactMcpTool(t) as unknown as { inputSchema: { properties: { outcome: { description: string; enum: string[] } } } };
    expect(c.inputSchema.properties.outcome.description.length).toBeLessThanOrEqual(40);
    expect(c.inputSchema.properties.outcome.enum).toEqual(['done']);
    const other = compactMcpTool({ ...(t as object), name: 'list_chats' } as never) as unknown as typeof c;
    expect(other.inputSchema.properties.outcome.description.length).toBe(80);
    expect(toolListSize([c as never])).toBeLessThan(toolListSize([other as never]));
  });
});

// needView (30/11): a root chat started by the Orchestrator or the user owes its report, so agent_report is a required tool
// (never dropped from a compact engine's list); one started by the app without a contract is unchanged, a child has its own rule.
describe('needView: agent_report of a root chat', () => {
  const root = (startedBy: string, o: Record<string, unknown> = {}) => chat({ agent: { id: 'strategist', source: 'catalog' }, run: { startedBy }, ...o });
  const needs = (s: Parameters<typeof toolShownToChat>[0]) => requiredTools(needView(s, undefined, false));
  it('a root Strategist started by the Orchestrator or the user requires agent_report', () => {
    expect(needs(root('orchestrator'))).toContain('agent_report');
    expect(needs(root('user'))).toContain('agent_report');
  });
  it('the app without a contract, a chat with no run, and the Orchestrator itself do not', () => {
    expect(needs(root('app'))).not.toContain('agent_report');
    expect(needs(chat({ agent: { id: 'strategist', source: 'catalog' } }))).not.toContain('agent_report');
    expect(needs(root('orchestrator', { isOrchestrator: true }))).not.toContain('agent_report');
  });
  it('a child still requires it through its own rule', () => {
    expect(needs(root('parent', { parentId: 'p' }))).toContain('agent_report');
  });
});

describe('compactChatTools keeps run_code and measures per-caller schemas (#502)', () => {
  const d = { chats: { list: () => [] } } as never;
  const baseChatTools: McpTool[] = [
    ...browserTools(d, d, d),
    ...delegationTools(d), ...strategyTools(d), ...workDecisionTools(d), agentCatalogTool(d),
    ...askTools(d), ...mailTools(d), artifactSaveTool(d), brainSearchTool(d),
    ...memoryTools(d), brainQueriesTool(d), chatQueryAddTool(d, d),
    brainScriptsTool(d), chatScriptAddTool(d, d), showUiTool(d),
  ] as McpTool[];

  it('keeps run_code (Antigravity\'s connector route) under COMPACT_BUDGET when browser tools push the list over budget', () => {
    const child = chat({ agent: { id: 'artisan', source: 'catalog' }, parentId: 'p' });
    const need = requiredTools(needView(child, undefined, true));
    const shown = baseChatTools.filter(t => toolShownToChat(child, undefined, t.name, true));
    const rc = runCodeTool({
      decideFor: async () => ({ kind: 'allow' }) as never,
      row: () => {},
      appTools: () => shown,
      extServers: () => ['google-workspace', 'outlook-msoutlook-mcp'],
      extTools: async () => [],
      context: () => ({ error: 'unused' }),
    });
    const list = [...shown, rc];

    // Without keeping run_code or measuring inputSchemaFor, fitCompact drops run_code first when over budget
    const rawFit = fitCompact(list.map(compactMcpTool), new Set(need));
    expect(rawFit.dropped).toContain('run_code');

    // compactChatTools protects run_code, measures inputSchemaFor({ chatId }), and fits within COMPACT_BUDGET
    const fixed = compactChatTools(list, need, 'c_agy');
    expect(fixed.dropped).not.toContain('run_code');
    expect(fixed.tools.map(t => t.name)).toContain('run_code');
    for (const req of need) expect(fixed.tools.map(t => t.name)).toContain(req);
    expect(toolListSize(fixed.tools, { chatId: 'c_agy' })).toBeLessThanOrEqual(COMPACT_BUDGET);
    expect(toolListSize([rc], { chatId: 'c_agy' })).toBeGreaterThan(toolListSize([rc]));

    // Even a Strategist with plan + child tools + run_code keeps every required tool + run_code well below agy's ~51 KB ceiling
    const strat = chat({ agent: { id: 'strategist', source: 'catalog' }, parentId: 'p', plan: { phase: 'proposed' } });
    const stratNeed = requiredTools(needView(strat, undefined, true));
    const stratShown = baseChatTools.filter(t => toolShownToChat(strat, undefined, t.name, true));
    const stratRc = runCodeTool({
      decideFor: async () => ({ kind: 'allow' }) as never,
      row: () => {},
      appTools: () => stratShown,
      extServers: () => ['google-workspace', 'outlook-msoutlook-mcp'],
      extTools: async () => [],
      context: () => ({ error: 'unused' }),
    });
    const stratFit = compactChatTools([...stratShown, stratRc], stratNeed, 'c_strat');
    expect(stratFit.tools.map(t => t.name).sort()).toEqual([...compactProtected(stratNeed), 'run_code'].sort());
    expect(toolListSize(stratFit.tools, { chatId: 'c_strat' })).toBeLessThan(32_000);
  });

  it('does not add run_code when Code Mode is off', () => {
    const child = chat({ agent: { id: 'artisan', source: 'catalog' }, parentId: 'p' });
    const need = requiredTools(needView(child, undefined, true));
    const shown = baseChatTools.filter(t => toolShownToChat(child, undefined, t.name, true));
    const fixed = compactChatTools(shown, need, 'c_agy_off');
    expect(fixed.tools.map(t => t.name)).not.toContain('run_code');
    expect(toolListSize(fixed.tools, { chatId: 'c_agy_off' })).toBeLessThanOrEqual(COMPACT_BUDGET);
  });
});

