# ADR 0375 · A cleaner Orchestrator, strips on one grid, and an agent's chat shown whole with back and forward

Date: 2026-11-29 · Status: partly superseded by ADR 0383 (points 2 and 3: topic names and topic tabs) and amended 2026-12-17 (point 6: top breadcrumb bar `ChatNav`/`.bench-bar` removed); accepted (owner, 2026-11-29, mockups `pulizia-orchestrator-strisce/` in the project files:
«bellissimi i mockup procedi mi piace la 2b e 3a»; «anche gli argomenti in cima devono essere scrollabili»; «la parte
stai aspettando non serve … lo stato lo vedo al colpo d'occhio sulla tab dell'argomento, quelli verdi finiti viola in
corso») · Partly supersedes: ADR 0367 (the estimate chip under the user's bubble, the «Stai aspettando» row), ADR 0366
(the strip's flex row and the plan's dots, the open chat's team tabs) · Amends: ADR 0369 (how a topic is named)

## Context

- Under each of his messages to the Orchestrator sat a chip «stima · 1 agente»: the app's routing estimate. He does not
  want it on the message.
- A new topic took the message's first three telling words as its name (ADR 0369, `newTopicLabel`): «Secondo performance
  guadagnamo», «Qual vantaggio usare». The tabs scrolled only by touchpad (the scrollbar was hidden and the wheel did
  not move them), so with many topics most were out of reach. «Stai aspettando» repeated, in a row of its own, what the
  tabs could say.
- The Grindhouse strip was a flex row: the plan's dots (8 px each, 41 of them on his Air plan) and the fixed-width
  figures pushed the title out (a Strategist row showed dots and no title) and, narrower, columns overlapped.
- An opened chat sat under a row of tabs of its whole team, inside a card, with its own scroll inside the page's scroll;
  he wants it whole, like the Orchestrator beside it, and the mouse's side buttons to go back and forward.

## Decision

1. **No estimate on the message.** The routing estimate stays the item's metadata (and an older item's line is still
   taken out of his words), but nothing is drawn under the bubble (`ChatItems.tsx`).
2. **Topics get clear names from the lightest model.** Every new topic (the rules' `by: 'new'`) is named by the same
   light one-shot that already chose among open topics, with one naming rule: what the subject is, 2-5 words, «object ·
   aspect» when it helps, never the message's first words (`orchestrator-topics.ts` `NAME_RULE`, `namePrompt`,
   `readName`). The message goes at once under the rules' provisional label; the model's answer renames that topic
   (`OrchestratorTopicStore.rename`: label, marks and chat links move; a name already taken makes the two topics one)
   and the Orchestrator's items follow (`ManagerTopics.renameTopicItems`). A topic named by the model or by the user
   (his tag, his move) is `named` and never renamed by the app. The open topics named the old way are named once, 45 s
   after the start, from their gist (`OrchestratorTopicService.nameOld`, at most 8). Never in tests (no classifier).
3. **Topic tabs that work with many topics** (`TopicBar.tsx`): the most recent first; the mouse wheel scrolls them
   sideways and the edge with more to see fades; a fixed «Argomenti (N) ▾» menu lists every topic, open and closed, with
   when it was last touched. Tabs show the topics touched in the last day (and the picked one). Each tab carries its
   topic's state: an accent dot while one of its chats works, waits for an answer or follows an unfinished plan, a green
   ✓ once all its chats finished, nothing without chats (`topicState`). The «Stai aspettando» row is removed.
4. **Strips on one grid** (`agent-strips.css`): person, title over «Role · now», extras (sub-agents, permission, long
   context), state, time · cost, ⓘ, in fixed columns that never overlap; the page's width decides (container queries on
   `.agent-strips`): under 820 px the extras and the cost leave (the ⓘ keeps them), under 540 px a row is a two-line
   list row (title left; time over state right). The hover controls take the figures' place instead of covering them.
5. **A Strategist's progress, owner's pick 2B**: under the title, one 4 px bar over the row's width with a segment per
   step (same colours as the dots were), the percentage done in bold, then «done/total» and a blocked or partial note
   (`PlanDots`). A lead strip's title is larger and its time bold.
6. **An opened chat, owner's pick 3A**: no team tabs, no card, no page scroll around it. One thin bar: ‹ › back and
   forward, then the path «Grindhouse / the chats above / this one» (each a link). Below it the chat whole, at any depth
   (a delegated chat opens like any chat, not as its card), with the only scroll inside its transcript; the page's own
   bar steps aside while it is open.
7. **Back and forward go through the open chat.** A `Place` may carry `chat` (the chat open on the Grindhouse);
   `noteOpenChat` pushes a step when the open chat changes, `back`/`forward` show the page and fold or open the chats to
   match (`actions.ts`). The mouse's side buttons (3 back, 4 forward) do the same as Alt+←/→ (`App.tsx onSideButton`).

## Consequences

- One more light one-shot per new topic (40 output tokens at most), and up to 8 once per start for old topics.
- e2e specs that clicked a team tab (`bench-tab-<sibling>`) need the path instead; `bench-back` keeps its test id on the
  «Grindhouse» link.
- Untried on his PC: the side buttons on Windows (Chromium sends them as mouse buttons 3 and 4), the names the light
  model gives on his engines.

## Amendment (2026-12-17)

- Owner decision (2026-12-17): removed the top breadcrumb bar (`ChatNav`/`.bench-bar` and `bench-back`) from an opened
  agent chat so the chat sits flush and aligned with the Orchestrator beside it.
- Navigation remains via TopBar `←`/`→` (`nav-home` / history), mouse side buttons, the Sidebar Grindhouse/tree, and
  clicking the chat header.
