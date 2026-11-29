// The Orchestrator's topics on disk (ADR 0369): <userData>/orchestrator-topics.json keeps the topics (label, when made
// and last touched, the chats they hold, the user's last line on each), the topic of each message and the topic of each
// chat. The app keeps no messages (they stay in each engine's transcript, chats/store.ts), and an item read back from a
// transcript has another id than the live one, so a message's topic is found again by a fingerprint of its text and
// its time (recall). Never message text beyond a 120-character gist per topic; never secrets. Writes are atomic and
// deferred (agents/local-store.ts). Used by the chat manager (chats/manager.ts, manager-core.ts addItem) through
// OrchestratorTopicService (orchestrator-topic-service.ts); unit tests in test/unit/agents/orchestrator-topic-store.test.ts.
import crypto from 'node:crypto';
import type { OrchestratorTopic, TopicSource } from '../../shared/contract';
import { cleanTopic, sameTopic } from '../../shared/orchestrator-topics';
import { readLocal, writeLocal, writeLocalTextAsync } from './local-store';
import { errText, log } from '../log';

/** A topic stays open this long after its last message. */
export const TOPIC_OPEN_MS = 3 * 24 * 60 * 60_000;
/** A closed topic stays closed this long whatever is filed under it (the turn that closed it goes on). */
export const REOPEN_GRACE_MS = 10 * 60_000;
const MAX_TOPICS = 200, MAX_MARKS = 4000, MAX_CHATS = 2000, GIST = 120;
/** A transcript's time of a message may differ a little from the live one. */
const RECALL_MS = 5 * 60_000;

/** provisional = opened by the app's guess (a new subject the rules named, a new label of the light model), never by
 *  the user: only such a topic may be dropped once no message is filed under it (dropIfEmpty) */
/** named = its label is a name the light model or the user gave (never the message's first words): never renamed again
 *  by the app (ADR 0375) */
interface StoredTopic { label: string; createdAt: number; lastAt: number; chatIds: string[]; gist?: string; provisional?: true; named?: true; closedAt?: number }
/** One message's topic: the fingerprint of its text, its time, the topic, how it was chosen, and the id of the item it
 *  was given to (two equal messages a minute apart, «sì» and «sì», keep a mark each). */
interface Mark { key: string; at: number; topic: string; by: TopicSource; id?: string }
/** trimmedAt = the time of the newest mark the cap dropped: a topic made before it may have lost its marks */
interface Stored { version: 1; topics: StoredTopic[]; marks: Mark[]; chats: Record<string, string>; trimmedAt?: number }
/** Who opens or touches a topic (touch): the app's guess, or the user (his tag, his move). */
export type TopicOrigin = 'provisional' | 'user'

/** The fingerprint of a message: its first 160 characters, spaces collapsed, the app's hints after them never count. */
export function textKey(text: string): string {
  return crypto.createHash('sha256').update(text.replace(/\s+/g, ' ').trim().slice(0, 160)).digest('hex').slice(0, 20);
}

function readStored(value: unknown): Stored {
  const empty: Stored = { version: 1, topics: [], marks: [], chats: {} };
  if (!value || typeof value !== 'object') return empty;
  const o = value as Record<string, unknown>;
  const num = (x: unknown): number | null => typeof x === 'number' && Number.isFinite(x) ? x : null;
  const topics = Array.isArray(o.topics) ? o.topics.flatMap((t): StoredTopic[] => {
    const r = t as Record<string, unknown>, label = cleanTopic(String(r?.label ?? '')), createdAt = num(r?.createdAt), lastAt = num(r?.lastAt);
    if (!label || createdAt === null || lastAt === null) return [];
    const chatIds = Array.isArray(r.chatIds) ? r.chatIds.filter((c): c is string => typeof c === 'string' && c.length <= 100).slice(-50) : [];
    return [{ label, createdAt, lastAt, chatIds, ...(typeof r.gist === 'string' ? { gist: r.gist.slice(0, GIST) } : {}), ...(r.provisional === true ? { provisional: true as const } : {}), ...(r.named === true ? { named: true as const } : {}), ...(num(r.closedAt) !== null ? { closedAt: num(r.closedAt)! } : {}) }];
  }).slice(-MAX_TOPICS) : [];
  const marks = Array.isArray(o.marks) ? o.marks.flatMap((m): Mark[] => {
    const r = m as Record<string, unknown>, at = num(r?.at), topic = cleanTopic(String(r?.topic ?? ''));
    const id = typeof r?.id === 'string' && r.id.length <= 64 ? { id: r.id } : {};
    return typeof r?.key === 'string' && /^[a-f0-9]{20}$/.test(r.key) && at !== null && topic && typeof r.by === 'string' ? [{ key: r.key, at, topic, by: r.by as TopicSource, ...id }] : [];
  }).slice(-MAX_MARKS) : [];
  const chats: Record<string, string> = {};
  if (o.chats && typeof o.chats === 'object') for (const [id, t] of Object.entries(o.chats as Record<string, unknown>).slice(-MAX_CHATS)) {
    const label = typeof t === 'string' ? cleanTopic(t) : '';
    if (label && id.length <= 100) chats[id] = label;
  }
  const trimmedAt = num(o.trimmedAt);
  return { version: 1, topics, marks, chats, ...(trimmedAt !== null ? { trimmedAt } : {}) };
}

