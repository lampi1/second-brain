# ADR 0381 · Cross-family review enforcement and per-task routing on `agent_delegate`

Date: 2026-12-01 · Status: accepted (issue #511) · Amends: ADR 0091 (review independence), ADR 0359 (tree routing and excluded engines), ADR 0361 (engine order and thresholds)

## Context

- Reviews (`reviewOf`) relied only on starting a fresh session without seeing the parent's reasoning (ADR 0091). When the author's model family was also available on another engine (e.g. Claude on `antigravity` or `cursor` reviewing Claude on `claude`), or when the other-family engine was past `engineThresholds` (ADR 0361), the picker could still select the author's own model family for the review.
- Conversely, if all other-family engines were off or at 100% limit (`allOut`), falling back to the author's family or silently starting on a spent engine bypassed user visibility instead of asking the user.
- Strategists delegating parts with `agent_delegate` had no way to specify a validated per-task engine/model/effort override (`routing`) when a specific part required a particular engine or model without violating tree `exclude` (ADR 0359) or cross-family review rules.

## Decision

1. **Canonical model family classifier (`src/shared/model-family.ts`)**: `modelFamily(engine, model)` normalizes provider prefixes (`anthropic/`, `openai/`, `google/`, `xai/`), unwraps wrapper prefixes (`openrouter/`, `opencode/`, `azure/`, `bedrock/`, `vertex/`), matches whole model tokens, and falls back to single-family engine defaults for display. For security/review enforcement, `strictModelFamily(engine, model)` recognizes only known `PROVIDER_PREFIXES`, `TOKEN_TO_FAMILY` tokens, and strictly single-family engines (`claude`, `codex`): unknown provider prefixes (e.g. `gateway/custom-model`) and multi-family engines without an explicit model return `null`. `reviewFamilyBlocked(reviewer, author)` fails closed whenever either strict family is `null` or both match.
2. **Cross-family review exclusion (`catalog.ts`, `one-review.ts`, `model-levels.ts`)**:
   - `authorOfReview(reviewOf, runs, chats)` resolves the reviewed run's `{ engine, model }` without falling back to the chat's current model when a historic run recorded `model: null`; it validates certainty via `strictModelFamily` and returns `null` (fail closed) whenever the author's family is unknown.
   - When `excludeAuthor` is present (wired from `reviewOf` in `wiring.ts`, `appctl/tools.ts`, `credit-wait.ts`, `engine-now.ts`, and `delegation.ts`), `catalog.ts` rejects any candidate where `reviewFamilyBlocked(x, excludeAuthor)` is true (`stessa famiglia dell’autore (...)`, mapped to `SkipNote` `kind: 'review'`).
   - Exclusion applies even past `engineThresholds`: an `'over'`-threshold engine of another family is preferred over an excluded same-family candidate.
   - If no other-family candidate is usable (`!got`) or all other-family candidates are at 100% limit (`got.allOut && excludeAuthor`), `catalog.resolve` throws `NoEngine` naming the excluded family and telling the caller to ask the user rather than silently falling back. There is no same-family override.
   - Review reuse (`app_assign_task`, `agent_assign_task`, `app_continue_chat`) checks `reviewFamilyBlocked` against the current work's run and keeps the `reviewOf` link on the next run; `agent_assign_task` takes no explicit `reviewOf` override and only follows the same reviewed work and its successors (`successorIn`). Reuse is refused (directing to a fresh review chat with `freshReview: true`) whenever either family is unknown or both match.
3. **Validated per-task `routing` on `agent_delegate` (`discovery.ts`, `delegation.ts`, `catalog.ts`)**:
   - `agent_delegate` accepts optional `tasks[i].routing: { engine?, model?, effort? }` validated by `taskRoutingOf` against the catalog's models and supported efforts (no bare top-level `engine`/`harness`/`model`/`userModel` fields).
   - `delegation.ts` refuses `routing.engine` if it is in the work tree's `exclude` (ADR 0359), and refuses `routing` on `reviewOf` if `routing.model` or a single-family `routing.engine` matches `authorOfReview`'s family.
   - `catalog.resolve` handles `req.taskRouting` (`model`: single candidate; `engine`-only: filtered level candidates or `tierModel` fallback) without `USER_ASKED`, `ignoreError`, or delegator price ceiling, and `wiring.ts` does not overwrite `req.taskRouting` with tree/inherited `userModel`.

## Consequences

- Independent reviews (`reviewOf`) are enforced across model families regardless of which engine hosts the model, and never silently degrade to same-family under threshold pressure or 100% exhaustion.
- `agent_delegate` supports explicit per-task `routing` while preserving tree-level `exclude` and cross-family review guarantees.
