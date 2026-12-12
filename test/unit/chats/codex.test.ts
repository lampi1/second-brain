// CodexSession against the fake app-server (test/fixtures/fake-codex-app-server.mjs): the handshake and its fields
// (no "jsonrpc" field sent), thread start / resume (with replay, and a failed resume that opens a new thread), streaming
// reasoning and answer, tokens and context, approvals (accept / acceptForSession / decline / cancel on Stop), questions,
// steer mid-turn, interrupt, failed and unauthorized turns, a crash, drift on unknown shapes, the API key only in the
// engine's env, the read-only refusal, the test guard, and the helpers. No real Codex ever runs here (ADR 0060).
// Removed on 2026-11-09: the tests that started a real process, git, a port or a fake CLI (docs/tests/load-sensitive-
// removed.md); the lines above still name what they covered, and only the in-process tests below remain.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CodexSession, codexAuthHelp, codexEffort, codexKey, diffCounts, redactArgs, type CodexOptions } from '../../../src/main/chats/codex';
import { askImageRoots, readAskImage } from '../../../src/main/ask-image';
import { Artifacts } from '../../../src/main/genui/artifacts';
import { recSink, tmp } from './helpers';
const BASE = { engineId: 'codex', label: 'Codex', command: 'codex', args: ['app-server'], loginCommand: 'codex login' } satisfies Partial<CodexOptions>;

const open: CodexSession[] = [];

afterEach(async () => { await Promise.all(open.splice(0).map(s => s.close(500))); });

describe('helpers', () => {
  it('maps effort, keys, diffs, login help, redacts the MCP urls', () => {
    expect(codexEffort('max')).toBe('xhigh');
    expect(codexEffort('low')).toBe('low');
    expect(codexEffort(null)).toBeNull();
    expect(codexKey({ id: 1, result: {} }, 'thread/start')).toBe('result/thread/start');
    expect(codexKey({ id: 1, method: 'item/fileChange/requestApproval', params: {} })).toBe('request/item/fileChange/requestApproval');
    expect(codexKey({ method: 'item/completed', params: { item: { type: 'agentMessage' } } })).toBe('notify/item/completed/agentMessage');
    expect(diffCounts('--- a/x\n+++ b/x\n@@\n-a\n+b\n+c\n')).toEqual({ added: 2, removed: 1 });
    expect(codexAuthHelp('Codex', 'codex login')).toContain('`codex login`');
    expect(codexAuthHelp('Codex', null)).toContain('Impostazioni → Motori');
    expect(redactArgs(['-c', 'mcp_servers.second-brain.url=http://127.0.0.1:1/mcp/x/token', '-c', 'sandbox_mode=read-only'])).toEqual(['-c', 'mcp_servers.second-brain.url=<url>', '-c', 'sandbox_mode=read-only']);
  });
});

describe('CodexSession', () => {
  it('under tests the real CLI is refused', async () => {
    const sink = recSink();
    const s = new CodexSession({ ...BASE, chatId: 'c_real', cwd: tmp('cwd'), pathOverride: 'C:/nowhere/codex.cmd' }, sink);
    open.push(s);
    s.start();
    expect(sink.exited?.error).toContain('fake');
  });

  it('gates item/tool/requestUserInput: accepts short choices, refuses missing visuals, maps yesOption/noOption', async () => {
    const sink = recSink();
    const s = new CodexSession({ ...BASE, chatId: 'c_gate', cwd: tmp('cwd'), yesNo: true, briefReady: () => true, briefVisuals: () => false, briefOptions: () => ({ yes: 'Approve Plan', no: 'Request Changes' }) }, sink);
    open.push(s);
    const wire = s as unknown as { handleUserInput(id: number, rid: string, p: Record<string, unknown>, at: number): Promise<void>; write(obj: Record<string, unknown>): void };
    const sent: Record<string, unknown>[] = [];
    vi.spyOn(wire, 'write').mockImplementation(obj => { sent.push(obj); });

    // visual approval without visuals is refused with -32602
    await wire.handleUserInput(1, 'ask_1', { questions: [{ id: 'q1', question: 'Le slide vanno bene?', options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] }, 10);
    expect(sink.pendings).toHaveLength(0);
    expect(JSON.stringify(sent.at(-1))).toContain('slides');

    // short 3-option choice passes directly
    await wire.handleUserInput(2, 'ask_2', { questions: [{ id: 'q2', question: 'Che layout uso?', options: [{ label: 'Due colonne (consigliato)' }, { label: 'Una colonna' }, { label: 'Schede' }] }] }, 20);
    expect(sink.pendings).toHaveLength(1);
    expect(sink.pendings[0]!.questions?.[0]?.options.map(o => o.label)).toEqual(['Due colonne (consigliato)', 'Una colonna', 'Schede']);

    // mapped yesOption / noOption displays Sì / No and sends engine label back
    await wire.handleUserInput(3, 'ask_3', { questions: [{ id: 'q3', question: 'Approvi il piano?', options: [{ label: 'Approve Plan' }, { label: 'Request Changes' }] }] }, 30);
    expect(sink.pendings).toHaveLength(2);
    const mapped = sink.pendings[1]!;
    expect(mapped.questions?.[0]?.options.map(o => o.label)).toEqual(['Sì', 'No']);
    expect(s.answer(mapped.id, { kind: 'question', answers: { 'Approvi il piano?': 'Sì' } })).toBe(true);
    expect(JSON.stringify(sent.at(-1))).toContain('"answers":{"q3":{"answers":["Approve Plan"]}}');
  });

  it('validates inline IMAGE_REF paths in main before accepting visual approvals', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-codex-visual-'));
    try {
      const validPng = path.join(root, 'after.png');
      const missingPng = path.join(root, 'missing.png');
      fs.writeFileSync(validPng, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]));
      const roots = askImageRoots({ userData: root, repos: [] });
      const artifacts = new Artifacts({
        dir: path.join(root, 'artifacts'),
        chats: () => [],
        emit: () => {},
        imageProblem: p => { const r = readAskImage(p, roots); return r.kind === 'image' ? null : r.reason; },
      });
      const sink = recSink();
      const s = new CodexSession({ ...BASE, chatId: 'c_vis', cwd: tmp('cwd'), yesNo: true, briefReady: () => true, briefVisuals: paths => artifacts.briefVisuals('c_vis', paths) }, sink);
      open.push(s);
      const wire = s as unknown as { handleUserInput(id: number, rid: string, p: Record<string, unknown>, at: number): Promise<void>; write(obj: Record<string, unknown>): void };
      const sent: Record<string, unknown>[] = [];
      vi.spyOn(wire, 'write').mockImplementation(obj => { sent.push(obj); });

      await wire.handleUserInput(1, 'ask_missing', { questions: [{ id: 'q1', question: `Lo screenshot ${missingPng} va bene?`, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] }, 10);
      expect(sink.pendings).toHaveLength(0);
      expect(JSON.stringify(sent.at(-1))).toContain('images [{path, caption}]');

      await wire.handleUserInput(2, 'ask_valid', { questions: [{ id: 'q2', question: `Lo screenshot ${validPng} va bene?`, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }] }, 20);
      expect(sink.pendings).toHaveLength(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
