// The Orchestrator's tool for its own topics (ADR 0377; owner 2026-11-29: the Orchestrator said «l'app non mi dà nessuno
// strumento per rinominarli o unirli» about the topic tabs, «Come è possibile? Sistema»): ONE tool, app_topics, with the
// actions list, rename, merge, close and reopen. What it does counts as the user's (ADR 0275): a rename or a merge is
// never undone by the app's light model (the topic is named), its messages, chats and tab follow
// (OrchestratorTopicService.rename → ManagerTopics.renameTopicItems); a closed topic leaves the tabs for the menu's
// «Chiusi» and opens again with a new message in it. Tests: test/unit/appctl-topics.test.ts, with a fake TopicsControl.
import { sameTopic, TOPIC_MAX } from '../../shared/orchestrator-topics';
import type { OrchestratorTopic } from '../../shared/contract';

/** What the tool needs (wiring.ts: the Orchestrator's topic service, with the open Orchestrator's id). */
export interface TopicsControl {
  list(): OrchestratorTopic[];
  messages(label: string): number;
  rename(from: string, to: string): string;
  setOpen(label: string, open: boolean): string;
}
interface Tool { name: string; description: string; inputSchema: object; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean }; run(a: Record<string, unknown>): object }

export const TOPICS_TOOL_TEXT = `Your topics: the tabs at the top of your conversation, one per subject the user talks to you about (the app files each of his messages under one). These are NOT plans (that is the plans tool). action list: every topic with open/closed, last touched, messages and chats. rename {topic, to}: a clear name, 2-5 words, «object · aspect» when it helps (at most ${TOPIC_MAX} characters); its messages, chats and tab follow; a name already taken makes the two one. merge {topics: [...], into}: several topics become one (into = one of them or a new name). close {topics: [...]}: off the tabs (still in the menu «Argomenti»; a new message in one opens it again). reopen {topic}. What you do counts as the user's and the app never renames it back. Tidy them when the user asks, or when the tabs repeat one subject.`;

const str = (v: unknown, max = 80): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(x => str(x)).filter(Boolean).slice(0, 40) : typeof v === 'string' && v.trim() ? [str(v)] : []);

export function topicsTool(svc: TopicsControl): Tool {
  const view = () => svc.list().map(t => ({ topic: t.label, open: t.open, lastAt: new Date(t.lastAt).toISOString(), messages: svc.messages(t.label), chats: t.chatIds.length, ...(t.gist ? { gist: t.gist } : {}) }));
  const known = (label: string): string => {
    const all = svc.list();
    const hit = all.find(t => sameTopic(t.label, label));
    if (!hit) throw new Error(`argomento sconosciuto: «${label}». Gli argomenti: ${all.slice(0, 30).map(t => `«${t.label}»`).join(', ') || 'nessuno'}`);
    return hit.label;
  };
  return {
    name: 'app_topics',
    description: TOPICS_TOOL_TEXT,
    inputSchema: { type: 'object', required: ['action'], additionalProperties: false, properties: {
      action: { type: 'string', enum: ['list', 'rename', 'merge', 'close', 'reopen'] },
      topic: { type: 'string', description: 'rename / reopen: the topic as listed' },
      to: { type: 'string', maxLength: TOPIC_MAX, description: 'rename: the new name' },
      topics: { type: 'array', items: { type: 'string' }, maxItems: 40, description: 'merge / close: the topics as listed' },
      into: { type: 'string', maxLength: TOPIC_MAX, description: 'merge: the name they all take (one of them or a new one)' },
    } },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    run: a => {
      const action = str(a.action);
      if (action === 'list') return { topics: view() };
      if (action === 'rename') {
        const from = known(str(a.topic)), to = str(a.to, 200);
        if (!to) throw new Error('manca `to`: il nuovo nome');
        if (to.length > TOPIC_MAX) throw new Error(`nome troppo lungo: al massimo ${TOPIC_MAX} caratteri`);
        return { renamed: { from, to: svc.rename(from, to) }, topics: view() };
      }
      if (action === 'merge') {
        const from = [...new Set(list(a.topics).map(known))], into = str(a.into, 200) || from[0] || '';
        if (into.length > TOPIC_MAX) throw new Error(`nome troppo lungo: al massimo ${TOPIC_MAX} caratteri`);
        if (from.length < 2 && !from.some(f => f.toLowerCase() !== into.toLowerCase())) throw new Error('merge: almeno due argomenti in `topics`, o uno e un `into` diverso');
        let label = into;
        for (const f of from) label = svc.rename(f, label);
        return { merged: { from, into: label }, topics: view() };
      }
      if (action === 'close' || action === 'reopen') {
        const names = action === 'reopen' ? [known(str(a.topic) || list(a.topics)[0] || '')] : list(a.topics).map(known);
        if (!names.length) throw new Error('close: manca `topics`');
        const done = names.map(n => svc.setOpen(n, action === 'reopen'));
        return { [action === 'close' ? 'closed' : 'reopened']: done, topics: view() };
      }
      throw new Error('action: list, rename, merge, close o reopen');
    },
  };
}
