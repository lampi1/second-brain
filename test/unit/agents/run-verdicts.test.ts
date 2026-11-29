// The free verdicts on finished runs (src/main/agents/run-verdicts.ts, ADR 0130, 0380): which runs nothing decided yet,
// the receipts' zero-token verdict recorded on every tick (and a run whose last turn's files are still being read waits),
// the review chats from before ADR 0203 still recorded when they end, the replay review's one-run prompt, and where it
// runs (never in the test suites).
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentRun, AgentRunReceipts } from '../../../src/shared/agents';
import type { AgentFeedbackArgs } from '../../../src/shared/agent-lifecycle';
import type { ChatSummary } from '../../../src/shared/contract';
import { RECEIPTS_WAIT_MS, REVIEW_CRITERIA, RunVerdicts, reviewPrompt, reviewRuns, runVerdictsOn, undecided } from '../../../src/main/agents/run-verdicts';
import { emptyReceipts, noteTool, noteTurnFiles, receiptVerdict } from '../../../src/main/agents/receipts';

const NOW = Date.UTC(2026, 9, 19, 12);
const run = (id: string, over: Partial<AgentRun> = {}): AgentRun => ({ runId: `r_${id.padStart(12, '0')}`, chatId: `c_${id}`, agentId: 'scout', version: 1, goal: 'Trova gli errori',
  startedBy: 'user', startedAt: NOW - 7200_000, endedAt: NOW - 3600_000, endReason: 'completed', counters: { questions: 0, permissions: 0, commands: 0, reopened: 0, contextPeak: null }, costUsd: 0.1, tokens: null,
  report: { at: NOW - 3600_000, outcome: 'done', verified: 'yes', summary: 'Trovati 3 errori' }, model: 'opus', ...over });
const chat = (id: string): ChatSummary => ({ id, harness: 'claude', origin: 'app', title: `Chat ${id}`, cwd: '/w', sessionId: null, model: null, effort: null, permissionMode: null,
  state: 'idle', costUsd: 0, pending: 0, isOrchestrator: false, lastText: 'Ecco i 3 errori: a, b, c', updatedAt: 1, browserTabIds: [] });
const ids = (rs: readonly AgentRun[]) => rs.map(r => r.runId);
const receipts = (exit: number | null, settled = true): AgentRunReceipts => {
  const rc = emptyReceipts();
  noteTool(rc, { kind: 'tool', id: 'e', at: 100, name: 'Edit', summary: '', input: { file_path: 'src/a.ts' }, status: 'ok' });
  noteTurnFiles(rc, ['src/a.ts'], 50, 150);
  if (exit !== null) noteTool(rc, { kind: 'tool', id: 'b', at: 200, name: 'Bash', summary: '', input: { command: 'npm test' }, status: exit ? 'error' : 'ok', exitCode: exit });
  if (settled) rc.verdict = { ...receiptVerdict({ receipts: rc }), at: 300 };
  return rc;
};

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const fileIn = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-verdicts-')); dirs.push(dir); return path.join(dir, 'judge-samples.json'); };

describe('which runs nothing decided yet', () => {
  it('never a review: a run with reviewOf, a later task in a review chat, a run continued from one', () => {
    const runs = [
      run('1'),
      run('2', { agentId: 'sentinel', chatId: 'c_rev', reviewOf: 'r_000000000099' }),
      run('3', { agentId: 'sentinel', chatId: 'c_rev' }),
      run('4', { agentId: 'sentinel', chatId: 'c_next', continuedFrom: 'r_000000000003' }),
      run('5', { agentId: 'sentinel', chatId: 'c_more', continuedFrom: 'r_000000000004' }),
    ];
    expect([...reviewRuns(runs)].sort()).toEqual(['r_000000000002', 'r_000000000003', 'r_000000000004', 'r_000000000005']);
    expect(ids(undecided(runs, new Set(), NOW))).toEqual(['r_000000000001']);
  });
  it('only finished root work runs nobody judged, not reworked or reopened, not covered by a review, not settled already', () => {
    const runs = [
      run('1'), run('2'),
      run('3', { endedAt: undefined, endReason: undefined }),                                 // still running
      run('4', { endReason: 'stale' }),                                                      // no result
      run('5', { endedAt: NOW - 8 * 86_400_000 }),                                           // too old
      run('7', { outcome: { verdict: 'success', basis: 'human', by: 'user', at: 1 } }),      // the user judged it
      run('8', { outcome: { verdict: 'success', basis: 'orchestrator-opinion', by: 'p', at: 1 } }),
      run('9', { report: undefined }),
      run('10'), run('11', { reviewOf: 'r_000000000010', agentId: 'judge' }),                // reviewed already
      run('12'), run('13', { reworkOf: 'r_000000000012' }),                                  // 12 was reworked (13 itself is fine)
      run('14', { counters: { questions: 0, permissions: 0, commands: 0, reopened: 1, contextPeak: null } }),
      run('15', { parentRunId: 'r_000000000099' }),                                          // a delegated child's
      run('17', { source: 'oneshot' }),
    ];
    expect(ids(undecided(runs, new Set(['r_000000000002']), NOW))).toEqual(['r_000000000001', 'r_000000000013']);
  });
});

