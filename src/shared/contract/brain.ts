// Brain: the brain's data server, quality, comparisons, the learning loop, scripts, queries, the change log, memory and maintenance.
// One area of the IPC contract: src/shared/contract.ts re-exports it and assembles the channel maps (change a shape
// here first, then both sides).
import type { Plan, PlanInfo, PlanFull, PlanLink } from '../plan';
import type { StepOp } from '../plan-edit';
import type { PackFinding } from '../agent-pack';
import type { BrainModelState, MaintenanceJobId, MemoryDocs } from '../brain-model';
import type { LearningEvidence, LearningReviewState, MemoryReviewRecord, ReplayComparison, ReplayRecord, SkillCandidateView } from '../learning-review';
import type { MaintenanceOverview, MaintenanceStatus } from '../maintenance-research';
import type { MorningOp, MorningState } from '../morning';
import type { DailyOpeningOp, DailyOpeningState } from '../daily-opening';
import type { ProposalDecide, ProposalDecideResult, ProposalsState } from '../proposals';
import type { Effort } from './chats';
import type { Harness } from './engines';

/** What the shareable brain zip holds (counts), or why it was not written: guard findings, or no brain / no guard. */
export type BrainShareResult = { ok: true; path: string; skills: number; rules: number; roles: number; scripts: number; skipped: number } | { ok: false; findings: PackFinding[] } | { ok: false; error: string };

/** The brain's own data server (ops/tools/brain-site.mjs), read-only: GET paths under /api/ (tables, now, cost, day,
 *  map, files, file, search, version, status). Never throws for a missing brain server: ok false + error. */
export type BrainApiResult = { ok: true; data: unknown } | { ok: false; error: string };

/** /api/quality, answered by main itself (brain/quality.ts), not by the brain's server: what only the app knows for the
 *  Qualità page. Turns = finished turns of the chats run in this app (its own logs, Rome days); PRs = the user's
 *  active PRs at the last DevOps read that a failed build or QA holds; reopen = the brain's bug-reopen.mjs (read-only,
 *  cached in userData, refreshed at most every 12 h). */
export interface QualityPrBlock { id: number; title: string; repo: string; url: string; reasons: string[] }
export interface QualityReopen { resolvedAt: string; reopenedAt: string; by: string; to: string }
export interface AppQuality {
  turns: { from: string | null; to: string | null; byDay: { date: string; claude: number; cursor: number }[] };
  prs: { at: number | null; total: number; blocked: QualityPrBlock[]; error: string | null };
  reopen: {
    at: string | null; days: number; resolved: number; reopened: number;
    bugs: { id: number; title: string; state: string; url: string; reopened: QualityReopen[] }[];
    error: string | null; refreshing: boolean;
  };
  /** the user's corrections the app saw (main/brain/user-corrections.ts, ADR 0197); absent from an older main */
  corrections?: UserCorrections;
}
/** One Rome day of the user's own messages to the app's chats, counted when sent (never their text): tagged = «Correggi
 *  il pensiero»; afterReport = a correction to a run whose agent had already reported; recognized = any other message
 *  the correction detector (semantic, else the hook's regex) reads as a correction; semantic = how many of afterReport +
 *  recognized the semantic detector decided; chats = titles of the chats corrected that day (at most 30), for matching
 *  ai-errors.md rows with no «visto da». */
export interface UserCorrectionDay { date: string; messages: number; tagged: number; afterReport: number; recognized: number; semantic: number; chats: string[] }
/** since = the first day the app counted; runs = the «Correggi il pensiero» and after-report corrections on the agent
 *  runs by the Rome day the run started (agent-runs.json), the only source before `since`. */
export interface UserCorrections { since: string | null; byDay: UserCorrectionDay[]; runs: { date: string; tagged: number; afterReport: number }[] }

/** A click on the Miglioramento page (ADR 0030), run by the brain's ops/improve/improve.mjs (the app never writes the
 *  loop's state): [Applica] / [No] on a proposal ("<policy>-<n>"), [Ripristina] a policy's previous version. */
export type LearnAction = { action: 'apply' | 'reject'; id: string } | { action: 'rollback'; domain: string };
export type LearnResult = { ok: true; message: string } | { ok: false; error: string };

/** One script of the brain's Script page (main brain/scripts.ts, /api/scripts): a reusable, tested script kept in the
 *  brain's `scripts/` folder (ADR 0076). Its description comes from the `@title` / `@description` / `@usage` / `@tags` /
 *  `@tested` lines of its header comment; `tested` = the last run the Orchestrator recorded (`untested` when none). */
export interface BrainScriptSummary {
  /** `<skill>/<file>`, or the bare file name of a script still in the brain's scripts/ (ADR 0263) */
  id: string;
  /** the skill whose scripts/ holds it; null = still in the brain's scripts/, waiting for a skill */
  skill: string | null;
  /** `<skill>/scripts/<file>` or `scripts/<file>`, for display; `path` is the absolute file */
  file: string; path: string; title: string; description: string; usage: string; language: string; tags: string[];
  tested: { state: 'ok' | 'failed' | 'untested'; at: string | null; note: string };
  changedAt: string | null; bytes: number;
}
/** /api/script?id=…: the script's code with every line that may hold a credential replaced (`masked` lines). */
export interface BrainScript extends BrainScriptSummary { code: string; masked: number }
/** A saved query of the brain (ADR 0124; main brain/queries.ts): one file in queries/, a Markdown note with its header
 *  (title, what it does, where it runs, tags, the note it came from) and the query in one fenced block, or a native
 *  .sql/.kql/… file with an @-comment header. `lang` = the fence or file language as written, `language` its label. */
