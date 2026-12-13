// Verifies that Antigravity ACP auto-permitted permissions mid-turn never transition to waiting or emit a false
// request-finished notice, while user-facing permissions enter waiting/needs_you and real turn end emits finished once (#514).
// Used by vitest / check:quick; in-process ChatManager + AcpSession + RequestTracker, no real engine or process.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AcpSession } from '../../../src/main/chats/acp';
import { ChatManager } from '../../../src/main/chats/manager';
import { RequestTracker, type RequestFeedInput } from '../../../src/main/agents/request-tracker';
import { plainOwner } from '../../../src/main/agents/catalog';
import type { ChatSummary, RequestStateNotice } from '../../../src/shared/contract';
import { tmp } from './helpers';

const open: AcpSession[] = [];
const managers: ChatManager[] = [];

afterEach(async () => {
  await Promise.all(open.splice(0).map(s => s.close(500)));
  for (const m of managers.splice(0)) await m.shutdown();
});

describe('Antigravity ACP auto-permit and RequestTracker (#514)', () => {
  it('auto-permitted ACP permission mid-turn never enters waiting or emits request-finished; non-auto-permitted enters waiting; real turn end emits request-finished once', async () => {
    const dir = tmp('mgr-514');
    const brain = tmp('brain-514');
    fs.writeFileSync(path.join(brain, 'permissions.json'), JSON.stringify({
      version: 1,
      rules: [
        { id: 'ask-write', action: 'ask-user', why: 'Confirm writes', tools: ['edit'], match: ['secret\\.txt'] },
      ],
    }));

    const seen = new Set<string>();
    const emitted: { channel: string; payload: unknown }[] = [];
    const feeds: RequestFeedInput[] = [];
    const observedOrchStates: string[] = [];
    let finishTurn: ((r: object) => void) | null = null;
    let sess!: AcpSession;
    const responses: [number | string, object][] = [];
    const trackerRef: { current?: RequestTracker } = {};

    const m = new ChatManager({
      userData: dir,
      coldEveryMs: 0,
      engineOn: () => true,
      brainRoot: () => brain,
      onOrchestratorUserMessage: msg => trackerRef.current?.onUserMessage({ orchestratorChatId: msg.chatId, text: msg.text, hasImages: msg.hasImages, at: msg.at }),
      onTurnEnd: info => trackerRef.current?.onTurnEnd({ chatId: info.chatId, isError: info.isError, interrupted: info.interrupted, errorText: info.errorText }),
      emitter: {
        emit(channel, payload) {
          emitted.push({ channel, payload });
          if (channel === 'chat:updated') {
            const c = payload as ChatSummary;
            if (c.isOrchestrator) observedOrchStates.push(c.state);
            if (!seen.has(c.id)) { seen.add(c.id); trackerRef.current?.onChatCreated(c); }
            else trackerRef.current?.onChatUpdated(c);
          } else if (channel === 'pending:added' || channel === 'pending:resolved') {
            trackerRef.current?.onPendingChanged();
          }
        },
      },
      sessionFactory: (_harness, o, sink) => {
        const s = new AcpSession({
          engineId: 'antigravity', label: 'Antigravity', args: ['acp'], acpCommand: 'agy', modelOption: true, mcpHttp: true, appAsk: true,
          ...o,
        }, sink);
        open.push(s);
        sess = s;
        const inside = s as unknown as {
          proc: unknown;
          open: boolean;
          sessionId: string | null;
          readyDone(): void;
          start(): void;
          close(): Promise<void>;
          respond: (id: number | string, result: object) => void;
          request: (method: string, params: object) => Promise<object>;
        };
        inside.respond = (rpcId, res) => { responses.push([rpcId, res]); };
        inside.request = (method) => {
          if (method === 'session/prompt') return new Promise(resolve => { finishTurn = resolve; });
          return Promise.resolve({});
        };
        inside.start = () => {
          inside.proc = { pid: 0, stdin: { writable: true, end: () => {} }, kill: () => true };
          inside.open = true;
          inside.sessionId = 'sid-514';
          inside.readyDone();
          sink.changed({ state: 'idle' });
        };
        inside.close = async () => {
          sink.changed({ state: 'closed' });
          sink.exit({ code: 0, error: null });
        };
        return s;
      },
    });
    managers.push(m);

    const tracker = trackerRef.current = new RequestTracker({
      userData: dir,
      chats: () => m.list(),
      pending: () => m.pending(),
      emit: (ch, p) => emitted.push({ channel: ch, payload: p }),
      publishFeed: evs => feeds.push(...evs),
    });

    const orch = await m.create({ harness: 'antigravity', cwd: dir, orchestrator: true }, 'user', {
      owner: { ...plainOwner('antigravity', null), id: 'orchestrator', source: 'catalog' as const }, instructions: 'Coord.', policy: null,
    });
    seen.add(orch.id);
    await m.send(orch.id, 'Controlla i file del progetto');

    const inside = sess as unknown as { onAgentRequest(id: number | string, method: string, p: object): Promise<void> };
    const options = [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }];
    const notices = () => emitted.filter(e => e.channel === 'orchestrator:requestNotice').map(e => e.payload as RequestStateNotice);

    // Clear state log right after prompt starts running
    observedOrchStates.length = 0;

    // 1. Multiple auto-permitted Read permissions mid-turn must NOT enter waiting or emit request-finished
    for (const [idx, file] of ['README.md', 'package.json', 'AGENTS.md'].entries()) {
      await inside.onAgentRequest(`read-${idx}`, 'session/request_permission', {
        sessionId: 'sid-514',
        options,
        toolCall: { toolCallId: `tc-${idx}`, name: 'read_file', kind: 'read', title: `Read ${file}`, rawInput: { path: file } },
      });
    }
    expect(responses).toHaveLength(3);
    expect(observedOrchStates).not.toContain('waiting');
    expect(notices()).toHaveLength(0);
    expect(feeds).toHaveLength(0);
    expect(tracker.list()[0]?.state).toBe('working');

    // 2. Non-auto-permitted permission enters waiting (with pending populated first) and needs_you, never finished
    await inside.onAgentRequest('ask-1', 'session/request_permission', {
      sessionId: 'sid-514',
      options,
      toolCall: { toolCallId: 'tc-write', name: 'write_file', kind: 'edit', title: 'Write secret.txt', rawInput: { path: path.join(dir, 'secret.txt'), content: 'x' } },
    });
    expect(m.pending().filter(p => p.chatId === orch.id)).toHaveLength(1);
    expect(m.list().find(c => c.id === orch.id)?.state).toBe('waiting');
    expect(notices().map(n => n.state)).toEqual(['needs_you']);
    expect(feeds.map(f => f.kind)).toEqual(['request-needs-you']);

    // Answer the pending request -> returns to running / working, still no request-finished
    const reqId = m.pending().find(p => p.chatId === orch.id)!.id;
    await m.answer(orch.id, reqId, { kind: 'permission', allow: true });
    expect(m.list().find(c => c.id === orch.id)?.state).toBe('running');
    expect(tracker.list()[0]?.state).toBe('working');
    expect(notices().map(n => n.state)).toEqual(['needs_you']);

    // 3. Real turn end -> emits request-finished ONCE
    finishTurn!({ stopReason: 'end_turn' });
    await new Promise(r => setImmediate(r));
    expect(m.list().find(c => c.id === orch.id)?.state).toBe('idle');
    expect(tracker.list()[0]?.state).toBe('finished');
    expect(notices().map(n => n.state)).toEqual(['needs_you', 'finished']);
    expect(feeds.map(f => f.kind)).toEqual(['request-needs-you', 'request-finished']);
  });
});