export class OrchestratorTopicStore {
  private data: Stored;
  private timer: NodeJS.Timeout | null = null;
  private gen = 0;
  /** The renames made since the start, oldest first (current()). */
  private readonly renames: [string, string][] = [];
  /** the file could not be read: it is never overwritten (local-store.ts), the topics live in memory only */
  private readonly keepFile: boolean = false;

  constructor(private readonly file: string | null, private readonly now: () => number = Date.now, private readonly saveMs = 1500) {
    let raw: unknown = null;
    if (file) try { raw = readLocal(file); } catch (e) {
      this.keepFile = true;
      log.warn('chats', 'orchestrator topics not readable', { cause: errText(e), hint: 'topics start empty in memory and the file is left untouched; remove or fix orchestrator-topics.json to keep them again' });
    }
    this.data = readStored(raw);
  }

  /** The topics, most recent first; open = touched within TOPIC_OPEN_MS and not closed by the Orchestrator since. */
  list(): OrchestratorTopic[] {
    const now = this.now();
    return [...this.data.topics].sort((a, b) => b.lastAt - a.lastAt).map(t => ({ label: t.label, createdAt: t.createdAt, lastAt: t.lastAt, chatIds: [...t.chatIds], open: t.closedAt === undefined && now - t.lastAt <= TOPIC_OPEN_MS, ...(t.gist ? { gist: t.gist } : {}) }));
  }

  /** The open labels, most recent last (what the rules read). */
  openLabels(): string[] {
    return this.list().filter(t => t.open).reverse().map(t => t.label);
  }

  private find(label: string): StoredTopic | undefined { return this.data.topics.find(t => sameTopic(t.label, label)); }

  /** The topic with this label, made when missing and touched now (gist = the user's line on it). Returns its label as
   *  stored (a known topic keeps its own spelling). origin: 'provisional' = a topic this call makes is the app's guess;
   *  'user' = the user's own (his tag, his move), never dropped from then on. */
  touch(label: string, at = this.now(), gist?: string, origin?: TopicOrigin): string {
    const clean = cleanTopic(label);
    if (!clean) throw new Error('Argomento non valido.');
    let t = this.find(clean);
    if (!t) {
      t = { label: clean, createdAt: at, lastAt: at, chatIds: [], ...(origin === 'provisional' ? { provisional: true as const } : origin === 'user' ? { named: true as const } : {}) };
      this.data.topics.push(t);
      if (this.data.topics.length > MAX_TOPICS) this.data.topics.sort((a, b) => a.lastAt - b.lastAt).splice(0, this.data.topics.length - MAX_TOPICS);
    } else if (origin === 'user') { delete t.provisional; t.named = true; }
    // a closed topic opens again with a new message of his in it (ADR 0377), not with the closing turn's own replies
    // («ok, grazie») nor with a chat linked to it
    if (t.closedAt !== undefined && gist && at > t.closedAt + REOPEN_GRACE_MS) delete t.closedAt;
    t.lastAt = Math.max(t.lastAt, at);
    if (gist) t.gist = gist.replace(/\s+/g, ' ').trim().slice(0, GIST);
    this.save();
    return t.label;
  }

