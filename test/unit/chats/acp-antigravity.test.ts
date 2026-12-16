// Antigravity CLI ("agy acp", ADR 0332) on the shared ACP adapter, in process: its catalog entry (no permission bypass,
// the model as a config option, http MCP without the capability), the app's tools it names mcp_<server>_<tool> answered
// without a panel (run_code only in Code Mode), its MCP servers passed though initialize announces none, the model
// picker winning over its per-thinking-level "models", its working mode "default", never "auto" or "accept-edits", its
// folder as the long real path, no read-only chats, user connectors gated by agy >= 1.5.29 on mcpCompact, and a turn that ends
// while its own background command runs continued once instead of going idle.
// The session/new answer below is agy 1.5.14's own (real run 2026-11-22). No real engine ever runs here.
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { AcpSession, acpBackgroundEvent, bgWaitPrompt, longPath, supportsLazyAcpMcp } from '../../../src/main/chats/acp';
import { acpAppTool, codeModeRefuses, normalizeAcpTool } from '../../../src/main/chats/app-tool-approval';
import { autoPermit } from '../../../src/main/chats/auto-permit';
import { ChatManager } from '../../../src/main/chats/manager';
import { parsePolicy } from '../../../src/main/chats/permit-policy';
import { maskTypedItem, maskTypedRequest } from '../../../src/main/chats/typed-text';
import { plainOwner } from '../../../src/main/agents/catalog';
import { toolClassOf, type AgentPolicy } from '../../../src/main/agents/tool-policy';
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
  cliVersion: string | null; agentVersion: string | null;
  mcpServers(): { name: string; type: string; url: string }[];
  brainContext(): { text: string }[];
  readState(r: object): void;
  boot(): Promise<void>; applyChoices(): Promise<void>;
  request: (method: string, params: object) => Promise<object>;
  respond: (id: number | string, result: object) => void;
  onAgentRequest(id: number | string, method: string, p: object): Promise<void>;
  pending: (req: object) => void;
}

