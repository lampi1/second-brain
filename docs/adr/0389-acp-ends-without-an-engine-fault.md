# ADR 0389 · An ACP engine's end that is no engine fault is not logged as an error

Date: 2026-12-11 · Status: accepted (issues #513, #512) · Amends: none (refines how `src/main/chats/acp.ts` reads an end)

## Context

- **#513** «acp session failed · La sessione non è attiva.» (10 OpenCode chats in 14 days of the stable log). Every one
  was a chat just created by a continuation (`assignElsewhere` → `continueChat`); its parent's `agent_assign_task` was
  refused because the new chat was still `opening`, and the parent then closed it with `agent_close_child` while its
  engine still started. `close()` ends the engine's stdin; the `initialize` answer still arrives, the next request
  (`session/new`) finds the input closed and `boot()` reported the app's own close as a start failure (`log.error`),
  ended the chat as `error` and put a role chat on the «engine did not start» wait (`startStop`) on its way out.
- **#512** «acp engine exited with an error · exit 1073807364: no stderr» (5 Antigravity chats in the same 220 ms on
  2026-12-03, all idle for hours, the app still running). 1073807364 = 0x40010004 = NTSTATUS `DBG_TERMINATE_PROCESS`:
  a debugger, or Windows terminating a process that did not quit (a forced shutdown or sign-out), ended it. The app's
  own kills never give this code (`jobguard.ts` `TerminateJobObject(job, 1)`, `taskkill /F` = 1). 0xC000013A
  (`STATUS_CONTROL_C_EXIT`, a console signal) was seen once on OpenCode and is the same kind of end.

## Decision

1. **A start stopped by the app's close is quiet.** When `boot()` fails after `close()` was asked (`closing`), the
   session logs `acp start stopped: the session was closed while it started` at info and leaves the end to the
   process' exit, which `onClose` already reads as `closed` (a stuck engine is still killed by `close()`'s grace).
   A start failure with no close asked fails as before.
2. **An outside end on Windows is a warning, not an engine error** (`src/main/chats/acp-exit.ts`
   `endedFromOutside`: 0x40010004 and 0xC000013A, unsigned or signed, Windows only). `onClose` logs
   `acp engine ended from outside` at warn with the code and its meaning. An idle session (not `busy`) ends as
   `closed` with no error, as an engine that exits 0 does: its next message starts it again. A session in the middle
   of work still ends as `error`, with words that say it was ended from outside, so the turn's crash recovery
   (ADR 0238) and the parent's notice behave as for any interrupted turn.

## Consequences

- No error line and no «engine did not start» wait for a child closed while it started; no Orchestrator «error» news
  for idle engines Windows ended.
- What ended the Antigravity processes on 2026-12-03 stays outside the app: the log line names the code and its
  meaning; the cause on that PC (shutdown, sign-out, an updater) is not provable from the app's log.
- Why the parent closed its just-created continuation child (a refused assignment on an `opening` chat) is delegation
  behaviour, out of this change.
