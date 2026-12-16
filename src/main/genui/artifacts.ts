// Generative UI, the main half (ADR 0033): the show_ui tool on every chat's own MCP endpoint and the store of the
// visuals it makes ("artifacts", ChatItem kind 'artifact'). A chat passes a catalog component name + props
// (shared/genui.ts checks them: a wrong call gets a clear error back as the tool result, so the model retries); the
// visual becomes an item of the calling chat (target chat), of its Orchestrator (target orchestrator: the Orchestrator's panel shows it with
// the sender's name) or waits for the chat's next AskUserQuestion (target next-ask: attached to it when the question
// arrives, a plain card after ASK_WAIT_MS). Visuals live in <userData>/artifacts/<chatId>.json (at most
// ARTIFACT_MAX_PER_CHAT per chat), so they survive a transcript reload and a restart; chat:items merges them in by time.
// It watches the events main sends to the page (pending:added links, chat:removed forgets), like run/asks.ts.
// Used by wiring.ts and demo-wiring.ts.
import type { OptionMap } from '../../shared/yes-no';
import { mergeQuestionImages } from '../../shared/ask-images';
import fs from 'node:fs';
import path from 'node:path';
import type { ArtifactTarget, ChatItem, ChatSummary, EventMap } from '../../shared/contract';
import { ARTIFACT_MAX_PER_CHAT, ARTIFACT_TARGETS, BRIEF_EXAMPLE, SUMMARY_MAX, TITLE_MAX, UI_COMPONENTS, checkUi } from '../../shared/genui';
import type { McpTool } from '../mcp/server';
import { ToolRefusal } from '../mcp/refusal';
import { CONFIG_TOOL } from '../appctl/pending-config';
import { log, errText } from '../log';
import { renameWithRetry } from '../agents/local-store';

export type Artifact = Extract<ChatItem, { kind: 'artifact' }>;
/** how long a next-ask visual waits for the chat's question before it shows as a card in the chat */
export const ASK_WAIT_MS = 60_000;

export interface ArtifactDeps {
  dir: string;                                       // <userData>/artifacts
  chats: () => ChatSummary[];
  emit: (chatId: string, item: ChatItem) => void;    // 'chat:item' to the page
  now?: () => number;
  askWaitMs?: number;
  /** why the card could not show this screenshot (outside the allowed folders, missing, not an image), null when it can */
  imageProblem?: (path: string) => string | null;
  /** where a chat saves screenshots the card can show, named when one is refused */
  evidenceDir?: string;
}

