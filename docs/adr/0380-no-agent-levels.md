# ADR 0380 · No agent levels and no nightly review; plain agent cards

Date: 2026-11-29 · Status: accepted (owner, thread «Ripulire la sezione Andamento», 2026-11-29: «i livelli degli agenti
non salgono in maniera omogenea e non si capisce come vengono calcolati niente revisione notturna… togli completamente
la gestione del livello… e togli dal readme che ogni agente ha un vizio, non serve scriverlo. Pulizia e semplicità»;
«anche la scritta personalizzato dagli agenti toglila»; «nel readme mi piaceva il prompt da dare all'proprio agente di
fiducia per clonare e far partire l'app, niente versione demo»; «Non lasciare refusi nel codice e nelle skill») ·
Supersedes: ADR 0203 (the nightly sampled review), ADR 0114 (the judging switch) · Partly supersedes: ADR 0100, 0125
and 0131 (the levels and their XP), ADR 0170 (the reviews switch)

## Context

Every agent card carried a level («Lv 7 Praticante · 124 XP») from the XP of its verified successes, each sized by the
job (ADR 0131), with a bar to the next level. The levels rose unevenly from role to role (a Scout under a Strategist
earns only through its parent's verdict, a Sentinel only when what it judged is judged again) and the owner could not
tell how they were computed. The nightly review that was meant to feed them (ADR 0203: a hidden Sentinel run on a
sample, under a daily cap) spent tokens, and since 2026-11-26 it was already off in code (`judging: () => ({ on: false
})` in `wiring.ts`), which also stopped the receipts' free verdicts it recorded first.

## Decision

1. **No levels and no XP.** `agents/xp.ts`, `agents/level-diagnosis.ts`, `agents/levels-cli.ts`, `scripts/levels.mjs`
   and `npm run levels` are gone. `AgentStanding` keeps `runs`, `wins` (verified successes only), the performance with
   its ± and the per-model rows (ADR 0284); `xp`, `level`, `levelAt`, `nextAt`, `progress` are gone. The rollups keep
   their wins (`earnedWins`, `decisionWins`); a stored `xp` or `decisionXp` is dropped when read (`runs.ts readTally`).
2. **No nightly review and no switch.** `agents/judge-sample.ts` becomes `agents/run-verdicts.ts`: every 5 minutes, and
   5 s after a run ends, the receipts decide the finished runs nobody judged (ADR 0130: the project's checks after the
   last change, the report agreeing), at zero tokens; a review chat from before ADR 0203 is still recorded when it ends.
   It runs in the user's own app and never in the test suites (`runVerdictsOn`). Gone: the sample, the batch, its
   prompt and parser, the cost estimate (`agents:judgingEstimate`), `JudgingSwitch.tsx`, `shared/judging.ts`, the
   settings `judging`, `judgingSince`, `judgingCapUsd` (in `RETIRED_KEYS`: dropped from config.json at the next
   start), the batch's `reviewBatch` on a run (dropped when read) and its backing of a verdict (`batchBacks`). Old
   batch runs stay readable and count for nobody (`standing.ts counts`). The stored file keeps its name
   (`judge-samples.json`, version 3: only its reviews).
3. **The card's front** (`AgentCatalogCard.tsx`): the person, the name, the engines, the live status and the four run
   metrics. No level section and no «Personalizzato»/«Predefinito» label. The «?» beside «N ruoli · N al lavoro» is
   centred: the summary's span rule no longer reached the «?» mark inside the HelpTip button
   (`.catalog-count>span`).
4. **README**: the Quick start opens with a prompt to give one's own trusted agent (clone, install what is missing for
   the system, `npm run setup`, `build`, `start`, `doctor`); no `npm run demo` there, no vices sentence and pictures
   (`docs/vices/` removed), no «RPG levels»; the `agent-levels` screenshot is gone.

## Consequences

- A role's progress is what it really did: its ended runs, its verified successes, its costs; the role page shows the
  performance per model. Nothing spends tokens to judge a run.
- The receipts' verdicts run again (they were stopped with the switch on 2026-11-26), so runs whose checks passed get a
  verified success with no review.
- `npm run demo` stays for agents and the e2e (`docs/agents/commands.md`); the README no longer points users to it.
