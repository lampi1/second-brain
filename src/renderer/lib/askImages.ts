// Which images a question shows (ADR 0382): re-exported from @shared/ask-images so renderer components
// (AskContext.tsx, RequestPanel.tsx, WorkApproval.tsx, ChoiceCard.tsx) share the exact extractor, order, dedup, and 8-image cap
// enforced by main. Pure: main reads the files (app:askImage, main/ask-image.ts). Pinned by test/unit/askImages.test.ts.

export { MAX_ASK_IMAGES, imagesIn, withoutImages, type AskImage } from '@shared/ask-images';
