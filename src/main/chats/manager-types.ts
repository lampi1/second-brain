// The shapes behind ChatManager (manager.ts): its options, the per-chat record (Rec) and the small records its layers
// pass around. Split out of manager.ts (ADR 0200); only the chat manager's files import Rec.
import type { OrchestratorTopicService } from '../agents/orchestrator-topic-service';
import type { RolloverPolicy } from './orchestrator-rollover';
import type { OptionMap } from '../../shared/yes-no';
import type { ChatCommand, ChatItem, ChatSummary, CursorReasoning, Effort, HandoffInfo, Harness, Lang, NewChat, PendingRequest, PermissionMode, RunInfo, SeenModel } from '../../shared/contract';
import type { Emitter } from '../ipc';
import type { HarnessSession, PreToolHook, SessionOptions, SessionSink } from './session';
import type { HeldChildResult, PastSession } from './store';
import type { AdmissionLimits, LoadSampler } from './admission';
import type { ResolvedRole } from '../agents/catalog';
import type { AgentPolicy } from '../agents/tool-policy';
import type { UserTaskEvents, AgentRun } from '../../shared/agents';
import type { Checkpoint } from './checkpoints';
import type { AwayEntry } from './away-log';
import type { AgentChildrenReducer } from './agent-children';
import type { Recall } from '../search/hybrid/recall';
import type { ToolSession } from './tool-check';
import type { AgentContextSnapshot } from '../../shared/agent-context';
import type { ModelTier } from '../../shared/roles';
import type { AgentOwnerSnapshot } from '../../shared/agents';
import type { IntakeSource, StrategyPlan } from '../../shared/strategy';
import type { policyReadOffThread } from './permit-policy';

/** Internal outbox receipts are tied to engine submission, never CPU queue admission. */
export interface SubmissionReceipt { beforeSubmit(): void; submitted(): void; failed(error: unknown): void }
/** Canonical root results by chat (user chats) and the Orchestrator's roots: built once per list() (resultIndex). */
export interface ResultIndex { byChat: Map<string, AgentRun[]>; roots: AgentRun[] }