  /** The mark of one message: by its item's id, else (an item read back from a transcript has another id) the nearest
   *  mark of the same text within RECALL_MS; -1 = none. A new item's id never takes another item's mark. */
  private markOf(key: string, at: number, id: string | undefined, fresh: boolean): number {
    if (id) { const i = this.data.marks.findIndex(m => m.id === id); if (i >= 0 || fresh) return i; }
    let best = -1;
    this.data.marks.forEach((m, i) => { if (m.key === key && Math.abs(m.at - at) <= RECALL_MS && (best < 0 || Math.abs(m.at - at) < Math.abs(this.data.marks[best]!.at - at))) best = i; });
    return best;
  }

  /** Remembers a message's topic, found again by recall(text, at) after a restart. `id` = its item's id; `fresh` = a
   *  message just sent (its own mark, never another one's of the same words). */
  mark(text: string, at: number, topic: string, by: TopicSource, id?: string, fresh = false): void {
    const key = textKey(text), label = this.touch(topic, at);
    const i = this.markOf(key, at, id, fresh);
    const keepId = id ?? (i >= 0 ? this.data.marks[i]!.id : undefined);
    const next: Mark = { key, at, topic: label, by, ...(keepId ? { id: keepId } : {}) };
    if (i >= 0) this.data.marks[i] = next;
    else this.data.marks.push(next);
    if (this.data.marks.length > MAX_MARKS) {
      const cut = this.data.marks.splice(0, this.data.marks.length - MAX_MARKS);
      this.data.trimmedAt = Math.max(this.data.trimmedAt ?? 0, ...cut.map(m => m.at));
    }
    this.save();
  }

  /** A message's topic, by its item's id when marked with it, else by its text and time (the nearest mark of the same
   *  text), null = never marked. */
  /** `near` = only a mark within RECALL_MS of `at` (a chat's mail or result: the same words may come again another day). */
  recall(text: string, at: number, id?: string, near = false): { topic: string; by: TopicSource } | null {
    const byId = id ? this.data.marks.find(m => m.id === id) : undefined;
    if (byId) return { topic: byId.topic, by: byId.by };
    const key = textKey(text);
    let best: Mark | null = null;
    for (const m of this.data.marks) if (m.key === key && (!near || Math.abs(m.at - at) <= RECALL_MS) && (!best || Math.abs(m.at - at) < Math.abs(best.at - at))) best = m;
    return best ? { topic: best.topic, by: best.by } : null;
  }

  /** Drops a topic no message and no chat is filed under any more (a provisional topic the model or the user moved its
   *  only message out of). Returns whether it was dropped. */
  dropIfEmpty(label: string): boolean {
    const i = this.data.topics.findIndex(t => sameTopic(t.label, label));
    if (i < 0) return false;
    const t = this.data.topics[i]!;
    // only the app's own guess, and only when its marks are all still here (none trimmed by the cap)
    if (!t.provisional || (this.data.trimmedAt !== undefined && t.createdAt <= this.data.trimmedAt)) return false;
    if (t.chatIds.length || this.data.marks.some(m => sameTopic(m.topic, t.label)) || Object.values(this.data.chats).some(c => sameTopic(c, t.label))) return false;
    this.data.topics.splice(i, 1);
    this.save();
    return true;
  }

  /** The topics the app named from the message's first words (ADR 0369) and nobody named since: the open ones, most
   *  recent first, with their gist (what the light model names them from, ADR 0375). */
  unnamed(max = 8): { label: string; gist: string }[] {
    const now = this.now();
    return [...this.data.topics].filter(t => t.provisional && !t.named && t.closedAt === undefined && t.gist && now - t.lastAt <= TOPIC_OPEN_MS)
      .sort((a, b) => b.lastAt - a.lastAt).slice(0, max).map(t => ({ label: t.label, gist: t.gist! }));
  }

