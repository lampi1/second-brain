// Antigravity CLI ("agy acp", ADR 0332) on the shared ACP adapter, in process: its catalog entry (no permission bypass,
// the model as a config option, http MCP without the capability), the app's tools it names mcp_<server>_<tool> answered
// without a panel (run_code only in Code Mode), its MCP servers passed though initialize announces none, the model
// picker winning over its per-thinking-level "models", its working mode "default", never "auto" or "accept-edits", its
// folder as the long real path, no read-only chats, no direct connectors on its tight MCP budget, and a turn that ends
// while its own background command runs continued once instead of going idle.
// The session/new answer below is agy 1.5.14's own (real run 2026-11-22). No real engine ever runs here.
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { AcpSession, acpBackgroundEvent, bgWaitPrompt, longPath } from '../../../src/main/chats/acp';
import { acpAppTool, normalizeAcpTool } from '../../../src/main/chats/app-tool-approval';
import { autoPermit } from '../../../src/main/chats/auto-permit';
import { parsePolicy } from '../../../src/main/chats/permit-policy';
import { maskTypedItem, maskTypedRequest } from '../../../src/main/chats/typed-text';
import { toolClassOf } from '../../../src/main/agents/tool-policy';
import { codeModeFor } from '../../../src/main/code-mode/policy';
import { engineOf } from '../../../src/main/engines/registry';
import { readOnlyRun, sessionFor } from '../../../src/main/engines/sessions';
import { tmp } from './helpers';

const MCP = 'http://127.0.0.1:4329/mcp/chat-1';
const APP = 'http://127.0.0.1:4329/mcp/app';

/** agy 1.5.14's session/new result, trimmed to what the app reads. */
const AGY_NEW = {
  sessionId: 'agy-session-1',
  models: { currentModelId: 'gemini-3.8-flash-high', availableModels: [
    { modelId: 'gemini-3.8-flash-high', name: 'Gemini 3.8 Flash (High)' }, { modelId: 'gemini-3.8-flash-low', name: 'Gemini 3.8 Flash (Low)' },
    { modelId: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6 (Thinking)' },
  ] },
  modes: { currentModeId: 'default', availableModes: [{ id: 'default' }, { id: 'accept-edits' }, { id: 'auto' }, { id: 'plan' }] },
  configOptions: [
    { id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: 'gemini-3.8-flash', options: [
      { value: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' }, { value: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6 (Thinking)' },
    ] },
    { id: 'thought_level', name: 'Thinking Level', category: 'thought_level', type: 'select', currentValue: 'high', options: [{ value: 'low' }, { value: 'medium' }, { value: 'high' }] },
    { id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: 'default', options: [{ value: 'default' }, { value: 'accept-edits' }, { value: 'auto' }, { value: 'plan' }] },
  ],
};

interface Inside {
  caps: Record<string, unknown>; sessionId: string | null; modes: string[];
  models: { current: string | null; available: string[] } | null; modelOption: string | null; params: { id: string; category?: string }[];
  mcpServers(): { name: string; type: string; url: string }[];
  brainContext(): { text: string }[];
  readState(r: object): void;
  request: (method: string, params: object) => Promise<object>;
  respond: (id: number | string, result: object) => void;
  onAgentRequest(id: number | string, method: string, p: object): Promise<void>;
  pending: (req: object) => void;
}

const open: AcpSession[] = [];
afterEach(async () => { await Promise.all(open.splice(0).map(s => s.close(500))); });

interface Live {
  s: Inside & { open: boolean; queue: { text: string; images: [] }[]; drain(): void; onUpdate(u: object): void };
  changed: Record<string, unknown>[]; items: { kind: string; code?: string; text?: string }[]; prompts: string[]; end(stopReason?: string): Promise<void>;
}

/** An Antigravity session with its session open, its prompts recorded and each turn ended by end(). */
function agyLive(extra: object = {}): Live {
  const changed: Record<string, unknown>[] = [], items: { kind: string; code?: string }[] = [], prompts: string[] = [];
  const sink = new Proxy({ changed: (c: Record<string, unknown>) => { changed.push(c); }, item: (i: { kind: string }) => { items.push(i); } }, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (() => {}) });
  const s = new AcpSession({
    engineId: 'antigravity', label: 'Antigravity', args: ['acp'], acpCommand: 'agy', modelOption: true, mcpHttp: true, appAsk: true,
    chatId: 'c', cwd: tmp('cwd'), mcpUrl: MCP, appMcpUrl: APP, ...extra,
  }, sink as never);
  open.push(s);
  const inside = s as unknown as Live['s'];
  let done: ((r: object) => void) | null = null;
  inside.request = (m, p) => {
    if (m !== 'session/prompt') return Promise.resolve({});
    prompts.push(((p as { prompt: { text?: string }[] }).prompt).map(x => x.text ?? '').join('\n'));
    return new Promise(r => { done = r; });
  };
  inside.open = true; inside.sessionId = 'sid';
  const end = async (stopReason = 'end_turn'): Promise<void> => { const d = done; done = null; d?.({ stopReason }); await new Promise(r => setImmediate(r)); };
  return { s: inside, changed, items, prompts, end };
}
const say = (l: Live, text: string): void => { l.s.queue.push({ text, images: [] }); l.s.drain(); };
const toolOut = (l: Live, id: string, out: string): void => { l.s.onUpdate({ sessionUpdate: 'tool_call', toolCallId: id, title: 'run_command', status: 'completed', rawOutput: out }); };
const bg = (l: Live): unknown[] => l.changed.filter(c => 'background' in c).map(c => c.background);

