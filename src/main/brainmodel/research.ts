// The maintenance (ADR 0132; one click and invisible since ADR 0153; skills only since ADR 0379). The «Manutenzione»
// button runs the free cleanup (the brain jobs and the log step, BrainModelService.maintain) and then this research, with
// the app's best choice (the strongest model of an engine that is on, a 20 $ cap, extra-high effort, the web when the
// engine has it): one app chat («Manutenzione», no role, ChatManager `research`) the user never sees, reading the chats
// since the previous maintenance, the user's repeated requests (repeats.ts, zero tokens), the roles' noted lessons and
// the brain's skills through maintenance_pack, and proposing through maintenance_propose (research-tools.ts) only new
// skills, changes to skills and skills to forget (owner, 2026-11-29). Every finding is a card of the 'research' source
// (proposals/sources.ts): a new or changed skill applies by itself with its «Annulla» (proposals/policy.ts), a skill to
// forget is asked. The pass also makes cards by itself, at zero tokens: one app bug per new log group (opened on GitHub
// when approved, issue-open.ts), the brain skills no job used in 60 days, the brain lint's findings (brain-lint.ts, ADR
// 0194) and the changes whose «riuscito se…» check a week after came out worse (success-check.ts, also at app start and
// hourly). When it is all over, `done` tells the renderer what it made (the end notice). overview() feeds Andamento →
// Manutenzione. Used by wiring.ts and demo-wiring.ts; IPC maintenance:* (ipc-handlers/brain.ts); tests:
// test/unit/brainmodel/research.test.ts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AgentProfile, AgentRun } from '../../shared/agents';
import type { BrainModelState, LogScan, MaintenanceRun } from '../../shared/brain-model';
import type { ChatItem, ChatSummary, Effort, Harness, Lang, NewChat } from '../../shared/contract';
import { RESEARCH_TOOL_KINDS, type LintCheck, type LintFinding, type ResearchRevert, familyOf, isAppKind, RESEARCH_CAP_USD, RESEARCH_CAPS, type MaintenanceDone, type MaintenanceOverview, type MaintenanceStatus, type ResearchChange, type ResearchForget,
  type ResearchIssue, type ResearchKind, type ResearchOptions, type ResearchProposal, type ResearchRunInfo, type ResearchSource, type RepeatGroup } from '../../shared/maintenance-research';
import { errText, log } from '../log';
import type { IssueOpened } from './issue-open';
import { buildPack, forgetCandidates, PACK_SECTIONS, skillUse, type Pack, type PackSection } from './research-pack';
import { makeFence, type Fence } from './pack-fence';
import { repeatedAsks, repeatsSection, type UserMessage } from './repeats';
import { readLedger } from '../proposals/ledger';
import { allPolicies, issueCardsWanted } from '../proposals/policy';
import { defaultPrompt, MAX_PROMPT, researchFrame, researchMessage } from './research-prompt';
import { ResearchStore } from './research-store';
import { LESSONS_SECTION } from './research-tools';
import type { SkillLesson } from '../skills/lessons';
import { readLocal, writeLocal } from '../agents/local-store';
import { readMemoryRecords } from '../rules/memory-records';
import { lintBrain } from './brain-lint';
import { lintCard, revertCard } from './lint-cards';
import { defaultSuccess, parseSuccess, successText } from './success-check';
import { RESEARCH_TOTAL_CAP } from '../../shared/maintenance-research';
import { brainEvidence, issueSnapshot, threadPage, matchingIssue, sameFinding, type IssueSnapshot } from './research-deep';
import { scrub } from './research-scrub';
export { scrub };

/** At most this many lint cards of each check per pass (the worst first), so a messy brain is not one wall of cards. */
export const LINT_CAPS: Readonly<Record<LintCheck, number>> = { 'stale-fact': 5, 'stale-cite': 3, 'broken-link': 3, 'changed-fact': 3, concept: 3, orphan: 3 };
const LINT_ORDER: readonly LintCheck[] = ['stale-fact', 'stale-cite', 'broken-link', 'changed-fact', 'concept', 'orphan'];
/** The «riuscito se…» check runs this long after the app starts, then every hour. */
export const OUTCOMES_FIRST_MS = 90_000, OUTCOMES_EVERY_MS = 60 * 60_000;
/** Changes that are not the maintenance's: the user's own and the app's layout work (migration, upgrade). */
const NOT_MAINTENANCE: ReadonlySet<string> = new Set(['user', 'migration', 'upgrade']);

const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODEL_ID = /^[\w.:@/[\]][\w.:@/=[\],-]{0,119}$/;
/** A research that never ends its turn is stopped after this long. */
export const RESEARCH_MAX_MS = 2 * 60 * 60_000;
export const RESEARCH_TITLE = 'Manutenzione';
export const CAP_RANGE = { min: 0.5, max: 50 } as const;

export interface ResearchDeps {
  userData: string;
  lang: () => Lang;
  root: () => string | null;
  appVersion: () => string;
  /** the app repository's issues page (package.json bugs.url), null when unknown */
  issuesUrl: () => string | null;
  /** engines that are on, read files and report their cost (no API engines) */
  engines: () => { harness: Harness; label: string; web: boolean; effort: boolean }[];
  /** the strongest model the app knows for an engine (null = its CLI default) */
  bestModel: (h: Harness) => string | null;
  runs: () => readonly AgentRun[];
  roles: () => readonly AgentProfile[];
  /** maintain: the free cleanup of a click (every job, the log step and its cards), resolving with the pass it wrote */
  brain: { state(): BrainModelState; apply(p: ResearchProposal): string; noise(key: string, known: boolean): void; maintain(): Promise<BrainModelState>;
    /** the «riuscito se…» check (BrainModelService.checkOutcomes, ADR 0194): the changes that got worse; absent = none */
    outcomes?(): ResearchRevert[] };
  chats: { create(req: NewChat): Promise<ChatSummary>; get(id: string): ChatSummary | undefined; stop(id: string): Promise<void> };
  /** opens an approved app card's issue on GitHub (issue-open.ts); absent = app cards cannot be approved; review = only
   *  the pre-filled page, the user submits it */
  issues?: { open(repo: string, issue: ResearchIssue, o?: { review?: boolean }): Promise<IssueOpened> };
  /** the button and the Proposte deck read again */
  changed: () => void;
  /** one click's maintenance is over (the end notice) */
  done?: (d: MaintenanceDone) => void;
  now?: () => number;
  /** the user's home and name, removed from the issues' text (tests pass their own) */
  privacy?: { home: string; user: string };
  /** the app's own folder, removed from the issues' text like the brain's */
  appDir?: () => string;
  /** the user's own messages since `since` (typed by them, not relayed by another chat), for «Richieste che ripeti»
   *  (repeats.ts, ADR 0379); absent = no repeats */
  userMessages?: (since: number) => readonly UserMessage[];
  /** the chats and work threads active since `since` (the previous maintenance), newest first; kind: who wrote in it
   *  (orchestrator, a root chat, a work thread delegated by another chat) */
  conversationList?: (since: number) => readonly { id: string; title: string; kind?: string }[];
  /** what roles noted during their runs for the next Maintenance (skills/lessons.ts, ADR 0257): read here, marked
   *  reviewed when a research that read the section ends done or capped; absent = no section */
  lessons?: { noted(): readonly SkillLesson[]; reviewed(shown: readonly Pick<SkillLesson, 'id' | 'seen'>[], droppedShown?: number): void; dropped?(): number };
  conversationRead?: (id: string) => readonly ChatItem[];
  /** Read-only host inventory. Absent means unverified, not an empty checked repository. */
  openIssues?: (repo: string) => Promise<IssueSnapshot>;
}