export interface ChatManagerOptions {
  /** the clock of the brain rules' time budget (permit-policy.ts policyRead); the tests' own, else the real one */
  permitClock?: () => number;
  /** the night's read of the brain rules off the main thread (permit-policy.ts policyReadOffThread); the tests' own */
  offThreadRead?: typeof policyReadOffThread;
  /** > 0: chats.json and agent-runs.json are written at most once per this many ms, asynchronously (one write per burst
   *  of changes, never blocking the main process on the disk); strict checkpoints, the quit and the exit write at once.
   *  0 / absent: every save is synchronous (unit tests read the files right after an action). */
  writeDelayMs?: number;
  /** a model's list price, for the runs whose engine reported tokens but no cost (agents/list-price.ts, ADR 0284) */
  priceOf?: (model: string) => { input: number; cacheRead: number; cacheWrite: number; output: number } | null;
  /** first wait before a failed deferred write is tried again (doubles up to 60 s; default 2 s) */
  writeRetryMs?: number;
  /** a brief waits for this chat's next question (genui/artifacts.ts hasBrief, ADR 0150); absent = none asked for */
  briefReady?: (chatId: string) => boolean;
  /** the engine's own Sì / No labels this chat's waiting brief declares (genui/artifacts.ts briefOptions, #378) */
  briefOptions?: (chatId: string) => OptionMap | null;
  /** the Orchestrator's next Sì/No panel carries a relayed question (chats/relay.ts panelArmed, #425): the one case in
   *  which it may ask a work chat's open question as its own (ADR 0327) */
  relayPanel?: (chatId: string) => boolean;
  /** the roles in a few lines, for the Orchestrator's first message of a session (agents/discovery.ts roleCatalogBrief) */
  roleCatalogBrief?: () => string;
  /** the language the user wants replies in (ADR 0120: locale.ts uiLang, the setting or Windows'); absent = not named */
  replyLang?: () => Lang;
  /** «Modalità notte» (ADR 0191): the user is away; questions get the recommended option, permissions are parked */
  away?: () => boolean;
  /** what the app chose or parked for the absent user (chats/away-log.ts), for the recap at their return */
  onAway?: (e: Omit<AwayEntry, 'at'>) => void;
  /** the review pack under a Sentinel's first message (agents/review-pack.ts): the change it checks, gathered with git */
  reviewPack?: (cwd: string) => Promise<string>;
  /** ADR 0103: record the files before each turn of a work chat in a git repository (checkpoints.ts); absent = off */
  checkpoints?: () => boolean;
  /** ADR 0228: a snapshot still running after this is given up (default CHECKPOINT_DEADLINE_MS; tests shorten it) */
  checkpointDeadlineMs?: number;
  /** ADR 0228: after a start only a turn cut within this resumes by itself (setting engineIdleMin; 0 or absent = all) */
  resumeWithinMs?: () => number;
  /** how long a child's result waits for its siblings' (default CHILD_RESULTS_MS) */
  childResultsMs?: number;
  /** the estimate line under a user's message to the Orchestrator (shared/task-estimate.ts estimateLine): its first model
   *  call acts on it instead of calling task_estimate; null = no line */
  requestEstimate?: (text: string) => string | null;
  /** the role a new chat runs (catalog.resolve), with the plugin of its launch (only the skills it was given) */
  resolveAgent?: (req: NewChat) => ResolvedRole & { assets?: { pluginDir: string; skillRoot: string } };
  onAutoCloseActivity?: (chatId: string) => void;
  emitter: Pick<Emitter, 'emit'>;
  userData: string;
  /** per engine, its command override (a .mjs fake for tests); absent = the installed one (cli.ts) */
  enginePaths?: Partial<Record<Harness, string>>;
  /** may a chat start on this engine now (the user's engineOn.* switches); absent = every engine may */
  engineOn?: (h: Harness) => boolean;
  /** may an agent's message wake a stopped chat on this engine («Gli Orchestrator possono usare X», engines/policy.ts) */
  agentsMayOpen?: (h: Harness) => boolean;
  /** the user's API key for this engine (engines/service.ts keyFor), read only when its process or request starts */
  keyFor?: (h: Harness) => string | null;
  /** app version, for the engines' clientInfo */
  appVersion?: string;
  /** per-chat MCP endpoint of the app (browser tools); null/undefined = none passed */
  mcpUrlFor?: ((chatId: string) => string | null) | null;
  /** calls one of a chat's own endpoint tools in process, with that chat as the caller (the same checks as the engine's
   *  call): a report pasted as text goes through the real agent_report (ADR 0356) */
  callChatTool?: (chatId: string, tool: string, args: Record<string, unknown>) => Promise<string>;
  /** a chat's work went on in another one (continueChat): the work threads follow it (workflows/service.ts followChat) */
  onContinued?: (from: string, to: string) => void;
  /** the folder of the fallback tool command (chats/tool-cli.ts, ADR 0356): put first on every engine's PATH */
  toolCliDir?: string | null;
  /** the app-control MCP for the Orchestrator only: its own /mcp/app/o/<id>/<token> */
  appMcpUrl?: ((orchestratorId: string) => string | null) | null;
  /** the app-managed MCP servers a chat is given (ADR 0086, mcp-servers/service.ts launch): gateway endpoints, and the
   *  managed ids it may not use (Claude refuses them by name) */
  extMcp?: ((chatId: string) => { servers: { name: string; url: string }[]; denied: string[] }) | null;
  /** where Claude Code keeps transcripts (default ~/.claude or CLAUDE_CONFIG_DIR) */
  claudeHome?: string;
  maxItems?: number;
  env?: NodeJS.ProcessEnv;
  /** Past-error context for engines without Claude's prompt hook; bounded to 300 ms before delivery. */
  recall?: (text: string) => Promise<Recall>;
  extraArgs?: string[];
  /** keep one Claude engine started ahead for the next new chat in the same folder (warm.ts); default off */
  prewarm?: boolean;
  /** ms after a new Claude chat (or the app's start) before the next waiting engine starts (default 5 s / 20 s) */
  prewarmDelayMs?: number;
  /** the cold-start queue (ADR 0222): agents' cold starts wait for a slot (cores/2) or the emergency brake; absent = never wait */
  admission?: { priority?: (key: string) => number; sampler: LoadSampler; limits: () => AdmissionLimits; tickMs?: number; autoTick?: boolean; slotMaxMs?: number };
  /** custom session factory (tests, future engines) */
  sessionFactory?: (harness: Harness, opts: SessionOptions, sink: SessionSink) => HarnessSession;

