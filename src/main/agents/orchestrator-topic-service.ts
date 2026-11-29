// The Orchestrator's topics at run time (ADR 0369, 0375): the rules (orchestrator-topics.ts) on each of the user's
// messages, the lightest model when they are not sure and to name every new topic clearly (never the message's first
// words; old ones named once at start, nameOld) (never in the way of the turn: the message goes at once with the
// rules' choice, and the model's later answer moves it), the topic of the chats' news and results, the user's own move
// of a message, and the list the renderer shows ('orchestrator:topics', 'orchestrator:topicsChanged'). Holds no chat
// state: the chat manager gives it what it reads (chats/manager.ts, manager-core.ts addItem). Unit tests:
// test/unit/agents/orchestrator-topic-service.test.ts.
import type { ChatItem, OrchestratorTopics, TopicSource } from '../../shared/contract';
import { cleanTopic, sameTopic, TOPIC_MAX } from '../../shared/orchestrator-topics';
import { errText, log } from '../log';
import { assignTopic, classifyPrompt, namePrompt, readClassified, readName, replyQuote, topicOfChat, type TopicAssignment, type TopicChat, type TopicWorld } from './orchestrator-topics';
import type { OrchestratorTopicStore } from './orchestrator-topic-store';

/** The lightest model's one-line answer to a prompt (agents/oneshot.ts light run), null when none could answer. */
export type TopicClassifier = (system: string, prompt: string) => Promise<string | null>;

export interface TopicServiceDeps {
  store: OrchestratorTopicStore;
  /** the list changed (→ the renderer's 'orchestrator:topicsChanged') */
  emit?: (topics: OrchestratorTopics) => void;
  classify?: TopicClassifier;
  now?: () => number;
}

export class OrchestratorTopicService {
  private classify: TopicClassifier | undefined;
  private renamed: ((from: string, to: string) => void) | undefined;
  private naming = false;
  private readonly now: () => number;
  constructor(private readonly d: TopicServiceDeps) { this.classify = d.classify; this.now = d.now ?? Date.now; }

  /** The lightest model, once the one-shot service exists (wiring.ts). */
  setClassifier(fn: TopicClassifier | undefined): void { this.classify = fn; }

  /** Who re-tags the items of a renamed topic (the chat manager, ManagerTopics.renameTopicItems). */
  setRenamed(fn: ((from: string, to: string) => void) | undefined): void { this.renamed = fn; }

  /** A topic gets its clear name: the store moves it (two topics with one name become one), the items follow. */
  private applyName(chatId: string | null, from: string, to: string): string | null {
    const label = this.d.store.rename(from, to);
    if (!label) return null;
    if (label !== from) { try { this.renamed?.(from, label); } catch (e) { log.warn('chats', 'renamed topic not shown', { cause: errText(e), hint: 'the items keep the old label until the Orchestrator is opened again' }); } }
    this.changed(chatId);
    return label;
  }

  /** The open topics the app named from their first words before ADR 0375 get a clear name from the lightest model,
   *  a few at a time, once (a named topic is never renamed by the app). Never in tests: the classifier is unset there. */
  async nameOld(chatId: string | null, max = 8): Promise<number> {
    if (!this.classify || this.naming) return 0;
    this.naming = true;
    let n = 0;
    try {
      for (const t of this.d.store.unnamed(max)) {
        const { system, prompt } = namePrompt(t.label, t.gist);
        let answer: string | null = null;
        try { answer = await this.classify(system, prompt); } catch (e) { log.warn('chats', 'topic not named', { cause: errText(e), hint: 'it keeps its label; the next start tries again' }); break; }
        const name = answer ? readName(answer) : null;
        if (name && this.applyName(chatId, t.label, name)) n++;
      }
    } finally { this.naming = false; }
    if (n) log.info('chats', 'old topics named', { data: { n } });
    return n;
  }

  /** The label a topic has now (a rename may have come while its message was on its way). */
  current(label: string): string { return this.d.store.current(label); }

