// The evidence layer's view (lib/learning-view.ts, ADR 0109): a claim as one line (difference with its 90% interval and
// verdict, «in raccolta k/n», a baseline too short to judge, an undone change) and where it is measured, in Italian and
// English.
import { afterEach, describe, expect, it } from 'vitest';
import type { ChangeClaim } from '../../src/shared/brain-model';
import { claimLine, scopeLine } from '../../src/renderer/lib/learning-view';
import { setLang } from '../../src/renderer/i18n';

afterEach(() => { setLang('it'); });
const claim = (p: Partial<ChangeClaim> = {}): ChangeClaim => ({ hypothesis: 'fewer', metric: 'corrections', scope: ['artisan'], skill: null,
  before: { n: 40, judged: 40, mean: 0.8 }, after: { n: 23, judged: 20, mean: 0.4 }, need: 40, diff: { low: -0.7, high: -0.1 }, verdict: 'aiuta', ...p });
const names = new Map([['artisan', 'Artisan'], ['scout', 'Scout']]);

describe('claim line', () => {
  it('says the difference, the interval, the baseline and the verdict', () => {
    expect(claimLine(claim())).toBe('−0,4 correzioni per esecuzione su 20 (IC 90% da −0,7 a −0,1) · prima 0,8 su 40 · aiuta');
    expect(claimLine(claim({ verdict: 'raccolta', diff: { low: -0.5, high: 0.2 } }))).toMatch(/· in raccolta, prossima tappa a 40$/);
    setLang('en');
    expect(claimLine(claim())).toBe('−0.4 corrections per run over 20 (90% CI −0.7 to −0.1) · before 0.8 over 40 · helps');
  });
  it('says how far the runs are, a baseline too short to judge, an undone change', () => {
    expect(claimLine(claim({ verdict: 'raccolta', diff: null, after: { n: 7, judged: 0, mean: 0 }, need: 20 }))).toBe('in raccolta 7/20');
    expect(claimLine(claim({ verdict: 'raccolta', diff: null, before: { n: 12, judged: 0, mean: 1 } }))).toMatch(/^Prima del cambiamento solo 12 esecuzioni/);
    expect(claimLine(claim({ verdict: 'annullato', diff: null, before: { n: 3, judged: 0, mean: 1 } }))).toBe('annullata prima di un verdetto');
  });
  it('names the scope and the skill, and rounds with a real minus', () => {
    expect(scopeLine(claim({ scope: ['artisan', 'scout'], skill: 'note' }), names)).toBe('misurata su Artisan, Scout, solo le esecuzioni che caricano «note»');
    expect(scopeLine(claim({ scope: [] }), names)).toBe('misurata su tutti i ruoli');
  });
});