/** The model's id for a visual: short, safe in an item id. */
const KEY = /^[A-Za-z0-9._-]{1,40}$/;
const fileOf = (dir: string, chatId: string) => path.join(dir, `${chatId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);

export class Artifacts {
  private cache = new Map<string, Artifact[]>();
  private timers = new Map<string, NodeJS.Timeout>();
  private reservations = new Map<string, Map<string, string>>();
  private heldRequests = new Map<string, Set<string>>();
  private n = 0;
  private readonly now: () => number;
  private readonly waitMs: number;

  constructor(private readonly d: ArtifactDeps) {
    this.now = d.now ?? Date.now;
    this.waitMs = d.askWaitMs ?? ASK_WAIT_MS;
  }

  /** show_ui from chat callerId. Returns the tool's answer; a wrong call (its shape, a screenshot the card cannot show)
   *  is a ToolRefusal with a clear message: the chat's own mistake, answered to it, never an app warning (#438). */
  show(callerId: string, a: Record<string, unknown>): string {
    const all = this.d.chats();
    const caller = all.find(c => c.id === callerId);
    if (!caller) throw new Error('this chat is no longer in the app');
    const problems: string[] = [];
    const field = (value: unknown, name: string, max: number) => { try { return text(value, name, max); } catch (error) { problems.push(error instanceof Error ? error.message : String(error)); return ''; } };
    const title = field(a.title, 'title', TITLE_MAX);
    const summary = field(a.summary, 'summary', SUMMARY_MAX);
    const target = (a.target ?? 'chat') as ArtifactTarget;
    if (!ARTIFACT_TARGETS.includes(target)) problems.push(`target: expected one of ${ARTIFACT_TARGETS.join(', ')}`);
    let rawProps: unknown = a.props;
    let propsProblem: string | null = null;
    if (a.propsJson !== undefined && a.propsJson !== null) {
      if (a.props !== undefined && a.props !== null) propsProblem = 'pass either props or propsJson, not both';
      else if (typeof a.propsJson !== 'string' || !a.propsJson.trim()) propsProblem = 'propsJson: required JSON object string';
      else {
        try { rawProps = JSON.parse(a.propsJson); }
        catch (e) { propsProblem = `propsJson: invalid JSON (${errText(e)})`; }
      }
    } else if (typeof rawProps === 'string') {
      try { rawProps = JSON.parse(rawProps); }
      catch (e) { propsProblem = `props: invalid JSON (${errText(e)})`; }
    }
    if (propsProblem) problems.push(propsProblem);
    const ui = propsProblem ? { ok: false as const, error: '' } : checkUi(a.component, rawProps);
    if (a.component === 'brief' && target !== 'next-ask') problems.push('brief: only with target "next-ask" (it is the context of your next question)');
    if (!ui.ok && ui.error) problems.push(ui.error);
    if (a.id !== undefined && a.id !== null && (typeof a.id !== 'string' || !KEY.test(a.id))) problems.push('id: 1-40 letters, digits, ".", "_" or "-"');
    if (problems.length || !ui.ok) throw new ToolRefusal(`${problems.join('; ')}. Fix all fields and call show_ui again.${a.component === 'brief' ? ` Minimal brief example: ${BRIEF_EXAMPLE}` : ''}`);
    // a brief's screenshot the card cannot show is sent back now, while the chat can still move it (ADR 0150)
    if (ui.spec.component === 'brief' && this.d.imageProblem) {
      const shown = [...(ui.spec.props.images ?? []).map((im, i) => ({ at: `images[${i}]`, path: im.path })), ...(ui.spec.props.slides ?? []).map((path, i) => ({ at: `slides[${i}]`, path }))];
      for (const { at, path: p } of shown) {
        const why = this.d.imageProblem(p);
        if (why) throw new ToolRefusal(`${at} (${p}): ${why} The question card cannot show it. Save it as PNG, JPG, WebP or GIF${this.d.evidenceDir ? ` under ${this.d.evidenceDir}` : ' under your evidence folder'} (or the brain, the app's repo), then call show_ui again with that absolute path.`);
      }
    }
    const key = typeof a.id === 'string' ? a.id : `${this.now().toString(36)}${++this.n}`;

    let owner = caller.id, where = 'in questa chat';
    if (target === 'orchestrator') {
      const orchestrator = caller.isOrchestrator ? caller.id : all.find(c => c.isOrchestrator && !c.closedAt)?.id;
      if (orchestrator) { owner = orchestrator; where = orchestrator === caller.id ? 'nel pannello dell’Orchestrator' : 'nell’Orchestrator'; }
      else where = 'in questa chat (nessun Orchestrator aperto)';
    }
    // in another chat's list (its Orchestrator) the id carries the sender: two chats with the same key never replace each
    // other; the sender's folder goes along, so its relative file paths open there (review 2026-10-13)
    const away = owner !== caller.id;
    const item: Artifact = {
      kind: 'artifact', id: away ? `art-${caller.id}-${key}` : `art-${key}`, at: this.now(), key, title, summary, ui: ui.spec, target,
      ...(away ? { from: caller.title, cwd: caller.cwd } : {}),
      ...(target === 'next-ask' ? { waiting: true } : {}),
    };
    this.put(owner, item);
    if (target === 'next-ask') {
      where = 'sulla tua prossima domanda (ask_user o AskUserQuestion)';
      if (!this.reservations.get(owner)?.has(item.id)) this.arm(owner, item.id);
    }
    log.info('genui', 'visual shown', { chat: caller.id, data: { key, component: ui.spec.component, target, owner } });
    return `Mostrato ${where}: ${ui.spec.component} "${title}" (id ${key}; lo stesso id lo sostituisce). Non vale come risposta dell'utente.`;
  }

  /** The visuals of a chat (waiting next-ask ones included: the page hides them until linked). */
  items(chatId: string): Artifact[] {
    let list = this.cache.get(chatId);
    if (!list) {
      list = this.load(chatId);
      this.cache.set(chatId, list);
    }
    return list.slice();
  }

  /** Waiting briefs not yet reserved for another ladder-held question. */
  private unreservedWaiting(chatId: string): Artifact[] {
    const chatRes = this.reservations.get(chatId);
    return this.items(chatId).filter(i => i.waiting && !chatRes?.has(i.id) && i.ui.component === 'brief');
  }

  /** A brief (ADR 0150) waits for this chat's next question: the question gates ask for one before a yes/no question. */
  hasBrief(chatId: string): boolean {
    return this.unreservedWaiting(chatId).length > 0;
  }

  /** The engine's own Sì / No option labels the waiting brief declares (yesOption / noOption, #378); null = none. */
  briefOptions(chatId: string): OptionMap | null {
    const b = this.unreservedWaiting(chatId).sort((x, y) => y.at - x.at)[0];
    const p = b?.ui.props as { yesOption?: string; noOption?: string } | undefined;
    return p?.yesOption && p.noOption ? { yes: p.yesOption, no: p.noOption } : null;
  }

  /** The waiting brief's displayed visuals (or its slides) or any displayed inline question image passes validation (ADR 0382). */
  briefVisuals(chatId: string, inlinePaths?: readonly string[]): boolean {
    const ok = (p: string) => !this.d.imageProblem || this.d.imageProblem(p) === null;
    const brief = this.unreservedWaiting(chatId).pop();
    const p = brief?.ui.props as { images?: { path: string; caption?: string }[]; slides?: string[] } | undefined;
    const displayed = mergeQuestionImages(p?.images, inlinePaths);
    return displayed.some(im => ok(im.path)) || !!(p?.slides?.some(ok));
  }

  /** The «Se Sì» of the brief on this very question, as its card shows it ('' = none): part of what a yes is about. */
  briefYes(chatId: string, requestId: string): string {
    const b = this.items(chatId).find(i => i.askId === requestId && i.ui.component === 'brief');
    const ifYes = (b?.ui.props as { ifYes?: unknown } | undefined)?.ifYes;
    return typeof ifYes === 'string' ? ifYes : '';
  }

  /** A chat's items with its visuals put in by time (the chat's own order is kept as it is). */
  merge(chatId: string, base: ChatItem[]): ChatItem[] {
    const arts = this.items(chatId).sort((x, y) => x.at - y.at);
    if (!arts.length) return base;
    const out: ChatItem[] = [];
    let i = 0;
    for (const b of base) {
      while (i < arts.length && arts[i]!.at < b.at) out.push(arts[i++]!);
      out.push(b);
    }
    while (i < arts.length) out.push(arts[i++]!);
    return out;
  }

  /** Events main sends to the page: a question links the chat's waiting visuals; a removed chat's visuals go. */
  observe<K extends keyof EventMap>(channel: K, payload: EventMap[K]): void {
    if (channel === 'pending:added') {
      const p = payload as EventMap['pending:added'];
      // the app's own panel of a held change (appctl/pending-config.ts) is never dressed by an agent's brief
      if (p.type === 'question' && p.tool !== CONFIG_TOOL) this.link(p.chatId, p.id);
    } else if (channel === 'chat:removed') {
      const { chatId } = payload as EventMap['chat:removed'];
      this.forget(chatId);
    }
  }

  /** Reserves a chat's unreserved waiting next-ask visuals for a ladder-held requestId and disarms their timers. */
  hold(chatId: string, requestId: string): void {
    let held = this.heldRequests.get(chatId);
    if (!held) { held = new Set(); this.heldRequests.set(chatId, held); }
    held.add(requestId);
    let chatRes = this.reservations.get(chatId);
    for (const it of this.items(chatId)) {
      if (!it.waiting || chatRes?.has(it.id)) continue;
      if (!chatRes) { chatRes = new Map(); this.reservations.set(chatId, chatRes); }
      chatRes.set(it.id, requestId);
      this.disarm(chatId, it.id);
    }
  }

  /** Releases and settles waiting next-ask visuals reserved for a ladder-held requestId that closed without reaching the user. */
  releaseHeld(chatId: string, requestId: string): void {
    const held = this.heldRequests.get(chatId);
    if (held?.delete(requestId) && !held.size) this.heldRequests.delete(chatId);
    const chatRes = this.reservations.get(chatId);
    if (!chatRes) return;
    const released = new Set<string>();
    for (const [itemId, rid] of chatRes) {
      if (rid === requestId) { released.add(itemId); chatRes.delete(itemId); }
    }
    if (!chatRes.size) this.reservations.delete(chatId);
    if (!released.size) return;
    for (const it of this.items(chatId)) {
      if (!it.waiting || !released.has(it.id)) continue;
      this.disarm(chatId, it.id);
      const { waiting: _w, ...rest } = it;
      this.put(chatId, rest);
    }
  }

  stop(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    this.reservations.clear();
    this.heldRequests.clear();
  }

  private link(chatId: string, requestId: string): void {
    const held = this.heldRequests.get(chatId);
    const wasHeld = held?.delete(requestId) ?? false;
    if (held && !held.size) this.heldRequests.delete(chatId);
    const chatRes = this.reservations.get(chatId);
    for (const it of this.items(chatId)) {
      if (!it.waiting) continue;
      const owner = chatRes?.get(it.id);
      if (wasHeld ? owner !== requestId : owner !== undefined) continue;
      if (wasHeld) chatRes!.delete(it.id);
      this.disarm(chatId, it.id);
      const { waiting: _w, ...rest } = it;
      this.put(chatId, { ...rest, askId: requestId });
    }
    if (chatRes && !chatRes.size) this.reservations.delete(chatId);
  }

  /** No question in time: the visual shows as a card in the chat. */
  private arm(chatId: string, itemId: string): void {
    this.disarm(chatId, itemId);
    const t = setTimeout(() => {
      this.timers.delete(`${chatId}/${itemId}`);
      const it = this.items(chatId).find(x => x.id === itemId);
      if (!it?.waiting) return;
      const { waiting: _w, ...rest } = it;
      this.put(chatId, rest);
    }, this.waitMs);
    t.unref?.();
    this.timers.set(`${chatId}/${itemId}`, t);
  }

  private disarm(chatId: string, itemId: string): void {
    const k = `${chatId}/${itemId}`;
    const t = this.timers.get(k);
    if (t) { clearTimeout(t); this.timers.delete(k); }
  }

  /** Adds or replaces (same id: it keeps its place in time) and saves; the oldest beyond the cap go. */
  private put(chatId: string, next: Artifact): void {
    const list = this.items(chatId);
    const at = list.findIndex(x => x.id === next.id);
    // a replaced visual keeps its time: the page replaces it in place, a reload (merge by time) must agree
    const item = at >= 0 ? { ...next, at: list[at]!.at } : next;
    if (at >= 0) list[at] = item;
    else list.push(item);
    while (list.length > ARTIFACT_MAX_PER_CHAT) {
      const old = list.shift()!;
      this.disarm(chatId, old.id);
      const chatRes = this.reservations.get(chatId);
      if (chatRes?.delete(old.id) && !chatRes.size) this.reservations.delete(chatId);
    }
    this.cache.set(chatId, list);
    this.save(chatId, list);
    this.d.emit(chatId, item);
  }

  private forget(chatId: string): void {
    this.reservations.delete(chatId);
    this.heldRequests.delete(chatId);
    for (const it of this.cache.get(chatId) ?? []) this.disarm(chatId, it.id);
    this.cache.delete(chatId);
    try { fs.rmSync(fileOf(this.d.dir, chatId), { force: true }); } catch (e) { log.warn('genui', 'could not delete a closed chat\'s visuals', { chat: chatId, cause: errText(e), hint: `delete ${fileOf(this.d.dir, chatId)} by hand` }); }
  }

  private load(chatId: string): Artifact[] {
    const file = fileOf(this.d.dir, chatId);
    let raw: string;
    try { raw = fs.readFileSync(file, 'utf8'); } catch { return []; }
    try {
      const j = JSON.parse(raw) as unknown;
      if (!Array.isArray(j)) return [];
      // re-checked on the way in (the file is ours, but a visual the page draws must always fit the catalog); a
      // next-ask visual still waiting from an earlier run lost its timer: it shows as a card
      return j.flatMap((x: Artifact) => {
        if (!x || x.kind !== 'artifact' || typeof x.id !== 'string' || typeof x.title !== 'string' || typeof x.summary !== 'string') return [];
        const ui = checkUi(x.ui?.component, x.ui?.props);
        if (!ui.ok) return [];
        const { waiting: _w, ...rest } = x;
        return [{ ...rest, ui: ui.spec }];
      }).slice(-ARTIFACT_MAX_PER_CHAT);
    } catch (e) {
      log.warn('genui', 'visuals file unreadable: ignored', { chat: chatId, cause: errText(e), hint: `the next show_ui of this chat overwrites ${file}` });
      return [];
    }
  }

  private save(chatId: string, list: Artifact[]): void {
    const file = fileOf(this.d.dir, chatId);
    try {
      fs.mkdirSync(this.d.dir, { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(list));
      renameWithRetry(tmp, file);
    } catch (e) {
      log.warn('genui', 'could not save the visuals', { chat: chatId, cause: errText(e), hint: `check that ${this.d.dir} is writable; they still show until the app restarts` });
    }
  }
}

