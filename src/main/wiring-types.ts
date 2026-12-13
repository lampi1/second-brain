// What wiring.ts (and the demo's demo-wiring.ts) is given and returns: Ctx, the start's window, emitter and userData,
// and Wired, every service the app runs on, read by index.ts and its IPC handler groups (src/main/ipc-handlers).
import type { BrowserWindow } from 'electron';
import type { SkillLibrary } from './skills/library';
import type { SkillLessons } from './skills/lessons';
import type { LearningReviewService } from './brainmodel/learning-review';
import type { CliStatus, Harness } from '../shared/contract';
import type { AgentCatalogService } from './agents/catalog';
import type { RunFeedback } from './agents/run-feedback';
import type { createAgentPacks } from './agents/pack/wiring';
import type { SetupService } from './agents/setup';
import type { AutoCloseService } from './chats/auto-close';
import type { WorktreePool } from './agents/worktree-pool';
import type { LifecycleApi } from './agents/lifecycle-api';
import type { MorningService } from './morning/service';
import type { DailyOpeningService } from './daily-opening/service';
import type { MemoryService } from './rules/memory-service';
import type { EnginesApi } from './engines/service';
import type { ModelLists } from './engines/model-lists';
import type { RecordingStore } from './recordings/store';
import type { LearnService } from './learn/service';
import type { NewsService } from './news/service';
import type { ActivitiesService } from './activities/service';
import type { Plans } from './plans/service';
import type { Emitter } from './ipc';
import type { BrainService, BrowserService, ChatService, SkillsApi, TasksApi } from './services';
import type { BrainModelService } from './brainmodel/service';
import type { ResearchService } from './brainmodel/research';
import type { McpServer, McpTool } from './mcp/server';
import type { Workflows } from './workflows/service';
import type { McpServersService } from './mcp-servers/service';
import type { CommandRunner } from './run/runner';
import type { CommandAsks } from './run/asks';
import type { PendingConfig } from './appctl/pending-config';
import type { OrchestratorWake } from './chats/orchestrator-wake';
import type { HeldNewsHub } from './chats/held-news';
import type { AppSourceService } from './update/source';
import type { AnswerLaterStore } from './later';
import type { OneShotService } from './agents/oneshot';
import type { AgentRunStore } from './agents/runs';
import type { HybridSearch } from './search/hybrid/service';
import type { UserCorrectionStore } from './brain/user-corrections';
import type { BrainQueries } from './brain/queries';
import type { DailyQuipsService } from './quips/daily';
import type { PhonePort } from '../shared/contract/phone';

