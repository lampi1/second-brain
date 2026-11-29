// Builds the services and connects them: chats get their own browser MCP endpoint, app-chat events reach the live feed,
// the app-control tools are mounted on the same local MCP server. Used by index.ts (one call at start).
// SB_DEMO=1 swaps in the demo services (demo-wiring.ts: fake chats, brain and browser tabs; SB_DEMO_FREEZE=1 = deterministic).
// The types (Ctx, Wired) are in wiring-types.ts, the steps shared with the demo in wiring-shared.ts and two
// a self-contained builder (Impara) in wiring-builders.ts; this file re-exports what others import.
import { installToolCli } from './chats/tool-cli';
import { app, powerMonitor, powerSaveBlocker, safeStorage, shell } from 'electron';
import os from 'node:os';
import { LearningReviewService } from './brainmodel/learning-review';
import { replayExecutor } from './brainmodel/replay-executor';
import type { ChatSummary, CliStatus, EventMap, Harness, SettingChange } from '../shared/contract';
import { engineStatuses } from './cli';
import { engineReadiness } from './engines/readiness';
import { engineInfos, engineOf, enginePathsFromEnv, engines as engineList, priceEnginesOf } from './engines/registry';
import { ModelLists } from './engines/model-lists';
import { cliListText, cliProbe, fetchJson } from './engines/model-probe';
import { attachWatchedAsks } from './agents/watched-asks';
import { RunFeedback } from './agents/run-feedback';
import { qualifiedSkillsLine, runtimePluginName } from './agents/role-gate';
import { createAgentPacks } from './agents/pack/wiring';
import { chatLearnTool } from './agents/pack/learning';
import { estimateTask, SimilarIndex } from './agents/task-estimate';
import { estimateRecords } from './activity/records';
import { logEvent } from './activity/journal';
import { reviewPack } from './agents/review-pack';
import { estimateLine } from '../shared/task-estimate';
import { alreadyRunningText, rerunText } from '../shared/command-dupes';
import { agentCatalogTool, roleCatalogBrief } from './agents/discovery';
import { SetupService } from './agents/setup';
import { uiLang } from './locale';
import { AutoCloseService, autoCloseNow } from './chats/auto-close';
import { readLocal, writeLocal } from './agents/local-store';
import { mountLifecycleApi } from './agents/lifecycle-api';
import { maintenanceEvent, proposalEvent } from './brain/announce';
import { MorningService } from './morning/service';
import { createAgentLoop } from './agents/loop';
import { delegationTools } from './agents/delegation';
import { limitSignal } from './agents/credits';
import { creditLive } from './agents/credit-live';
import { inheritUserModel, routingFor } from './agents/catalog';
import { creditWaitWatch } from './agents/credit-wait';
import { EngineHealth } from './agents/engine-health';
import { engineNowOf, startElsewhere } from './agents/engine-now';
import { NoEngine } from './agents/catalog';
import { PendingConfig } from './appctl/pending-config';
import { changedDraft, roleReason } from './appctl/config';
import { tierModel } from './agents/model-tier';
import { markLegacyDone, migratedCards, readLegacy } from './agents/legacy-cards';
import { workDecisionTools } from './agents/work-decisions';
import { stepPresetOf, strategyTools } from './agents/strategy-tools';
import { strategistPlanTool } from './plans/tools';
import { askTools } from './chats/ask-tool';
import { portableId } from './agents/pack/flows';
import { memoryTools } from './rules/memory-tool';
import { launchExamples } from './agents/run-examples';
import { MemoryService } from './rules/memory-service';
import type { AgentRun } from '../shared/agents';
import { mountTextTool, TEXT_ENV } from './engines/text-mcp';
import { agentsMayOpen, engineOn, openRefusal } from './engines/policy';
import { checkedDelegation, currentRoleId } from '../shared/roles';
import { createEngines } from './engines/service';
import { safeStorageCipher } from './engines/secrets';
import { RecordingStore } from './recordings/store';
import { EngineSweeper } from './chats/sweep';
import { jobGuard } from './chats/jobguard';
import { readLeasedPids, setLeaseReader } from './chats/leased-procs';
import { ChatManager, workBehind } from './chats/manager';
import { OrchestratorTopicService } from './agents/orchestrator-topic-service';
import { OrchestratorTopicStore } from './agents/orchestrator-topic-store';
import { brainEssentials } from './agents/orchestrator-brief';
import type { BrainService, ChatService } from './services';
import { SkillsService } from './skills/service';
import { SkillLibrary } from './skills/library';
import { roleSkillName, SkillLessons } from './skills/lessons';
import { brainScript, ensureTools, isProduct } from './rules/tools';
import { appSkillsIn } from './agents/pack/shared-skills';
import { BrainModelService } from './brainmodel/service';
import { CONVERSATIONS_MAX, issuesUrlOf, ResearchService } from './brainmodel/research';
import { issueSnapshot } from './brainmodel/research-deep';
import { ghRun, openIssue } from './brainmodel/issue-open';
import { hiddenOpened, hiddenRun } from './window';
import { writeFatto } from './brain/journal-line';
import { saveAiIdea } from './brain/save-idea';
import { researchTools } from './brainmodel/research-tools';
import { createBrain } from './brain';
import { setLaunchRules } from './brain/adapters/domains';
import { setCodexAutonomyRoots } from './brain/adapters/codex-policy';
import { doneEvent } from './brain/live';
import { syncBeforeCreate } from './brain/sync';
import { agentStatsLine, knownOutcome, predictionLine } from './brain/routing';
import { runMetrics } from './agents/run-metrics';
import { listPrice, priceTableSource, registryModels, setPriceTable } from './chats/live-cost';
import { tokenPriceOf } from './agents/list-price';
import { createBrowserModule, mcpPortFromEnv } from './browser/service';
import { productGuard, wireCodeMode } from './code-mode/wire';
import { Workflows } from './workflows/service';
import { WorkDriver } from './workflows/driver';
import { WakeLater } from './chats/wake-later';
import { QuestionRelay } from './chats/relay';
import { RemoteQuestionPush } from './chats/remote-push';
import { CoordinationStore } from './coordination/store';
import { pruneAutoPermitsLater } from './coordination/prune';
import { AGENT_LABEL } from './appctl/tools';
import { readUi } from './appctl/guide';
import { ChatMail, mailTools } from './chats/mail';
import { brainClassifier } from './chats/orchestrator-delivery';
import { readOrchestratorMail } from './brain/brain-settings';
import { EndpointTokens } from './mcp/tokens';
import { McpServersService } from './mcp-servers/service';
import type { ChatMcpContext } from './mcp-servers/access';
import { createDemoServices } from './demo-wiring';
import { coldStartSlots, forcedSampler, OsLoadSampler } from './chats/admission';
import { ProductSync } from './sync';
import { startHealthLog } from './perf';
import fs from 'node:fs';
import { ProfileService } from './brain/profile';
import { attachHeldNews } from './chats/held-news';
import { ReplyRules } from './chats/reply-rules';
import { TaskService } from './tasks/service';
import { Quality } from './brain/quality';
import { fileURLToPath } from 'node:url';
import { askImageRoots, readAskImage } from './ask-image';
import { electronNode, runNode } from './brain/node';
import path from 'node:path';
import { templateRoot } from './rules/tools';
import { log, errText } from './log';
import { REQUEST_KINDS } from './later';
import { attachAway, AwayLog } from './chats/away-log';
import type { Artifacts} from './genui/artifacts';
import { showUiTool } from './genui/artifacts';
import { releaseId } from './release';
import { sharedDir } from './platform';
import { HeadlessRunner } from './compare/headless';
import { OneShotService } from './agents/oneshot';
import { DelegateWorktrees, GitSession, worktreeGit } from './agents/worktrees';
import { WorktreeHold } from './chats/worktree-hold';
import { WorktreePool } from './agents/worktree-pool';
import { within } from './agents/tool-policy';
import { worktreeLimits } from './brain/settings-schema';
import { stageDelegatedChanges, stageDelegatedChangesMany } from './agents/delegation-integration';
import { DEFAULT_CAP_USD, JudgeSampler, judgeSamplingOn, judgingEstimate, roleShares } from './agents/judge-sample';
import { COMPACT_WINDOW } from './brain/settings-schema';
import { setRecorder } from './chats/drift';
import { HybridSearch, workerFileNextTo } from './search/hybrid/service';
import { UserCorrectionStore } from './brain/user-corrections';
import { apiSearch, brainSearchTool } from './search/hybrid/tool';
import { BrainScripts, touchesScripts } from './brain/scripts';
import { BrainChangelog } from './brain/changelog';
import { BrainQuickEdit } from './brain/quick-edit-service';
import { brainGit, brainHooks, brainLint } from './brain/quick-edit-ports';
import { brainScriptsTool, chatScriptAddTool } from './brain/scripts-tools';
import { BrainQueries, touchesQueries } from './brain/queries';
import { brainQueriesTool, chatQueryAddTool } from './brain/queries-tools';
import { AutoScripts } from './brain/auto-scripts';
import { mountRecallTool, RECALL_ENV } from './search/hybrid/recall';
import { timersFor } from './timers';
import { DailyQuipsService } from './quips/daily';
// each poller under its own label (perf.ts «timer wiring/<label>»): a «main process blocked» line names the one that ran (ADR 0368)
const every = (label: string, callback: () => void, ms: number): NodeJS.Timeout => timersFor(`wiring/${label}`).setInterval(callback, ms);
const { clearInterval } = timersFor('wiring');

import { attachAppTools, createLater, commandRunner, attachCommandAsks, attachOrchestratorWake, attachRunResults, attachPlans, attachArtifacts, createAppSource, createAgentCatalog } from './wiring-shared';
import type { CommandRunner } from './run/runner';
import type { Ctx, Wired } from './wiring-types';
import { buildActivities, buildLearn, buildNews } from './wiring-builders';
import { createPhonePort, type PhoneCommands } from './chats/phone-port';
export { toMcp, attachAppTools, createLater, commandRunner, attachCommandAsks, attachOrchestratorWake, attachRunResults, attachArtifacts, createAppSource, createAgentCatalog } from './wiring-shared';
export type { Ctx, Wired } from './wiring-types';

