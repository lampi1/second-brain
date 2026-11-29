// The maintenance (ADR 0132, one click since ADR 0153, skills only since ADR 0379): the data the «Manutenzione» button,
// the research chat's proposal tool, the Proposte deck and Andamento → Manutenzione share. One click runs the free
// cleanup and an invisible research by the best model on the user's own chats and brain; it creates and changes skills
// (applied by themselves, each with «Annulla») and proposes the skills to forget. The free cleanup's own zero-token
// cards: an app bug per new log group («Apro la issue su GitHub?»), a brain lint finding, a change that did not help.
// Data only: main (brainmodel/research*.ts, proposals/sources.ts) checks and stores, the renderer words. Used by the
// contract, main and the renderer.
import type { Effort, Harness } from './contract';

/** What a card is about: a skill (new or changed) and a skill to forget, from the research; an app bug from the logs
 *  (a GitHub issue when approved), a brain lint finding and a change that did not help, from the free cleanup (ADR
 *  0194). A card of another kind in an older file is dropped when the file is read. */
export const RESEARCH_KINDS = ['skill', 'forget', 'app-bug', 'lint', 'revert'] as const;
export type ResearchKind = (typeof RESEARCH_KINDS)[number];
/** The kinds the research chat may propose (maintenance_propose): skills only (owner, 2026-11-29: «quello che deve fare
 *  è proporre nuove skill o modificarne di vecchie», ADR 0379). */
export const RESEARCH_TOOL_KINDS = ['skill', 'forget'] as const satisfies readonly ResearchKind[];
export const isAppKind = (k: ResearchKind): boolean => k === 'app-bug';

/** An outside page the proposal cites (one the research chat opened). */
export interface ResearchSource { title: string; url: string }

/** A skill change (kind skill): a new skill, or lines added to one of the brain's. */
export interface ResearchChange {
  target: 'skill';
  /** the skill's name (kebab-case) */
  name: string;
  /** the lines to add (a new skill: its SKILL.md body) */
  text: string;
}

/** What a forget card would archive (kind forget). */
export interface ResearchForget {
  what: 'skill';
  /** the skill's name */
  name: string;
  /** when it was last used (ms), null = never seen in use */
  lastUsed?: number | null;
  /** how many verified successful runs used it in the window */
  uses?: number;
}

/** The GitHub issue an app bug from the logs becomes, already written. */
export interface ResearchIssue {
  /** Exact destination; null means the brain/project has no verified issue repository. Never infer it from the app. */
  repo?: string | null;
  /** Host-computed inventory receipt, never accepted from model input. */
  dedup?: { status: 'checked' | 'unverified'; at: number; note: string; count: number };
  title: string;
  /** Markdown, scrubbed of private data (home paths, user names, e-mails, MCP server names, tokens) */
  body: string;
  labels?: string[];
  /** an open issue that may already cover it, when the research checked */
  duplicateOf?: { number: number; url: string };
}

// ── «riuscito se…» (ADR 0194, M4) ─────────────────────────────────────────────────────────────────────────────────────
/** The fixed criteria the app computes from what it records, a week before and a week after a change:
 *  fewer-corrections  the user's corrections per run (of `role`, or every role) go down;
 *  more-verified      the share of verified successes among `role`'s judged runs goes up;
 *  fewer-log-errors   the warn/error lines of the log group `logKey` go down;
 *  skill-used         the skill `skill` is loaded by at least `n` runs in the week after. */
export const SUCCESS_METRICS = ['fewer-corrections', 'more-verified', 'fewer-log-errors', 'skill-used'] as const;
export type SuccessMetric = (typeof SUCCESS_METRICS)[number];
export interface SuccessCriterion {
  metric: SuccessMetric;
  role?: string;
  logKey?: string;
  skill?: string;
  /** skill-used: the uses wanted (default 3) */
  n?: number;
  /** the criterion in the user's words, written by the app («riuscito se…») */
  text?: string;
}
/** The days on each side of a change the check compares, and when it runs. */
export const SUCCESS_DAYS = 7;
/** better / same / worse, or unknown when a side has too few data points to say. */
export type SuccessVerdict = 'better' | 'same' | 'worse' | 'unknown';
export interface SuccessCheck {
  at: number;
  /** the metric's value in the week before and the week after (a mean, a share, a count); null = no data */
  before: number | null; after: number | null;
  /** the data points each side rests on (runs, log lines) */
  nBefore: number; nAfter: number;
  verdict: SuccessVerdict;
}

