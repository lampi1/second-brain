// Automatic tracker of Orchestrator user requests (ADR 0384): derives lifecycle states (asked, working, needs_you,
// finished, blocked, seen) from real app events (user sends, chat creations/assignments, turns, reports, pending
// requests, proposed plans) with zero model calls. Fires notices only on real transitions into finished, blocked or
// needs_you, never on reopen or restart. Used by wiring.ts, demo-wiring.ts, appctl/requests.ts, ipc-handlers/chats.ts.
// Unit tests: test/unit/agents/request-tracker.test.ts.
import crypto from 'node:crypto';
import type { ChatSummary, PendingRequest } from '../../shared/contract';
import {
  attentionCountOf,
  cleanRequestText,
  isFollowUpMessage,
  isNonRequestMessage,
  requestTitle,
  sortRequests,
  type RequestStateNotice,
  type TrackedRequest,
  type TrackedRequestState,
  type TrackedRequestThread,
} from '../../shared/requests';
import { successorIn } from '../../shared/role-tools';
import { RequestTrackerStore, pruneRequests, type StoredTrackedRequest } from './request-tracker-store';

export interface RequestFeedInput {
  kind: 'request-finished' | 'request-needs-you' | 'request-blocked';
  title: string;
  detail: string;
  chatId?: string;
}

export interface RequestTrackerDeps {
  userData: string | null;
  chats(): ChatSummary[];
  pending(): PendingRequest[];
  emit(channel: 'orchestrator:requestsChanged' | 'orchestrator:requestNotice', payload: unknown): void;
  publishFeed?(events: RequestFeedInput[]): void;
  now?: () => number;
}

export interface UserMessageInput {
  orchestratorChatId: string;
  userItemId?: string;
  text: string;
  hasImages?: boolean;
  at?: number;
}

export interface TurnEndSignal {
  chatId: string;
  isError: boolean;
  interrupted?: boolean;
  errorText?: string;
}

const cut = (s: string | undefined, n = 140): string => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const isWorkingChat = (c: ChatSummary): boolean =>
  !c.closedAt && (c.state === 'running' || c.state === 'starting' || c.state === 'waiting' || !!c.queued || !!c.background || c.plan?.phase === 'running' || c.plan?.phase === 'approved');

const isBlockedChat = (c: ChatSummary): boolean =>
  c.state === 'error'
  || !!c.lastResult?.isError
  || c.run?.report?.outcome === 'blocked'
  || c.delegation?.result?.outcome === 'blocked';

const chatOutcomeReason = (c: ChatSummary): string | undefined =>
  c.lastError
  || c.run?.report?.summary
  || c.delegation?.result?.summary
  || (c.lastText ? cut(c.lastText, 140) : undefined);

export class RequestTracker {
  private readonly store: RequestTrackerStore;
  private readonly now: () => number;
  private requests: StoredTrackedRequest[] = [];
  private activeOrchestratorRequestId: string | null = null;
  private lastSig = '';

  constructor(private readonly deps: RequestTrackerDeps) {
    this.now = deps.now ?? (() => Date.now());
    this.store = new RequestTrackerStore(deps.userData);
    this.requests = this.store.load();
    this.reconcile(false, true);
  }

  /** Ordered public snapshot (never leaks internal tracking flags). */
  list(): TrackedRequest[] {
    return sortRequests(this.requests.map(({ startedWorking: _sw, orchestratorTurnOutcome: _oo, ...pub }) => structuredClone(pub)));
  }

  /** Number of requests waiting for user attention (needs_you + unseen finished/blocked). */
  attentionCount(): number {
    return attentionCountOf(this.requests);
  }

  /** Seeds demo data without emitting transition notices. */
  seed(items: readonly StoredTrackedRequest[]): void {
    this.requests = pruneRequests(items.map(x => ({ ...x })));
    this.store.save(this.requests);
    this.emitChanged();
  }

