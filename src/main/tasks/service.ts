// The Task page's data (ADR 0079: the section was DevOps), kept by main: the tasks imported by themselves from the
// connected tools, Azure DevOps today: runs the brain's own read-only script ops/tools/devops-me.mjs (news for the
// user since the last read, open work items, old reviews, then --prs for the live PRs; both with --full: the details of
// each work item, i.e. description, last comments and test cases, so the page shows them without opening DevOps) as a Node child with Electron's
// binary, never an AI chat, so a read costs no tokens. No timer, feed or alert of its own any more (ADR 0374): the
// DevOps scheduled activity (activities/service.ts) runs on its schedule, tells the Orchestrator what changed, and
// calls refresh() so this data (brief, quality gate, chat chips) comes from the same read. The repos of the PRs on the page are matched to local clones
// (repoDirs: "Discuti" tells the Orchestrator the folder of a PR's work). State and read marks are kept in
// userData/tasks.json so the page opens with the last read. Then, when the brain has it, ops/tools/qa-status.mjs
// --mine --json: the "Test e QA" section (my PRs' test plans); a failure there keeps the last QA and never fails the read. Read-only by construction: the app never writes to DevOps.
// A brain without its own devops-me.mjs (every fresh brain, ADR 0072) is read by the app's copy, out/tasks/devops-me.mjs
// (source: devops-me.mjs beside this file), so the page works without any file in the brain (issue #95); onRead tells
// the Azure DevOps connector each good read (index.ts), so Settings shows it verified without a manual check.
// Used by wiring.ts (tasks:* channels); logic in model.ts.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import type { DevopsDetail, DevopsItem, DevopsPr, DevopsPrRef, TasksState, QaReport, Settings } from '../../shared/contract';
import type { FeedInput } from '../services';
import type { RunResult } from '../brain/node';
import { retryTaskRead } from './read-retry';
import { log, errText } from '../log';
import { causeOf, detailsOf, errorOf, itemOf, mergeNews, newsOf, parseNewsRun, parsePrsRun, parseQaRun, prOf, qaReportOf, prRefOf, windowDays, KEEP_DAYS, MAX_NOTIFIED, type StoredNews } from './model';

export const SCRIPT = 'ops/tools/devops-me.mjs';
export const QA_SCRIPT = 'ops/tools/qa-status.mjs';
/** the state file's name before ADR 0079 (the section was called DevOps) */
const LEGACY_FILE = 'devops.json';
const RUN_TIMEOUT_MS = 180_000;
const MAX_READ_KEYS = 2000;

interface Saved {
  lastOk: number | null;
  news: StoredNews[];
  read: string[];
  assigned: DevopsItem[];
  urgent: DevopsItem[];
  oldReviews: DevopsPrRef[];
  reviews: DevopsPrRef[];
  prs: DevopsPr[];
  details: Record<string, DevopsDetail>;
  qa: QaReport[];
  qaAt: number | null;
  /** keys of the news already seen by a read (alerts dedupe across restarts) */
  notified: string[];
}
const some = <T>(v: unknown, f: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null) : []);
const found = (root: string, rel: string): string | null => { const p = path.join(root, rel); return fs.existsSync(p) ? p : null; };
/** The reader the app ships (scripts/build.mjs copies it to out/tasks/ beside out/main/; in the sources it sits beside
 *  this file): used when the brain has no script of its own. Null when the file is not there. */
export function appScript(bundleUrl: string = import.meta.url): string | null {
  try { const p = path.join(path.dirname(fileURLToPath(bundleUrl)), '..', 'tasks', 'devops-me.mjs'); return fs.existsSync(p) ? p : null; } catch { return null; }
}
/** The brain's own script first (the owner's personal one wins), else the app's. */
export const defaultLocate = (root: string): string | null => found(root, SCRIPT) ?? appScript();
const defaultLocateQa = (root: string): string | null => found(root, QA_SCRIPT);
const EMPTY: Saved = { lastOk: null, news: [], read: [], assigned: [], urgent: [], oldReviews: [], reviews: [], prs: [], details: {}, qa: [], qaAt: null, notified: [] };
/** A repo name usable as a folder name (no path separators, not only dots). */
const SAFE_REPO = /^(?!\.+$)[A-Za-z0-9._-]{1,100}$/;
const defaultRepoDir = (repo: string): string | null => { const p = path.join(os.homedir(), 'source', 'repos', repo); return fs.existsSync(p) ? p : null; };