export interface BrainQuerySummary {
  /** `<skill>/<file>`, or the bare file name of a query still in the brain's queries/ (ADR 0263) */
  id: string;
  /** the skill whose assets/queries/ holds it; null = still in the brain's queries/, waiting for a skill */
  skill: string | null;
  file: string; title: string; description: string; language: string; lang: string;
  /** where it runs: the data source, cluster, database or tool, as written ('' = not said) */
  source: string; tags: string[];
  /** the note it was moved from by the brain upgrade, or who saved it ('' = not said) */
  from: string;
  changedAt: string | null; bytes: number;
}
/** queries:get: the query's code (credential-looking lines masked) and its file's absolute path. */
export interface BrainQuery extends BrainQuerySummary { path: string; code: string; masked: number }
export interface BrainQueryList { root: string | null; dir: string; queries: BrainQuerySummary[] }
/** One line of the brain's changelog (`changelog.md`, main brain/changelog.ts, /api/changelog): who changed what in the
 *  brain, newest first. `at` = local "YYYY-MM-DD HH:MM". */
export type ChangelogKind = 'script' | 'rule' | 'procedure' | 'note' | 'agent' | 'skill' | 'other';
export type ChangelogAction = 'added' | 'edited' | 'fixed' | 'deleted' | 'restored';
export interface ChangelogEntry { at: string; kind: ChangelogKind; action: ChangelogAction; target: string; by: string; summary: string }
/** One model an engine's live source listed (ADR 0256): its id as `--model` takes it, its name, and what the source
 *  says about it (effort levels, context window); absent = the source did not say. */
/** registry: from the brain's harness/models.json, not named by the engine's live list («dal registro», ADR 0266). */
export interface SeenModel { id: string; name: string; efforts?: Effort[]; contextWindow?: number; registry?: true }
/** Per engine, the models its live source listed last (engines/model-lists.ts: Claude Code's initialize, Codex's
 *  model/list, an ACP session/new, an HTTP engine's /models; or a chat's session), kept in userData: the cache when the
 *  source fails. at = when it was listed (0 = the brain's harness/models.json, the last fallback). Absent = none yet. */
export type ModelsSeen = Partial<Record<Harness, { ids: SeenModel[]; at: number }>>;
/** models:refresh, per engine: listed now (ok, with how many), or why not and what the app shows instead. */
export interface ModelRefreshOutcome { engine: Harness; ok: boolean; count: number; error?: string; using?: 'cache' | 'registry' | 'none' }

// ── "Rispondi dopo" (the user, 2026-10-13: "a volte sono concentrato e non ho tempo per rispondere"; ADR 0035) ──

