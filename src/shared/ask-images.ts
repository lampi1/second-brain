// Which local images a question or chat message names and how they merge with a brief's images (ADR 0382).
// Pure regexes, path decoding, canonical order, case/slash-normalized dedup, and MAX_ASK_IMAGES cap shared identically
// by main (shared/yes-no.ts, main/genui/artifacts.ts) and renderer (lib/askImages.ts, lib/question-visuals.ts,
// lib/pathPatterns.ts, RequestPanel.tsx) so main validates the exact slice the renderer displays.
// Pinned by test/unit/askImages.test.ts, test/unit/question-visuals.test.ts, test/unit/yes-no.test.ts, and test/unit/genui.test.ts.

/** Start of a Windows absolute path. */
export const DRIVE = String.raw`[a-zA-Z]:[\\/]`;
/** Start of a macOS/Linux absolute path under a usual root (never an API route like /api/v1/x.json). */
export const POSIX_ROOT = String.raw`\/(?:Users|home|tmp|private|var\/folders|Volumes|opt|mnt|media|srv|root)\/`;
/** Start of a local path of any OS. */
export const LOCAL_START = `(?:${DRIVE}|${POSIX_ROOT})`;

/** At most this many deduplicated images are shown on a question (or validated by the gate). */
export const MAX_ASK_IMAGES = 8;

export interface AskImage { path: string; caption: string }
export interface BriefImageInput { path: string; caption?: string }
export interface QuestionImageTextInput {
  question?: string;
  options: readonly { label: string; description?: string }[];
}

const EXT = String.raw`\.(?:png|jpe?g|webp|gif)`; // GIF since ADR 0382 (animated ones play in the thumbnail)
const MD_IMG = new RegExp(String.raw`!\[([^\]\n]{0,200})\]\(\s*<?((?:(?:file:\/\/\/)?${DRIVE}|(?:file:\/\/)?${POSIX_ROOT})[^)>\n]*?${EXT})>?\s*\)`, 'gi');
const FILE_URL = new RegExp(String.raw`file:\/\/(?:\/${DRIVE}|${POSIX_ROOT})[^\s<>"'\`)\]]*?${EXT}\b`, 'gi');
const BARE = new RegExp(String.raw`(?<![\w/\\:])${LOCAL_START}[^\s<>"'\`|*?)\]]*?${EXT}\b`, 'gi');

const fileName = (p: string): string => p.split(/[\\/]/).pop() ?? p;

/** A file: URL or a matched path → the plain path: Windows paths with backslashes, POSIX paths as they are. */
export function plainPath(p: string): string {
  let x = p;
  if (/^file:/i.test(x)) {
    x = x.replace(/^file:\/\//i, '');
    try { x = decodeURIComponent(x); } catch { /* as is */ }
    if (/^\/[a-zA-Z]:[\\/]/.test(x)) x = x.slice(1);
  }
  return /^[a-zA-Z]:[\\/]/.test(x) ? x.replace(/\//g, '\\') : x;
}

/** Case- and slash-normalized dedup key (C:\a\x.png == C:/a/x.png == file:///C:/a/x.png). */
export const askImageKey = (p: string): string => plainPath(p.trim()).replace(/\\/g, '/').toLowerCase();

/** The images named in these texts, in order (markdown, file://, bare), without repeats (at most MAX_ASK_IMAGES). */
export function imagesIn(texts: readonly { text: string; caption?: string }[]): AskImage[] {
  const out: AskImage[] = [];
  const seen = new Set<string>();
  const add = (raw: string, caption: string) => {
    const p = plainPath(raw.trim());
    if (!p) return;
    const k = askImageKey(p);
    if (seen.has(k) || out.length >= MAX_ASK_IMAGES) return;
    seen.add(k);
    out.push({ path: p, caption: caption.trim() || fileName(p) });
  };
  for (const t of texts) {
    if (!t.text) continue;
    let rest = t.text.replace(MD_IMG, (_m, alt: string, src: string) => { add(src, alt || t.caption || ''); return ' '; });
    rest = rest.replace(FILE_URL, m => { add(m, t.caption ?? ''); return ' '; });
    for (const m of rest.matchAll(BARE)) add(m[0], t.caption ?? '');
  }
  return out;
}

/** Question + option image texts fed to imagesIn in canonical field order (question, then option label & description). */
export function questionInlineImages(q: QuestionImageTextInput | undefined, bareCaption?: (label: string) => string): AskImage[] {
  if (!q) return [];
  const cap = (label: string) => (bareCaption ? bareCaption(label) : label);
  return imagesIn([
    { text: q.question ?? '' },
    ...q.options.flatMap(o => [{ text: o.label, caption: cap(o.label) }, { text: o.description ?? '', caption: cap(o.label) }]),
  ]);
}

/** Unique plain inline image paths named across question(s), in exact imagesIn order and capped at MAX_ASK_IMAGES. */
export function inlineImageRefs(qs: readonly QuestionImageTextInput[]): string[] {
  return imagesIn(
    qs.flatMap(q => [{ text: q.question ?? '' }, ...q.options.flatMap(o => [{ text: o.label }, { text: o.description ?? '' }])]),
  ).map(i => i.path);
}

/** Canonical displayed image slice (brief images first so noisy inline text cannot crowd them out, then inline images),
 *  deduped with askImageKey and capped at MAX_ASK_IMAGES. Shared by main's briefVisuals and renderer's questionVisuals. */
export function mergeQuestionImages(
  briefImages: readonly BriefImageInput[] | undefined,
  inlineImages: readonly (string | AskImage)[] | undefined,
): AskImage[] {
  const out: AskImage[] = [];
  const seen = new Set<string>();
  const push = (path: string, caption?: string) => {
    const trimmed = path.trim();
    if (!trimmed || out.length >= MAX_ASK_IMAGES) return;
    const k = askImageKey(trimmed);
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ path: trimmed, caption: caption?.trim() || fileName(trimmed) });
  };
  for (const im of briefImages ?? []) push(im.path, im.caption);
  for (const im of inlineImages ?? []) {
    if (typeof im === 'string') push(im);
    else push(im.path, im.caption);
  }
  return out;
}

/** A text without its markdown images (they show as thumbnails), spaces tidied. */
export const withoutImages = (text: string): string => text.replace(MD_IMG, ' ').replace(/[ \t]{2,}/g, ' ').trim();

/** A text without any local image ref (markdown, file:// or bare), for question length and vagueness checks. */
export const withoutImageRefs = (text: string): string =>
  text.replace(MD_IMG, '').replace(FILE_URL, '').replace(BARE, '');
