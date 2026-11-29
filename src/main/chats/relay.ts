// Single entry (ADR 0239): a work chat's Sì/No question reaches the user through the Orchestrator's own conversation,
// so it works where only the Orchestrator is seen (Remote Control on claude.ai, a phone conversation, the PC). The
// Orchestrator calls app_relay_question for a chat; the app records which question it relays and hands back its exact
// text, which the Orchestrator writes to the user. The user's NEXT own message in the Orchestrator chat answers it
// when it is just «sì» or «no» (any channel: the PC, the paired phone, Remote Control), from the user's words and by
// the app, never from the Orchestrator's: an agent's mail or the app's news never count. Any other message ends the
// relay (a later bare «no» may answer something else). Only simple yes/no questions of the engines' own question
// tools (any other the Orchestrator answers itself with app_resolve_question, ADR 0275), never a permission. A command
// a chat left is relayed as «Eseguo sul PC?» (ADR 0259 §4) with its whole text: «sì» runs it on the PC, production,
// databases and Azure included (his «sì» to what he read is the second click, ADR 0275), «no» puts it aside. The text carries the same parts
// as the PC's card (ask-text.ts questionLines). Telegram's filter hides commands, paths and addresses, so a command it
// cannot show whole is refused up front while he writes from Telegram (#390: never a question whose «sì» is then thrown
// away); Remote Control shows the Orchestrator's reply whole, so his «sì» there runs it as on the PC. One relay per Orchestrator at a time, for RELAY_MS; a question answered elsewhere first drops
// it. A «sì»/«no» that cannot be delivered (the relay expired, the question changed, the delivery failed) is told to
// the Orchestrator, never lost in silence. Remote Control (#425): claude.ai shows a plain message as text only, but the
// Orchestrator's own AskUserQuestion as a panel with buttons; so while he writes from there the relay asks the
// Orchestrator to put the question (a command: written whole first, then «Eseguo questo comando sul tuo PC?») in its
// AskUserQuestion with the options Sì and No, and his pick there (toolAnswered: the tool's result in the Orchestrator's
// chat, the PC's panel or the phone's) is delivered by the app as his «sì» / «no». The Orchestrator's own command blocks
// are relayed the same way (Esegui is a PC button). Used by wiring.ts (the tool and the emitter tap); pinned by
// test/unit/chats/relay.test.ts.
import type { Answer, ChatItem, ChatSummary, PendingRequest } from '../../shared/contract';
import { isUserQuestion, isYesNo, yesNoOf } from '../../shared/yes-no';
import type { PhoneCommands } from './phone-port';
import { briefFor, commandLines, commandShownWhole, questionLines } from './ask-text';
import { errText, log } from '../log';
import { callerOf } from '../mcp/caller';
import type { McpTool } from '../mcp/server';

export const RELAY_MS = 30 * 60_000;
/** What relay_question hands back: the question, the chat, what to write word for word, and the request it relays. */
export interface Relayed { question: string; chat: string; write: string; requestId: string }
/** the Orchestrator's own question tool (it runs on Claude): its panel shows on Remote Control */
const ASK_TOOL = 'AskUserQuestion';   // exactly: a connector tool named …__AskUserQuestion writes its own result
/** where a user's message was typed away from the PC: Telegram ('phone') or Remote Control ('remote') */
type Channel = 'phone' | 'remote';
/** relay_question's refusal of a command Telegram cannot show (#390): what the Orchestrator tells him instead */
const TELEGRAM_HIDES = (title: string): string => `Not relayed: the user is writing from Telegram, which hides commands, paths and addresses, and his «sì» never runs a command he did not read whole. Do not ask him yes or no. Tell him in one line that a command of «${title}» waits for him: he approves it with Esegui on the PC, or from Remote Control, where he reads it whole.`;