  /** The Orchestrator renames a topic (app_topics, ADR 0377; it counts as the user's): its messages, chats and tab
   *  follow; a name already taken makes the two one. Returns the label it now has. */
  rename(chatId: string | null, from: string, to: string): string {
    if (!this.d.store.has(from)) throw new Error(`Argomento «${from}» non trovato (app_topics action list).`);
    const label = this.d.store.rename(from, to, true);
    if (!label) throw new Error(`Nome non valido: 2-${TOPIC_MAX} caratteri, senza parentesi quadre.`);
    if (!sameTopic(label, from)) { try { this.renamed?.(from, label); } catch (e) { log.warn('chats', 'renamed topic not shown', { cause: errText(e), hint: 'the items keep the old label until the Orchestrator is opened again' }); } }
    this.changed(chatId);
    return label;
  }

  /** The Orchestrator closes or opens again a topic (ADR 0377). Returns its label. */
  setOpen(chatId: string | null, label: string, open: boolean): string {
    const out = open ? this.d.store.reopen(label) : this.d.store.close(label);
    if (!out) throw new Error(`Argomento «${label}» non trovato (app_topics action list).`);
    this.changed(chatId);
    return out;
  }

  /** How many of his messages a topic holds. */
  messages(label: string): number { return this.d.store.messages(label); }

  list(chatId: string | null): OrchestratorTopics { return { chatId, topics: this.d.store.list() }; }
  changed(chatId: string | null): void { try { this.d.emit?.(this.list(chatId)); } catch { /* the renderer reads them again on its next open */ } }

  /** The chats as the rules read them, with the topics the store gave them. */
  chatsWithTopics(chats: readonly Omit<TopicChat, 'topic'>[]): TopicChat[] {
    const map = this.d.store.chatTopics();
    return chats.map(c => { const t = map.get(c.id); return t ? { ...c, topic: t } : { ...c }; });
  }

  /** A chat's topic (its own, else its parent's). */
  topicOfChat(chatId: string, chats: readonly Omit<TopicChat, 'topic'>[]): string | undefined {
    return topicOfChat(chatId, this.chatsWithTopics(chats));
  }

  /** The user's own message to the Orchestrator: the rules choose now (stored), the lightest model later when they were
   *  not sure; `moved` gets the model's other choice (the manager re-tags the message and its turn). `id` = the item
   *  the message becomes (its mark is its own, whatever other message has the same words). */
  assign(chatId: string, text: string, at: number, world: Omit<TopicWorld, 'topics' | 'now'>, moved?: (topic: string) => void, id?: string): TopicAssignment {
    const w: TopicWorld = { ...world, chats: this.chatsWithTopics(world.chats), topics: this.d.store.openLabels(), now: at };
    const a = assignTopic(text, w);
    const words = replyQuote(text)?.body ?? text;
    // a new subject the rules named is the app's guess (dropped if its message moves away); his own tag is his
    // a topic this message opens (not one the rules' label happened to match): only such a one is named after it
    const fresh = a.by === 'new' && !this.d.store.has(a.topic);
    const label = this.d.store.touch(a.topic, at, words, a.by === 'new' ? 'provisional' : a.by === 'tag' ? 'user' : undefined);
    this.d.store.mark(text, at, label, a.by, id, true);
    const out = { ...a, topic: label };
    this.changed(chatId);
    // a new topic always gets its name from the lightest model (ADR 0375); an unsure choice its pick among the open ones
    if (this.classify && moved && (a.by === 'new' || (!a.sure && a.candidates.length))) void this.refine(chatId, text, at, out, moved, id, fresh);
    return out;
  }

