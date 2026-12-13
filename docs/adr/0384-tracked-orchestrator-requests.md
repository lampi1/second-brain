# ADR 0384 · Tracked Orchestrator requests, transition notices, thread jump, and `app_requests`

Date: 2026-12-11 · Status: superseded (removed 2026-12-13) · Related: ADR 0383 (retire Orchestrator topics), ADR 0367 (thin rows in the Orchestrator column)

> **Status note (2026-12-13):** Tracked Orchestrator requests (`RequestTracker`, `app_requests`, `OrchestratorRequests`) have been removed in favour of Plans + Grindhouse unread finished indicators and Orchestrator «Aggiornami» catch-up.

## Context

- Retiring topics (ADR 0383) left the user without a single, ordered view of what they asked the Orchestrator, what finished in the background, what is blocked, and what waits on them.
- Per-chat finished notifications were previously silenced because sub-agent chats can finish dozens or hundreds of times a day. However, the user thinks in terms of **their requests to the Orchestrator**, not raw background chats.
- When focused in another work chat, popup modals or stolen keyboard focus interrupt their train of thought; meanwhile, closing/reopening the app must never re-fire finished or waiting notices.

## Decision

1. **Zero-token request tracker (`src/shared/requests.ts`, `src/main/agents/request-tracker.ts`, `src/main/agents/request-tracker-store.ts`).**
   - Every user message sent to the Orchestrator enters the tracker unless filtered out as a plain acknowledgement, thank-you, status query (`a che punto siamo`), or explicit panel answer; short follow-ups within `FOLLOW_UP_MS` (3 minutes) join the active request instead of creating duplicates.
   - States (`asked` → `working` → `needs_you` → `finished` | `blocked` → `seen`) are derived deterministically from real app events (`chat:updated`, `chat:removed`, `pending:added`/`resolved`, `onTurnEnd`, `app_create_chat`/`app_assign_task`/`app_send_to_chat`) with **zero LLM calls**.
   - Seen/unseen flags and up to 100 tracked requests persist atomically in `<userData>/orchestrator-requests.json`, so manual "mark unseen" restores the previous outcome (`finished` or `blocked`) without losing attribution.

2. **One ordered list in the Orchestrator column (`src/renderer/components/OrchestratorRequests.tsx`).**
   - Always reachable in 1 gesture via the «Richieste» button on the Orchestrator header (`data-testid="orchestrator-requests-btn"`), showing the live `attentionCount` (`needs_you` + unseen `finished` + unseen `blocked`).
   - Canonical priority order (`sortRequests`): `needs_you` → unseen `finished`/`blocked` → `working` → `asked` (`seen` kept out of the main noise and accessible via the «Viste (N)» toggle and filter input).
   - Each row displays short title, state pill, unseen dot, age, linked threads, 1-click thread/result jump (`openTrackedRequest`), and a manual «Segna vista» / «Segna non vista» toggle.

3. **Real-state-transition notices (`src/main/agents/request-tracker.ts`, `src/main/brain/live.ts`, `src/renderer/lib/request-notice.ts`, `src/main/index.ts`).**
   - Notices fire **only** on live state transitions into `needs_you`, `finished`, or `blocked`, never on startup reconciliation, app restart, list reopen, or manual "mark unseen".
   - `publishFeed` logs `request-needs-you` / `request-finished` / `request-blocked` (kept in `SILENT_KINDS` so NotificationCenter records history and `brain/live.ts` triggers Windows OS notifications when unfocused without double-toasting); `orchestrator:requestNotice` drives the single in-app notice toast (`notify()`) with a 1-click jump action.
   - Focus respect (`isFocusedInOtherChat`): when the user is actively focused inside another chat, the in-app popup and sound stay suppressed (no modal, no focus steal), while the app title/taskbar counter (`(${n}) second-brain`) and request badge update silently. Existing prod/urgent confirmation paths remain unchanged.

4. **Two-way thread jumping (`src/renderer/actions.ts`, `src/renderer/components/AgentStrips.tsx`, `src/renderer/components/FullTools.tsx`).**
   - 1 click from a request row or thread chip opens the working thread or jumps straight to its waiting question.
   - From any open thread (`ChatNav`) or full-screen view (`FullTools`), 1 click jumps back to the Orchestrator's «Richieste» panel or directly to the next `needs_you` request waiting on the user.

5. **Single source of truth with the Orchestrator (`src/main/appctl/requests.ts`, `ORCHESTRATOR_APP_REQUIRED`).**
   - `app_requests` returns `{ counts, requests, lines }` using `RequestTracker.list()` and the exact same `sortRequests` ordering as the UI, so "fai il punto" answers match the screen item-for-item.

## Consequences

- Restart-safe attention counts (`(n) second-brain`) and per-request transition alerts without chat-spam.
- Shared types in `src/shared/requests.ts` and `src/shared/contract.ts` keep main, MCP, and renderer ordering locked together.
- Legacy `<userData>/orchestrator-topics.json` remains untouched and ignored per ADR 0383.
