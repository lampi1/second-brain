# ADR 0390 · The user's «Sì» to a named action is not voided by app news or agents' mail, only by his own words

Date: 2026-12-11 · Status: accepted (owner, 2026-12-11: a message written by the app or by an agent never cancels the
user's Sì; only his own later message or a different action does; owner, 2026-12-13: connector `test` no longer asks for
consent at all, while awaiting connectors stay refused and strict actions keep the named-Sì rule) · Amends: ADR 0371 (strict changes) · Builds on:
ADR 0149, ADR 0207, ADR 0361

## Context

The Orchestrator's `app_config` connector `test` on an MCP connector was refused three times although the user had
answered «Sì» to the Orchestrator's question. The refusal said «senza nessun altro messaggio dopo (né di agenti né
dell'app)»: working chats kept sending automatic news to the Orchestrator, and each one voided the «Sì».

The check is `userAsked` (`src/main/appctl/user-words.ts`) through `asked` (`src/main/appctl/config.ts`). ADR 0371 made
a *strict* change (what widens what agents may do: connectors, undos, the profile, protected settings, a role's tools,
permissions and text) hold only while the chat's latest `'user'` item is not newer than the proof. App news and agents'
mail land as `'user'` items, so any of them after the «Sì» voided it. The reason (review of #492): an agent's mail
carrying an injected request must never count as the user's consent. With a generic proof («the user said yes to
something recently»), a mail arriving after the «Sì» could steer the Orchestrator into a different strict action that
the same proof would allow.

Settings and role fields already had a narrower proof (ADR 0361): a «Sì» whose card names that very change, word for
word (`names`), passes whatever came after it. The connector actions, the undos and the profile did not.

## Decision

1. Every strict action that goes through `asked` now has its canonical sentence, the same kind ADR 0361 gives a setting:
   `Togli il connettore «X».`, `Aggiungi il connettore «X».`,
   `Connettore «X», <campo>: <valore>.` (env and headers by their names only, never a value),
   `Connettore «X», accesso di <ruolo>: <valore>.`, `Annulla la modifica <id> dei connettori.`,
   `Annulla la modifica <id> delle impostazioni.`, `<Ruolo>: torna alla versione <n>.`,
   `Il mio profilo, <campo>: <valore>.`, and the setting's own sentence for a folder setting.
   (Connector `test` initially used `Prova il connettore «X».` too, until the owner decided on 2026-12-13 that testing an already-activated connector needs no consent.)
2. When `userAsked` fails, a recent «Sì» (10 minutes, `CONFIG_ASK_MIN`) whose card holds that sentence as one sentence
   is the proof, whatever the app or an agent wrote after it. It is spent with the action: one yes, one action.
3. Only the user's own later words end that «Sì» (`userWords`: a message he typed on the PC, or one from the phone; never
   app news nor an agent's mail): he may have changed his mind. This now holds for the ADR 0361 path of settings and
   role fields too (it used to ignore his later words).
4. The refusal gives the Orchestrator the exact sentence to put in its question.

What stays: the generic proof (`userAsked`) is unchanged, strict included (nothing but his words since); an action
whose «Sì» names something else is refused (a «Sì» for action A never allows action B); every action that needed the
user's ask still needs it; a connector the Orchestrator added or repointed still waits for the user's own «Attiva»;
the Orchestrator's own tools and permission ceiling stay the user's click.

## Consequences

- An injected request after the «Sì» can only make the Orchestrator do the very action the user read and approved.
- The Orchestrator must phrase its question with the sentence the refusal gives; a paraphrase is no proof (as in ADR
  0361), so the first refusal costs one more question.
- A typed message followed by news is still no proof for a strict action (free text is not matched to an action).
- Residual, unchanged by this ADR: while nothing but his words came after a generic «Sì», `userAsked` still lets it
  stand for any strict action in its window, not only the one the question named.
