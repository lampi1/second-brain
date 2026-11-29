// The app takes each question to the phone by itself while Remote Control is on (ADR 0376, owner 2026-11-29: «non
// vedo le domande tramite telefono»). Before, a work chat's question reached claude.ai only when the Orchestrator's
// model called app_relay_question, and on his PC (28-29/11) it never did: 11 questions reached him, 0 were relayed.
// Now, as a question reaches the user (ChatManager onWaiting) while the open Orchestrator's Remote Control is on, the
// app relays it itself (QuestionRelay.relay with the panel forced: the Orchestrator asks it in its own AskUserQuestion,
// shown on claude.ai as buttons Sì / No, and the app delivers his pick) and sends the Orchestrator that text as an app
// event. A question that is not a plain Sì/No goes to the Orchestrator with its options, to ask in its panel and answer
// for him with app_resolve_question. One relay at a time: a question that waits behind another, or that came while
// Remote Control was off, is taken by the next sweep (retry, wiring.ts every 30 s), oldest first. Permissions and the Orchestrator's own
// questions are not pushed (its own already show there). Used by wiring.ts; pinned by test/unit/chats/remote-push.test.ts.
import type { ChatSummary, PendingRequest } from '../../shared/contract';
import { errText, log } from '../log';

export interface RemotePushDeps {
  chats(): ChatSummary[];
  pending(): PendingRequest[];
  /** QuestionRelay.relay with the Remote Control panel forced: what the Orchestrator writes or asks, word for word */
  relay(orchestratorId: string, chatId: string): { write: string };
  /** an app event to the Orchestrator (its news path) */
  tell(orchestratorId: string, text: string): void;
}

/** «one relayed question at a time» (QuestionRelay): this one waits for that answer */
const BUSY = /one relayed question at a time/i;

/** The Orchestrator whose Remote Control is on now, or null. */
export function remoteOrchestrator(chats: readonly ChatSummary[]): ChatSummary | null {
  return chats.find(c => c.isOrchestrator && !c.closedAt && c.remoteControl?.on && (c.remoteControl.status === 'ready' || c.remoteControl.status === 'connected')) ?? null;
}

/** What the Orchestrator gets for a question that is not a plain Sì/No (pure, exported for tests). */
export function freeQuestionText(title: string, req: Pick<PendingRequest, 'title' | 'questions'>): string {
  const q = req.questions?.[0];
  const options = q?.options.map(o => `«${o.label}»`).join(', ');
  return `[evento app] «${title}» ha una domanda per l'utente, che ti segue dal Controllo remoto: «${q?.question ?? req.title}»${options ? ` (opzioni: ${options})` : ''}. Chiedigliela con il tuo AskUserQuestion, con quelle opzioni, poi rispondi per lui con app_resolve_question con la sua scelta.`;
}

export class RemoteQuestionPush {
  /** the questions already taken to the phone (chatId/requestId) */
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
    let text: string;
    try {
      text = `[evento app] L'utente ti segue dal Controllo remoto e «${chat.title}» ha una domanda per lui. ${this.d.relay(o.id, chatId).write}`;
    } catch (e) {
      const why = errText(e);
      if (BUSY.test(why)) return false; // behind another relayed question: the next sweep
      text = freeQuestionText(chat.title, req);
    }
    this.sent.add(key);
    try { this.d.tell(o.id, text); } catch (e) {
      this.sent.delete(key);
      log.warn('chats', 'question not taken to Remote Control', { chat: chatId, cause: errText(e), hint: 'it stays on the PC; the next question tries again' });
      return false;
    }
    log.info('chats', 'question taken to Remote Control', { chat: chatId, data: { request: requestId } });
    return true;
  }
}
