# ADR 0374 · Scheduled activities: the app watches DevOps, Outlook, Teams and Gmail on a timer, at zero tokens until something matters

Date: 2026-11-28 · Status: accepted (owner, 2026-11-28: «al posto di task che non la guardo mai», «lettura mail di devops»,
«Gmail da subito», «nn aprire nessuna issue risolvi te») · Builds on: ADR 0079, 0093, 0182 (the Task page and its reader),
0086, 0370 (the app's own MCP client), 0265, 0280 (the «Giornale»: zero-token reading + one measured AI pass), 0275 (the
Orchestrator counts as the user); partly supersedes ADR 0079, 0093 and 0182 (the Task page goes) · Respects ADR 0325 (no flows,
no scheduled requests, no routines in the app)

## Context

- Only DevOps had a timer (the Task page, off by default, and the owner never opens it). Outlook and Teams are read only when
  someone asks; nothing watches them.
- ADR 0325 removed the automatic flows and the scheduled requests because each due time cost a whole Orchestrator turn. A new
  timer must not bring that cost back: model tokens may be spent only when something has passed a deterministic filter.
- The app already has the pieces: the Task reader (`src/main/tasks`), its own MCP client for the connectors it manages
  (`src/main/mcp-servers`), and the «Giornale»'s shape (read at zero tokens, one hidden AI pass, cost from the engine's report).
- Gmail is Google's own connector (`gmailmcp.googleapis.com`): when the user has added and switched it on in Impostazioni →
  Connettori, the app calls it through its MCP client at zero tokens like Outlook and Teams; without it, a visible error.

## Decision

1. **An activity** (`src/shared/activities.ts`): `id`, `name`, `source` (`devops` · `outlook` · `teams` · `gmail`), a
   `schedule` (every 5-720 minutes, optionally ISO week days and a local `HH:MM` window that does not cross midnight), a
   deterministic `filter` (senders, title words, mentions only, unread only, no no-reply), `propose` (the user's own sentence
   of what to propose), `dailyCap` (triage passes per local day, default 20, at most 100) and `enabled`. The word is
   «activity» everywhere (code, tools, page), never «flow», «schedule» as a thing, «routine» or «task».
2. **A run** reads the source at zero tokens (DevOps through the Task reader; Outlook and Teams through the app's MCP client
   `tools/call`, read-only tools only), keeps only what is newer than the activity's cursor, and applies the filter. Nothing
   passes → the run ends, **0 tokens**. The **first run** of an activity, and the first after its source or filter changes, is a
   **baseline**: the cursor is set over what is there, no triage, 0 tokens, so a new activity never floods the model with the
   backlog. The cursor moves only over the items actually sent to triage (at most 15, the oldest first) plus what the filter
   dropped; the rest waits for the next run. An activity deleted or retargeted during its read writes nothing back.
3. **Triage.** If something passed: ONE hidden pass on the cheapest model, no tools, at most 15 items of 300 characters
   (`clipForTriage`), data in a fence like the «Giornale» (`src/main/news/summarize.ts`). Tokens and cost come from the
   engine's report. A pass is refused once the day's `dailyCap` is reached (a persisted per-day counter, not the 20-run history):
   the run is `capped` and the activity says so.
4. **Proposals.** Only if the pass proposes actions, the Orchestrator gets ONE grouped news; it asks the user Sì/No, one at a
   time, and respects the focus (`me.md`). Production, databases and Azure still wait for «Esegui»; sending mail or Teams
   needs the user's ok. An activity never acts by itself. Proposals are queued in a persisted outbox (one news per run, none
   overwritten) and retried at every tick until the Orchestrator takes them. The titles and the model's actions come from
   other people: they sit in a fenced block marked as untrusted data, newlines stripped.
5. **History.** The last 20 runs per activity (`ActivityRun`): status (`idle` · `quiet` · `proposed` · `capped` · `error`),
   read / kept / proposals, tokens, cost, model, error, who started it (timer or «Esegui ora»).
6. **Gmail** is read at zero tokens through Google's Gmail connector, found by its URL host (`gmailServerId`: enabled, not
   waiting for «Attiva»; never by the server's id), with read-only tools (`ActivitiesState.gmailConnector` says whether it
   exists). Without it the run is a visible error. If a reader ever has to use the model (`usedModel`), the same cap applies
   and its measured cost lands on the run (`ActivitySourceReader`).
7. **The Orchestrator's tool** `app_activity`: `list`, `create`, `update`, `enable`, `disable`, `delete`, `run`, `history`, `pause`
   (`ActivityToolArgs`; `pause` takes `paused: boolean`, the global pause). No approval: the Orchestrator counts as the user (ADR 0275). `create` and `update` go through the same
   `validateActivityInput` as the page: a wrong field is an error, never fixed silently.
8. **The page «Attività pianificate»** replaces «Task» in the menu: a row per activity (switch, schedule in words, last run
   with read · kept · proposals · cost, «Esegui ora», edit, delete), the detail with the last 20 runs, a global pause, and
   ready-made examples for DevOps, Outlook and Teams. DevOps becomes an activity; its reader is the old Task reader.