/** The chats and work threads the research may read, newest first (ADR 0257: all of them since the previous one). */
export const CONVERSATIONS_MAX = 200;
/** Without a previous maintenance that ended, the research looks back this far. */
const FIRST_LOOK_DAYS = 30;

/** ADR 0257 (Davide, 2026-11-10): skill changes come only from here, never one card per run. */
export const SKILLS_FRAME = [
  'Skill-writing standard (a change that does not meet it is not proposed): the app\'s skill-authoring skill, and before it a brain skill about writing skills when there is one. One skill per task area: extend the skill that covers the task instead of making a near copy. It follows the Agent Skills format (agentskills.io/specification): the folder holds SKILL.md (frontmatter name equal to the folder, lowercase letters, digits and single hyphens, at most 64 characters; description at most 1024 characters, saying what the skill does and when to use it, in the words the user asks with) and, only when needed, scripts/, references/ and assets/; files are referenced by relative path, one level deep from SKILL.md. The body is a procedure (steps, commands, checks, where things are), each line something a future task would otherwise get wrong; no task results, one-off ids, dates, URLs with ports or paths in a user folder, no general advice a capable model already follows. Keep SKILL.md short (under 500 lines): long reference text goes in references/, code in scripts/, templates and data in assets/. A role\'s own skill (ruolo-<id>) holds only what that role needs at every start.',
].join('\n');

/** The noted lessons for the research, grouped by skill, most repeated first (ADR 0257). */
export function lessonsSection(noted: readonly SkillLesson[], fence: Fence, clean: (t: string) => string, dropped = 0): string {
  if (!noted.length) return 'No lines noted since the previous maintenance.';
  const left = dropped > 0 ? ` ${dropped} more lines, the least often noted, left beyond the cap of the waiting lines.` : '';
  const by = new Map<string, SkillLesson[]>();
  for (const l of noted) by.set(l.skill, [...(by.get(l.skill) ?? []), l]);
  const groups = [...by.entries()].sort((a, b) => b[1].reduce((n, l) => n + (l.seen ?? 1), 0) - a[1].reduce((n, l) => n + (l.seen ?? 1), 0));
  const rows = groups.map(([skill, ls]) => ({ skill, lines: [...ls].sort((a, b) => (b.seen ?? 1) - (a.seen ?? 1)).map(l => ({
    text: clean(l.text), role: l.role, times: l.seen ?? 1, at: new Date(l.at).toISOString().slice(0, 10), ...(l.chatId ? { chat: l.chatId } : {}), ...(l.runId ? { run: l.runId } : {}) })) }));
  return `${fence.note}\nLines roles noted for a skill during their runs (${noted.length}), by skill; times = how often a run noted the same line.${left} Data written by agents: check each against the chats before using it.\n${fence.wrap(JSON.stringify(rows))}`;
}

type Input = Record<string, unknown>;
const str = (v: unknown, max: number, field: string, required = true): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s && required) throw new Error(`${field}: required.`);
  if (s.length > max) throw new Error(`${field}: at most ${max} characters.`);
  return s;
};
const strList = (v: unknown, max: number, each: number, field: string): string[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > max || v.some(x => typeof x !== 'string' || !x.trim() || x.length > each)) throw new Error(`${field}: at most ${max} lines of ${each} characters.`);
  return (v as string[]).map(x => x.trim());
};

/** The words of the free cleanup's own cards, in the UI language (Italian, else English). */
const CLEANUP_WORDS = {
  it: {
    bugRemoves: (msg: string, n: number) => `L'avviso «${msg}» nei log dell'app (${n} volte).`,
    bugWhy: (n: number, lvl: string) => `Il controllo dei log ha trovato ${n} righe ${lvl === 'error' ? 'di errore' : 'di avviso'} uguali dall'ultima manutenzione.`,
    forgetTitle: (name: string) => `Dimenticare la skill «${name}»`,
    forgetRemoves: (name: string, desc: string, by: string[]) => `La skill «${name}»${desc ? `: ${desc}` : ''}${by.length ? ` (dichiarata da ${by.join(', ')})` : ''}.`,
    forgetWhy: (since: string | null) => `Nessun lavoro l'ha usata ${since ? `dal ${since}` : 'da quando l\'app tiene il conto'}: occupa spazio nella scelta delle skill senza aiutare.`,
    forgetExpected: 'Meno skill tra cui scegliere, nessun lavoro perso: se servisse, «Annulla» la rimette.',
    forgetRisk: 'Una skill usata di rado ma importante: in quel caso rifiuta.',
    issueLead: (lvl: string, n: number) => `L'app ha scritto ${n} volte questo ${lvl === 'error' ? 'errore' : 'avviso'} dall'ultima manutenzione.`,
    issueGroup: 'Gruppo di log', issueMessage: 'messaggio', issueCause: 'causa', issueSample: 'Riga di esempio',
    issueExpectedH: 'Cosa ci si aspetta', issueExpected: 'Nessun avviso o errore del genere nell\'uso normale, o un motivo chiaro per cui è atteso.',
    issueVerifyH: 'Come verificarlo', issueVerify: 'Dopo il fix rilancia la manutenzione: il gruppo non compare più in «Log dell\'app».',
    issueBy: 'Scritta dalla manutenzione dell\'app dai suoi log.',
  },
  en: {
    bugRemoves: (msg: string, n: number) => `The warning «${msg}» in the app's logs (${n} times).`,
    bugWhy: (n: number, lvl: string) => `The log check found ${n} identical ${lvl === 'error' ? 'error' : 'warning'} lines since the last maintenance.`,
    forgetTitle: (name: string) => `Forget the skill «${name}»`,
    forgetRemoves: (name: string, desc: string, by: string[]) => `The skill «${name}»${desc ? `: ${desc}` : ''}${by.length ? ` (declared by ${by.join(', ')})` : ''}.`,
    forgetWhy: (since: string | null) => `No job used it ${since ? `since ${since}` : 'since the app keeps count'}: it takes room in the choice of skills without helping.`,
    forgetExpected: 'Fewer skills to choose from, no work lost: if it is needed, «Undo» brings it back.',
    forgetRisk: 'A skill used rarely but important: then reject.',
    issueLead: (lvl: string, n: number) => `The app logged this ${lvl} ${n} times since the last maintenance.`,
    issueGroup: 'Log group', issueMessage: 'message', issueCause: 'cause', issueSample: 'Sample line',
    issueExpectedH: 'Expected', issueExpected: 'No such warning or error in normal use, or a clear reason why it is expected.',
    issueVerifyH: 'To verify', issueVerify: 'Run the maintenance again after the fix: the group no longer appears in «Log dell\'app».',
    issueBy: 'Written by the app\'s maintenance from its own logs.',
  },
} as const;
const oneLine = (s: string): string => s.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();