  // ---- hooks for the brain (wiring.ts connects them; a throwing hook is logged, never breaks a chat) ----
  /** every stream-json `rate_limit_event` and every get_usage answer (→ BrainService.ingestRateLimits) */
  onRateLimit?: (msg: unknown) => void;
  /** the models a CLI session offers (→ BrainService.recordModels, for the Settings page) */
  onModels?: (harness: Harness, list: SeenModel[]) => void;
  /** a turn ended (→ the job ledger: real cost and time) */
  onTurnEnd?: (info: TurnEndInfo) => void;
  /** Once per actual run end (not per turn): the improvement loop evaluates the role's trial again. */
  onRunEnded?: (run: AgentRun) => void;
  /** The user's verdict landed on a run (run:outcome), also on one that had already ended: its trial is evaluated again. */
  onRunOutcome?: (run: AgentRun) => void;
  /** a question or permission opened in an app chat (→ feed "chat waiting") */
  onWaiting?: (chatId: string, pending: PendingRequest) => void;
  /** the runs of Esegui (run/runner.ts list): a Yes on «hai eseguito?» and a user step with a command are read against
   *  them (#371, #372); absent = no run is ever seen */
  runs?: (chatId?: string) => readonly RunInfo[];
  /** a turn ended with nothing pending: the chat is idle again (→ feed "chat done") */
  onDone?: (chatId: string) => void;
  /** the CLI died in the middle of a turn, with an error and no result (→ feed "chat finita con errore") */
  onCrash?: (chatId: string, error: string) => void;
  /** Cursor's reasoning fallback and fast for a chat of this role (its card's fast), read at each session start;
   *  roleId undefined = a chat with no role */
  acpModelConfig?: (roleId: string | undefined) => { reasoning: CursorReasoning | ''; fast: boolean } | null;
  /** min ms between two get_usage asks after turns (default 60 s) */
  usageEveryMs?: number;

  // ---- long chats (settings compactWindowTokens / contextHandoff / coldHandoffMin; the brain's mem.mjs) ----
  /** the auto-compact window of every Claude engine, read at each start (0 = the user's Claude settings decide) */
  compactWindowTokens?: () => number;
  /** the invisible continuation of cold chats (ADR 0031; default off here, wiring reads the setting) */
  coldHandoff?: () => boolean;
  /** Idle-only budget-based engine freshness; does not infer quality degradation. Default off. */
  freshSessions?: () => boolean;
  /** Host-owned preparation, before any delegated engine can start: it sees the child's policy narrowed by the contract's
   *  tool classes, to choose the folder itself or its own worktree. */
  prepareDelegation?: (parent: ChatSummary, req: NewChat, policy: AgentPolicy | null, continuationOf?: string, inherit?: boolean) => Promise<{ cwd: string; parentRunId: string | undefined; parentTaskVersion: number | undefined; notes?: string[]; isolated?: boolean; bind?: (childId: string) => void }>;
  /** a role chat's engine did not start (ADR 0361): whether its role's card now gives another engine (the engine is marked
   *  in trouble first); then the chat waits and moves there by itself, as for its credits */
  startFailed?: (chat: ChatSummary) => boolean;
  /** «Riprendi» and reuse follow the engines as they are now (ADR 0361): the engine and model the chat's role starts on,
   *  null = the one it has. Throws when nothing may start (every plan spent) */
  engineNow?: (chat: ChatSummary) => { harness: Harness; model: string | null; effort: Effort | null; route?: string } | null;
  /** A delegated child was made in `cwd`: the folder where the next child of the same repository will work (the
   *  worktree pool's next free slot, ADR 0227), so its warm engine waits there; null = `cwd` itself */
  nextDelegationCwd?: (cwd: string) => string | null;
  /** Why an archived chat may not reopen (worktree-pool.ts, ADR 0227: its worktree went to another child); null = it may */
  reopenBlocked?: (chat: ChatSummary) => string | null;
  /** Unabridged authoritative workflow state, including decisions and unanswered context. Empty = no linked
   *  workflow; null or an exception = unsafe to continue, so retain the current engine. */
  continuationContext?: (chatId: string) => string | null;
  /** «Orchestrators corte» (ADR 0051): an Orchestrator with a context from an earlier day compacts it once on a new day (default off
   *  here, wiring reads the setting orchestratorDayCompact) */
  orchestratorDayCompact?: () => boolean;
  /** ms after the last call before an idle long chat writes its cold note (default 50 min) */
  coldIdleMs?: () => number;
  /** tests: how long an engine started while the user typed waits for a message (default PREWARM_UNUSED_MS) */
  prewarmUnusedMs?: number;
  /** how long the prompt cache lives after its last use (default 55 min; tests shorten it) */
  cacheTtlMs?: number;
  /** ms between two checks of the cold chats (default 60 s; 0 = no timer, tests call coldTick) */
  coldEveryMs?: number;
  /** ms between two checks for stale agent runs (default 10 min; 0 = no timer, tests call staleRuns) */
  runEveryMs?: number;
  /** absolute path of the brain's mem.mjs, when it has one: the hand-off request asks to update the now.md line too */
  memTool?: () => string | null;
  /** writes one «fatto» line to the brain's journal (#375): a role's first agent_report done or partial of an assignment.
   *  Its failure never fails the report (logged). Absent = nothing written. */
  journalFatto?: (entry: { role: string; title: string; summary: string; outcome: 'done' | 'partial' }) => Promise<void>;
  /** the brain folder: a brain-write role (no edit) may edit only inside it (agents/role-gate.ts) */
  brainRoot?: () => string | null;
  /** how long a chat may take to write its hand-off before the app builds one itself (default 5 min) */
  handoffTimeoutMs?: number;
  /** Code Mode (ADR 0331): whether this role's card has it on (read at each engine start); roleId undefined = a chat
   *  with no role (off); absent = off */
  codeMode?: (roleId: string | undefined) => boolean;
  /** the Orchestrator's topics (ADR 0369): each of the user's messages gets one, the chats' news and results theirs,
   *  and an ACP Orchestrator rolls into a fresh session seeded with the per-topic brief. Absent = no topics, no rollover */
  topics?: OrchestratorTopicService;
  /** the essentials of the user's me.md and now.md for the per-topic brief (agents/orchestrator-brief.ts brainEssentials) */
  orchestratorEssentials?: () => string;
  /** the rollover thresholds of an engine kind (tests); absent = ROLLOVER_POLICY (chats/orchestrator-rollover.ts) */
  rolloverPolicy?: (kind: string) => RolloverPolicy | null;
  /** the brain's product PreToolUse guard (rules/runtime.ts) for a run_code internal call: the reason it refuses it,
   *  null = no say. Absent = no product brain. */
  productGuard?: (call: { chatId: string; sessionId: string; tool: string; input: unknown }) => string | null;
}