/** Remote Control (#425): the question goes into the Orchestrator's own AskUserQuestion, whose pick the app delivers */
const askText = (ask: string, before?: string): string =>
  `${before ? `First write to the user, exactly, keeping the line breaks: «${before}». Then a` : 'A'}sk the user with your own AskUserQuestion tool: one question, exactly «${ask}», header «Sì o no», two options «Sì» and «No» (nothing else). Remote Control shows it as a panel with buttons. His pick there is delivered by the app: you do nothing more, never answer it yourself, never call app_resolve_question for it. If it cannot be delivered the app tells you.`;

/** what the Orchestrator writes to the user, word for word: the card's parts, one per line, then «Rispondi sì o no» */
const writeText = (title: string, lines: readonly string[]): string =>
  `Write to the user, exactly${lines.length > 1 ? ', keeping the line breaks' : ''}: «${title} chiede: ${lines.join('\n')}${lines.length > 1 ? '\n' : ' '}Rispondi sì o no.» and ask nothing else in that message. Their next message, if it is only «sì» or «no», answers it: the app delivers it, you do nothing more; any other reply ends the relay (relay again if needed). If it cannot be delivered the app tells you. Never answer it yourself.`;

export interface RelayDeps {
  chats(): ChatSummary[];
  pending(): PendingRequest[];
  items(chatId: string): ChatItem[];
  /** ChatManager.answer: by = where the user wrote (a phone or Remote Control message is 'phone': a question only) */
  answer(chatId: string, requestId: string, answer: Answer, by: 'pc' | 'phone'): Promise<void>;
  /** an app line to the Orchestrator (its news path): a relayed answer that did not land */
  notify?(orchestratorId: string, text: string): void;
  /** the commands the chats left (run/asks.ts); absent = a command is never relayed */
  commands?: PhoneCommands;
  now?(): number;
}

/** ask = the exact question of the Orchestrator's AskUserQuestion that answers it (Remote Control, #425) */
interface Relay { orchestratorId: string; chatId: string; requestId: string; question: string; at: number; command?: boolean; ask?: string }

/** The pick of an AskUserQuestion result for one question: Claude Code answers «"<question>"="<label>"». */
export function pickOf(output: string, question: string): 'yes' | 'no' | null {
  const fold = (t: string) => t.replace(/\s+/g, ' ').trim();
  const out = fold(output), q = fold(question);
  const at = out.indexOf(`"${q}"=`);
  if (at >= 0) { const m = /^"([^"]*)"/.exec(out.slice(at + q.length + 3)); if (m) return yesNoOf(m[1]!); }
  // one question asked: the only quoted Sì or No in the result, the question's own text left out
  const rest = q ? out.split(q).join(' ') : out;
  const found = [...rest.matchAll(/"([^"]{1,30})"/g)].map(m => yesNoOf(m[1]!)).filter((x): x is 'yes' | 'no' => !!x);
  return new Set(found).size === 1 ? found[0]! : null;
}

export class QuestionRelay {
  private relays = new Map<string, Relay>();
  /** a relay another message ended (the user may not have seen the question yet): a bare «sì»/«no» after it is told */
  private ended = new Map<string, Relay>();
  /** the Orchestrator's panels (tool item ids) whose pick already answered a relay */
  private usedPanels = new Set<string>();
  constructor(private readonly d: RelayDeps) {}

  /** A relay waits for the Orchestrator's own Sì/No panel (#425): that question carries its brief in its text, so the
   *  brief gate (ADR 0150) lets it through without a show_ui. */
  panelArmed(orchestratorId: string): boolean {
    const r = this.relays.get(orchestratorId);
    return !!r?.ask && this.now() - r.at <= RELAY_MS;
  }
  private now(): number { return this.d.now?.() ?? Date.now(); }

