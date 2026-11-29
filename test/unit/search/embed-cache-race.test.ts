// The text-vector cache of HybridSearch (regression of PR #18): two overlapping embeddings never get a text without a
// vector, even when the second one clears the cache (TEXT_VECS_MAX overflow) while the first awaits a batch.
import { describe, expect, it } from 'vitest';
import { HybridSearch } from '../../../src/main/search/hybrid/service';

const DIM = 8;
const unit = (axis: number) => { const v = new Float32Array(DIM); v[axis % DIM] = 1; return v; };
const texts = (tag: string, n: number) => Array.from({ length: n }, (_, i) => `errore ${tag} ${i}`);

describe('HybridSearch text-vector cache', () => {
  it('two overlapping calls never yield a text without a vector', async () => {
    const gates: (() => void)[] = [];
    class Fake extends HybridSearch {
      constructor() { super({ dir: '', brainRoot: () => 'C:/brain', workerFile: '', download: false }); }
      override embed(t: string[]) { return new Promise<Float32Array[]>(r => gates.push(() => r(t.map((_, i) => unit(i))))); }
    }
    const h = new Fake();
    const inner = h as unknown as { textVecs: Map<string, Float32Array>; embedCached(t: string[]): Promise<Float32Array[]> };
    const a0 = texts('a', 10);
    // a long session: 4990 texts embedded earlier, the first 9 of call A among them
    for (let i = 0; i < 4981; i++) inner.textVecs.set(`old ${i}`, unit(0));
    for (const t of a0.slice(0, 9)) inner.textVecs.set(t, unit(1));
    expect(inner.textVecs.size).toBe(4990);
    const a = inner.embedCached(a0).then(vs => vs.every(Boolean) && vs.length === 10 ? 'ok' : 'hole', (e: unknown) => String(e));
    await new Promise(r => setTimeout(r, 0));
    expect(gates).toHaveLength(1); // 1 missing: no clear, awaits its batch
    const b = inner.embedCached(texts('b', 11)).then(vs => vs.every(Boolean) && vs.length === 11 ? 'ok' : 'hole', (e: unknown) => String(e)); // 4990 + 11 > 5000 → clear()
    await new Promise(r => setTimeout(r, 0));
    gates.splice(0).forEach(g => g());
    await new Promise(r => setTimeout(r, 0));
    gates.splice(0).forEach(g => g());
    const [ra, rb] = await Promise.all([a, b]);
    expect(rb).toBe('ok');
    expect(ra, 'call A lost a vector cleared under it').toBe('ok');
  });
});