9. **Limits.** It runs only while the app is open and the PC is on. A missed time is not caught up: the next one is
   `lastRun + everyMin`, moved into the window (`nextRunAt`).
10. **The contract** (this record's first commit): shapes and pure rules in `src/shared/activities.ts`, the seven invoke
    channels `activities:state|save|enable|remove|pause|run|history` and the event `activities:changed` in
    `src/shared/contract/activities.ts`. No channel is named after the removed concepts (`test/unit/no-routines.test.ts`).

## Consequences

- The standing rules «never automatic loops or crons» and «mail/Teams tours stay off» are overridden for these activities
  only, by the owner's words above; they stay for everything else. A brain change that states this follows the owner's ok.
- A quiet inbox costs nothing; a busy one costs at most `dailyCap` cheap passes a day per activity, shown on the page.
- The Task page, its QA tab, its reading settings (`TaskReadSettings`) and the «Discuti» button went with the integration. The DevOps
  reader (`TaskService`), the `tasks:*` channels, the morning brief and the quality gate stay, but `TaskService` has no timer,
  toast or sound any more: the DevOps activity's good read calls `TaskService.refresh()`, so the brief, the chips and the gate see
  fresh data, and the activity (with its news to the Orchestrator) is the only thing that tells the user. `tasks.enabled` /
  `tasks.everyMin` / `tasks.sound` are no longer read (marked so in the settings).
- Tests: `test/unit/activities.test.ts` (validation, schedule, filter, cursor, clip); the engine, tool and page parts add
  their own (`docs/tasks/scheduled-activities.md`).

## Addendum: re-review fixes

- **One DevOps read per run.** The DevOps activity does not run its own script: it calls `TaskService.newsRun(days)`, which
  refreshes the Task data (news, PRs, QA) and hands back the news answer of that same read, at least `days` wide.
- **Task data without a DevOps activity.** `TaskService` still has no timer, but it is read again (zero tokens, no
  notification) at the app start and when the morning brief opens, if older than 30 minutes. The brief shows the time of
  the data on its PR rows.
- **A result is used only if the activity is still the same after the model call.** Deleted or retargeted while the
  triage ran: the answer is dropped (no news, no cursor, the new source keeps its own baseline).
- **Waiting proposals.** At most 20; more drop the oldest, and the run says so (`note`). The Orchestrator's wake file is
  written synchronously in `activityNews`, before the activity forgets its own copy.
- **A bare mode for hidden no-tool Claude runs** (`bareSystemPrompt`): `--system-prompt <short text>` replaces Claude Code's
  default prompt, and `--setting-sources=local` leaves out the user and project memory, output style and plugin hooks. A
  triage drops from about 9.9k tokens to about 2.4k plus its data. `--bare` is not usable (it never reads the OAuth login).
  Used by the activities triage and the news summary; other engines ignore it.

## Addendum: real readers, proactive Orchestrator alerts, and Orchestrator-first UI

- **Real source readers & connector health (`src/main/activities/sources/`, `src/main/mcp-servers/health.ts`).**
  - Outlook (`outlookConfig` + `mapOutlook` in `mcp.ts`): parses both `outlook-msoutlook-mcp` plain-text `--- Message N ---` blocks and JSON payloads, with `mark_read: false`.
  - Teams (`createTeamsReader` in `teams.ts`): zero-token reader calling `teams_get_activity` (skipping `reaction` noise) and, unless `mentionsOnly`, `teams_get_unread` + bounded `teams_get_thread` (`markRead: false`, skipping `isFromMe`), merging and deduplicating by key.
  - DevOps (`devops.ts`): includes `newsLine` context and unseen vote/review cursor handling (`review:`).
  - `ConnectorHealth.peek` (`health.ts`) returns the current hold reason without mutating the cooldown/retry state; `outlookServerId` and `teamsServerId` (`wiring-builders.ts`) dynamically resolve enabled, non-awaiting connectors (or tool-tested fallbacks) and expose per-source `connectors` readiness.
- **Proactive Orchestrator integration (`src/main/activities/`, `src/main/chats/orchestrator-wake.ts`, `src/main/agents/orchestrator-role.ts`, `src/main/appctl/`).**
  - `ActivityProposal` carries `from`, and `ActivityRun` persists `proposedItems` so `app_activity` and `app_digest` expose proposal details without mail/chat bodies.
  - `OrchestratorWake` delivers scheduled activity proposals in a dedicated `Novità dalle attività pianificate:` wake section, matched by `ORCHESTRATOR_RULES` proactive alert guidance.
- **Orchestrator-first UI redesign (`src/renderer/brain/pages/Activities.tsx`, `src/shared/concept-guide.ts`).**
  - Manual creation/edit forms and template buttons were removed from the Activities page: «Nuova attività» and row «Modifica» draft ready prompts directly into the Orchestrator (`draftToOrchestrator` opens the Orchestrator column).
