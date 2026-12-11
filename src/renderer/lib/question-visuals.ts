// What a question to the user shows to look at (ADR 0382, Group Q point 1): the images named in the question and in its
// options (lib/askImages.ts) plus the images and the slide deck of the brief attached to it (show_ui brief, ADR 0150).
// The same set wherever the question appears: the closed row of the Orchestrator's list (small thumbnails), its
// «Dettagli» and the open card (large, the deck browsable). Pure, so the three places cannot disagree.
// Used by components/QuestionVisuals.tsx and DecisionCard.tsx; pinned by test/unit/question-visuals.test.ts.
import type { ChatItem, PendingRequest, UiBrief } from '@shared/contract';
import { imagesIn, type AskImage } from './askImages';

export interface QuestionVisualSet { images: AskImage[]; slides: string[] }

const MAX_IMAGES = 8;

/** The brief attached to this question (the last one), or null. */
export function questionBrief(req: Pick<PendingRequest, 'id'>, items: readonly ChatItem[] | undefined): UiBrief | null {
  const art = (items ?? []).filter((i): i is Extract<ChatItem, { kind: 'artifact' }> => i.kind === 'artifact' && i.askId === req.id && i.ui.component === 'brief').pop();
  return art ? art.ui.props as UiBrief : null;
}

/** The images and slides of a question: its own text and options first, then its brief's; no repeats, at most 8 images. */
export function questionVisuals(req: Pick<PendingRequest, 'id' | 'questions'>, items: readonly ChatItem[] | undefined): QuestionVisualSet {
  const q = req.questions?.[0];
  const own = q ? imagesIn([{ text: q.question }, ...q.options.flatMap(o => [{ text: o.label, caption: o.label }, { text: o.description ?? '', caption: o.label }])]) : [];
  const brief = questionBrief(req, items);
  // one file named C:\a\x.png in the question and C:/a/x.png in the brief is one image
  const keyOf = (p: string) => p.replace(/\\/g, '/').toLowerCase();
  const seen = new Set(own.map(i => keyOf(i.path)));
  const images = [...own];
  for (const im of brief?.images ?? []) {
    const k = keyOf(im.path);
    if (seen.has(k) || images.length >= MAX_IMAGES) continue;
    seen.add(k);
    images.push({ path: im.path, caption: im.caption?.trim() || (im.path.split(/[\\/]/).pop() ?? im.path) });
  }
  return { images, slides: [...(brief?.slides ?? [])] };
}

/** Anything to look at. */
export const hasVisuals = (v: QuestionVisualSet): boolean => v.images.length > 0 || v.slides.length > 0;

/** The slide index after a step, kept inside the deck (no wrap: the ends are the ends). */
export const stepSlide = (index: number, step: number, count: number): number => Math.max(0, Math.min(count - 1, index + step));
