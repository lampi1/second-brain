// The app takes each question to the phone by itself while Remote Control is on (ADR 0376, amended 2026-12-02:
// «dal telefono rispondi scrivendo sì/no invece dei pulsanti, così il doppione sparisce»). Before, opening the
// Orchestrator's own AskUserQuestion created a second identical card on the PC beside the worker's card.
// Now, as a question reaches the user (ChatManager onWaiting) while the open Orchestrator's Remote Control is on, the
// app relays it as a plain-text message (QuestionRelay.relay: the Orchestrator writes «<title> chiede: ... Rispondi sì
// o no.» and never calls AskUserQuestion; the user's typed «sì» or «no» from Remote Control is delivered by
// QuestionRelay.userSaid). A question that is not a plain Sì/No goes to the Orchestrator as plain text with its options
// (no AskUserQuestion), to resolve via app_resolve_question once the user replies. One relay at a time: a question that
// waits behind another, or that came while Remote Control was off, is taken by the next sweep (retry, wiring.ts every
// 30 s), oldest first. Permissions and the Orchestrator's own questions are not pushed (its own already show there).
// Used by wiring.ts; pinned by test/unit/chats/remote-push.test.ts.
import type { ChatSummary, PendingRequest } from '../../shared/contract';
import { errText, log } from '../log';

export interface RemotePushDeps {
  chats(): ChatSummary[];
  pending(): PendingRequest[];
  /** QuestionRelay.relay: plain-text message the Orchestrator writes word for word (no AskUserQuestion), and the
   *  request it relays (a command the chat left before its question goes first, ADR 0259) */
  relay(orchestratorId: string, chatId: string): { write: string; requestId: string };
  /** a relay of this Orchestrator still waits for the user (QuestionRelay.busy): one at a time */
  busy(orchestratorId: string): boolean;
  /** this request is relayed already (QuestionRelay.holds: the Orchestrator relayed it itself) */
  holds(chatId: string, requestId: string): boolean;
  /** an app event to the Orchestrator (its news path); a rejection = not delivered */
  tell(orchestratorId: string, text: string): Promise<void> | void;
}

/** «one relayed question at a time» (QuestionRelay): this one waits for that answer */
const BUSY = /one relayed question at a time/i;

/** The Orchestrator whose Remote Control is on, or null. Paused (its engine not running after a restart) counts: the
 *  app's event starts the engine, which reattaches the same bridge. */
export function remoteOrchestrator(chats: readonly ChatSummary[]): ChatSummary | null {
  return chats.find(c => c.isOrchestrator && !c.closedAt && c.remoteControl?.on && (c.remoteControl.status === 'ready' || c.remoteControl.status === 'connected' || c.remoteControl.status === 'paused')) ?? null;
}

/** What the Orchestrator gets for a question that is not a plain Sì/No (pure, exported for tests): every question of
 *  the request with its options. */
export function freeQuestionText(title: string, req: Pick<PendingRequest, 'title' | 'questions'>): string {
  const qs = req.questions?.length ? req.questions : [{ question: req.title, options: [], multiSelect: false }];
  const lines = qs.map(q => { const options = q.options.map(o => `«${o.label}»`).join(', '); return `«${q.question}»${options ? ` (opzioni: ${options})` : ''}`; });
  return `[evento app] «${title}» ha ${qs.length > 1 ? `${qs.length} domande` : 'una domanda'} per l'utente, che ti segue dal Controllo remoto: ${lines.join('; ')}. Scrivigliel${qs.length > 1 ? 'e' : 'a'} come semplice messaggio di testo (non usare AskUserQuestion), indicando le opzioni, poi rispondi per lui con app_resolve_question con le sue scelte.`;
}

export class RemoteQuestionPush {
  /** the requests already taken to the phone (chatId/requestId) */
  private readonly sent = new Set<string>();
  constructor(private readonly d: RemotePushDeps) {}

  /** A question reached the user: to the phone, when Remote Control is on. True = sent to the Orchestrator now. */
  waiting(chatId: string, req: PendingRequest): boolean {
    return this.push(chatId, req.id);
  }

  /** The open questions not taken yet (one waited behind another, or came while Remote Control was off), oldest
   *  first. Returns how many went now. */
  retry(): number {
    if (!remoteOrchestrator(this.d.chats())) return 0;
    let n = 0;
    for (const p of [...this.d.pending()].filter(x => x.type === 'question' && !x.ladder).sort((a, b) => a.at - b.at)) if (this.push(p.chatId, p.id)) n++;
    return n;
  }

  private push(chatId: string, requestId: string): boolean {
    const key = `${chatId}/${requestId}`;
    if (this.sent.has(key)) return false;
    const chats = this.d.chats(), o = remoteOrchestrator(chats);
    const req = this.d.pending().find(p => p.chatId === chatId && p.id === requestId);
    // answered elsewhere, or not a question: nothing to take
    if (!req || req.type !== 'question' || req.ladder) return false;
    // Remote Control off: it waits on the PC (the sweep takes it once Remote Control is on)
    if (!o) return false;
    const chat = chats.find(c => c.id === chatId);
    if (!chat || chat.isOrchestrator || chat.closedAt) return false;
    // the Orchestrator relayed it itself: never asked twice
    if (this.d.holds(chatId, requestId)) { this.sent.add(key); return false; }
    // one at a time, a question that is not a plain Sì/No too: the next sweep
    if (this.d.busy(o.id)) return false;
    let text: string, taken = key;
    try {
      const r = this.d.relay(o.id, chatId);
      // a command the chat left before its question goes first: the question waits for the next sweep
      taken = `${chatId}/${r.requestId}`;
      text = `[evento app] L'utente ti segue dal Controllo remoto e «${chat.title}» ha una domanda per lui. ${r.write}`;
    } catch (e) {
      if (BUSY.test(errText(e))) return false; // behind another relayed question: the next sweep
      text = freeQuestionText(chat.title, req);
    }
    this.sent.add(taken);
    const failed = (e: unknown) => {
      this.sent.delete(taken);
      log.warn('chats', 'question not taken to Remote Control', { chat: chatId, cause: errText(e), hint: 'it stays on the PC; the next sweep tries again' });
    };
    try { void Promise.resolve(this.d.tell(o.id, text)).catch(failed); } catch (e) { failed(e); return false; }
    log.info('chats', 'question taken to Remote Control', { chat: chatId, data: { request: taken === key ? requestId : 'command first' } });
    return true;
  }
}
