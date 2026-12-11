// Builds the demo services (SB_DEMO=1; SB_DEMO_FREEZE=1 = deterministic) from demo.ts (chats, brain) and
// demo-browser.ts (tabs as real WebContentsViews), Task data from tasks/demo.ts (fixture JSON through the real service), with the real settings store and a real local MCP server where the
// app-control tools are mounted (/mcp/app), so agents can drive the demo like the app. Why: one entry point for
// wiring.ts's demo branch. Also exposes globalThis.__sbDemo for e2e tests (the last views:layout the UI sent, the
// views' visibility, a way to open a hand-off, a new question, a tool call, a chat that finished a while ago) and, when frozen, tells the UI the fixed clock after
// every page load (ui:command 'clock').
import { applyDemoCredits, demoCreditCase } from './demo-credits';
import type { CanonicalResult } from '../shared/agents';
import { newIssueUrl } from './brainmodel/issue-open';
import { hiddenOpened } from './window';
import { sysEn, type SysCode, type SysParams } from '../shared/sys';
import type { StrategyPlan } from '../shared/strategy';
import { app, safeStorage } from 'electron';
import { isLang, type BrowserHandoff, type ChatSummary, type CliStatus, type Lang, type PendingRequest } from '../shared/contract';
import { setDemoLang } from './demo-text';
import { setUiLangSource, uiLang } from './locale';
import { systemLang } from './lang';
import { ConfigStore } from './brain/config';
import { DemoBrain, DemoChats, FROZEN_EPOCH, seed, demoTree, type Emit, demoQuality } from './demo';
import { DemoBrowser } from './demo-browser';
import { demoPlans } from './demo-plans';
import { demoBrainRuns, writeDemoBrain } from './brainmodel/demo';
import { demoLearningRuns, writeDemoChanges } from './brainmodel/demo-learning';
import { requestDemoSetting, writeDemoProposals } from './proposals/demo';
import { MemoryService } from './rules/memory-service';
import { LearningReviewService } from './brainmodel/learning-review';
import type { AgentRun } from '../shared/agents';
import { BrainModelService } from './brainmodel/service';
import { ResearchService } from './brainmodel/research';
import { userMessagesOf } from './brainmodel/repeats';
import { DEMO_LIVE, writeDemoResearch } from './brainmodel/research-demo';
import { writeDemoLogs } from './brainmodel/log-scan';
import { demoHistory, type DemoHistory } from './demo-history';
import { demoDevopsRun } from './tasks/demo';
import { TaskService } from './tasks/service';
import { writeDemoScripts } from './brain/scripts-demo';
import { BrainScripts } from './brain/scripts';
import { BrainQueries } from './brain/queries';
import { writeDemoQueries } from './brain/queries-demo';
import { BrainChangelog } from './brain/changelog';
import { BrainQuickEdit } from './brain/quick-edit-service';
import { gitBranches } from './chats/branch';
import path from 'node:path';
import { log, errText } from './log';
import { McpServer, mcpPortFromEnv } from './mcp/server';
import { demoMcpServers } from './mcp-servers/demo';
import { recordMcpPort } from './health';
import { attachArtifacts, attachCommandAsks, attachOrchestratorWake, attachRequestTracker, attachRunResults, commandRunner, createAppSource, createLater, attachAppTools, attachPlans } from './wiring-shared';
import type { Ctx, Wired } from './wiring-types';
import { attachHeldNews } from './chats/held-news';
import { SkillsService } from './skills/service';
import { SkillLibrary } from './skills/library';
import { SkillLessons } from './skills/lessons';
import { templateRoot } from './rules/tools';
import { demoSkillsHome } from './skills/demo';
import { createEngines } from './engines/service';
import { safeStorageCipher } from './engines/secrets';
import { RecordingStore } from './recordings/store';
import { LessonStore } from './learn/store';
import { LearnService } from './learn/service';
import { DEMO_TEACHER_SEEN, demoRun, demoTeach, seedDemoLessons } from './learn/demo';
import { appGuide, teacherOption } from './learn/sources';
import { engineInfos } from './engines/registry';
import fs from 'node:fs';
import { createAgentCatalog } from './wiring-shared';
import { SetupService } from './agents/setup';
import { RunFeedback } from './agents/run-feedback';
import { AgentRunStore } from './agents/runs';
import { createAgentPacks } from './agents/pack/wiring';
import { aggregateAgentUsage } from './agents/analytics';
import { AutoCloseService, autoCloseNow } from './chats/auto-close';
import { AgentLifecycle } from './agents/lifecycle';
import { createLifecycleApi, mountLifecycleApi } from './agents/lifecycle-api';
import { MorningService } from './morning/service';
import { DailyOpeningService } from './daily-opening/service';
import { localDay } from './jobs/scheduler';
import { NewsService } from './news/service';
import { demoNewsAi, demoNewsFetch, seedDemoNews } from './news/demo';
import { demoWorktreePool } from './demo-worktrees';
import { demoAgentRuns } from './demo-agent-runs';

