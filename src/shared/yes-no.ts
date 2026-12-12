// Yes/no questions only (owner, 2026-10-23, ADR 0135): every question an agent or the Orchestrator asks the user is one
// yes/no question that first says what was done and how it is known (a screenshot, a file, a test), so the user answers
// with Sì / No, writes his own answer («Altro…») or sets it aside («Ci penso dopo») and never opens a chat to understand.
// QUESTION_RULE rides on every role frame (agents/orchestrator-role.ts roleFrame); yesNoShape() is the check the
// engines' question gates use (chats/claude.ts AskUserQuestion, chats/acp.ts cursor/ask_question) to send a question
// with other options back once with YESNO_REFUSAL; the renderer reads isYesNo() to tone the No card.
// The decision card (ADR 0150, the owner 2026-10-24: «l'importante è che sia sempre chiaro il contesto della domanda»):
// before the question the chat calls show_ui with the `brief` component and target next-ask (what it did, the evidence,
// what Sì and No do), so the card holds all its context and never leans on the chat text before it; a yes/no question
// without a brief is sent back once with BRIEF_REFUSAL (the same retry counter). «Bivio» (ADR 0259): the question is short
// (MAX_QUESTION_CHARS, no code: a longer one is sent back like a non yes/no one), the brief carries why, the buttons'
// labels, each road's next steps and a before → after; an agent never asks whether a command was run (ranCommandQuestion:
// sent back, and a Yes no run backs reaches the chat with NOT_RAN_NOTE, #372).
// Short choices (ADR 0382, Group Q point 5): besides Sì / No a question may offer 2-4 short options (MIN_OPTIONS,
// MAX_OPTIONS, MAX_OPTION_CHARS), exactly one marked «(consigliato)»; a simple approval stays Sì / No; the user can
// always write his own answer. The same limits are in QUESTION_RULE, in the gates (choiceShape, notYesNoWhy) and in the
// card. A question about something to look at (slides, a screenshot, a before/after) without the visual attached is
// sent back with VISUAL_REFUSAL (visualQuestion, Group Q point 2).
// Pure, no Node or DOM: used by main and renderer. Unit tests: test/unit/yes-no.test.ts.

import type { PendingRequest } from './contract';
import { BRIEF_EXAMPLE, UI_STATUSES } from './genui';

/** The engines' own question tools: Claude AskUserQuestion, Cursor/Codex AskQuestion, the app's ask_user (AskUser).
 *  Never a Cursor plan (CreatePlan: Approva / Rifiuta) nor an MCP server's form (elicitation, tool mcp__<server>). */
const NATIVE_QUESTIONS = new Set(['AskUserQuestion', 'AskQuestion', 'AskUser']);
export const isNativeQuestion = (req: Pick<PendingRequest, 'type' | 'tool'>): boolean =>
  req.type === 'question' && NATIVE_QUESTIONS.has(req.tool);
/** The app's own card for a worker's question that reached the user with no engine request open (agent_ask_parent, a
 *  restart; main/chats/manager-ladder.ts, ADR 0344). */
export const LADDER_TOOL = 'app_ladder_question';
/** A question the user answers as an engine's own: from the phone, by relay, in words. Never what feeds the ladder or the
 *  interview: those read isNativeQuestion. */
export const isUserQuestion = (req: Pick<PendingRequest, 'type' | 'tool'>): boolean =>
  isNativeQuestion(req) || req.type === 'question' && req.tool === LADDER_TOOL;
/** The longest question the card shows as its title: the context goes in the brief (ADR 0259, 0382). */
export const MAX_QUESTION_CHARS = 120;
/** How many options a short choice has (ADR 0382): fewer is not a choice, more is not read at a glance. */
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 4;
/** The longest option label (its «(consigliato)» mark aside): a button, not a sentence; detail goes in its description. */
export const MAX_OPTION_CHARS = 40;

/** What the role frame tells every chat about asking the user. */
export const QUESTION_RULE = `Ask the user only genuine decisions with AskUserQuestion (or your engine's question tool, else ask_user), one at a time: one short question that says what it decides (≤${MAX_QUESTION_CHARS} chars, no code, paths or ids). A simple approval has exactly two options "Sì" and "No"; a real choice between roads has ${MIN_OPTIONS}-${MAX_OPTIONS} short options (labels ≤${MAX_OPTION_CHARS} chars, the detail in each option's description). Mark exactly one "(consigliato)" (the one that moves the task forward; stopping needs a concrete reason). The user can always type his own answer instead. Never ask whether the user ran a command: the app runs it with Esegui and sends you the result. Act yourself; if the user must act, list the steps in todo. Before asking, show_ui component "brief" target "next-ask": why (what is at stake for him and why you recommend your option), ifYes, ifNo (what concretely happens next), yesLabel/noLabel (the action: "Sì, pubblica"); when useful done, yesSteps/noSteps, change, todo, evidence. A question about something to look at (slides, a screenshot, a before/after) attaches it: images [{path, caption}] in the brief (before/after: x-before.png and x-after.png), a deck exported as PNG pages in its slides, GIFs allowed. The user reads only this card, often on the phone, and did not follow your work: plain words, no jargon, self-contained.`;