  /** Handles a user message sent to the Orchestrator; returns the created/joined request or null for non-requests. */
  onUserMessage(input: UserMessageInput): TrackedRequest | null {
    const at = input.at ?? this.now();
    const chats = this.deps.chats();
    const pending = this.deps.pending();
    const orch = chats.find(c => c.id === input.orchestratorChatId);
    const orchHasPending = pending.some(p => p.chatId === input.orchestratorChatId);
    const orchRunning = !!orch && (orch.state === 'running' || orch.state === 'starting');
    const clean = cleanRequestText(input.text);
    if (!clean && !input.hasImages) return null;

    if (!orchHasPending && isNonRequestMessage(input.text)) return null;

    const candidate = this.findFollowUpCandidate(input.orchestratorChatId);
    if (clean && isFollowUpMessage(input.text, candidate, { now: at, orchestratorHasPending: orchHasPending, orchestratorRunning: orchRunning }) && candidate) {
      candidate.updatedAt = at;
      candidate.unseen = false;
      candidate.orchestratorTurnOutcome = undefined;
      if (input.userItemId) candidate.userItemId = input.userItemId;
      const nextState: TrackedRequestState = candidate.state === 'asked' ? 'asked' : 'working';
      if (candidate.state !== nextState) {
        if (candidate.state === 'finished' || candidate.state === 'blocked') candidate.previousOutcome = candidate.state;
        candidate.state = nextState;
        candidate.stateAt = at;
      }
      this.activeOrchestratorRequestId = candidate.id;
      this.reconcile(false);
      return this.publicOf(candidate);
    }

    const title = clean ? requestTitle(input.text) : 'Richiesta con immagine';
    const created: StoredTrackedRequest = {
      id: `req_${crypto.randomBytes(5).toString('hex')}`,
      title,
      prompt: clean ? cut(clean, 240) : '[Immagine]',
      state: 'asked',
      createdAt: at,
      updatedAt: at,
      stateAt: at,
      unseen: false,
      orchestratorChatId: input.orchestratorChatId,
      ...(input.userItemId ? { userItemId: input.userItemId } : {}),
      threadIds: [],
      threads: [],
    };
    this.requests = pruneRequests([created, ...this.requests]);
    this.activeOrchestratorRequestId = created.id;
    this.reconcile(false);
    return this.publicOf(created);
  }

  /** Links a root work chat opened by the Orchestrator (or reused by it) to the active Orchestrator request. */
  onChatCreated(chat: ChatSummary): void {
    if (!chat.isOrchestrator && !chat.parentId && chat.run?.startedBy === 'orchestrator') {
      this.linkThreadToActive(chat.id);
    }
    this.reconcile(true);
  }

  /** Links a root chat assigned or messaged by the Orchestrator during a request turn. */
  onOrchestratorTouchedChat(chatId: string): void {
    const c = this.deps.chats().find(x => x.id === chatId);
    if (!c || c.isOrchestrator || c.parentId) return;
    this.linkThreadToActive(chatId);
    this.reconcile(true);
  }

  onChatUpdated(_chat?: ChatSummary): void {
    this.reconcile(true);
  }

  onChatRemoved(chatId: string): void {
    for (const r of this.requests) {
      if (r.threadIds.includes(chatId)) {
        r.threadIds = r.threadIds.filter(id => id !== chatId);
      }
    }
    this.reconcile(true);
  }

  onPendingChanged(): void {
    this.reconcile(true);
  }

  onTurnEnd(sig: TurnEndSignal): void {
    const chats = this.deps.chats();
    const target = chats.find(c => c.id === sig.chatId);
    if (target?.isOrchestrator) {
      const req = this.activeRequestForOrchestrator(sig.chatId);
      if (req) {
        req.startedWorking = true;
        req.orchestratorTurnOutcome = sig.isError ? 'error' : sig.interrupted ? 'interrupted' : 'ok';
        if ((sig.isError || sig.interrupted) && sig.errorText) req.reason = cut(sig.errorText, 140);
      }
    }
    this.reconcile(true);
  }

