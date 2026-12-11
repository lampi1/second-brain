# ADR 0382 · Question visuals, short choices, no last message, and sticky Fast mode

Date: 2026-12-11 · Status: accepted · Amends: ADR 0135 (question gate), ADR 0150 (decision card brief), ADR 0296 (Orchestrator Fast / Plan modes), ADR 0376 (question details and phone delivery)

## Context

- Agents frequently ask the user to approve slides, screenshots, or before/after comparisons without attaching the visual, or attach images that only appear after opening the full `DecisionCard`—never in the collapsed Orchestrator row or in `Dettagli`.
- Slide decks (`.pptx`) could only open as text; questions had no browsable image deck, and animated GIFs were refused by `ask-image.ts`, `askImages.ts`, and `preview-raster.ts`.
- Question details repeated an `"Ultimo messaggio della chat"` excerpt that often carried unrelated context.
- Every question was forced into `Sì` / `No`, and `QUESTION_RULE` stated `≤120` chars while `yes-no.ts` enforced `MAX_QUESTION_CHARS = 160`.
- The Orchestrator `Fast` toggle reset after every send, forcing the user to click it repeatedly instead of keeping it on until turned off.

## Decision

1. **Question visuals everywhere (`QuestionVisuals.tsx`, `SlideDeck.tsx`, `lib/question-visuals.ts`, `ask-image.ts`, `genui.ts`)**:
   - `UiBrief` adds `slides?: string[]` (up to `SLIDES_MAX = 20` exported image pages per deck), validated by `artifacts.ts` `imageProblem` just like `images`.
   - `ask-image.ts`, `lib/askImages.ts`, `lib/avatar-raster.ts`, and `lib/preview-raster.ts` accept `GIF` (`image/gif`) alongside PNG, JPG, and WebP for question previews (avatars still refuse GIF).
   - `questionVisuals(req, items)` computes one deduplicated set of images (including before/after pairs with `Prima / Dopo`) and slides from the question, its options, and its attached `brief`, rendered by `QuestionVisuals` in the collapsed Orchestrator row (`size="s"`), `QuestionDetails` (`size="l"`), and `DecisionCard` / `BriefEvidence` (`SlideDeck` + `AskImages`). `SlideDeck` supports browsing (`‹ n / total ›`, `← →`, and `ImageZoom`).
2. **Visual gate and 2–4 short choices across all engines (`shared/yes-no.ts`, `claude.ts`, `acp.ts`, `codex.ts`, `ask-tool.ts`, `lib/quick-choice.ts`, `OrchAskCard.tsx`, `phone-port.ts`, `buttons.ts`)**:
   - `MAX_QUESTION_CHARS` is aligned to `120` everywhere (`QUESTION_RULE`, `YESNO_REFUSAL`, `notYesNoWhy`).
   - Beside plain `Sì` / `No` approvals (which still require a `brief` unless a 2-option tool label is mapped), single-choice questions with `2–4` short options (`MAX_OPTION_CHARS = 40`, exactly one marked `(consigliato)`, not a bare approval pair) pass `choiceShape`, render one button per option plus `Altro…` (free answer) on the collapsed row, and offer buttons on Telegram (`PhoneDecidable.options`, `answerChoiceFromPhone`) and plain-text options on Remote Control.
   - `visualQuestion(qs)` detects questions asking to review/approve a visual without an image ref in text/options or `briefVisuals`; `claude.ts`, `acp.ts` (`cursor/ask_question` and `ask_user`), and `codex.ts` (`item/tool/requestUserInput`) refuse with `VISUAL_REFUSAL` (after `BRIEF_GRACE_MS` when a parallel `brief` may still arrive) up to `YESNO_RETRIES`. `ask_user` also supports optional `options` (2–4 short choices).
3. **Remove `"Ultimo messaggio della chat"` (`QuestionDetails.tsx`, `orch-chat.css`, `chat.{it,en,de}.ts`)**:
   - `detailsOf` drops `last`; `QuestionDetails` renders visuals, `why`, `done`, and `ifYes`/`ifNo` (or choice option descriptions) without the last-message excerpt or its i18n keys.
4. **Sticky `Fast` mode (`lib/send-mode.ts`, `ChatInput.tsx`, `app.css`)**:
   - `Fast` persists in `localStorage` (`FAST_KEY = 'sb.chat.fast-on.v1'`) across sends, chat switches, and app restarts until the user clicks it off, highlighted on `.composer-box.is-fast` (`data-fast="on"`). `Plan` stays one-shot per message (`modeOn`), temporarily overriding `Fast` for a single send and restoring `Fast` afterward when `Fast` is on.

## Consequences

- Agents must attach visuals when asking for visual approvals on any engine, and can present 2–4 short choices directly on Orchestrator rows and Telegram without losing free-text answers.
- `MAX_QUESTION_CHARS = 120` and `MAX_OPTION_CHARS = 40` are enforced identically by the prompt rule, all engine gates, and the UI cards.
- `Fast` behaves as a persistent user toggle on the Orchestrator input while `Plan` remains per-message.