export async function createServices(ctx: Ctx): Promise<Wired> {
  if (process.env.SB_DEMO === '1') return createDemoServices(ctx);
  let workflowsRef: Workflows | undefined;
  // the dev instance records the shapes real CLIs send (sanitized, a few per kind): fixtures for the contract tests (ADR 0055)
  setRecorder(!releaseId() && !process.env.SB_TEST ? path.join(ctx.userData, 'cli-records') : null);
  let cliCache: Record<Harness, CliStatus> | null = null;

  // the brain folder (bound below, once the brain exists) holds the credentials file of login hand-offs
  let brainRoot: () => string | null = () => null;
  const toolCliDir = installToolCli(ctx.userData);
  if (!toolCliDir) log.warn('chats', 'fallback tool command not written', { cause: 'userData/bin not writable', hint: 'chats have no sb-tool; check the folder permissions' });
  const { service: browser, mcp, addChatTools, setBrowserAccess, setChatToolFilter, setChatToolCompact, setChatToolNeeds, chatToolsFor } = await createBrowserModule({ emitter: ctx.emitter, window: ctx.window, userData: ctx.userData, port: mcpPortFromEnv(), brainRoot: () => brainRoot() });
  // the brain's chats.mjs poll leaves out the app's own chats (bound below, once the chat manager exists)
  let isOwn: (id: string) => boolean = () => false;
  // Retire the legacy global quiet flag before notifications start; postponement is request-local in the renderer.
  const later = createLater(ctx);
  later.set(false);
  // the brain's estimates run (and the sample judge it starts) gets the app's text endpoint on the user's API credits
  // (bound below, ADR 0052)
  let scriptEnv: () => Record<string, string> = () => ({});
  // the brain's scripts and changelog (ADR 0076), read from the brain folder once it is known (created first: the
  // brain's watcher reports their files)
  const brainChangelog = new BrainChangelog(() => brain.info().brainRoot);
  // they live in the skills' scripts/ and assets/queries/ (ADR 0263): the skill library (made below) says where the skills are
  const skillLibraryRef: { current: SkillLibrary | null } = { current: null };
  const skillPlaces = () => skillLibraryRef.current?.located() ?? [];
  const brainScripts = new BrainScripts(() => brain.info().brainRoot, brainChangelog, skillPlaces, () => brainModelRef.current?.log ?? null);
  let scriptsTimer: NodeJS.Timeout | null = null;
  // the saved queries (ADR 0124): their delete goes through the brain model's ChangeLog (created below)
  const brainQueries = new BrainQueries(() => brain.info().brainRoot, () => brainModelRef.current?.log ?? null, brainChangelog, skillPlaces);
  // a chat's own role skill (ruolo-<id>) when the brain has it: where its new scripts and queries go by default
  const roleSkillOf = (chatId: string): string | null => {
    const id = chats.list().find(c => c.id === chatId)?.agent?.id;
    const name = id ? roleSkillName(id) : null;
    return name && skillPlaces().some(p => p.name === name && p.origin === 'brain') ? name : null;
  };
  let queriesTimer: NodeJS.Timeout | null = null;
  const onScriptFile = (f: string) => {
    if (touchesQueries(f)) {
      if (queriesTimer) clearTimeout(queriesTimer);
      queriesTimer = setTimeout(() => { queriesTimer = null; ctx.emitter.emit('queries:changed', undefined); }, 500);
    }
    if (!touchesScripts(f)) return;
    brainScripts.invalidate();
    if (scriptsTimer) clearTimeout(scriptsTimer);
    scriptsTimer = setTimeout(() => { scriptsTimer = null; ctx.emitter.emit('scripts:changed', undefined); }, 500);
  };
  // the hybrid brain search (SPEC 23): its worker starts after the window (index.ts); a brain file change re-syncs it
  const hybrid = new HybridSearch({
    dir: path.join(ctx.userData, 'search'), brainRoot: () => brain.info().brainRoot, workerFile: workerFileNextTo(path.dirname(fileURLToPath(import.meta.url))),
    download: !process.env.SB_TEST, onStatus: st => ctx.emitter.emit('search:status', st),
  });
  const brain: BrainService = await createBrain({ emitter: ctx.emitter, window: ctx.window, userData: ctx.userData, skipChat: id => isOwn(id), held: e => later.get().on && REQUEST_KINDS.has(e.kind),
    scriptEnv: () => scriptEnv(), onFile: f => { hybrid.fileChanged(); onScriptFile(f); } });
  // the brain's scripts and changelog (ADR 0076): the Script and Changelog pages, brain_scripts for every chat, the
  // Orchestrator's write tools (attachAppTools below); a change on disk reloads both pages
  brain.serveApi('/api/scripts', () => brainScripts.list());
  brain.serveApi('/api/script', q => brainScripts.get(q.get('id') ?? ''));
  brain.serveApi('/api/changelog', () => brainChangelog.list());
  // undefined when the hybrid search fails: the brain's own server answers (substring search)
  brain.serveApi('/api/search', async q => {
    await memoryReview.retryInvalidations();
    return apiSearch((text, o) => hybrid.query(text, o), q).catch(() => undefined);
  });
  brain.serveApi('/api/themes', q => hybrid.themes(q.get('kind') === 'ideas' ? 'ideas' : 'errors'));
  // past errors similar to a prompt, for the brain's prompt hook in the chats the app starts (their env: RECALL_ENV)
  const recall = mountRecallTool(mcp, (text, k) => hybrid.recall(text, k), text => hybrid.detectCorrection(text));
  // the brain's rules each Claude / Codex chat gets at launch (ADR 0060): read at every start, so a switch or a new
  // brain folder counts from the next chat
  setCodexAutonomyRoots(() => brain.settings().codexAutonomyRoots ?? []);
  setLaunchRules(() => {
    const s = brain.settings();
    const root = brain.info().brainRoot;
    return { domains: root ? [{ name: 'brain', root }] : [], claude: s.launchRulesClaude === true, codex: s.launchRulesCodex !== false };
  });
  // the brain's engines are read before the chats restore: a chat on one of them can resume (ADR 0046)
  const engines = createEngines({ userData: ctx.userData, emitter: ctx.emitter, cipher: safeStorageCipher(safeStorage), brainRoot: () => brain.info().brainRoot, settings: brain });
  const textTool = mountTextTool(mcp, engines.text);
  // the cloud agents (ADR 0080) went with ADR 0201: the list of the ones started is erased at start (nothing once gone)
  try { fs.rmSync(path.join(ctx.userData, 'cloud-agents.json'), { force: true }); } catch (e) { log.warn('wiring', 'old cloud-agents.json not erased', { cause: errText(e) }); }
  // live turn costs and the Claude model list at the brain's per-model list prices (harness/models.json, else the
  // release template's), re-read at most every 30 s; set before the catalog reads its models (issue #96)
  setPriceTable(priceTableSource(() => brain.modelRegistry(), () => { try { return path.join(templateRoot(), 'harness', 'models.json'); } catch { return null; } }));
  // the room of each engine's plan (ADR 0347): the one credit rule over the usage panel's readings and the limit errors
  // the app saw (ADR 0354, agents/credit-live.ts); a change that may free a waiting chat runs its watch again
  const creditWaitRef: { current?: () => void } = {};
  // an engine whose chats just failed to start (ADR 0361): the next start passes it over for a while
  const engineHealth = new EngineHealth();
  ctx.emitter.tap((ch, payload) => { if (ch === 'chat:updated') engineHealth.observe(payload as ChatSummary); });
  const credits = creditLive({ file: path.join(ctx.userData, 'credits.json'), usage: brain, changed: () => creditWaitRef.current?.(),
    threshold: engine => brain.settings().engineThresholds?.[engine] ?? null });
  const agents = createAgentCatalog(ctx, brain, engines, () => ({ ...cliCache, ...engineReadiness() }), undefined, {
    room: (engine, model, asker, o) => credits.room(engine, model, asker, o),
    claim: (engine, model, owner) => credits.claim(engine, model, owner),
    engineTrouble: engine => engineHealth.trouble(engine),
    engineBlock: engine => openRefusal(brain.settings(), engine),
  });
  const engineNowDeps = { cardNow: agents.cardNow.bind(agents), ordered: (role: string) => agents.followsOrder(role) };
  const engineNow = (c: ChatSummary) => engineNowOf(c, engineNowDeps);
  /** A role's start, with the user told when no engine of its level can start or every one is spent (ADR 0361): never a
   *  silent refusal, nor a silent start on a spent plan. The same notice is shown once per quarter of an hour. */
  const spentTold = new Map<string, number>();
  const resolveStart: typeof agents.resolve = (req, o) => {
    const tell = (title: string, detail: string) => {
      if (Date.now() - (spentTold.get(detail) ?? 0) <= 15 * 60_000) return;
      spentTold.set(detail, Date.now());
      brain.publish([{ kind: 'engines-spent', title, detail }]);
    };
    try {
      const r = agents.resolve(req, o), p = r.presetChoice;
      if (p?.allOut && p.route) tell('Tutti i motori al limite: la chat aspetta', `${r.owner.name}: ${p.route}. Riparte da sola appena un motore torna libero; per partire prima collega un altro motore o cambia l’ordine (Impostazioni → Motori).`);
      return r;
    } catch (e) {
      if (e instanceof NoEngine) tell('Nessun motore disponibile: la chat non è partita', e.message);
      throw e;
    }
  };
  // the retired model Settings (tiers, Code Mode, the Orchestrator's models) onto the role cards, once (legacy-cards.ts)
  const legacy = readLegacy(ctx.userData);
  if (legacy) {
    try {
      const roles = agents.migrateLegacy(list => migratedCards(list, legacy, (e, t, o) => tierModel(e, t, brain.modelRegistry(), o)));
      markLegacyDone(ctx.userData);
      log.info('agents', 'model settings moved onto the role cards', { data: { roles: roles.join(', ') || 'none' } });
    } catch (e) { log.warn('agents', 'model settings not moved onto the role cards', { cause: errText(e), hint: 'check that roles.json in the app data folder is writable; the next start retries' }); }
  }
  // Probe only after registry/trust initialization; reconcile untouched seeds when readiness arrives and tell the
  // renderer (issue #96: the role editor showed the startup snapshot). Tests never run installed vendors.
  if (!process.env.SB_TEST) void engineStatuses().then(all => { cliCache = all; agents.refresh(); ctx.emitter.emit('cli:ready', all); });
  // the engines' live model lists (ADR 0256): asked soon after the start, then every 6 h and on «Aggiorna elenco»;
  // only the engines turned on; a failure keeps the cached list (brain.recordModels' file), then models.json
  const modelLists = new ModelLists({
    engines: () => engineList().filter(e => engineOn(brain.settings(), e.id)), open: cliProbe(path.join(ctx.userData, 'model-probe')), fetchJson,
    listText: cliListText(path.join(ctx.userData, 'model-probe')),
    key: h => engines.keyFor(h), store: { get: () => brain.modelsSeen(), record: (h, list) => brain.recordModels(h, list) },
    registry: e => registryModels(priceEnginesOf(e)), appVersion: app.getVersion(), changed: () => agents.refresh(),
  });
  if (!process.env.SB_TEST && !process.env.SB_DEMO) modelLists.start();
  brain.onSettingChange(c => { if (c.key === 'brainRoot' || c.key.startsWith('engineOn.') || c.key === 'orchestratorChats.harness') agents.refresh(); });
  // the Brain pages' reader, set once they are built (the skills a role's tools need)
  const brainModelRef: { current?: BrainModelService } = {};
  const researchRef: { current?: ResearchService } = {};
  const agentPacks = createAgentPacks(ctx.userData, brain, agents);
  const memoryReview = new MemoryService({ root: () => agentPacks.packs.root(), embed: (texts, mode) => hybrid.embed(texts, mode), invalidate: async () => { if (!await hybrid.sync()) throw new Error('Memory changed, but search invalidation is pending. Retry before continuing.'); } });
  // agent_learn_propose on a work chat's endpoint: only its own role's lessons, queued for the Orchestrator and the user
  const skillTools = () => brainModelRef.current?.skillTools() ?? [];
  addChatTools([agentCatalogTool(() => agents.list(), skillTools), chatLearnTool(agentPacks.learning, () => manager.runs.list()), brainSearchTool(async (q, o) => { await memoryReview.retryInvalidations(); return hybrid.query(q, o); }), brainScriptsTool(brainScripts), brainQueriesTool(brainQueries)]);
  // what a role learns is noted for the next Maintenance, which proposes the skill changes (#365, ADR 0242, 0257)
  const skillLessons = new SkillLessons({ file: path.join(ctx.userData, 'skill-lessons.json'), changed: () => ctx.emitter.emit('brainmodel:changed', undefined) });
  addChatTools(memoryTools({ root: () => agentPacks.packs.root(), lessons: p => skillLessons.propose(p), recall: (scope, query, options) => memoryReview.recall(scope, query, options), context: chatId => {
    const chat = manager.list().find(c => c.id === chatId);
    if (!chat || chat.agent?.source !== 'catalog' || chat.isOrchestrator || !chat.run) return null;
    return { scope: { roleId: portableId(chat.agent.id), project: chat.cwd }, sourceRunId: chat.run.runId };
  } }));
  scriptEnv = () => ({ [TEXT_ENV]: textTool.url() });

  // Claude chats through the user's own `claude` CLI (SB_CLAUDE_PATH: a fake CLI for e2e tests); each chat gets its own
  // browser endpoint, so it sees and drives only its tabs.
  // the Orchestrator's app-control endpoint carries an unguessable token: the URL names the caller, whose engine decides the
  // Claude <-> Cursor rule, so a local process may not take the Orchestrator's identity
  const orchestratorTokens = new EndpointTokens();
  // the user's MCP servers (ADR 0086): reached by every chat through the app's gateway, tokens only in main
  const mcpServers: McpServersService = new McpServersService({ userData: ctx.userData, cipher: safeStorageCipher(safeStorage), mcp, context: (id): ChatMcpContext | null => manager.mcpContext(id), emit: st => ctx.emitter.emit('mcpservers:changed', st), openExternal: url => shell.openExternal(url), announce: e => brain.publish([e]) });
  // a chat that closes (archived or removed) ends its connector processes at once (gateway.closeChat)
  ctx.emitter.tap((ch, p) => {
    if (ch === 'chat:removed') mcpServers.gateway.closeChat((p as { chatId: string }).chatId);
    else if (ch === 'chat:updated' && (p as ChatSummary).closedAt) mcpServers.gateway.closeChat((p as ChatSummary).id);
  });
  const coldTest = process.env.SB_TEST && process.env.SB_COLD_MS ? process.env.SB_COLD_MS.split(',').map(Number) as [number, number, number] : null;
  // rules on the chats' replies, checked at every turn end so they hold with any model (ADR 0063)
  const replyRules = new ReplyRules({ send: (chatId, text) => manager.send(chatId, text, undefined, false, 'App', false, { kind: 'app' }) });
  const autoCloseRef: { current?: AutoCloseService } = {};
  // the roles' improvement loop (set below, once the lifecycle exists): a run's end or the user's verdict → its role's
  // trial evaluated again
  const loopRef: { current?: { ended(run: AgentRun): void; outcome(run: AgentRun): void } } = {};
  const runFeedbackRef: { current?: { runList(): readonly AgentRun[] } } = {};
  // the worktree pool (ADR 0227): writing children reuse a worktree of their repository; inUse = an open chat or a live
  // engine works in it (an archived chat whose engine ended leaves it free); a warm engine waiting there only keeps the
  // cleanup away (a child's warm engine waits in the slot the next child takes)
  const worktreePool: WorktreePool = new WorktreePool({ file: path.join(ctx.userData, 'worktree-pool.json'),
    limits: () => worktreeLimits(brain.settings()),
    inUse: root => manager.list().some(c => within(root, c.cwd) && (!c.closedAt || c.state !== 'closed')),
    warm: root => manager.warmCwds().some(c => within(root, c)),
    knownCwds: () => manager.list().map(c => c.cwd),
    allocated: () => delegateWorktrees.allocatedRoots() });
  const delegateWorktrees = new DelegateWorktrees(path.join(ctx.userData, 'delegation-worktrees.json'), () => brain.info().brainRoot, worktreePool);
  // the question gates ask for a brief before a yes/no question (ADR 0150): the visuals' store exists further down
  const briefRef: { current?: Artifacts } = {};
  const relayRef: { current?: QuestionRelay } = {};
  const remotePushRef: { current?: RemoteQuestionPush } = {};
  // «Modalità notte» (ADR 0191): the user is away; what the app chooses or parks for them waits for the recap
  const awayLog = new AwayLog(path.join(ctx.userData, 'away-log.json'));
  const awayOn = () => brain.settings().awayMode === true;
  // the runs of Esegui, built after the manager (#371, #372): a Yes and a user step are read against them
  const runsRef: { current: CommandRunner | null } = { current: null };
  // list prices for the runs whose engine reported tokens and no cost (ADR 0284): the standings and the estimates
  const priceOf = tokenPriceOf(() => brain.modelRegistry());
  // the Orchestrator's topics (ADR 0369): the app gives each message its topic; the lightest model is attached once the
  // one-shot service exists (below)
  const orchestratorTopics = new OrchestratorTopicService({ store: new OrchestratorTopicStore(path.join(ctx.userData, 'orchestrator-topics.json')), emit: t => ctx.emitter.emit('orchestrator:topicsChanged', t) });
  const manager: ChatManager = new ChatManager({
    topics: orchestratorTopics,
    orchestratorEssentials: () => brainEssentials(brain.info().brainRoot),
    runs: chatId => runsRef.current?.list(chatId) ?? [],
    writeDelayMs: 250, // chats.json and agent-runs.json: one asynchronous write per burst (the main-process freezes, 2026-10-27)
    priceOf,
    // the Orchestrator's own Sì/No panel for a relayed question carries its brief in the text (#425)
    briefReady: chatId => relayRef.current?.panelArmed(chatId) || (briefRef.current?.hasBrief(chatId) ?? true),
    briefOptions: chatId => briefRef.current?.briefOptions(chatId) ?? null,
    relayPanel: chatId => relayRef.current?.panelArmed(chatId) ?? false,
    prepareDelegation: delegateWorktrees.prepare,
    startFailed: c => { engineHealth.fail(c.harness); return startElsewhere(c, engineNowDeps); },
    engineNow: c => engineNow(c),
    reopenBlocked: delegateWorktrees.reopenBlocked,
    nextDelegationCwd: cwd => worktreePool.nextCwd(cwd),
    freshSessions: () => true,
    // after a start only chats active within engineIdleMin resume by themselves (ADR 0228)
    resumeWithinMs: () => (brain.settings().engineIdleMin ?? 30) * 60_000,
    onContinued: (from, to) => workflowsRef?.followChat(from, to),
    continuationContext: chatId => workflowsRef ? JSON.stringify(workflowsRef.list().filter(row => row.chatIds.includes(chatId))) : null,
    onAutoCloseActivity: id => autoCloseRef.current?.invalidate(id),
    resolveAgent: req => {
      // the user's own model for the work (recorded on the chat the Orchestrator opened with userModel) holds for the
      // chats its Strategist opens for it, when their role's levels have that model (ADR 0354 point 7); an agent never
      // passes one itself (agent_delegate has no such field)
      // what the user said for the whole tree (ADR 0359): the model per role and the engines left out, from the request's own
      // record (a root) and the ancestors' records at this launch (so a change made while the tree runs holds); a launch
      // never opens an excluded engine. The tree's pick comes before an inherited userModel, so a changed record wins.
      const own = req.routing && !req.orchestrator ? req.routing : null;
      const up = req.parentId && !req.orchestrator ? routingFor(req.parentId, manager.list()) : null;
      const tree = own || up ? { picks: { ...(up?.picks ?? {}), ...(own?.picks ?? {}) }, exclude: [...new Set([...(up?.exclude ?? []), ...(own?.exclude ?? [])])] } : null;
      const treePick = tree && !req.userModel && req.roleId ? tree.picks[req.roleId] : undefined;
      if (treePick) req = { ...req, userModel: treePick };
      req = inheritUserModel(req, manager.list(), (roleId, m) => agents.namesModel(roleId, m));
      // only a pick named at the root is the user's explicit one: children inheriting it never skip a pause (ADR 0359)
      const resolved = resolveStart(req, { claim: true, ...(tree?.exclude.length ? { exclude: tree.exclude } : {}), ...(treePick ? { freePick: true } : {}), ...(req.parentId ? { inherited: true } : {}) });
      const roleId = req.orchestrator ? 'orchestrator' : req.roleId;
      if (!roleId || (req.orchestrator && !brain.info().brainRoot)) return resolved;
      // only the brain skills this launch gives exist in its plugin
      const runtime = agentPacks.packs.runtime(roleId, req.skills ?? [], { query: req.goal ?? req.prompt ?? '', project: req.cwd });
      const resolvedHarness = resolved.request.harness;
      // episodic memory (ADR 0236): verified past successes of this role on similar tasks in this repository
      const ex = roleId === 'orchestrator' ? null : launchExamples(manager.runs.list(), { roleId, project: req.cwd ?? null, query: req.goal ?? req.prompt ?? '' });
      return { ...resolved, launchContext: ex ? { ...runtime.context, examples: ex.selection } : runtime.context, skills: runtime.skills, assets: { pluginDir: runtime.pluginDir, skillRoot: runtime.skillRoot },
        // Claude loads the plugin itself: its instructions only need the skills' qualified names (issue #101)
        instructions: engineOf(resolvedHarness)?.kind !== 'claude' ? [resolved.instructions, runtime.instructions, ex?.text].filter(Boolean).join('\n\n')
          // and its memory: the plugin carries the skills, not the memory (before, a Claude role never saw it nor its id)
          : [resolved.instructions, qualifiedSkillsLine(runtimePluginName(runtime.pluginDir), runtime.skills), runtime.memory, ex?.text].filter(Boolean).join('\n\n') };
    },
    onRunEnded: run => loopRef.current?.ended(run),
    onRunOutcome: run => { routingVerdict(run); loopRef.current?.outcome(run); },
    roleCatalogBrief: () => roleCatalogBrief(() => agents.list()),
    // the reply language (ADR 0120): the setting, or Windows' language on «Come il sistema», the same as the UI's
    replyLang: uiLang,
    away: awayOn,
    onAway: e => awayLog.add(e),
    // the estimate task_estimate would give, under the user's request (one model round trip less, ADR 0087)
    requestEstimate: text => {
      if (!runFeedbackRef.current) return null;
      const e = estimateTask(new SimilarIndex(runFeedbackRef.current.runList(), priceOf), { text });
      for (const r of estimateRecords(e, text, 'per la tua richiesta')) logEvent(r); // the Log page (ADR 0111)
      return estimateLine(e);
    },
    emitter: ctx.emitter,
    userData: ctx.userData,
    env: { [RECALL_ENV]: recall.url() },
    recall: text => hybrid.recall(text),
    enginePaths: enginePathsFromEnv(),
    // an engine the user switched off never starts, whoever asks (engines/policy.ts)
    engineOn: h => engineOn(brain.settings(), h),
    agentsMayOpen: h => agentsMayOpen(brain.settings(), h),
    // the user's API key, only for its own engine's process or request (engines/secrets.ts)
    keyFor: h => engines.keyFor(h),
    appVersion: app.getVersion(),
    // one Claude engine started ahead for the next new chat (chats/warm.ts: 10-25 s of CLI start-up measured,
    // 2026-10-13); never with the fake CLI of the e2e tests; SB_PREWARM=0 turns it off
    prewarm: !process.env.SB_CLAUDE_PATH && process.env.SB_PREWARM !== '0',
    mcpUrlFor: chatId => browser.mcpUrlFor(chatId),
    // the fallback tool command every chat's shell finds (chats/tool-cli.ts, ADR 0356)
    toolCliDir,
    // a chat's own endpoint tool called in process, that chat the caller: a report pasted as text (ADR 0356)
    callChatTool: async (chatId, name, args) => {
      const tool = chatToolsFor(chatId).find(t => t.name === name);
      if (!tool) throw new Error(`${name} is not on this chat's endpoint`);
      const out = await tool.run(args, { mount: 'browser-chat', params: { chatId }, sessionId: '', signal: new AbortController().signal, progress: () => false });
      return typeof out === 'string' ? out : 'text' in out ? out.text : JSON.stringify(out.raw.content);
    },
    extMcp: chatId => mcpServers.launch(chatId, browser.mcpUrlFor(null).replace(/\/mcp$/, '')),
    // agents' cold starts wait for one of cores/2 slots, or the emergency brake (ADR 0222); SB_LOAD_FORCE="cpu,freeRam" fixes the load
    // and SB_COLD_SLOTS the slots
    // for the e2e suite
    admission: {
      priority: key => {
        if (!workflowsRef) return 2;
        const all = manager.list(); let id: string | undefined = key, priority = 2; const seen = new Set<string>();
        while (id && !seen.has(id)) { seen.add(id); priority = Math.min(priority, workflowsRef.priorityFor(id)); id = all.find(c => c.id === id)?.parentId; }
        return priority;
      },
      sampler: forcedSampler(process.env.SB_LOAD_FORCE) ?? new OsLoadSampler(),
      limits: () => { const st = brain.settings(); return { enabled: st.loadQueue !== false, cpu: st.loadQueueCpu ?? 95, ram: st.loadQueueRam ?? 10, slots: Number(process.env.SB_COLD_SLOTS) || (st.coldStartSlots > 0 ? st.coldStartSlots : coldStartSlots()) }; },
    },
    // the Orchestrator also gets the app-control tools (create work chats, read the app): /mcp/app on the same server
    appMcpUrl: orchestratorId => browser.mcpUrlFor(null).replace(/\/mcp$/, `/mcp/app/o/${orchestratorId}/${orchestratorTokens.tokenFor(orchestratorId)}`),
    // brain hooks: plan limits, the job ledger (real cost and time), the live feed and notifications
    onRateLimit: msg => brain.ingestRateLimits(msg),
    onModels: (h, list) => { brain.recordModels(h, list); agents.refresh(); },
    // Cursor's fast from the chat's role card (was Settings orchestratorChats.cursorFast; the reasoning is the card's effort)
    acpModelConfig: roleId => ({ reasoning: '', fast: agents.launchFlags(roleId).fast }),
    onTurnEnd: info => {
      replyRules.turnEnded(info.chatId, info.reply, info.isError);
      credits.observe(info.harness, info.model, info.errorText, info.isError, info.startedAt ?? Date.now() - info.durationMs); // a limit error or a clean turn (ADR 0354)
      // a limit makes its plan spent: a chat waiting on it may now move to the next model of its level (ADR 0348)
      if (info.isError && limitSignal(info.errorText)) setImmediate(() => creditWaitRef.current?.());
      // an API engine's turn spends the user's API credits: this month's figure in Settings → Motori (engines/spend.ts)
      const api = engineOf(info.harness);
      if (api?.kind === 'api') engines.addSpend(info.harness, info.model && listPrice(priceEnginesOf(api), info.model) ? info.costUsd : null);
      const job = jobs.get(info.chatId) ?? { usd: 0, turns: 0, prompt: info.firstPrompt };
      job.usd += info.costUsd; job.turns += info.turns;
      jobs.set(info.chatId, job);
      brain.recordJob({
        ...(info.sessionId ? { id: `${info.harness}:${info.sessionId}` } : {}), harness: info.harness, model: info.model, effort: info.effort,
        ...(job.prompt ? { prompt: job.prompt } : {}),
        // minutes = real work time (running, not waiting for the user's answers), the same the tile shows
        actual: { usd: job.usd, minutes: Math.round(manager.workMs(info.chatId) / 6000) / 10, minutesKind: 'work', turns: job.turns },
      });
      // a chat an agent routed (app_create_chat): its prediction once, then its measured actuals at every turn end, in
      // the improvement loop's ledger (ops/state/improve/outcomes.jsonl; the same id, later line wins; ADR 0032)
      const chat = manager.list().find(c => c.id === info.chatId);
      if (chat?.route) {
        // a chat that continues a routed one writes on the first chat's line; totals carry over a restart or a hand-off
        // (the ledger keeps the later line, so a line must never restart from zero)
        const id = chat.route.ledgerId ?? `app:${chat.id}`;
        let base = routedBase.get(chat.id);
        if (!base) {
          const last = brain.lastRoutingActual(id);
          base = { usd: last?.usd ?? 0, turns: last?.turns ?? 0, minutes: last?.minutes ?? 0, ctxPeak: last?.ctxPeak ?? 0 };
          routedBase.set(chat.id, base);
          // the prediction once per job: the first chat of the chain, at its first turn end (a restart repeats it, same id)
          if (!chat.route.ledgerId) brain.observeRouting(predictionLine(chat.route, { id, harness: chat.harness, model: chat.model, effort: chat.effort, promptChars: job.prompt?.length ?? null }));
        }
        base.ctxPeak = Math.max(base.ctxPeak, chat.contextTokens ?? 0);
        brain.observeRouting({ id, domain: 'routing', outcome: { known: false, source: 'measured' }, actual: {
          usd: Math.round((base.usd + job.usd) * 1e4) / 1e4, minutes: Math.round((base.minutes + manager.workMs(info.chatId) / 60_000) * 10) / 10,
          turns: base.turns + job.turns, ctxPeak: base.ctxPeak || null, handoffs: chat.route.handoffs ?? 0,
        } });
      }
    },
    onWaiting: (chatId, p) => { brain.publish([{ kind: 'question', title: titleOf(chatId), detail: p.title, chatId }]); remotePushRef.current?.waiting(chatId, p); },
    onDone: chatId => { const e = doneEvent(manager.list().find(c => c.id === chatId)); if (e) brain.publish([e]); },
    onCrash: (chatId, error) => { const e = doneEvent(manager.list().find(c => c.id === chatId), error); if (e) brain.publish([e]); },
    // long chats (ADR 0031): the compaction window of every Claude engine and the invisible continuation of cold chats
    // are settings; a manual hand-off asks to update the brain's now.md. SB_COLD_MS=<idle>,<ttl>,<every> shortens the
    // cold timers for the e2e suite (SB_TEST only)
    compactWindowTokens: () => brain.settings().compactWindowTokens ?? COMPACT_WINDOW,
    coldHandoff: () => brain.settings().contextHandoff,
    orchestratorDayCompact: () => brain.settings().orchestratorDayCompact !== false,
    checkpoints: () => !process.env.SB_TEST,
    reviewPack: cwd => reviewPack(cwd),
    coldIdleMs: () => coldTest?.[0] ?? (brain.settings().coldHandoffMin ?? 50) * 60_000,
    ...(coldTest ? { cacheTtlMs: coldTest[1], coldEveryMs: coldTest[2] } : {}),
    memTool: () => {
      const root = brain.info().brainRoot;
      const tool = root ? path.join(root, 'ops', 'tools', 'mem.mjs') : null;
      return tool && fs.existsSync(tool) ? tool : null;
    },
    brainRoot: () => brain.info().brainRoot,
    // Code Mode (ADR 0331): the role card's switch, and the brain's PreToolUse guard for run_code's internal calls
    codeMode: roleId => agents.launchFlags(roleId).codeMode,
    productGuard: productGuard(ctx.userData),
    // #375: the app writes the journal's «fatto» line of a role's result, through the brain's mem.mjs (the app's copy
    // for a product brain)
    journalFatto: async entry => {
      const root = brain.info().brainRoot;
      await writeFatto({ tool: root ? brainScript(root, 'ops/tools/mem.mjs') : null, root, userData: ctx.userData, node: electronNode() }, entry);
    },
  });
  const jobs = new Map<string, { usd: number; turns: number; prompt: string | undefined }>();
  // a routed chat's totals already in the ledger when this run first saw it (after a restart, or its predecessor's)
  const routedBase = new Map<string, { usd: number; turns: number; minutes: number; ctxPeak: number }>();
  const titleOf = (chatId: string) => manager.list().find(c => c.id === chatId)?.title ?? 'Chat';
  isOwn = id => manager.isOwnSession(id);
  setBrowserAccess(id => manager.browserAccess(id));
  setChatToolFilter((id, tool) => manager.chatToolShown(id, tool));
  setChatToolCompact(id => manager.chatToolsCompact(id));
  // the table of required tools: kept in a compact list, checked against what each engine read (ADR 0356)
  setChatToolNeeds(id => manager.requiredToolsOf(id), (id, names) => manager.toolsServed(id, names));
  wireCodeMode({ addChatTools, chatToolsFor, manager, gateway: mcpServers.gateway });
  // a closed chat's browser tabs go away and its per-chat MCP token stops working
  const closeChat = manager.close.bind(manager);
  // every argument goes on as it came: who closed it (ADR 0286) is the second one
  manager.close = async (...args: Parameters<typeof closeChat>) => { await closeChat(...args); browser.forgetChat(args[0]); };
  // an archived chat's browser tabs close too; its MCP token and the environment's sign-in stay, so a reopen continues
  const archiveChat = manager.archive.bind(manager);
  manager.archive = async (chatId, o) => {
    const c = await archiveChat(chatId, o);
    if (c.closedAt) for (const t of browser.list()) if (t.ownerChatId === chatId) browser.close(t.id);
    return c;
  };
  // brain domains (ADR 0059): a new chat reads the brain, so the remote's changes land first (bounded, throttled)
  syncBeforeCreate(manager, () => brain.syncBeforeRead());
  const chats: ChatService = manager;
  // idle engines released after engineIdleMin, orphans of ended engines swept every 15 min (ADR 0026; zero tokens)
  const sweeper = new EngineSweeper({ userData: ctx.userData, owners: () => manager.engines(), releaseIdle: ms => manager.releaseIdle(ms), idleMin: () => brain.settings().engineIdleMin ?? 30, spareLeased: () => jobGuard.loosenLeased() });
  setLeaseReader(() => readLeasedPids(brain.info().brainRoot));
  // every chat engine is noted in engines.json as it spawns, so the next start reaps it even if this run dies soon
  if (!process.env.SB_TEST) { sweeper.start(); jobGuard.onAdd((pid, chatId, name) => { if (chatId && chatId !== 'agent-runtime') sweeper.noteSpawn(pid, chatId, name); }); }
  // what grows over a day, every 10 minutes in the perf log (ADR 0187)
  const fileKb = (name: string): number | null => { try { return Math.round(fs.statSync(path.join(ctx.userData, name)).size / 1024); } catch { return null; } };
  const stopHealth = process.env.SB_TEST ? () => {} : startHealthLog(() => {
    const chats = manager.list(), byType: Record<string, number> = {};
    for (const p of app.getAppMetrics()) byType[p.type] = Math.round(((byType[p.type] ?? 0) + (p.memory.privateBytes ?? p.memory.workingSetSize) / 1024) * 10) / 10;
    return {
      chatsOpen: chats.filter(c => !c.closedAt).length, chatsArchived: chats.filter(c => c.closedAt).length,
      engines: manager.engines().live.length, connectorProcs: mcpServers.gateway.openCount, memMbByType: byType,
      chatsJsonKb: fileKb('chats.json'), agentRunsKb: manager.runs.backend === 'sqlite' ? fileKb('app.db') : fileKb('agent-runs.json'), analyticsKb: fileKb('agent-analytics.json'),
    };
  });
  // browser events for the live feed ("rifai l'accesso a example-test-3")
  browser.setFeed(e => brain.publish([e]));
  brainRoot = () => brain.info().brainRoot;
  // the user answered a hand-off after the chat's agent stopped waiting: a message wakes the chat
  browser.setWake((chatId, text) => { void chats.send(chatId, text, undefined, false, 'App', false, { kind: 'app' }).catch(e => log.warn('browser', 'could not wake the chat after a hand-off', { chat: chatId, cause: errText(e), hint: 'the chat is closed or failed to start: open it and tell it yourself' })); });

  // mail between chats in real time: inbox.mjs mail goes to the app's live chats at once, and every chat gets
  // send_to_chat / list_chats on its own MCP endpoint (chats/mail.ts)
  // the words that time the mail to an Orchestrator come from the brain (chats/orchestrator-delivery.ts)
  const classify = brainClassifier(() => { const root = brain.info().brainRoot; return root ? readOrchestratorMail(root) : undefined; });
  const mail = new ChatMail({ root: () => brain.info().brainRoot, chats: manager, instance: path.basename(ctx.userData), classify, holdActivity: id => manager.holdActivity(id) });
  addChatTools(mailTools({ classify,
    root: () => brain.info().brainRoot, chats: () => chats.list(),
    agentsMayOpen: h => agentsMayOpen(brain.settings(), h),
    deliver: () => { void mail.tick(); }, chainOf: box => mail.chainOf(box),
    sent: (fromId, toId, text) => manager.noteMail(fromId, toId, text), // a worker's report completes its assignment (ADR 0084)
  }));
  mail.start();
  // show_ui on every chat's own endpoint: a visual from the catalog instead of a wall of text (ADR 0033)
  // a brief's screenshot is checked like the card will read it (app:askImage in index.ts: the same allowed folders)
  const appCode = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const artifacts = attachArtifacts(ctx, chats, undefined, p => {
    const r = readAskImage(p, askImageRoots({ userData: ctx.userData, appData: app.getPath('appData'), brainRoot: brain.info().brainRoot,
      repos: [brain.settings().appRepo, fs.existsSync(path.join(appCode, '.git')) ? appCode : null] }));
    return r.kind === 'image' ? null : r.reason;
  });
  briefRef.current = artifacts;
  addChatTools([showUiTool(artifacts)]);

  // a reusable command that ran fine with "Esegui" becomes a brain script by itself (issue #111, ADR 0096)
  const autoScripts = new AutoScripts({ scripts: brainScripts, root: () => brain.info().brainRoot, roleSkill: roleSkillOf, chatTitle: id => chats.list().find(c => c.id === id)?.title ?? null });
  const runner = commandRunner(ctx, chats, run => { autoScripts.onRun(run); manager.runEnded(run); });
  runsRef.current = runner;
  // brain_script_add on every chat's own endpoint: a work chat saves the script it ran with success itself
  addChatTools([chatScriptAddTool(brainScripts, id => chats.list().find(c => c.id === id)?.title ?? null, roleSkillOf)]);
  // the plans (ADR 0271): drawn and kept current by the agents (their own endpoint), live state from the chats
  const plans = attachPlans(ctx, chats, brain);
  // brain_query_add the same way: a query that ran and someone reruns goes to its skill's assets/queries/ (ADR 0124, 0263)
  addChatTools([chatQueryAddTool(brainQueries, id => chats.list().find(c => c.id === id)?.title ?? null, roleSkillOf)]);
  const asks = attachCommandAsks(ctx, runner, brain, undefined, chats);
  const keptFile = path.join(ctx.userData, 'auto-close-kept.json');
  let kept: string[] = [], keptProblem = false;
  try {
    const saved = readLocal(keptFile) as { version?: unknown; ids?: unknown } | undefined;
    if (saved !== undefined) {
      if (saved.version !== 1 || !Array.isArray(saved.ids) || saved.ids.length > 1000 || !saved.ids.every(id => typeof id === 'string' && id.length <= 100)) throw new Error('Invalid keep-open state');
      kept = saved.ids as string[];
    }
  } catch { keptProblem = true; }
  // asked several times per open chat at each tick: settings() clones every setting, so it is read at most once a second
  let autoCloseMin = { at: -Infinity, min: 2 };
  const autoCloseDelay = () => {
    const now = Date.now();
    if (now - autoCloseMin.at >= 1000) autoCloseMin = { at: now, min: brain.settings().autoCloseMin ?? 2 };
    return autoCloseMin.min * 60_000;
  };
  // a finished chat that left uncommitted or unpushed work in its repository is not closed by itself (#357)
  const worktreeHold: WorktreeHold = new WorktreeHold({ git: (cwd, args) => worktreeGit(cwd, args), brainRoot: () => brainRoot(),
    session: () => { const s = new GitSession(); return (cwd, args) => s.git(cwd, args); } });
  const workChat = (id: string, summary = manager.summary(id)) => {
    const c = summary;
    return c ? { id, cwd: c.cwd, stamp: `${c.lastResult?.at ?? 0}|${c.checkpointAt ?? 0}`, ...(c.checkpointAt !== undefined ? { checkpointAt: c.checkpointAt } : {}) } : null;
  };
  const unsavedWork = (id: string): false | 'unsaved' | 'gitcheck' => {
    const c = manager.summary(id);
    // only a chat that finished its turn: a running one is held anyway, and its files are still moving
    if (!c || c.closedAt || !c.lastResult || c.lastResult.isError || (c.state !== 'idle' && c.state !== 'closed')) return false;
    const state = worktreeHold.state(workChat(id, c)!);
    return state === 'unsaved' ? 'unsaved' : state === 'checking' || state === 'failed' ? 'gitcheck' : false;
  };
  const autoCloseService = new AutoCloseService({ now: autoCloseNow,
    delayMs: () => keptProblem ? 0 : autoCloseDelay(),
    // what holds a chat open, named for its "In attesa di…" label (ADR 0084); snapshot asks and browser tabs once per
    // tick instead of scanning every list once per open chat.
    candidates: () => {
      const cmdHolds = new Set(asks.pending().map(p => p.chatId));
      const browserHolds = new Set<string>(), browserLoading = new Set<string>();
      for (const t of browser.list()) {
        if (!t.ownerChatId) continue;
        if (t.handoffId || t.dialog) browserHolds.add(t.ownerChatId);
        if (t.loading) browserLoading.add(t.ownerChatId);
      }
      return manager.autoCloseCandidates(id => cmdHolds.has(id) ? 'command'
        : browserHolds.has(id) ? 'browser'
        : browserLoading.has(id) || runner.list(id).some(r => r.state === 'running') ? 'work'
        : mail.hasWork(id) ? 'mail' : unsavedWork(id));
    },
    archive: async (id, _reservation, valid) => {
      // hasWork trusts a mailbox listing for BOX_TTL_MS: mail that came in since keeps the chat open
      if (mail.hasWork(id, true)) return false;
      // work left in its worktree during the warning keeps it open too (#357): checked again right before the close
      const c = workChat(id);
      if (c && !['clean', 'none'].includes(await worktreeHold.recheck(c))) return false;
      const done = await manager.archiveAutomatic(id, valid);
      if (done) worktreeHold.forget(id);
      if (done) for (const tab of browser.list()) if (tab.ownerChatId === id) browser.close(tab.id);
      return done;
    }, initialKeptOpen: kept,
    saveKeptOpen: ids => { try { writeLocal(keptFile, { version: 1, ids }); } catch (e) { keptProblem = true; throw e; } },
    emit: states => ctx.emitter.emit('chat:autoCloseStatus', states),
    away: () => { const w = ctx.window(); return !w || w.isDestroyed() || !w.isVisible() || w.isMinimized(); },
  });
  autoCloseRef.current = autoCloseService;
  const autoCloseTimer = every('auto-close', () => { void autoCloseService.tick().catch(e => log.warn('chats', 'automatic archive suspended', { cause: errText(e) })); }, 2500);
  autoCloseTimer.unref();
  agentPacks.learning.evidenceRuns = () => manager.runs.list();
  const workflows = workflowsRef = new Workflows(path.join(ctx.userData, 'work-threads.json'), rows => ctx.emitter.emit('work:changed', rows), Date.now, row => {
    const linked = chats.list().filter(c => row.chatIds.includes(c.id) && c.plan);
    const approved = linked.filter(c => ['running', 'done'].includes(c.plan!.phase) && (c.run?.plan?.approvedAt ?? 0) > 0);
    return { pending: linked.some(c => !['running', 'done'].includes(c.plan!.phase)), approved: approved.length === linked.length ? approved.map(c => `${c.id} / task ${c.run?.taskVersion ?? 1}: ${c.plan!.steps.map(s => s.title).join('; ')}`).join('\n') : '' };
  }, { store: new CoordinationStore(path.join(ctx.userData, 'app.db')), chats: () => manager.list(), pending: () => manager.pending() });
  // Poll without model calls; relevant events and canonical reports wake the owning Orchestrator.
  // SB_BENCH_TIMERS=1: scripts/bench-stalls.mjs measures an idle app with these production pollers on (fake engines only)
  const prodPollers = !process.env.SB_TEST || process.env.SB_BENCH_TIMERS === '1';
  // the journal's old auto-permitted permissions go, in small batches a few minutes after the start (ADR 0368)
  const stopPrune = prodPollers ? pruneAutoPermitsLater(workflows.coordination) : null;
  // the app's leftover worktrees, 5 min after start (not in the start's rush), then every 6 h: only measured until the
  // user's first «Pulisci ora» in Settings → Avanzate, cleaned after it (ADR 0227)
  const worktreeCleanup = () => { void worktreePool.autoCleanup().catch(e => log.warn('agents', 'worktree cleanup failed', { cause: errText(e), hint: 'the next run tries again; Settings → Avanzate has «Pulisci ora»' })); };
  const worktreeFirst = prodPollers ? setTimeout(worktreeCleanup, 5 * 60_000) : null, worktreeTimer = prodPollers ? every('worktree-cleanup', worktreeCleanup, 6 * 3600_000) : null;
  const wake = attachOrchestratorWake(ctx, chats, () => brain.settings().orchestratorEvents !== false && (!process.env.SB_TEST || process.env.SB_ORCHESTRATOR_EVENTS === '1'), undefined, awayOn);
  plans.tellTo(wake); // a job stopped by itself (ADR 0342): the Orchestrator takes it up again
  manager.onUserWrote(n => wake.userMessage(n)); // the user typed in a work chat: quiet news (ADR 0083)
  // what he asks the Orchestrator about is told in one short line when it is done (ADR 0371 point 4)
  const watched = attachWatchedAsks(manager, { list: () => manager.list(), orchestrator: () => manager.list().find(c => c.isOrchestrator && !c.closedAt)?.id ?? null,
    send: (id, text) => chats.send(id, text, undefined, false, 'App', false, { kind: 'app' }), log: (what, data) => log.info('agents', what, { data }) });
  // a root chat's clean result wakes the Orchestrator during an active workflow, or while the user is away (ADR 0191): the
  // Orchestrator carries the work on to its end instead of waiting for the user's next message
  // a result he asked about rides the same wake with its one-line note (ADR 0371 point 4): one turn, never two
  manager.onCleanReport(n => {
    const asked = watched.claim(n.chatId);
    const took = wake.cleanReport({ ...n, workflow: awayOn() || workflows.list().some(r => r.status === 'active' && r.chatIds.includes(n.chatId)), ...(asked ? { asked } : {}) });
    if (asked && !took) watched.tell(n);
    return took;
  });
  attachAway({ on: awayOn, log: awayLog, chats: manager, onSettingChange: f => brain.onSettingChange(f), blocker: powerSaveBlocker });

  const results = attachRunResults(ctx, chats, () => brain.settings().runResults !== false && (!process.env.SB_TEST || process.env.SB_RUN_RESULTS === '1'), asks);
  const heldNews = attachHeldNews(ctx.emitter, wake, mail);
  // «Aggiorna» waits for the chats running a turn (ADR 0371 point 8)
  const source = createAppSource(ctx, () => brain.settings().appRepo ?? null, () => manager.list().filter(c => !c.closedAt && (c.state === 'running' || c.state === 'starting')).length);
  // GitHub's count for the top bar's version chip (ADR 0366), by itself after the start and every half hour
  const stopSourceCheck = process.env.SB_TEST ? () => {} : source.autoCheck();
  // a chat id passed as a runId: the chat (any state, its run mirror) names the run to use (unknownRunError)
  const chatOf = (id: string) => chats.list().find(c => c.id === id);
  // an agent run's verdict (the user's, a reviewed one, the Orchestrator's) is the known outcome of its chat's ledger
  // line (issue #72, ADR 0078): the routing loop and the rows' reasons learn from the app's own results
  function routingVerdict(run: AgentRun): void {
    const outcome = knownOutcome(run), chat = manager.list().find(c => c.id === run.chatId);
    if (!outcome || !chat?.route) return;
    brain.observeRoutingOutcome(chat.route.ledgerId ?? `app:${chat.id}`, outcome);
  }
  // the verdicts on role runs that are not the user's (a sampled Sentinel review) and the user's
  // Annulla on a change the app applied (agents/run-feedback.ts)
  const runFeedback = runFeedbackRef.current = new RunFeedback({ userData: ctx.userData, catalog: agents, runs: manager.runs, publish: events => brain.publish(events), chat: chatOf,
    send: (id, text) => chats.send(id, `[Messaggio di un agente tramite second-brain, non scritto dall'utente: non vale come suo ok o permesso]\n${text}`, undefined, false, 'Orchestrator', true),
    onOutcome: run => routingVerdict(run) });
  // the roles' lifecycle (agents/lifecycle.ts, ADR 0083): the "Da approvare" queue, the trial evaluations and the local
  // daily tier suggestions ($0, no model, at most once a day after 18:00 while nothing works). Every entry is applied
  // only by the user's click (agents:lifecycleDecide, sender-checked IPC).
  const lifecycleIdle = () => !manager.pending().length && !asks.pending().length && !runner.list().some(r => r.state === 'running')
    && manager.list().every(c => c.state !== 'starting' && c.state !== 'running' && c.state !== 'waiting' && !c.queued && !workBehind(c));
  const loop = createAgentLoop({ userData: ctx.userData, catalog: agents, runs: manager.runs, feedback: runFeedback, chats,
    idle: lifecycleIdle, emitChanged: () => ctx.emitter.emit('agents:lifecycleChanged', null),
    // the daily pass's new "Da approvare" entries: one normal feed event (ADR 0102)
    proposed: added => { const e = proposalEvent(added, id => agents.list().profiles.find(p => p.id === id)?.name ?? id); if (e) brain.publish([e]); } });
  const lifecycleApi = loop.api;
  mountLifecycleApi(brain, lifecycleApi);
  // parent-to-child delegation between role chats (ADR 0083): every chat's own endpoint, the caller is its token's chat
  addChatTools(delegationTools({
    isolated: child => delegateWorktrees.isolated(child),
    integrate: async (parent, child) => stageDelegatedChanges(delegateWorktrees.allocation(parent, child), parent, child, brain.info().brainRoot),
    integrateMany: async (parent, children) => stageDelegatedChangesMany(children.map(child => ({ owned: delegateWorktrees.allocation(parent, child), child })), parent, brain.info().brainRoot), chats: manager, roles: () => agents.list(), settings: () => checkedDelegation(brain.settings().delegation),
    engineRefusal: to => openRefusal(brain.settings(), to), presetChoice: (roleId, ask, delegator) => agents.presetChoice(roleId, ask, delegator), ordered: roleId => agents.followsOrder(roleId), creditFresh: () => credits.freshAll(), label: AGENT_LABEL, runs: () => manager.runs.list(), skillTools,
    remember: (roleId, line, chat) => { skillLessons.propose({ role: portableId(roleId), text: line, chatId: chat.id, ...(chat.run?.runId ? { runId: chat.run.runId } : {}) }); } }));
  // a Strategist's plan with the user (ADR 0108): proposed on its strip, approved by the user's click, its steps' progress
  // every step's preset, never a model (ADR 0346): a started step's chat, else the one the plan asks of the role's card
  addChatTools(strategyTools(manager, awayOn, stepPresetOf(id => manager.list().find(c => c.id === id), (roleId, preset) => {
    try { return agents.presetChoice(roleId, preset ? { preset, presetWhy: 'plan step' } : {}); } catch { return null; }
  })));
  // the plans, read by every Strategist and edited by its own (ADR 0361); the user's decisions stay the Orchestrator's
  addChatTools([strategistPlanTool(plans)]);
  // the yes/no question of a chat whose engine has no question tool of its own (OpenCode over ACP)
  addChatTools(askTools(manager));
  addChatTools(workDecisionTools({ chats: manager, workflows, runs: manager.runs }));
  // the independent reviews of finished runs (agents/judge-sample.ts, ADR 0203): a sample, reviewed once a night by one
  // hidden Sentinel run (no chat, no strip) under the daily cap; they spend tokens, so they run only in the user's own
  // app, never in tests or an agent's hidden run (judgeSamplingOn, issue #112), and only with the Agenti switch on
  const sentinel = () => agents.list().profiles.find(p => p.id === 'sentinel');
  const judgeShares = () => roleShares(manager.runs.list(), new Map(manager.runMetrics().flatMap(m => m.standing ? [[m.agentId, m.standing] as const] : [])),
    agents.list().profiles, id => agents.history(id));
  const judgeSampler = new JudgeSampler({ file: path.join(ctx.userData, 'judge-samples.json'), runs: () => manager.runs.list(),
    chat: id => manager.list().find(c => c.id === id),
    judging: () => ({ on: false, since: 0 }),
    capUsd: () => Number(brain.settings().judgingCapUsd) || DEFAULT_CAP_USD,
    shares: judgeShares,
    reviewer: () => { const p = sentinel(); return p ? { engine: p.engine, model: p.model, effort: p.effort ?? null, version: p.activeVersion, instructions: p.instructions } : null; },
    refusal: h => !engineOn(brain.settings(), h) ? 'engine switched off' : !agentsMayOpen(brain.settings(), h) ? 'agents may not use this engine' : null,
    // a hidden read-only session (compare/headless.ts): never a chat, never on the Grindhouse (owner, 2026-10-30)
    review: req => headless.run({ ...req, round: 'review' }),
    store: manager.runs,
    feedback: (a, by) => runFeedback.recordFeedback(a, by),
    // a run its receipts decide is not reviewed (ADR 0130)
    receipts: (runId, verdict, note) => runFeedback.recordReceipts(runId, verdict, note),
    idleMs: () => powerMonitor.getSystemIdleTime() * 1000,
    away: awayOn,
    startedAt: Date.now(),
    journal: logEvent });
  const judging = judgeSamplingOn(process.env);
  const judgeTick = () => { void judgeSampler.tick().catch(e => log.warn('agents', 'judge sample tick failed', { cause: errText(e), hint: 'tried again in 5 minutes' })); };
  // a run that ends gets its free receipt verdict soon after
  const judgeSoon = () => { if (judging.on && brain.settings().judging === true) setTimeout(judgeTick, 5_000).unref(); };
  loopRef.current = { ended: run => { loop.hooks.ended(run); void judgeSampler.ended(run).finally(judgeSoon); }, outcome: run => loop.hooks.outcome(run) };
  // every 5 minutes, the first after the startup rush: the nightly batch needs the night window or an idle moment
  log.info('agents', judging.on ? 'judge samples scheduled' : 'judge samples off', { data: { why: judging.why } });
  const judgeTimer = judging.on ? every('judge', judgeTick, 5 * 60_000) : null;
  judgeTimer?.unref();
  const lifecycleTimer = prodPollers ? every('lifecycle', () => loop.tick(), 10_000) : null;
  lifecycleTimer?.unref();
  // approved work goes on by itself (ADR 0238): a thread with a recorded decision nothing moves is told to the
  // Orchestrator; a closed chat of it with unread mail is reopened
  const workDriver = new WorkDriver({ works: () => workflows.projection(), chats: () => manager.list(), tell: n => wake.stalledWork(n), withdraw: id => wake.unstalled(id),
    mailWaiting: chatId => mail.hasWork(chatId), wake: (chatId, text) => manager.send(chatId, text, undefined, false, 'App', false, { kind: 'app' }) });
  // a chat's own next turn (agent_wake_later, ADR 0238): kept across restarts, sent by the same minute tick
  const wakeLater = new WakeLater({ file: path.join(ctx.userData, 'wake-later.json'), chats: () => manager.list(),
    send: (chatId, text) => manager.send(chatId, text, undefined, false, 'App', false, { kind: 'app' }) });
  addChatTools([wakeLater.tool()]);
  wake.useWakeLater(chatId => wakeLater.list().some(e => e.chatId === chatId)); // a Strategist with its own wake-up set is not stopped
  // single entry (ADR 0239): a work chat's Sì/No question goes to the user through the Orchestrator's conversation, and
  // the user's own «sì» / «no» there (PC, phone, Remote Control) answers it
  // a command a chat left, decided away from the PC (ADR 0259 §4: Telegram's Sì, a relayed «sì»): the same run as Esegui
  // (runner checks: a block of that message; production only after the user saw it whole and said yes, ADR 0275)
  // the run-time guard (ADR 0299) away from the PC: an identical command still running is never started, its words go
  // back; one that ended recently runs on the user's second «sì» to the same request (his one confirmation)
  const rerunAsked = new Map<string, number>();
  const awayCommands: PhoneCommands = {
    pending: () => asks.pending(),
    run: (chatId, requestId, confirmProd) => {
      const c = asks.pending().find(p => p.chatId === chatId && p.id === requestId)?.command;
      if (!c) throw new Error('Questa richiesta non è più aperta.');
      for (const [k, at] of rerunAsked) if (Date.now() - at > 30 * 60_000) rerunAsked.delete(k);
      const key = `${chatId}#${requestId}`, asked = rerunAsked.get(key);
      const confirmRerun = asked !== undefined && Date.now() - asked < 30 * 60_000;
      const run = runner.start({ chatId, itemId: c.itemId, code: c.code, ...(c.lang ? { lang: c.lang } : {}), ...(confirmProd ? { confirmProd: true } : {}), ...(confirmRerun ? { confirmRerun: true } : {}) });
      if (run.already === 'running') throw new Error(alreadyRunningText(run, manager.list().find((x: ChatSummary) => x.id === run.chatId)?.title ?? run.chatId, Date.now()));
      if (run.already === 'done') { rerunAsked.set(key, Date.now()); throw new Error(`${rerunText(run, Date.now())} Un altro «sì» lo rilancia.`); }
      rerunAsked.delete(key);
      asks.ran(run.chatId, run.itemId, run.code, run.state !== 'running');
    },
    dismiss: (chatId, requestId) => asks.dismiss(chatId, requestId),
  };
  const relay = new QuestionRelay({ chats: () => manager.list(), pending: () => manager.pending(), items: id => manager.items(id),
    answer: (chatId, requestId, a, by) => manager.answer(chatId, requestId, a, by),
    notify: (orchestratorId, text) => { void manager.send(orchestratorId, text, undefined, false, 'App', false, { kind: 'app' }).catch(() => {}); },
    commands: awayCommands });
  relayRef.current = relay;
  // while Remote Control is on, the app takes each question to the phone itself (ADR 0376)
  const remotePush = new RemoteQuestionPush({ chats: () => manager.list(), pending: () => manager.pending(),
    relay: (orchestratorId, chatId) => relay.relay(orchestratorId, chatId, { remote: true }),
    busy: orchestratorId => relay.busy(orchestratorId), holds: (chatId, requestId) => relay.holds(chatId, requestId),
    tell: (orchestratorId, text) => manager.send(orchestratorId, text, undefined, false, 'App', false, { kind: 'app' }).then(() => undefined) });
  remotePushRef.current = remotePush;
  const remoteTimer = prodPollers ? every('remote-questions', () => { try { remotePush.retry(); } catch (e) { log.warn('chats', 'remote questions sweep failed', { cause: errText(e), hint: 'the next sweep tries again' }); } }, 30_000) : null;
  remoteTimer?.unref();
  addChatTools([relay.tool()]);
  ctx.emitter.tap((channel, payload) => {
    if (channel !== 'chat:item') return;
    const { chatId, item, replace } = payload as EventMap['chat:item'];
    // his pick in the Orchestrator's own question panel, for a question relayed while he writes from Remote Control (#425)
    if (item.kind === 'tool') { if (item.status !== 'running' && manager.list().find(c => c.id === chatId)?.isOrchestrator) void relay.toolAnswered(chatId, item); return; }
    if (replace || item.kind !== 'user' || item.from || !manager.list().find(c => c.id === chatId)?.isOrchestrator) return;
    // Remote Control's echo of what he typed on the phone (Telegram's went through send): his last message too (ADR 0275)
    if (item.via === 'phone') manager.noteUserSaid(chatId, item.text);
    // Telegram ('phone') hides commands; Remote Control ('remote') shows the Orchestrator's reply whole, as the PC (#390)
    void relay.userSaid(chatId, item.text, item.via === 'phone' ? item.remote ? 'remote' : 'phone' : undefined);
  });
  const workDriverTimer = prodPollers ? every('work-driver', () => {
    try { wakeLater.tick(); workDriver.tick(); } catch (e) { log.warn('workflows', 'approved-work check failed', { cause: errText(e), hint: 'the next minute retries' }); }
  }, 60_000) : null;
  workDriverTimer?.unref();
  // a role chat's route says how its active version has done so far
  const agentStats = (agentId: string, version: number) => agentStatsLine(runMetrics(manager.runs.list(), { rollups: manager.runs.rolledUp() }).find(m => m.agentId === agentId)?.versions.find(v => v.version === version));
  const recordings = new RecordingStore(path.join(ctx.userData, 'recordings'));
  // configuration changes not applied yet (ADR 0361): each keeps its panel until the user answers it
  const pendingConfig = new PendingConfig({ file: path.join(ctx.userData, 'config-pending.json'), emit: (ch, p) => ctx.emitter.emit(ch, p),
    owner: id => manager.list().find(c => c.isOrchestrator && !c.closedAt)?.id ?? id,
    words: (id, text) => { void chats.send(id, text).catch(e => log.warn('appctl', 'the user\'s words on a held change not delivered', { chat: id, cause: errText(e), hint: 'the panel stays open' })); },
    apply: c => {
      if (c.area === 'setting') {
        const r = brain.requestSetting(c.key, c.value, { by: 'user', chatId: c.chatId, ...(c.reason ? { reason: c.reason } : {}), direct: true });
        if ('error' in r) throw new Error(r.error);
        return;
      }
      const p = agents.list().profiles.find(x => x.id === c.agentId);
      if (!p) throw new Error(`ruolo sconosciuto: ${c.agentId ?? ''}`);
      agentPacks.learning.save(changedDraft(p, c.key, c.value), p.id, roleReason(c.reason));
    } });
  const appDeps: Parameters<typeof attachAppTools>[1] = { workflows, away: { on: awayOn, log: e => awayLog.add(e) }, recordings, news: { state: () => news.state(), editEdition: e => news.editEdition(e), editSources: e => news.editSources(e), testSource: u => news.testSource(u), refresh: id => news.refresh(id), mark: m => news.mark(m) }, runFeedback, priceOf, contextSince: id => manager.contextSince(id), resolveRole: (req, o) => resolveStart(req, o), creditOf: (engine, model) => credits.verdict(engine, model), creditFresh: () => credits.freshAll(), agentLearning: agentPacks.learning, chats, browser, brain, agents: () => agents.list(), window: ctx.window, version: app.getVersion(), runs: chatId => runner.list(chatId), commandAsks: () => asks.pending(), emitUi: cmd => ctx.emitter.emit('ui:command', cmd), tasks: () => tasks.get(), topics: { list: () => orchestratorTopics.list(manager.orchestratorId()).topics, messages: l => orchestratorTopics.messages(l), rename: (from, to) => orchestratorTopics.rename(manager.orchestratorId(), from, to), setOpen: (l, open) => orchestratorTopics.setOpen(manager.orchestratorId(), l, open) }, activities: { state: () => activities.state(), save: a => activities.save(a), enable: a => activities.enable(a), remove: a => activities.remove(a), run: a => activities.run(a), history: a => activities.history(a.id), pause: a => activities.pause(a) }, agentStats, skillTools, brainScripts: { scripts: brainScripts, changelog: brainChangelog }, plans,
    // app_config (ADR 0149): each area through the module the app's own page uses
    config: {
      held: pendingConfig,
      view: { read: () => readUi(ctx.window(), 'typeof window.__sbView === "function" ? window.__sbView() : null'), apply: patch => readUi(ctx.window(), `typeof window.__sbSetView === "function" ? window.__sbSetView(${JSON.stringify(JSON.stringify(patch))}) : null`) },
      agents: { list: () => agents.list(), save: (draft, id, reason) => agentPacks.learning.save(draft, id, reason), history: id => agents.history(id), restore: (id, version) => agents.restoreVersion(id, version), presetsOf: p => agents.presetsOf(p), levelsOf: p => agents.levelsFor(p) },
      mcp: { state: () => mcpServers.state(), save: a => mcpServers.save(a), setAccess: a => mcpServers.setAccess(a),
        agentSave: (def, previousId) => mcpServers.agentSave(def, previousId), agentRemove: id => mcpServers.agentRemove(id), agentAccess: (role, server, access) => mcpServers.agentAccess(role, server, access),
        undo: key => mcpServers.undo(key), test: id => mcpServers.test(id) },
      // connector changes (ADR 0207): a feed card with «Annulla»; the add form opened prefilled (no secret in it)
      announce: e => brain.publish([e]),
      openForm: draft => ctx.emitter.emit('ui:command', { action: 'mcpDraft', value: JSON.stringify(draft) }),
      later: { get: () => later.get(), set: on => later.set(on) },
      // Il mio profilo (ADR 0207): the page's own reader and writer of me.md (stateless: each save checks the revision)
      profile: (() => { const p = new ProfileService({ root: () => brain.settings().brainRoot, template: (() => { try { return fs.readFileSync(path.join(app.getAppPath(), 'brain-template', 'me.template.md'), 'utf8'); } catch { return ''; } })() }); return { get: () => p.get(), save: req => p.save(req) }; })(),
    } };
  // brain_edit: the Orchestrator's small brain edit, committed, with «Annulla» (ADR 0370)
  appDeps.brainEdit = new BrainQuickEdit({ root: () => brain.info().brainRoot, journalFile: path.join(ctx.userData, 'brain-quick-edits.json'), git: brainGit, lint: brainLint(electronNode()), hooks: brainHooks(os.homedir()), changelog: brainChangelog, changed: () => ctx.emitter.emit('brainmodel:changed', undefined) });
  attachAppTools(mcp, appDeps, source, false, orchestratorTokens, { compact: id => manager.chatToolsCompact(id), served: (id, names) => manager.appToolsServed(id, names) });

  // Task page: the brain's read-only devops-me.mjs as a Node child (no AI, no tokens); on a timer only when turned on
  const node = electronNode();
  const tasks = new TaskService({
    file: path.join(ctx.userData, 'tasks.json'),
    brainRoot: () => brain.info().brainRoot,
    settings: () => brain.settings().tasks,
    run: (script, args, cwd, ms) => runNode(node, script, args, cwd, ms),
    emit: st => ctx.emitter.emit('tasks:state', st),
    feed: events => brain.publish(events),
  });
  brain.onSettingChange(c => { if (c.key.startsWith('tasks.') || c.key === 'brainRoot') tasks.schedule(); });
  tasks.schedule();
  // the Task data (brief, quality gate, chips) must not depend on a DevOps activity being on (ADR 0374): at the app start and when
  // the morning brief opens it is read again if older than 30 min, at zero tokens and with no notification (no timer of its own)
  const refreshTasksIfOld = (): void => {
    if (process.env.SB_TEST === '1') return;
    const at = tasks.get().at;
    if (at === null || Date.now() - at > 30 * 60_000) void tasks.refresh().catch(() => undefined);
  };
  refreshTasksIfOld();
  // Qualità page's app half (/api/quality): this app's turns, the PRs of the last DevOps read, the brain's bug-reopen.mjs
  // the user's corrections, counted by the app when he sends a message (ADR 0197): the Qualità card's numerator
  const userCorrections = new UserCorrectionStore({ file: path.join(ctx.userData, 'user-corrections.json'), detect: text => hybrid.detectCorrection(text), runs: () => manager.runs.list() });
  const quality = new Quality({
    logDir: path.join(ctx.userData, 'logs'), cacheFile: path.join(ctx.userData, 'quality-reopen.json'), brainRoot: () => brain.info().brainRoot,
    tasks: () => tasks.get(), run: (script, args, cwd, ms) => runNode(node, script, args, cwd, ms), corrections: () => userCorrections.summary(),
  });
  brain.serveApi('/api/quality', q => quality.get({ fresh: q.get('fresh') === '1' }));
  brain.serveApi('/api/agents/analytics', () => manager.analytics.readModel());

  // "Skill e agenti" (ADR 0018): the user's ~/.claude and ~/.cursor (SB_SKILLS_HOME: a fixture home for tests), the
  // brain folder and the chats' folders; deletes go to the Recycle Bin (tests delete for real)
  const skills = new SkillsService({
    home: process.env.SB_SKILLS_HOME || os.homedir(),
    roots: () => [brain.info().brainRoot, ...chats.list().map(c => c.cwd)],
    trash: p => (process.env.SB_TEST ? fs.promises.rm(p, { recursive: true, force: true }) : shell.trashItem(p)),
  });

  // hidden read-only sessions on an engine the user turned on, with the app's own logins and keys (compare/headless.ts):
  // the one-shot jobs below use them (the brain's comparison queue they were built for went, ADR 0201)
  const headless = new HeadlessRunner({
    userData: ctx.userData, settings: () => brain.settings(), keyFor: h => engines.keyFor(h), enginePaths: () => enginePathsFromEnv(), appVersion: app.getVersion(), registry: () => brain.modelRegistry(),
    // the other side's answers and the verdicts: never read by a run, whatever the brain lists
    denyRead: () => { const root = brain.info().brainRoot; return root ? [path.join(root, 'reviews', 'compare')] : []; },
  });
  // «Attività pianificate» (ADR 0374): its own minute timer starts here, only while the app is open
  const activities = buildActivities(ctx, brain, headless, mcpServers, wake, tasks);
  activities.start();
  const oneShot = new OneShotService({ userData: ctx.userData, profile: id => agents.list().profiles.find(p => p.id === currentRoleId(id)),
    settings: () => brain.settings(), registry: () => brain.modelRegistry(),
    hasKey: id => engines.hasKey(id), addApiSpend: (id, usd) => engines.addSpend(id, usd), fallback: () => brain.settings().jobs?.fallback ?? 'auto',
    headless, text: engines.text, runs: manager.runs });
  // the topic of a message the rules are not sure of (ADR 0369): one light one-shot, never in a test run
  if (!process.env.SB_TEST) orchestratorTopics.setClassifier(async (system, prompt) => {
    const r = await oneShot.runOnce({ agentId: 'artisan', purpose: 'topic', light: true, system, prompt, maxOutputTokens: 40, timeoutMs: 60_000 });
    return r.ok ? r.text : null;
  });
  // a topic's clear name (ADR 0375): the Orchestrator's items follow; the topics named from their first words before it
  // get theirs once, a little after the start (never in a test run: the classifier is unset there)
  orchestratorTopics.setRenamed((from, to) => { manager.renameTopicItems(from, to); });
  if (!process.env.SB_TEST) setTimeout(() => { void orchestratorTopics.nameOld(manager.orchestratorId()); }, 45_000).unref?.();
  // the little people's lines of the day (ADR 0305): three light one-shots a day per language on the Artisan's engine
  // (twice when the first try was not whole), when the setting is on; never in a test run
  const quips = new DailyQuipsService({ file: path.join(ctx.userData, 'quips-daily.json'), runOnce: r => oneShot.runOnce(r), on: () => !process.env.SB_TEST && brain.settings().quipsDaily !== false });

  // GitHub sync outcomes + product changes in the brain (stable instance only, never in tests): src/main/sync.ts
  let sync: ProductSync | null = null;
  if (releaseId() && !process.env.SB_TEST && process.env.SB_NO_SYNC !== '1') {
    sync = new ProductSync({ base: sharedDir(), brainRoot: () => brain.info().brainRoot, brain, nodeExe: process.execPath });
    sync.start();
  }

  // the Brain pages (ADR 0077): skills and their agents, rules, memory; maintenance jobs with a change log and undo
  const brainModel = new BrainModelService({ userData: ctx.userData, root: () => brain.info().brainRoot, home: process.env.SB_SKILLS_HOME || os.homedir(),
    catalog: agents, packs: agentPacks.packs, learning: agentPacks.learning, runs: () => manager.runs.list(), runsRevision: () => manager.runs.revision,
    correctionsSince: () => userCorrections.afterReportSince(),
    emit: () => ctx.emitter.emit('brainmodel:changed', undefined), auto: !process.env.SB_TEST || process.env.SB_BRAIN_JOBS === '1',
    // the Memoria hub's trash (ADR 0122): a script's file, and the Script tab told at once
    scripts: { file: id => brainScripts.get(id).path, changed: () => { brainScripts.invalidate(); ctx.emitter.emit('scripts:changed', undefined); } },
    // the brain upgrade (ADR 0116): Artisan, with no tools, says which notes' excerpts belong in a new place of the layout
    appVersion: () => app.getVersion(),
    upgradeAsk: async (system, prompt) => { const r = await oneShot.runOnce({ agentId: 'artisan', purpose: 'upgrade', system, prompt, maxOutputTokens: 1200, timeoutMs: 90_000 }); return { ok: r.ok, text: r.text, ...(r.reason ? { reason: r.reason } : {}) }; },
    // the pass the user starts reads the app logs (#150) and makes cards of what it found (ADR 0132)
    logDir: () => log.folder,
    findings: logs => researchRef.current?.afterPass(logs) ?? { bugs: 0, forget: 0 },
    // a pass the app ran by itself: a quiet feed event with Annulla (ADR 0102)
    applied: changes => { const e = maintenanceEvent(changes); if (e) brain.publish([e]); } });
  // its cached state (ADR 0186) is read again after whatever the Brain pages refresh on
  ctx.emitter.tap(ch => { if (ch === 'brainmodel:changed' || ch === 'agents:changed') brainModel.invalidate(); });
  // a role chat out of credits moves by itself to the first model with room of its level (ADR 0346, 0348, 0354): at each
  // change of the catalog, of a waiting chat, of a usage reading and at the end of a pause or a spent window
  const creditWait = creditWaitWatch({ chats: manager, card: (roleId, ask, o) => agents.cardNow(roleId, ask, o), claim: (on, owner) => credits.claim(on.engine, on.model, owner), release: (on, owner) => credits.release(on.engine, on.model, owner),
    levelsKey: roleId => { const p = agents.list().profiles.find(x => x.id === roleId); return p ? JSON.stringify(agents.levelsFor(p)) : ''; } });
  creditWaitRef.current = creditWait;
  // a new order or threshold counts from the next start (ADR 0361): the role pages read it, and a waiting chat may move
  ctx.emitter.tap((ch, payload) => { if (ch === 'settings:changed' && ['engineOrder', 'engineThresholds'].includes((payload as SettingChange).key)) agents.refresh(); });
  ctx.emitter.tap((ch, payload) => { if (ch === 'agents:changed' || (ch === 'chat:updated' && (payload as ChatSummary | undefined)?.creditWait)) creditWait(); });
  brainModelRef.current = brainModel;
  // the skill library (ADR 0241): the Memoria «Skill» tab and the Orchestrator's skill tools; the app's skills are the
  // rendered copy a brain the app made loads at launch (agents/pack/wiring.ts sharedSkills)
  const skillLibrary = new SkillLibrary({ root: () => brain.info().brainRoot, home: process.env.SB_SKILLS_HOME || os.homedir(),
    appSkills: () => { const r = brain.info().brainRoot; if (!r || !isProduct(r)) return null; try { return appSkillsIn(ensureTools(r)); } catch { return null; } },
    changes: () => brainModel.log, undo: id => { brainModel.rollback(id); }, roles: () => agents.list().profiles, link: (s, r, on) => { brainModel.link(s, r, on); },
    runs: () => manager.runs.list(), unify: !process.env.SB_TEST, assetsBackup: path.join(ctx.userData, 'backups', 'scripts-queries'),
    changed: () => { brainScripts.invalidate(); ctx.emitter.emit('brainmodel:changed', undefined); ctx.emitter.emit('scripts:changed', undefined); ctx.emitter.emit('queries:changed', undefined); } });
  skillLibraryRef.current = skillLibrary;
  appDeps.skillLibrary = skillLibrary;
  // the old scripts/ and queries/ move into their skills at launch (ADR 0263), not only when the Skill page opens
  void skillLibrary.ready().then(() => brainScripts.invalidate());
  // the one-click maintenance (ADR 0132, 0153): the free cleanup, the invisible research chat, its cards in Proposte
  const issuesUrl = issuesUrlOf(app.getAppPath()), appIssuesUrl = () => issuesUrl;
  const research = new ResearchService({ userData: ctx.userData, lang: uiLang, root: () => brain.info().brainRoot, appVersion: () => app.getVersion(), issuesUrl: appIssuesUrl, appDir: () => app.getAppPath(),
    // engines that are on, read files (an API engine has no tools here) and report their cost (the cap is enforced on
    // it: Codex and the ACP engines report none, so the research would run to the hour with "0 $" on screen)
    engines: () => engineInfos().filter(e => e.kind !== 'api' && e.caps.cost && e.caps.tools && engineOn(brain.settings(), e.id)).map(e => ({ harness: e.id, label: e.label, web: true, effort: e.caps.effort })),
    // the Claude CLI's «opus» is its strongest model, whatever its version; the others start on their CLI's default
    bestModel: h => (engineOf(h)?.kind === 'claude' ? 'opus' : null),
    runs: () => manager.runs.list(), roles: () => agents.list().profiles.filter(p => p.scope === 'role'),
    openIssues: repo => issueSnapshot(repo, undefined, undefined, hiddenRun()),
    // every chat and work thread since the previous maintenance (ADR 0257), newest first
    conversationList: since => manager.list().filter(c => !c.research && c.updatedAt >= since).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, CONVERSATIONS_MAX)
      .map(c => ({ id: c.id, title: c.title, kind: c.isOrchestrator ? 'orchestrator' : c.parentId ? `work thread of ${c.parentId}` : 'chat' })),
    lessons: { noted: () => skillLessons.noted(), reviewed: (shown, droppedShown) => { skillLessons.reviewed(shown, droppedShown); }, dropped: () => skillLessons.dropped() },
    conversationRead: id => manager.items(id),
    brain: { state: () => brainModel.state(), apply: p => brainModel.applyResearch(p), noise: (key, known) => { brainModel.noise(key, known); }, maintain: () => brainModel.maintain(), outcomes: () => brainModel.checkOutcomes() },
    chats: { create: req => manager.create(req, 'app'), get: id => manager.list().find(c => c.id === id), stop: id => manager.stop(id) },
    // an approved «Apri issue» card: gh with the user's own login, else GitHub's new-issue page already filled in; an
    // agent's hidden run never reaches GitHub (it records the page like any link it would open)
    issues: { open: (repo, issue, o) => openIssue(repo, issue, hiddenRun()
      ? { run: () => Promise.reject(new Error('hidden run')), openUrl: async url => { hiddenOpened.push(`external ${url}`); } }
      : { run: ghRun, openUrl: url => shell.openExternal(url) }, o) },
    saveIdea: idea => saveAiIdea({ root: brain.info().brainRoot, userData: ctx.userData, ...idea, source: 'Manutenzione' }),
    changed: () => ctx.emitter.emit('maintenance:changed', undefined),
    done: d => ctx.emitter.emit('maintenance:done', d),
    // ADR 0195: the candidate brain (one card, one change) and the revised role text as a trial version
    candidates: { input: () => brainModel.candidateInput(), apply: (meta, writes, forget) => brainModel.applyCandidate(meta, writes, forget),
      replay: c => learningReview.replayBrainCandidate(c), replayStatus: id => learningReview.replayStatus(id) },
    roleTrial: (id, text, base, reason) => {
      const p = agents.list().profiles.find(x => x.id === id && x.scope === 'role');
      if (!p) throw new Error('Ruolo non trovato.');
      if (p.activeVersion !== base) throw new Error('Il ruolo è cambiato dopo la proposta: rilancia la manutenzione.');
      agents.approveTrial(id, { ...p, instructions: text }, reason);
    } });
  researchRef.current = research;
  const learn = buildLearn(ctx, brain, tasks, headless);
  const news = buildNews(ctx, brain, headless);
  ctx.emitter.tap((channel, payload) => { if (channel === 'chat:updated') research.chatUpdated(payload as ChatSummary); });
  addChatTools(researchTools(research));
  const replayRoot = () => { const root = brain.info().brainRoot; return root ? fs.realpathSync(root) : null; };
  const executeReplay = replayExecutor({ root: replayRoot, runs: () => manager.runs.list(),
    roleEngine: role => agents.list().profiles.find(p => p.id === role)?.engine ?? 'claude',
    create: request => manager.create(request, 'app'), feedback: args => runFeedback.recordFeedback(args, 'evaluation-replay') });
  const learningReview = new LearningReviewService({ lessonSources: () => agentPacks.learning.waiting().flatMap(p => p.assessment?.state === 'supported' ? p.assessment.sources.map(source => source.runId) : []), userData: ctx.userData, root: replayRoot, log: brainModel.log, runs: () => manager.runs.list(),
    execute: request => { if (request.brainRoot !== replayRoot()) throw new Error('Brain changed before replay.'); return executeReplay(request); } });
  brainModel.start();
  // the morning block ("Mentre eri via", ADR 0102): zero tokens, from what the app holds
  const morning = new MorningService({ file: path.join(ctx.userData, 'morning.json'), chats: () => manager.list(), runs: () => manager.runs.list(),
    pending: () => manager.pending().length + asks.pending().length,
    approvals: () => agents.list().profiles.filter(p => p.scope === 'role' && p.trial).length + lifecycleApi.read({}).proposals.filter(p => p.kind === 'tier').length,
    tasks: () => tasks.get(), refreshTasks: () => refreshTasksIfOld(), changes: () => brainModel.changes(), api: p => brain.api(p),
    stallMin: () => checkedDelegation(brain.settings().delegation).stallMin, lastEventAt: id => manager.lastEventAt(id) });

  return {
    creditRetry: pool => credits.retry(pool),
    workflows, brainModel, research, memoryReview, learningReview, queries: brainQueries,
    morning,
    mcpServers,
    judging: { estimate: now => judgingEstimate(manager.runs.list(), now, { shares: judgeShares(), capUsd: Number(brain.settings().judgingCapUsd) || DEFAULT_CAP_USD, lastBatch: judgeSampler.lastBatch() }) },
    phonePort: createPhonePort(manager, ctx.emitter, awayCommands),
    worktreePool,
    chats, browser, recordings, learn, news, activities, plans, brain, mcp, addChatTools, runner, asks, pendingConfig, briefYes: (id: string, ask: string) => artifacts.briefYes(id, ask), wake, heldNews, tasks, skills, skillLibrary, skillLessons, source, later, engines, modelLists, agents, runFeedback, agentLifecycle: lifecycleApi, agentPacks, oneShot, agentRuns: manager.runs, autoClose: autoCloseService, hybrid, quips, userCorrections,
    updateChats: {
      problem: () => manager.updateReadiness() ?? (runner.list().some(r => r.state === 'running') ? 'Un comando è ancora in esecuzione.' : asks.pending().length ? 'Ci sono comandi da verificare prima di aggiornare.' : null),
      checkpoint: () => manager.checkpointForUpdate(),
    },
    setup: new SetupService(ctx.userData, chats.list().length > 0 || !!brain.settings().brainRoot),
    // computed once in the background at start (spawning the CLIs takes seconds); cli:status gives a fresh one
    cli: () => cliCache ? { ...cliCache, ...engineReadiness() } : Object.keys(engineReadiness()).length ? engineReadiness() : null,
    shutdown: async () => { stopSourceCheck(); stopPrune?.(); news.dispose(); activities.stop(); plans.stop(); mcpServers.stop(); brainModel.stop(); clearInterval(autoCloseTimer); if (worktreeFirst) clearTimeout(worktreeFirst); if (worktreeTimer) clearInterval(worktreeTimer); if (lifecycleTimer) clearInterval(lifecycleTimer); if (workDriverTimer) clearInterval(workDriverTimer); if (remoteTimer) clearInterval(remoteTimer); hybrid.stop(); userCorrections.flush(); orchestratorTopics.flush(); engines.stop(); modelLists.stop(); sweeper.stop(); stopHealth(); artifacts.stop(); sync?.stop(); mail.stop(); asks.stop(); wake.stop(); results.stop(); runner.shutdown(); tasks.shutdown(); await Promise.allSettled([chats.shutdown(), browser.shutdown(), brain.shutdown()]); },
    killNow: () => { manager.killAll(); runner.shutdown(); },
  };
}
