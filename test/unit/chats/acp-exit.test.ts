// How an ACP session reads its end when nothing went wrong in the engine (ADR 0389): a close the app asked while the
// engine still started (#513: a parent's agent_close_child during an OpenCode boot logged «acp session failed · La
// sessione non è attiva.») and a Windows outside end (#512: five idle Antigravity engines «exited with an error» with
// 0x40010004 and no stderr). In process: a stand-in child with in-memory pipes and fake timers; no real engine or process.
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AcpSession } from '../../../src/main/chats/acp';
import { endedFromOutside } from '../../../src/main/chats/acp-exit';
import { log } from '../../../src/main/log';
import { tmp } from './helpers';

interface Inside {
  proc: unknown; state: string; prompting: boolean;
  boot(): Promise<void>; onStdout(d: string): void; onClose(code: number | null): void;
}
interface Exit { code: number | null; error: string | null }

/** An OpenCode-shaped session on a stand-in child: what it writes is read back, its exits are recorded. */
function session(): { s: AcpSession; inside: Inside; stdin: PassThrough; exits: Exit[] } {
  const exits: Exit[] = [];
  const sink = new Proxy({ exit: (e: Exit) => { exits.push(e); } }, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (() => {}) });
  const s = new AcpSession({ engineId: 'opencode', label: 'OpenCode', args: ['acp'], acpCommand: 'opencode', chatId: 'c', cwd: tmp('cwd') }, sink as never);
  const stdin = new PassThrough();
  // pid 0: a kill never reaches a real process (jobguard.ts killEngineTree falls back to this kill())
  const proc = Object.assign(new EventEmitter(), { pid: 0, stdin, stdout: new PassThrough(), stderr: new PassThrough(), kill: () => true });
  const inside = s as unknown as Inside;
  inside.proc = proc;
  return { s, inside, stdin, exits };
}

/** The ids of the requests written so far. */
const written = (stdin: PassThrough): { id: number; method: string }[] => {
  const raw = String(stdin.read() ?? '');
  return raw.split('\n').filter(Boolean).map(l => JSON.parse(l) as { id: number; method: string });
};

const errorLines = (spy: { mock: { calls: unknown[][] } }): unknown[] => spy.mock.calls.map(c => c[1]);
const setPlatform = (p: NodeJS.Platform): void => { Object.defineProperty(process, 'platform', { value: p, configurable: true }); };
const realPlatform = process.platform;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); setPlatform(realPlatform); });

describe('endedFromOutside (#512)', () => {
  it('reads DBG_TERMINATE_PROCESS and STATUS_CONTROL_C_EXIT on Windows, unsigned or signed', () => {
    expect(endedFromOutside(1073807364, 'win32')?.hex).toBe('0x40010004');
    expect(endedFromOutside(3221225786, 'win32')?.hex).toBe('0xC000013A');
    expect(endedFromOutside(-1073741510, 'win32')?.hex).toBe('0xC000013A');
  });

  it('is null for any other code, a missing one, or another platform', () => {
    for (const code of [0, 1, 255, 3221225477, null, undefined, 1.5]) expect(endedFromOutside(code, 'win32')).toBeNull();
    expect(endedFromOutside(1073807364, 'linux')).toBeNull();
    expect(endedFromOutside(1073807364, 'darwin')).toBeNull();
  });
});

describe('AcpSession end without an engine fault (ADR 0389)', () => {
  it('#513: a close asked while the engine starts is no «acp session failed»: the exit ends it as closed', async () => {
    const error = vi.spyOn(log, 'error').mockImplementation(() => {});
    const info = vi.spyOn(log, 'info').mockImplementation(() => {});
    const { s, inside, stdin, exits } = session();
    const booted = inside.boot();
    const [init] = written(stdin);
    expect(init?.method).toBe('initialize');
    // the parent closes the child while it starts (real log 2026-12-02: agent_close_child, then initialize answered)
    void s.close();
    inside.onStdout(`${JSON.stringify({ jsonrpc: '2.0', id: init!.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true } } })}\n`);
    await booted;
    expect(errorLines(error)).not.toContain('acp session failed');
    expect(exits).toEqual([]); // nothing ended yet: the process' own exit does
    expect(info.mock.calls.map(c => c[1])).toContain('acp start stopped: the session was closed while it started');
    inside.onClose(null);
    expect(exits).toEqual([{ code: null, error: null }]);
    expect(s.state).toBe('closed');
  });

  it('a start that fails with no close asked still fails loudly', async () => {
    const error = vi.spyOn(log, 'error').mockImplementation(() => {});
    vi.spyOn(log, 'info').mockImplementation(() => {});
    const { inside, stdin, exits } = session();
    const booted = inside.boot();
    const [init] = written(stdin);
    stdin.end(); // its input went away by itself: not the app's close
    inside.onStdout(`${JSON.stringify({ jsonrpc: '2.0', id: init!.id, result: { protocolVersion: 1, agentCapabilities: {} } })}\n`);
    await booted;
    expect(errorLines(error)).toContain('acp session failed');
    expect(exits).toHaveLength(1);
    expect(exits[0]!.error).toMatch(/OpenCode non è partito/);
  });

  it('#512: an idle engine Windows ended from outside is no engine error: a warning, ended as closed', () => {
    setPlatform('win32');
    const error = vi.spyOn(log, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(log, 'warn').mockImplementation(() => {});
    const { s, inside, exits } = session();
    inside.state = 'idle';
    inside.onClose(1073807364);
    expect(errorLines(error)).not.toContain('acp engine exited with an error');
    const line = warn.mock.calls.find(c => c[1] === 'acp engine ended from outside');
    expect(line?.[2]).toMatchObject({ chat: 'c', cause: expect.stringContaining('0x40010004') });
    expect(exits).toEqual([{ code: 1073807364, error: null }]);
    expect(s.state).toBe('closed');
  });

  it('#512: one ended from outside in the middle of a turn still stops the turn, in words, as a warning', () => {
    setPlatform('win32');
    const error = vi.spyOn(log, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(log, 'warn').mockImplementation(() => {});
    const { s, inside, exits } = session();
    inside.state = 'running'; inside.prompting = true;
    inside.onClose(1073807364);
    expect(errorLines(error)).not.toContain('acp engine exited with an error');
    expect(warn.mock.calls.map(c => c[1])).toContain('acp engine ended from outside');
    expect(exits).toHaveLength(1);
    expect(exits[0]!.error).toMatch(/terminato da fuori.*0x40010004/);
    expect(s.state).toBe('error');
  });

  it('any other non-zero exit is still an engine error', () => {
    setPlatform('win32');
    const error = vi.spyOn(log, 'error').mockImplementation(() => {});
    const { inside, exits } = session();
    inside.state = 'idle';
    inside.onClose(1);
    expect(errorLines(error)).toContain('acp engine exited with an error');
    expect(exits[0]!.error).toMatch(/uscito con codice 1/);
  });
});