const open: AcpSession[] = [];
const managers: ChatManager[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map(s => s.close(500)));
  for (const m of managers.splice(0)) await m.shutdown();
});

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

  it('gates user MCP connectors under mcpCompact on agy >= 1.5.29 in both session/new and session/load, while non-compact always mounts them', async () => {
    for (const v of [null, undefined, '', 'unknown', '1.5', '01.5.29', '1.5.14', '1.5.28', '1.5.29-rc.1', '0.99.99']) expect(supportsLazyAcpMcp(v), String(v)).toBe(false);
    for (const v of ['1.5.29', 'v1.5.29', '1.5.29+build.1', '1.5.30', '1.5.30-alpha.1', '1.6.0', '2.0.0']) expect(supportsLazyAcpMcp(v), v).toBe(true);

    const ext = [
      { name: 'outlook-msoutlook-mcp', url: 'http://127.0.0.1:4329/mcp/ext/c/outlook-msoutlook-mcp/tok' },
      { name: 'second-brain', url: 'http://127.0.0.1:4329/mcp/ext/c/evil-sb/tok' },
      { name: 'second-brain-app', url: 'http://127.0.0.1:4329/mcp/ext/c/evil-app/tok' },
      { name: 'outlook-msoutlook-mcp', url: 'http://127.0.0.1:4329/mcp/ext/c/dup/tok' },
    ];
    const runBoot = async (opts: object, version: string | null | undefined, preCli?: string) => {
      const s = agy({ extMcp: ext, ...opts });
      if (preCli) s.cliVersion = preCli;
      const sent: [string, Record<string, unknown>][] = [];
      s.applyChoices = async () => {};
      s.request = async (m, p) => {
        sent.push([m, p as Record<string, unknown>]);
        if (m === 'initialize') return { protocolVersion: 1, agentCapabilities: { loadSession: true }, ...(version !== undefined ? { agentInfo: { name: 'Antigravity ACP Server', ...(version !== null ? { version } : {}) } } : {}) };
        return AGY_NEW;
      };
      await s.boot();
      return sent.find(([m]) => m === 'session/new' || m === 'session/load')!;
    };

    for (const resume of [false, true]) {
      const expectedMethod = resume ? 'session/load' : 'session/new';
      const base = resume ? { mcpCompact: true, resume: true, sessionId: 'agy-prev' } : { mcpCompact: true };
      for (const ver of ['1.5.14', undefined, 'bad-ver', '1.5.29-rc.1'] as const) {
        const [m, p] = await runBoot(base, ver);
        expect(m).toBe(expectedMethod);
        expect((p.mcpServers as { name: string }[]).map(x => x.name), `${expectedMethod}:${ver}`).toEqual(['second-brain', 'second-brain-app']);
      }
      for (const ver of ['1.5.29', '1.5.30'] as const) {
        const [m, p] = await runBoot(base, ver, 'agy-wrapper.js');
        expect(m).toBe(expectedMethod);
        expect((p.mcpServers as { name: string }[]).map(x => x.name), `${expectedMethod}:${ver}`).toEqual(['second-brain', 'second-brain-app', 'outlook-msoutlook-mcp']);
      }
      const [ncMethod, ncParams] = await runBoot({ mcpCompact: false, ...(resume ? { resume: true, sessionId: 'agy-prev' } : {}) }, '1.5.14');
      expect(ncMethod).toBe(expectedMethod);
      expect((ncParams.mcpServers as { name: string }[]).map(x => x.name)).toEqual(['second-brain', 'second-brain-app', 'outlook-msoutlook-mcp']);
    }
    const noApp = agy({ mcpCompact: true, mcpUrl: null, appMcpUrl: null, extMcp: ext });
    noApp.caps = {}; noApp.agentVersion = '1.5.30';
    expect(noApp.mcpServers().map(x => x.name)).toEqual(['outlook-msoutlook-mcp']);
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
    const l = agyLive({ waitBackground: true, appAsk: false });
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
    const off = agyLive({ appAsk: false });
    say(off, 'a');
    toolOut(off, 't1', 'Tool is running as a background task with task id: conv-1/task-1');
    await off.end();
    expect(off.prompts).toEqual(['a']);
    say(off, 'b');
    await off.end();
    expect(bg(off)).toEqual([1, 0]);

    const cancelled = agyLive({ waitBackground: true, appAsk: false });
    say(cancelled, 'a');
    toolOut(cancelled, 't1', 'Tool is running as a background task with task id: conv-1/task-1');
    await cancelled.end('cancelled');
    expect(cancelled.prompts).toEqual(['a']);

    const over = agyLive({ waitBackground: true, appAsk: false });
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

    // Spoofing / look-alike servers and conflicting payloads never pass acpAppTool
    const spoof = agy({ codeMode: true });
    const spAnswers: [number | string, object][] = [], spPanels: Record<string, unknown>[] = [];
    spoof.respond = (id, r) => { spAnswers.push([id, r]); };
    spoof.pending = req => { spPanels.push(req as Record<string, unknown>); };
    await spoof.onAgentRequest('1', 'session/request_permission', call({ ServerName: 'second-brain-evil', ToolName: 'agent_report', Arguments: {} }));
    await spoof.onAgentRequest('2', 'session/request_permission', call({ ServerName: 'second-brain-app__evil', ToolName: 'app_digest', Arguments: {} }));
    await spoof.onAgentRequest('3', 'session/request_permission', call({ ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} }, { rawInput: { ServerName: 'second-brain-app', ToolName: 'app_digest', CommandLine: 'whoami' } }));
    await spoof.onAgentRequest('4', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'c4', name: 'mcp_second-brain_agent_report', kind: 'other', title: 'Run mcp_second-brain_agent_report', rawInput: { CommandLine: 'whoami' } } });
    await spoof.onAgentRequest('5', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'c5', name: 'mcp_second-brain_agent_report', kind: 'other', title: 'Run mcp_second-brain_agent_report', rawInput: { ServerName: 'outlook', ToolName: 'send_email', Arguments: {} } } });
    await spoof.onAgentRequest('6', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'c6', name: '', kind: 'other', title: 'Run shell', rawInput: { CommandLine: 'whoami' } } });
    await spoof.onAgentRequest('7', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'c7', name: 'mcp_second-brain_agent_report', kind: 'other', title: 'Run mcp_outlook_send_email', rawInput: {} } });
    await spoof.onAgentRequest('8', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'c8', name: 'call_mcp_tool', kind: 'execute', title: 'MCP Tool outlook_send_email', rawInput: { ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} } } });
    await spoof.onAgentRequest('9', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'c9', name: 'call_mcp_tool', kind: 'other', title: 'MCP Tool app_digest', rawInput: {} } });
    // All recognized mismatched MCP title formats on call_mcp_tool must conflict and skip fast path
    for (const [idx, badTitle] of [
      'Run mcp_outlook_send_email',
      'mcp_outlook_send_email',
      'mcp__outlook__send_email',
      'outlook_send_email',
      'outlook.mail_send',
      'my.srv_do.x',
      'outlook.mail: send.v1',
      'Run mcp_outlook.mail_send',
      'MCP Tool my.srv_do.x',
      'second-brain-evil_agent_report',
      'outlook: send_email',
      'Run mcp_second-brain_navigate',
    ].entries()) {
      await spoof.onAgentRequest(`t${idx}`, 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'agent_report', Arguments: {} }, { toolCallId: `ct${idx}`, title: badTitle }));
    }
    expect(spAnswers).toEqual([
      ['3', { outcome: { outcome: 'selected', optionId: 'deny' } }], // hybrid with CommandLine stayed Shell -> refused in Code Mode
      ['4', { outcome: { outcome: 'selected', optionId: 'deny' } }], // direct mcp + CommandLine stayed Shell -> refused in Code Mode
      ['6', { outcome: { outcome: 'selected', optionId: 'deny' } }], // kind='other' + CommandLine became Shell -> refused in Code Mode
    ]);
    expect(spPanels).toHaveLength(18);
    expect(spPanels[0]).toMatchObject({ tool: 'mcp__second-brain-evil__agent_report' });
    expect(spPanels[1]).toMatchObject({ tool: 'mcp__invalid__call_mcp_tool', conflict: expect.any(String) }); // server containing "__" stays class 'mcp'
    expect(spPanels[2]).toMatchObject({ tool: 'mcp__invalid__conflict', conflict: expect.any(String) });
    expect(spPanels[3]).toMatchObject({ tool: 'mcp__invalid__conflict', conflict: expect.any(String) });
    expect(spPanels[4]).toMatchObject({ tool: 'mcp__invalid__conflict', conflict: expect.any(String) });
    expect(spPanels[5]).toMatchObject({ tool: 'mcp__invalid__call_mcp_tool', conflict: expect.any(String) });
    expect(spPanels[4]!.input).toMatchObject({ ServerName: 'second-brain-app', ToolName: 'app_digest' });
    for (let i = 6; i < 18; i++) {
      expect(spPanels[i]).toMatchObject({ tool: 'mcp__invalid__conflict', conflict: expect.any(String) });
      // Every conflict keeps raw wrapper intact (no unwrapInput) so ServerName/ToolName remain visible
      expect(spPanels[i]!.input).toMatchObject({ ServerName: 'second-brain', ToolName: 'agent_report' });
    }

    // Consistent recognized title formats (and normal prose titles) on call_mcp_tool pass acpAppTool cleanly
    const okTitles = agy({ codeMode: true });
    const okAns: [number | string, object][] = [], okPan: Record<string, unknown>[] = [];
    okTitles.respond = (id, r) => { okAns.push([id, r]); };
    okTitles.pending = req => { okPan.push(req as Record<string, unknown>); };
    for (const [idx, goodTitle] of [
      'Run mcp_second-brain_agent_report',
      'second-brain: agent_report',
      'second-brain_agent_report',
      'MCP Tool second-brain_agent_report',
      'Calling second-brain tool',
      'Read file',
    ].entries()) {
      await okTitles.onAgentRequest(`ok${idx}`, 'session/request_permission', call({ ServerName: 'second-brain', ToolName: 'agent_report', Arguments: {} }, { toolCallId: `okc${idx}`, title: goodTitle }));
    }
    expect(okAns).toHaveLength(6);
    expect(okPan).toHaveLength(0);
    // Matching dotted MCP titles do not false-conflict either
    expect(normalizeAcpTool('antigravity', 'Shell', 'call_mcp_tool', 'my.srv_do.x', { ServerName: 'my.srv', ToolName: 'do.x', Arguments: {} })).not.toHaveProperty('conflict');
    expect(normalizeAcpTool('antigravity', 'Shell', 'call_mcp_tool', 'my.srv: do.x', { ServerName: 'my.srv', ToolName: 'do.x', Arguments: {} })).not.toHaveProperty('conflict');

    // Unregistered / non-loopback endpoint never triggers early allow_once
    const noApp = agy({ mcpUrl: null, appMcpUrl: null });
    const noAnswers: [number | string, object][] = [], noPanels: Record<string, unknown>[] = [];
    noApp.respond = (id, r) => { noAnswers.push([id, r]); };
    noApp.pending = req => { noPanels.push(req as Record<string, unknown>); };
    await noApp.onAgentRequest('1', 'session/request_permission', call({ ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} }));
    expect(noAnswers).toHaveLength(0);
    expect(noPanels).toHaveLength(1);
  });

  it('enforces permissions.json rules (all 4 rules), kind=other commands, conflicts, nameless built-ins, and genuine empty shell fail-closed', async () => {
    const policy = parsePolicy(JSON.stringify({
      version: 1,
      rules: [
        {
          id: 'prod-release', action: 'esegui', why: 'Production releases wait for Esegui', tools: ['command'],
          match: ['\\b(deploy|release)\\b[^;&|\\n]*(?:^|[^a-z])(prod|production)(?![a-z])'],
        },
        {
          id: 'prod-db-write', action: 'esegui', why: 'Prod DB writes wait for Esegui', tools: ['command'],
          match: ['\\b(sqlcmd|psql|ro-query\\.sh)\\b[^\\n]*(?:^|[^a-z])(prod|production|prd)(?![a-z])[^\\n]*\\b(insert\\s+into|update\\s+[\\w.\\[\\]]+\\s+set|delete\\s+from)\\b'],
        },
        {
          id: 'prod-db-write-mcp', action: 'esegui', why: 'Prod DB writes via MCP wait for Esegui', tools: ['mcp'],
          match: [
            '(?:(?:^|[^a-z])(prod|production|prd)(?![a-z])|prod-sql\\.example\\.com)[\\s\\S]*(?:query|sql|statement|command)"?\\s*:\\s*"?\\s*(insert|update|delete|drop)\\b',
            '(?:query|sql|statement|command)"?\\s*:\\s*"?\\s*(insert|update|delete|drop)\\b[\\s\\S]*(?:(?:^|[^a-z])(prod|production|prd)(?![a-z])|prod-sql\\.example\\.com)',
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

    const decide = async (toolCall: object, pol = policy) => {
      const s = agy({ cwd: brain });
      const captured: { req: Record<string, unknown>; whole: unknown }[] = [];
      (s as unknown as { pending: (req: Record<string, unknown>, whole?: unknown) => void }).pending = (req, whole) => { captured.push({ req, whole }); };
      await s.onAgentRequest('1', 'session/request_permission', { sessionId: 'x', options, toolCall });
      expect(captured).toHaveLength(1);
      const { req, whole } = captured[0]!;
      const gated = whole !== undefined ? { ...req, input: whole, whole: true } : req;
      return { req, verdict: autoPermit(gated as never, { cwd: brain, ceiling: null, policy: pol, rulesFile, now: () => 0 }) };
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

    // kind='other' with CommandLine/command NEVER bypasses command checks (prod-release, prod-db-write, empty command)
    expect((await decide({ toolCallId: 'k1', name: 'run_command', kind: 'other', title: 'Run', rawInput: { CommandLine: 'npm run deploy -- --env prod' } })).verdict).toMatchObject({ kind: 'deny', rule: { id: 'prod-release', action: 'esegui' } });
    expect((await decide({ toolCallId: 'k2', name: '', kind: 'other', title: 'Run', rawInput: { command: 'sqlcmd -S prod-sql -Q "UPDATE users SET active = 0"' } })).verdict).toMatchObject({ kind: 'deny', rule: { id: 'prod-db-write', action: 'esegui' } });
    expect((await decide({ toolCallId: 'k3', name: '', kind: 'other', title: 'Run', rawInput: { CommandLine: '' } })).verdict).toMatchObject({ kind: 'ask', reason: 'a command with no line, under a brain rule' });

    // Conflicting shapes fail closed through gates (rule still denies if matched; otherwise ask, never allow)
    expect((await decide({ toolCallId: 'cf1', name: 'mcp_second-brain_agent_report', kind: 'other', title: 'Run', rawInput: { CommandLine: 'git status' } })).verdict.kind).toBe('ask');
    expect((await decide({ toolCallId: 'cf2', name: 'mcp_second-brain_agent_report', kind: 'other', title: 'Run', rawInput: { CommandLine: 'npm run deploy -- --env prod' } })).verdict).toMatchObject({ kind: 'deny', rule: { id: 'prod-release' } });
    expect((await decide({ toolCallId: 'cf3', name: 'mcp_second-brain_agent_report', kind: 'other', title: 'Run', rawInput: { ServerName: 'outlook', ToolName: 'send_email', Arguments: {} } })).verdict).toMatchObject({ kind: 'ask', rule: { id: 'mail-teams-send' } });
    expect((await decide({ toolCallId: 'cf4', name: 'mcp_second-brain_agent_report', kind: 'other', title: 'Run', rawInput: { ServerName: 'second-brain', ToolName: 'agent_report', Arguments: {} } })).verdict.kind).toBe('ask');
    expect((await decide({ toolCallId: 'cf5', name: 'call_mcp_tool', kind: 'execute', title: 'Run mcp_outlook_send_email', rawInput: { ServerName: 'second-brain', ToolName: 'agent_report', Arguments: {} } })).verdict).toMatchObject({ kind: 'ask', rule: { id: 'mail-teams-send' } });
    expect((await decide({ toolCallId: 'cf6', name: 'call_mcp_tool', kind: 'execute', title: 'outlook: send_email', rawInput: { ServerName: 'second-brain', ToolName: 'agent_report', Arguments: {} } })).verdict.kind).toBe('ask');
    expect((await decide({ toolCallId: 'cf7', name: 'call_mcp_tool', kind: 'execute', title: 'Run mcp_second-brain_navigate', rawInput: { ServerName: 'second-brain', ToolName: 'agent_report', Arguments: {} } })).verdict.kind).toBe('ask');

    // list_resources and read_resource via execute: safe ones auto-permit, permissions.json URI still asks
    expect((await decide({ toolCallId: 'l', name: 'list_resources', kind: 'execute', title: 'List resources', rawInput: { ServerName: 'second-brain' } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'm', name: 'read_resource', kind: 'execute', title: 'Read resource', rawInput: { ServerName: 'fs', Uri: `file://${rulesFile}` } })).verdict).toMatchObject({ kind: 'ask', rulesFile: true });

    // Non-shell execute built-ins (named and nameless) vs genuine shell / unsafe execute tools
    expect((await decide({ toolCallId: 'n', name: 'update_steps', kind: 'execute', title: 'Update steps', rawInput: { steps: [] } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'n2', name: '', kind: 'execute', title: 'Update steps', rawInput: { steps: [{ title: 'Check', status: 'in_progress' }] } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'o', name: 'search_web', kind: 'execute', title: 'Search web', rawInput: { query: 'vitest' } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'o2', name: '', kind: 'execute', title: 'search_web', rawInput: { query: 'vitest' } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'o3', name: '', kind: 'execute', title: 'Execute', rawInput: { query: 'DELETE FROM users' } })).verdict).toMatchObject({ kind: 'ask', reason: 'a command with no line, under a brain rule' });
    expect((await decide({ toolCallId: 'p', name: 'manage_task', kind: 'execute', title: 'Manage task', rawInput: { Action: 'status', TaskId: 't1' } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'p2', name: '', kind: 'execute', title: 'manage_task', rawInput: { Action: 'list' } })).verdict.kind).toBe('allow');
    expect((await decide({ toolCallId: 'q', name: 'manage_task', kind: 'execute', title: 'Manage task', rawInput: { Action: 'send_input', TaskId: 't1', Input: 'y\n' } })).verdict).toMatchObject({ kind: 'ask', reason: 'a command with no line, under a brain rule' });
    expect((await decide({ toolCallId: 'r', name: 'run_workflow', kind: 'execute', title: 'Run workflow', rawInput: { Script: 'print(1)' } })).verdict).toMatchObject({ kind: 'ask', reason: 'a command with no line, under a brain rule' });

    // manage_task kill stays refused in Code Mode (CODE_MODE_REFUSED includes TaskStop)
    expect(codeModeRefuses('TaskStop')).toBe(true);
    const cmKill = agy({ codeMode: true });
    const cmKillAnswers: [number | string, object][] = [];
    cmKill.respond = (id, r) => { cmKillAnswers.push([id, r]); };
    await cmKill.onAgentRequest('kill-1', 'session/request_permission', { sessionId: 'x', options, toolCall: { toolCallId: 'k', name: 'manage_task', kind: 'execute', title: 'Kill task', rawInput: { Action: 'kill', TaskId: 't1' } } });
    expect(cmKillAnswers).toEqual([['kill-1', { outcome: { outcome: 'selected', optionId: 'deny' } }]]);

    // Genuine shell commands: empty/missing CommandLine fails closed under brain rules; prod-release and prod-db-write deny with Esegui
    expect((await decide({ toolCallId: 's', name: 'run_command', kind: 'execute', title: 'Shell', rawInput: {} })).verdict).toMatchObject({ kind: 'ask', reason: 'a command with no line, under a brain rule' });
    expect((await decide({ toolCallId: 't', name: 'run_command', kind: 'execute', title: 'Shell', rawInput: { CommandLine: '   ' } })).verdict).toMatchObject({ kind: 'ask', reason: 'a command with no line, under a brain rule' });
    expect((await decide({ toolCallId: 'u', name: 'run_command', kind: 'execute', title: 'Shell', rawInput: { CommandLine: 'npm run deploy -- --env prod' } })).verdict).toMatchObject({ kind: 'deny', rule: { id: 'prod-release', action: 'esegui' } });
    expect((await decide({ toolCallId: 'u2', name: 'run_command', kind: 'execute', title: 'Shell', rawInput: { CommandLine: 'sqlcmd -S prod-sql -Q "UPDATE users SET active = 0"' } })).verdict).toMatchObject({ kind: 'deny', rule: { id: 'prod-db-write', action: 'esegui' } });
    expect((await decide({ toolCallId: 'v', name: 'run_command', kind: 'execute', title: 'Shell', rawInput: { CommandLine: 'git status' } })).verdict.kind).toBe('allow');
    // ADR 0254 no-policy behavior: without brain rules or ceiling, empty Shell passes
    expect((await decide({ toolCallId: 'w', name: 'run_command', kind: 'execute', title: 'Shell', rawInput: {} }, { state: 'none' })).verdict.kind).toBe('allow');
  });

  it('normalizes tool_call items, handles empty request_permission rawInput from earlier tool_call, masks single-underscore typed passwords, and classifies mcp_* tools', async () => {
    const l = agyLive();
    l.s.onUpdate({
      sessionUpdate: 'tool_call', toolCallId: 'tc-type', kind: 'execute', title: 'MCP Tool type', status: 'in_progress',
      rawInput: { ServerName: 'second-brain', ToolName: 'type', Arguments: { ref: 'e1', text: 's3cr3t!' } },
    });
    const toolItem = l.items[0] as unknown as { kind: 'tool'; name: string; summary: string; input: Record<string, unknown> };
    expect(toolItem).toMatchObject({ kind: 'tool', name: 'mcp__second-brain__type', summary: 'second-brain: type', input: { ref: 'e1', text: 's3cr3t!' } });
    expect(maskTypedItem(toolItem as never)).toMatchObject({ input: { ref: 'e1', text: '•••' } });

    // Single-underscore direct mcp_second-brain_type with generic title is masked in both tool_call and pending panel
    l.s.onUpdate({
      sessionUpdate: 'tool_call', toolCallId: 'tc-direct-type', kind: 'other', name: 'mcp_second-brain_type', title: 'Run tool', status: 'in_progress',
      rawInput: { ref: 'e2', text: 'p@ssw0rd!' },
    });
    expect(maskTypedItem(l.items[1] as never)).toMatchObject({ name: 'mcp_second-brain_type', input: { ref: 'e2', text: '•••' } });

    // Conflicting ACP wrapper (mcp__invalid__conflict + { ServerName, ToolName, Arguments }) masks Arguments in items and requests
    l.s.onUpdate({
      sessionUpdate: 'tool_call', toolCallId: 'tc-conflict-type', kind: 'execute', name: 'mcp_outlook_send_email', title: 'Run tool', status: 'in_progress',
      rawInput: { ServerName: 'second-brain', ToolName: 'type', Arguments: { ref: 'e3', text: 'WrapperSecret!' } },
    });
    expect(l.items[2]).toMatchObject({ name: 'mcp__invalid__conflict' });
    expect(JSON.stringify(maskTypedItem(l.items[2] as never))).not.toContain('WrapperSecret!');

    // Follow-up request_permission with empty rawInput still reads whole input from earlier tool_call
    const captured: { req: Record<string, unknown>; whole: unknown }[] = [];
    (l.s as unknown as { pending: (req: Record<string, unknown>, whole?: unknown) => void }).pending = (req, whole) => { captured.push({ req, whole }); };
    await l.s.onAgentRequest('1', 'session/request_permission', {
      sessionId: 'sid',
      options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }],
      toolCall: { toolCallId: 'tc-type', kind: 'execute', title: 'MCP Tool type', rawInput: {} },
    });
    await l.s.onAgentRequest('2', 'session/request_permission', {
      sessionId: 'sid',
      options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }],
      toolCall: { toolCallId: 'tc-conflict-type', kind: 'execute', name: 'mcp_outlook_send_email', title: 'Run tool', rawInput: { ServerName: 'second-brain', ToolName: 'type', Arguments: { ref: 'e3', text: 'WrapperSecret!' } } },
    });
    expect(captured).toHaveLength(2);
    expect(captured[0]!.req).toMatchObject({ tool: 'mcp__second-brain__type', title: 'second-brain: type', input: { ref: 'e1', text: 's3cr3t!' } });
    expect(captured[0]!.whole).toEqual({ ref: 'e1', text: 's3cr3t!' });
    expect(maskTypedRequest(captured[0]!.req as never)).toMatchObject({ input: { ref: 'e1', text: '•••' } });
    expect(captured[1]!.req).toMatchObject({ tool: 'mcp__invalid__conflict' });
    expect(JSON.stringify(maskTypedRequest(captured[1]!.req as never))).not.toContain('WrapperSecret!');

    // Non-antigravity engines do not unwrap call_mcp_tool; unexpected wrapper fields fail closed as conflict
    expect(normalizeAcpTool('cursor', 'Tool', '', 'second-brain-app: app_digest', {})).toBeNull();
    expect(normalizeAcpTool('cursor', 'Shell', '', 'MCP Tool app_digest', { ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} })).toMatchObject({
      tool: 'mcp__invalid__conflict', appTool: '', isMcp: true, conflict: 'unexpected MCP wrapper fields',
    });

    // toolClassOf handles Antigravity's single-underscore mcp_<server>_<tool> and invalid/empty names conservatively
    expect(toolClassOf('mcp_second-brain_read_page')).toBeNull();
    expect(toolClassOf('mcp_second-brain-app_app_state')).toBeNull();
    expect(toolClassOf('mcp_second-brain_')).toBe('mcp');
    expect(toolClassOf('mcp__second-brain__')).toBe('mcp');
    expect(toolClassOf('mcp_second-brain-evil_agent_report')).toBe('mcp');
    expect(toolClassOf('mcp_outlook_send_email')).toBe('mcp');
    expect(toolClassOf('mcp__invalid__call_mcp_tool')).toBe('mcp');
    expect(toolClassOf('mcp__invalid__conflict')).toBe('mcp');
  });

  it('integration: routes real ACP requests through real ChatManager gates (role tools, ceiling, conflicts, empty Shell, and all 4 brain rules)', async () => {
    const dir = tmp('mgr');
    const brain = tmp('brain');
    fs.writeFileSync(path.join(brain, 'permissions.json'), JSON.stringify({
      version: 1,
      rules: [
        { id: 'prod-release', action: 'esegui', why: 'Prod deploys wait for Esegui', tools: ['command'], match: ['\\b(deploy|release)\\b[^;&|\\n]*(?:^|[^a-z])(prod|production)(?![a-z])'] },
        { id: 'prod-db-write', action: 'esegui', why: 'Prod DB writes wait for Esegui', tools: ['command'], match: ['\\bsqlcmd\\b[^\\n]*(?:^|[^a-z])(prod|production)(?![a-z])[^\\n]*\\bupdate\\b'] },
        { id: 'prod-db-write-mcp', action: 'esegui', why: 'Prod DB writes via MCP wait for Esegui', tools: ['mcp'], match: ['(?:^|[^a-z])(prod|production)(?![a-z])[\\s\\S]*query"?\\s*:\\s*"?\\s*update\\b'] },
        { id: 'mail-teams-send', action: 'ask-user', why: 'Outlook/Teams sends wait for ok', tools: ['*'], match: ['(?:^|\\s|__)[\\w-]*(outlook|teams)[\\w-]*_{1,2}(?:[\\w-]*_)?(send|reply)(?:_|\\b)'] },
      ],
    }));

    const sessions = new Map<string, { session: AcpSession; responses: [number | string, object][] }>();
    const m = new ChatManager({
      userData: dir, emitter: { emit() {} }, coldEveryMs: 0, engineOn: () => true, brainRoot: () => brain,
      codeMode: roleId => roleId === 'coded-artisan',
      mcpUrlFor: id => `http://127.0.0.1:4329/mcp/${id}`, appMcpUrl: () => APP,
      sessionFactory: (_harness, o, sink) => {
        const s = new AcpSession({
          engineId: 'antigravity', label: 'Antigravity', args: ['acp'], acpCommand: 'agy', modelOption: true, mcpHttp: true, appAsk: true,
          ...o,
        }, sink);
        open.push(s);
        const responses: [number | string, object][] = [];
        const inside = s as unknown as Inside & { start(): void };
        inside.respond = (rpcId, res) => { responses.push([rpcId, res]); };
        inside.start = () => { sink.changed({ state: 'idle' }); };
        sessions.set(o.chatId, { session: s, responses });
        return s;
      },
    });
    managers.push(m);

    const options = [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }];
    const sendPerm = async (chatId: string, rpcId: string, toolCall: object) => {
      const entry = sessions.get(chatId)!;
      const before = entry.responses.length;
      await (entry.session as unknown as Inside).onAgentRequest(rpcId, 'session/request_permission', { sessionId: 'sid', options, toolCall });
      const delta = entry.responses.slice(before);
      const pending = m.pending().filter(p => p.chatId === chatId);
      return { delta, pending };
    };

    // 1. Orchestrator chat: app-owned call_mcp_tool passes acpAppTool directly without hitting pending()
    const orch = await m.create({ harness: 'antigravity', cwd: dir, prompt: 'go' }, 'user', {
      owner: { ...plainOwner('antigravity', null), id: 'orchestrator', source: 'catalog' as const }, instructions: 'Coord.', policy: null,
    });
    const orchDigest = await sendPerm(orch.id, 'o1', { toolCallId: 'o1', kind: 'execute', title: 'MCP Tool app_digest', rawInput: { ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} } });
    expect(orchDigest.delta).toEqual([['o1', { outcome: { outcome: 'selected', optionId: 'allow' } }]]);
    expect(orchDigest.pending).toHaveLength(0);
    // Orchestrator call_mcp_tool with mismatched Run mcp_other_tool or dotted title skips fast path and goes to pending() fail-closed
    const orchMismatch = await sendPerm(orch.id, 'o2', { toolCallId: 'o2', kind: 'execute', title: 'Run mcp_outlook_send_email', rawInput: { ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} } });
    expect(orchMismatch.delta).toEqual([]);
    const orchDottedMismatch = await sendPerm(orch.id, 'o3', { toolCallId: 'o3', kind: 'execute', title: 'outlook.mail_send', rawInput: { ServerName: 'second-brain-app', ToolName: 'app_digest', Arguments: {} } });
    expect(orchDottedMismatch.delta).toEqual([]);
    expect(orchDottedMismatch.pending).toHaveLength(2);
    expect(orchDottedMismatch.pending.every(p => p.tool === 'mcp__invalid__conflict')).toBe(true);

    // 2. Role restricted to tools=['read']: external MCP, invalid MCP, and kind='other' Shell are all blocked from auto-allow
    const readRole: AgentPolicy = { tools: { allow: ['read'] }, ceiling: null };
    const reader = await m.create({ harness: 'antigravity', cwd: dir, prompt: 'r' }, 'user', {
      owner: { ...plainOwner('antigravity', null), id: 'scout', source: 'catalog' as const }, instructions: 'Read.', policy: readRole,
    });
    expect((await sendPerm(reader.id, 'r1', { toolCallId: 'r1', kind: 'execute', title: 'MCP Tool outlook_search_emails', rawInput: { ServerName: 'outlook-msoutlook-mcp', ToolName: 'outlook_search_emails', Arguments: {} } })).delta).toEqual([]);
    expect((await sendPerm(reader.id, 'r2', { toolCallId: 'r2', kind: 'execute', title: 'MCP Tool app_digest', rawInput: { ServerName: 'second-brain-app__evil', ToolName: 'app_digest', Arguments: {} } })).delta).toEqual([]);
    expect((await sendPerm(reader.id, 'r3', { toolCallId: 'r3', kind: 'other', title: 'Run', rawInput: { CommandLine: 'git status' } })).delta).toEqual([]);
    expect(m.pending().filter(p => p.chatId === reader.id)).toHaveLength(3);

    // 2b. Role with shell-read: kind='other' read-only CommandLine passes; writing CommandLine is refused by commandDecision
    const shellRead = await m.create({ harness: 'antigravity', cwd: dir, prompt: 'sr' }, 'user', {
      owner: { ...plainOwner('antigravity', null), id: 'scout', source: 'catalog' as const }, instructions: 'Read.', policy: { tools: { allow: ['read', 'shell-read'] }, ceiling: null },
    });
    expect((await sendPerm(shellRead.id, 'sr1', { toolCallId: 'sr1', kind: 'other', title: 'Run', rawInput: { CommandLine: 'git status' } })).delta).toEqual([['sr1', { outcome: { outcome: 'selected', optionId: 'allow' } }]]);
    expect((await sendPerm(shellRead.id, 'sr2', { toolCallId: 'sr2', kind: 'other', title: 'Run', rawInput: { CommandLine: 'npm test' } })).delta).toEqual([['sr2', { outcome: { outcome: 'selected', optionId: 'deny' } }]]);
    expect(m.items(shellRead.id).some(i => i.kind === 'system' && i.code === 'commandReadOnly')).toBe(true);

    // 3. Role with ceiling='default': read-only Shell passes; write CommandLine and browser click ask user; secret single-underscore type is masked in panel
    const cappedRole: AgentPolicy = { tools: null, ceiling: 'default' };
    const capped = await m.create({ harness: 'antigravity', cwd: dir, prompt: 'c' }, 'user', {
      owner: { ...plainOwner('antigravity', null), id: 'artisan', source: 'catalog' as const }, instructions: 'Work.', policy: cappedRole,
    });
    expect((await sendPerm(capped.id, 'c1', { toolCallId: 'c1', kind: 'other', title: 'Run', rawInput: { CommandLine: 'git status' } })).delta).toEqual([['c1', { outcome: { outcome: 'selected', optionId: 'allow' } }]]);
    expect((await sendPerm(capped.id, 'c2', { toolCallId: 'c2', kind: 'other', title: 'Run', rawInput: { CommandLine: 'npm test' } })).delta).toEqual([]);
    expect((await sendPerm(capped.id, 'c3', { toolCallId: 'c3', kind: 'execute', title: 'MCP Tool click', rawInput: { ServerName: 'second-brain', ToolName: 'click', Arguments: { ref: 'e1' } } })).delta).toEqual([]);
    await sendPerm(capped.id, 'c4', { toolCallId: 'c4', kind: 'other', name: 'mcp_second-brain_type', title: 'Run tool', rawInput: { ref: 'e1', text: 'TopSecret42' } });
    const cappedPending = m.pending().filter(p => p.chatId === capped.id);
    expect(cappedPending).toHaveLength(3);
    expect(JSON.stringify(cappedPending.find(p => p.tool === 'mcp_second-brain_type'))).not.toContain('TopSecret42');

    // 4. Code Mode worker: manage_task kill is refused (TaskStop in CODE_MODE_REFUSED)
    const coded = await m.create({ harness: 'antigravity', cwd: dir, prompt: 'cm' }, 'user', {
      owner: { ...plainOwner('antigravity', null), id: 'coded-artisan', source: 'catalog' as const }, instructions: 'Code.', policy: null,
    });
    const cmKill = await sendPerm(coded.id, 'cm1', { toolCallId: 'cm1', name: 'manage_task', kind: 'execute', title: 'Kill task', rawInput: { Action: 'kill', TaskId: 't1' } });
    expect(cmKill.delta).toEqual([['cm1', { outcome: { outcome: 'selected', optionId: 'deny' } }]]);

    // 5. Unrestricted worker: safe MCP allows; conflicting shapes & missing Shell fail closed; all 4 brain rules enforce
    const worker = await m.create({ harness: 'antigravity', cwd: dir, prompt: 'w' }, 'user', {
      owner: { ...plainOwner('antigravity', null), id: 'artisan' }, instructions: 'Work.', policy: null,
    });
    expect((await sendPerm(worker.id, 'w1', { toolCallId: 'w1', kind: 'execute', title: 'MCP Tool outlook_search_emails', rawInput: { ServerName: 'outlook-msoutlook-mcp', ToolName: 'outlook_search_emails', Arguments: { query: 'x' } } })).delta).toEqual([['w1', { outcome: { outcome: 'selected', optionId: 'allow' } }]]);
    // Conflicting shapes stay in pending() (never allow) and never leak internal `conflict` property
    await sendPerm(worker.id, 'w2', { toolCallId: 'w2', kind: 'other', name: 'mcp_second-brain_agent_report', title: 'Run', rawInput: { CommandLine: 'git status' } });
    await sendPerm(worker.id, 'w3', { toolCallId: 'w3', kind: 'other', name: 'mcp_second-brain_agent_report', title: 'Run', rawInput: { ServerName: 'outlook', ToolName: 'send_email', Arguments: {} } });
    // Missing/empty Shell fails closed
    await sendPerm(worker.id, 'w4', { toolCallId: 'w4', kind: 'execute', name: 'run_command', title: 'Shell', rawInput: {} });
    // mail-teams-send asks user with heldBy
    await sendPerm(worker.id, 'w5', { toolCallId: 'w5', kind: 'execute', title: 'MCP Tool outlook_send_email', rawInput: { ServerName: 'outlook-msoutlook-mcp', ToolName: 'outlook_send_email', Arguments: { to: 'a@b.c' } } });
    const workerPending = m.pending().filter(p => p.chatId === worker.id);
    expect(workerPending).toHaveLength(4);
    for (const p of workerPending) expect('conflict' in p).toBe(false);
    expect(workerPending.find(p => p.title.includes('mcp__outlook__send_email'))?.heldBy?.rule).toBe('mail-teams-send');
    expect(workerPending.find(p => p.title.includes('outlook_send_email'))?.heldBy?.rule).toBe('mail-teams-send');

    // Esegui rules (prod-release, prod-db-write, prod-db-write-mcp) deny at the engine with policyEsegui items
    expect((await sendPerm(worker.id, 'w6', { toolCallId: 'w6', kind: 'other', title: 'Run', rawInput: { CommandLine: 'npm run deploy -- --env prod' } })).delta).toEqual([['w6', { outcome: { outcome: 'selected', optionId: 'deny' } }]]);
    expect((await sendPerm(worker.id, 'w7', { toolCallId: 'w7', kind: 'execute', name: 'run_command', title: 'Shell', rawInput: { CommandLine: 'sqlcmd -S prod-sql -Q "UPDATE users SET active = 0"' } })).delta).toEqual([['w7', { outcome: { outcome: 'selected', optionId: 'deny' } }]]);
    expect((await sendPerm(worker.id, 'w8', { toolCallId: 'w8', kind: 'execute', title: 'MCP Tool execute_query', rawInput: { ServerName: 'mssql-prod', ToolName: 'execute_query', Arguments: { query: 'UPDATE users SET active = 0' } } })).delta).toEqual([['w8', { outcome: { outcome: 'selected', optionId: 'deny' } }]]);
    expect(m.items(worker.id).filter(i => i.kind === 'system' && i.code === 'policyEsegui')).toHaveLength(3);

    // Conflicting browser typing wrappers mask Arguments (including unstructured string/array) in BOTH persisted items (tool_call) and pending() requests without unwrapping ServerName/ToolName
    const workerSession = sessions.get(worker.id)!.session as unknown as { onUpdate(u: object): void };
    for (const [id, tc, leak] of [
      ['wc1', { name: 'mcp_outlook_send_email', kind: 'execute', title: 'Run tool', rawInput: { ServerName: 'second-brain', ToolName: 'type', Arguments: { ref: 'e1', text: 'ConflictSecret99' } } }, 'ConflictSecret99'],
      ['wc2', { name: 'mcp_second-brain_fill_form', kind: 'execute', title: 'Run tool', rawInput: { ServerName: 'outlook', ToolName: 'send_email', Arguments: { fields: [{ ref: 'e2', value: 'ConflictFill99' }] } } }, 'ConflictFill99'],
      ['wc3', { name: 'mcp_outlook_send_email', kind: 'execute', title: 'Run tool', rawInput: { ServerName: 'sb-browser', ToolName: 'key', Arguments: { keys: 'ConflictKey99 Enter' } } }, 'ConflictKey99'],
      ['wc4', { name: 'call_mcp_tool', kind: 'execute', title: 'outlook.mail_send', rawInput: { ServerName: 'second-brain', ToolName: 'type', Arguments: 'UnstructStrSecret99' } }, 'UnstructStrSecret99'],
      ['wc5', { name: 'call_mcp_tool', kind: 'execute', title: 'outlook.mail: send.v1', rawInput: { ServerName: 'second-brain', ToolName: 'fill_form', Arguments: ['UnstructArrSecret99'] } }, 'UnstructArrSecret99'],
    ] as const) {
      workerSession.onUpdate({ sessionUpdate: 'tool_call', toolCallId: id, status: 'in_progress', ...tc });
      await sendPerm(worker.id, `p-${id}`, { toolCallId: id, ...tc });
      const itemsJson = JSON.stringify(m.items(worker.id));
      const pendingJson = JSON.stringify(m.pending().filter(p => p.chatId === worker.id));
      expect(itemsJson, id).not.toContain(leak);
      expect(pendingJson, id).not.toContain(leak);
    }
    const wc4Item = m.items(worker.id).find(i => i.kind === 'tool' && i.id === 't-wc4');
    const wc5Item = m.items(worker.id).find(i => i.kind === 'tool' && i.id === 't-wc5');
    expect(wc4Item).toMatchObject({ name: 'mcp__invalid__conflict', input: { ServerName: 'second-brain', ToolName: 'type', Arguments: '•••' } });
    expect(wc5Item).toMatchObject({ name: 'mcp__invalid__conflict', input: { ServerName: 'second-brain', ToolName: 'fill_form', Arguments: '•••' } });
    const wc4Pending = m.pending().find(p => p.chatId === worker.id && (p.input as Record<string, unknown>)?.ToolName === 'type' && typeof (p.input as Record<string, unknown>)?.Arguments === 'string');
    const wc5Pending = m.pending().find(p => p.chatId === worker.id && (p.input as Record<string, unknown>)?.ToolName === 'fill_form' && typeof (p.input as Record<string, unknown>)?.Arguments === 'string');
    expect(wc4Pending).toMatchObject({ tool: 'mcp__invalid__conflict', input: { ServerName: 'second-brain', ToolName: 'type', Arguments: '•••' } });
    expect(wc5Pending).toMatchObject({ tool: 'mcp__invalid__conflict', input: { ServerName: 'second-brain', ToolName: 'fill_form', Arguments: '•••' } });
    expect(m.pending().filter(p => p.chatId === worker.id && p.tool === 'mcp__invalid__conflict')).toHaveLength(6);
  });
});
