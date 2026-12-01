// One review chat per piece of work (#387, ADR 0309). Reviews multiplied: a fresh Sentinel chat was opened for every
// commit or fix round (147 review chats out of 517 sessions in a week of the owner's use), and a written rule in the
// brain did not hold, so the app holds it. A piece of work keeps its review chat: after a fix the same chat reviews
// only the fix delta (app_assign_task / agent_assign_task), and a fresh one is opened only for other work, for a part
// no review chat covers, or when the user asks (`freshReview`). This file only finds the review chat a new one would
// duplicate; the tools refuse and name it (appctl/tools.ts app_create_chat, agents/delegation.ts agent_delegate).
// A review chat counts once it reported: reviewers of several parts started side by side are never in each other's way.
// Pure (no Electron, no I/O); pinned by test/unit/agents/one-review.test.ts.
import path from 'node:path';
import type { AgentRun } from '../../shared/agents';
import type { ChatSummary, Harness } from '../../shared/contract';
import { modelFamily } from '../../shared/model-family';

/** the roles whose root chats give an independent verdict (run.reviewOf) */
export const REVIEW_ROLES: readonly string[] = ['sentinel', 'judge'];

export interface ReviewWorld {
  chats: readonly ChatSummary[];
  runs: readonly AgentRun[];
  /** the open work thread a chat is linked to (workflows/service.ts); absent or null = none */
  threadOf?: (chatId: string) => string | null;
}

/** what the app adds to a review chat's next assignment: only the delta, never the whole work again */
export const DELTA_REVIEW = 'Re-review (one review chat per piece of work): you already reviewed this work in this conversation. Review only what changed since your last review (the fix delta), and say for each of your earlier findings whether it is fixed. Do not review again what you already passed.';

const sameFolder = (a: string, b: string): boolean => path.resolve(a) === path.resolve(b);

/** The chat a review is about: the chat of the run it reviews (null = an unknown run). */
export function reviewedChat(runs: readonly AgentRun[], reviewOf: string | undefined): string | null {
  return reviewOf ? runs.find(r => r.runId === reviewOf)?.chatId ?? null : null;
}

/** The same piece of work: the same chat, or two chats linked to the same open work thread. */
export function sameWork(w: Pick<ReviewWorld, 'threadOf'>, a: string, b: string): boolean {
  if (a === b) return true;
  const t = w.threadOf?.(a) ?? null;
  return t !== null && t === (w.threadOf?.(b) ?? null);
}

/** A chat that can take another assignment of its role (what the assign tools accept, ADR 0352): the same role and
 *  folder, not closed by the user. Its engine, active, stopped or closed by itself, and a card changed since it started
 *  do not matter: it resumes with its history on its own engine (or moves, when that one cannot run) and takes the
 *  card as it is now. */
function reusable(c: ChatSummary, role: string, cwd: string): boolean {
  if (c.isOrchestrator || c.agent?.source !== 'catalog' || c.agent.id !== role || (c.closedAt && c.closedBy === 'user')) return false;
  return sameFolder(c.cwd, cwd);
}

const newestFirst = (a: ChatSummary, b: ChatSummary): number => (b.run?.startedAt ?? 0) - (a.run?.startedAt ?? 0);

/** every run of a chat the world knows: the stored ones and the one on its summary (a run may have been pruned) */
export function runsOf(w: ReviewWorld, c: ChatSummary): AgentRun[] {
  const own = w.runs.filter(r => r.chatId === c.id);
  return c.run && !own.some(r => r.runId === c.run!.runId) ? [...own, c.run] : own;
}

/** The root review chat that already reported on the work `reviewOf` belongs to (in any of its rounds, so one busy
 *  with a later round still counts): a new one for that work would be a duplicate. */
export function rootReviewer(w: ReviewWorld, a: { role: string; reviewOf: string; cwd: string }): ChatSummary | null {
  const target = reviewedChat(w.runs, a.reviewOf);
  if (!target || !REVIEW_ROLES.includes(a.role)) return null;
  const reviewed = (c: ChatSummary): boolean => runsOf(w, c).some(r => {
    const about = r.report ? reviewedChat(w.runs, r.reviewOf) : null;
    return !!about && sameWork(w, about, target);
  });
  return w.chats.filter(c => !c.parentId && c.id !== target && !!c.run?.reviewOf && reusable(c, a.role, a.cwd) && reviewed(c)).sort(newestFirst)[0] ?? null;
}

/** A parent's Sentinel children that already reported on its current task (in any of their rounds): a new Sentinel
 *  for that task would be a duplicate. */
