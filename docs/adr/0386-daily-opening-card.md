# ADR 0386 · Daily opening card from a brain-configured file

Date: 2026-12-11 · Status: accepted (issue #503) · Related: ADR 0102 (morning block)

## Context

- Personal deadlines and payments live in a brain Markdown file (one dated line each, e.g. `scadenze.md`).
- Previously nothing showed due items on screen when opening the app unless the user asked the Orchestrator; background watchers are forbidden by brain rules, and notifications are reserved for agents needing the user.
- The existing morning block (`MorningService`, ADR 0102) tracks agent runs, PRs, approvals, ideas and yesterday's spend across 4-hour absences and requires prior run/chat history.

## Decision

1. **Configuration in `brain.json` (`dailyOpening`)**: A brain opts in via `dailyOpening: { file, days? }` inside `brain.json`, where `file` is a brain-relative path (confined strictly inside `brainRoot` without traversal or symlinks) and `days` is an integer lookahead window (`0..365`, default `7`).
2. **Plain on-demand file read (`src/shared/daily-opening.ts`, `src/main/daily-opening/service.ts`)**:
   - No model call, no background timer, and no filesystem watcher: `DailyOpeningService` reads `brain.json` and the target file (max 2 MB) on demand when the renderer opens or focuses the app/Orchestrator (`brain:dailyOpening` typed IPC channel).
   - `parseDailyOpeningLines` scans dated lines (`- YYYY-MM-DD ...`, `- [ ] YYYY-MM-DD ...`, or `YYYY-MM-DD ...`), skipping fenced code blocks, comments, headings, undated lines, and completed checkboxes (`- [x]`). Items overdue (`< today`), due today, or within `days` are kept, sorted earliest-first, and capped at 12 rows (`total` carries the full count).
3. **Once-per-day dismissal (`userData/daily-opening.json`)**:
   - The card opens in the Orchestrator column (`DailyOpeningCard.tsx` mounted in `OrchestratorTile.tsx`) when items exist (or when the configured file/config has an error).
   - Clicking an item opens the brain file in the read-only `FileViewer` at that exact line. Clicking `Ok` (or pressing `Esc`) dismisses the card for the rest of the local day (`dismissedDay`), keyed per brain root.
   - Gated off in test suites (`SB_TEST=1`) unless `SB_DAILY_OPENING=1`, so existing e2e tests and screenshot baselines stay deterministic.

## Consequences

- Due items from the configured brain file appear automatically at first daily open with zero tokens and zero watchers.
- Dismissing hides the card until the next local day across restarts and chat switches.
