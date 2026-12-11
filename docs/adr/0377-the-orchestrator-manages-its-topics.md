# ADR 0377 · The Orchestrator renames, merges and closes its topics

Date: 2026-11-29 · Status: superseded by ADR 0383 (the topics are retired, `app_topics` with them); accepted (owner, 2026-11-29: the app's Orchestrator answered «Gli argomenti dell'Orchestrator,
i 23 bottoni in alto, non li posso toccare: l'app non mi dà nessuno strumento per rinominarli o unirli», and he asked
«Come è possibile sta cosa? Sistema») · Amends: ADR 0369 (topics), ADR 0375 (topics named by the light model)

## Context

ADR 0369 gave each of his messages a topic and ADR 0375 named new topics with the lightest model, but the Orchestrator
had no tool on its topics: asked to tidy the 23 tabs, it looked in app_guide and its tools, found nothing, and tidied
the Plans instead.

## Decision

1. **One tool, `app_topics`** (`src/main/appctl/topics.ts`), on the Orchestrator's own endpoint, with the actions:
   - `list` returns every topic: open or closed, when it was last touched, its messages, chats and gist.
   - `rename {topic, to}`: its messages, chats and tab follow (`OrchestratorTopicService.rename` →
     `ManagerTopics.renameTopicItems`). A name already taken makes the two one.
   - `merge {topics, into}`: several topics become one.
   - `close {topics}`: off the tabs, into the menu's «Chiusi». A new message of his filed under it more than 10 minutes
     later opens it again (not the closing turn's own replies, nor a chat linked to it); so does a newer topic merged
     into it.
   - `reopen {topic}`.
2. **What it does counts as the user's** (ADR 0275). A rename or merge is forced even on a topic the user or the model
   named (`OrchestratorTopicStore.rename(…, force)`). The result is named, so the light model never renames it back
   (ADR 0375). A closed topic keeps `closedAt` in `orchestrator-topics.json`.
3. **The Orchestrator knows**: one line in its role rules, the tool's description («NOT plans»), the tool catalog, and
   the guide's topics entry. The guide's line about the removed «Stai aspettando» row now says the topic's tab turns
   to ✓.

## Consequences

- No new UI: he asks the Orchestrator («unisci gli argomenti su Air», «chiudi quelli vecchi»), and the tabs follow live.
- Untried on his PC with the real model.