export function childReviewers(w: ReviewWorld, parent: ChatSummary, cwd: string): ChatSummary[] {
  const task = parent.run?.taskId ?? parent.run?.runId;
  if (!task) return [];
  const taskOf = (runId: string | undefined): string | undefined => {
    const r = runId ? runId === parent.run!.runId ? parent.run : w.runs.find(x => x.runId === runId) : undefined;
    return r?.taskId ?? r?.runId;
  };
  const reported = (c: ChatSummary): boolean => runsOf(w, c).some(r => (!!r.report || r.runId === c.run?.runId && !!c.delegation?.result) && taskOf(r.parentRunId) === task);
  return w.chats.filter(c => c.parentId === parent.id && c.delegation?.role === 'sentinel' && reusable(c, 'sentinel', cwd) && reported(c)).sort(newestFirst);
}

/** Whether a review chat may be given this run to review: only work it reviews or reviewed in any of its rounds (the
 *  same chat or thread), so every chat rootReviewer names is one this accepts. Never a review chat, itself included. */
export function reviewsSameWork(w: ReviewWorld, reviewer: ChatSummary, reviewOf: string): boolean {
  const next = reviewedChat(w.runs, reviewOf);
  if (!next || next === reviewer.id || w.chats.find(c => c.id === next)?.run?.reviewOf) return false;
  return runsOf(w, reviewer).some(r => { const about = reviewedChat(w.runs, r.reviewOf); return !!about && sameWork(w, about, next); });
}

/** Whether a review chat already reported in one of its rounds: only then is its next round a delta review. */
export function hasReported(w: ReviewWorld, reviewer: ChatSummary): boolean {
  return runsOf(w, reviewer).some(r => !!r.report);
}

/** The run a review chat reviews next when none is named: the current run of the chat it reviews. */
export function nextReviewOf(w: ReviewWorld, reviewer: ChatSummary): string | null {
  const about = reviewedChat(w.runs, reviewer.run?.reviewOf);
  return about ? w.chats.find(c => c.id === about)?.run?.runId ?? reviewer.run!.reviewOf! : null;
}

/** The author (engine + model) of the run being reviewed, for cross-family review enforcement (#511). */
export interface ReviewAuthor { engine: Harness; model: string | null }

/** Engines that only ever host a single model family even when no explicit model id was recorded. */
const SINGLE_FAMILY_ONLY = new Set<string>(['claude', 'codex']);

/** Finds the engine and model of the run named by `reviewOf` (from stored runs or chat summaries).
 *  Never falls back to the chat's current model when a historic run's model is null/absent: a chat can switch models
 *  between runs, so unknown stays unknown (#511). Returns null whenever the author's model family cannot be determined
 *  with certainty. */
export function authorOfReview(reviewOf: string | undefined, runs: readonly AgentRun[], chats: readonly ChatSummary[]): ReviewAuthor | null {
  if (!reviewOf) return null;
  const run = runs.find(r => r.runId === reviewOf) ?? chats.find(c => c.run?.runId === reviewOf)?.run;
  if (!run) return null;
  const chat = chats.find(c => c.id === run.chatId);
  const engine = (run.engine ?? chat?.harness ?? chat?.agent?.engine ?? '') as Harness;
  const isCurrent = !!chat && chat.run?.runId === run.runId && run.endedAt === undefined;
  const recorded = typeof run.model === 'string' ? run.model.trim() || null : run.model;
  // A historic run with recorded model === null (or missing model on a non-current run) never borrows the chat's
  // current model; unknown = unknown.
  if (recorded === null && (!isCurrent || !SINGLE_FAMILY_ONLY.has(engine))) return null;
  const model = recorded !== undefined
    ? recorded
    : (isCurrent ? (chat?.model ?? chat?.agent?.model ?? null) : null);
  if (!model && !SINGLE_FAMILY_ONLY.has(engine)) return null;
  if (!modelFamily(engine, model)) return null;
  return { engine, model };
}

/** Work-tree excluded engines and review author-family constraint for a chat (shared by credit-wait and engine-now). */
export function chatRoutingConstraints(
  c: ChatSummary,
  chatOf: (id: string) => ChatSummary | undefined,
  reviewAuthor?: (reviewOf: string) => ReviewAuthor | null,
): { exclude: Harness[]; excludeAuthor?: ReviewAuthor; blocked?: true } {
  const exclude: Harness[] = [];
  const seen = new Set<string>();
  for (let x: ChatSummary | undefined = c; x && !seen.has(x.id); x = x.parentId ? chatOf(x.parentId) : undefined) {
    seen.add(x.id);
    for (const e of x.routing?.exclude ?? []) if (!exclude.includes(e)) exclude.push(e);
  }
  if (c.run?.reviewOf && reviewAuthor) {
    const author = reviewAuthor(c.run.reviewOf);
    if (!author) return { exclude, blocked: true };
    return { exclude, excludeAuthor: author };
  }
  return { exclude };
}