function text(v: unknown, name: string, max: number): string {
  if (typeof v !== 'string' || !v.trim()) throw new Error(`${name}: required, plain text`);
  const s = v.trim();
  if (s.length > max) throw new Error(`${name}: too long (${s.length} chars, max ${max})`);
  return s;
}

export const SHOW_UI_HINT = 'show_ui: prefer it for tables, options, boards, file lists, charts, only when it explains better than text (a status table, a comparison, the changed files), never as decoration; keep it short; it never answers a question or a permission.';

/** show_ui on a chat's own endpoint (/mcp/chat/:chatId/:token: the path names the caller). */
export function showUiTool(store: Artifacts): McpTool {
  return {
    name: 'show_ui',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'optional: your id for this visual (1-40 chars); the same id replaces it' },
        title: { type: 'string', minLength: 1, maxLength: TITLE_MAX, description: `one line, at most ${TITLE_MAX} chars` },
        summary: { type: 'string', minLength: 1, maxLength: SUMMARY_MAX, description: `plain text, at most ${SUMMARY_MAX} chars: the fallback and the line under the title` },
        component: { type: 'string', enum: [...UI_COMPONENTS] },
        props: { type: 'object', description: 'the component\'s props (see the description); brief requires done, ifYes and ifNo', properties: {
          done: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'string', minLength: 1, maxLength: 200 }, examples: [['Unit tests pass']] },
          ifYes: { type: 'string', minLength: 1, maxLength: 200 },
          ifNo: { type: 'string', minLength: 1, maxLength: 200 },
        } },
        propsJson: { type: 'string', description: 'JSON object string of props (same fields as props). Prefer this on Cursor/Gemini or any client that drops nested objects/arrays.' },
        target: { type: 'string', enum: [...ARTIFACT_TARGETS], description: 'default chat' },
      },
      required: ['title', 'summary', 'component'],
    },
    description: [
      'Show a visual (table, cards, board, diffList, barChart) or brief (target "next-ask" before ask_user; propsJson if nested props drop).',
      `Brief example: ${BRIEF_EXAMPLE}`,
      'brief requires title and summary plus props.ifYes and ifNo (what happens next on each answer, each ≤200 chars); write why (≤240: what is at stake for the user and why you recommend your option, in plain words) and yesLabel / noLabel (the buttons as actions, ≤32); optional done (what you did: ≤5 strings of ≤200), yesOption / noOption (≤60, only when a tool of yours accepts just its own option labels, e.g. "Approve Plan": ask with exactly those two and you get your label back), yesSteps / noSteps (what happens next, ≤4 strings of ≤90), change {what ≤60, before ≤24, after ≤24}, todo (what the user must do himself, only when you cannot: ≤5 exact steps of ≤120), and the evidence you have: checks [{label ≤60, status, detail? ≤120}] (≤8, only tests or commands you really ran), images [{path, caption?}] (≤4, PNG/JPG/WebP/GIF), slides [path] (≤20 exported slide images, browsed inside the question), files [{path, why?}] (≤10). Use target next-ask, then ask the question. All shape errors are returned together.',
      'Show the user a visual instead of a wall of text: a trusted component of the app\'s catalog, drawn by the app (never HTML). Prefer it for tables, options to choose from, boards (QA test cases, chat status), changed-file lists, charts. Keep it short.',
      'summary = the same content in one or two plain sentences (shown when the visual cannot be drawn). target: chat (default: a card in this chat) · orchestrator (in your Orchestrator\'s panel) · next-ask (attached to your next ask_user or AskUserQuestion; with no question within 60 s it becomes a card here). The same id again replaces that visual (a board you update). It never answers a question or a permission: still ask with ask_user (when available) or AskUserQuestion.',
      'props per component:',
      'table {columns: string[], rows: [{cells: string[], status?, link?: {label, href}}]}',
      'cards {options: [{title, summary?, pros?: string[], cons?: string[], effort?, risk?: low|medium|high, recommended?: true on one at most}]} (1-6 options)',
      'board {lanes: [{title, status?, items: [{title, detail?, status?, links?: [{label, href}]}]}]}',
      'diffList {groups: [{area, files: [{path, why?, added?, removed?, href?}]}]}',
      'barChart {unit?, bars: [{label, value, note?}]}',
      'status: ok|fail|blocked|running|todo|info|warn. href: an http(s) URL or an absolute local path.',
      'Inside an ask_user / AskUserQuestion option\'s preview the same JSON {"component", "props", "title"?} goes in a ```sb-ui fence.',
      'On clients that drop nested objects/arrays (e.g. Cursor with Gemini), pass propsJson (JSON object string) instead of props.',
      // screenshots: in the endpoint's instructions (browser/service.ts CHAT_HINTS), the only place this tool is listed
    ].join('\n'),
    run: (args, ctx) => store.show(ctx.params.chatId ?? '', args),
  };
}
