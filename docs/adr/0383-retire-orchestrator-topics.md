# ADR 0383 · The Orchestrator's topics are retired; its context rollover stays, with a general brief

Date: 2026-12-11 · Status: accepted (owner, issue #501: the topics are useless and confusing, and they cost a light-model
call) · Supersedes: ADR 0377 (the Orchestrator manages its topics) · Partly supersedes: ADR 0369 (the topics; its
rollover and brief stay), ADR 0375 (points 2 and 3: topic names and topic tabs)

## Context

- ADR 0369 gave each of the user's messages to the Orchestrator a topic, kept them in
  `<userData>/orchestrator-topics.json`, drew them as tabs and a menu over the Orchestrator's column («Argomenti») and a
  chip on each message, and started a fresh ACP context from the current topic. ADR 0375 named each new topic with the
  lightest model; ADR 0377 gave the Orchestrator `app_topics` to rename, merge and close them.
- The owner finds the tabs useless and confusing: the subjects of his day do not split the way the rules guess, and
  every new topic spends one light-model call to name it. What replaces them (tracked requests) is a later decision.
- The rollover of ADR 0369 is what keeps an ACP Orchestrator's input tokens bounded (ACP engines have no compaction).
  It must keep working without topics.

## Decision

1. **No topics, anywhere.** Gone: the topic rules, store and service (`agents/orchestrator-topics.ts`,
   `orchestrator-topic-store.ts`, `orchestrator-topic-service.ts`, `shared/orchestrator-topics.ts`), the light-model
   naming and its startup renaming of old topics (no `OneShotService` call of purpose `topic` is left), the tab bar, menu
   and chip (`TopicBar.tsx`, `TopicChip.tsx`, `renderer/lib/orchestrator-topics.ts`, their CSS and `chat.orch.topic*`
   strings), the per-message `topic` / `topicBy` fields of the contract, the IPC `orchestrator:topics`,
   `orchestrator:setTopic` and the event `orchestrator:topicsChanged`, the `app_topics` tool (its catalog row and the
   role's line), and the topic filter of the Orchestrator's search (the search reads the text only:
   `shared/orchestrator-text.ts` `matchesSearch`).
2. **The topics file is left alone.** `<userData>/orchestrator-topics.json` is neither read nor deleted: the app never
   opens it again, and the user's data is not removed by an update. Deleting it by hand is harmless.
3. **Old messages still read clean.** A message written when topics existed may start with a `[Topic]` prefix (the
   model's or the user's tag) or carry a stored `topic` field. The view draws its words without the prefix and draws no
   chip for the field (`shared/orchestrator-text.ts` `withoutLegacyTag`, used by `ChatItems.tsx`); the brief leaves the
   prefix out too. The app's own bracketed labels (`[app · …]`, `[evento …]`, `[Messaggio …]`, `[Task …]`, the role
   frame), links and references are never taken for a prefix.
4. **The rollover is by budget only** (`chats/orchestrator-rollover.ts`, `chats/manager-rollover.ts`, which replaces
   `manager-topics.ts` in the manager's layer chain): an idle ACP Orchestrator past 60k context tokens, grown by 10k
   since its first turn and with 3 of the user's messages since the last rollover, starts a fresh session; the restart,
   failed-start and late-question rules of ADR 0369 point 5 are unchanged. The 30k threshold on a topic switch is gone.
5. **The brief is general** (`agents/orchestrator-brief.ts` `orchestratorBrief`): when the role text goes again and the
   conversation has something to carry, the first message carries the conversation's last 8 exchanges (the same clips
   as before), the open items (questions waiting for the user, chats at work or waiting) and the me.md / now.md
   essentials. No current topic and no line per other topic.

## Consequences

- One fewer light-model call per new subject, and none at startup.
- A rollover now happens only on size. On the fixed fixture of ADR 0369 (`test/unit/chats/orchestrator-tokens.test.ts`,
  35 turns; the test prints the numbers and pins them loosely):

  | | no rollover | budget rollover (this ADR) | topics + rollover (ADR 0369) |
  |---|---|---|---|
  | input tokens, whole day | 10.9M | 6.45M (−41%) | 5.41M (−50%) |
  | per turn p50 | 264k | 169k | 150k |
  | per turn p90 | 551k | 287k | 242k |
  | per turn max | 832k | 412k | 323k |
  | context at the end | 121k | 47k | 40k |
  | rollovers | 0 | 2 | 4 |

  The topic switch saved about 9 more points on this model of the engine, at the price of a light-model call per new
  subject and of tabs the owner did not use. The brief no longer focuses on one subject: a fresh context carries the
  last exchanges whatever they were about.
- An older transcript keeps its `topic` fields on disk; they are ignored. Its `[Topic]` prefixes stay in the stored
  text and are stripped only when drawn or briefed.
- The fixture keeps its folder name (`test/fixtures/orchestrator-topics/`): it records a day of messages, and renaming
  it would only move bytes.