// ── the brain lint (ADR 0194, M2): zero-token checks of the free cleanup ──────────────────────────────────────────────
/** orphan: no other note links to it; broken-link: a link that leads nowhere; stale-fact: a memory fact cites a file
 *  that is gone; changed-fact: the file a fact cites changed since it was first seen; stale-cite: a skill or rule line
 *  cites a file that is gone; concept: a term cited three times or more with no note of its own. */
export type LintCheck = 'orphan' | 'broken-link' | 'stale-fact' | 'changed-fact' | 'stale-cite' | 'concept';
export interface LintFinding {
  check: LintCheck;
  /** stable key: the same problem is never carded twice (a rejected one is never asked again) */
  key: string;
  /** the brain file it is about (relative to the brain, '/'), when there is one */
  file?: string;
  /** the cited path, the link target or the concept */
  target?: string;
  /** the line of `file` it is about, as it is (stale-cite, broken-link) */
  line?: string;
  /** the memory fact (stale-fact, changed-fact) */
  memoryId?: string;
  /** the fact as a sentence, the skill's name, the notes citing a concept */
  about?: string;
  /** concept: the notes citing it (relative paths) */
  citedBy?: string[];
  /** the language the card was written in (a created note or hub line uses it) */
  lang?: 'it' | 'en';
}

/** A change the week-after check found worse than before (kind revert): Annulla goes through the change log. */
export interface ResearchRevert { changeId: string; kind: 'skill' | 'agent' | 'rule' | 'memory' | 'script'; summary: string; criterion: SuccessCriterion; check: SuccessCheck }

/** issue-asked and dismissed: the old «Idee dell'app» tab's states (ADR 0132), still read from older files */
export type ResearchState = 'open' | 'approved' | 'rejected' | 'issue-asked' | 'dismissed';

/** One finding, as a card. Every text is plain words in the user's language. */
export interface ResearchProposal {
  /** Lower comes first within a maintenance run. */
  rank?: number;
  /** `r-<time36>-<rand>` */
  id: string;
  /** the research chat that proposed it; null = the zero-token cleanup (forget cards, log bugs) */
  chatId: string | null;
  at: number;
  kind: ResearchKind;
  /** short title, one line */
  title: string;
  /** what it adds ('' = nothing) */
  adds: string;
  /** what it removes ('' = nothing) */
  removes: string;
  /** why, with the numbers it rests on */
  why: string;
  /** data lines from the pack (counts, run ids, log groups) */
  evidence: string[];
  sources: ResearchSource[];
  /** the effect expected and how it is measured ('' when not stated) */
  expected: string;
  /** what could go wrong and how to go back ('' when not stated) */
  risk: string;
  change?: ResearchChange;
  forget?: ResearchForget;
  issue?: ResearchIssue;
  /** an app bug from the log step: its log group (brainmodel/log-scan.ts groupKey); a research may rewrite that card */
  logKey?: string;
  state: ResearchState;
  decidedAt?: number;
  /** the change log entry an approval wrote (its Annulla) */
  changeId?: string;
  /** an app card approved: the issue it opened on GitHub (or the new-issue page opened in the browser) */
  issueUrl?: string;
  /** «riuscito se…»: the measurable criterion it declares (ADR 0194), stored with the change it applies */
  success?: SuccessCriterion;
  /** kind lint: what the brain lint found (ADR 0194) */
  lint?: LintFinding;
  /** kind revert: the change that did not help and the numbers */
  revert?: ResearchRevert;
}

