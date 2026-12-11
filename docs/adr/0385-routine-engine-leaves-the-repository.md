# ADR 0385 · The routine engine leaves the repository

Date: 2026-12-13 · Status: accepted (issue #450, second step of ADR 0325; the owner confirmed on 2026-12-13 that the copy of the engine he keeps in his brain works) · Completes: ADR 0325 point 6 · Supersedes: ADR 0175
(one routine runtime for the app and the terminal), and the terminal side of ADRs 0179 and 0324

## Context

ADR 0325 took the Routine section out of the app (page, channels, `app_routine_*` and `app_schedule` tools, the
Orchestrator's routine rule) and left one thing for later: the terminal engine in `packages/routine-runtime`, its tests,
its guide and the shared types only it imports. The owner's condition was that the package goes only once his own copy
of the engine, outside this repository, is confirmed to work. That copy carries its own sources, shared types, tests and
build, and runs from there; nothing of it imports this repository.

## Decision

1. **Removed:** `packages/routine-runtime` (sources, demo, scripts, README), its tests (`test/unit/routine-runtime/`,
   `test/unit/flows/`, `flow-devops-detector.test.ts`, `browser-login-form.test.ts`), the shared types only the engine
   imported (`src/shared/flows.ts`, `flow-automation.ts`, `flow-connector.ts`, `flow-reconciliation.ts`), its eslint
   block, `.gitignore` line, CI build step, `tsconfig.json` include and guard allowances, and its docs
   (`docs/routines/`, `docs/routine-test-targets.md`, `docs/flow-platform.md`, `docs/routine-authoring.md`,
   `docs/work/routine-component-platform.md`).
2. **Brought into the app:** the two helpers the app took from the package. The log's secret masking (`redact`,
   `addRedaction`) is `src/main/mask.ts`, re-exported by `log.ts` as before; the atomic rename with retries
   (`renameRetrying`) is defined in `src/main/rules/storage.ts`, which already re-exported it for the other stores. The
   run-folder masker and `readConfigOnce`, used only by the engine, are not kept.
3. **Nothing on disk is touched.** The app never named the engine's run root, and still does not:
   `test/unit/no-routines.test.ts` fails if an app module names a routine data folder (`userData/routines`,
   `routine-runs`, `flows`, the site-login file, `schedules.json`, `routine-runtime`).

## Consequences

- The repository no longer builds or tests a routine engine; a clone of it cannot install the `routine` command. Who
  runs routines uses the engine they keep elsewhere.
- `playwright-core` and `tedious` stay in `package.json`: the lockfile is not changed in this step, and scripts of the
  repository still name them.
- ADRs about the engine stay as history; the index marks 0175 superseded.

## Alternatives

- **Keep the package as a frozen copy.** Two copies drift, and the repository would keep testing code nobody runs from
  it.
- **Move the package to its own public repository.** Not asked: the owner keeps the engine with his own tools.