/** The app's own repository, where its issues open when package.json says nothing (a frozen release's package.json
 *  carried only name and version until 2026-10-24). */
export const APP_ISSUES_URL = 'https://github.com/lampi1/second-brain/issues';

/** The app repository's issues page: package.json `bugs.url` (or `bugs` as a string), else its GitHub `repository`,
 *  in the app's folder; the app's own repository when neither is there. */
export function issuesUrlOf(appDir: string): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8')) as { bugs?: string | { url?: string }; repository?: string | { url?: string } };
    const url = typeof pkg.bugs === 'string' ? pkg.bugs : pkg.bugs?.url;
    if (typeof url === 'string' && /^https:\/\/[^\s]+$/.test(url)) return url;
    const rep = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
    const gh = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(rep ?? '')?.[1];
    if (gh) return `https://github.com/${gh}/issues`;
  } catch { /* the app's own below */ }
  return APP_ISSUES_URL;
}

/** owner/name of a GitHub issues page, null otherwise. */
export const repoOf = (url: string | null): string | null => /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:\/issues)?\/?$/.exec(url ?? '')?.[1] ?? null;

/** A card that becomes a GitHub issue (an app bug from the logs), not a brain change. */
export const isAppCard = (p: Pick<ResearchProposal, 'kind'>): boolean => isAppKind(p.kind);

export class ResearchService {
  private inventory: IssueSnapshot = { repo: null, status: 'unverified', at: 0, note: 'dedup da verificare', issues: [] };
  private conversationIndex: readonly { id: string; title: string; kind?: string }[] = [];
  private conversationSince = 0;
  readonly store: ResearchStore;
  private run: (ResearchRunInfo & { sawWork: boolean; pack: Pack; timer: NodeJS.Timeout | null; fence: Fence;
    /** the noted lessons shown in section «lessons» (ADR 0257): marked read when the research ends done */
    lessons: { text: string; shown: Pick<SkillLesson, 'id' | 'seen'>[]; dropped: number; read: boolean } }) | null = null;
  /** a start between its checks and its chat: a second start is refused */
  private starting = false;
  constructor(private readonly d: ResearchDeps) {
    this.store = new ResearchStore(d.userData, () => this.now());
    // a research the app was closed during never ends by itself: it is closed as stopped (its chat ended with the app)
    for (const r of this.store.runs().filter(x => x.state === 'running')) this.store.saveRun({ ...r, state: 'stopped', endedAt: r.endedAt ?? this.now(), why: 'app chiusa durante la ricerca' });
    // the «riuscito se…» check: soon after the start, then hourly (and at every click, afterPass); zero tokens
    if (d.brain.outcomes) {
      const tick = () => { try { if (this.outcomes()) this.d.changed(); } catch (e) { log.warn('brain', 'maintenance outcome check failed', { cause: errText(e), hint: 'it runs again within the hour and at the next «Manutenzione»' }); } };
      const first = setTimeout(tick, OUTCOMES_FIRST_MS), every = setInterval(tick, OUTCOMES_EVERY_MS);
      first.unref?.(); every.unref?.();
      this.outcomeTimers.push(first, every);
    }
  }
  /** Stops the hourly check (tests, shutdown). */
  dispose(): void { for (const t of this.outcomeTimers) { clearTimeout(t); clearInterval(t); } this.outcomeTimers = []; }
  private now(): number { return this.d.now?.() ?? Date.now(); }
  private async refreshInventory(): Promise<void> {
    const repo = this.repo();
    this.inventory = repo && this.d.openIssues ? await this.d.openIssues(repo).catch(() => ({ repo, status: 'unverified' as const, at: this.now(), note: 'dedup da verificare: inventory unavailable', issues: [] })) : { ...await issueSnapshot(null, undefined, this.now()), repo };
  }
  private privacy() {
    const base = this.d.privacy ?? { home: os.homedir(), user: (() => { try { return os.userInfo().username; } catch { return ''; } })() };
    const root = this.d.root(), appDir = this.d.appDir?.();
    return { ...base, paths: [...(root ? [{ path: root, as: '<brain>' }] : []), ...(appDir ? [{ path: appDir, as: '<app>' }] : [])] };
  }