/** What a research runs with: the app's best choice (ResearchService.defaults), never a dialog since ADR 0153. */
export interface ResearchOptions {
  harness: Harness;
  /** null = the engine's default */
  model: string | null;
  effort: Effort | null;
  /** web search and fetch on (when the engine has them) */
  web: boolean;
  /** the chat is stopped when its live cost passes this */
  capUsd: number;
  /** the method (the app's fixed frame is added after it) */
  prompt: string;
}

export type ResearchRunState = 'running' | 'done' | 'stopped' | 'capped' | 'failed';
export interface ResearchRunInfo {
  chatId: string;
  startedAt: number;
  endedAt?: number;
  harness: Harness;
  model: string | null;
  effort: Effort | null;
  capUsd: number;
  costUsd: number;
  state: ResearchRunState;
  /** proposals it made */
  proposals: number;
  /** why it stopped, when not done */
  why?: string;
}

/** The button's state (maintenance:status): a pass or a research running, and the last one's end. */
export interface MaintenanceStatus {
  /** the free cleanup is running (seconds) or the research is (minutes) */
  running: boolean;
  /** the research running now: its cost so far against its cap */
  research: ResearchRunInfo | null;
  /** the last one that ended */
  last: MaintenanceDone | null;
  /** a research can run (an engine that is on reads files and reports its cost); false = only the free cleanup */
  canResearch: boolean;
}

/** What one click did, when it is all over (the end notice, maintenance:done). */
export interface MaintenanceDone {
  at: number;
  /** free = only the zero-token cleanup ran (no engine for the research) */
  state: ResearchRunState | 'free';
  /** skills created or changed (applied by themselves) and cards about the brain (a skill to forget, lint, revert) */
  proposals: number;
  /** cards «Apri issue» */
  issues: number;
  costUsd: number;
  why?: string;
}

// ── «Richieste che ripeti» (ADR 0379): the user's own messages that come back, found at zero tokens ──────────────────
/** One of the user's messages in a group. */
export interface RepeatExample { text: string; chatId: string; chatTitle: string; at: number }
/** A request the user made again and again: similar messages of theirs on different days. */
export interface RepeatGroup {
  /** the message that stands for the group (the one most like the others), cut to one line */
  label: string;
  /** messages in the group */
  count: number;
  /** distinct days and chats they were written on */
  days: number;
  chats: number;
  last: number;
  /** the newest few, for the reader and the research */
  examples: RepeatExample[];
  /** the skill whose name and description share most of the group's words, when one does; null = none */
  skill: string | null;
}
/** One change the maintenance made to the brain (a skill most of the time), with how often runs used a skill since. */
export interface MaintenanceChange {
  changeId: string;
  at: number;
  kind: 'skill' | 'agent' | 'rule' | 'memory' | 'script';
  action: 'create' | 'update' | 'merge' | 'link' | 'unlink' | 'remove';
  /** the skill's name, or the rule, memory or script file */
  name: string;
  summary: string;
  reason: string;
  /** runs that loaded the skill after the change (null = not a skill kept, or the runs do not say which skills they used) */
  uses: number | null;
  canRollback: boolean;
  rolledBackAt?: number;
}
/** The Andamento → Manutenzione tab (maintenance:overview): the repeated requests and the skills the maintenance made. */
export interface MaintenanceOverview {
  at: number;
  repeats: RepeatGroup[];
  /** what the maintenance changed in the last 30 days, newest first: each with «Annulla» while it can be undone */
  changes: MaintenanceChange[];
  /** maintenance cards still waiting for the user (a skill to forget, a log bug) */
  waiting: number;
}

/** Caps: what one research may propose, per family (the tool refuses more). */
export const RESEARCH_CAPS = { brain: 5, forget: 3, app: 5 } as const;
export const RESEARCH_TOTAL_CAP = 7;
export const familyOf = (k: ResearchKind): keyof typeof RESEARCH_CAPS =>
  k === 'forget' || k === 'lint' ? 'forget' : isAppKind(k) ? 'app' : 'brain';
/** The default spending cap (owner, 2026-10-23: 5 $; 2026-11-10: «aumenta il tetto della manutenzione, deve essere
 *  proprio efficace e proporre card veramente utili»). */
export const RESEARCH_CAP_USD = 20;
