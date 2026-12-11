// The always-visible input of every tile: Enter sends, Shift+Enter is a new line; while the chat is busy or waiting
// on a request the message is queued (shown as chips) and sent when the chat goes idle. Each chip has "Invia subito"
// (interrupts the turn and sends that message first, the others follow in their order: store.sendQueuedNow) and ✕;
// Enter again on an empty input does "Invia subito" on the last queued message (the user, 2026-10-12: "l'invia subito
// deve essere con il doppio invio").
// Screenshots: Ctrl+V or drag them onto the input; they show as previews above it (✕ removes, click enlarges) and go
// with the message (also queued ones), up to IMAGE_MAX_COUNT; a paste with no image item asks main for the clipboard's
// image (lib/images.ts pasteKind). Drafts and their images survive view switches and
// remounts (kept per chat in memory); setDraft puts a ready text in a chat's input from elsewhere (a brain page's
// "Discuti"), with a callback when the user sends it. quoteInDraft adds a text the user selected on screen and
// right-clicked, as quote lines (ADR 0300). "/" at the start opens the chat's commands and skills (ADR 0018:
// ↑↓ choose, Tab or Invio completes "/<name> ", Esc closes; lib/slash.ts), read from main ('chat:commands') when the
// list opens. An Orchestrator's input also has «Fast» and «Plan» (ADR 0034, 0296): ticked, the message goes with the
// line that asks for a quick answer of its own without delegating, or for a Strategist's plan (shared/newchat.ts); one
// at a time. Fast stays on after a send, a chat switch and a restart until the user turns it off, and the field shows
// it; Plan resets after a send (lib/send-mode.ts, ADR 0382). While a row's card is open in its column, the Orchestrator's field is that
// row's answer box (lib/field-answer.ts, ADR 0329): a line over it says whom the words go to.
// The inline suggestion (issue #167, ADR 0118): grey text after the caret, from local sources first (past prompts,
// "/" commands, roles, skills, chat titles, the chat's files: lib/composer-suggest.ts, zero tokens; the model part was
// removed, ADR 0201). Tab accepts it, Esc hides it, any other key goes on as usual; with no suggestion Tab moves the focus as always.
// The Orchestrator's input has the mic instead of the «Invio» hint (voice mode, ADR 0152: components/
// VoiceControls.tsx, lib/voice.ts; owner 2026-10-24: «togli la label invio … per fare spazio al microfono»).
// Used by ChatTile and OrchestratorTile (also the Orchestrator docked with Ctrl+R).
import { t as auditText } from '../i18n';
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { ROLE_DEFAULTS, ROLE_IDS } from '@shared/roles';
import { continueCached, filesOf, localSuggestion, promptsOf, rememberPrompt, savedPrompts, type LocalSources } from '../lib/composer-suggest';
import { SEND_MODES, splitMode, withMode, type SendMode } from '@shared/newchat';
import { afterSend, readFast, startMode, toggleMode, writeFast, type ModeState } from '../lib/send-mode';
import { IMAGES_MAX_TOTAL, type ChatCommand, type ChatSummary, type ImageAttachment } from '@shared/contract';
import { applyCommand, filterCommands, slashQuery } from '../lib/slash';
import { fullSrc, imageFiles, pasteKind, roomFor, toAttachment } from '../lib/images';
import { isBusy, type QueuedMsg } from '../store/state';
import { answer, app, onChatRemoved, planDecide, send, sendQueuedNow, unqueue, useApp } from '../store/store';
import { answerableInWords } from '@shared/answer-in-words';
import { setOpenCard, toast, ui } from '../store/ui';
import { reqKey } from '../actions';
import { fieldRoute, type FieldCard } from '../lib/field-answer';
import { asksToExplain } from '@shared/ask-once';
import { planAskOf, planWaits } from '../lib/plan-ask';
import { IconBolt, IconBranch, IconSend, IconSpinner, IconX } from './Icons';
import { ImageStrip } from './ImageStrip';
import { Kbd } from './ui';
import { t } from '../i18n';
import {validateRecoveryRaster} from '../lib/recovery-raster';
import {updateIsFrozen} from '../lib/update-barrier';
import { draftWithQuote } from '../lib/quote';
import { reviewedContextDraft, withReviewedContext } from '../lib/reviewed-context';
import { ReviewedContextPreview } from './ReviewedContextPreview';
import { MicButton, VoiceBar } from './VoiceControls';
import { onDictated, useVoice, type VoiceTarget } from '../lib/voice';