  /** Marks a finished/blocked/seen request as seen (when opened) or unseen ("Segna non vista"); never emits notices. */
  markSeen(id: string, seen: boolean): TrackedRequest[] {
    const r = this.requests.find(x => x.id === id);
    if (!r) return this.list();
    const at = this.now();
    if (seen) {
      if (r.state === 'finished' || r.state === 'blocked') {
        r.previousOutcome = r.state;
        r.state = 'seen';
        r.unseen = false;
        r.lastSeenAt = at;
        r.stateAt = at;
        r.updatedAt = at;
      } else if (r.state === 'seen') {
        r.unseen = false;
      }
    } else if (r.state === 'seen') {
      r.state = r.previousOutcome ?? 'finished';
      r.unseen = true;
      r.stateAt = at;
      r.updatedAt = at;
    } else if (r.state === 'finished' || r.state === 'blocked') {
      r.unseen = true;
      r.updatedAt = at;
    }
    this.store.save(this.requests);
    this.emitChanged();
    return this.list();
  }

  /** Reconciles all requests against live chats & pending requests. */
  reconcile(emitNotices = true, onBoot = false): void {
    const at = this.now();
    const chats = this.deps.chats();
    const byId = new Map(chats.map(c => [c.id, c]));
    const pending = this.deps.pending();
    const pendingByChat = new Map<string, PendingRequest[]>();
    for (const p of pending) {
      const list = pendingByChat.get(p.chatId);
      if (list) list.push(p);
      else pendingByChat.set(p.chatId, [p]);
    }
    const notices: RequestStateNotice[] = [];
    const feedEvents: RequestFeedInput[] = [];
    let dirty = false;

    for (const r of this.requests) {
      const orch = byId.get(r.orchestratorChatId);
      const isCurrentOrchTurn = r.id === this.activeOrchestratorRequestId;
      const tree = this.collectTree(r.threadIds, chats, byId);
      const nextThreads = this.buildThreadSummaries(r.threadIds, tree, byId);
      if (JSON.stringify(r.threads) !== JSON.stringify(nextThreads)) {
        r.threads = nextThreads;
        dirty = true;
      }

      const prevState = r.state;
      const waitingInfo = this.findWaiting(r, tree, byId, pendingByChat, isCurrentOrchTurn);
      const anyThreadWorking = tree.some(isWorkingChat);
      // Waiting without a visible pending request (e.g. mid-turn gate/runtime-host check or answer resolution) is still working (#514).
      const orchWorking = !!orch && !orch.closedAt && (orch.state === 'running' || orch.state === 'starting' || orch.state === 'waiting') && isCurrentOrchTurn;
      const working = anyThreadWorking || orchWorking;

      if (waitingInfo || working) r.startedWorking = true;

      // Seen requests stay seen unless their work actively resumes or needs input again.
      let nextState: TrackedRequestState = prevState;
      let nextNeedsChatId: string | undefined;
      let nextResultChatId: string | undefined = r.resultChatId;
      let nextReason: string | undefined = r.reason;

      if (prevState === 'seen') {
        if (waitingInfo) {
          nextState = 'needs_you';
          nextNeedsChatId = waitingInfo.chatId;
          nextReason = waitingInfo.reason;
        } else if (working) {
          nextState = 'working';
          nextReason = undefined;
        }
      } else if (waitingInfo) {
        nextState = 'needs_you';
        nextNeedsChatId = waitingInfo.chatId;
        nextReason = waitingInfo.reason;
      } else if (working) {
        nextState = 'working';
        nextReason = undefined;
      } else if (!r.startedWorking && tree.length === 0 && !r.orchestratorTurnOutcome) {
        if (onBoot && (!orch || orch.closedAt || orch.state === 'idle' || orch.state === 'closed')) {
          nextState = 'blocked';
          nextReason = 'Interrotta al riavvio';
        } else {
          nextState = 'asked';
        }
      } else {
        const blockedChat = tree.find(isBlockedChat);
        const orchBlocked = tree.length === 0 && (r.orchestratorTurnOutcome === 'error' || r.orchestratorTurnOutcome === 'interrupted');
        if (blockedChat || orchBlocked) {
          nextState = 'blocked';
          nextResultChatId = blockedChat?.id ?? r.orchestratorChatId;
          nextReason = blockedChat ? chatOutcomeReason(blockedChat) : (r.reason || (r.orchestratorTurnOutcome === 'interrupted' ? 'Interrotta' : 'Errore nella risposta'));
        } else {
          nextState = 'finished';
          const resultChat = [...tree].reverse().find(c => !c.parentId && (c.run?.report || c.lastResult)) ?? [...tree].reverse().find(c => !c.parentId) ?? orch;
          nextResultChatId = resultChat?.id ?? r.orchestratorChatId;
          nextReason = resultChat ? chatOutcomeReason(resultChat) : r.reason;
        }
      }

      if (nextNeedsChatId !== r.needsChatId) { r.needsChatId = nextNeedsChatId; dirty = true; }
      if (nextResultChatId !== r.resultChatId) { r.resultChatId = nextResultChatId; dirty = true; }
      if (nextReason !== r.reason) { r.reason = nextReason; dirty = true; }

      if (nextState !== prevState) {
        r.state = nextState;
        r.stateAt = at;
        r.updatedAt = at;
        if (nextState === 'finished' || nextState === 'blocked') {
          r.unseen = true;
          r.previousOutcome = nextState;
        } else if (nextState === 'working' || nextState === 'asked') {
          r.unseen = false;
        }
        dirty = true;
        if (emitNotices && (nextState === 'finished' || nextState === 'blocked' || nextState === 'needs_you')) {
          notices.push({
            id: r.id,
            title: r.title,
            state: nextState,
            ...(r.reason ? { reason: r.reason } : {}),
            ...(nextState === 'needs_you' && r.needsChatId ? { chatId: r.needsChatId } : r.resultChatId ? { chatId: r.resultChatId } : {}),
            orchestratorChatId: r.orchestratorChatId,
            at,
            attentionCount: attentionCountOf(this.requests),
          });
          feedEvents.push({
            kind: nextState === 'finished' ? 'request-finished' : nextState === 'needs_you' ? 'request-needs-you' : 'request-blocked',
            title: r.title,
            detail: r.reason ?? '',
            chatId: (nextState === 'needs_you' ? r.needsChatId : r.resultChatId) ?? r.orchestratorChatId,
          });
        }
      }
    }

    if (dirty || onBoot) this.store.save(this.requests);
    const sig = JSON.stringify(sortRequests(this.requests));
    if (sig !== this.lastSig) {
      this.lastSig = sig;
      if (!onBoot) this.emitChanged();
    }
    if (feedEvents.length) this.deps.publishFeed?.(feedEvents);
    for (const notice of notices) {
      this.deps.emit('orchestrator:requestNotice', { ...notice, attentionCount: this.attentionCount() });
    }
  }