  private async refine(chatId: string, text: string, at: number, a: TopicAssignment, moved: (topic: string) => void, id?: string, fresh = false): Promise<void> {
    const topics = this.d.store.list();
    const rows = a.candidates.map(label => ({ label, ...(topics.find(t => sameTopic(t.label, label))?.gist ? { gist: topics.find(t => sameTopic(t.label, label))!.gist! } : {}) }));
    const { system, prompt } = classifyPrompt(replyQuote(text)?.body ?? text, rows);
    let answer: string | null = null;
    try { answer = await this.classify!(system, prompt); } catch (e) {
      log.warn('chats', 'topic model not answered', { cause: errText(e), hint: 'the message keeps the topic the rules gave it; the user can move it with one click' });
      return;
    }
    const pick = answer ? readClassified(answer, a.candidates) : null;
    log.info('chats', 'topic chosen by the light model', { data: { by: a.by, sure: false, picked: pick ? (pick.isNew ? 'new' : 'existing') : 'none', moved: !!pick && !sameTopic(pick.topic, a.topic) } });
    if (!pick) return;
    // the user moved it meanwhile: his choice stays
    if (this.d.store.recall(text, at, id)?.by === 'user') return;
    // a new subject: the topic the rules opened from the message's first words takes the model's name (ADR 0375); a
    // name that is already another topic makes them one
    if (pick.isNew && fresh) { this.applyName(chatId, a.topic, pick.topic); return; }
    if (sameTopic(pick.topic, a.topic)) return;
    const label = this.d.store.touch(pick.topic, at, undefined, pick.isNew ? 'provisional' : undefined);
    if (pick.isNew) this.d.store.rename(label, label);
    this.d.store.mark(text, at, label, 'model', id);
    // the rules' provisional topic holds nothing else: never left as an empty open topic
    this.d.store.dropIfEmpty(a.topic);
    moved(label);
    this.changed(chatId);
  }

  /** The user moved a message to `topic` (a new label makes a new topic): stored as his own choice; the topic it left
   *  goes when nothing else is filed under it. */
  move(chatId: string, text: string, at: number, topic: string, id?: string): string {
    const clean = cleanTopic(topic);
    if (!clean) throw new Error('Argomento non valido.');
    const was = this.d.store.recall(text, at, id)?.topic;
    const label = this.d.store.touch(clean, at, undefined, 'user');
    this.d.store.mark(text, at, label, 'user', id);
    if (was && !sameTopic(was, label)) this.d.store.dropIfEmpty(was);
    this.changed(chatId);
    return label;
  }

  /** A chat the Orchestrator started (or the plan of one) belongs to the topic it was started on. */
  linkChat(orchestratorId: string, chatId: string, topic: string): void {
    if (sameTopic(this.d.store.chatTopic(chatId), topic)) return;
    this.d.store.linkChat(chatId, topic);
    this.changed(orchestratorId);
  }

  /** The topic an item of the Orchestrator gets when it has none: a message of the user read back from a transcript
   *  (its mark), its reply during a turn (the turn's topic), a chat's mail or result (that chat's topic). */
  /** `chatTopicOf` = the topic of the chat an item comes from (its mail's sender, a result's chat), when it has one. */
  itemTopic(item: ChatItem, turnTopic: string | undefined, chatTopicOf: (item: ChatItem) => string | undefined): { topic: string; by?: TopicSource } | null {
    if ((item.kind !== 'user' && item.kind !== 'assistant' && item.kind !== 'system') || item.topic) return null;
    if (item.kind === 'user' && !item.from) {
      const r = this.d.store.recall(item.text, item.at, item.id);
      return r ? { topic: r.topic, by: r.by } : null;
    }
    // a chat's mail or result the user moved himself (setItemTopic marks it): his choice over the chat's topic
    if (item.kind === 'user' || item.kind === 'system') {
      const moved = this.d.store.recall(item.text, item.at, item.id, true);
      if (moved?.by === 'user') return { topic: moved.topic, by: 'user' };
    }
    const fromChat = chatTopicOf(item);
    if (fromChat) return { topic: fromChat, by: 'chat' };
    if (item.kind === 'assistant' && turnTopic) return { topic: turnTopic };
    return null;
  }

  /** The time a topic was last touched (a chat's news counts too). */
  touch(topic: string): void { this.d.store.touch(topic, this.now()); }

  flush(): void { this.d.store.flush(); }
}