export interface HandoffOptions {
  reason?: 'manual' | 'threshold' | 'finished' | 'continue' | 'cold';
  /** false = never start a stopped engine for it (its engine cannot run now, or the old engine has no credit): a token-free note instead */
  allowStart?: boolean;
  /** false = never ask the chat, even a running one: always the token-free note (the automatic closing of finished
   *  chats, owner 2026-10-11: no turn and no tokens at close) */
  ask?: boolean;
}

export interface TurnEndInfo {
  chatId: string;
  sessionId: string | null;
  harness: Harness;
  model: string | null;
  effort: Effort | null;
  /** only on the first turn of the job (the brain stores its length and kind, never the text) */
  firstPrompt?: string;
  costUsd: number;
  durationMs: number;
  /** when this turn started (the credit rule: a turn that started after a limit error proves the plan works, ADR 0354) */
  startedAt?: number;
  turns: number;
  isError: boolean;
  /** the assistant's texts of this turn, joined (reply rules: chats/reply-rules.ts) */
  reply?: string;
  /** a message from the paired phone started or joined this turn (the phone bridge sends the reply back) */
  fromPhone?: boolean;
  /** This turn already has a host-authored canonical outcome delivered to the phone. */
  outcomeDelivery?: boolean;
  /** the engine's error notices of this turn, joined (never the assistant's prose) */
  errorText?: string;
}

