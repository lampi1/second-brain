// #490: efforts an engine's list learned for a model stay when a later list of the same engine says nothing about
// them (a Cursor session reports the efforts of its own model only), brain/models-seen.ts ModelsSeenStore.record.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ModelsSeenStore } from '../../../src/main/brain/models-seen';

const dirs: string[] = [];
const store = (): ModelsSeenStore => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-models-seen-'));
  dirs.push(dir);
  return new ModelsSeenStore(path.join(dir, 'cursor-models.json'));
};
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

describe('ModelsSeenStore.record keeps learned efforts (#490)', () => {
  it('a later list without efforts for an id keeps the ones learned before; each session adds its own model', () => {
    const s = store();
    s.record('cursor', [{ id: 'gemini-4-hydrogen', name: 'H', efforts: ['low', 'medium', 'high', 'xhigh'] }, { id: 'gemini-4-neon', name: 'N' }]);
    s.record('cursor', [{ id: 'gemini-4-hydrogen', name: 'H' }, { id: 'gemini-4-neon', name: 'N', efforts: ['low', 'high'] }]);
    expect(s.get().cursor?.ids).toEqual([
      { id: 'gemini-4-hydrogen', name: 'H', efforts: ['low', 'medium', 'high', 'xhigh'] },
      { id: 'gemini-4-neon', name: 'N', efforts: ['low', 'high'] },
    ]);
  });
  it('the file holds the merged list: a new store reads the efforts back', () => {
    const s = store();
    const file = path.join(dirs[0]!, 'cursor-models.json');
    s.record('cursor', [{ id: 'gemini-4-hydrogen', name: 'H', efforts: ['high'] }]);
    s.record('cursor', [{ id: 'gemini-4-hydrogen', name: 'H' }, { id: 'gpt-5.5', name: 'G' }]);
    expect(new ModelsSeenStore(file).get().cursor?.ids).toEqual([{ id: 'gemini-4-hydrogen', name: 'H', efforts: ['high'] }, { id: 'gpt-5.5', name: 'G' }]);
  });
  it('an explicit list of efforts wins, [] included; another engine keeps its own', () => {
    const s = store();
    s.record('cursor', [{ id: 'm', name: 'M', efforts: ['low', 'high'] }]);
    s.record('antigravity', [{ id: 'm', name: 'M' }]);
    s.record('cursor', [{ id: 'm', name: 'M', efforts: [] }]);
    expect(s.get().cursor?.ids).toEqual([{ id: 'm', name: 'M', efforts: [] }]);
    expect(s.get().antigravity?.ids).toEqual([{ id: 'm', name: 'M' }]);
  });
});