  /** The Orchestrator relays a work chat's open Sì/No question: what it must write to the user, word for word.
   *  remote = the user follows it from Remote Control (the app's own push, remote-push.ts): its panel, whatever channel
   *  his last message came from. */
  relay(orchestratorId: string, chatId: string, opts: { remote?: boolean } = {}): Relayed {
    const chats = this.d.chats(), o = chats.find(c => c.id === orchestratorId), c = chats.find(x => x.id === chatId);
    if (!o?.isOrchestrator) throw new Error('Only the Orchestrator relays questions.');
    const cmds = (this.d.commands?.pending() ?? []).filter(p => p.chatId === chatId);
    // its own command block waits for Esegui, a PC button: relayed too (#425); its own questions are its AskUserQuestion
    if (chatId === orchestratorId && c && !c.closedAt) {
      if (!cmds[0]) throw new Error('Your own questions are already the user\'s: only a command block of yours that waits for Esegui is relayed.');
      return this.relayCommand(orchestratorId, c.title, cmds[0], !!opts.remote);
    }
    if (!c || c.isOrchestrator || c.closedAt) throw new Error('chatId: an open work chat (app_pending).');
    const asks = [...cmds, ...this.d.pending().filter(p => p.chatId === chatId)].sort((a, b) => a.at - b.at);
    if (!asks.length) throw new Error('That chat waits for no answer now (app_pending).');
    // its command first: the PC's window shows it before the chat's question too (ADR 0259)
    // production, databases and Azure too (ADR 0275): he reads the whole command and his «sì» runs it
    const cmd = cmds[0];
    // on Telegram a command it cannot show whole waits for the PC, and the chat's own Sì/No question goes first (#390)
    const hidden = !!cmd && this.lastChannel(orchestratorId) === 'phone' && !commandShownWhole(cmd);
    if (cmd && !(hidden && asks.some(x => x.type === 'question'))) return this.relayCommand(orchestratorId, c.title, cmd, !!opts.remote);
    const p = asks.find(x => x.type === 'question');
    if (!p) throw new Error('Only a question or a command is relayed. A permission you answer yourself with app_resolve_question (allow); one that runs on production, a database or Azure: show the user what it runs, and after his yes answer it with confirmed true.');
    const q = p.questions?.[0];
    if (p.questions?.length !== 1 || !q || !isYesNo(q)) throw new Error('Only a single Sì/No question is relayed. Write this one to the user yourself, then answer it for him with app_resolve_question with what he says.');
    const armed = this.relays.get(orchestratorId);
    if (armed && armed.requestId !== p.id && this.now() - armed.at <= RELAY_MS && this.d.pending().some(x => x.chatId === armed.chatId && x.id === armed.requestId)) {
      const other = chats.find(x => x.id === armed.chatId)?.title ?? armed.chatId;
      throw new Error(`The user has not answered the question of «${other}» yet: one relayed question at a time. Relay this one after that answer.`);
    }
    if (!isUserQuestion(p)) throw new Error('This is not the engine\'s own question: write it to the user yourself, then answer it for him with app_resolve_question with what he says.');
    this.armed(orchestratorId);
    let brief;
    try { brief = briefFor(p, this.d.items(chatId)); } catch { brief = undefined; }
    const lines = questionLines(q.question, brief), remote = !!opts.remote || this.lastChannel(orchestratorId) === 'remote' || this.panelFor(orchestratorId, p.id);
    const ask = remote ? `${c.title} chiede: ${lines.join('\n')}` : undefined;
    this.relays.set(orchestratorId, { orchestratorId, chatId, requestId: p.id, question: q.question, at: this.now(), ...(ask ? { ask } : {}) });
    this.ended.delete(orchestratorId);
    log.info('chats', 'question relayed through the Orchestrator', { chat: chatId, data: { request: p.id, panel: remote } });
    return { question: q.question, chat: c.title, write: ask ? askText(ask) : writeText(c.title, lines), requestId: p.id };
  }

  /** This request is relayed now with the Orchestrator's panel: relayed again (the Orchestrator's own call after the
   *  app's push), it keeps the panel, so his pick there is still delivered. */
  private panelFor(orchestratorId: string, requestId: string): boolean {
    const r = this.relays.get(orchestratorId);
    return !!r?.ask && r.requestId === requestId && this.now() - r.at <= RELAY_MS;
  }

  /** A relay of this Orchestrator still waits for the user (its question or command still open): one at a time. */
  busy(orchestratorId: string): boolean {
    const r = this.relays.get(orchestratorId);
    return !!r && this.now() - r.at <= RELAY_MS && [...this.d.pending(), ...(this.d.commands?.pending() ?? [])].some(x => x.chatId === r.chatId && x.id === r.requestId);
  }