export interface Rec {
  s: ChatSummary;
  createdAt: number;
  /** Result receipts bind delayed engine accounting to the run that produced them. */
  turnAccounting?: { seen: Set<string>; pending: (AgentRun | null)[] };
  /** Latest waiting hints or explicit final report. Only agent_report/run-report set final and may complete
   *  the assignment at a clean turn end (#86, ADR 0084); never persisted. */
  report?: { text: string; at: number; final?: true; blocked?: boolean };
  /** a delegated child asked its parent (agent_ask_parent) and its question is still open (manager-ladder.ts): its turn ending
   *  without agent_report waits for the answer, it does not owe the report yet (#152) */
  askedParentAt?: number;
  /** the chats whose assignment to this one was refused because it was busy (manager-work.ts assignRefused): told when it
   *  goes idle, so a parent never stops with that next step undone. In memory only. */
  assignWaiters?: Set<string>;
  /** the retry of notifyAssignWaiters while the chat is still busy after an idle */
  assignWaitTimer?: ReturnType<typeof setTimeout>;
  /** a delegated child was told once that its turn ended without agent_report (#152): the next such end closes it */
  reportNudged?: boolean;
  /** its last answer's JSON was tried as an agent_report already (ADR 0356): once per assignment */
  textReportTried?: string;
  /** the run whose done-criteria the engine was already given (taskHint, #170) */
  criteriaTold?: string;
  /** a root chat's agent_report for its current assignment (reportRoot): one per assignment */
  rootReportAt?: number;
  /** its report's userAction is asked in the Orchestrator (#358): that request's id, until the user answers */
  userActionAsk?: string;
  /** its report's user step is a plain note in the Orchestrator (ADR 0269): when it was shown, until the work resumes */
  userStepAt?: number;
  /** the brain's permissions.json error already shown in this chat (ADR 0254): once per error */
  policyWarned?: string;
  /** a brain rule refused a request of an ACP engine in this turn (ADR 0254): told after the turn if it stopped there */
  refusalNote?: { rule: string; message: string; at: number; key: string };
  /** the refusals already told after a turn (rule:run): once each, never a loop */
  refusalTold?: Set<string>;
  /** a root chat's result held until its turn ends (reportRoot, #123): the report and the turn end are one news */
  userTaskEvents?: UserTaskEvents;
  heldResult?: { local?: boolean; note: CleanReportNote; message: string; quiet: boolean; userWaits: boolean };
  /** a root chat the Orchestrator opened or assigned in a turn the user's own message started: the user waits for its
   *  answer, so its clean result shows as the app's notice in the Orchestrator's chat (#123); never persisted */
  userWaits?: boolean;
  /** the Orchestrator: its current (or last) turn was started by the user's own message, not by app news or mail */
  turnFromUser?: boolean;
  /** the Orchestrator: for each message sent into its running turn, in order, whether it was the user's own (ADR 0368):
   *  one the engine runs as the next turn makes that turn his or the app's; cleared when the engine goes idle */
  queuedTurns?: boolean[];
  /** the Orchestrator: a message from the paired phone started or joined its current turn (the reply goes back to it) */
  turnFromPhone?: boolean;
  /** the Orchestrator (ADR 0369): the topic of its current or last turn (the user's message, a chat's news); its replies
   *  take it. Never persisted: after a restart the transcript's marks give each message its topic again */
  turnTopic?: string;
  /** the Orchestrator (ADR 0369): the lightest model moved the user's message before its item was added (the rollover
   *  and the engine's start come in between): the item takes this topic when it appears */
  topicMove?: { itemId: string; topic: string };
  /** the Orchestrator's session as the rollover rule reads it (orchestrator-rollover.ts): the user's messages into it,
   *  and the context it reported after its first turn (its baseline); fresh = started by a rollover. Never persisted:
   *  after a restart the session's size is all the app knows */
  rollTurns?: RollTurns;
  turnOutcomeDelivery?: boolean;
  /** the user's message being sent came from the paired phone (sendFromPhone): its text, so only that delivery is marked
   *  📱 and takes the phone reply line; voice = a transcribed voice note */
  phoneNext?: { text: string; voice: boolean };
  /** the Orchestrator only: the user's last message typed to it (PC, never the phone): his words app_resolve_question
   *  `words` must come from (shared/answer-in-words.ts, ADR 0274) */
  userSaid?: { text: string; at: number };
  /** what the user has on screen (ADR 0276): the place his next message was sent from, and the last one the Orchestrator was told */
  whereNow?: string;
  whereTold?: string;
  /** the requests being answered from the phone right now: their pending:resolved says by 'phone' (one per request:
   *  a PC answer finishing first must not erase a phone one still in delivery) */
  answeringFromPhone?: Set<string>;
  /** the app completed its assignment from that report: a new message from its Orchestrator assigns it again */
  autoCompleted?: boolean;
  agentInstructions?: string;
  agentAssets?: { pluginDir: string; skillRoot: string };
  /** ADR 0103: the files before each recent turn (checkpoints.ts), newest last; its repository's top folder (null = not
   *  a git work tree: no checkpoints); a note for the next message after the user undid a turn */
  checkpoints?: Checkpoint[];
  /** the turn going on now has its own checkpoint (auto-permit lets edits and commands through only then) */
  turnCheckpoint?: boolean;
  /** the open turn's edit-tool paths and whether a command that may write ran (receipts without a checkpoint, ADR 0186) */
  receiptTurn?: { files: string[]; mayWrite: boolean };
  /** the session whose first API call was counted already (context-stats.ts cache) */
  cacheSession?: string;
  gitRoot?: string | null;
  /** child results a quit held back (shutdown), sent after the next start (resumeInterrupted) */
  heldResults?: HeldChildResult[];
  /** the end-of-turn record of the last checkpoint, while git writes it (recordTurnEnd) */
  afterPending?: Promise<void> | undefined;
  /** ADR 0228: the turn's checkpoint while git records it (it may run alongside the turn); its sequence number, so a late
   *  snapshot never marks a newer turn as undoable */
  checkpointPending?: Promise<void> | undefined;
  checkpointSeq?: number;
  /** the run's receipts (ADR 0130): tool rows already noted, the checkpoint whose turn files are in, a turn's files
   *  still being read (the verdict waits for them) */
  receiptRows?: Set<string>;
  receiptCp?: Checkpoint;
  /** the files' tree at the end of the last turn read for the receipts: a follow-up turn under the same checkpoint (a
   *  message queued mid-turn takes none) changed what differs from it (ADR 0282) */
  receiptTree?: string;
  /** the turn now running began the moment the one before it ended (a message queued mid-turn): only then is the
   *  difference from that end its own files */
  turnChained?: boolean;
  /** the receipts' reads of the turns' files, one after the other */
  receiptChain?: Promise<void>;
  /** the engine session the last message went to: a booting engine that got none has no turn in flight */
  sentTo?: unknown;
  undoNote?: string;
  /** the roles this chat's role may launch (resolved at creation; absent = unknown, e.g. a chat saved before) */
  launches?: string[];
  /** the skills its launch gave it (role defaults, linked and the launch's own): the role gate allows only these */
  skills?: string[];
  /** the agent's tool policy and permission ceiling, set at start like its instructions (A2); a new assignment takes
   *  its card as it is now, never wider than its parent's (ADR 0352, ChatManager.adoptCard) */
  policy?: AgentPolicy | null;
  /** the in-process PreToolUse hook its engine got at start (Claude: the Orchestrator's budget, a role's sub-agent
   *  gate): run_code's internal calls pass it too (decideFor, ADR 0331) */
  preToolUse?: PreToolHook | null;
  /** Code Mode (ADR 0331) as it was when its engine started: run_code shown, the native tools hidden on Claude */
  codeMode?: boolean;
  /** a delegated chat's ancestors' catalog roles (parent first), frozen at its creation and persisted: its managed MCP
   *  access stays bounded by them after the parent closes or is pruned (ADR 0086) */
  mcpAncestors?: (string | null)[];
  /** the agent's "Contesto massimo" (tokens): the compaction window of its engine instead of the user's setting (#80) */
  maxContext?: number;
  /** the session whose context holds the role text and that text's hash (persisted): sent once per context, again only
   *  in a new session, after a compaction or when the role text changed */
  rolePrimed?: { session: string; sig: string } | undefined;
  /** the reply language this chat was last told (persisted, ADR 0120): a change goes in one line on its next turn */
  replyLang?: Lang;
  /** «Modalità notte» (ADR 0191): the session that was told the user is away ('' = told, session not known yet) */
  awayTold?: string;
  /** the user's message being sent was said in the voice conversation (ADR 0152): its text, so only that delivery takes
   *  the spoken-reply line; voiceTold = the session whose context already has the rules */
  voiceText?: string;
  voiceTold?: string;
  /** the role text was compared with rolePrimed since the engine started */
  roleChecked?: boolean;
  /** this engine session's facts about the chat's required tools (chats/tool-check.ts, ADR 0356); never persisted */
  toolSession?: ToolSession;
  /** how many times the session was reloaded for missing tools (one at most, then the fallback command) */
  toolReloads?: number;
  children?: AgentChildrenReducer;
  deliveryHolds?: number;
  activityRevision?: number;
  autoActivityAt?: number;
  autoClosing?: boolean;
  autoEnding?: boolean;
  /** last start or message: an idle engine is released this long after it (releaseIdle) */
  activeAt?: number;
  /** last transcript item: a delegated child's stall check (agents/delegation.ts stalledMin) */
  eventAt?: number;
  /** its engine is ending because it sat idle: the chat stays 'idle', the next message waits for it, then resumes */
  releasing?: Promise<void> | undefined;
  /** permissionMode null = no choice: a Claude chat is launched in «default» and the app answers (launchMode, ADR 0290) */
  choice: { model: string | null; effort: Effort | null; permissionMode: PermissionMode | null };
  forkFrom?: string;
  worktree: boolean;
  /** the chat was created with "Worktree separato": its work is in a worktree the CLI made, not in cwd */
  inWorktree?: boolean;
  costTotalUsd: number;
  items: ChatItem[];
  pending: Map<string, PendingRequest>;
  /** the question the user last answered in his own words (shared/ask-once.ts, ADR 0327): asked again before the chat
   *  replied, worked or ended its turn, the app answers it (at most ASK_AGAIN_MAX times in a row) and no second row shows */
  wordsAnswer?: { asked: string; words: string; again: number; replied: number };
  /** the work chat's open question the Orchestrator asked as its own, and how many times it was told so (ADR 0327) */
  ownCopy?: { of: string; again: number };
  /** the same question asked again while its first copy is open, by that copy's id: never shown, it takes the first's answer (#379) */
  twins?: Map<string, Omit<PendingRequest, 'chatId'>[]>;
  session: HarnessSession | null;
  /** the "/" commands its engine reported (in memory: a new engine reports them again) */
  commands?: ChatCommand[];
  /** engines ended while the chat went on (model or Orchestrator change, continued): their tools are reaped at the real close */
  kept?: HarnessSession[];
  historyLoaded: boolean;
  /** a job not started yet (a chat created in this run): its first send gets the first prompt */
  jobNew: boolean;
  firstPrompt: string | null;
  /** the linked chat of a new task, until it is assigned: what it goes on from (assignElsewhere) */
  taskContext?: string;
  /** a turn ran since the last onDone */
  turnSinceDone: boolean;
  /** a resumed session still opening (sends wait for it) */
  opening?: Promise<void> | undefined;
  /** its cold start holds a slot of the admission queue (ADR 0222): called at the engine's first answer, a question, or its exit */
  coldDone?: (() => void) | undefined;
  /** the session replaying its past (SessionPatch.replaying): its items do not end the cold start; a later session is
   *  never held by it (one that exited mid-replay never sent replaying: false) */
  replaying?: HarnessSession | undefined;
  /** an archive closing the session (a send waits for it, then reopens the chat on a new session) */
  archiving?: Promise<void> | undefined;
  /** the user's close (✕) of this chat or of an ancestor started: set before its first await, so a late report, mail
   *  or child result never reopens it while its engine is still closing; cleared only by a reopen (persisted as
   *  closedBy 'user' once closed). Never persisted. */
  userClosing?: true;
  /** a turn is running (persisted): set when the CLI reports running/waiting, cleared by its result, a CLI exit
   *  while the app runs, or an archive; still set after a quit or crash = resume it on the next start */
  working?: boolean;
  /** its engine ended with an error or mid-turn (persisted): not finished, never closed by itself; cleared by a result */
  unfinished?: boolean;
  /** its engine already crashed once in this turn and was restarted by the app (ADR 0238): a second crash stays an
   *  error for the user or its parent; cleared by a result */
  crashResumed?: boolean;
  /** the last result saved before a restart (ADR 0134): read by the auto-close only, the summary starts without one */
  savedResult?: { at: number; isError: boolean; interrupted?: boolean };
  /** close the session when this turn ends, so the next message reopens it (Cursor: the new --model; a former Orchestrator:
   *  without the app-control tools) */
  reopen?: boolean;
  /** the end of the last real turn (not a hand-off turn): a hand-off older than this is stale */
  lastTurnAt: number;
  /** a hand-off turn in flight: the assistant texts it produced, and who waits for them; quiet = a cold note (ADR
   *  0031): its items stay out of the tile */
  handoffTurn?: { texts: Map<string, string>; done: (text: string | null) => void; quiet?: boolean } | undefined;
  /** the saved hand-off is a cold note written at this time (persisted): a message after the cache expired goes on
   *  in a fresh session from it */
  coldNoteAt?: number | undefined;
  /** Previous session's archived note must reach the new engine before this marker is cleared (persisted). */
  continuationPending?: string | undefined;
  /** Deduplicates diagnostic deferrals for one session and reason; not an inferred quality score. */
  freshDeferred?: string | undefined;
  /** How many times this engine session compacted its context (handoff.ts FRESH_AFTER_COMPACTIONS, ADR 0371 point 6);
   *  a new session counts from zero. In memory: after a restart the count starts again. */
  compactions?: { session: string; n: number } | undefined;
  /** Exact request scope and user decisions, private to this chat; never shared through user-event tools. */
  continuationDecisions?: string | undefined;
  intakeKey?: string;
  intakePanelId?: string;
  /** A text note cannot preserve an evicted history item or an image input; persist this conservative blocker. */
  continuityUnsafe?: true;
  /** Only this newly assigned run may cross a previously checked idle boundary before its first submission. */
  freshAssignmentRun?: string | undefined;
  /** the lastTurnAt the cold note was asked for (once per idle stretch, even when it failed) */
  coldAskedFor?: number | undefined;
  /** when the context in force began: the first real turn since the session start or the last compaction (persisted) */
  ctxSince?: number | undefined;
  /** the Rome day an Orchestrator was last asked for its day compaction (once a day, even when it failed) */
  dayCompactOn?: string | undefined;
  /** the sessions before its cold continuations, oldest first (persisted; their transcripts show folded above) */
  pastSessions?: PastSession[];
  /** a cold continuation switching sessions: a second message waits for it */
  switching?: Promise<ColdStep | null> | undefined;
  /** archived by the auto-close while it waited for its cold note: its engine ends once the note is written */
  closeAfterCold?: boolean;
  /** the next API calls count as "after" a continuation or a compaction (ADR 0031 counters) */
  after?: { kind: 'continuation' | 'compaction'; left: number } | undefined;
  /** the last hand-off turn ended in an error or was stopped by the user: a "Riprendi" waiting on it is cancelled */
  handoffStopped?: boolean;
  /** request ids its agent run already counted (a request the engine reports again is one request) */
  runSeen?: Set<string>;
  /** the last time nothing waited on the user any more: a run's stale clock pauses while a request is open */
  idleSince?: number;
  /** open "Comando da eseguire" requests (run/asks.ts keeps them, not r.pending): they pause the stale clock too */
  commandsOpen?: Set<string>;
  /** since when the chat runs a turn of its open agent run (its execution time; not persisted: a quit cuts the turn) */
  runningSince?: number;
  /** when the current turn started running: a run ended during it (completed by its Orchestrator) still takes its report */
  turnAt?: number;
  /** its run (this id) was pruned into the rollups: counted there only (the mirror stays in chats.json) */
  runPruned?: string;
}