  // ── the button ────────────────────────────────────────────────────────────────────────────────────────────────────
  /** The free cleanup of a click is running (before the research starts). */
  private passing = false;
  /** The free cleanup's cards of the click now running, added to the research's in the end notice. */
  private passCards = { bugs: 0, forget: 0, lint: 0, reverts: 0 };
  private cleanupLeft: number | null = null;
  private usedCards(chatId: string): number {
    return this.store.all().filter(p => p.chatId === chatId).length + Object.values(this.passCards).reduce((a, b) => a + b, 0);
  }
  private outcomeTimers: NodeJS.Timeout[] = [];
  status(): MaintenanceStatus {
    return { running: this.passing || this.starting || !!this.run, research: this.run ? this.info(this.run) : null, last: this.store.lastDone() ?? null, canResearch: this.d.engines().length > 0 };
  }
  /** The app's best choice for a research: Claude when it is on (else the first engine), its strongest model, extra-high
   *  effort where the engine has it, the web when it has it, the default cap, the shipped method. */
  defaults(): ResearchOptions | null {
    const engines = this.d.engines(), eng = engines.find(e => e.harness === 'claude') ?? engines[0];
    if (!eng) return null;
    return { harness: eng.harness, model: this.d.bestModel(eng.harness), effort: eng.effort ? 'xhigh' : null, web: eng.web, capUsd: RESEARCH_CAP_USD, prompt: defaultPrompt(this.d.lang()) };
  }
  private info(r: ResearchRunInfo): ResearchRunInfo {
    const { chatId, startedAt, endedAt, harness, model, effort, capUsd, costUsd, state, proposals, why } = r;
    return { chatId, startedAt, ...(endedAt ? { endedAt } : {}), harness, model, effort, capUsd, costUsd, state, proposals, ...(why ? { why } : {}) };
  }

  /** The button's one click: the free cleanup, then the research in the background (when an engine can run it). Resolves
   *  once the research has started (or, with no engine, once the cleanup is over and the end notice is out). */
  async runAll(): Promise<MaintenanceStatus> {
    if (this.passing || this.starting || this.run) throw new Error('La manutenzione è già in corso.');
    if (!this.d.root()) throw new Error('Scegli prima la cartella del brain.');
    this.passing = true;
    this.passCards = { bugs: 0, forget: 0, lint: 0, reverts: 0 };
    this.store.setClickAt(this.now());
    this.d.changed();
    let pass: MaintenanceRun | null = null;
    try { await this.refreshInventory(); pass = (await this.d.brain.maintain()).lastRun; }
    finally { this.passing = false; }
    this.passCards = { bugs: pass?.cards?.bugs ?? 0, forget: pass?.cards?.forget ?? 0, lint: pass?.cards?.lint ?? 0, reverts: pass?.cards?.reverts ?? 0 };
    const o = this.defaults();
    if (!o) { this.announce({ state: 'free', costUsd: 0 }, null); this.d.changed(); return this.status(); }
    try { await this.start(o); }
    catch (e) { this.announce({ state: 'failed', costUsd: 0, why: errText(e).slice(0, 200) }, null); this.d.changed(); }
    return this.status();
  }
  /** The end notice: what the click made, the cleanup's cards and the research's together. */
  private announce(end: { state: MaintenanceDone['state']; costUsd: number; why?: string }, chatId: string | null): void {
    const mine = chatId ? this.store.all().filter(p => p.chatId === chatId) : [];
    const d: MaintenanceDone = {
      at: this.now(), state: end.state, costUsd: end.costUsd, ...(end.why ? { why: end.why } : {}),
      proposals: this.passCards.forget + this.passCards.lint + this.passCards.reverts + mine.filter(p => !isAppCard(p)).length,
      issues: this.passCards.bugs + mine.filter(p => isAppCard(p)).length,
    };
    this.passCards = { bugs: 0, forget: 0, lint: 0, reverts: 0 };
    this.store.setLastDone(d);
    try { this.d.done?.(d); } catch (e) { log.warn('brain', 'maintenance end notice not sent', { cause: errText(e) }); }
  }

  async start(o: ResearchOptions): Promise<ResearchRunInfo> {
    if (this.run || this.starting) throw new Error('Una manutenzione con ricerca è già in corso.');
    const root = this.d.root();
    if (!root) throw new Error('Scegli prima la cartella del brain.');
    const engine = this.d.engines().find(e => e.harness === o?.harness);
    if (!engine) throw new Error('Motore non disponibile per la ricerca.');
    const model = o.model === null || o.model === undefined || o.model === '' ? null : String(o.model);
    if (model !== null && !MODEL_ID.test(model)) throw new Error('Modello non valido.');
    const effort = o.effort ?? null;
    if (effort !== null && (!engine.effort || !EFFORTS.includes(effort))) throw new Error('Effort non valido per questo motore.');
    const cap = Number(o.capUsd);
    if (!Number.isFinite(cap) || cap < CAP_RANGE.min || cap > CAP_RANGE.max) throw new Error(`Tetto di spesa tra ${CAP_RANGE.min} e ${CAP_RANGE.max} $.`);
    const method = typeof o.prompt === 'string' ? o.prompt.trim() : '';
    if (!method || method.length > MAX_PROMPT) throw new Error(`Il prompt va da 1 a ${MAX_PROMPT} caratteri.`);
    const web = o.web === true && engine.web, lang = this.d.lang();
    this.starting = true;
    try { return await this.open(engine.harness, model, effort, cap, method, web, lang, root); } finally { this.starting = false; }
  }
  /** When the previous maintenance research that read to its end started (ADR 0257: its chats were read then), else 30
   *  days ago. A capped one counts too: it spent its budget reading, and the same window again would cap again. */
  private sinceLast(): number {
    const last = this.store.runs().filter(x => x.state === 'done' || x.state === 'capped').reduce((m, x) => Math.max(m, x.startedAt), 0);
    return last || this.now() - FIRST_LOOK_DAYS * 86_400_000;
  }
  private async open(harness: Harness, model: string | null, effort: Effort | null, cap: number, method: string, web: boolean, lang: Lang, root: string): Promise<ResearchRunInfo> {
    // one nonce per research: the untrusted values of its pack go between markers no value can write (pack-fence.ts)
    const fence = makeFence(), state = this.d.brain.state();
    const pack = buildPack({ now: this.now(), runs: this.d.runs(), state, past: this.store.all(), appVersion: this.d.appVersion(), decisions: allPolicies(readLedger(this.d.userData)) });
    pack.context = await brainEvidence(root, fence, t => scrub(t, this.privacy()));
    // scrubbed whole, before a message is cut for the pack (a cut secret would no longer match the scrub)
    pack.repeats = repeatsSection(this.repeatGroups(state.skills, t => scrub(t, this.privacy())), fence.wrap, fence.note);
    const since = this.sinceLast();
    this.conversationIndex = this.d.conversationList?.(since).slice(0, CONVERSATIONS_MAX) ?? [];
    this.conversationSince = since;
    if (this.d.conversationList) pack.conversations = `${fence.note}\nThe chats and work threads active since the previous maintenance (${new Date(since).toISOString().slice(0, 10)}), newest first${this.conversationIndex.length >= CONVERSATIONS_MAX ? `, the newest ${CONVERSATIONS_MAX} only` : ''}. Read each one with section=conversations, chat=<id> (without offset it starts at the first item since then); continue nextOffset. No history is loaded until requested.\n${fence.wrap(JSON.stringify(this.conversationIndex.map(c => ({ ...c, title: scrub(c.title, this.privacy()) }))))}`;
    const frame = researchFrame(lang, { web, capUsd: cap, brainRoot: root });
    const noted = this.d.lessons?.noted() ?? [];
    const dropped = this.d.lessons?.dropped?.() ?? 0;
    const chat = await this.d.chats.create({ harness, cwd: root, title: RESEARCH_TITLE, research: { web }, prompt: [researchMessage(method, frame), SKILLS_FRAME].join('\n'),
      ...(model ? { model } : {}), ...(effort ? { effort } : {}) });
    const startedAt = this.now();
    this.run = { chatId: chat.id, startedAt, harness, model, effort, capUsd: cap, costUsd: 0, state: 'running', proposals: 0, sawWork: false, pack, timer: null, fence,
      lessons: { text: lessonsSection(noted, fence, t => scrub(t, this.privacy()), dropped), shown: noted.map(l => ({ id: l.id, seen: l.seen ?? 1 })), dropped, read: false } };
    const timer = setTimeout(() => { void this.finish('stopped', 'più di due ore senza finire').catch(() => { /* logged */ }); }, RESEARCH_MAX_MS);
    timer.unref?.();
    this.run.timer = timer;
    this.store.saveRun(this.info(this.run));
    log.info('brain', 'maintenance research started', { chat: chat.id, data: { harness, model, effort, web, cap } });
    this.d.changed();
    const info = this.info(this.run);
    // what the chat did while it was being created (an error, a quick end) counts too
    const now = this.d.chats.get(chat.id);
    if (now) this.chatUpdated(now);
    return info;
  }