describe('the receipts decide a run for free (ADR 0130)', () => {
  const make = (runs: AgentRun[], at: number, file = fileIn()) => {
    const decided: [string, string][] = [];
    let now = at;
    const s = new RunVerdicts({ file, runs: () => runs, feedback: async () => {}, now: () => now,
      receipts: (runId, verdict, note) => { decided.push([runId, verdict]); runs.find(x => x.runId === runId)!.outcome = { verdict, basis: 'receipts', by: 'receipts', at: now, note }; return true; } });
    return { s, decided, later: (ms: number) => { now += ms; } };
  };
  it('a green receipt the report agrees with, or a red one it admits, is the run\'s verdict; the others stay undecided', () => {
    const green = run('1', { receipts: receipts(0) });
    const red = run('2', { receipts: receipts(1), report: { at: NOW, outcome: 'blocked', verified: 'no', summary: 'I test falliscono' } });
    const unknown = run('3', { receipts: receipts(null) });
    const contradicted = run('4', { receipts: receipts(0), report: { at: NOW, outcome: 'partial', verified: 'partial', summary: 'Manca un caso' } });
    const file = fileIn();
    const { s, decided } = make([green, red, unknown, contradicted], NOW, file);
    expect(s.tick()).toBe(2);
    expect(decided).toEqual([[green.runId, 'success'], [red.runId, 'fail']]);
    expect(s.list().reviews.map(r => [r.runId, r.state, r.receipt])).toEqual([[green.runId, 'receipts', 'success'], [red.runId, 'receipts', 'fail']]);
    expect(s.tick()).toBe(0);
    expect(decided).toHaveLength(2);           // decided once
    // the decisions survive a restart
    expect(new RunVerdicts({ file, runs: () => [], feedback: async () => {}, receipts: () => true }).list().reviews).toHaveLength(2);
  });
  it('waits for a run whose last turn\'s files are still being read, then decides it', () => {
    const late = run('1', { endedAt: NOW - 60_000, receipts: receipts(0, false) });
    const { s, decided, later } = make([late], NOW);
    s.tick();
    expect(decided).toEqual([]);
    late.receipts!.verdict = { ...receiptVerdict({ receipts: late.receipts! }), at: 300 };
    later(RECEIPTS_WAIT_MS);
    s.tick();
    expect(decided).toEqual([[late.runId, 'success']]);
  });
  it('reads an older file (the nightly batches of ADR 0203) keeping only its reviews', () => {
    const file = fileIn();
    fs.writeFileSync(file, JSON.stringify({ version: 2, lastBatchAt: NOW, batches: [{ at: NOW, runId: 'r_000000000009', runs: [], judged: 0, costUsd: 0.4 }],
      reviews: [{ runId: 'r_000000000001', chatId: 'c_1', at: NOW, state: 'receipts', receipt: 'success' }] }));
    const s = new RunVerdicts({ file, runs: () => [], feedback: async () => {}, receipts: () => true });
    expect(s.list()).toEqual({ reviews: [{ runId: 'r_000000000001', chatId: 'c_1', at: NOW, state: 'receipts', receipt: 'success' }] });
  });
});

describe('the review chats from before ADR 0203', () => {
  it('records one when it ends; the old audits are dropped', async () => {
    const file = fileIn();
    fs.writeFileSync(file, JSON.stringify({ version: 1, day: '2026-10-19', started: 2, reviews: [
      { runId: 'r_000000000001', chatId: 'j1', at: NOW - 60_000, state: 'running' }, { runId: 'r_000000000002', chatId: 'j2', at: NOW - 60_000, state: 'running', audit: true }] }));
    const fed: [AgentFeedbackArgs, string][] = [];
    const s = new RunVerdicts({ file, runs: () => [], feedback: async (a, by) => { fed.push([a, by]); }, receipts: () => true, now: () => NOW });
    expect(s.list().reviews.map(r => r.runId)).toEqual(['r_000000000001']);
    await s.ended(run('98', { agentId: 'judge', chatId: 'j1', reviewOf: 'r_000000000001', report: { at: NOW, outcome: 'done', verified: 'yes', summary: 'Ok', verdict: 'success' } }));
    expect(fed).toMatchObject([[{ runId: 'r_000000000001', verdict: 'success', notes: 'Sentinel: Ok' }, 'judge-sample']]);
    expect(s.list().reviews[0]!.state).toBe('recorded');
  });
});

describe('the replay review\'s prompt and where it runs', () => {
  it('keeps the one-run contract for the replay review', () => {
    const p = reviewPrompt(run('1'), chat('c_1'));
    expect(p).toContain('finished run of Scout «Chat c_1»');
    expect(p).toContain('Finish with agent_report'); expect(p).toContain(REVIEW_CRITERIA[0]);
  });
  it('runs in the user\'s own app, never in the test suites', () => {
    expect(runVerdictsOn({})).toBe(true);
    expect(runVerdictsOn({ SB_HIDDEN: '1' })).toBe(true);
    expect(runVerdictsOn({ SB_TEST: '1' })).toBe(false);
  });
});