// per chat, outside the component: a draft, its images and the screenshots still being read outlive a remount (the
// Orchestrator moving to the dock) and never follow the input to another chat
// After restart recovery, keep its private durable draft copy current to prevent replaying sent text.
class CheckpointMap<K,V> extends Map<K,V>{override set(key:K,value:V){super.set(key,value);scheduleChatRecovery();return this;}override delete(key:K){const result=super.delete(key);scheduleChatRecovery();return result;}override clear(){super.clear();scheduleChatRecovery();}}
let recoveredDrafts=false,draftStorageProblem=false;
const drafts = new CheckpointMap<string, string>();
/** per chat: a quoted message excerpt shown as a native reply chip above the input, prepended on send */
const pendingReplies = new Map<string, string>();
/** per chat: what to run when the draft set by setDraft is sent, and a piece of it that must still be in the message */
const onSentHooks = new Map<string, { fn: () => void; sig: string }>();
const draftSubs = new Set<(chatId: string, quiet?: boolean) => void>(); // quiet: the text changes, the focus stays where it is
const freshDrafts = new Set<string>(); // set from elsewhere, not yet shown: the input takes the focus with the caret at the end
// per chat: the opening of a card (ui.qwin.cardSeq) under which the text now in the input was begun, by typing or
// dictating into an empty field; null when it was begun with no card open or put there by another page (a draft, a
// quote). Only a text begun under the card as it is open now is that card's answer (lib/field-answer.ts): one written
// before the card opened, continued after he closed it (also if it opens again), or a draft from elsewhere, stays the
// chat's own message. A string: the key of the card a refused answer was for, back in the field untouched: it is still
// that row's answer while that card is open
const begunUnder = new Map<string, number | string | null>();
const modeOn = new CheckpointMap<string, SendMode>(); // the Orchestrators with Plan ticked for the next message (kept across a remount, like the draft); Fast lives in lib/send-mode.ts
const localStore = (): Storage | null => (typeof localStorage === 'undefined' ? null : localStorage);

/** Put `text` in the chat's input, not sent; what the user was already writing there stays above it. `onSent` runs
 *  once when a message that still contains the text's first line is sent or queued (an emptied input forgets it). */
export function setDraft(chatId: string, text: string, onSent?: () => void): void {
  if(updateIsFrozen())return;
  const old = (drafts.get(chatId) ?? '').trim();
  drafts.set(chatId, old && !old.includes(text.trim()) ? `${old}\n\n${text}` : text);
  const sig = (text.trim().split('\n')[0] ?? '').slice(0, 60);
  if (onSent) onSentHooks.set(chatId, { fn: onSent, sig }); else onSentHooks.delete(chatId);
  freshDrafts.add(chatId);
  begunUnder.set(chatId, null);
  for (const fn of draftSubs) fn(chatId);
}
/** A text selected on screen and right-clicked (ADR 0300, lib/quote.ts): it goes at the end of the chat's input as
 *  «> » lines, with an empty line under it for the answer; nothing is sent. `quiet`: the input does not take the
 *  focus (it is under a dialog). False when nothing was added. */
export function quoteInDraft(chatId: string, selected: string, quiet = false): boolean {
  if (updateIsFrozen()) return false;
  const old = drafts.get(chatId) ?? '', next = draftWithQuote(old, selected);
  if (next === old) return false;
  drafts.set(chatId, next);
  begunUnder.set(chatId, null);
  if (!quiet) freshDrafts.add(chatId);
  for (const fn of draftSubs) fn(chatId, quiet);
  return true;
}
/** Reply to a specific message: shows a clean removable quote preview chip above the composer and focuses it. */
export function replyToMessage(chatId: string, excerpt: string): void {
  if (updateIsFrozen()) return;
  const clean = excerpt.replace(/\s+/g, ' ').trim().slice(0, 180);
  if (!clean) return;
  pendingReplies.set(chatId, clean);
  begunUnder.set(chatId, null);
  freshDrafts.add(chatId);
  changed();
  for (const fn of draftSubs) fn(chatId);
}
/** Dictation (lib/voice.ts, the mic button): the words go at the end of the input, nothing is sent. */
onDictated((chatId, text) => {
  if (updateIsFrozen()) return;
  const old = drafts.get(chatId) ?? '';
  if (!old.trim()) begunUnder.set(chatId, ui.get().qwin.card ? ui.get().qwin.cardSeq ?? 0 : null);
  drafts.set(chatId, !old.trim() ? text : /\s$/.test(old) ? `${old}${text}` : `${old} ${text}`);
  freshDrafts.add(chatId);
  for (const fn of draftSubs) fn(chatId);
});
const draftImages = new CheckpointMap<string, ImageAttachment[]>();
const readingN = new Map<string, number>();
const watchers = new Set<() => void>();
const changed = () => { for (const w of watchers) w(); };
const bumpReading = (chatId: string, d: number) => {
  const n = (readingN.get(chatId) ?? 0) + d;
  if (n > 0) readingN.set(chatId, n); else readingN.delete(chatId);
  changed();
};
const EMPTY: readonly QueuedMsg[] = [];
/** per chat: when the app was last asked to start its engine while the user types (at most once a minute) */
const prewarmAt = new Map<string, number>();
/** The user writes in a chat whose engine may have been released for idleness: main starts it now (no message, no
 *  tokens), so its start-up runs during the typing (ChatManager.prewarm). */
function prewarm(chatId: string): void {
  const now = Date.now();
  if (now - (prewarmAt.get(chatId) ?? 0) < 60_000) return;
  prewarmAt.set(chatId, now);
  void window.sb.invoke('chat:prewarm', { chatId }).catch(() => { /* it starts with the message, as before */ });
}
/** per chat: its "/" commands and when they were read (read again after 30 s: the engine may have reported its own) */
const commandCache = new Map<string, { at: number; list: ChatCommand[] }>();
function loadCommands(chatId: string, done: (list: ChatCommand[]) => void): void {
  const c = commandCache.get(chatId);
  if (c) done(c.list);
  if (c && Date.now() - c.at < 30_000) return;
  void window.sb.invoke('chat:commands', { chatId }).then(list => { commandCache.set(chatId, { at: Date.now(), list }); done(list); }, () => { /* no list: the menu stays closed */ });
}

