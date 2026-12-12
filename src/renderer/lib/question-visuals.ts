// What a question to the user shows to look at (ADR 0382, Group Q point 1): the brief's images first (so noisy inline
// text cannot push them past the 8-image cap), then unique images named in the question and its options, plus the
// brief's slide deck. Uses @shared/ask-images so main's visual gate and the renderer validate/display the exact same slice.
// Used by components/QuestionVisuals.tsx and DecisionCard.tsx; pinned by test/unit/question-visuals.test.ts.
import type { ChatItem, PendingRequest, UiBrief } from '@shared/contract';
import { mergeQuestionImages, questionInlineImages, type AskImage } from '@shared/ask-images';

export interface QuestionVisualSet { images: AskImage[]; slides: string[] }

/** The brief attached to this question (the last one), or null. */
export function questionBrief(req: Pick<PendingRequest, 'id'>, items: readonly ChatItem[] | undefined): UiBrief | null {
  const art = (items ?? []).filter((i): i is Extract<ChatItem, { kind: 'artifact' }> => i.kind === 'artifact' && i.askId === req.id && i.ui.component === 'brief').pop();
  return art ? art.ui.props as UiBrief : null;
}

/** The images and slides of a question: the brief's images first, then its text/options' unique ones, capped at 8 images. */
export function questionVisuals(req: Pick<PendingRequest, 'id' | 'questions'>, items: readonly ChatItem[] | undefined): QuestionVisualSet {
  const q = req.questions?.[0];
  const brief = questionBrief(req, items);
  const images = mergeQuestionImages(brief?.images, questionInlineImages(q));
  return { images, slides: [...(brief?.slides ?? [])] };
}

/** Anything to look at. */
export const hasVisuals = (v: QuestionVisualSet): boolean => v.images.length > 0 || v.slides.length > 0;

/** The slide index after a step, kept inside the deck (no wrap: the ends are the ends). */
export const stepSlide = (index: number, step: number, count: number): number => Math.max(0, Math.min(count - 1, index + step));
