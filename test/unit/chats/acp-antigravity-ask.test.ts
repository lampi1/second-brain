// Regression tests for Antigravity native ask_question interception, APP_ASK_HINT, parseAcpAskQuestions, uniq,
// shared question-gate validation (briefReady/briefVisuals/shape + BRIEF_GRACE_MS + Stop/post-turn guards), and
// multi-question answerAppAsk formatting (src/main/chats/acp.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AcpSession, APP_ASK_HINT, parseAcpAskQuestions, uniq } from '../../../src/main/chats/acp';
import { Artifacts } from '../../../src/main/genui/artifacts';
import { BRIEF_GRACE_MS, BRIEF_REFUSAL, VISUAL_REFUSAL } from '../../../src/shared/yes-no';
import type { Answer, PendingRequest } from '../../../src/shared/contract';
import { tmp } from './helpers';

const MCP = 'http://127.0.0.1:4329/mcp/chat-1';
const APP = 'http://127.0.0.1:4329/mcp/app';

const open: AcpSession[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(open.splice(0).map(s => s.close(500)));
});

interface Inside {
  proc: unknown;
  loading: boolean;
  prompting: boolean;
  closing: boolean;
  wedged: boolean;
  stopping: { sendNow: boolean } | null;
  brainContext(): { text: string }[];
  onUpdate(u: object): void;
  turnDone(r: object, err: Error | null): void;
  send(text: string): void;
  answer(id: string, answer: Answer): boolean;
  interrupt(opts?: { keepQueued?: boolean; byUser?: boolean }): Promise<void>;
}

function agy(extra: object = {}): Inside {
  const s = new AcpSession({
    engineId: 'antigravity', label: 'Antigravity', args: ['acp', '--disable-telemetry'], acpCommand: 'agy',
    modelOption: true, mcpHttp: true, appAsk: true, chatId: 'c', cwd: tmp('cwd'), mcpUrl: MCP, appMcpUrl: APP, ...extra,
  }, { changed: () => {}, item: () => {}, models: () => {}, pending: () => {} } as never);
  open.push(s);
  return s as unknown as Inside;
}

