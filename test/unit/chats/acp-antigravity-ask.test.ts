// Regression tests for Antigravity native ask_question interception, APP_ASK_HINT, parseAcpAskQuestions, and
// multi-question answerAppAsk formatting (src/main/chats/acp.ts): keeps native ask_question promoting to an
// interactive AskUser panel when agy acp cancels it locally, links waiting next-ask briefs, and avoids false errors.
import { afterEach, describe, expect, it } from 'vitest';
import { AcpSession, APP_ASK_HINT, parseAcpAskQuestions } from '../../../src/main/chats/acp';
import { Artifacts } from '../../../src/main/genui/artifacts';
import type { Answer, PendingRequest } from '../../../src/shared/contract';
import { tmp } from './helpers';

const MCP = 'http://127.0.0.1:4329/mcp/chat-1';
const APP = 'http://127.0.0.1:4329/mcp/app';

const open: AcpSession[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map(s => s.close(500)));
});

interface Inside {
  proc: unknown;
  loading: boolean;
  closing: boolean;
  wedged: boolean;
  brainContext(): { text: string }[];
  onUpdate(u: object): void;
  turnDone(r: object, err: Error | null): void;
  send(text: string): void;
  answer(id: string, answer: Answer): boolean;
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

  it('parseAcpAskQuestions normalizes Array and JSON-string questions and drops malformed entries', () => {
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
    expect(parseAcpAskQuestions([{ question: 'A', options: ['X', 'X'] }])).toEqual([
      { question: 'A', multiSelect: false, options: [{ label: 'X' }, { label: 'X (2)' }] },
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

      // 2. Split tool_call (empty rawInput) + tool_call_update (omitted name, multi-question Array) promotes once and formats all answers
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

      // 3. Guards: never promotes during replay, closing/wedged/exited, non-antigravity, MCP tools, non-question tools, or malformed input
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
      expect(pendings).toHaveLength(2);
    } finally {
      if (session) (session as unknown as { proc: unknown }).proc = null;
      artifacts.stop();
    }
  });
});
