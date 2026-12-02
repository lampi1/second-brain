# ADR 0376 · A question opens its chat, shows its details, and reaches the phone by itself

Date: 2026-11-29 · Status: accepted (owner, 2026-11-29, mockup `pulizia-orchestrator-strisce/4-domande-apri-chat-e-telefono.png`
in the project files: «si ok procedi mergia tutto su main») · Amends: ADR 0239 (the single entry: the app relays a
question itself while Remote Control is on), ADR 0367 (the question's short card)

## Context

- A question in the Orchestrator had Sì, No and «Cosa cambia?» (the Orchestrator explains it). To write to the agent
  itself he had to open the whole card first and find «Apri chat» at its foot.
- The short card showed one line: what the agent did and what each answer does were only in the full card.
- On his PC (logs 27-29/11) Remote Control was turned on 6 times and 11 questions reached him, but none reached his
  phone: a question goes to claude.ai only when the Orchestrator's model calls `app_relay_question`, and it never did.
  The Telegram bridge was not running.

## Decision

1. **«Apri chat ↗» on every agent's question card** (`OrchAskCard.tsx QuestionCard`, `actions.ts openAskingChat`): the
   asking chat opens alone beside the Orchestrator (ADR 0375's chat view, a step of back and forward) with its field
   focused. Not on the Orchestrator's own questions. «Cosa cambia?» stays.
2. **«Dettagli ▾» opens the card in place** (`QuestionDetails.tsx`): why it asks, what it already did, what happens with
   Sì and with No (its brief, ADR 0150; else the options' descriptions) and the chat's last message before the question
   (320 characters at most). The chat's items load on demand. «Meno ▴» folds it.
3. **The app takes each question to the phone while Remote Control is on** (`remote-push.ts RemoteQuestionPush`, amended 2026-12-02, owner Sì to «dal telefono rispondi scrivendo sì/no invece dei pulsanti, così il doppione sparisce» and «Dal telefono un sì vale solo se la domanda non è cambiata nel frattempo?»): when a work chat's question reaches him (`onWaiting`) and the open Orchestrator's Remote Control is on (bridge ready or connected, or paused after a restart: the app's event starts its engine, which reattaches the bridge), the app relays it as a **plain-text Orchestrator message** (`QuestionRelay.relay` → `writeText`: *«<title> chiede: … Rispondi sì o no.»*, never opening a second `AskUserQuestion` panel on the Orchestrator) and sends the Orchestrator that text as an app event. His typed `sì` / `no` reply from Remote Control (`QuestionRelay.userSaid` with `via: 'remote'`) answers the worker directly (and runs relayed commands after he read them whole, ADR 0275), **only if the armed relay has not switched from another unanswered relay in the meantime**; after an A→B switch without a reply in chat, a bare `sì` / `no` is refused with a short app notice and B is shown again (never delivered to B or running B's command). A question that is not a plain Sì/No goes as plain text with its options (no `AskUserQuestion`), for the Orchestrator to resolve with `app_resolve_question` once he replies. One relay at a time: the others, and those that came while Remote Control was off, go with the next sweep (every 30 s, oldest first); a command the chat left before its question goes first (ADR 0259). Each goes once; one the Orchestrator relayed itself is not sent again. Permissions, questions held by an agent above (ADR 0344) and the Orchestrator's own questions are not pushed.

## Consequences

- One Orchestrator turn per question while Remote Control is on (it writes the question on the phone as plain text).
- On the PC there is **one card** per worker question (the worker's card in `OrchestratorAsks`, with «Apri chat ↗», «Dettagli ▾» and «Cosa cambia?»); `heldAsRepeat` (ADR 0327, up to `ASK_AGAIN_MAX`) blocks spontaneous Orchestrator `AskUserQuestion` copies, stripping a leading speaker prefix only when it matches that worker's title (`sameWorkerAsk` in `shared/ask-once.ts`, leaving global `sameAsk` unchanged).
- On mobile (Remote Control), the user replies by typing `sì` or `no` (no reference codes) instead of clicking buttons from a second Orchestrator `AskUserQuestion` panel; a late `sì`/`no` after an unanswered A→B switch is refused with a warning and B is shown again.
- Expanded `AskCard` also uses `openAskingChat` for «Apri chat», matching `QuestionCard`.
