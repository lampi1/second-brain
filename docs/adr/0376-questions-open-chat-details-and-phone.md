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
3. **The app takes each question to the phone while Remote Control is on** (`remote-push.ts RemoteQuestionPush`): when a
   work chat's question reaches him (`onWaiting`) and the open Orchestrator's Remote Control is on (bridge ready or
   connected, or paused after a restart: the app's event starts its engine, which reattaches the bridge), the app relays
   it itself (`QuestionRelay.relay` with the panel forced: the Orchestrator asks it in its
   own AskUserQuestion, Sì / No as buttons on claude.ai, and the app delivers his pick, #425) and sends the Orchestrator
   that text as an app event. A question that is not a plain Sì/No goes with its options, for the Orchestrator to ask in
   its panel and answer with `app_resolve_question`. One relay at a time: the others, and those that came while Remote
   Control was off, go with the next sweep (every 30 s, oldest first); a command the chat left before its question goes first (ADR 0259). Each goes once; one the
   Orchestrator relayed itself is not sent again, and his panel stays when it relays it again. Permissions, questions
   held by an agent above (ADR 0344) and the Orchestrator's own questions are not pushed.

## Consequences

- One Orchestrator turn per question while Remote Control is on (it writes the question on the phone).
- The Orchestrator's panel shows on the PC too while the question is relayed; an answer on either side closes it.
- Untried on his PC: Remote Control with a real question, the details on his agents' briefs.