  /** A topic gets a clear name (ADR 0375): its label, its messages' marks and its chats move to `to`. When `to` is
   *  already another topic the two become one (the older times, the chats of both, the newer gist). A topic the user
   *  named or opened himself is never renamed by the app. Returns the label it now has (null = unknown or refused). */
  rename(from: string, to: string, force = false): string | null {
    const t = this.find(from), clean = cleanTopic(to);
    if (!t || !clean) return null;
    if (sameTopic(t.label, clean)) { if (t.label !== clean) t.label = clean; t.named = true; this.save(); return t.label; }
    // force = the Orchestrator's own rename or merge (app_topics, ADR 0377): it counts as the user's
    if (!force && (!t.provisional || t.named)) return null;
    const into = this.find(clean);
    if (into) {
      into.createdAt = Math.min(into.createdAt, t.createdAt);
      if (t.lastAt > into.lastAt) { into.lastAt = t.lastAt; if (t.gist) into.gist = t.gist; }
      into.chatIds = [...new Set([...into.chatIds, ...t.chatIds])].slice(-50);
      if (force) { delete into.provisional; into.named = true; }
      // something newer than its closing comes in: open again
      if (into.closedAt !== undefined && t.lastAt > into.closedAt) delete into.closedAt;
      this.data.topics.splice(this.data.topics.indexOf(t), 1);
    } else {
      t.label = clean;
      t.named = true;
      if (force) delete t.provisional;
    }
    const label = into?.label ?? clean;
    this.renames.push([from, label]);
    if (this.renames.length > 50) this.renames.shift();
    for (const m of this.data.marks) if (sameTopic(m.topic, from)) m.topic = label;
    for (const [id, c] of Object.entries(this.data.chats)) if (sameTopic(c, from)) this.data.chats[id] = label;
    this.save();
    return label;
  }

  /** The label a topic has now, following the renames made since the app started (ADR 0375): a message still on its
   *  way to the transcript when its topic got its clear name lands under that name. */
  current(label: string): string {
    let out = label;
    for (let i = 0; i < 10; i++) { const r = this.renames.find(([from]) => sameTopic(from, out)); if (!r || sameTopic(r[1], out)) break; out = r[1]; }
    return out;
  }

  /** The Orchestrator closes a topic (ADR 0377): off the tabs, in the menu's «Chiusi»; a new message in it opens it
   *  again. Returns its label (null = unknown). */
  close(label: string): string | null {
    const t = this.find(label);
    if (!t) return null;
    t.closedAt = Math.max(this.now(), t.lastAt);
    this.save();
    return t.label;
  }

  /** A closed topic open again, as if touched now. Returns its label (null = unknown). */
  reopen(label: string): string | null {
    const t = this.find(label);
    if (!t) return null;
    delete t.closedAt;
    t.lastAt = Math.max(t.lastAt, this.now());
    this.save();
    return t.label;
  }

  /** How many of his messages are filed under a topic (its marks). */
  messages(label: string): number { return this.data.marks.filter(m => sameTopic(m.topic, label)).length; }

  /** A chat (and its plan) belongs to this topic from now on. */
  linkChat(chatId: string, topic: string): void {
    const label = this.touch(topic);
    const was = this.data.chats[chatId];
    if (was && !sameTopic(was, label)) { const old = this.find(was); if (old) old.chatIds = old.chatIds.filter(c => c !== chatId); }
    this.data.chats[chatId] = label;
    const t = this.find(label)!;
    if (!t.chatIds.includes(chatId)) t.chatIds = [...t.chatIds, chatId].slice(-50);
    const ids = Object.keys(this.data.chats);
    if (ids.length > MAX_CHATS) for (const id of ids.slice(0, ids.length - MAX_CHATS)) delete this.data.chats[id];
    this.save();
  }

  chatTopic(chatId: string): string | undefined { return this.data.chats[chatId]; }

  /** Whether a label is a known topic. */
  has(label: string): boolean { return !!this.find(label); }

  /** A topic key → label map of the chats (for the rules' TopicChat.topic). */
  chatTopics(): ReadonlyMap<string, string> { return new Map(Object.entries(this.data.chats)); }

  private save(): void {
    if (!this.file || this.keepFile || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const gen = ++this.gen, body = JSON.stringify(this.data);
      // a newer write started meanwhile carries everything: this one is dropped
      void writeLocalTextAsync(this.file!, body, () => gen === this.gen).catch(e => log.warn('chats', 'orchestrator topics not saved', { cause: errText(e), hint: 'the next change writes them again' }));
    }, this.saveMs);
    this.timer.unref?.();
  }

  /** Writes now (the app quits, tests). */
  flush(): void {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.file && !this.keepFile) { this.gen++; writeLocal(this.file, this.data); }
  }
}