/** What a question gate answers when a question is not in the right shape (the agent re-asks in the right shape). */
export const YESNO_REFUSAL = `Not asked: the user answers only short, clear questions (second-brain). Ask again with one question that says what it decides (at most ${MAX_QUESTION_CHARS} characters, no code or paths, never just "Fatto?" or "Procedo?", never whether the user ran a command (leave it in a code block: the app asks to run it with Esegui and sends you the result): the context goes in the brief's why; what the user must do himself goes in its todo, step by step). A simple approval has exactly two options "Sì" and "No"; a real choice has ${MIN_OPTIONS}-${MAX_OPTIONS} options with short labels (at most ${MAX_OPTION_CHARS} characters, the detail in the description). Mark exactly the one you recommend "(consigliato)". Before it call show_ui component "brief" target "next-ask" (title and summary required) with why you ask, what each answer does, and what you did with its evidence. If a tool of yours accepts only its own option labels (e.g. "Approve Plan" / "Request Changes"), put them in the brief's yesOption / noOption and ask with exactly those two labels: the user sees Sì / No and you get your label back. He can still type his own answer or postpone it. Recommend the option that moves the task forward; recommend stopping only with a concrete reason in the card.`;

/** What the gate answers when a question about something to look at comes without it (ADR 0382, Group Q point 2). */
export const VISUAL_REFUSAL = 'Not asked yet: this question is about something to look at (slides, a screenshot, a before/after, a mockup), and the user decides from the card only, so the card must show it. Attach it, then ask the same question again: call show_ui component "brief" target "next-ask" with images [{path, caption}] (absolute paths of PNG, JPG, WebP or GIF files; a before/after pair named x-before.png and x-after.png) and, for a slide deck, slides ["C:/…/slide-1.png", …] with each slide exported as an image; or write the image\'s absolute path in the question or in an option\'s description.';

/** What the gate answers when a yes/no question comes without its brief (ADR 0150). */
export const BRIEF_REFUSAL = 'Not asked yet: the user reads only the question card, never your chat, so it must carry its context. First call show_ui with component "brief" and target "next-ask" (title and summary are required beside props; props: why = what is at stake for him and why you recommend your option, one plain sentence; ifYes; ifNo = what happens next on each answer; yesLabel / noLabel = the buttons as actions; done = 1-3 short lines on what you did, if anything; yesSteps / noSteps = the next steps on each road; change {what, before, after} for a measurable result; and the evidence you have: images [{path, caption}] for screenshots, checks [{label, status}] for tests or commands (status is one of ' + UI_STATUSES.join(', ') + '), files [{path, why}]), then ask the same yes/no question again, short and without "come sopra". A complete valid call, to fill with your own text: ' + BRIEF_EXAMPLE;

/** How many times in a row one chat's question is sent back before it is shown as it is (never a stuck chat). */
export const YESNO_RETRIES = 2;

/** How long a yes/no question without a brief waits for one (a show_ui sent in parallel) before it is sent back. */
export const BRIEF_GRACE_MS = 1500;