export interface TaskDeps {
  file: string;                                          // userData/tasks.json
  brainRoot: () => string | null;
  settings: () => Settings['tasks'];
  run: (script: string, args: string[], cwd: string, timeoutMs: number) => Promise<RunResult>;
  emit: (s: TasksState) => void;
  feed: (events: FeedInput[]) => void;
  now?: () => number;
  /** where the script is (null = missing); default <brainRoot>/ops/tools/devops-me.mjs if it exists, else the app's own */
  locate?: (root: string) => string | null;
  /** where qa-status.mjs is (null = missing: no "Test e QA"); default <brainRoot>/ops/tools/qa-status.mjs if it exists */
  locateQa?: (root: string) => string | null;
  /** a repo's local clone (null = none); default <home>/source/repos/<repo> if it exists */
  repoDir?: (repo: string) => string | null;
}

/** The read failed because the PC could not reach the service (offline, VPN off, DNS, a proxy): the page says so with
 *  its hint and reads again later; it is the network, not a bug, so it is logged at info (#310, #333). */
export const OFFLINE = /fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|Max retries exceeded|Failed to establish a new connection|getaddrinfo|socket hang up|network is unreachable/i;
const offline = (r: RunResult): boolean => OFFLINE.test(r.stderr ?? '');

export class TaskService {
  private saved: Saved;
  private running: Promise<TasksState> | null = null;
  private error: TasksState['error'] = null;
  private qaError: string | null = null;
  private nextAt: number | null = null;
  private stopped = false;
  private readonly retryAbort = new AbortController();
  private retryNoted = false;
  /** the news answer of the last read (null while it runs or after a failed one) and how many days it covers: the DevOps
   *  activity takes it from here, so one run reads DevOps once (L2) */
  private newsRaw: { days: number; stdout: string } | null = null;
  /** the widest window a caller asked for; the next read covers it */
  private minDays = 0;
  /** settles when the running read has its news answer (or ends without one) */
  private newsDone: Promise<void> = Promise.resolve();
  private signalNews: () => void = () => undefined;
  private readonly now: () => number;
  private readonly dirs = new Map<string, string | null>();
  private readonly readListeners = new Set<(s: TasksState) => void>();

  constructor(private readonly d: TaskDeps) {
    this.now = d.now ?? Date.now;
    this.saved = this.load();
  }

  get(): TasksState {
    const s = this.d.settings();
    const read = new Set(this.saved.read);
    const news = this.saved.news.map(n => ({ ...n, unread: !read.has(n.key) }));
    return {
      enabled: s.enabled, everyMin: s.everyMin, sound: s.sound !== false, running: this.running !== null, at: this.saved.lastOk, nextAt: this.nextAt, error: this.error,
      news, assigned: this.saved.assigned, urgent: this.saved.urgent, oldReviews: this.saved.oldReviews, reviews: this.saved.reviews, prs: this.saved.prs, details: this.saved.details,
      unread: news.filter(n => n.unread).length, qa: this.saved.qa, qaAt: this.saved.qaAt, qaError: this.qaError, repoDirs: this.repoDirs(),
    };
  }

  /** The local clones of the repos on the page (looked up once per repo name while the app runs). */
  private repoDirs(): Record<string, string> {
    const repos = new Set([...this.saved.prs, ...this.saved.reviews, ...this.saved.qa.flatMap(q => (q.pr ? [q.pr] : []))].map(p => p.repo));
    const out: Record<string, string> = {};
    for (const r of repos) {
      if (!SAFE_REPO.test(r)) continue;
      if (!this.dirs.has(r)) this.dirs.set(r, (this.d.repoDir ?? defaultRepoDir)(r));
      const dir = this.dirs.get(r);
      if (dir) out[r] = dir;
    }
    return out;
  }

  /** Called after each good read (no error) with the new state; returns the unsubscribe. */
  onRead(listener: (s: TasksState) => void): () => void {
    this.readListeners.add(listener);
    return () => { this.readListeners.delete(listener); };
  }

  /** Connector account verification starts its own read after any older read finishes. */
  async refreshFresh(): Promise<TasksState> {
    // Connector verification must not inherit a read started before its account check.
    while (this.running) await this.running;
    return this.refresh();
  }

  /** Reads DevOps now; a read already running is joined (one at a time). */
  refresh(): Promise<TasksState> {
    if (this.running) return this.running;
    // the answer is the state AFTER the read (running false, next timer planned), not the one read() saw
    this.newsDone = new Promise<void>(res => { this.signalNews = res; });
    this.running = this.read().finally(() => { this.signalNews(); this.running = null; this.d.emit(this.get()); }).then(() => this.get());
    this.d.emit(this.get());
    return this.running;
  }