  private publicOf(r: StoredTrackedRequest): TrackedRequest {
    const { startedWorking: _sw, orchestratorTurnOutcome: _oo, ...pub } = r;
    return structuredClone(pub);
  }

  private emitChanged(): void {
    this.deps.emit('orchestrator:requestsChanged', this.list());
  }

  private activeRequestForOrchestrator(orchestratorChatId: string): StoredTrackedRequest | undefined {
    if (this.activeOrchestratorRequestId) {
      const hit = this.requests.find(r => r.id === this.activeOrchestratorRequestId && r.orchestratorChatId === orchestratorChatId);
      if (hit) return hit;
    }
    return this.requests.find(r => r.orchestratorChatId === orchestratorChatId && (r.state === 'asked' || r.state === 'working'));
  }

  private findFollowUpCandidate(orchestratorChatId: string): StoredTrackedRequest | undefined {
    const byOrch = this.requests.filter(r => r.orchestratorChatId === orchestratorChatId);
    const pendingOrch = byOrch.find(r => r.state === 'needs_you' && r.needsChatId === orchestratorChatId);
    if (pendingOrch) return pendingOrch;
    if (this.activeOrchestratorRequestId) {
      const active = byOrch.find(r => r.id === this.activeOrchestratorRequestId && r.state !== 'seen');
      if (active) return active;
    }
    return sortRequests(byOrch).find(r => r.state !== 'seen') ?? byOrch[0];
  }

