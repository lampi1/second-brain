// Tracked user requests in the Orchestrator (ADR 0384): shared shapes, zero-token message classification (filtering
// plain acks/thanks/question answers/status checks, joining follow-ups, deriving short titles), ordering (needs_you ->
// unseen finished/blocked -> working -> asked; seen kept separate), and attention counting. Pure, no Node/Electron/DOM;
// used by main (agents/request-tracker.ts, appctl/requests.ts) and renderer (OrchestratorRequests.tsx, actions.ts).
// Unit tests: test/unit/shared/requests.test.ts.
import type { ChatSummary } from './contract/chats';
import { splitMode } from './newchat';
import { withoutLegacyTag } from './orchestrator-text';

export type TrackedRequestState = 'asked' | 'working' | 'needs_you' | 'finished' | 'blocked' | 'seen';

export interface TrackedRequestThread {
  chatId: string;
  title: string;
  roleId?: string;
  roleName?: string;
  state: ChatSummary['state'];
  closedAt?: number;
}

export interface TrackedRequest {
  id: string;
  title: string;
  prompt: string;
  state: TrackedRequestState;
  /** Remembered outcome before the user marked/opened it as seen, so "mark unseen" restores finished vs blocked. */
  previousOutcome?: 'finished' | 'blocked';
  reason?: string;
  createdAt: number;
  updatedAt: number;
  stateAt: number;
  unseen: boolean;
  orchestratorChatId: string;
  userItemId?: string;
  threadIds: string[];
  threads: TrackedRequestThread[];
  needsChatId?: string;
  resultChatId?: string;
  lastSeenAt?: number;
}

export interface RequestStateNotice {
  id: string;
  title: string;
  state: 'finished' | 'blocked' | 'needs_you';
  reason?: string;
  chatId?: string;
  orchestratorChatId: string;
  at: number;
  attentionCount: number;
}

/** Max window after a request's last update where a brief ambiguous message joins it as a follow-up (ms). */
export const FOLLOW_UP_MS = 3 * 60_000;

/** Plain acknowledgements, thanks, greetings, and short confirmations that never open a tracked request. */
const ACK_RE = /^(?:s[iì]+|ok(?:ay)?|va bene|bene|perfetto|ottimo|brav[oa]|grande|capito|ricevuto|grazie(?:\s+mille|\s+tante)?|prego|ciao|buongiorno|buonasera|salve|a dopo|vai|continua|procedi|prosegui|avanti|fallo|fatto|no|yes|go|go on|continue|proceed|done|thanks(?:\s+a\s+lot)?|thank you|cool|nice|great|got it)(?![\wàèéìòù])[\s.,!?]*$/i;