  /** The DevOps activity's read: refreshes the Task data and gives the news answer of that SAME read, at least `days` wide
   *  (a joined read that is too short is followed by one that is not). A failure comes back as a RunResult with code 1. */
  async newsRun(days: number): Promise<RunResult> {
    this.minDays = Math.max(this.minDays, Math.min(KEEP_DAYS, days));
    for (let i = 0; i < 2; i++) {
      if (i > 0) while (this.running) await this.running;   // the joined read was too short: wait it out, then read again
      const whole = this.refresh();
      await Promise.race([this.newsDone, whole]);   // the news answer is ready long before the PRs and the QA are read: do not wait for them
      if (!this.newsRaw) break;   // the news read itself failed: say why, no second try
      if (this.newsRaw.days >= Math.min(KEEP_DAYS, days)) return { stdout: this.newsRaw.stdout, stderr: '', code: 0 };
    }
    const e = this.error;
    return { stdout: '', stderr: e ? `${e.message}${e.command ? ` ${e.command}` : ''}` : 'lettura di DevOps non riuscita', code: 1 };
  }

  markRead(keys?: string[]): TasksState {
    const all = keys ?? this.saved.news.map(n => n.key);
    const read = new Set(this.saved.read);
    for (const k of all) if (typeof k === 'string') read.add(k);
    this.saved = { ...this.saved, read: [...read].slice(-MAX_READ_KEYS) };
    this.save();
    const s = this.get();
    this.d.emit(s);
    return s;
  }

  /** Settings changed (or app start): the page shows the state. No timer of its own any more (ADR 0374): the DevOps
   *  activity's run reads and calls refresh(), so nothing here starts a read by itself or notifies. */
  schedule(): void {
    this.nextAt = null;
    this.d.emit(this.get());
  }

  shutdown(): void {
    this.stopped = true;
    this.retryAbort.abort();
  }

  private async read(): Promise<TasksState> {
    this.retryNoted = false;
    this.newsRaw = null;   // first of all: an early return below must never leave the previous read's news standing as fresh
    if (this.stopped) return this.get();
    const root = this.d.brainRoot();
    const script = root ? (this.d.locate ?? defaultLocate)(root) : null;
    if (!root || !script) {
      this.error = { kind: 'script', message: root ? `Manca lo script di lettura ${SCRIPT}: non è nella cartella del brain e nemmeno nell'app (reinstalla l'app).` : 'Scegli prima la cartella del brain: la lettura di DevOps usa il suo script devops-me.mjs.' };
      return this.get();
    }
    const now = this.now();
    const days = Math.max(windowDays(this.saved.lastOk, now), this.minDays);
    this.minDays = 0;
    const t0 = Date.now();
    const run = (args: string[]) => retryTaskRead(() => this.d.run(script, args, root, RUN_TIMEOUT_MS), this.retryAbort.signal, () => this.d.brainRoot() === root, () => {
      if (this.retryNoted) return; this.retryNoted = true;
      log.info('task', 'Transient connection failure; retrying read', { cause: 'Temporary network error', hint: 'Retrying up to three attempts with backoff; the last successful Task data remains available.' });
    });
    const news = await run(['--json', '--full', '--days', String(days)]);
    if (!news) return this.get();
    if (news.code !== 0) return this.fail(news, 'Lettura delle novità');
    let parsed;
    try { parsed = parseNewsRun(news.stdout); } catch (e) { return this.fail({ ...news, code: 1, stderr: errText(e) }, 'Lettura delle novità'); }
    this.newsRaw = { days, stdout: news.stdout };
    this.signalNews();
    const prs = await run(['--prs', '--json', '--full']);
    if (!prs) return this.get();
    if (prs.code !== 0) return this.fail(prs, 'Lettura delle PR');
    let prList;
    try { prList = parsePrsRun(prs.stdout); } catch (e) { return this.fail({ ...prs, code: 1, stderr: errText(e) }, 'Lettura delle PR'); }

    const { all } = mergeNews(this.saved.news, parsed.news, now);
    // details only of what this read listed (an older brain script without --full gives none: the page shows rows only)
    this.saved = { ...this.saved, lastOk: now, news: all, assigned: parsed.assigned, urgent: parsed.urgent, oldReviews: parsed.oldReviews,
      reviews: [...parsed.news.flatMap(n => (n.kind === 'review' && n.pr ? [n.pr] : [])), ...parsed.oldReviews], prs: prList.prs, details: { ...prList.details, ...parsed.details } };
    this.error = null;
    this.save();
    // no feed and no alert here: telling the user what changed is the DevOps activity's job (activities/service.ts), once
    this.d.emit(this.get());   // the page shows news and PRs now, not after the (slower) QA read
    for (const l of this.readListeners) { try { l(this.get()); } catch (e) { log.warn('task', 'read listener failed', { cause: errText(e), hint: 'the Task page is fine; only the connector status may lag' }); } }
    await this.readQa(root);
    log.info('task', 'read', { data: { days, news: parsed.news.length, assigned: parsed.assigned.length, prs: prList.prs.length, ms: Date.now() - t0 } });
    return this.get();
  }