  /** Every chat update (wiring: the 'chat:updated' event): the research's cost against its cap, and its end. */
  chatUpdated(c: ChatSummary): void {
    const r = this.run;
    if (!r || c.id !== r.chatId) return;
    r.costUsd = c.costUsd;
    if (c.costUsd > r.capUsd) { void this.finish('capped', `speso ${c.costUsd.toFixed(2)} $ su ${r.capUsd.toFixed(2)} $`).catch(() => { /* logged */ }); return; }
    if (c.state === 'starting' || c.state === 'running' || c.state === 'waiting') { r.sawWork = true; return; }
    if (c.state === 'error') void this.finish('failed', c.lastError ?? 'errore del motore').catch(() => { /* logged */ });
    else if (c.state === 'closed') void this.finish('stopped', 'chat chiusa').catch(() => { /* logged */ });
    else if (c.state === 'idle' && r.sawWork) void this.finish('done').catch(() => { /* logged */ });
  }

  async stop(): Promise<MaintenanceStatus> {
    if (this.run) await this.finish('stopped', 'fermata da te');
    return this.status();
  }

  private async finish(state: ResearchRunInfo['state'], why?: string): Promise<void> {
    const r = this.run;
    if (!r) return;
    this.run = null;
    if (r.timer) clearTimeout(r.timer);
    const c = this.d.chats.get(r.chatId);
    const info: ResearchRunInfo = { ...this.info(r), costUsd: c?.costUsd ?? r.costUsd, state, endedAt: this.now(), ...(why ? { why } : {}) };
    this.store.saveRun(info);
    // the noted lessons it read are done with; one that never opened the section, or was stopped or failed, shows
    // them again next time
    if ((state === 'done' || state === 'capped') && r.lessons.read && r.lessons.shown.length) {
      try { this.d.lessons?.reviewed(r.lessons.shown, r.lessons.dropped); } catch (e) { log.warn('brain', 'noted lessons not marked read', { cause: errText(e), hint: 'the next maintenance shows them again' }); }
    }
    if (state !== 'done' && c && !c.closedAt && (c.state === 'running' || c.state === 'starting' || c.state === 'waiting')) {
      try { await this.d.chats.stop(r.chatId); } catch (e) { log.warn('brain', 'maintenance research not stopped', { chat: r.chatId, cause: errText(e), hint: 'stop it from its chat' }); }
    }
    log.info('brain', 'maintenance research ended', { chat: r.chatId, data: { state, proposals: info.proposals, costUsd: info.costUsd } });
    this.announce({ state, costUsd: info.costUsd, ...(why ? { why } : {}) }, r.chatId);
    this.d.changed();
  }

  // ── the research chat's tools ────────────────────────────────────────────────────────────────────────────────────
  /** The chat calling is the research running now (its token's chat): anything else is refused. */
  private mine(chatId: string): NonNullable<ResearchService['run']> {
    if (!this.run || this.run.chatId !== chatId) throw new Error('This tool works only in the maintenance research chat while it runs.');
    return this.run;
  }
  pack(chatId: string, section: unknown, offset: unknown = undefined, chat: unknown = undefined): string {
    const r = this.mine(chatId), s = (section ?? 'summary') as PackSection;
    if (section === 'conversations' && chat !== undefined) {
      const selected = this.conversationIndex.find(c => c.id === chat);
      if (!selected || !this.d.conversationRead) throw new Error('Chat not in this research inventory.');
      const items = this.d.conversationRead(selected.id);
      // a long-lived chat (the Orchestrator) starts where the previous maintenance stopped, not at its first item
      const fresh = items.findIndex(i => i.at >= this.conversationSince), first = offset === undefined ? (fresh >= 0 ? fresh : Math.max(0, items.length - 20)) : offset;
      if (!Number.isSafeInteger(first) || Number(first) < 0 || Number(first) > items.length) throw new Error('Invalid conversation page offset.');
      const start = Number(first), page = threadPage(selected.title, items.slice(start, start + 20), start, r.fence, t => scrub(t, this.privacy()));
      return `Loaded history: ${items.length} items; this page starts at ${start}${start ? ' (earlier items: older, or read with a smaller offset)' : ''}; nextOffset: ${page.next < items.length ? page.next : 'none'}. History readers may omit older or unavailable sessions.\n${page.text}`;
    }
    if (section === LESSONS_SECTION) { r.lessons.read = true; return r.lessons.text; }
    if (!PACK_SECTIONS.includes(s)) throw new Error(`section: one of ${PACK_SECTIONS.join(', ')}.`);
    return r.pack[s];
  }