/** An Antigravity session as engines/sessions.ts builds it; under tests the real CLI never starts (cli.ts engineAllowed). */
function agy(extra: object = {}): Inside {
  const s = new AcpSession({
    engineId: 'antigravity', label: 'Antigravity', args: ['acp', '--disable-telemetry'], acpCommand: 'agy', loginCommand: 'agy acp --login',
    modelOption: true, mcpHttp: true, appAsk: true, chatId: 'c', cwd: tmp('cwd'), mcpUrl: MCP, appMcpUrl: APP, ...extra,
  }, { changed: () => {}, item: () => {}, models: () => {}, pending: () => {} } as never);
  open.push(s);
  return s as unknown as Inside;
}

describe('Antigravity engine (ADR 0332)', () => {
  it('is a catalog proposal that starts agy acp without any permission bypass, off and untrusted until the user turns it on', () => {
    const e = engineOf('antigravity')!;
    expect(e).toMatchObject({ kind: 'acp', command: 'agy', args: ['acp', '--disable-telemetry'], login: ['acp', '--login'], modelOption: true, mcpHttp: true, realCwd: true, noReadOnly: true, defaultOn: false, source: 'catalog', trusted: false });
    expect(e.modelFlag).toBeUndefined();
    expect(e.args!.join(' ')).not.toMatch(/dangerously|skip-permissions|yolo/);
    expect(e.catalog).toMatchObject({ signIn: 'agy acp --login', installUrl: 'https://antigravity.google' });
  });

  it("answers the app's own tools by their mcp_<server>_<tool> name; any other server, or run_code outside Code Mode, still asks", () => {
    expect(acpAppTool('mcp_second-brain_agent_report', MCP, APP)).toBe(true);
    expect(acpAppTool('mcp_second-brain_ask_user', MCP, APP, true)).toBe(true);
    expect(acpAppTool('mcp_second-brain_agent_report', MCP, APP, true)).toBe(false);
    expect(acpAppTool('mcp_second-brain-app_app_state', MCP, APP)).toBe(true);
    expect(acpAppTool('mcp_second-brain-app_app_state', MCP, null)).toBe(false);
    expect(acpAppTool('mcp_second-brain_navigate', MCP, APP)).toBe(false);
    expect(acpAppTool('mcp_second-brain-evil_agent_report', MCP, APP)).toBe(false);
    expect(acpAppTool('mcp_outlook_send_email', MCP, APP)).toBe(false);
    expect(acpAppTool('mcp_second-brain_run_code', MCP, APP)).toBe(false);
    expect(acpAppTool('mcp_second-brain_run_code', MCP, APP, false, true)).toBe(true);
    expect(acpAppTool('mcp_second-brain_run_code', MCP, APP, true, true)).toBe(false);
    expect(acpAppTool('mcp_second-brain_run_code', 'http://example.com/mcp/x', APP, false, true)).toBe(false);
  });

  it("a permission request for an app tool goes back allowed with no panel; a write still reaches the app's gates", async () => {
    const s = agy();
    const answers: [number | string, object][] = [], panels: object[] = [];
    s.respond = (id, r) => { answers.push([id, r]); };
    s.pending = req => { panels.push(req); };
    const options = [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }];
    await s.onAgentRequest('1', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'a', name: 'mcp_second-brain_agent_report', kind: 'other', title: 'Run mcp_second-brain_agent_report', rawInput: {} } });
    expect(answers).toEqual([['1', { outcome: { outcome: 'selected', optionId: 'allow' } }]]);
    await s.onAgentRequest('2', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'b', name: 'write_file', kind: 'edit', title: 'Write notes.md', rawInput: { path: 'notes.md' } } });
    await s.onAgentRequest('3', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'c', name: 'mcp_second-brain_run_code', kind: 'other', title: 'Run mcp_second-brain_run_code', rawInput: {} } });
    expect(answers).toHaveLength(1);
    expect(panels).toHaveLength(2);
  });

  it("passes the app's http MCP servers though initialize announces no mcpCapabilities; another engine without it gets none", () => {
    const s = agy();
    s.caps = { loadSession: true };
    expect(s.mcpServers().map(x => [x.name, x.type, x.url])).toEqual([['second-brain', 'http', MCP], ['second-brain-app', 'http', APP]]);
    const other = agy({ mcpHttp: false });
    other.caps = { loadSession: true };
    expect(other.mcpServers()).toEqual([]);
  });

  it('passes no direct connector next to the app servers on the tight MCP budget (mcpCompact), every connector otherwise', () => {
    const ext = [{ name: 'outlook-msoutlook-mcp', url: 'http://127.0.0.1:4329/mcp/ext/outlook' }];
    const compact = agy({ mcpCompact: true, extMcp: ext });
    compact.caps = {};
    expect(compact.mcpServers().map(x => x.name)).toEqual(['second-brain', 'second-brain-app']);
    const full = agy({ extMcp: ext });
    full.caps = {};
    expect(full.mcpServers().map(x => x.name)).toEqual(['second-brain', 'second-brain-app', 'outlook-msoutlook-mcp']);
    expect(engineOf('antigravity')).toMatchObject({ mcpCompact: true, waitBackground: true });
  });

  it("reads agy 1.5.14's background task lines: started, still running, done, already over", () => {
    expect(acpBackgroundEvent('Tool is running as a background task with task id: conv-1/task-3')).toEqual({ started: 'conv-1/task-3' });
    expect(acpBackgroundEvent('Task: conv-1/task-3\nStatus: RUNNING')).toEqual({ running: 'conv-1/task-3' });
    expect(acpBackgroundEvent('Task: conv-1/task-3\nStatus: DONE\nexit 0')).toEqual({ ended: 'conv-1/task-3' });
    expect(acpBackgroundEvent('cannot kill task "conv-1/task-3": task is not running (status: DONE)')).toEqual({ ended: 'conv-1/task-3' });
    expect(acpBackgroundEvent('ok, 3 files changed')).toBeNull();
  });

  it('a turn that ends while its own background command runs continues once with a visible line, then waits for it', async () => {
    const l = agyLive({ waitBackground: true });
    say(l, 'lancia i test');
    toolOut(l, 't1', 'Tool is running as a background task with task id: conv-1/task-1');
    expect(bg(l)).toEqual([1]);
    await l.end();
    expect(l.items.filter(i => i.kind === 'system').map(i => i.code)).toEqual(['bgWaitContinued']);
    expect(l.prompts).toEqual(['lancia i test', bgWaitPrompt(['conv-1/task-1'])]);
    toolOut(l, 't2', 'Task: conv-1/task-1\nStatus: RUNNING');
    await l.end();
    expect(l.prompts).toHaveLength(2); // one follow-up per task, never a loop
    expect(bg(l)).toEqual([1]);       // still running: the chat shows it, owedReport and auto-close wait
    say(l, 'com\'è andata?');
    toolOut(l, 't3', 'Task: conv-1/task-1\nStatus: DONE');
    expect(bg(l)).toEqual([1, 0]);
    await l.end();
    expect(l.prompts).toHaveLength(3);
  });

  it('no follow-up without waitBackground, after a stop by the user, or once the command ended; a task not seen again is settled', async () => {
    const off = agyLive();
    say(off, 'a');
    toolOut(off, 't1', 'Tool is running as a background task with task id: conv-1/task-1');
    await off.end();
    expect(off.prompts).toEqual(['a']);
    say(off, 'b');
    await off.end();
    expect(bg(off)).toEqual([1, 0]);

    const cancelled = agyLive({ waitBackground: true });
    say(cancelled, 'a');
    toolOut(cancelled, 't1', 'Tool is running as a background task with task id: conv-1/task-1');
    await cancelled.end('cancelled');
    expect(cancelled.prompts).toEqual(['a']);

    const over = agyLive({ waitBackground: true });
    say(over, 'a');
    toolOut(over, 't1', 'Tool is running as a background task with task id: conv-1/task-1');
    toolOut(over, 't2', 'Task: conv-1/task-1\nStatus: DONE');
    await over.end();
    expect(over.prompts).toEqual(['a']);
    expect(bg(over)).toEqual([1, 0]);
  });

  it('reads the model from its "model" option, not from models (one id per thinking level), with thought_level as the effort', () => {
    const s = agy();
    s.readState(AGY_NEW);
    expect(s.modelOption).toBe('model');
    expect(s.models).toEqual({ current: 'gemini-3.8-flash', available: ['gemini-3.8-flash', 'claude-sonnet-4-6'] });
    expect(s.params.find(p => p.category === 'thought_level')?.id).toBe('thought_level');
    expect(s.modes).toEqual(['default', 'accept-edits', 'auto', 'plan']);
  });

  it('works in "default", never in "auto" or "accept-edits"; an engine with only self-approving modes is refused', async () => {
    const s = agy();
    const sent: [string, object][] = [];
    s.request = async (m, p) => { sent.push([m, p]); return {}; };
    s.sessionId = 'sid';
    s.modes = ['accept-edits', 'auto', 'default', 'plan'];
    await (s as unknown as AcpSession).setPermissionMode('default' as never);
    expect(sent).toEqual([['session/set_mode', { sessionId: 'sid', modeId: 'default' }]]);
    s.modes = ['accept-edits', 'auto', 'plan'];
    await expect((s as unknown as AcpSession).setPermissionMode('default' as never)).rejects.toThrow(/non ha la modalità/);
  });

  it('opens its session in the long real path of the chat folder (8.3 short names expanded), the path as given when it cannot be resolved', async () => {
    const dir = tmp('cwd');
    expect(longPath(dir)).toBe(fs.realpathSync.native(dir));
    expect(longPath(dir + '-missing')).toBe(dir + '-missing');
    const s = agy({ cwd: dir, realCwd: true });
    const sent: [string, Record<string, unknown>][] = [];
    s.request = async (m, p) => { sent.push([m, p as Record<string, unknown>]); return AGY_NEW; };
    s.caps = {};
    await (s as unknown as { openSession(): Promise<void> }).openSession();
    expect(sent[0]![0]).toBe('session/new');
    expect(sent[0]![1].cwd).toBe(fs.realpathSync.native(dir));
    expect((s as unknown as { cwd: string }).cwd).toBe(fs.realpathSync.native(dir));
  });

  it('never runs a read-only chat: a comparison side, the ceiling «plan», or a role without edits, commands or brain writes', () => {
    expect(readOnlyRun({ readOnly: true })).toBe(true);
    expect(readOnlyRun({ ceiling: 'plan' })).toBe(true);
    expect(readOnlyRun({ toolPolicy: { allow: ['read', 'shell-read', 'web'] } })).toBe(true);
    expect(readOnlyRun({ toolPolicy: { allow: ['read', 'edit'] } })).toBe(false);
    expect(readOnlyRun({ ceiling: 'default', toolPolicy: null })).toBe(false);
    const e = engineOf('antigravity')!;
    const sink = { changed: () => {}, item: () => {}, models: () => {}, pending: () => {} } as never;
    expect(() => sessionFor(e, { chatId: 'c', cwd: tmp('cwd'), toolPolicy: { allow: ['read', 'shell-read'] } } as never, sink, {} as never)).toThrow(/sola lettura/);
  });

  it('runs in Code Mode like Cursor when enabled: run_code auto-allowed and first-turn hint sent, neither when off (ADR 0331, 0332)', async () => {
    expect(codeModeFor({ harness: 'antigravity', isOrchestrator: false, research: false } as never, true)).toBe(true);
    expect(codeModeFor({ harness: 'antigravity', isOrchestrator: false, research: false } as never, false)).toBe(false);
    expect(codeModeFor({ harness: 'antigravity', isOrchestrator: true, research: false } as never, true)).toBe(false);
    expect(codeModeFor({ harness: 'antigravity', isOrchestrator: false, research: true } as never, true)).toBe(false);

    const on = agy({ codeMode: true, brainInstructions: 'Regole.' });
    const answers: [number | string, object][] = [], panels: object[] = [];
    on.respond = (id, r) => { answers.push([id, r]); };
    on.pending = req => { panels.push(req); };
    const options = [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }];
    await on.onAgentRequest('1', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'c', name: 'mcp_second-brain_run_code', kind: 'other', title: 'Run mcp_second-brain_run_code', rawInput: {} } });
    expect(answers).toEqual([['1', { outcome: { outcome: 'selected', optionId: 'allow' } }]]);
    expect(panels).toHaveLength(0);
    expect(on.brainContext()[0]?.text).toMatch(/prefer the second-brain tool run_code/);

    const off = agy({ brainInstructions: 'Regole.' });
    expect(off.brainContext()[0]?.text).not.toMatch(/run_code/);
  });

  it('normalizes agy 1.5.29 call_mcp_tool (kind execute) so app-owned tools pass acpAppTool under readOnly and codeMode bounds', async () => {
    const options = [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }];
    const call = (rawInput: object, extra: object = {}) => ({
      sessionId: 'x', options,
      toolCall: { toolCallId: 'tc1', kind: 'execute', title: `MCP Tool ${(rawInput as { ToolName?: string }).ToolName ?? ''}`, rawInput, ...extra },
    });

    // Orchestrator / worker app-owned tools (second-brain-app:* and second-brain APP_CHAT_TOOLS)
    const normal = agy();
    const answers: [number | string, object][] = [], panels: Record<string, unknown>[] = [];
    normal.respond = (id, r) => { answers.push([id, r]); };
    normal.pending = req => { panels.push(req as Record<string, unknown>); };
    await normal.onAgentRequest('1', 'session/request_permission', call({ ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} }));
    await normal.onAgentRequest('2', 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'agent_delegate', Arguments: { role: 'artisan' } }));
    await normal.onAgentRequest('3', 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'show_ui', Arguments: { component: 'brief' } }));
    expect(answers).toEqual([
      ['1', { outcome: { outcome: 'selected', optionId: 'allow' } }],
      ['2', { outcome: { outcome: 'selected', optionId: 'allow' } }],
      ['3', { outcome: { outcome: 'selected', optionId: 'allow' } }],
    ]);
    expect(panels).toHaveLength(0);

    // Browser tools and run_code (with codeMode off) stay out of acpAppTool and reach the app's gates as mcp__second-brain__*
    await normal.onAgentRequest('4', 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'read_page', Arguments: { tabId: 1 } }));
    await normal.onAgentRequest('5', 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'run_code', Arguments: { code: '1+1' } }));
    expect(answers).toHaveLength(3);
    expect(panels).toHaveLength(2);
    expect(panels[0]).toMatchObject({ tool: 'mcp__second-brain__read_page', title: 'second-brain: read_page', input: { tabId: 1 } });
    expect(panels[1]).toMatchObject({ tool: 'mcp__second-brain__run_code', title: 'second-brain: run_code', input: { code: '1+1' } });

    // readOnly (uiOnly): only APP_UI_TOOLS pass acpAppTool; app-control, delegation and run_code do not
    const ro = agy({ readOnly: true, codeMode: true });
    const roAnswers: [number | string, object][] = [], roPanels: Record<string, unknown>[] = [];
    ro.respond = (id, r) => { roAnswers.push([id, r]); };
    ro.pending = req => { roPanels.push(req as Record<string, unknown>); };
    await ro.onAgentRequest('1', 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'ask_user', Arguments: { question: 'ok?' } }));
    await ro.onAgentRequest('2', 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'agent_delegate', Arguments: {} }));
    await ro.onAgentRequest('3', 'session/request_permission', call({ ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} }));
    await ro.onAgentRequest('4', 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'run_code', Arguments: {} }));
    expect(roAnswers).toEqual([['1', { outcome: { outcome: 'selected', optionId: 'allow' } }]]);
    expect(roPanels).toHaveLength(3);

    // codeMode on: run_code passes acpAppTool, browser call_mcp_tool is NOT refused as Shell, genuine run_command IS refused as Shell
    const cm = agy({ codeMode: true });
    const cmAnswers: [number | string, object][] = [], cmPanels: Record<string, unknown>[] = [];
    cm.respond = (id, r) => { cmAnswers.push([id, r]); };
    cm.pending = req => { cmPanels.push(req as Record<string, unknown>); };
    await cm.onAgentRequest('1', 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'run_code', Arguments: { code: 'return 1' } }));
    await cm.onAgentRequest('2', 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'tabs_list', Arguments: {} }));
    await cm.onAgentRequest('3', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'sh', kind: 'execute', title: 'run_command', rawInput: { CommandLine: 'git status' } } });
    expect(cmAnswers).toEqual([
      ['1', { outcome: { outcome: 'selected', optionId: 'allow' } }],
      ['3', { outcome: { outcome: 'selected', optionId: 'deny' } }],
    ]);
    expect(cmPanels).toHaveLength(1);
    expect(cmPanels[0]).toMatchObject({ tool: 'mcp__second-brain__tabs_list' });

    // Spoofing / look-alike servers never pass acpAppTool
    const spoof = agy({ codeMode: true });
    const spAnswers: [number | string, object][] = [], spPanels: Record<string, unknown>[] = [];
    spoof.respond = (id, r) => { spAnswers.push([id, r]); };
    spoof.pending = req => { spPanels.push(req as Record<string, unknown>); };
    await spoof.onAgentRequest('1', 'session/request_permission', call({ ServerName: 'second-brain-evil', ToolName: 'agent_report', Arguments: {} }));
    await spoof.onAgentRequest('2', 'session/request_permission', call({ ServerName: 'second-brain-app__evil', ToolName: 'app_digest', Arguments: {} }));
    await spoof.onAgentRequest('3', 'session/request_permission', call({ ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} }, { rawInput: { ServerName: 'second-brain-app', ToolName: 'app_digest', CommandLine: 'whoami' } }));
    expect(spAnswers).toEqual([['3', { outcome: { outcome: 'selected', optionId: 'deny' } }]]); // hybrid with CommandLine stayed Shell -> refused in Code Mode
    expect(spPanels).toHaveLength(2);
    expect(spPanels[0]).toMatchObject({ tool: 'mcp__second-brain-evil__agent_report' });
    expect(spPanels[1]).toMatchObject({ tool: 'Tool' }); // server containing "__" is never turned into mcp__second-brain-app__*
  });

  it('enforces permissions.json rules on normalized call_mcp_tool, direct mcp_*, resources and genuine empty shell commands', async () => {
    const policy = parsePolicy(JSON.stringify({
      version: 1,
      rules: [
        {
          id: 'prod-release', action: 'esegui', why: 'Production releases wait for Esegui', tools: ['command'],
          match: ['\\b(deploy|release)\\b[^;&|\\n]*(?:^|[^a-z])(prod|production)(?![a-z])'],
        },
        {
          id: 'prod-db-write-mcp', action: 'esegui', why: 'Prod DB writes via MCP wait for Esegui', tools: ['mcp'],
          match: [
            '(?:(?:^|[^a-z])(prod|production|prd)(?![a-z])|database\\.windows\\.net)[\\s\\S]*(?:query|sql|statement|command)"?\\s*:\\s*"?\\s*(insert|update|delete|drop)\\b',
            '(?:query|sql|statement|command)"?\\s*:\\s*"?\\s*(insert|update|delete|drop)\\b[\\s\\S]*(?:(?:^|[^a-z])(prod|production|prd)(?![a-z])|database\\.windows\\.net)',
          ],
        },
        {
          id: 'mail-teams-send', action: 'ask-user', why: 'Direct Outlook/Teams sends wait for ok', tools: ['*'],
          match: ['(?:^|\\s|__)[\\w-]*(outlook|msoutlook|gmail|mail|teams|msteams|exchange)[\\w-]*_{1,2}(?:[\\w-]*_)?(send|reply|forward|post)(?:_|\\b)'],
        },
      ],
    }));
    expect(policy.state).toBe('ok');

    const brain = tmp('brain');
    const rulesFile = path.join(brain, 'permissions.json');
    fs.writeFileSync(rulesFile, '{}');
    const options = [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }];

    const decide = async (toolCall: object) => {
      const s = agy({ cwd: brain });
      const captured: { req: Record<string, unknown>; whole: unknown }[] = [];
      (s as unknown as { pending: (req: Record<string, unknown>, whole?: unknown) => void }).pending = (req, whole) => { captured.push({ req, whole }); };
      await s.onAgentRequest('1', 'session/request_permission', { sessionId: 'x', options, toolCall });
      expect(captured).toHaveLength(1);
      const { req, whole } = captured[0]!;
      const gated = whole !== undefined ? { ...req, input: whole, whole: true } : req;
      return { req, verdict: autoPermit(gated as never, { cwd: brain, ceiling: null, policy, rulesFile, now: () => 0 }) };
    };

    // Safe call_mcp_tool (browser and external reads) auto-permit without spurious "command with no line"
    expect((await decide({ toolCallId: 'a', kind: 'execute', title: 'MCP Tool read_page', rawInput: { ServerName: 'second-brain', ToolName: 'read_page', Arguments: {} } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'b', kind: 'execute', title: 'MCP Tool outlook_search_emails', rawInput: { ServerName: 'outlook-msoutlook-mcp', ToolName: 'outlook_search_emails', Arguments: { query: 'test' } } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'c', kind: 'execute', title: 'MCP Tool execute_query', rawInput: { ServerName: 'mssql-prod', ToolName: 'execute_query', Arguments: { query: 'SELECT TOP 1 * FROM users' } } })).verdict.kind).toBe('allow');

    // External MCP sends via call_mcp_tool still trigger mail-teams-send (ask-user)
    expect((await decide({ toolCallId: 'd', kind: 'execute', title: 'MCP Tool outlook_send_email', rawInput: { ServerName: 'outlook-msoutlook-mcp', ToolName: 'outlook_send_email', Arguments: { to: 'a@b.c' } } })).verdict).toMatchObject({ kind: 'ask', rule: { id: 'mail-teams-send' } });
    expect((await decide({ toolCallId: 'e', kind: 'execute', title: 'MCP Tool send_email', rawInput: { ServerName: 'outlook', ToolName: 'send_email', Arguments: { to: 'a@b.c' } } })).verdict).toMatchObject({ kind: 'ask', rule: { id: 'mail-teams-send' } });
    expect((await decide({ toolCallId: 'f', kind: 'execute', title: 'MCP Tool teams_send_message', rawInput: { ServerName: 'teams-msteams-mcp', ToolName: 'teams_send_message', Arguments: { text: 'hi' } } })).verdict).toMatchObject({ kind: 'ask', rule: { id: 'mail-teams-send' } });

    // Prod DB writes via call_mcp_tool still trigger prod-db-write-mcp (esegui deny)
    expect((await decide({ toolCallId: 'g', kind: 'execute', title: 'MCP Tool execute_query', rawInput: { ServerName: 'mssql-prod', ToolName: 'execute_query', Arguments: { query: 'UPDATE users SET active = 0' } } })).verdict).toMatchObject({ kind: 'deny', rule: { id: 'prod-db-write-mcp', action: 'esegui' } });
    expect((await decide({ toolCallId: 'h', kind: 'execute', title: 'MCP Tool execute_query', rawInput: { ServerName: 'mssql', ToolName: 'execute_query', Arguments: { server: 'prod-sql.example.com', query: 'DELETE FROM orders' } } })).verdict).toMatchObject({ kind: 'deny', rule: { id: 'prod-db-write-mcp', action: 'esegui' } });

    // Writing permissions.json via call_mcp_tool still asks (rulesFile)
    expect((await decide({ toolCallId: 'i', kind: 'execute', title: 'MCP Tool write_file', rawInput: { ServerName: 'fs', ToolName: 'write_file', Arguments: { path: rulesFile, content: '{}' } } })).verdict).toMatchObject({ kind: 'ask', rulesFile: true });

    // Direct mcp_* with generic title (or kind execute) still preserves the MCP name for mail-teams-send
    expect((await decide({ toolCallId: 'j', name: 'mcp_outlook_send_email', kind: 'other', title: 'Send email', rawInput: { to: 'a@b.c' } })).verdict).toMatchObject({ kind: 'ask', rule: { id: 'mail-teams-send' } });
    expect((await decide({ toolCallId: 'k', name: 'mcp_outlook_send_email', kind: 'execute', title: 'Send email', rawInput: { to: 'a@b.c' } })).verdict).toMatchObject({ kind: 'ask', rule: { id: 'mail-teams-send' } });

    // list_resources and read_resource via execute: safe ones auto-permit, permissions.json URI still asks
    expect((await decide({ toolCallId: 'l', name: 'list_resources', kind: 'execute', title: 'List resources', rawInput: { ServerName: 'second-brain' } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'm', name: 'read_resource', kind: 'execute', title: 'Read resource', rawInput: { ServerName: 'fs', Uri: `file://${rulesFile}` } })).verdict).toMatchObject({ kind: 'ask', rulesFile: true });

    // Non-shell execute built-ins vs genuine shell / unsafe execute tools
    expect((await decide({ toolCallId: 'n', name: 'update_steps', kind: 'execute', title: 'Update steps', rawInput: { steps: [] } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'o', name: 'search_web', kind: 'execute', title: 'Search web', rawInput: { query: 'vitest' } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'p', name: 'manage_task', kind: 'execute', title: 'Manage task', rawInput: { Action: 'status', TaskId: 't1' } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'q', name: 'manage_task', kind: 'execute', title: 'Manage task', rawInput: { Action: 'send_input', TaskId: 't1', Input: 'y\n' } })).verdict).toMatchObject({ kind: 'ask', reason: 'a command with no line, under a brain rule' });
    expect((await decide({ toolCallId: 'r', name: 'run_workflow', kind: 'execute', title: 'Run workflow', rawInput: { Script: 'print(1)' } })).verdict).toMatchObject({ kind: 'ask', reason: 'a command with no line, under a brain rule' });

    // Genuine shell commands: empty/missing CommandLine still fails closed; prod-release still denies with Esegui
    expect((await decide({ toolCallId: 's', name: 'run_command', kind: 'execute', title: 'Shell', rawInput: {} })).verdict).toMatchObject({ kind: 'ask', reason: 'a command with no line, under a brain rule' });
    expect((await decide({ toolCallId: 't', name: 'run_command', kind: 'execute', title: 'Shell', rawInput: { CommandLine: '   ' } })).verdict).toMatchObject({ kind: 'ask', reason: 'a command with no line, under a brain rule' });
    expect((await decide({ toolCallId: 'u', name: 'run_command', kind: 'execute', title: 'Shell', rawInput: { CommandLine: 'npm run deploy -- --env prod' } })).verdict).toMatchObject({ kind: 'deny', rule: { id: 'prod-release', action: 'esegui' } });
    expect((await decide({ toolCallId: 'v', name: 'run_command', kind: 'execute', title: 'Shell', rawInput: { CommandLine: 'git status' } })).verdict.kind).toBe('allow');
  });

  it('normalizes tool_call items, handles empty request_permission rawInput from earlier tool_call, masks typed passwords, and classifies mcp_* tools', async () => {
    const l = agyLive();
    l.s.onUpdate({
      sessionUpdate: 'tool_call', toolCallId: 'tc-type', kind: 'execute', title: 'MCP Tool type', status: 'in_progress',
      rawInput: { ServerName: 'second-brain', ToolName: 'type', Arguments: { ref: 'e1', text: 's3cr3t!' } },
    });
    const toolItem = l.items[0] as unknown as { kind: 'tool'; name: string; summary: string; input: Record<string, unknown> };
    expect(toolItem).toMatchObject({ kind: 'tool', name: 'mcp__second-brain__type', summary: 'second-brain: type', input: { ref: 'e1', text: 's3cr3t!' } });
    expect(maskTypedItem(toolItem as never)).toMatchObject({ input: { ref: 'e1', text: '•••' } });

    // Follow-up request_permission with empty rawInput still reads whole input from earlier tool_call
    const captured: { req: Record<string, unknown>; whole: unknown }[] = [];
    (l.s as unknown as { pending: (req: Record<string, unknown>, whole?: unknown) => void }).pending = (req, whole) => { captured.push({ req, whole }); };
    await l.s.onAgentRequest('1', 'session/request_permission', {
      sessionId: 'sid',
      options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }],
      toolCall: { toolCallId: 'tc-type', kind: 'execute', title: 'MCP Tool type', rawInput: {} },
    });
    expect(captured).toHaveLength(1);
    expect(captured[0]!.req).toMatchObject({ tool: 'mcp__second-brain__type', title: 'second-brain: type', input: { ref: 'e1', text: 's3cr3t!' } });
    expect(captured[0]!.whole).toEqual({ ref: 'e1', text: 's3cr3t!' });
    expect(maskTypedRequest(captured[0]!.req as never)).toMatchObject({ input: { ref: 'e1', text: '•••' } });

    // Non-antigravity engines do not trigger Antigravity-specific call_mcp_tool unwrapping
    expect(normalizeAcpTool('cursor', 'Shell', '', 'MCP Tool app_digest', { ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} })).toBeNull();

    // toolClassOf handles Antigravity's single-underscore mcp_<server>_<tool>
    expect(toolClassOf('mcp_second-brain_read_page')).toBeNull();
    expect(toolClassOf('mcp_second-brain-app_app_state')).toBeNull();
    expect(toolClassOf('mcp_second-brain-evil_agent_report')).toBe('mcp');
    expect(toolClassOf('mcp_outlook_send_email')).toBe('mcp');
  });
});