  /** This request is relayed now (by the Orchestrator or by the app). */
  holds(chatId: string, requestId: string): boolean {
    return [...this.relays.values()].some(r => r.chatId === chatId && r.requestId === requestId && this.now() - r.at <= RELAY_MS);
  }

  private armed(orchestratorId: string): void {
    const armed = this.relays.get(orchestratorId);
    if (armed && armed.command && this.now() - armed.at <= RELAY_MS && this.d.commands?.pending().some(x => x.chatId === armed.chatId && x.id === armed.requestId)) {
      const other = this.d.chats().find(x => x.id === armed.chatId)?.title ?? armed.chatId;
      throw new Error(`The user has not answered the command of «${other}» yet: one relayed question at a time. Relay this one after that answer.`);
    }
  }

  /** where the user's last own message in the Orchestrator's chat came from: his next one most likely comes from there too */
  private lastChannel(orchestratorId: string): Channel | 'pc' | null {
    let items: ChatItem[];
    try { items = this.d.items(orchestratorId); } catch { return null; }
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]!;
      if (it.kind === 'user' && !it.from) return it.via === 'phone' ? it.remote ? 'remote' : 'phone' : 'pc';
    }
    return null;
  }

  private relayCommand(orchestratorId: string, title: string, p: PendingRequest, forceRemote = false): Relayed {
    // he is on Telegram, which would show «[comando: eseguilo dal PC]» in place of this command: no question is asked
    // whose «sì» could not run it (#390)
    if (this.lastChannel(orchestratorId) === 'phone' && !commandShownWhole(p)) throw new Error(TELEGRAM_HIDES(title));
    const armed = this.relays.get(orchestratorId);
    if (armed && armed.requestId !== p.id && this.now() - armed.at <= RELAY_MS
      && [...this.d.pending(), ...(this.d.commands?.pending() ?? [])].some(x => x.chatId === armed.chatId && x.id === armed.requestId)) {
      const other = this.d.chats().find(x => x.id === armed.chatId)?.title ?? armed.chatId;
      throw new Error(`The user has not answered the question of «${other}» yet: one relayed question at a time. Relay this one after that answer.`);
    }
    const question = 'Eseguo questo comando sul tuo PC?', remote = forceRemote || this.lastChannel(orchestratorId) === 'remote' || this.panelFor(orchestratorId, p.id);
    this.relays.set(orchestratorId, { orchestratorId, chatId: p.chatId, requestId: p.id, question, at: this.now(), command: true, ...(remote ? { ask: question } : {}) });
    this.ended.delete(orchestratorId);
    log.info('chats', 'command relayed through the Orchestrator', { chat: p.chatId, data: { request: p.id, panel: remote } });
    // Remote Control: the whole command written first (his «sì» runs only what he read), the question in the panel
    const lines = commandLines(p, title);
    return { question, chat: title, write: remote ? askText(question, `${title} chiede: ${lines.slice(1).join('\n')}`) : writeText(title, lines), requestId: p.id };
  }

  /** the Orchestrator wrote the whole command to the user after relaying it (spaces folded: Markdown may rewrap it) */
  private shownWhole(orchestratorId: string, r: Relay, code: string): boolean {
    const fold = (t: string) => t.replace(/\s+/g, ' ').trim(), want = fold(code);
    if (!want) return false;
    try { return this.d.items(orchestratorId).some(i => i.kind === 'assistant' && i.at >= r.at && fold(i.text).includes(want)); } catch { return false; }
  }

  /** «sì» / «no» on a relayed command: run it on the PC or put it aside (checked again on the command as it is now) */
  private commandSaid(r: Relay, said: 'yes' | 'no' | null, orchestratorId: string, via?: Channel): boolean {
    const cmds = this.d.commands, p = cmds?.pending().find(x => x.chatId === r.chatId && x.id === r.requestId);
    if (!cmds || !p) return false;                       // run or put aside elsewhere first
    if (!said) { this.ended.set(orchestratorId, r); return false; }
    const why = this.now() - r.at > RELAY_MS ? 'l\'inoltro era scaduto (30 min)'
      // Telegram shows a command as «[comando: eseguilo dal PC]» (phone/filter.ts): a «sì» from there never runs what it
      // did not show. Reached only when the relay started while he wrote from the PC or Remote Control (relayCommand
      // refuses it up front on Telegram); Remote Control shows the reply whole and falls to the check below, as the PC
      : via === 'phone' && said === 'yes' && !commandShownWhole(p) ? 'su Telegram il comando non si vede intero, quindi il suo «sì» da lì non lo lancia: digli in una riga che lo approva dal PC (Esegui) o da Controllo remoto, senza richiedergli sì o no'
      // his «sì» runs only what he read: the Orchestrator's reply since the relay must hold the whole command (ADR 0275)
      : said === 'yes' && !this.shownWhole(orchestratorId, r, p.command?.code ?? '') ? 'non gli hai mostrato il comando intero: riscrivigli il testo di relay_question parola per parola' : '';
    if (why) { this.lost(r, said, why); return false; }
    try {
      // he read the whole command in the relayed text: his «sì» is the second click production needs (ADR 0275)
      if (said === 'yes') cmds.run(r.chatId, r.requestId, true); else cmds.dismiss(r.chatId, r.requestId);
      log.info('chats', 'relayed command decided by the user', { chat: r.chatId, data: { request: r.requestId, answer: said } });
      return true;
    } catch (e) {
      log.warn('chats', 'relayed command not run', { chat: r.chatId, cause: errText(e), hint: 'the command stays on the PC with its Esegui' });
      this.lost(r, said, `non è partito (${errText(e)})`);
      return false;
    }
  }

  /** A user's own message in the Orchestrator chat (wiring.ts taps chat:item). True = it answered a relayed question. */
  async userSaid(orchestratorId: string, text: string, via?: Channel): Promise<boolean> {
    const said = yesNoOf(text);
    const r = this.relays.get(orchestratorId);
    if (!r) {
      // a «sì»/«no» after a relay another message ended (it may have crossed the question): never lost in silence
      const e = this.ended.get(orchestratorId);
      this.ended.delete(orchestratorId);
      if (e && said && this.now() - e.at <= RELAY_MS && [...this.d.pending(), ...(this.d.commands?.pending() ?? [])].some(x => x.chatId === e.chatId && x.id === e.requestId)) {
        this.lost(e, said, 'era arrivato prima un altro messaggio, che ha chiuso l\'inoltro');
      }
      return false;
    }
    // a relay asked in the Orchestrator's panel (Remote Control) is answered there; a message typed meanwhile still is
    this.relays.delete(orchestratorId);                  // the next own message: an answer or the end of the relay
    return this.decide(orchestratorId, r, said, via);
  }

  /** An item of the Orchestrator's chat (wiring.ts taps chat:item): the result of its AskUserQuestion that carries a
   *  relayed question (Remote Control, #425) answers it with the user's pick, made in that panel on the phone or the PC.
   *  True = it answered a relayed question. */
  async toolAnswered(orchestratorId: string, item: ChatItem): Promise<boolean> {
    const r = this.relays.get(orchestratorId);
    // a panel asked after this relay, each one used once: an older answer shown again never answers a newer relay
    if (!r?.ask || item.kind !== 'tool' || item.status === 'running' || item.name !== ASK_TOOL || item.at < r.at || this.usedPanels.has(item.id)) return false;
    const fold = (t: string) => t.replace(/\s+/g, ' ').trim();
    const qs = (item.input as { questions?: { question?: unknown }[] } | null)?.questions;
    if (!Array.isArray(qs) || qs.length !== 1 || fold(String(qs[0]?.question ?? '')) !== fold(r.ask)) return false;
    this.relays.delete(orchestratorId);
    this.usedPanels.add(item.id);
    const said = item.status === 'ok' ? pickOf(item.output ?? '', String(qs[0]!.question)) : null;
    if (!said) {
      log.warn('chats', 'relayed panel answer not read', { chat: r.chatId, data: { status: item.status }, hint: 'the Orchestrator is told to relay it again' });
      this.d.notify?.(orchestratorId, `[evento app] La risposta dell'utente nel pannello non è stata letta (${item.status === 'ok' ? 'né Sì né No' : 'pannello chiuso senza risposta'}): la domanda di «${this.d.chats().find(c => c.id === r.chatId)?.title ?? r.chatId}» è ancora aperta. Inoltrala di nuovo con relay_question.`);
      return false;
    }
    return this.decide(orchestratorId, r, said, 'remote');
  }

  /** his «sì», «no» or other words (null) for a relay taken off the list: delivered, put aside or told */
  private async decide(orchestratorId: string, r: Relay, said: 'yes' | 'no' | null, via?: Channel): Promise<boolean> {
    if (r.command) return this.commandSaid(r, said, orchestratorId, via);
    const p = this.d.pending().find(x => x.chatId === r.chatId && x.id === r.requestId);
    if (!p) return false;                                // answered elsewhere first: nothing waits for this word
    if (!said) { this.ended.set(orchestratorId, r); return false; }   // something else: the Orchestrator reads it
    const option = p.questions?.[0]?.options.find(o => yesNoOf(o.label) === said);
    const why = this.now() - r.at > RELAY_MS ? 'l\'inoltro era scaduto (30 min)'
      : !option || p.questions?.[0]?.question !== r.question ? 'la domanda è cambiata' : '';
    if (!why) {
      try {
        await this.d.answer(r.chatId, r.requestId, { kind: 'question', answers: { [r.question]: option!.label } }, via ? 'phone' : 'pc');
        log.info('chats', 'relayed question answered by the user', { chat: r.chatId, data: { request: r.requestId, answer: said } });
        return true;
      } catch (e) {
        log.warn('chats', 'relayed answer not delivered', { chat: r.chatId, cause: errText(e), hint: 'the question stays in its panel on the PC' });
        this.lost(r, said, 'la consegna alla chat non è riuscita');
        return false;
      }
    }
    this.lost(r, said, why);
    return false;
  }

  private lost(r: Relay, said: 'yes' | 'no', why: string): void {
    const title = this.d.chats().find(c => c.id === r.chatId)?.title ?? r.chatId;
    log.info('chats', 'relayed answer not delivered', { chat: r.chatId, data: { why } });
    this.d.notify?.(r.orchestratorId, `[evento app] La risposta «${said === 'yes' ? 'sì' : 'no'}» dell'utente NON è arrivata a «${title}»: ${why}. La domanda è ancora aperta: inoltrala di nuovo con relay_question o di' all'utente che aspetta sul PC.`);
  }

  /** relay_question on the Orchestrator's own endpoint (tool-visibility.ts: shown to it only; the caller is the token's chat) */
  tool(): McpTool {
    return {
      name: 'relay_question',
      description: 'Bring a work chat\'s open Sì/No question to the user through THIS conversation (Remote Control, phone, PC): the app returns its exact text; write it to the user as told (from Remote Control: in your own AskUserQuestion with Sì and No, which shows him buttons; the app delivers his pick). Their next message that is only «sì» or «no» answers it (the app delivers it). A command the chat left is relayed first, as «Eseguo sul PC?», whole: his «sì» runs it on the PC (production, databases and Azure too: he read it). Your own command block waiting for Esegui (a PC button) is relayed the same way: pass your own chatId. While he writes from Telegram a command it cannot show whole is refused: say what the refusal tells you. A permission is never relayed: answer it with app_resolve_question.',
      inputSchema: { type: 'object', required: ['chatId'], additionalProperties: false, properties: { chatId: { type: 'string', description: 'the work chat that waits (app_pending)' } } },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      run: (a, ctx) => JSON.stringify(this.relay(callerOf(ctx.params), String(a.chatId ?? ''))),
    };
  }

  /** what is relayed now (tests, diagnostics) */
  current(orchestratorId: string): Relay | undefined { return this.relays.get(orchestratorId); }
}