/** A cold switch in flight (coldSwitch → ensureSession → coldDone / coldUndo): the note, the old session, what to restore. */
export interface ColdStep {
  h: HandoffInfo; old: string | null; at: number; idleMin: number; notePath: string;
  prev: { forkFrom: Rec['forkFrom']; costTotalUsd: Rec['costTotalUsd']; contextTokens: number | undefined; contextMaxTokens: number | undefined; coldNoteAt: number | undefined; after: Rec['after']; ctxSince: Rec['ctxSince'] };
}
/** An Orchestrator's rollover into a fresh session (ADR 0369, manager-topics.ts): why, the session it left, the brief's
 *  note, and what to put back when the new engine does not start. */
export interface RolloverStep {
  reason: 'budget' | 'topic'; old: string | null; at: number; contextTokens: number; notePath: string;
  prev: { sessionId: string | null; contextTokens: number | undefined; contextMaxTokens: number | undefined; costTotalUsd: Rec['costTotalUsd']; ctxSince: Rec['ctxSince']; after: Rec['after']; rolePrimed: Rec['rolePrimed']; rollTurns: RollTurns | undefined };
  /** the chat's hand-off note file before the brief overwrote it (handoffs/<id>.md, as it was on disk, even one the app
   *  cannot parse), put back by the undo; null = there was none */
  prevNote: string | null;
}
/** An Orchestrator session as the rollover rule reads it (Rec.rollTurns). */
export interface RollTurns { session: string | null | undefined; turns: number; base?: number; fresh: boolean }
/** what a root chat's clean result tells the Orchestrator (onCleanReport) */
export interface CleanReportNote { chatId: string; title: string; role: string; summary: string; at: number }
/** One message the user typed in a work chat (userWrote): what the Orchestrator and the parent learn. */
export interface UserWroteNote { eventId: string; seq: number; chatId: string; title: string; role: string | null; parentId: string | null; parentTitle: string | null; at: number; text: string }