describe('Antigravity ask_user steering and native ask_question interception', () => {
  it('injects APP_ASK_HINT into brainContext when appAsk is true and omits it when false', () => {
    const on = agy({ appAsk: true });
    expect(on.brainContext()[0]?.text).toContain(APP_ASK_HINT);
    expect(APP_ASK_HINT).toContain('second-brain:ask_user');
    expect(APP_ASK_HINT).toContain('ask_question');
    const off = agy({ appAsk: false });
    expect(off.brainContext()).toEqual([]);
  });

  it('uniq never collides with existing or upcoming suffixed items and parseAcpAskQuestions normalizes inputs', () => {
    expect(uniq(['X', 'X', 'X (2)'])).toEqual(['X', 'X (3)', 'X (2)']);
    expect(uniq(['X (2)', 'X', 'X'])).toEqual(['X (2)', 'X', 'X (3)']);
    expect(uniq(['X', 'X'])).toEqual(['X', 'X (2)']);
    expect(uniq(['X (2)', 'X (2)'])).toEqual(['X (2)', 'X (2) (2)']);

    const json = JSON.stringify([
      { is_multi_select: false, options: ['Sì (consigliato)', 'No'], question: 'Procedo con il fix?' },
      { is_multi_select: true, header: 'Scelte', options: [{ label: 'Alpha', description: 'Prima' }, { label: 'Beta' }, { label: '' }], question: 'Quali moduli?' },
      { is_multi_select: false, options: [], question: 'Vuota' },
      { is_multi_select: false, options: ['Solo opzione'], question: '   ' },
      'not-an-object',
    ]);
    expect(parseAcpAskQuestions(json)).toEqual([
      { question: 'Procedo con il fix?', multiSelect: false, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] },
      { question: 'Quali moduli?', header: 'Scelte', multiSelect: true, options: [{ label: 'Alpha', description: 'Prima' }, { label: 'Beta' }] },
    ]);
    expect(parseAcpAskQuestions([{ question: 'A', options: ['X', 'X', 'X (2)'] }])).toEqual([
      { question: 'A', multiSelect: false, options: [{ label: 'X' }, { label: 'X (3)' }, { label: 'X (2)' }] },
    ]);
    expect(parseAcpAskQuestions('{malformed')).toEqual([]);
    expect(parseAcpAskQuestions({})).toEqual([]);
  });

  it('promotes Antigravity native ask_question (JSON-string or split update) to AskUser, links waiting brief, keeps waiting on end_turn, and formats multi-question answers', () => {
    const dir = tmp('art');
    const artifacts = new Artifacts({ dir, chats: () => [{ id: 'c', title: 'Agy', cwd: dir, harness: 'antigravity', state: 'running', items: [], pending: 0 } as never], emit: () => {}, askWaitMs: 60_000 });
    let session: AcpSession | undefined;
    try {
      const items: Record<string, unknown>[] = [];
      const pendings: PendingRequest[] = [];
      const states: string[] = [];
      const sent: string[] = [];
      const sink = {
        item: (it: Record<string, unknown>, replace: boolean) => { if (replace) { const idx = items.findIndex(x => x.id === it.id); if (idx >= 0) items[idx] = it; else items.push(it); } else items.push(it); },
        pending: (req: Omit<PendingRequest, 'chatId'>) => {
          const full = { ...req, chatId: 'c' };
          artifacts.observe('pending:added', full);
          pendings.push(full);
        },
        resolved: () => {},
        changed: (patch: Record<string, unknown>) => { if (typeof patch.state === 'string') states.push(patch.state); },
        exit: () => {},
      };
      session = new AcpSession({
        engineId: 'antigravity', label: 'Antigravity', args: ['acp'], acpCommand: 'agy', modelOption: true, mcpHttp: true, appAsk: true,
        chatId: 'c', cwd: dir, mcpUrl: MCP, appMcpUrl: APP,
      }, sink as never);
      open.push(session);
      const inside = session as unknown as Inside;
      inside.proc = { stdin: { writable: true, end() {} }, kill() {} };
      inside.send = text => { sent.push(text); };
      inside.prompting = true;

      // 1. JSON-string ask_question links waiting next-ask brief, dedups repeated updates, avoids error/interrotto, and keeps state 'waiting'
      artifacts.show('c', { id: 'b1', title: 'Contesto', summary: 'Fix pronto', component: 'brief', target: 'next-ask', props: { done: ['Analizzato'], ifYes: 'Applico', ifNo: 'Fermo' } });
      const rawJson = JSON.stringify([{ is_multi_select: false, options: ['Sì (consigliato)', 'No'], question: 'Applico il fix?' }]);
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'aq-1', kind: 'other', name: 'ask_question', title: 'Ask user', status: 'in_progress', rawInput: { questions: rawJson } });
      inside.onUpdate({ sessionUpdate: 'tool_call_update', toolCallId: 'aq-1', kind: 'other', name: 'ask_question', status: 'failed', rawOutput: 'CANCELED', rawInput: { questions: rawJson } });
      expect(pendings).toHaveLength(1);
      expect(pendings[0]).toMatchObject({ type: 'question', tool: 'AskUser', toolUseId: 'aq-1', title: 'Applico il fix?' });
      expect(artifacts.items('c')[0]).toMatchObject({ key: 'b1', askId: pendings[0]!.id });
      expect(artifacts.items('c')[0]?.waiting).toBeUndefined();
      const row = items.find(i => i.id === 't-aq-1');
      expect(row).toMatchObject({ name: 'AskQuestion', status: 'ok', output: 'Mostrata nel pannello' });
      inside.turnDone({ stopReason: 'end_turn' }, null);
      expect(states.at(-1)).toBe('waiting');
      expect(inside.answer(pendings[0]!.id, { kind: 'question', answers: { 'Applico il fix?': 'Sì (consigliato)' } })).toBe(true);
      expect(sent.at(-1)).toBe("Risposta dell'utente alla tua domanda «Applico il fix?»: Sì");

      // 2. Late update after turnDone (even with prompting true again in a new turn) never re-promotes aq-1
      inside.onUpdate({ sessionUpdate: 'tool_call_update', toolCallId: 'aq-1', kind: 'other', name: 'ask_question', status: 'in_progress', rawInput: { questions: rawJson } });
      inside.prompting = true;
      inside.onUpdate({ sessionUpdate: 'tool_call_update', toolCallId: 'aq-1', kind: 'other', name: 'ask_question', status: 'in_progress', rawInput: { questions: rawJson } });
      expect(pendings).toHaveLength(1);

      // 3. Split tool_call (empty rawInput) + tool_call_update (omitted name, multi-question Array) promotes once and formats all answers
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'aq-2', kind: 'other', name: 'ask_question', title: 'Ask', status: 'in_progress', rawInput: {} });
      expect(pendings).toHaveLength(1);
      inside.onUpdate({
        sessionUpdate: 'tool_call_update', toolCallId: 'aq-2', status: 'in_progress',
        rawInput: { questions: [
          { question: 'Quale ramo?', options: ['main (consigliato)', 'dev'], is_multi_select: false },
          { question: 'Quali check?', options: [{ label: 'Unit', description: 'veloci' }, { label: 'Lint' }], is_multi_select: true },
        ] },
      });
      expect(pendings).toHaveLength(2);
      inside.turnDone({ stopReason: 'end_turn' }, null);
      expect(items.find(i => i.id === 't-aq-2')).toMatchObject({ name: 'AskQuestion', status: 'ok', output: 'Mostrata nel pannello' });
      expect(states.at(-1)).toBe('waiting');
      expect(inside.answer(pendings[1]!.id, {
        kind: 'question',
        answers: { 'Quale ramo?': 'main (consigliato)', 'Quali check?': ['Unit', 'Lint'] },
      })).toBe(true);
      expect(sent.at(-1)).toBe("Risposte dell'utente alle tue domande:\n- «Quale ramo?»: main\n- «Quali check?»: Unit, Lint");

      // 4. Guards: never promotes during replay, !prompting, stopping, closing/wedged, MCP tools, non-question tools, or malformed input
      inside.prompting = true;
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'mcp-1', kind: 'other', name: 'mcp_second-brain_ask_user', status: 'in_progress', rawInput: { questions: rawJson } });
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'mcp-2', kind: 'execute', name: 'call_mcp_tool', title: 'MCP Tool ask_user', status: 'in_progress', rawInput: { ServerName: 'second-brain', ToolName: 'ask_user', Arguments: { questions: rawJson } } });
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'wr-1', kind: 'edit', name: 'write_file', title: 'Write', status: 'in_progress', rawInput: { path: 'q.json', questions: rawJson } });
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'bad-1', kind: 'other', name: 'ask_question', status: 'in_progress', rawInput: { questions: '{bad' } });
      inside.loading = true;
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'rep-1', kind: 'other', name: 'ask_question', status: 'in_progress', rawInput: { questions: rawJson } });
      inside.loading = false;
      inside.closing = true;
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'cls-1', kind: 'other', name: 'ask_question', status: 'in_progress', rawInput: { questions: rawJson } });
      inside.closing = false;
      inside.wedged = true;
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'wdg-1', kind: 'other', name: 'ask_question', status: 'in_progress', rawInput: { questions: rawJson } });
      inside.wedged = false;
      inside.stopping = { sendNow: false };
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'stp-1', kind: 'other', name: 'ask_question', status: 'in_progress', rawInput: { questions: rawJson } });
      inside.stopping = null;
      inside.prompting = false;
      inside.onUpdate({ sessionUpdate: 'tool_call', toolCallId: 'idle-1', kind: 'other', name: 'ask_question', status: 'in_progress', rawInput: { questions: rawJson } });
      expect(pendings).toHaveLength(2);
    } finally {
      if (session) (session as unknown as { proc: unknown }).proc = null;
      artifacts.stop();
    }
  });

  it('runs shared gate validation (briefReady/briefVisuals/shape + BRIEF_GRACE_MS) on native ask_question, retries via ask_user on refusal, and aborts on Stop', async () => {
    vi.useFakeTimers();
    const dir = tmp('gate');
    let briefOk = false;
    let visualOk = false;
    const pendings: PendingRequest[] = [];
    const sent: string[] = [];
    const states: string[] = [];
    const session = new AcpSession({
      engineId: 'antigravity', label: 'Antigravity', args: ['acp'], acpCommand: 'agy', modelOption: true, mcpHttp: true, appAsk: true,
      yesNo: true, briefReady: () => briefOk, briefVisuals: () => visualOk,
      chatId: 'c', cwd: dir, mcpUrl: MCP, appMcpUrl: APP,
    }, {
      item: () => {},
      pending: (req: Omit<PendingRequest, 'chatId'>) => pendings.push({ ...req, chatId: 'c' }),
      resolved: () => {},
      changed: (patch: Record<string, unknown>) => { if (typeof patch.state === 'string') states.push(patch.state); },
      exit: () => {},
    } as never);
    open.push(session);
    const inside = session as unknown as Inside;
    inside.proc = { stdin: { writable: true, end() {} }, kill() {} };
    inside.send = text => { sent.push(text); };
    try {
      // 1. Visual approval question without images/brief: waits BRIEF_GRACE_MS, refuses without showing pending, queues ask_user retry
      inside.prompting = true;
      briefOk = true;
      visualOk = false;
      inside.onUpdate({
        sessionUpdate: 'tool_call', toolCallId: 'vis-1', kind: 'other', name: 'ask_question', status: 'in_progress',
        rawInput: { questions: [{ question: 'Approvi lo screenshot della barra?', options: ['Sì (consigliato)', 'No'], is_multi_select: false }] },
      });
      inside.turnDone({ stopReason: 'end_turn' }, null);
      expect(pendings).toHaveLength(0);
      expect(states.at(-1)).toBe('running');
      await vi.advanceTimersByTimeAsync(BRIEF_GRACE_MS);
      expect(pendings).toHaveLength(0);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toContain('second-brain:ask_user');
      expect(sent[0]).toContain(VISUAL_REFUSAL.replace('ask the same question again', 'call ask_user again'));

      // 2. Retry with missing brief refuses again (attempt 2), then brief arrives during grace on next attempt -> promotes
      briefOk = false;
      visualOk = true;
      inside.prompting = true;
      inside.onUpdate({
        sessionUpdate: 'tool_call', toolCallId: 'brf-1', kind: 'other', name: 'ask_question', status: 'in_progress',
        rawInput: { questions: [{ question: 'Procedo con il commit?', options: ['Sì (consigliato)', 'No'], is_multi_select: false }] },
      });
      await vi.advanceTimersByTimeAsync(BRIEF_GRACE_MS);
      expect(pendings).toHaveLength(0);
      expect(sent).toHaveLength(2);
      expect(sent[1]).toContain(BRIEF_REFUSAL.replace('ask the same yes/no question again', 'call ask_user again'));

      // 3rd attempt: retries exhausted (YESNO_RETRIES = 2) -> panel opens even without brief so chat never hangs
      inside.onUpdate({
        sessionUpdate: 'tool_call', toolCallId: 'brf-2', kind: 'other', name: 'ask_question', status: 'in_progress',
        rawInput: { questions: [{ question: 'Procedo con il commit?', options: ['Sì (consigliato)', 'No'], is_multi_select: false }] },
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(pendings).toHaveLength(1);
      expect(pendings[0]).toMatchObject({ tool: 'AskUser', title: 'Procedo con il commit?' });

      // 3. Stop during BRIEF_GRACE_MS aborts promotion cleanly and never opens a panel on subsequent update
      briefOk = false;
      inside.onUpdate({
        sessionUpdate: 'tool_call', toolCallId: 'stop-1', kind: 'other', name: 'ask_question', status: 'in_progress',
        rawInput: { questions: [{ question: 'Pubblico la release?', options: ['Sì (consigliato)', 'No'], is_multi_select: false }] },
      });
      await inside.interrupt({ byUser: true });
      // Late update for the stopped in-flight AskQuestion before turnDone must be ignored
      inside.onUpdate({
        sessionUpdate: 'tool_call_update', toolCallId: 'stop-1', kind: 'other', name: 'ask_question', status: 'in_progress',
        rawInput: { questions: [{ question: 'Pubblico la release?', options: ['Sì (consigliato)', 'No'], is_multi_select: false }] },
      });
      await vi.advanceTimersByTimeAsync(BRIEF_GRACE_MS);
      expect(pendings).toHaveLength(1);
      expect(sent).toHaveLength(2);
    } finally {
      inside.proc = null;
    }
  });

  it('askUser aborts without opening a panel when interrupt() runs right after invocation with yesNo: false', async () => {
    const dir = tmp('abort');
    const pendings: PendingRequest[] = [];
    const session = new AcpSession({
      engineId: 'antigravity', label: 'Antigravity', args: ['acp'], acpCommand: 'agy', modelOption: true, mcpHttp: true, appAsk: true,
      yesNo: false,
      chatId: 'c', cwd: dir, mcpUrl: MCP, appMcpUrl: APP,
    }, {
      item: () => {},
      pending: (req: Omit<PendingRequest, 'chatId'>) => pendings.push({ ...req, chatId: 'c' }),
      resolved: () => {},
      changed: () => {},
      exit: () => {},
    } as never);
    open.push(session);
    const inside = session as unknown as Inside;
    inside.proc = { stdin: { writable: true, end() {} }, kill() {} };
    try {
      const p = session.askUser({ question: 'Procedo?' });
      const interrupted = session.interrupt({ byUser: true });
      await expect(p).rejects.toThrow();
      await interrupted;
      expect(pendings).toHaveLength(0);
    } finally {
      inside.proc = null;
    }
  });
});
