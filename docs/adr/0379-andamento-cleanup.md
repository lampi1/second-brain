# ADR 0379 · Andamento keeps only Manutenzione and Qualità; the maintenance makes skills only

Date: 2026-11-29 · Status: accepted (owner, thread «Ripulire la sezione Andamento», 2026-11-29: «pulizia profonda della
sezione andamento, tieni solo le cose realmente utili… apprendimento non si capisce nulla, sistema la manutenzione
rendila veramente efficace quello che deve fare è proporre nuove skill o modificarne di vecchie in base all'utilizzo
lettura delle chat per capire tipo se l'utente chiede spesso la stessa cosa… migliora la UI di quella sezione che è un
casino»; «la sezione costi o la rendi utile a tutte le harness oppure rimuovila e tieni solo il calcolo interno»; «Anche
uso non serve»; «Non lasciare refusi nel codice e nelle skill») · Supersedes: ADR 0195 (candidate brain and role
reflection), ADR 0320 (one line of an always-loaded file as a research finding) · Partly supersedes: ADR 0094 (the
themes), ADR 0109 (the Apprendimento page), ADR 0153 (the app ideas and rules a research proposed), ADR 0186 (the lesson
counts on Apprendimento), ADR 0192 (the research reading the logs), ADR 0202 (the Costi, Apprendimento and Uso tabs and
the usage counter)

## Context

Andamento had four tabs. Costi read only Claude's costs (`ops/tools/cost.mjs`): on his PC the other engines showed
nothing, so for a multi-engine app the page was half true. Apprendimento showed curves, verdicts and lesson counts the
owner could not read. Uso counted page opens and clicks for a decision nobody made from it. Qualità carried, under its
three numbers, the proposals row, the human feedback, the errors' themes and the app's own errors, most of them empty or
repeated elsewhere. The maintenance research proposed skills, rules, one line of an always-loaded file, app ideas, a
candidate brain and a role trial: too many kinds, and the one thing the owner wants, skills made from how he really
works, was one among them.

## Decision

1. **Andamento has two tabs** (`components/andamento/AndamentoPage.tsx`, `lib/andamento.ts`): **Manutenzione** (the
   default) and **Qualità**. The old ids `costi`, `uso`, `apprendimento` and `memoria/apprendimento` open Manutenzione;
   `qualita`, `classificatori`, `confronto` and G Q open Qualità. G J (Apprendimento) is gone.
2. **Manutenzione** (`components/andamento/MaintenanceTab.tsx`, IPC `maintenance:overview` →
   `ResearchService.overview()`):
   - the last maintenance, its cost and the skills it made; «Avvia manutenzione», or while it works what it spent and
     «Ferma»;
   - **«Richieste che ripeti»** (`brainmodel/repeats.ts`, zero tokens): the user's own messages of the last 30 days
     grouped by shared words (at least 3 messages on 2 local days), each group with examples and the skill whose name
     and description share most of its words, or «nessuna skill». Only what the user typed: no relay, no app note («[…»), no
     app plan line, no chat the app, the Orchestrator or a parent started (a replay, a delegation). The research pack
     gets them scrubbed whole, before they are cut; the tab reads them at most every 10 minutes and only while open;
   - **«Cosa ha cambiato»**: every change the maintenance made in 30 days (not the user's own, not the app's migration
     or upgrade), a skill with its uses since (runs that loaded it), each with «Annulla» (the change log's rollback).
     This is the one place where the maintenance's work is taken back;
   - how many maintenance cards still wait, with a link to Memoria → Proposte.
3. **Qualità** keeps its three numbers and the errors that repeat, by pattern. The proposals row, the human feedback
   (`FeedbackOrigins`), the errors' themes (`dashboard/Themes.tsx`, `/api/themes`, `search/hybrid/themes.ts`) and the
   app's own errors (`dashboard/AppErrors.tsx`) are removed; the error recall keeps only the error lines it needs
   (`search/hybrid/error-lines.ts`).
4. **No costs page.** Costi, its charts and cost facts are removed. Costs stay an internal calculation (estimates, the
   agents' metrics, the morning brief, the top bar's live costs).
5. **No usage counter.** Uso, `main/use-counter.ts`, `renderer/lib/use-counter.ts`, the `usecount:*` IPC, the
   `data-track` clicks and the app_guide entry are removed. The `use_counts` table already in `app.db` is left as it is:
   nothing reads or writes it.
6. **The maintenance makes skills only.** The research's method says it (`research-prompt.ts`) and its tool takes only
   `skill` and `forget` (`RESEARCH_TOOL_KINDS`). Its pack reads the summary, «repeats», the roles' noted lessons and the
   conversations since the previous maintenance. A skill it creates or changes applies by itself from the first card
   (`proposals/policy.ts`: source research, group skill), with «Annulla»; it asks again when more than 5% of the last
   20 auto cards were undone. A skill to forget is always asked. Rules, always-loaded lines, app ideas, the candidate
   brain (`research-candidate.ts`, `userData/brain-candidates/`) and the role trial (`role-reflect.ts`) are removed. The
   free part of the pass stays: the brain jobs, the lint cards, the log bug cards (`log-scan.ts`, opened on GitHub on
   the user's yes) and the «riuscito se…» check, now with one criterion per change.

## Consequences

- Removed code has no residue: components, styles, i18n keys, IPC channels, contract types, tests, the concept guide
  and app_guide were cleaned with it; a scan of i18n keys and of files nothing imports found nothing new.
- Old links and keys still land on a tab. A change made by the maintenance is undone only from Manutenzione (or its
  card, while it is on the deck); a memory change also from Memoria → Diario.
- Open cards of the older maintenance that this one cannot carry out (held for the candidate brain, tied to a role, a
  rule change or a rule to forget) are dropped when its file is read; decided ones stay as history. A new skill the
  research writes whole keeps its own frontmatter (one header, its own description).
- The top bar's «Tutte (N)» opens the day's whole cost list in place (it opened Costi).
- Not tried on the owner's PC yet: the repeated requests come from his real chats and their grouping is lexical, so
  near-synonyms stay apart; an agent's mail rebuilt from an engine transcript after a restart may carry no `from` and
  count as the user's.