/** Meta status queries ("a che punto siamo?", "where are we?") that inspect existing requests instead of creating one. */
const STATUS_QUERY_RE = /^(?:a che punto siamo|dove eravamo|dove siamo|che stai facendo|cosa stai facendo|stato(?:\s+richieste)?|riepilogo|resoconto|fai il punto|where are we|what(?:'s| is) the status|status)\b[\s?!.]*$/i;

/** Phrases that explicitly continue or adjust an existing request rather than starting a brand-new one. */
const FOLLOW_UP_LEAD_RE = /^(?:e\s+|ma\s+|anche\s+|invece\s+|poi\s+|scusa\s+|aspetta\s+|aggiungi\b|togli\b|cambia\b|spiega\b|riprova\b|aggiorna\b|correggi\b|continua\b|and\s+|but\s+|also\s+|instead\s+|then\s+|sorry\s+|wait\s+|add\b|remove\b|change\b|explain\b|retry\b|update\b|fix\b)/i;

const POLITE_LEAD_RE = /^(?:per favore|per piacere|cortesemente|puoi|potresti|mi puoi|mi potresti|vorrei che|please|can you|could you)\s+/i;

/** Strips leading [Mode], legacy [Topic], and trailing [app …] tags to recover the user's plain words. */
export function cleanRequestText(raw: string): string {
  const noMode = splitMode(String(raw ?? '')).text;
  const noTag = withoutLegacyTag(noMode);
  return noTag.split(/\n\n\[(?:app|Done when|Task version)\b/)[0]?.trim() ?? '';
}

/** True when a message has no real ask (empty, emoji-only, ack/thanks/greeting, or status-check question). */
export function isNonRequestMessage(raw: string): boolean {
  const t = cleanRequestText(raw);
  if (!t) return true;
  if (!/[\p{L}\p{N}]/u.test(t)) return true;
  if (ACK_RE.test(t)) return true;
  if (STATUS_QUERY_RE.test(t)) return true;
  return false;
}

/** True when a user message should join `candidate` as a follow-up / question answer instead of opening a new request. */
export function isFollowUpMessage(
  raw: string,
  candidate: Pick<TrackedRequest, 'state' | 'title' | 'threads' | 'updatedAt'> | undefined,
  opts: { now: number; orchestratorHasPending: boolean; orchestratorRunning: boolean },
): boolean {
  if (!candidate) return false;
  const t = cleanRequestText(raw);
  if (!t) return false;
  // Answering an open Orchestrator question always continues that request rather than starting a second one.
  if (opts.orchestratorHasPending) return true;
  // Explicit quote reply ("Rispondi") always continues the conversation context.
  if (/^\s*>/.test(t)) return true;
  const low = t.toLowerCase();
  if (candidate.threads.some(th => th.title.trim().length >= 4 && low.includes(th.title.trim().toLowerCase()))) return true;
  const recent = opts.orchestratorRunning || (opts.now - candidate.updatedAt <= FOLLOW_UP_MS && candidate.state !== 'seen');
  if (!recent) return false;
  if (FOLLOW_UP_LEAD_RE.test(t)) return true;
  if (t.length < 40 && !/^(?:apri|crea|avvia|scrivi|controlla|verifica|cerca|implementa|rimuovi|elimina|fixa|risolvi)\b/i.test(t)) return true;
  return false;
}

/** Short single-line title derived deterministically from the user's message (zero tokens). */
export function requestTitle(raw: string, max = 56): string {
  const firstLine = cleanRequestText(raw).replace(/^>\s*[^\n]*\n+/gm, '').split(/\r?\n/).map(l => l.trim()).find(Boolean) ?? '';
  const body = firstLine.replace(POLITE_LEAD_RE, '').replace(/\s+/g, ' ').trim();
  if (!body) return 'Richiesta';
  const sentence = body.split(/(?<=[.!?])\s+/)[0] ?? body;
  const clean = sentence.replace(/[.!?]+$/, '').trim() || body;
  const titled = clean.charAt(0).toUpperCase() + clean.slice(1);
  if (titled.length <= max) return titled;
  const cutAt = titled.lastIndexOf(' ', max - 1);
  return `${(cutAt > 20 ? titled.slice(0, cutAt) : titled.slice(0, max - 1)).trimEnd()}…`;
}

/** Sort priority: needs_you (0) -> unseen finished/blocked (1) -> working (2) -> asked (3) -> seen (4). */
export function requestStatePriority(state: TrackedRequestState, unseen: boolean): number {
  if (state === 'needs_you') return 0;
  if ((state === 'finished' || state === 'blocked') && unseen) return 1;
  if (state === 'working') return 2;
  if (state === 'asked') return 3;
  if (state === 'finished' || state === 'blocked') return 3;
  return 4;
}

/** Canonical list order: most urgent first, then most recently updated within each tier. */
export function sortRequests(list: readonly TrackedRequest[]): TrackedRequest[] {
  return [...list].sort((a, b) =>
    requestStatePriority(a.state, a.unseen) - requestStatePriority(b.state, b.unseen)
    || b.updatedAt - a.updatedAt
    || b.createdAt - a.createdAt);
}

/** Active requests excluding seen ones (what the Orchestrator panel shows by default). */
export function activeRequestsOf(list: readonly TrackedRequest[]): TrackedRequest[] {
  return sortRequests(list).filter(r => r.state !== 'seen');
}

/** Count shown on the app icon/title and Orchestrator badge: needs_you + unseen finished/blocked. */
export function attentionCountOf(list: readonly TrackedRequest[]): number {
  return list.filter(r => r.state === 'needs_you' || ((r.state === 'finished' || r.state === 'blocked') && r.unseen)).length;
}
