// The Orchestrator's messages as both sides read them now that its topics are retired (ADR 0383): an old `[Topic]`
// prefix (a reply of the model before ADR 0369, or the user's own tag) is recognised so old messages render and brief
// without it, and the Orchestrator view's text search. Used by renderer/components/ChatItems.tsx and
// main/agents/orchestrator-brief.ts. Unit tests: test/unit/orchestrator-text.test.ts.
import type { ChatItem } from './contract';

/** The app's own labels that are never a topic tag ([evento app …], [Messaggio …]). */
const APP_TAG = /^(evento|messaggio|system|nota|app|task|role|ruolo)\b/i;

/** A leading `[Topic]` prefix of an old message: its label and the rest; null when there is none (a link `[x](…)`,
 *  a `[x]:` reference, an app label or a prefix with nothing after it never count). */
export function legacyTag(text: string): { tag: string; body: string } | null {
  const m = /^\s*\[([^\][\n]{2,36})\](?![([:])[ \t]+([\s\S]+)$/.exec(text);
  if (!m) return null;
  const tag = m[1]!.replace(/\s+/g, ' ').trim(), body = m[2]!;
  if (tag.length < 2 || !body.trim() || APP_TAG.test(tag)) return null;
  return { tag, body };
}

/** The text of an old message without its `[Topic]` prefix (the text as it is when it has none). */
export function withoutLegacyTag(text: string): string {
  return legacyTag(text)?.body ?? text;
}

/** The searchable text of an item. */
function itemText(item: ChatItem): string {
  if ('text' in item && typeof item.text === 'string') return item.text;
  if (item.kind === 'tool') return `${item.name} ${item.summary}`;
  return '';
}

/** Whether an item matches the Orchestrator view's search: `q` in its text, case-insensitive (empty = all). */
export function matchesSearch(item: ChatItem, q: string): boolean {
  const needle = q.trim().toLowerCase();
  return !needle || itemText(item).toLowerCase().includes(needle);
}