// a chat that left the app for good takes its draft, images, hooks and caches with it (a draft lives as long as its chat)
onChatRemoved(chatId => {
  for (const m of [drafts, draftImages, modeOn] as Map<string, unknown>[]) if (m.has(chatId)) m.delete(chatId);
  pendingReplies.delete(chatId);
  onSentHooks.delete(chatId); freshDrafts.delete(chatId); begunUnder.delete(chatId); prewarmAt.delete(chatId); commandCache.delete(chatId);
  if (readingN.delete(chatId)) changed();
});

/** The "/" list above the input: the commands matching the typed word; a click picks one. */
function SlashMenu({ items, sel, onPick, testid }: { items: ChatCommand[]; sel: number; onPick: (c: ChatCommand) => void; testid: string }) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { list.current?.querySelector<HTMLElement>('.slash-item.on')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  return (
    <div className="slash-menu" data-testid={`${testid}-slash`} onMouseDown={e => e.preventDefault()}>
      <ul ref={list} role="listbox" aria-label={t('chat.input.slashMenu')} id={`${testid}-slash-list`}>
        {items.map((c, i) => (
          <li key={c.name} id={`${testid}-slash-o${i}`} role="option" aria-selected={i === sel} className={`slash-item ${i === sel ? 'on' : ''}`} onClick={() => onPick(c)} data-testid={`${testid}-slash-${c.name}`}>
            <b>/{c.name}{c.hint && <i>{c.hint}</i>}{c.skill && <em>skill</em>}</b>
            <span title={c.description}>{c.description}</span>
          </li>
        ))}
      </ul>
      <div className="slash-foot">{t('chat.input.slashHelp')}</div>
    </div>
  );
}
const NO_IMAGES: readonly ImageAttachment[] = [];
const ROLE_NAMES = ROLE_IDS.map(id => ROLE_DEFAULTS[id].name);
/** the user's past prompts of the chats on screen, computed once per items snapshot (not at every key) */
const promptCache = new WeakMap<object, string[]>();
const promptsNow = (items: Parameters<typeof promptsOf>[0]): string[] => {
  let p = promptCache.get(items);
  if (!p) { p = promptsOf(items); promptCache.set(items, p); }
  return p;
};
type Ghost = { forText: string; suffix: string };
/** Text or images not sent, also for a chat whose input is not on screen (the auto-close keeps it open). */
export const hasDraft = (chatId: string): boolean =>
  !!drafts.get(chatId)?.trim() || !!draftImages.get(chatId)?.length || (readingN.get(chatId) ?? 0) > 0;

export interface ChatInputHandle { focus(): void }
/** voice: the input has the mic (the Orchestrator's only, ADR 0152) and no «Invio» hint */
type Props = { chat: ChatSummary; orchestrator?: boolean; testid: string; voice?: VoiceTarget };

// keyed by chat: a view that swaps the chat in place (focus mode) gets a fresh input, never the other chat's draft
export const ChatInput = forwardRef<ChatInputHandle, Props>(function ChatInput(props, handle) {
  return <ChatInputFor key={props.chat.id} {...props} ref={handle} />;
});