/** renderer → main, brain: each entry [argument, result]. Part of InvokeMap (src/shared/contract.ts). */
export interface BrainInvokeMap {
  /** the plans (ADR 0342, main/plans/): one per Strategist job or idea. The list (archived ones only when asked),
   *  one map with its drawing and versions, and what the user does with one; an action the map does not allow now
   *  (PlanInfo.can) rejects with the reason. `at` = the plan's revision on screen (PlanInfo.planAt). */
  'plans:list': [{ archived?: boolean; trash?: boolean; query?: string } | void, PlanInfo[]];
  'plans:view': [{ id: string; version?: number }, PlanFull | null];
  /** a map from an idea alone: no chat is started */
  'plans:idea': [{ title: string; idea?: string; goal?: string; why?: string; project?: string; constraints?: string[]; links?: PlanLink[] }, Plan];
  /** approve and start now */
  'plans:approve': [{ id: string; at: number }, Plan];
  /** approve and keep it planned: nothing starts until plans:start */
  'plans:keep': [{ id: string; at: number }, Plan];
  /** start a planned job, or open a Strategist on an idea */
  'plans:start': [{ id: string }, Plan];
  'plans:stop': [{ id: string }, Plan];
  /** cwd: another existing folder for its Strategist; default: the last one it used */
  'plans:resume': [{ id: string; cwd?: string }, Plan];
  /** ask for another plan, in words; a job under way keeps its started steps */
  'plans:replan': [{ id: string; text: string }, Plan];
  'plans:archive': [{ id: string }, Plan];
  'plans:reopen': [{ id: string }, Plan];
  /** the user looked at a finished map: sets seenAt without moving it to the archive */
  'plans:seen': [{ id: string }, Plan];
  /** to the trash, and back from it (ADR 0359); nothing of the plan changes */
  'plans:delete': [{ id: string }, Plan];
  'plans:restore': [{ id: string }, Plan];
  /** one save by explicit operations: nothing that is not named changes, every save is a version */
  'plans:change': [{ id: string; change: { set?: Record<string, unknown>; add?: Record<string, unknown>; remove?: Record<string, unknown>; steps?: StepOp[] } }, Plan];
  'plans:merge': [{ id: string; other: string }, Plan];
  'plans:split': [{ id: string; numbers: number[]; title: string }, Plan];
  /** the user's own «Elimina per sempre», only for a plan in the trash */
  'plans:forget': [{ id: string }, void];
  /** the shareable brain zip for colleagues (ADR 0088): rules, skills, roles, scripts, never memory; null = save dialog cancelled */
  'brain:share': [void, BrainShareResult | null];
  /** the Brain pages (ADR 0077, src/main/brainmodel): agents, skills and their links, rules, memory, the change log */
  'brainmodel:state': [void, BrainModelState];
  'memory:reviewList': [{ asOf?: string } | undefined, MemoryReviewRecord[]];
  /** Memoria → Diario e note (#368): now.md, the journal, ideas.md, ai-errors.md and the notes, masked and bounded */
  'memory:docs': [void, MemoryDocs];
  /** keep: the user's answer when confirmed facts say something else (new = replace them, both = keep them too), on the
   *  fact ids they saw (memory-records.ts confirmMemory) */
  'memory:retract': [{ expectedRoot: string; id: string; reason: string }, MemoryReviewRecord];
  'memory:delete': [{ expectedRoot: string; id: string }, void];
  'learning:evidence': [{ runId: string; expectedRoot: string }, LearningEvidence];
  'learning:state': [void, LearningReviewState];
  'learning:import': [{ expectedRoot: string; dataset: unknown }, LearningReviewState];
  'learning:replay': [{ expectedRoot: string; datasetId: string; split: 'tuning' | 'holdout'; candidateName?: string }, ReplayRecord];
  'learning:saveCandidate': [{ expectedRoot: string; name: string; text: string; expectedDigest: string }, SkillCandidateView];
  'learning:promote': [{ expectedRoot: string; name: string; expectedDigest: string; replayId: string; exampleRunId: string }, SkillCandidateView];
  'learning:compare': [{ beforeId: string; afterId: string }, ReplayComparison];
  /** Memoria → Proposte (ADR 0123, main/proposals): every item waiting for the user's decision, newest first, with who,
   *  where, when and the evidence; decide runs the item's own source path after main checks it is still open; count
   *  = the sidebar badge (an event proposals:changed when it changes) */
  'proposals:list': [void, ProposalsState];
  'proposals:count': [void, number];
  'proposals:decide': [ProposalDecide, ProposalDecideResult];
  /** the deck shows a card on top now (ADR 0193: the ledger keeps how long a decision took); undoAuto = Annulla on a card
   *  the app applied by itself (its ledger id), through the change log or the loop's rollback */
  'proposals:shown': [{ id: string }, void];
  'proposals:undoAuto': [{ id: string }, ProposalDecideResult];
  /** the maintenance button: run every job now (or one); every change is logged and can be undone */
  'brainmodel:maintain': [{ job?: MaintenanceJobId } | undefined, BrainModelState];
  'brainmodel:rollback': [{ id: string }, BrainModelState];
  /** the «Manutenzione» button (ADR 0153): one click runs the free cleanup, then the invisible research with the app's
   *  best choice; the result arrives as cards and the end notice (maintenance:done). One at a time. */
  'maintenance:run': [void, MaintenanceStatus];
  'maintenance:status': [void, MaintenanceStatus];
  /** stops the running research */
  'maintenance:stop': [void, MaintenanceStatus];
  /** Andamento → Manutenzione (ADR 0379): the user's repeated requests, the skills the maintenance made in the last 30
   *  days with their uses since, the cards still waiting */
  'maintenance:overview': [void, MaintenanceOverview];
  /** the brain's saved queries (ADR 0124): list, one with its code, delete through the ChangeLog (undo = brainmodel:rollback with changeId) */
  'queries:list': [void, BrainQueryList];
  'queries:get': [{ id: string }, BrainQuery];
  'queries:delete': [{ id: string }, { changeId: string; file: string }];
  /** the user marks a log group of the maintenance as known noise (or not any more, #150) */
  'brainmodel:noise': [{ key: string; known: boolean }, BrainModelState];
  /** the user declares (on) or drops (off) a skill for an agent */
  'brainmodel:link': [{ skill: string; agentId: string; on: boolean }, BrainModelState];
  /** the morning block (ADR 0102, main/morning/): presence = the user is here (the block opens on the first presence of
   *  the day or after 4 h away), get = the brief now (Ctrl+J's fallback), dismiss = Esc / Ok (not again that day) */
  'morning:brief': [{ op: MorningOp } | undefined, MorningState];
  /** daily opening card (ADR 0386, issue #503, main/daily-opening/): plain file read from brain.json dailyOpening */
  'brain:dailyOpening': [{ op?: DailyOpeningOp } | undefined, DailyOpeningState];
  'brain:api': [{ path: string }, BrainApiResult];
  /** the brain's self-improvement loop: a click of the Miglioramento page (brain/learn.ts) */
  'learn:act': [LearnAction, LearnResult];
}