/** What a chat that goes on from another one inherits at its creation (ChatManager.create; continueChat, ADR 0356). */
export interface Inherited { launchContext?: AgentContextSnapshot; tier?: ModelTier; owner: AgentOwnerSnapshot; instructions: string; policy?: AgentPolicy | null; assets?: { pluginDir: string; skillRoot: string }; skills?: string[]; maxContext?: number; launches?: string[] }
/** ChatManager.create's options. runStartedBy and work: a continued chat's run keeps who started the work and its state
 *  (ADR 0356: a Strategist the Orchestrator started stays the Orchestrator's work after an engine change). */
export interface CreateOpts {
  /** a continuation of an app job that owes its report (ADR 0356) */
  reportExpected?: boolean; engineWhy?: string; /** the linked chat of a new task (assignElsewhere): its run is the old chat's, the assignment starts the next */ noRun?: boolean; boundByOrchestrator?: boolean; intake?: IntakeSource; resumePlan?: StrategyPlan; planId?: string; continuation?: boolean; continuationOf?: string; sameWorktree?: boolean; runStartedBy?: 'user' | 'orchestrator' | 'parent' | 'app'; work?: NonNullable<ChatSummary['work']> }

/** «Riprendi» and the linked chats (manager-continuity.ts continueChat). allowStart false: the old engine is not started
 *  for its note; ask false: the app writes the note; sameWorktree: the successor takes the same worktree, uncommitted
 *  changes included (a credit move, ADR 0354); on: the engine and model it goes on with (ADR 0346, 0352); assignment: a new
 *  task's goal and criteria (ADR 0352); cwd and place: its folder and how (ADR 0362; absent = the last folder); task: the
 *  linked chat gets a new assignment (assignElsewhere) and starts with it; firstPrompt: it never started, so it begins with
 *  its own first message */
export interface ContinueOptions {
  allowStart?: boolean; promptPrefix?: string; ask?: false; sameWorktree?: true;
  on?: { harness: Harness; model: string | null; effort: Effort | null; route?: string };
  assignment?: { goal: string; doneWhen: string[] };
  cwd?: string; place?: 'here' | 'copy'; task?: true; firstPrompt?: string;
}