const ChatInputFor = forwardRef<ChatInputHandle, Props>(function ChatInputFor({ chat, orchestrator, testid, voice }, handle) {
  const voiceOn = useVoice(v => !!voice && v.phase !== 'off' && v.target === voice);
  const [text, setText] = useState(() => drafts.get(chat.id) ?? '');
  const context = reviewedContextDraft(text), visibleText = context?.message ?? text;
  // Fast is the user's setting, kept across sends, chats and restarts; Plan is this chat's next message only (ADR 0382)
  const [modes, setModesState] = useState<ModeState>(() => (orchestrator ? startMode(readFast(localStore()), modeOn.get(chat.id)) : { mode: null, fast: false }));
  const mode = modes.mode;
  const setModes = (s: ModeState) => {
    if (s.mode === 'plan') modeOn.set(chat.id, 'plan'); else modeOn.delete(chat.id);
    if (s.fast !== modes.fast) writeFast(localStore(), s.fast);
    setModesState(s);
  };
  const [, rerender] = useState(0);
  useEffect(() => {
    const w = () => rerender(n => n + 1);
    watchers.add(w);
    return () => { watchers.delete(w); };
  }, []);
  const images = draftImages.get(chat.id) ?? NO_IMAGES;
  const reading = readingN.get(chat.id) ?? 0;
  const [dragging, setDragging] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  // "/" list: the caret (the list shows only while it is in the first word), the commands, the choice, Esc for this word
  const [caret, setCaret] = useState(0);
  const [cmds, setCmds] = useState<ChatCommand[] | null>(null);
  const [sel, setSel] = useState(0);
  const [slashOff, setSlashOff] = useState<string | null>(null);
  const query = slashQuery(visibleText, caret);
  const matches = query !== null && cmds && query !== slashOff ? filterCommands(cmds, query) : [];
  const slashOpen = matches.length > 0;
  const slashing = query !== null;
  useEffect(() => { if (slashing) loadCommands(chat.id, setCmds); }, [slashing, chat.id]);
  const [chose, setChose] = useState(false); // the arrows moved the choice
  useEffect(() => { setSel(0); setChose(false); }, [query]);
  const pick = (c: ChatCommand) => {
    const r = applyCommand(visibleText, c.name), next = withReviewedContext(r.text, context);
    setText(next);
    drafts.set(chat.id, next);
    setCaret(r.caret);
    requestAnimationFrame(() => { const el = ta.current; if (el) { el.focus(); el.setSelectionRange(r.caret, r.caret); } });
  };
  // the inline suggestion (ADR 0118): what it is for, whether Esc hid it for this text, whether the input has the focus
  const suggestOn = useApp(s => s.settings?.suggestOn !== false);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [ghostOff, setGhostOff] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const history = useRef<string[] | null>(null);
  const sourcesNow = (): LocalSources => {
    const st = app.get();
    history.current ??= savedPrompts();
    return {
      commands: cmds ?? [], roles: ROLE_NAMES, files: filesOf(st.items[chat.id]),
      chats: Object.values(st.chats).map(c => c.title).filter(Boolean),
      history: [...new Set([...history.current, ...promptsNow(st.items)])],
    };
  };
  /** after the text or the caret changed: a local suggestion, debounced 100ms so fast typing stays silky */
  const ghostTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearGhostTimer = () => { if (ghostTimer.current !== null) { clearTimeout(ghostTimer.current); ghostTimer.current = null; } };
  useEffect(() => () => clearGhostTimer(), []);
  const refreshGhost = (v: string, c: number) => {
    clearGhostTimer();
    if (!suggestOn || !v.trim() || c !== v.length) { setGhost(null); return; }
    ghostTimer.current = setTimeout(() => {
      ghostTimer.current = null;
      const local = localSuggestion(v, c, sourcesNow());
      setGhost(local ? { forText: v, suffix: local } : null);
    }, 100);
  };
  const ghostText = ghost && suggestOn && focused && !slashOpen && caret === visibleText.length && ghostOff !== visibleText
    ? continueCached(ghost.forText, ghost.suffix, visibleText) : null;
  const acceptGhost = (suffix: string) => {
    const v = visibleText + suffix, next = withReviewedContext(v, context);
    setText(next);
    drafts.set(chat.id, next);
    setCaret(v.length);
    refreshGhost(v, v.length);
    caretAfter.current = v.length;
  };
  // the caret after an accepted suggestion, placed right after the render (before the next key: fast typing goes on there)
  const caretAfter = useRef<number | null>(null);
  const mirror = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ta.current;
    if (el && caretAfter.current !== null) { el.setSelectionRange(caretAfter.current, caretAfter.current); el.scrollTop = el.scrollHeight; caretAfter.current = null; }
    if (mirror.current && el) mirror.current.scrollTop = el.scrollTop;
  });
  const queued = useApp(s => s.queued[chat.id] ?? EMPTY);
  // the message being sent now (first in the queue while the turn is interrupted: a spinner on its chip) and whether
  // the stop is still on its way (the other buttons wait for it). The engine may first finish messages it already
  // held (an agent's app_send_to_chat): meanwhile the chip can still be removed and another one sent now.
  const [pushing, setPushing] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  // done once it left the queue; also when the chat stopped without sending it (error, closed, idle with it still
  // queued): the button comes back instead of a spinner forever
  const settled = chat.state === 'error' || chat.state === 'closed' || chat.state === 'idle';
  useEffect(() => { if (pushing !== null && (queued[0]?.id !== pushing || settled)) setPushing(null); }, [queued, pushing, settled]);
  useImperativeHandle(handle, () => ({ focus: () => ta.current?.focus() }), []);
  useEffect(() => {
    const fn = (id: string, quiet?: boolean) => {
      if (id !== chat.id) return;
      const t = drafts.get(id) ?? '';
      setText(t);
      if (quiet) return;
      freshDrafts.delete(id);
      requestAnimationFrame(() => { const el = ta.current; if (el) { el.focus(); el.setSelectionRange(t.length, t.length); el.scrollTop = el.scrollHeight; } });
    };
    draftSubs.add(fn);
    if (freshDrafts.has(chat.id)) fn(chat.id); // mounted by the same action (the Orchestrator docked to show the draft)
    return () => { draftSubs.delete(fn); };
  }, [chat.id]);
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [text]);
  useEffect(() => {
    const el = ta.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // its width changes without its text (a strip opening, the agent window's divider, ADR 0287): the lines wrap anew
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth !== width) {
        width = el.clientWidth;
        el.style.height = '0px';
        el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const setImages = (next: (cur: readonly ImageAttachment[]) => ImageAttachment[]) => {
    const v = next(draftImages.get(chat.id) ?? NO_IMAGES);
    if (v.length) draftImages.set(chat.id, v); else draftImages.delete(chat.id);
    changed();
  };
  // its own open question (the Orchestrator's included): what the user writes here is its answer (ADR 0274)
  const ownAsk = useApp(s => s.pending.find(p => p.chatId === chat.id && answerableInWords(p)));
  // the row whose card is open in the Orchestrator's column: this field is its answer box (lib/field-answer.ts)
  const cardKey = ui.use(s => (orchestrator ? s.qwin.card ?? null : null));
  const cardReq = useApp(s => (cardKey ? s.pending.find(p => reqKey(p) === cardKey && answerableInWords(p)) : undefined));
  const cardPlan = useApp(s => { const a = cardKey ? planAskOf(cardKey) : null; return a && planWaits(s.chats[a.chatId]) && s.chats[a.chatId]!.plan!.at === a.at ? cardKey : null; });
  const planOf = cardPlan ? planAskOf(cardPlan) : null;
  const card: FieldCard | null = cardReq ? { kind: 'question', req: cardReq } : planOf ? { kind: 'plan', chatId: planOf.chatId, at: planOf.at } : null;
  // another chat's row (the Orchestrator's own question is `ownAsk`): whose it is, shown over the field
  const cardChat = card && (card.kind === 'plan' || card.req.chatId !== chat.id) ? (card.kind === 'plan' ? card.chatId : card.req.chatId) : null;
  const cardName = useApp(s => (cardChat ? s.chats[cardChat]?.agent?.name || s.chats[cardChat]?.title || 'Chat' : null));
  const busy = isBusy(chat) || chat.state === 'waiting' || chat.pending > 0;
  const enterNow = queued.length > 0 && !text.trim() && !images.length; // Enter = "Invia subito" on the last queued
  // what is in the field was begun under this card (or the field is empty): the line over the field, the placeholder
  // and the send button say that it goes to the row; a mode, an image or a text begun elsewhere make it a message
  const cardSeq = ui.use(s => (orchestrator ? s.qwin.cardSeq ?? 0 : 0));
  // a refused answer back in the field under its card: from here on it follows this opening, like a typed text
  useEffect(() => { if (cardKey && begunUnder.get(chat.id) === cardKey) begunUnder.set(chat.id, cardSeq); }, [cardKey, cardSeq, chat.id, text]);
  const begun = begunUnder.get(chat.id), begunHere = !!cardKey && (begun === cardSeq || begun === cardKey);
  // the line over the field is the route: shown exactly when Enter sends the text to the row (not for a «/» command
  // or a request to explain, which stay the Orchestrator's)
  const replyExcerpt = pendingReplies.get(chat.id) ?? null;
  const clearReply = () => { if (pendingReplies.delete(chat.id)) changed(); };
  const typed = text.trim();
  // Fast stays on as a setting (ADR 0382): it never turns an answer to the open card into a message; Plan, ticked for this
  // message, still does
  const toCard = !!cardName && mode !== 'plan' && !replyExcerpt && !images.length && reading === 0 && !context && (!typed || (begunHere && !typed.startsWith('/') && !asksToExplain(typed)));
  const placeholder = toCard ? t('chat.input.placeholderAnswerTo', { name: cardName! }) : ownAsk && !orchestrator ? t('chat.input.placeholderAnswer') : enterNow ? t('chat.input.placeholderEnter') : voiceOn ? t('voice.placeholder') : orchestrator && mode ? t(mode === 'fast' ? 'chat.input.placeholderFast' : 'chat.input.placeholderPlan') : orchestrator ? t('chat.input.placeholderOrchestrator') : chat.pending > 0 ? t('chat.input.placeholderPending') : busy ? t('chat.input.placeholderBusy') : chat.state === 'closed' ? t('chat.input.placeholderClosed') : t('chat.input.placeholderDefault');
  const ready = (text.trim() !== '' || images.length > 0) && reading === 0;
  const submit = (picked = mode) => {
    if(updateIsFrozen())return;
    if (reading) return; // a screenshot is still being read: it goes with this message, so wait for it
    // Fast left on goes with words only: a screenshot alone goes as a plain message
    const as = picked === 'fast' && !text.trim() ? null : picked;
    if (as && !text.trim()) { toast(t('chat.input.emptyMode'), 'info'); return; } // a mode needs a request in words
    // the chat asks, or a row's card is open over the Orchestrator's field: his words answer it and its row goes (an
    // image goes as a message, as always; a question about another chat's row goes to the Orchestrator, which explains)
    const route = fieldRoute(text, { chatId: chat.id, card, own: ownAsk, plain: as !== 'plan' && !replyExcerpt && !images.length, drafted: !begunHere || !!context });
    // written under the open card, yet a message: he asks about the question, and the Orchestrator explains (told after the send)
    const asked = begunHere && !route && as !== 'plan' && !replyExcerpt && !images.length && !context && !typed.startsWith('/') ? cardName : null;
    if (route) {
      // delivered to another chat's row: a toast says to whom. Refused (a newer proposal, an engine down): his words
      // come back in the field and in its draft, before whatever he wrote meanwhile
      const words = text, to = cardName && (route.to === 'plan' || route.req.chatId !== chat.id) ? cardName : null, id = chat.id;
      const forCard = to ? cardKey : null;
      const back = (ok: boolean) => {
        if (ok) { if (to) toast(t('chat.input.answeredTo', { name: to }), 'info'); return; }
        const now = drafts.get(id) ?? '', next = now.trim() ? `${words}\n${now}` : words;
        drafts.set(id, next);
        begunUnder.set(id, now.trim() ? null : forCard); // untouched, it is still that card's answer (the row may come back)
        for (const fn of draftSubs) fn(id, true);
      };
      if (route.to === 'plan') void planDecide(route.chatId, route.decision, route.at, route.text).then(back);
      else void answer(route.req, route.answer).then(back);
      rememberPrompt(text);
      history.current = null;
      setGhost(null);
      setText('');
      drafts.delete(chat.id);
      begunUnder.delete(chat.id);
      return;
    }
    if (!text.trim() && !images.length) return;
    const outgoing = replyExcerpt ? `> ${replyExcerpt}\n\n${text}` : text;
    const r = send(chat.id, as && orchestrator ? withMode(as, outgoing) : outgoing, images);
    if (r === 'empty') return;
    if (orchestrator) setModes(afterSend(modes));
    if (replyExcerpt) clearReply();
    rememberPrompt(text);
    history.current = null;
    setGhost(null);
    setText('');
    drafts.delete(chat.id);
    begunUnder.delete(chat.id);
    if (asked) { setOpenCard(null); toast(t('chat.input.askedOrchestrator', { name: asked }), 'info'); }
    const hook = onSentHooks.get(chat.id);
    onSentHooks.delete(chat.id);
    if (hook && text.includes(hook.sig)) hook.fn(); // another message written over the draft: not the draft
    setImages(() => []);
  };
  /** Reads the image files of a paste or a drop; returns false when there were none (a text paste goes on as usual). */
  const addFiles = (files: File[]): boolean => {
    if (!files.length) return false;
    const room = roomFor((draftImages.get(chat.id)?.length ?? 0) + (readingN.get(chat.id) ?? 0));
    if (room === 0) { toast(t('chat.input.maxImages'), 'info'); return true; }
    const take = files.slice(0, room);
    if (files.length > room) toast(t('chat.input.partialImages', { room, total: files.length }), 'info');
    const chatId = chat.id;
    bumpReading(chatId, take.length);
    for (const f of take) {
      void toAttachment(f)
        .then(im => {
          // into this chat's draft, whichever input shows it now (or none: the image waits there)
          const cur = draftImages.get(chatId) ?? NO_IMAGES;
          const weight = [...cur, im].reduce((n, x) => n + (x.data.length * 3) / 4, 0);
          if (weight > IMAGES_MAX_TOTAL) { toast(t('chat.input.imagesTooHeavy', { max: IMAGES_MAX_TOTAL / 1e6 }), 'info'); return; }
          draftImages.set(chatId, [...cur, im]);
        })
        .catch((e: unknown) => toast(t('chat.input.imageFailed', { error: e instanceof Error ? e.message : String(e) }), 'err'))
        .finally(() => bumpReading(chatId, -1));
    }
    return true;
  };
  // text wins; a paste with no image item (a fresh Win+Shift+S screenshot) asks main for the clipboard's image
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const p = pasteKind(e.clipboardData);
    if (p.kind === 'text') return;
    e.preventDefault();
    if (p.kind === 'files') { addFiles(p.files); return; }
    const chatId = chat.id;
    bumpReading(chatId, 1);
    void window.sb.invoke('clipboard:image', { seen: p.seen }).then(
      im => {
        bumpReading(chatId, -1);
        if (!im) { toast(t('chat.input.clipboardNoImage'), 'info'); return; }
        addFiles([new File([im.bytes as Uint8Array<ArrayBuffer>], 'immagine', { type: im.mimeType })]);
      },
      () => { bumpReading(chatId, -1); toast(t('chat.input.clipboardUnreadable'), 'err'); },
    );
  };
  const hasImages = (e: DragEvent) => [...e.dataTransfer.items].some(i => i.kind === 'file' && i.type.startsWith('image/'));
  const onDragOver = (e: DragEvent<HTMLDivElement>) => { if (!hasImages(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDragging(true); };
  const onDrop = (e: DragEvent<HTMLDivElement>) => { setDragging(false); if (addFiles(imageFiles(e.dataTransfer))) { e.preventDefault(); ta.current?.focus(); } };
  const sendNow = (id: string) => {
    if (stopping || !queued.some(q => q.id === id)) return;
    setPushing(id);
    setStopping(true);
    void sendQueuedNow(chat.id, id).then(r => { setStopping(false); if (r !== 'interrupting') setPushing(null); });
  };
  /** Enter on an empty input with messages in the queue: the last one goes now (true = handled) */
  const emptyEnter = (): boolean => {
    if (text.trim() || images.length || reading || !queued.length) return false;
    const last = queued[queued.length - 1]!;
    if (pushing !== last.id) sendNow(last.id);
    return true;
  };
  return (
    <div className={`composer ${orchestrator ? 'composer-orchestrator' : ''}`}>
      {queued.length > 0 && (
        <div className="queued" aria-label={t('chat.input.queuedLabel')}>
          {queued.map((q, i) => {
            const going = pushing === q.id && i === 0;
            const nc = splitMode(q.text);
            const label = (nc.mode ? t('chat.input.queuedModeLabel', { mode: t(`chat.mode.${nc.mode}`), text: nc.text }) : q.text) || t('chat.input.queuedImagesWord', { n: q.images?.length ?? 1 });
            return (
              <span className={`queued-chip ${going ? 'is-going' : ''}`} key={q.id} data-testid={`${testid}-queued-${i}`} title={label}>
                <span className="queued-k">{going ? <><IconSpinner size={10} /> {t('chat.input.queuedSending')}</> : queued.length > 1 ? t('chat.input.queuedPosition', { n: i + 1 }) : t('chat.input.queuedInQueue')}</span>
                {q.images?.length ? <span className="queued-img" data-tip={t('chat.input.queuedImages', { n: q.images.length })}>{q.images[0]?.thumb && <img src={q.images[0].thumb} alt="" />}{q.images.length > 1 && <b>{q.images.length}</b>}</span> : null}
                <span className="queued-t">{label}</span>
                {!going && (
                  <button
                    type="button" className="queued-now" onClick={() => sendNow(q.id)} disabled={stopping}
                    aria-label={t('chat.input.sendNowLabel')} data-tip={t('chat.input.sendNowTip')} data-testid={`${testid}-sendnow-${i}`}
                  ><IconBolt size={11} /><span>{t('chat.input.sendNowButton')}</span></button>
                )}
                <button type="button" className="queued-x" aria-label={t('chat.input.unqueueLabel')} onClick={() => unqueue(chat.id, q.id)} data-testid={`${testid}-unqueue-${i}`}><IconX size={11} /></button>
              </span>
            );
          })}
        </div>
      )}
      {replyExcerpt && (
        <div className="composer-reply" data-testid={`${testid}-reply-chip`}>
          <span className="composer-reply-text" title={replyExcerpt}><b>↩ {t('chat.reply.to')}:</b> «{replyExcerpt}»</span>
          <button type="button" className="composer-reply-clear" onClick={() => { clearReply(); ta.current?.focus(); }}
            aria-label={t('chat.reply.clear')} data-testid={`${testid}-reply-clear`}><IconX size={12} /></button>
        </div>
      )}
      <div className={`composer-box ${dragging ? 'is-drop' : ''} ${voiceOn ? 'is-voice' : ''} ${orchestrator && mode === 'fast' ? 'is-fast' : ''}`} data-fast={orchestrator && mode === 'fast' ? 'on' : undefined} onDragOver={onDragOver} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
        {toCard && <div className="composer-to" data-testid={`${testid}-answers`}>{t('chat.input.answersTo', { name: cardName })}</div>}
        {context && <ReviewedContextPreview context={context} onRemove={() => { setText(context.message); drafts.set(chat.id, context.message); onSentHooks.delete(chat.id); if (!context.message.trim()) begunUnder.delete(chat.id); ta.current?.focus(); }}/>}
        {(images.length > 0 || reading > 0) && (
          <div className="composer-images">
            <ImageStrip images={images.map(im => ({ thumb: im.thumb ?? fullSrc(im), full: fullSrc(im) }))} onRemove={i => setImages(cur => cur.filter((_, k) => k !== i))} testid={`${testid}-images`} />
            {reading > 0 && <span className="img-reading" aria-live="polite">{t('chat.input.readingImage', { n: reading })}</span>}
          </div>
        )}
        <div className="composer-row">
          {slashOpen && <SlashMenu items={matches} sel={Math.min(sel, matches.length - 1)} onPick={pick} testid={testid} />}
          <div className="composer-field">
          {ghostText && (
            <div ref={mirror} className="composer-ghost" aria-hidden="true"><span className="composer-ghost-typed">{visibleText}</span><span className="composer-ghost-text" data-testid={`${testid}-ghost`}>{ghostText}</span></div>
          )}
          <textarea
            ref={ta} rows={1} value={visibleText} placeholder={placeholder} aria-label={orchestrator ? t('chat.input.messageToOrchestrator') : t('chat.input.messageToChat', { title: chat.title })} data-testid={testid} spellCheck={false}
            aria-expanded={slashOpen} aria-controls={slashOpen ? `${testid}-slash-list` : undefined} aria-autocomplete={ghostText ? 'both' : 'list'}
            aria-describedby={ghostText ? `${testid}-ghost-hint` : undefined}
            onFocus={() => { setFocused(true); if (suggestOn && !cmds) loadCommands(chat.id, setCmds); }} onBlur={() => setFocused(false)}
            onScroll={e => { if (mirror.current) mirror.current.scrollTop = e.currentTarget.scrollTop; }}
            aria-activedescendant={slashOpen ? `${testid}-slash-o${Math.min(sel, matches.length - 1)}` : undefined}
            onChange={e => { const next = withReviewedContext(e.target.value, context); setText(next); setCaret(e.target.selectionStart); drafts.set(chat.id, next); if (!next.trim()) { onSentHooks.delete(chat.id); begunUnder.delete(chat.id); } else { if (!text.trim()) begunUnder.set(chat.id, cardKey ? cardSeq : null); prewarm(chat.id); } if (!e.target.value.startsWith('/')) setSlashOff(null); refreshGhost(e.target.value, e.target.selectionStart); }}
            onSelect={e => setCaret(e.currentTarget.selectionStart)}
            onPaste={onPaste}
            onKeyDown={e => {
              if (slashOpen && !e.nativeEvent.isComposing) {
                const cur = matches[Math.min(sel, matches.length - 1)]!;
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setChose(true); setSel(i => (i + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length); return; }
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setSlashOff(query); return; }
                // Invio completes a name that contains the typed word, or one chosen with the arrows; else the text goes as
                // typed (a command the list does not know yet, "/tmp/log"…)
                const byName = cur.name !== query && cur.name.toLowerCase().includes((query ?? '').toLowerCase());
                if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && (byName || (chose && cur.name !== query)))) { e.preventDefault(); pick(cur); return; }
              }
              // the inline suggestion: Tab takes it, Esc hides it; with none, Tab moves the focus as always
              if (ghostText && !e.nativeEvent.isComposing) {
                if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); acceptGhost(ghostText); return; }
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setGhostOff(visibleText); return; }
              }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!emptyEnter()) submit(); }
            }}
          />
          {ghostText && <span id={`${testid}-ghost-hint`} className="sr-only">{t('suggest.srHint', { text: ghostText })}</span>}
          </div>
          {orchestrator && SEND_MODES.map(m => (
            <button key={m} type="button" className={`newchat-toggle ${mode === m ? 'on' : ''}`} aria-pressed={mode === m} onClick={() => { setModes(toggleMode(modes, m)); ta.current?.focus(); }}
              data-tip={mode === m ? t('chat.input.modeTipOff') : t(m === 'fast' ? 'chat.input.fastTip' : 'chat.input.planTip')}
              data-testid={`${testid}-mode-${m}`}>{m === 'fast' ? <IconBolt size={12} /> : <IconBranch size={12} />}<span>{t(`chat.mode.${m}`)}</span></button>
          ))}
          {ready ? (
            <button type="button" className="send" onClick={() => submit()} aria-label={mode ? t(busy ? 'chat.input.queueAsMode' : 'chat.input.sendAsMode', { mode: t(`chat.mode.${mode}`) }) : busy && !toCard ? t('chat.input.queue') : t('chat.input.send')} data-tip={mode ? t(busy ? 'chat.input.queueAsModeTip' : 'chat.input.sendAsModeTip', { mode: t(`chat.mode.${mode}`) }) : busy && !toCard ? t('chat.input.queueShort') : t('chat.input.sendShort')} data-testid={`${testid}-send`}><IconSend size={14} /></button>
          ) : voice ? (
            // the mic takes the «Invio» key's place; what Enter does now (send the queued one) still shows
            enterNow || (busy && !orchestrator) ? <span className="composer-hint" aria-hidden="true">{enterNow ? t('chat.input.hintNow') : t('chat.input.queuedInQueue')}</span> : null
          ) : (
            <span className="composer-hint" aria-hidden="true">{enterNow ? t('chat.input.hintNow') : busy && !orchestrator ? t('chat.input.queuedInQueue') : ''} <Kbd>{auditText('audit.ChatInput.enter')}</Kbd></span>
          )}
          {voice && <MicButton target={voice} testid={testid} />}
        </div>
      </div>
      {voice && <VoiceBar target={voice} testid={testid} />}
    </div>
  );
});