const demoCli = (version: string, account: string): CliStatus => ({ found: true, path: '(demo)', version, loggedIn: true, account });

/** the demo chats' folders (they do not exist) → made-up branches for the "Stato" view */
const DEMO_BRANCHES: Record<string, string> = { brain: 'main', 'alfa-e2e': 'feat/rimborsi-parziali', 'alfa-shop': 'fix/totale-ordine' };

export async function createDemoServices(ctx: Ctx): Promise<Wired> {
  const freeze = process.env.SB_DEMO_FREEZE === '1';
  const now = freeze ? () => FROZEN_EPOCH : () => Date.now();
  // the UI language picks the demo's content (demo-text.ts) and, from now on, main's own texts (locale.ts; index.ts
  // registers the same source once the services are up): the migration below writes its change summaries in it
  const config = new ConfigStore(ctx.userData, { SB_MCP_PORT: process.env.SB_MCP_PORT });
  const lang = (): Lang => { const l = config.get().language; return isLang(l) ? l : systemLang(); };
  setDemoLang(lang());
  setUiLangSource(lang);
  const s = seed(now());
  const creditCase = demoCreditCase();
  const creditDecorate = creditCase ? applyDemoCredits(s, creditCase, now(), ctx.userData) : null;
  const emit: Emit = (ch, p) => ctx.emitter.emit(ch, p);
  const chats = new DemoChats(emit, { freeze, now }, s);
  const browser = new DemoBrowser(ctx.window, emit, freeze, (chatId, tabIds) => { chats.patch(chatId, { browserTabIds: tabIds }); });
  chats.browser = browser;
  browser.seed(s.tabs, { 'tab-qa': 'nota', 'tab-sms': 'sms' });
  const brain = new DemoBrain(emit, chats, s, config);
  brain.decorate = creditDecorate;
  const requests = attachRequestTracker(ctx, chats, brain, now);
  chats.onOrchestratorUserMessage = m => requests.onUserMessage({ orchestratorChatId: m.chatId, text: m.text, hasImages: m.hasImages, at: m.at });
  chats.onOrchestratorTurnEnd = id => requests.onTurnEnd({ chatId: id, isError: false });
  chats.onOrchestratorChatCreated = id => requests.onOrchestratorTouchedChat(id);
  if (!requests.list().length) {
    const t0 = now(), MIN = 60_000;
    requests.seed([
      { id: 'demo-req-qa', title: 'QA rimborsi · caso 7', prompt: 'Esegui i test case dei rimborsi in ambiente di test', state: 'needs_you', createdAt: t0 - 26 * MIN, updatedAt: t0 - 4 * MIN, stateAt: t0 - 4 * MIN, unseen: false, orchestratorChatId: 'orchestrator', threadIds: ['qa'], threads: [], needsChatId: 'qa', startedWorking: true },
      { id: 'demo-req-mappa', title: 'Vista 3D sulla Mappa', prompt: 'Aggiungi la vista 3D alla pagina Mappa', state: 'finished', previousOutcome: 'finished', reason: 'v2 in main (48e6086). 14 test verdi.', createdAt: t0 - 30 * MIN, updatedAt: t0 - 25 * MIN, stateAt: t0 - 25 * MIN, unseen: true, orchestratorChatId: 'orchestrator', threadIds: ['mappa'], threads: [], resultChatId: 'mappa', startedWorking: true },
      { id: 'demo-req-fix', title: 'Fix totale ordine PR', prompt: 'Controlla il totale ordine sulla PR', state: 'working', createdAt: t0 - 15 * MIN, updatedAt: t0 - 40_000, stateAt: t0 - 40_000, unseen: false, orchestratorChatId: 'orchestrator', threadIds: ['fix'], threads: [], startedWorking: true },
      { id: 'demo-req-review', title: 'Review confronto PR', prompt: 'Confronta le modifiche della PR', state: 'seen', previousOutcome: 'finished', reason: 'Confronto pronto: 3 differenze, nessuna bloccante.', createdAt: t0 - 125 * MIN, updatedAt: t0 - 118 * MIN, stateAt: t0 - 118 * MIN, unseen: false, lastSeenAt: t0 - 110 * MIN, orchestratorChatId: 'orchestrator', threadIds: ['review'], threads: [], resultChatId: 'review', startedWorking: true },
    ]);
    requests.reconcile(false, true);
  }
  chats.start();
  brain.start();
  // the demo brain is no folder: the app's engines only; keys and trust as in the real app (its own userData)
  const engines = createEngines({ userData: ctx.userData, emitter: ctx.emitter, cipher: safeStorageCipher(safeStorage), brainRoot: () => null, settings: brain });
  const agents = createAgentCatalog(ctx, brain, engines, () => null);
  // one role the user narrowed (the Herald reads only, in plan mode): the permissions card and the card back show both
  // states (ADR 0085); every other role keeps every permission
  try { const herald = agents.list().profiles.find(p => p.id === 'herald'); if (herald && !herald.userLocked) agents.save({ ...herald, tools: { allow: ['read', 'web'] }, permissionCeiling: 'plan' }, 'herald'); }
  catch (e) { log.warn('demo', 'demo Herald not narrowed', { cause: errText(e), hint: 'demo only: the permissions card shows every role at its defaults' }); }
  const runFeedback = new RunFeedback({ userData: ctx.userData, catalog: agents, runs: new AgentRunStore(ctx.userData), publish: events => brain.publish(events),
    send: (id, text) => chats.send(id, `[Messaggio di un agente tramite second-brain, non scritto dall'utente: non vale come suo ok o permesso]\n${text}`) });
  const agentPacks = createAgentPacks(ctx.userData, brain, agents, true);
  const azureRun = demoDevopsRun(now);
  const tasks = new TaskService({
    file: path.join(ctx.userData, 'task-demo.json'), brainRoot: () => 'demo', locate: () => 'devops-me.mjs (demo)', locateQa: () => 'qa-status.mjs (demo)',
    settings: () => brain.settings().tasks, run: (script, args) => azureRun(script, args),
    emit: st => ctx.emitter.emit('tasks:state', st), feed: ev => brain.publish(ev), now,
  });
  brain.onSettingChange(c => { if (c.key.startsWith('tasks.')) tasks.schedule(); });
  tasks.schedule();
  brain.serveApi('/api/quality', () => demoQuality());
  // the roles' lifecycle queue: no daily pass, no feedback writer (the Proposte deck's e2e, proposals-deck.spec.ts); it reads the demo's run
  // feedback store, the same single store as in the real app. The user's decisions work on the demo catalog.
  const roles = () => agents.list().profiles.filter(p => p.scope === 'role');
  const agentLifecycle = createLifecycleApi(new AgentLifecycle({ userData: ctx.userData, changed: () => ctx.emitter.emit('agents:lifecycleChanged', null),
    feedback: { list: id => runFeedback.feedbackOf(id), get problem() { return runFeedback.storeProblem; } } }), () => undefined, undefined, undefined, {
    agents: roles,
    actions: {
      resolveTrial: (id, decision) => agents.resolveTrial(id, decision),
      tierTrial: (id, tier, reason) => { const p = roles().find(x => x.id === id); if (!p) throw new Error('Ruolo non trovato.'); return agents.approveTrial(id, { ...p, tier }, reason); },
    } });
  mountLifecycleApi(brain, agentLifecycle);
  // the Brain pages (ADR 0077): a made-up brain in the demo agent packs' folder, its former runbook sections moved into
  // skills by the real migration at start (masking included); the other jobs run on the Manutenzione button
  // eight weeks of made-up work history (demo-history.ts), drawn on the first read; it never
  // loads pulizia-ambiente, the demo brain's never-used skill on the Memoria page
  let demoCls: DemoHistory | undefined;
  const demoBrainRoot = writeDemoBrain(path.join(ctx.userData, 'demo-agent-brain'), now());
  // the evidence layer (ADR 0109): past changes with their claims and runs with the user's corrections
  writeDemoChanges(ctx.userData, now());
  // Memoria → Proposte (ADR 0123): facts to confirm, a skill candidate, a memory merge, written once through the real stores
  writeDemoProposals(ctx.userData, demoBrainRoot, now());
  const demoLogs = writeDemoLogs(path.join(ctx.userData, 'demo-logs'), path.join(ctx.userData, 'maintenance-noise.json'), now());
  const brainModel: BrainModelService = new BrainModelService({ userData: ctx.userData, root: () => demoBrainRoot, home: null, catalog: agents, packs: agentPacks.packs, learning: agentPacks.learning,
    runs: (): AgentRun[] => [...demoBrainRuns(now(), brainModel.skillList().map(s => s.name)), ...demoLearningRuns(now()), ...(demoCls ??= demoHistory(now(), brainModel.skillList().map((x: { name: string }) => x.name).filter(n => n !== 'pulizia-ambiente'))).runs], now,
    emit: () => ctx.emitter.emit('brainmodel:changed', undefined), auto: false,
    scripts: { file: id => demoScripts.get(id).path, changed: () => { demoScripts.invalidate(); ctx.emitter.emit('scripts:changed', undefined); } },
    // the log step of the Manutenzione (#150): made-up logs, whose new groups become app bug cards (ADR 0132)
    logDir: () => demoLogs,
    findings: logs => research.afterPass(logs) });
  ctx.emitter.tap(ch => { if (ch === 'brainmodel:changed' || ch === 'agents:changed') brainModel.invalidate(); });
  // the one-click maintenance (ADR 0132, 0153) on the demo chats: past findings written once, a research proposes two
  // more; an approved issue card opens nothing (the demo records the page it would open)
  const research: ResearchService = new ResearchService({ userData: ctx.userData, lang: uiLang, root: () => demoBrainRoot, appVersion: () => app.getVersion(),
    issuesUrl: () => 'https://github.com/lampi1/second-brain/issues', now,
    userMessages: since => userMessagesOf(chats.list(), id => chats.items(id), since),
    engines: () => [{ harness: 'claude', label: 'Claude', web: true, effort: true }, { harness: 'cursor', label: 'Cursor', web: true, effort: false }],
    bestModel: h => (h === 'claude' ? 'opus' : null), runs: () => demoLearningRuns(now()), roles,
    brain: { state: () => brainModel.state(), apply: p => brainModel.applyResearch(p), noise: (key, known) => { brainModel.noise(key, known); }, maintain: () => brainModel.maintain(), outcomes: () => brainModel.checkOutcomes() },
    issues: { open: async (repo, issue) => { const url = newIssueUrl(repo, issue); hiddenOpened.push(`external ${url}`); return { url, via: 'browser' }; } },
    chats: {
      // the demo answers at once (frozen): the chat starts without its prompt, the research is registered, then the
      // canned findings arrive and the prompt runs (running → idle ends the research)
      create: async req => {
        const { prompt, ...rest } = req;
        const c = await chats.create(rest, 'app');
        setTimeout(() => {
          for (const card of DEMO_LIVE) { try { research.propose(c.id, card); } catch { /* the research ended first */ } }
          if (prompt) void chats.send(c.id, prompt).catch(() => { /* the demo chat was closed */ });
        }, 300);
        return c;
      },
      get: id => chats.list().find(c => c.id === id), stop: id => chats.stop(id),
    },
    changed: () => ctx.emitter.emit('maintenance:changed', undefined),
    done: d => ctx.emitter.emit('maintenance:done', d) });
  writeDemoResearch(research.store, now());
  ctx.emitter.tap((channel, payload) => { if (channel === 'chat:updated') research.chatUpdated(payload as ChatSummary); });
  if (!brainModel.report()) await brainModel.maintain('migration').catch(e => log.warn('demo', 'demo migration failed', { cause: errText(e), hint: 'the Skill page shows the demo brain without the migrated skills' }));
  // the memory review and the skill candidates on the demo brain (their real services; no local model, no replay engine)
  const memoryReview = new MemoryService({ root: () => demoBrainRoot });
  const learningReview = new LearningReviewService({ userData: ctx.userData, root: () => demoBrainRoot, log: brainModel.log, runs: () => chats.list().flatMap(c => (c.run ? [c.run] : [])), now });
  requestDemoSetting(brain);
  // the Script and Changelog pages (ADR 0076): made-up scripts and changelog read by the real readers
  const scriptsDir = writeDemoScripts(path.join(ctx.userData, 'demo-scripts'), now(), demoBrainRoot);
  const demoChangelog = new BrainChangelog(() => scriptsDir);
  // in the demo skills' scripts/ (ADR 0263): the skill library is made below
  const demoSkillsRef: { current: SkillLibrary | null } = { current: null };
  const demoSkillPlaces = () => demoSkillsRef.current?.located() ?? [];
  const demoScripts = new BrainScripts(() => demoBrainRoot, demoChangelog, demoSkillPlaces, () => brainModel.log);
  brain.serveApi('/api/scripts', () => demoScripts.list());
  brain.serveApi('/api/script', q => demoScripts.get(q.get('id') ?? ''));
  brain.serveApi('/api/changelog', () => demoChangelog.list());
  brain.serveApi('/api/improve', () => brain.learnApi());
  // the saved queries (ADR 0124): a few made-up ones in the demo brain, deleted through the brain model's ChangeLog
  writeDemoQueries(demoBrainRoot, now());
  const queries = new BrainQueries(() => demoBrainRoot, () => brainModel.log, undefined, demoSkillPlaces);

  const mcp = new McpServer({ name: 'second-brain-demo', version: app.getVersion() });
  // made-up MCP servers for Settings → Connettori and the agent cards (ADR 0086): no process, no network
  const mcpServers = demoMcpServers({ userData: ctx.userData, mcp, emit: st => ctx.emitter.emit('mcpservers:changed', st), now });
  // "Esegui" runs for real in the demo too (only on the user's click): the e2e tests run a harmless Write-Output
  const runner = commandRunner(ctx, chats);
  const asks = attachCommandAsks(ctx, runner, brain, now);
  // the demo's scripted Orchestrator answers every message: only an e2e test that asks for it gets the news
  const wake = attachOrchestratorWake(ctx, chats, () => brain.settings().orchestratorEvents !== false && process.env.SB_ORCHESTRATOR_EVENTS === '1');
  // same for a run's result: only an e2e test that asks for it
  const results = attachRunResults(ctx, chats, () => brain.settings().runResults !== false && process.env.SB_RUN_RESULTS === '1', asks);
  // "N novità in attesa" (#88): the demo has no mail, only the news
  const heldNews = attachHeldNews(ctx.emitter, wake);
  const source = createAppSource(ctx, () => brain.settings().appRepo ?? null);
  // show_ui's visuals (ADR 0033): the demo has no chat endpoints, __sbDemo.show calls the same store
  const artifacts = attachArtifacts(ctx, chats, now);
  // The demo has no native collector observations. Empty evidence is explicit, never inferred from scripted chat text.
  brain.serveApi('/api/agents/analytics', () => aggregateAgentUsage([]));
  // the user's own browser is real in the demo too (nothing to fake: it loads only what the user types)
  const recordings = new RecordingStore(path.join(ctx.userData, 'recordings'));
  // Impara (ADR 0185): the lessons are written by hand (learn/demo.ts), about the real PR #251
  const lessons = new LessonStore(path.join(ctx.userData, 'learn'));
  const appRoot = fs.existsSync(path.join(app.getAppPath(), 'src')) ? app.getAppPath() : null;
  seedDemoLessons(lessons, now(), appRoot);
  const learn = new LearnService({ store: lessons, lang: uiLang, run: demoRun, now, teach: demoTeach, cannotTeach: () => null,
    teachers: () => engineInfos().filter(e => e.kind !== 'api' && e.caps.tools).map(e => teacherOption(e, DEMO_TEACHER_SEEN[e.id] ?? [])), webOk: () => true, guide: appGuide, away: () => brain.settings().awayMode === true,
    places: () => ({ brain: demoBrainRoot, appSource: appRoot }),
    devops: () => { const t = tasks.get(); return { prs: t.prs, repoDirs: t.repoDirs }; },
    changed: (state, lesson) => ctx.emitter.emit('impara:changed', { state, ...(lesson ? { lesson } : {}) }),
    tutorText: (lesson, turn, text) => ctx.emitter.emit('impara:tutor', { lesson, turn, text }) });
  // the plans follow the demo chats (ADR 0342); their clock moves while __sbDemo.plans() adds the older ones
  let mapsClock: number | null = null;
  const plans = attachPlans(ctx, chats, brain, () => mapsClock ?? now());
  plans.tellTo(wake);
  attachAppTools(mcp, { plans, recordings, news: { state: () => news.state(), editEdition: e => news.editEdition(e), editSources: e => news.editSources(e), testSource: u => news.testSource(u), refresh: id => news.refresh(id), mark: m => news.mark(m) }, agentLearning: agentPacks.learning, chats, browser, brain, agents: () => agents.list(), resolveRole: req => agents.resolve(req), runFeedback, window: ctx.window, version: app.getVersion(), runs: chatId => runner.list(chatId), commandAsks: () => asks.pending(), emitUi: cmd => ctx.emitter.emit('ui:command', cmd), requests: { list: () => requests.list(), touchChat: id => requests.onOrchestratorTouchedChat(id) },
    // brain_edit on the demo brain: no git, no hooks, no lint (ADR 0370)
    brainEdit: new BrainQuickEdit({ root: () => brain.info().brainRoot, journalFile: path.join(ctx.userData, 'brain-quick-edits.json') }) }, source, true);
  try { recordMcpPort(mcpPortFromEnv(), await mcp.listen(mcpPortFromEnv())); } catch (e) {
    log.warn('demo', 'MCP port busy, using a random one', { data: { error: errText(e) } });
    recordMcpPort(mcpPortFromEnv(), await mcp.listen(0), errText(e)); // the banner shows in the demo too (e2e)
  }
  browser.mcpUrl = `http://127.0.0.1:${mcp.port}/mcp`;

  const wc = ctx.window()?.webContents;
  if (freeze && wc) wc.on('did-finish-load', () => ctx.emitter.emit('ui:command', { action: 'clock', value: String(FROZEN_EPOCH) }));
  (globalThis as Record<string, unknown>).__sbDemo = {
    freeze,
    layout: () => browser.lastLayout(),
    views: () => browser.views(),
    handoff: (tabId: string, reason: string, instructions: string, extra?: Partial<Pick<BrowserHandoff, 'kind' | 'env' | 'account'>>) =>
      browser.openHandoff(tabId, s.tabs.find(t => t.id === tabId)?.ownerChatId ?? null, reason, instructions, now(), extra),
    /** an assistant message as a chat would stream it (e2e: markdown sanitizing) */
    say: (chatId: string, text: string) => chats.push(chatId, { kind: 'assistant', id: chats.nextId(), at: now(), text }),
    /** the app's own notice in a chat (e2e: «ha la risposta che aspettavi», #123) */
    notice: (chatId: string, code: SysCode, params: SysParams, result?: CanonicalResult) => chats.push(chatId, { kind: 'system', id: chats.nextId(), at: now(), text: sysEn(code, params), level: 'info', code, params, ...(result ? { result } : {}) }),
    /** a reasoning block (e2e: the prose a model wrote only there before its question) */
    think: (chatId: string, text: string) => chats.push(chatId, { kind: 'thinking', id: chats.nextId(), at: now(), text }),
    /** a tool row as a live chat shows it (e2e: the report a turn wrote, offered in the question's context) */
    toolDone: (chatId: string, name: string, input: unknown, output?: string) => chats.push(chatId, { kind: 'tool', id: chats.nextId(), at: now(), name, summary: name, input, status: 'ok', ...(output !== undefined ? { output } : {}) }),
    failNextAnswer: () => { chats.failNextAnswer = true; },
    /** the open requests (e2e: the helper sets the demo's own aside, so the questions window does not cover a test) */
    pending: () => chats.pending().length,
    /** the answers the UI sent so far (e2e: what reached the chat) */
    answers: () => chats.answered,
    /** the chat stops by itself: its open requests leave without an answer (e2e: a popup must go at once) */
    stop: (chatId: string) => chats.stop(chatId),
    /** the chat starts working, as an engine does before it writes (e2e: a block then a question in the same turn) */
    working: (chatId: string) => { chats.patch(chatId, { state: 'running' }); },
    /** a whole turn of a chat: it works, writes this message, ends idle (e2e: a command left for the user) */
    turn: (chatId: string, text: string) => {
      chats.patch(chatId, { state: 'running' });
      chats.push(chatId, { kind: 'assistant', id: chats.nextId(), at: now(), text });
      chats.patch(chatId, { state: 'idle', pending: 0, lastText: text.split(/\r?\n/)[0] ?? '' });
    },
    /** a chat ends its turn agoMs before now, idle with a clean result (e2e: the auto-close) */
    finish: (chatId: string, agoMs: number, isError = false) => {
      chats.push(chatId, { kind: 'result', id: chats.nextId(), at: now() - agoMs, costUsd: 0.1, durationMs: 1000, turns: 1, isError });
      chats.patch(chatId, { state: 'idle', pending: 0 });
    },
    clearThumbs: () => browser.clearThumbs(),
    /** a delegation tree under a Strategist (README shots: the Grindhouse's thread cards) */
    tree: () => {
      const t = demoTree(now());
      chats.add(t.chats, t.items);
    },
    /** many plans in every state (demo-plans.ts), each made at its own moment; what the list shows afterwards */
    plans: async () => {
      const d = demoPlans(now()), known = new Set([...plans.list(), ...plans.list({ archived: true })].map(m => m.title));
      try {
        for (const i of d.ideas) { mapsClock = i.at; if (!known.has(i.title)) plans.idea({ title: i.title, idea: i.idea, project: i.project }); }
        for (const j of d.jobs) {
          mapsClock = j.at;
          chats.add([...j.workers.map(w => w.chat), j.chat], Object.fromEntries([...j.workers.map(w => [w.chat.id, w.items]), [j.chat.id, j.items]]));
          const m = plans.ofChat(j.chat.id);
          if (m && j.then && plans.list().find(x => x.id === m.id)?.can.includes(j.then)) await plans.act(m.id, j.then);
        }
      } finally { mapsClock = null; }
      return [...plans.list(), ...plans.list({ archived: true })].map(m => ({ id: m.id, title: m.title, state: m.state }));
    },
    /** a Strategist's plan with the user as it would be at a moment (e2e: its strip asking, proposing, under way) */
    plan: (chatId: string, plan: StrategyPlan | null) => chats.patch(chatId, { plan: plan ?? undefined }),
    /** the skills a chat's run has used, as its Grindhouse card shows them (e2e: the skill chips) */
    skills: (chatId: string, names: string[], loaded?: string[]) => {
      const run = chats.list().find(c => c.id === chatId)?.run;
      if (run) chats.patch(chatId, { run: { ...structuredClone(run), tags: { skills: names, app: null, repo: null } }, ...(loaded ? { loadedSkills: loaded } : {}) });
    },
    /** a feed event, as the brain would publish it (e2e: toasts, notification center, badges) */
    event: (e: { kind: string; title: string; detail?: string; chatId?: string }) => brain.publish([e]),
    /** show_ui as the chat would call it (e2e: a visual in the chat, in its Orchestrator, on its next question); the error text on a wrong call */
    show: (chatId: string, args: Record<string, unknown>) => { try { return artifacts.show(chatId, args); } catch (e) { return `Error: ${errText(e)}`; } },
    /** a new request from a chat (e2e: the global layer must show it without stealing focus) */
    ask: (chatId: string, req: Omit<PendingRequest, 'id' | 'chatId' | 'at'>) => { void chats.ask(chatId, req, new AbortController().signal).catch(() => {}); },
    /** a tool call of a chat, running or finished (e2e: the live brain map); the same id again updates it */
    tool: (chatId: string, t: { id: string; name: string; input: unknown; summary?: string; status?: 'running' | 'ok' | 'error' }) =>
      chats.upsert(chatId, { kind: 'tool', id: t.id, at: now(), name: t.name, summary: t.summary ?? t.name, input: t.input, status: t.status ?? 'running' }),
    /** "Eventi all'Orchestrator": the chats whose news waits (`chat:kind`), and how much of it a busy Orchestrator holds (e2e: orchestrator-wake) */
    wake: () => ({ queued: wake.queued().map(e => `${e.chatId}:${e.kind}`), held: wake.held() }),
    asks: () => ({ reads: asks.reads, pending: asks.pending().map(r => r.chatId) }),
    requests: () => requests.list(),
  };
  log.info('demo', 'demo services started', { data: { freeze, chats: s.chats.length, tabs: s.tabs.length, mcpPort: mcp.port } });

  // "Skill e agenti" on a fictional home under userData (never the user's ~/.claude); deletes for real there
  const skills = new SkillsService({ home: demoSkillsHome(ctx.userData), roots: () => [], trash: p => fs.promises.rm(p, { recursive: true, force: true }) });

  // the skill library (ADR 0241) over the demo brain and the release's own shipped skills, rendered once for a made-up
  // owner as a product brain's copy is (rules/tools.ts ensureTools), so no {{OWNER}} shows on the page
  const demoAppSkills = (() => {
    try {
      const from = path.join(templateRoot(), 'harness', 'claude', 'skills'), to = path.join(ctx.userData, 'demo-app-skills');
      fs.rmSync(to, { recursive: true, force: true });
      fs.cpSync(from, to, { recursive: true, filter: src => !path.basename(src).startsWith('{{') });
      const walk = (d: string): void => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.md$/.test(e.name)) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/\{\{OWNER\}\}/g, 'Alex').replace(/\{\{BRAIN_NAME\}\}/g, 'brain')); } };
      walk(to);
      return to;
    } catch { return null; }
  })();
  // the skill library (ADR 0241) over the demo brain and the release's own shipped skills (read-only there)
  const skillLibrary = new SkillLibrary({ root: () => demoBrainRoot, home: null,
    appSkills: () => demoAppSkills,
    changes: () => brainModel.log, undo: id => { brainModel.rollback(id); }, roles: () => agents.list().profiles, link: (s, r, on) => { brainModel.link(s, r, on); },
    runs: () => [...demoBrainRuns(now(), brainModel.skillList().map(s => s.name)), ...demoAgentRuns(now())], changed: () => ctx.emitter.emit('brainmodel:changed', undefined), unify: false,
    guard: async () => null });
  demoSkillsRef.current = skillLibrary;
  // two lessons noted for the next Maintenance (#365, ADR 0257): one for a role's own skill, one for a task skill
  const skillLessons = new SkillLessons({ file: path.join(ctx.userData, 'skill-lessons.json'), now, changed: () => ctx.emitter.emit('brainmodel:changed', undefined) });
  if (!skillLessons.all().length) {
    skillLessons.propose({ role: 'scout', text: 'Nei log del servizio la riga utile è quella con il codice di correlazione: filtra per quello prima di leggere il resto.' });
    skillLessons.propose({ role: 'artisan', skill: 'cercare-un-cliente-con-lookup', text: 'Se il cliente ha più licenze, chiedi quale prima di cercare nel database.' });
  }

  // the morning block (ADR 0102) over the demo's made-up history
  const morning = new MorningService({ file: path.join(ctx.userData, 'morning.json'), now, chats: () => chats.list(), runs: () => demoAgentRuns(now()),
    pending: () => chats.pending().length + asks.pending().length,
    approvals: () => roles().filter(p => p.trial).length + agentLifecycle.read({}).proposals.filter(p => p.kind === 'tier').length,
    tasks: () => tasks.get(), changes: () => brainModel.changes(), api: p => brain.api(p),
    stallMin: () => brain.settings().delegation?.stallMin ?? 10 });

  // daily opening card (ADR 0386, #503): uses SB_BRAIN when it holds brain.json (tests), else a synthetic folder
  const demoDailyDir = path.join(ctx.userData, 'demo-daily-opening');
  const sbBrain = process.env.SB_BRAIN;
  if (!sbBrain || !fs.existsSync(path.join(sbBrain, 'brain.json'))) {
    const dayOffset = (d: number) => localDay(now() + d * 86_400_000);
    const en = lang() === 'en';
    fs.mkdirSync(demoDailyDir, { recursive: true });
    fs.writeFileSync(path.join(demoDailyDir, 'brain.json'), `${JSON.stringify({ machinery: 'product-v1', dailyOpening: { file: 'scadenze.md', days: 7 } }, null, 2)}\n`);
    const lines = en
      ? [
          '# Due items',
          '',
          `- ${dayOffset(-2)} · bill · Power bill: verify auto-debit`,
          `- ${dayOffset(0)} · home · Condominium meeting, 18:30`,
          `- ${dayOffset(3)} · taxes · City waste balance due (97.00 EUR)`,
          `- ${dayOffset(25)} · vehicle · Annual inspection next month`,
          `- [x] ${dayOffset(0)} · bill · Water bill already paid`,
        ]
      : [
          '# Scadenze personali',
          '',
          `- ${dayOffset(-2)} · bolletta · Plenitude luce: verifica addebito`,
          `- ${dayOffset(0)} · casa · Assemblea condominio ore 18:30`,
          `- ${dayOffset(3)} · bolletta · TARI saldo 97,00 € con F24`,
          `- ${dayOffset(25)} · camper · Controllo annuale cellula`,
          `- [x] ${dayOffset(0)} · bolletta · Acqua già pagata`,
        ];
    fs.writeFileSync(path.join(demoDailyDir, 'scadenze.md'), `${lines.join('\n')}\n`);
  }
  const dailyOpening = new DailyOpeningService({
    file: path.join(ctx.userData, 'daily-opening.json'),
    brainRoot: () => (sbBrain && fs.existsSync(path.join(sbBrain, 'brain.json')) ? sbBrain : demoDailyDir),
    now,
  });

  // Impara «News» (ADR 0265): the real pipeline over a few real stories served offline (news/demo.ts), a fake AI pass
  const news = new NewsService({ dir: path.join(ctx.userData, 'news'), fetch: demoNewsFetch(now), ai: demoNewsAi(uiLang), noAi: () => null, lang: uiLang, now,
    changed: state => ctx.emitter.emit('news:changed', state) });
  seedDemoNews(news);
  if (!news.state().items.length) void news.refresh();

  return {
    morning, dailyOpening, news, plans, requests,
    chats, browser, recordings, learn, brain, mcp, mcpServers, runner, asks, wake, heldNews, tasks, skills, skillLibrary, skillLessons, source, engines, later: createLater(ctx),
    agents, runFeedback, agentLifecycle, agentPacks, brainModel, research, queries, memoryReview, learningReview,
    setup: new SetupService(ctx.userData, true, now),
    worktreePool: demoWorktreePool(),
    autoClose: new AutoCloseService({ now: autoCloseNow, delayMs: () => 0, candidates: () => [], archive: async () => false, emit: states => ctx.emitter.emit('chat:autoCloseStatus', states) }),
    // the demo folders do not exist: made-up branches, so the "Stato" view shows one per chat
    branches: cwds => gitBranches(cwds, c => DEMO_BRANCHES[c.split(/[\\/]/).pop() ?? ''] ?? null),
    cli: () => ({ claude: demoCli('2.3.0 (demo)', 'demo@example.com'), cursor: demoCli('2026.10.01 (demo)', 'demo@example.com') }),
    shutdown: async () => { plans.stop(); news.dispose(); engines.stop(); artifacts.stop(); asks.stop(); wake.stop(); results.stop(); runner.shutdown(); await Promise.allSettled([chats.shutdown(), browser.shutdown(), Promise.resolve(tasks.shutdown()), brain.shutdown(), mcp.close()]); },
    killNow: () => {
      void chats.shutdown(); runner.shutdown(); // the demo starts no processes: stopping its timers is enough
      // SB_DEMO_QUIT_MS: a quit as slow as the real one's blocking taskkill of the CLIs (15-40 s on a loaded PC), so the
      // stable launcher's "still quitting" path can be tried for real on a sandbox release (scripts/release.mjs launch)
      const ms = Math.min(Number(process.env.SB_DEMO_QUIT_MS) || 0, 60_000);
      if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    },
  };
}