  propose(chatId: string, a: Input): { id: string; left: Record<string, number> } {
    const r = this.mine(chatId);
    const kind = a.kind as ResearchKind;
    if (!(RESEARCH_TOOL_KINDS as readonly string[]).includes(kind)) throw new Error(`kind: one of ${RESEARCH_TOOL_KINDS.join(', ')}.`);
    const card = this.card(kind, a, chatId);
    const fam = familyOf(kind), mine = this.store.all().filter(p => p.chatId === chatId);
    if (this.usedCards(chatId) >= RESEARCH_TOTAL_CAP) throw new Error('Limit reached: at most 7 ranked proposals per research.');
    card.rank = mine.length + 1;
    if (mine.filter(p => familyOf(p.kind) === fam).length >= RESEARCH_CAPS[fam]) throw new Error(`Limit reached: at most ${RESEARCH_CAPS[fam]} proposals of this family per research.`);
    const same = (p: ResearchProposal) => sameFinding(p.title, card.title) || !!p.change?.name && p.change.name === card.change?.name && p.state === 'open';
    // only a card still open or one the user said no to, of the same family: an approved, undone or reverted one may
    // come back (a bug that returned after its fix) (#353 review)
    const alive = (p: ResearchProposal) => (p.state === 'open' || p.state === 'rejected') && familyOf(p.kind) === fam;
    if (this.store.all().some(p => alive(p) && same(p))) throw new Error('Duplicate: the same proposal was already proposed.');
    const saved = this.store.add(card);
    r.proposals++;
    this.d.changed();
    const used = (f: keyof typeof RESEARCH_CAPS) => this.store.all().filter(p => p.chatId === chatId && familyOf(p.kind) === f).length;
    return { id: saved.id, left: Object.fromEntries((Object.keys(RESEARCH_CAPS) as (keyof typeof RESEARCH_CAPS)[]).map(f => [f, RESEARCH_CAPS[f] - used(f)])) };
  }

  /** A tool call's arguments as a card, checked: words in bounds, a skill change or a skill to forget. */
  private card(kind: ResearchKind, a: Input, chatId: string | null): Omit<ResearchProposal, 'id' | 'at' | 'state'> {
    const sources: ResearchSource[] = (() => {
      if (a.sources === undefined) return [];
      if (!Array.isArray(a.sources) || a.sources.length > 8) throw new Error('sources: at most 8.');
      return a.sources.map((s, i) => {
        const o = (s ?? {}) as Input, url = str(o.url, 500, `sources[${i}].url`);
        if (!/^https:\/\/[^\s]+$/.test(url)) throw new Error(`sources[${i}].url: an https page.`);
        return { title: str(o.title, 200, `sources[${i}].title`), url };
      });
    })();
    const base = {
      chatId, kind, title: str(a.title, 120, 'title'), adds: str(a.adds, 1500, 'adds', false), removes: str(a.removes, 1500, 'removes', false),
      why: str(a.why, 1500, 'why'), evidence: strList(a.evidence, 12, 300, 'evidence'), sources,
      expected: str(a.expected, 600, 'expected', false), risk: str(a.risk, 600, 'risk', false),
    };
    if (!base.adds && !base.removes) throw new Error('adds or removes: say what the proposal adds or removes.');
    const out: Omit<ResearchProposal, 'id' | 'at' | 'state'> = { ...base };
    if (kind === 'forget') out.forget = this.forget(a.forget);
    else out.change = this.change(a.change);
    // «riuscito se…» (ADR 0194): the research's criterion, else skill-used; in the user's words
    const success = parseSuccess(a.success) ?? defaultSuccess(out.change);
    if (success && out.change) out.success = { ...success, text: successText(success, this.d.lang()) };
    return out;
  }
  private change(v: unknown): ResearchChange {
    const o = (v ?? {}) as Input;
    const name = typeof o.name === 'string' && o.name.trim() ? str(o.name, 64, 'change.name') : '';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error('change.name: the skill\'s kebab-case name.');
    const text = str(o.text, 8000, 'change.text');
    if (/\b(permission|allowedTools|bypass|hooks?\b|settings\.json)/i.test(text) && /\b(allow|grant|skip|disable|bypass|add)\b/i.test(text)) throw new Error('A change never grants permissions or touches settings or hooks.');
    return { target: 'skill', name, text };
  }
  private forget(v: unknown): ResearchForget {
    const o = (v ?? {}) as Input;
    if (o.what !== 'skill') throw new Error('forget.what: skill.');
    const name = str(o.name, 600, 'forget.name');
    if (!this.d.brain.state().skills.some(s => s.name === name && s.home === 'brain')) throw new Error('forget.name: no such skill in the brain (the user\'s own skills are never forgotten).');
    return { what: 'skill', name };
  }

  private issuesWanted(): boolean { return issueCardsWanted(readLedger(this.d.userData), this.now()); }