  private linkThreadToActive(chatId: string): void {
    const active = this.requests.find(r => r.id === this.activeOrchestratorRequestId)
      ?? this.requests.find(r => r.state === 'asked' || r.state === 'working');
    if (!active) return;
    if (!active.threadIds.includes(chatId)) active.threadIds.push(chatId);
    active.startedWorking = true;
    active.updatedAt = this.now();
  }

  private collectTree(rootIds: readonly string[], chats: readonly ChatSummary[], byId: ReadonlyMap<string, ChatSummary>): ChatSummary[] {
    const seen = new Set<string>();
    const out: ChatSummary[] = [];
    const queue = [...rootIds];
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const direct = byId.get(id);
      if (!direct) continue;
      out.push(direct);
      const cur = successorIn(chats, id);
      if (cur && cur.id !== id && !seen.has(cur.id)) queue.push(cur.id);
      for (const child of chats) {
        if (child.parentId === id && !seen.has(child.id)) queue.push(child.id);
      }
    }
    return out;
  }

  private buildThreadSummaries(rootIds: readonly string[], tree: readonly ChatSummary[], byId: ReadonlyMap<string, ChatSummary>): TrackedRequestThread[] {
    const picked: ChatSummary[] = [];
    const seen = new Set<string>();
    for (const id of rootIds) {
      const c = byId.get(id);
      if (c && !seen.has(c.id)) { seen.add(c.id); picked.push(c); }
    }
    for (const c of tree) {
      if (!seen.has(c.id) && (!c.closedAt || c.state === 'waiting' || c.state === 'error')) {
        seen.add(c.id);
        picked.push(c);
      }
    }
    return picked.map(c => ({
      chatId: c.id,
      title: c.title,
      ...(c.agent?.id ? { roleId: c.agent.id } : {}),
      ...(c.agent?.name ? { roleName: c.agent.name } : {}),
      state: c.state,
      ...(c.closedAt ? { closedAt: c.closedAt } : {}),
    }));
  }

  private findWaiting(
    r: StoredTrackedRequest,
    tree: readonly ChatSummary[],
    byId: ReadonlyMap<string, ChatSummary>,
    pendingByChat: ReadonlyMap<string, PendingRequest[]>,
    isCurrentOrchTurn: boolean,
  ): { chatId: string; reason: string } | null {
    for (const c of tree) {
      const p = pendingByChat.get(c.id)?.[0];
      if (p) return { chatId: c.id, reason: cut(p.title, 120) };
      if (!c.closedAt && c.plan?.phase === 'proposed') return { chatId: c.id, reason: `Piano da approvare: ${c.title}` };
    }
    const orch = byId.get(r.orchestratorChatId);
    const orchPending = orch && !orch.closedAt ? pendingByChat.get(orch.id)?.[0] : undefined;
    if (orch && orchPending && (isCurrentOrchTurn || r.needsChatId === orch.id || (r.state === 'working' && tree.length === 0))) {
      return { chatId: orch.id, reason: cut(orchPending.title, 120) };
    }
    return null;
  }
}