interface ChatDraftCopy{version:1;entries:{id:string;text:string;images:ImageAttachment[];newChat:boolean;mode?:SendMode|'quick'}[]}
const CHAT_RECOVERY_KEY='sb.update.chat-drafts.v1';
export function chatDraftCheckpointProblem():string|null{
  if(readingN.size)return auditText('cmp.chatInput.waitAttachments');
  if(onSentHooks.size)return auditText('cmp.chatInput.pendingDrafts');
  if(draftStorageProblem)return auditText('cmp.chatInput.draftCopyFailed');
  return null;
}
export function chatDraftCheckpoint():ChatDraftCopy{
  const ids=new Set([...drafts.keys(),...draftImages.keys(),...modeOn.keys()]);
  return {version:1,entries:[...ids].map(id=>{const mode=modeOn.get(id);return {id,text:drafts.get(id)??'',images:[...(draftImages.get(id)??[])],newChat:!!mode,...(mode?{mode}:{})};})};
}
export function validateChatDraftCopy(value:unknown):ChatDraftCopy{
  const copy=value as ChatDraftCopy;
  if(!copy||copy.version!==1||!Array.isArray(copy.entries)||copy.entries.length>1000)throw Error(auditText('cmp.chatInput.invalidCopy'));
  const ids=new Set<string>();
  for(const entry of copy.entries){
    if(!entry||typeof entry.id!=='string'||!entry.id||entry.id.length>160||ids.has(entry.id)||typeof entry.text!=='string'||entry.text.length>1000000||typeof entry.newChat!=='boolean'||entry.mode!==undefined&&entry.mode!=='quick'&&entry.mode!=='plan'&&entry.mode!=='fast'||!Array.isArray(entry.images)||entry.images.length>10)throw Error(auditText('cmp.chatInput.invalidCopy'));
    ids.add(entry.id);
    for(const image of entry.images){if(!image||!['image/png','image/jpeg','image/gif','image/webp'].includes(image.mimeType)||typeof image.data!=='string'||image.data.length>5000000||!/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)||image.thumb!==undefined&&(typeof image.thumb!=='string'||image.thumb.length>120000||!/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]*={0,2}$/.test(image.thumb)))throw Error(auditText('cmp.chatInput.invalidAttachment'));}
    for(const image of entry.images){validateRecoveryRaster(`data:${image.mimeType};base64,${image.data}`,1920,1,3750000);if(image.thumb)validateRecoveryRaster(image.thumb,240,1,90000);}
  }
  return copy;
}
export function restoreChatDraftCopy(value:unknown):void{
  const copy=validateChatDraftCopy(value);recoveredDrafts=false;
  drafts.clear();draftImages.clear();modeOn.clear();
  // an older copy's "Veloce" (or its newChat, the quick path before the modes) is gone (#124); Fast lives in FAST_KEY (ADR 0382)
  for(const entry of copy.entries){drafts.set(entry.id,entry.text);if(entry.images.length)draftImages.set(entry.id,entry.images);if(entry.mode==='plan')modeOn.set(entry.id,entry.mode);}
  recoveredDrafts=true;persistChatRecovery();
}
let recoveryTimer:ReturnType<typeof setTimeout>|null=null;
function scheduleChatRecovery():void{
  if(!recoveredDrafts)return;
  if(recoveryTimer!==null)clearTimeout(recoveryTimer);
  recoveryTimer=setTimeout(()=>{recoveryTimer=null;persistChatRecovery();},400);
}
function persistChatRecovery():void{
  if(recoveryTimer!==null){clearTimeout(recoveryTimer);recoveryTimer=null;}
  if(!recoveredDrafts)return;
  try{localStorage.setItem(CHAT_RECOVERY_KEY,JSON.stringify(chatDraftCheckpoint()));draftStorageProblem=false;}
  catch{draftStorageProblem=true;}
}
if(typeof window!=='undefined')window.addEventListener('beforeunload',()=>{if(recoveryTimer!==null)persistChatRecovery();});

export function enableChatDraftRecovery():void{recoveredDrafts=true;persistChatRecovery();}
