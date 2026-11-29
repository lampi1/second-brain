# ADR 0378 · The app never asks what the user's job is: no work profile, no role in me.md

Date: 2026-11-29 · Status: accepted (owner, 2026-11-29: «in fase di setup togli tutto il discorso profilo dell'utente,
non serve sapere se è dev QA PO CTO ecc., tieni semplice, niente refusi» and «anche dalle impostazioni ovviamente») ·
Amends: ADR 0279 (setup), ADR 0149 (app_config view area)

## Context

The app still kept two notions of who the user is at work: the «Il mio profilo di lavoro» picker in Settings → Il mio
spazio (Dev, QA, PO, CTO: meant to choose the rail's pages, wired to nothing any more) and a free-text role in me.md
(«Name, role. Language: …», filled with «Da conoscere insieme» by a fresh brain, editable in Settings → Il mio
profilo, asked by `install.mjs --role`). The setup draft also carried the six-step wizard's job questions (work type,
goals, tools, reply style, work areas) that ADR 0279 had stopped asking. The vision called the app «role-first» with
role profiles on the horizon.

## Decision

1. **No work profile.** The picker, `shared/work-profiles.ts`, the `workProfile` preference and the `workProfile` key
   of app_config's view area are removed; a saved `workProfile` is dropped when the preferences are read. The view
   area keeps `density` only.
2. **No role in me.md.** A new brain writes «Name. Language: x in chat.»; the template, `install.mjs` (`--role`),
   the stored template values (`ROLE`), Settings → Il mio profilo and app_config's profile area have no role. A brain
   made before keeps its «Name, role. Language: …» line as written: the app reads the language from it, a rename or a
   language change keeps the rest of the line, and the role is never shown or written. Only the placeholder a fresh
   brain wrote there («Da conoscere insieme», «To discover together», «Gemeinsam herauszufinden») is dropped at the
   next rewrite of that line: it was never the owner's words.
3. **The setup keeps only what it asks**: its moment, the engines, the name and the chat language. A `setup.json`
   saved before drops the old fields (work, goals, tools, reply style, role, work areas) when read, without refusing
   the file.
4. **The vision** says the app adapts by talking, never by a job profile; «Role profiles» leave the horizon.

The agents' roles (the Orchestrator, the Strategist, the Scout and the others) are untouched: they are the agents'
jobs, not the user's.

## Consequences

- Fewer fields and strings, and nothing to keep in sync with the rail's pages.
- The agents learn what the user does from their requests, `now.md` and the journal, as they already did.
- An old me.md keeps a role its owner wrote until the user or the brain-edit skill removes it; the app does not
  rewrite the user's file for it.