const MARK = /\s*\((consigliat[oa]|recommended|empfohlen)\)\s*/gi;
const norm = (label: string): string => label.replace(MARK, ' ').replace(/[.!?:;,"'«»]/g, '').trim().toLowerCase();
const YES = new Set(['sì', 'si', 'yes', 'ja']);
const NO = new Set(['no', 'nein']);

/** 'yes' / 'no' for an option label (its «(consigliato)» mark and punctuation aside), else null. */
export function yesNoOf(label: string): 'yes' | 'no' | null {
  const l = norm(label);
  return YES.has(l) ? 'yes' : NO.has(l) ? 'no' : null;
}

/** One question with exactly a yes and a no option, single choice. */
export function isYesNo(q: { options: readonly { label: string }[]; multiSelect?: boolean }): boolean {
  if (q.multiSelect || q.options.length !== 2) return false;
  const kinds = q.options.map(o => yesNoOf(o.label));
  return kinds.includes('yes') && kinds.includes('no');
}

/** A screenshot a text names: a Markdown image or a local PNG / JPG / WebP / GIF path (drawn as a thumbnail). */
const IMAGE_REF = /!\[[^\]]*\]\(([^)]*)\)|(?<![\w/\\:])(?:file:\/\/\/?|[a-z]:[\\/]|\/)[^\s"'<>]*\.(?:png|jpe?g|webp|gif)\b/gi;
const withoutImageRefs = (q: string): string => q.replace(IMAGE_REF, '');

/** Unique local/markdown image paths named inside the question or its option labels/descriptions, in order. */
export function inlineImageRefs(qs: readonly Q[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const re = new RegExp(IMAGE_REF.source, 'gi');
  for (const q of qs) {
    for (const part of [q.question ?? '', ...q.options.flatMap(o => [o.label, o.description ?? ''])]) {
      for (const m of part.matchAll(re)) {
        const raw = (m[1] !== undefined ? m[1] : m[0]).trim().replace(/^<|>$/g, '');
        if (!raw) continue;
        const key = raw.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(raw);
      }
    }
  }
  return out;
}
/** A question short enough to read at a glance: no code fence, not a paragraph. */
export const shortQuestion = (q: string): boolean => {
  // a screenshot the question names is drawn as a thumbnail, never read as text: it does not count
  const text = withoutImageRefs(q);
  return text.trim().length <= MAX_QUESTION_CHARS && !q.includes('```') && !vagueQuestion(text) && !ranCommandQuestion(text);
};

type Q = { question?: string; options: readonly { label: string; description?: string }[]; multiSelect?: boolean };

/** Two labels that only approve or refuse («Approva» / «Rifiuta»): a simple approval, asked as Sì / No. */
const APPROVAL = new Set(['approva', 'approvo', 'rifiuta', 'rifiuto', 'ok', 'annulla', 'conferma', 'confermo', 'procedi', 'procedo', 'accetta', 'accetto',
  'approve', 'reject', 'confirm', 'cancel', 'accept', 'decline', 'proceed', 'genehmigen', 'ablehnen', 'bestätigen', 'abbrechen']);

/** Why a question's options are not a short choice (ADR 0382), null when they are: 2-4 distinct labels of at most
 *  MAX_OPTION_CHARS, exactly one «(consigliato)», not a bare approval pair (that is Sì / No). */
export function choiceProblem(q: Q): string | null {
  const n = q.options.length;
  if (n < MIN_OPTIONS || n > MAX_OPTIONS) return `It has ${n} options: a choice has ${MIN_OPTIONS}-${MAX_OPTIONS} (a simple approval: exactly "Sì" and "No").`;
  const labels = q.options.map(o => bareLabel(o.label));
  if (labels.some(l => !l)) return 'An option has no label: give each option a short label.';
  const long = labels.find(l => l.length > MAX_OPTION_CHARS);
  if (long) return `The option "${long}" has ${long.length} characters; the limit is ${MAX_OPTION_CHARS}: keep the label short and put the detail in its description.`;
  if (new Set(labels.map(l => l.toLowerCase())).size !== n) return 'Two options have the same label: make each one say its own road.';
  if (n === 2 && labels.every(l => APPROVAL.has(norm(l)))) return `${labels.map(l => JSON.stringify(l)).join(' / ')} is a simple approval: ask it with exactly "Sì" and "No".`;
  const marks = q.options.filter(o => marked(o.label)).length;
  if (marks !== 1) return `Its options are ${q.options.map(o => JSON.stringify(o.label)).join(', ')}: mark exactly one "(consigliato)", the one you recommend.`;
  return null;
}

/** Exactly one short single-choice question with 2-4 short options, not Sì / No (ADR 0382). */
export const choiceShape = (qs: readonly Q[]): boolean =>
  qs.length === 1 && !qs[0]!.multiSelect && !isYesNo(qs[0]!) && shortQuestion(qs[0]!.question ?? '') && choiceProblem(qs[0]!) === null;

/** Something to look at, named in a question (ADR 0382): slides, screenshots, a before/after, a mockup, a GIF. */
const VISUAL_NOUN = /(?<![\p{L}])(?:slides?|deck|screenshots?|screen\s?shots?|schermat\p{L}*|immagin\p{L}*|foto|mockups?|mock-ups?|anteprim\p{L}*|gif|prima\s*\/\s*dopo|before\s*\/\s*after|vorher\s*\/\s*nachher|bild(?:er)?)(?![\p{L}])/iu;
/** …unless the question asks whether to make it (then there is nothing to show yet). */
const MAKE_VERB = /(?<![\p{L}])(?:faccio|facciamo|fare|preparo|preparare|creo|creare|genero|generare|rigenero|scatto|scattare|prendo|catturo|esporto|esportare|aggiungo|aggiungere|allego|rifaccio|take|make|create|generate|capture|export|add|attach|redo)(?![\p{L}])/iu;

/** A question asking to look at something (slides, a screenshot, a before/after, a mockup, a GIF). */
export function visualApprovalQuestion(qs: readonly Q[]): boolean {
  if (qs.length !== 1) return false;
  const text = qs[0]!.question ?? '';
  return VISUAL_NOUN.test(text) && !MAKE_VERB.test(text);
}

/** A question about something to look at whose image is not in the question nor in its options (the brief's images are
 *  the caller's to check). An empty or multi-question panel is not this check's business. */
export function visualQuestion(qs: readonly Q[]): boolean {
  return visualApprovalQuestion(qs) && inlineImageRefs(qs).length === 0;
}

/** «Hai eseguito il comando sopra?», «Did you run it?»: a Yes to it is not a run (#372: three times in one week the
 *  agent went on as if a command had run, and nothing had). The gate sends it back like a vague one; a Yes that still
 *  reaches a chat gets the app's note when no run of that chat backs it (chats/manager-requests.ts). */
export function ranCommandQuestion(q: string): boolean {
  const t = q.toLowerCase().trim();
  // the user is the subject (hai, avete, you): «L'agente ha eseguito i test: apro la PR?» is the agent's own status
  return /(?:^|[^\p{L}])(?:l['’]\s*)?(?:hai|avete)\s+(?:già\s+|gia\s+|poi\s+|tu\s+)?(?:provato\s+a\s+)?(?:eseguito|eseguita|lanciato|lanciata|eseguire|lanciare|fatto\s+(?:girare|partire)|runnato|girato|incollato|avviato)(?![\p{L}])/u.test(t)
    // a bare participle at the start: «Comando eseguito?», «Lanciato?», «Eseguito il comando sopra?»
    || /^(?:il\s+)?(?:comando\s+|script\s+)?(?:eseguit|lanciat)[oaie](?:\s+(?:il|lo|la)\s+(?:comando|script)(?:\s+sopra)?)?\s*\?\s*$/u.test(t)
    // the passive only as the whole question, on a command: «Il comando è stato eseguito?» (not «I test sono stati
    // eseguiti con successo: procedo al merge?», the agent's own status)
    || /^(?:il\s+|lo\s+)?(?:comando|script)(?:\s+sopra)?\s+(?:è|e')\s+stato\s+(?:eseguit|lanciat)o(?:\s+[^.:;!?]{0,30})?\?\s*$/u.test(t)
    || /\b(?:did|have)\s+you\s+(?:already\s+)?(?:run(?!\s+into)|ran|execute[d]?|launch(?:ed)?|tried\s+running|get\s+a\s+chance\s+to\s+run)\b/u.test(t)
    || /\bdid\s+(?:the|this|that)\s+(?:command|script)\s+run\b/u.test(t)
    || /^ran\s+it\s*\?/u.test(t);
}
/** What a chat reads after the user's Yes to such a question when no run of it backs that Yes (#372). */
export const NOT_RAN_NOTE = 'Sì — nota dell\'app: l\'utente ha risposto Sì, ma con Esegui non è partito nessun comando di questa chat. Non darlo per eseguito: ricontrolla il risultato (rileggi il file o il valore) prima di andare avanti, e se serve lascia il comando in un blocco: l\'app lo propone con Esegui e ti manda l\'esito.';

/** «Fatto?», «Ok?», «Hai finito?»: a question that does not say what it asks (the owner 2026-11-10: «mi chiede "Fatto?"
 *  come se dovessi fare qualcosa io senza dirmi cosa»). An empty question is not this check's business. */
export function vagueQuestion(q: string): boolean {
  const t = q.trim().toLowerCase().replace(/[?!.…\s]+$/u, '');
  if (!t) return false;
  return t.length < 5 || /^(?:(?:l'?|lo |la )?hai (?:fatto|finito|eseguito|lanciato|provato)|fatto|finito|fatta|done|ok|okay|pronto|pronta|tutto ok|tutto a posto|va bene|procedo|vado|continuo|posso)(?: (?:ora|adesso|così))?$/u.test(t);
}

/** Exactly one answerable, short yes/no question per panel. */
export const yesNoShape = (qs: readonly { question?: string; options: readonly { label: string }[]; multiSelect?: boolean }[]): boolean =>
  qs.length === 1 && isYesNo(qs[0]!) && shortQuestion(qs[0]!.question ?? '');

/** Why a question panel is not one short yes/no question nor one short choice (ADR 0382), in one sentence the agent
 *  fixes on its next try (ADR 0371 point 2: the refusal said every rule at once, never which one this question broke,
 *  and the retry broke another). Null when the shape is right (a missing brief is BRIEF_REFUSAL's business). */
export function notYesNoWhy(qs: readonly Q[]): string | null {
  if (qs.length !== 1) return `This panel has ${qs.length} questions: ask exactly one.`;
  const q = qs[0]!, text = withoutImageRefs(q.question ?? '').trim();
  if (q.multiSelect) return 'This question allows several answers (multiSelect): ask a single-choice one.';
  if (!isYesNo(q)) { const why = choiceProblem(q); if (why) return why; }
  if (ranCommandQuestion(text)) return 'It asks whether the user ran a command: leave the command in a code block instead (the app runs it with Esegui and sends you the result).';
  if (vagueQuestion(text)) return `"${text}" does not say what it decides: name the action ("Pubblico la pagina?").`;
  if (q.question?.includes('```')) return 'It holds a code block: the code goes in the brief, the question stays plain words.';
  if (!shortQuestion(q.question ?? '')) return `It has ${text.length} characters; the limit is ${MAX_QUESTION_CHARS}: move the context to the brief's why.`;
  return null;
}
/** The refusal of a question panel: its own reason first, then the whole rule. */
export const yesNoRefusal = (qs: Parameters<typeof notYesNoWhy>[0]): string => {
  const why = notYesNoWhy(qs);
  return why ? `${why} ${YESNO_REFUSAL}` : YESNO_REFUSAL;
};

/** The engine's own labels for Sì and No, declared in the question's brief (yesOption / noOption, #378): a tool that
 *  records approval only from its own picker labels («Approve Plan» / «Request Changes») gets them back, while the user
 *  still answers a Sì / No card. */
export interface OptionMap { yes: string; no: string }

/** An engine label without its «(consigliato)» mark: what the brief names and what the engine gets back. */
export const bareLabel = (label: string): string => label.replace(MARK, ' ').replace(/\s+/g, ' ').trim();
/** An option label carrying the «(consigliato)» mark (or its English / German form). */
export const marked = (label: string): boolean => new RegExp(MARK.source, 'i').test(label);

/** One short single-choice question with two options: the shape a mapped question has (the brief may still come). */
export const twoOptionQuestion = (qs: readonly { question?: string; options: readonly { label: string }[]; multiSelect?: boolean }[]): boolean =>
  qs.length === 1 && !qs[0]!.multiSelect && qs[0]!.options.length === 2 && shortQuestion(qs[0]!.question ?? '');

/** The map, when the one short single-choice question has exactly the two labels the brief declared (a «(consigliato)»
 *  mark aside); else null. */
export function mappedYesNo(qs: readonly { question?: string; options: readonly { label: string }[]; multiSelect?: boolean }[], map: OptionMap | null | undefined): OptionMap | null {
  if (!map || !twoOptionQuestion(qs)) return null;
  const yes = bareLabel(map.yes), no = bareLabel(map.no), labels = qs[0]!.options.map(o => bareLabel(o.label));
  if (!yes || !no || yes === no) return null;
  return labels.includes(yes) && labels.includes(no) ? { yes, no } : null;
}

/** The question as the user sees it: the mapped options become Sì and No (descriptions and the «(consigliato)» mark
 *  kept, Sì first). */
export function asYesNo<Q extends { options: readonly { label: string; description?: string }[] }>(q: Q, map: OptionMap): Q {
  const of = (label: string) => q.options.find(o => bareLabel(o.label) === label);
  const yes = of(map.yes), no = of(map.no);
  const as = (o: { label: string; description?: string } | undefined, word: string) => ({ ...o, label: o && marked(o.label) ? `${word} (consigliato)` : word });
  return { ...q, options: [as(yes, 'Sì'), as(no, 'No')] };
}

/** The user's answer for the engine: Sì / No (any mark) become the engine's labels; a typed answer stays as it is. */
export function engineLabel(answer: string, map: OptionMap): string {
  const kind = yesNoOf(answer);
  return kind === 'yes' ? map.yes : kind === 'no' ? map.no : answer;
}

/** The gate is on in a real profile; off in the test suites (their fake CLIs ask with free options) unless SB_YESNO=1;
 *  SB_YESNO=0 turns it off anywhere. */
export function yesNoGateOn(env: Record<string, string | undefined>): boolean {
  if (env.SB_YESNO === '0') return false;
  if (env.SB_TEST || env.VITEST) return env.SB_YESNO === '1';
  return true;
}