export interface Ctx { emitter: Emitter; window: () => BrowserWindow | null; userData: string }
export interface Wired {
  /** «Riprova ora» on the limits panel (ADR 0354): reads the pool again; if still stopped by an error, one chat tries */
  creditRetry?: (pool: string) => Promise<{ state: string; why: string; until: number | null }>;
  /** the verdicts on role runs (a parent's, a Sentinel review's, the receipts') and the user's Annulla on a change the app applied */
  runFeedback?: RunFeedback;
  /** the agents' "Da approvare" queue: read at /api/agents/lifecycle, decided only through agents:lifecycleDecide */
  agentLifecycle?: LifecycleApi;
  oneShot?: OneShotService;
  agentRuns?: AgentRunStore;
  memoryReview?: MemoryService;
  learningReview?: LearningReviewService;
  /** the brain's saved queries (ADR 0124; in their skill's assets/queries/ since ADR 0263), queries:* IPC */
  queries?: BrainQueries;
  /** the hybrid brain search (SPEC 23); absent in the demo (Ctrl+K then uses its own index) */
  hybrid?: HybridSearch;
  /** the user's corrections counted at chat:send (ADR 0197); absent in the demo */
  userCorrections?: UserCorrectionStore;
  workflows?: Workflows;
  updateChats?: { problem: () => string | null; checkpoint: () => void };
  autoClose: AutoCloseService;
  /** the writing delegations' reused worktrees and their cleanup (ADR 0227); the demo's knows no repository */
  worktreePool: WorktreePool;
  agents: AgentCatalogService;
  agentPacks: ReturnType<typeof createAgentPacks>;
  /** the Brain pages and their maintenance jobs (ADR 0077) */
  brainModel: BrainModelService;
  /** the maintenance with research (ADR 0132): maintenance:* IPC, the Proposte deck's 'research' source */
  research?: ResearchService;
  /** the morning block ("Mentre eri via", ADR 0102); absent = the channel answers "nothing to show" */
  morning?: MorningService;
  /** the daily opening card (ADR 0386, #503); absent = unconfigured */
  dailyOpening?: DailyOpeningService;
  setup: SetupService;
  chats: ChatService; browser: BrowserService; brain: BrainService; tasks: TasksApi;
  /** the call recordings on disk (ADR 0154, recordings/store.ts): main/index.ts records and transcribes, app_recordings reads */
  recordings: RecordingStore;
  /** Impara (ADR 0185, learn/service.ts): the user's lessons; absent = the impara:* channels say it is not available */
  learn?: LearnService;
  /** the plans (ADR 0342, plans/service.ts): one per Strategist job or idea; absent = the plans:* channels say so */
  plans?: Plans;
  /** Impara «News» (ADR 0265, news/service.ts): the AI newspaper; absent = the news:* channels say it is not available */
  news?: NewsService;
  /** «Attività pianificate» (ADR 0374, activities/service.ts); absent = the page's channels keep their placeholder answers */
  activities?: ActivitiesService;
  /** the engines of the brain, which definitions the user turned on, the API keys (ADR 0046) */
  engines: EnginesApi;
  /** the engines' live model lists (ADR 0256, engines/model-lists.ts); absent (demo) = 'models:refresh' answers nothing */
  modelLists?: Pick<ModelLists, 'refresh'>;
  /** the chat folders' git branches ('chat:branches'); absent = read from disk (chats/branch.ts) */
  branches?: (cwds: unknown) => Record<string, string | null>;
  /** "Skill e agenti" (ADR 0018) */
  skills: SkillsApi;
  /** the skill library (ADR 0241): the Memoria «Skill» tab and the Orchestrator's skill tools */
  skillLibrary: SkillLibrary;
  /** what roles learn, as lessons for skills decided in Proposte (#365) */
  skillLessons: SkillLessons;
  /** The local MCP server: browser routes, /mcp/app (app control). */
  mcp: McpServer;
  /** more tools on every chat's own endpoint, added after the services are made (index.ts: artifact_save, ADR 0328);
   *  absent in the demo, which has no chat endpoints */
  addChatTools?: (tools: McpTool[]) => void;
  /** the MCP servers the user added in Settings → Connettori, given to each chat by role (ADR 0086) */
  mcpServers?: McpServersService;
  /** code blocks run by the user's click ("Esegui"), output streamed back (run:updated) */
  runner: CommandRunner;
  /** shell blocks a chat left for the user, as open requests ("Comando da eseguire", run/asks.ts) */
  asks: CommandAsks;
  /** configuration changes the app holds for the user (ADR 0361) */
  pendingConfig?: PendingConfig;
  /** the words of the last brief a chat put on its question (genui/artifacts.ts) */
  briefYes?: (chatId: string, requestId: string) => string;
  /** "Eventi all'Orchestrator": work chats' news wakes the Orchestrator (chats/orchestrator-wake.ts) */
  wake: OrchestratorWake;
  /** "N novità in attesa" (#88): what the delivery rule holds back for the Orchestrators (chats/held-news.ts) */
  heldNews?: HeldNewsHub;
  /** Explicit "Aggiornami" catch-up (Opzione 1): flushes held wake buffer + ticks mail + sends catch-up prompt. */
  catchUpOrchestrator?: () => Promise<{ chatId: string; flushed: number }>;
  /** the little people's lines of the day (main/quips/daily.ts, ADR 0305) */
  quips?: DailyQuipsService;
  /** "Aggiorna" from GitHub (Settings → Aggiornamenti), app_update_code, the restart notice (ADR 0074, 0075) */
  source: AppSourceService;
  /** "Rispondi dopo" (main/later.ts, ADR 0035) */
  later: AnswerLaterStore;
  /** what the Telegram phone bridge may see and decide in the chats (chats/phone-port.ts, ADR 0219); none in the demo */
  phonePort?: PhonePort;
  cli(): Record<Harness, CliStatus> | null;
  shutdown(): Promise<void>;
  /** synchronous: kills every child process tree now (app quit, belt and braces after shutdown) */
  killNow(): void;
}
