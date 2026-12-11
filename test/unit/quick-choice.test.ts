// The buttons of a closed question row (lib/quick-choice.ts, ADR 0382): Sì / No stays Sì / No; a short choice of 2, 3
// or 4 options gets one button each, the «(consigliato)» mark off the text and on `recommended`; 5 options, a long
// label, no mark, several questions or a multi-select need the full card (where the free answer is).
import { describe, expect, it } from 'vitest';
import type { Question } from '../../src/shared/contract';
import { quickChoice } from '../../src/renderer/lib/quick-choice';

const q = (labels: string[], o: Partial<Question> = {}): Question[] => [{ question: 'Che layout uso?', multiSelect: false, options: labels.map(label => ({ label })), ...o }];

describe('quickChoice', () => {
  it('a yes/no question keeps Sì / No, yes first', () => {
    const c = quickChoice(q(['No', 'Sì (consigliato)']))!;
    expect(c.yesNo).toBe(true);
    expect(c.options.map(o => o.label)).toEqual(['Sì (consigliato)', 'No']);
    expect(c.options[0]).toMatchObject({ text: 'Sì', recommended: true });
  });
  it.each([2, 3, 4])('a short choice of %i options: one button each', n => {
    const labels = ['Due colonne (consigliato)', 'Una colonna', 'Schede', 'Griglia'].slice(0, n);
    const c = quickChoice(q(labels))!;
    expect(c.yesNo).toBe(false);
    expect(c.options).toHaveLength(n);
    expect(c.options[0]).toEqual({ label: 'Due colonne (consigliato)', text: 'Due colonne', recommended: true });
    expect(c.options.slice(1).every(o => !o.recommended)).toBe(true);
  });
  it('5 options, a long label, no mark: the full card', () => {
    expect(quickChoice(q(['A (consigliato)', 'B', 'C', 'D', 'E']))).toBeNull();
    expect(quickChoice(q(['Una colonna con la barra laterale sempre aperta a destra (consigliato)', 'Schede']))).toBeNull();
    expect(quickChoice(q(['Una colonna', 'Schede']))).toBeNull();
  });
  it('several questions, a multi-select or nothing: the full card', () => {
    expect(quickChoice([...q(['Sì', 'No']), ...q(['Sì', 'No'])])).toBeNull();
    expect(quickChoice(q(['A (consigliato)', 'B'], { multiSelect: true }))).toBeNull();
    expect(quickChoice(undefined)).toBeNull();
  });
});