  /** "Test e QA" after a good read: qa-status.mjs --mine --json; its failure is said in the section, the last QA stays. */
  private async readQa(root: string): Promise<void> {
    const script = (this.d.locateQa ?? defaultLocateQa)(root);
    if (!script) { this.qaError = null; return; }
    const r = await this.d.run(script, ['--mine', '--json'], root, RUN_TIMEOUT_MS);
    let qa: QaReport[] | null = null;
    let bad = r;
    try { if (r.code === 0) qa = parseQaRun(r.stdout); } catch (e) { bad = { ...r, code: 1, stderr: errText(e) }; }
    if (!qa) {
      this.qaError = errorOf(bad, 'Lettura dei test').message;
      log[offline(bad) ? 'info' : 'warn']('task', 'QA read failed', { cause: causeOf(bad), hint: `run node ${QA_SCRIPT} --mine in the brain folder to see the error`, data: { code: r.code } });
      return;
    }
    this.qaError = null;
    this.saved = { ...this.saved, qa, qaAt: this.now() };
    this.save();
  }

  private fail(r: RunResult, what: string): TasksState {
    const was = this.error?.kind;
    this.error = errorOf(r, what);
    // an expired login says so in the feed once (also when the page is closed), not at every automatic read
    if (this.error.kind === 'login' && was !== 'login') this.d.feed([{ kind: 'task', title: 'DevOps: accesso scaduto', detail: 'Lancia «az login» in un terminale, poi riprova dalla pagina Attività (Esegui ora sull\'attività DevOps)' }]);
    log[offline(r) ? 'info' : 'warn']('task', `${what} failed`, { cause: causeOf(r), hint: this.error.kind === 'login' ? 'run `az login` in a terminal, then Aggiorna ora' : `run node ${SCRIPT} --json in the brain folder to see the error`, data: { code: r.code } });
    return this.get();
  }

  private load(): Saved {
    // the file was devops.json before the section became Task (ADR 0079): renamed once, so the last read is kept
    const old = path.join(path.dirname(this.d.file), LEGACY_FILE);
    try { if (!fs.existsSync(this.d.file) && fs.existsSync(old)) fs.renameSync(old, this.d.file); } catch (e) { log.warn('task', `${LEGACY_FILE} not renamed`, { cause: errText(e), hint: 'the page starts empty and reads again' }); }
    try {
      const raw = JSON.parse(fs.readFileSync(this.d.file, 'utf8')) as Partial<Saved>;
      const news = some(raw.news, newsOf), oldReviews = some(raw.oldReviews, prRefOf);
      // a file from before "reviews" existed (2026-10-12): rebuilt from its review news and old reviews, as a read does
      const reviews = Array.isArray(raw.reviews) ? some(raw.reviews, prRefOf)
        : [...news.flatMap(n => (n.kind === 'review' && n.pr ? [n.pr] : [])), ...oldReviews].filter((p, i, xs) => xs.findIndex(x => x.id === p.id) === i);
      return {
        lastOk: typeof raw.lastOk === 'number' ? raw.lastOk : null,
        qaAt: typeof raw.qaAt === 'number' && Number.isFinite(raw.qaAt) ? raw.qaAt : null,
        // every row checked again, like the script's output: a hand-edited file never breaks the start
        news, read: Array.isArray(raw.read) ? raw.read.filter(k => typeof k === 'string') : [],
        assigned: some(raw.assigned, itemOf), urgent: some(raw.urgent, itemOf), oldReviews, reviews, prs: some(raw.prs, prOf), details: detailsOf(raw.details), qa: some(raw.qa, qaReportOf),
        // a file from before the alerts (2026-10-13): what it already lists is the baseline, never alerted
        notified: Array.isArray(raw.notified) ? raw.notified.filter((k): k is string => typeof k === 'string').slice(-MAX_NOTIFIED) : news.map(n => n.key),
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') log.warn('task', 'tasks.json unreadable, starting empty', { cause: errText(e), hint: 'it is rebuilt on the next read' });
      return { ...EMPTY };
    }
  }

  /** Temp file + rename. On Windows the rename can fail for a moment (EPERM/EBUSY while an antivirus or the indexer
   *  holds the file, seen under the full test run: a mark read was lost): retry briefly, then write the file directly
   *  (as config.ts). */
  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.d.file), { recursive: true });
      const text = JSON.stringify(this.saved);
      const tmp = `${this.d.file}.tmp`;
      fs.writeFileSync(tmp, text);
      for (let i = 0; i < 5; i++) {
        try { fs.renameSync(tmp, this.d.file); return; } catch (e) {
          if (!['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (i + 1));
        }
      }
      fs.writeFileSync(this.d.file, text);
      try { fs.unlinkSync(tmp); } catch { /* left behind: harmless */ }
    } catch (e) {
      log.warn('task', 'tasks.json not saved', { cause: errText(e), hint: 'check userData is writable; the page keeps working from memory' });
    }
  }
}
