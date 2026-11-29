// The dated lines of ai-errors.md ("- 2026-10-17 14:08 · who · area · kind · detto: … · vero: …"), one entry each, read
// from the hybrid index's chunks or from the file itself. The error recall (recall.ts) and the correction detector
// (corrections.ts) embed their text; HybridSearch (service.ts) feeds them.
import type { ChunkRow } from './store';

/** The brain file that holds the logged errors. */
export const ERRORS_FILE = 'ai-errors.md';
/** One error line, by its 1-based line in the file. */
export interface ErrorEntry { line: number; text: string; day: string | null }

/** One entry per dated list line; a chunk holding two short lines gives both, each line kept once. */
export function errorEntries(rows: Pick<ChunkRow, 'line' | 'text'>[]): ErrorEntry[] {
  const out: ErrorEntry[] = [], seen = new Set<number>();
  for (const r of rows) {
    r.text.split('\n').forEach((l, i) => {
      const m = l.match(/^- (\d{4}-\d{2}-\d{2})\b/);
      if (!m || seen.has(r.line + i)) return;
      seen.add(r.line + i);
      out.push({ line: r.line + i, text: l.slice(2).replace(/^\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?\s*·\s*/, '').trim(), day: m[1]! });
    });
  }
  return out;
}
