# ADR 0392 · Credentials card: 1-hour ephemeral TTL, production badge in user-only card, and brain `credentialsResolver` hook

Date: 2026-12-16 · Status: accepted · Amends: [0367](0367-orchestrator-column-thin-rows-and-credential-card.md) · A rule-2 exception (`docs/agents/rules.md` §2).

## Context

- ADR 0367 introduced the Orchestrator's protected credentials card (`app_show_credentials`) backed by the brain's static
  credentials file with a 10-minute window and a production block.
- In practice, 10 minutes is often too short while working across environments, and many accounts live in external
  directories or environment stores rather than a static Markdown/JSON file.
- The user also needs to view production credentials on demand in the user-only card (with a clear visual distinction
  and optional non-secret status notes), while keeping automated browser typing (`fill_credential`) strictly limited to
  non-production accounts.

## Decision

1. **1-hour ephemeral window (`CREDENTIAL_CARD_MS = 60 * 60_000`).**
   - Cards stay live for 60 minutes across `shared/credential-card.ts`, `main/browser/card-gate.ts`,
     `renderer/components/CredentialCard.tsx`, and `chat.{it,en,de}.ts` / `shared/sys.ts`.
   - `cardGate` maintains an ephemeral in-memory map for on-demand entries, auto-purging expired entries both via timer
     and on every access, and clearing all entries and timers on shutdown. Resolved entries never touch disk.
   - Clipboard auto-restore (`CLIPBOARD_CLEAR_MS = 30_000`) and `app_screenshot` masking (`.oc-cred-val` +
     `data-shot-mask`) remain unchanged.

2. **Production entries allowed on the user-only card (`PRODUZIONE` badge + optional `note`).**
   - `app_show_credentials` accepts static or resolved production entries; `credentialCardItem` carries only opaque
     `entryId`, `group`, and optional non-secret `prod: true` / `note` metadata.
   - `CredentialCard.tsx` renders a clear `PRODUZIONE` badge (`PRODUCTION` / `PRODUKTION` in EN/DE) and a red-tinted
     border when `prod === true`, plus an optional non-secret `note` banner above the fields.
   - `fill_credential` (`siteCredential` and `linkSite` in `main/browser/logins.ts`) keeps its `looksProduction` guard
     completely unchanged.

3. **Generic brain-configured `credentialsResolver` hook (`main/browser/credential-resolver.ts`).**
   - `app_show_credentials` accepts `{ ref, env?, fresh? }`.
   - Unless `fresh === true`, main first matches the static `credentialsFile` (ensuring any `env` hint does not contradict
     the matched entry). If there is no single match, or `fresh === true`, and `<brain>/brain-settings.json` defines
     `credentialsResolver`, main invokes that script.
   - Path boundary: `credentialsResolver` MUST be a relative `.mjs` or `.js` path strictly inside `<brain>`, verified
     both lexically and after `realpathSync` symlink resolution.
   - Execution boundary: invoked only by main using `execFile` (`node` or Electron with `ELECTRON_RUN_AS_NODE=1`) with
     `[scriptPath, 'resolve']`, `shell: false`, `timeout: 15_000`, `maxBuffer: 256 * 1024`, `windowsHide: true`, writing
     `{ ref, env? }` as JSON to `stdin` and reading one JSON object from `stdout`.
   - Zero secret leaks: `stdout` is never logged or persisted; `ok: true` values go strictly to `cardGate`'s ephemeral
     in-memory map (with `url` rejecting any userinfo and `note` dropped if it contains the password). Static file
     `note` fields are never exported by `cardMatch` / `credentialCardItem`.
   - **Disambiguation exception (`kind: "ambiguous"`):** when multiple accounts match a reference, `formatResolverRefusal`
     returns a non-secret `ToolRefusal` with at most 10 candidates defensively whitelisted strictly to
     `{ ref, label, user, origin, note }` (`url` normalized to `origin` only, never path, query, or userinfo; never
     passwords or secrets) so the user can pick which account to display.

## Consequences

- For resolved entries (`ok: true`), agents never see URLs, usernames, or passwords in `app_show_credentials` tool
  results, chat items, transcripts, or logs; the only agent-visible account metadata is the explicit `ambiguous`
  candidate list (`{ ref, label, user, origin, note }`, max 10, zero passwords). `app_screenshot` masks `.oc-cred-val`
  (URL, user, password, and `.oc-cred-note`) fail-closed.
- `CredentialCard` click-to-copy (`credentials:copy`) works identically for both static file entries and live ephemeral
  entries while the card is active.
- Covered by unit tests in `test/unit/appctl-credential-card.test.ts`, `test/unit/credential-resolver.test.ts`,
  `test/unit/orch-column-render.test.ts`, `test/unit/ui-shot-mask.test.ts`, and `test/unit/tool-catalog.test.ts`.