  // ── the free cleanup's own cards (zero tokens) ───────────────────────────────────────────────────────────────────
  /** After the pass the user started: one app bug per new log group (never one already carded or dismissed), and the
   *  brain skills no job used in 60 days (never one already proposed in the last 90 days). */
  afterPass(logs: LogScan): { bugs: number; forget: number; lint: number; reverts: number } {
    const all = this.store.all(), p = this.privacy(), w = CLEANUP_WORDS[this.d.lang() === 'it' ? 'it' : 'en'];
    let bugs = 0, forget = 0;
    // Reserve five of the seven slots for deep findings when a research engine is available.
    const budget = this.d.engines().length ? 2 : RESEARCH_TOTAL_CAP;
    // only while this user still opens them (their own last answers on issue cards, policy.ts issueCardsWanted)
    const wanted = this.issuesWanted();
    for (const g of (wanted ? logs.groups.filter(x => !x.known) : []).sort((a, b) => Number(b.lvl === 'error') - Number(a.lvl === 'error') || b.count - a.count)) {
      if (all.some(x => x.logKey === g.key) || bugs >= RESEARCH_CAPS.app || bugs >= budget) continue;
      const where = `${g.scope} · ${g.msg}`;
      if (matchingIssue(scrub(`${g.scope}: ${g.msg}`, p).slice(0, 120), this.inventory)) continue;
      this.store.add({ chatId: null, rank: RESEARCH_TOTAL_CAP - budget + bugs + 1, kind: 'app-bug', title: scrub(where, p).slice(0, 120), adds: '', removes: scrub(w.bugRemoves(oneLine(g.msg), g.count), p),
        why: w.bugWhy(g.count, g.lvl), evidence: [], sources: [], expected: '', risk: '', logKey: g.key,
        issue: { repo: this.inventory.repo, dedup: { status: this.inventory.status, at: this.inventory.at, note: this.inventory.note, count: this.inventory.issues.length }, title: scrub(`${g.scope}: ${g.msg}`, p).slice(0, 120), labels: ['bug'], body: scrub([
          w.issueLead(g.lvl, g.count), '',
          `**${w.issueGroup}**`, '', `- scope: \`${oneLine(g.scope).replace(/`/g, "'")}\``, `- ${w.issueMessage}: ${oneLine(g.msg)}`, ...(g.cause ? [`- ${w.issueCause}: ${oneLine(g.cause)}`] : []), '',
          // a sample with backticks cannot close the fence
          `**${w.issueSample}**`, '', '````', oneLine(g.sample).slice(0, 600).replace(/`{3,}/g, m => "'".repeat(m.length)), '````', '',
          `**${w.issueExpectedH}**`, '', w.issueExpected, '',
          `**${w.issueVerifyH}**`, '', w.issueVerify,
          '', `_${w.issueBy}_`,
        ].join('\n'), p).slice(0, 8000) } });
      bugs++;
    }
    const recent = (name: string) => all.some(x => x.kind === 'forget' && x.forget?.name === name && x.at >= this.now() - 90 * 86_400_000);
    for (const c of forgetCandidates(this.d.brain.state().skills, this.d.runs(), this.now())) {
      if (forget >= RESEARCH_CAPS.forget || bugs + forget >= budget || recent(c.name)) continue;
      const since = c.lastUsed ? new Date(c.lastUsed).toISOString().slice(0, 10) : null;
      this.store.add({ chatId: null, rank: RESEARCH_TOTAL_CAP - budget + bugs + forget + 1, kind: 'forget', title: w.forgetTitle(c.name), adds: '', removes: w.forgetRemoves(c.name, c.description.slice(0, 200), c.usedBy),
        why: w.forgetWhy(since), evidence: [`skill ${c.name}: 0 / 60d`], sources: [], expected: w.forgetExpected, risk: w.forgetRisk,
        forget: { what: 'skill', name: c.name, lastUsed: c.lastUsed ?? null, uses: 0 } });
      forget++;
    }
    this.cleanupLeft = budget - bugs - forget;
    let lint: number, reverts: number;
    // the budget belongs to this pass only: a throw must not leave it for the hourly outcome check
    try { lint = this.lint(); reverts = this.outcomes(); } finally { this.cleanupLeft = null; }
    if (bugs || forget || lint || reverts) this.d.changed();
    return { bugs, forget, lint, reverts };
  }

  /** The brain lint (ADR 0194, M2), zero tokens: new findings become cards (never one already carded, approved or
   *  rejected: its key), at most LINT_CAPS per check; an open lint card whose problem is gone is dismissed. */
  lint(): number {
    // the real folder: the skills are listed by their real paths (BrainModelService), a linked brain root must match them
    let root: string;
    try { const r = this.d.root(); if (!r) return 0; root = fs.realpathSync(r); } catch { return 0; }
    const hashFile = path.join(this.d.userData, 'brain-lint.json');
    let hashes: Record<string, string> = {};
    try { const raw = readLocal(hashFile) as { hashes?: Record<string, string> } | undefined; if (raw?.hashes && typeof raw.hashes === 'object') hashes = { ...raw.hashes }; } catch { /* a fresh baseline */ }
    let records: ReturnType<typeof readMemoryRecords> = [];
    try { records = readMemoryRecords(root); } catch (e) { log.warn('brain', 'brain lint: memory not read', { cause: errText(e), hint: 'the fact checks wait for a readable memory/records.json; the note checks still run' }); }
    let found: LintFinding[];
    try { found = lintBrain({ root, skills: this.d.brain.state().skills, records, hashes }); }
    catch (e) { log.warn('brain', 'brain lint failed', { cause: errText(e), hint: 'the next «Manutenzione» tries again' }); return 0; }
    try { writeLocal(hashFile, { version: 1, hashes }); } catch (e) { log.warn('brain', 'brain lint hashes not saved', { cause: errText(e), hint: 'a changed cited file is noticed one pass later' }); }
    const all = this.store.all(), keys = new Set(found.map(f => f.key));
    // a problem fixed by hand (or by another card) takes its open card away
    for (const p of all.filter(x => x.kind === 'lint' && x.state === 'open' && x.lint && !keys.has(x.lint.key))) this.store.update(p.id, { state: 'dismissed', decidedAt: this.now() });
    const seen = new Set(all.filter(x => x.lint).map(x => x.lint!.key));
    const lang = this.d.lang();
    let made = 0;
    for (const check of LINT_ORDER) {
      let n = all.filter(x => x.kind === 'lint' && x.state === 'open' && x.lint?.check === check).length;
      for (const f of found.filter(x => x.check === check)) {
        if (n >= LINT_CAPS[check] || seen.has(f.key) || this.cleanupLeft === 0) continue;
        this.store.add({ ...lintCard(f, lang), ...(this.cleanupLeft !== null ? { rank: RESEARCH_TOTAL_CAP - this.cleanupLeft + 1 } : {}) }); seen.add(f.key); n++; made++;
        if (this.cleanupLeft !== null) this.cleanupLeft--;
      }
    }
    log.info('brain', 'brain lint', { data: { found: found.length, cards: made, ...Object.fromEntries(LINT_ORDER.map(c => [c, found.filter(f => f.check === c).length])) } });
    return made;
  }

  /** The «riuscito se…» check (ADR 0194, M4): a card «Questo cambio non ha aiutato: lo annullo?» per change that got
   *  worse (never twice for one change). Returns the cards made. */
  outcomes(): number {
    const worse = this.d.brain.outcomes?.() ?? [];
    if (!worse.length) return 0;
    const all = this.store.all(), lang = this.d.lang();
    let made = 0;
    for (const r of worse) {
      if (all.some(p => p.revert?.changeId === r.changeId) || this.cleanupLeft === 0) continue;
      this.store.add({ ...revertCard(r, lang), ...(this.cleanupLeft !== null ? { rank: RESEARCH_TOTAL_CAP - this.cleanupLeft + 1 } : {}) }); made++;
      if (this.cleanupLeft !== null) this.cleanupLeft--;
      log.info('brain', 'maintenance change did not help', { data: { change: r.changeId, metric: r.criterion.metric, before: r.check.before, after: r.check.after } });
    }
    return made;
  }

  // ── Proposte (the 'research' source) ─────────────────────────────────────────────────────────────────────────────
  /** Open findings, newest first: brain changes and what to forget, and the app cards that open an issue. */
  cards(): ResearchProposal[] {
    // one total order (#353 review): a research's cards together, the newest research first, by its rank inside; a
    // cleanup card (no chat) stands on its own time
    const open = this.store.all().filter(p => p.state === 'open'), latest = new Map<string, number>();
    for (const p of open) if (p.chatId) latest.set(p.chatId, Math.max(latest.get(p.chatId) ?? 0, p.at));
    const group = (p: ResearchProposal): number => (p.chatId ? latest.get(p.chatId)! : p.at);
    return open.sort((a, b) => group(b) - group(a) || (a.chatId && a.chatId === b.chatId ? (a.rank ?? Infinity) - (b.rank ?? Infinity) : 0) || b.at - a.at || a.id.localeCompare(b.id));
  }
  /** When the user last pressed «Manutenzione»: the other parts of the app's skill and rule proposals made after it
   *  wait for the next click (ADR 0153). null = never pressed. */
  clickAt(): number | null { return this.store.clickAt(); }
  /** The app repository as owner/name, null when unknown (an app card then cannot be approved). */
  repo(): string | null { return repoOf(this.d.issuesUrl()); }
  async approve(id: string): Promise<string> {
    const p = this.store.get(id);
    if (!p || p.state !== 'open') throw new Error('Proposta non più aperta.');
    if (isAppCard(p)) {
      const repo = this.repo();
      if (!p.issue || !repo || !this.d.issues) throw new Error('Repository dell\'app sconosciuto: la issue non si può aprire.');
      if (p.issue.repo && p.issue.repo !== repo) throw new Error('Il repository è cambiato: prepara una nuova proposta.');
      if (p.issue.duplicateOf) throw new Error('Issue già aperta: non verrà creata una copia.');
      let review = false;
      if (this.d.openIssues) {
        const current = await this.d.openIssues(repo);
        if (matchingIssue(p.issue.title, current)) throw new Error('Issue già aperta: non verrà creata una copia.');
        // the open issues could not be read again (offline, private repository, GitHub's hourly limit): never created
        // blindly, the pre-filled page lets the user look for a copy before submitting
        review = current.status !== 'checked';
      }
      const opened = await this.d.issues.open(repo, p.issue, review ? { review } : undefined);
      // a second click while gh was working finds the card decided already
      if (this.store.get(id)?.state !== 'open') return opened.url;
      this.store.update(id, { state: 'approved', decidedAt: this.now(), issueUrl: opened.url });
      log.info('brain', 'maintenance issue opened', { data: { kind: p.kind, via: opened.via } });
      this.d.changed();
      return opened.url;
    }
    const changeId = this.d.brain.apply(p);
    this.store.update(id, { state: 'approved', decidedAt: this.now(), changeId });
    log.info('brain', 'maintenance finding approved', { data: { kind: p.kind, change: changeId } });
    this.d.changed();
    return changeId;
  }
  reject(id: string): void {
    const p = this.store.get(id);
    if (!p || p.state !== 'open') throw new Error('Proposta non più aperta.');
    this.store.update(id, { state: 'rejected', decidedAt: this.now() });
    // a bug from a log group: that group is known noise now, never carded again
    if (p.logKey) { try { this.d.brain.noise(p.logKey, true); } catch (e) { log.warn('brain', 'log group not marked known', { cause: errText(e) }); } }
    this.d.changed();
  }

  // ── Andamento → Manutenzione (ADR 0379) ─────────────────────────────────────────────────────────────────────────
  private repeatsCache: { at: number; groups: RepeatGroup[] } | null = null;
  /** The user's requests that came back in the last 30 days (repeats.ts); `clean` runs on each whole message first. */
  private repeatGroups(skills: readonly { name: string; description: string }[], clean?: (s: string) => string): RepeatGroup[] {
    const now = this.now();
    try { return this.d.userMessages ? repeatedAsks(this.d.userMessages(now - 30 * 86_400_000), skills, now, 30, clean) : []; }
    catch (e) { log.warn('brain', 'repeated requests not read', { cause: errText(e), hint: 'Andamento shows none until the next read' }); return []; }
  }
  /** The same for the tab, read at most every 10 minutes (it reads every chat of the month). */
  repeats(skills: readonly { name: string; description: string }[]): RepeatGroup[] {
    const now = this.now();
    if (this.repeatsCache && now - this.repeatsCache.at < 10 * 60_000) return this.repeatsCache.groups;
    const groups = this.repeatGroups(skills);
    this.repeatsCache = { at: now, groups };
    return groups;
  }
  /** The tab's data: the repeated requests, what the maintenance changed in the last 30 days (skills with their uses
   *  since; the user's own changes and the app's layout upgrades are not maintenance), and how many of its cards still
   *  wait for the user. */
  overview(): MaintenanceOverview {
    const now = this.now(), since = now - 30 * 86_400_000, runs = this.d.runs(), state = this.d.brain.state();
    const changes = state.changes.filter(c => !NOT_MAINTENANCE.has(c.job) && c.at >= since).sort((a, b) => b.at - a.at).map(c => {
      const after = runs.filter(r => (r.endedAt ?? r.startedAt) >= c.at);
      const uses = c.kind !== 'skill' || c.action === 'remove' || !after.some(r => r.tags) ? null : skillUse(after).get(c.target)?.uses ?? 0;
      return { changeId: c.id, at: c.at, kind: c.kind, action: c.action, name: c.target, summary: c.summary, reason: c.reason, uses, canRollback: c.canRollback, ...(c.rolledBackAt ? { rolledBackAt: c.rolledBackAt } : {}) };
    });
    return { at: now, repeats: this.repeats(state.skills), changes, waiting: this.cards().length };
  }
}
