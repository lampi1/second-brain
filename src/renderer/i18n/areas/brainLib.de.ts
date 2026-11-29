// German (de-AT) UI texts of the "brainLib" area (ADR 0057): the same keys as brainLib.it.ts (typed by it), spread into de.ts.
import type { brainLibIt } from './brainLib.it';

export const brainLibDe: typeof brainLibIt = {
  // stats.ts
  'brainLib.stats.trendStable': 'stabil',
  'brainLib.stats.trendUp': 'steigend',
  'brainLib.stats.trendDown': 'sinkend',
  'brainLib.stats.trendNoData': (p: { value: string; before: string }) => `${p.value}; ${p.before} keine Daten zum Vergleichen`,
  'brainLib.stats.trendWithData': (p: { word: string; cur: string; prev: string }) => `${p.word}: ${p.cur} gegenüber ${p.prev}`,
  // Markdown.tsx
  'brainLib.markdown.copyBlock': 'Kopieren',
  'brainLib.markdown.copyBlockTitle': 'Block in die Zwischenablage kopieren',
  'brainLib.markdown.blockCopied': 'Kopiert',
  'brainLib.markdown.blockCopiedToast': 'Block kopiert',
  'brainLib.markdown.copyFailed': 'Kopieren fehlgeschlagen',
};
