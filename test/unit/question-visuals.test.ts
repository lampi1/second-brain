// What a question shows to look at (lib/question-visuals.ts, ADR 0382 Group Q points 1 and 3): the images named in the
// question and its options, then the brief's images without repeats, and the brief's slides; the same set for the
// closed row, «Dettagli» and the open card. The slide step stays inside the deck.
import { describe, expect, it } from 'vitest';
import type { ChatItem, PendingRequest } from '../../src/shared/contract';
import { hasVisuals, questionBrief, questionVisuals, stepSlide } from '../../src/renderer/lib/question-visuals';

const req = (question: string, descriptions: string[] = []): Pick<PendingRequest, 'id' | 'questions'> => ({ id: 'r1',
  questions: [{ question, multiSelect: false, options: [{ label: 'Sì (consigliato)', description: descriptions[0] }, { label: 'No', description: descriptions[1] }] }] });
const brief = (props: Record<string, unknown>, askId = 'r1'): ChatItem => ({ kind: 'artifact', id: `b-${askId}`, at: 1, key: 'k', title: 'x', summary: 's', target: 'next-ask', askId,
  ui: { component: 'brief', props: { done: [], ...props } } } as unknown as ChatItem);

describe('questionVisuals', () => {
  it('the brief\'s images first, then the question\'s own, no repeats', () => {
    const items = [brief({ images: [{ path: 'C:/shots/x-after.png', caption: 'Dopo' }, { path: 'C:/shots/x-before.png', caption: 'Prima' }] })];
    const v = questionVisuals(req('Va bene la nuova barra? ![Dopo](C:/shots/x-after.png)'), items);
    expect(v.images.map(i => i.path.replace(/\\/g, '/'))).toEqual(['C:/shots/x-after.png', 'C:/shots/x-before.png']);
    expect(v.images[1]!.caption).toBe('Prima');
    expect(v.slides).toEqual([]);
    expect(hasVisuals(v)).toBe(true);
  });
  it('an option\'s description names an image too; a GIF counts', () => {
    const v = questionVisuals(req('Ti va bene l\'animazione?', ['C:\\shots\\spin.gif']), []);
    expect(v.images).toEqual([{ path: 'C:\\shots\\spin.gif', caption: 'Sì (consigliato)' }]);
  });
  it('the brief\'s slides, in order; another question\'s brief does not count', () => {
    const items = [brief({ slides: ['C:/deck/1.png', 'C:/deck/2.png'] }), brief({ slides: ['C:/other.png'] }, 'r2')];
    expect(questionVisuals(req('Le slide vanno bene?'), items).slides).toEqual(['C:/deck/1.png', 'C:/deck/2.png']);
    expect(questionBrief({ id: 'r9' }, items)).toBeNull();
  });
  it('nothing to look at', () => {
    expect(hasVisuals(questionVisuals(req('Faccio il commit?'), undefined))).toBe(false);
  });
  it('enforces the 8-image cap with brief images first and drops a 9th inline image', () => {
    const missing8 = Array.from({ length: 8 }, (_, i) => `C:\\shots\\missing-${i + 1}.png`);
    const valid9 = 'C:\\shots\\valid-9.png';
    const noBrief = questionVisuals(req(`Lo screenshot va bene? ${[...missing8, valid9].join(' ')}`), []);
    expect(noBrief.images.map(i => i.path)).toEqual(missing8);

    const briefValid = 'C:/shots/brief-valid.png';
    const withBrief = questionVisuals(
      req(`Lo screenshot va bene? file:///C:/shots/brief-valid.png ${missing8.join(' ')}`),
      [brief({ images: [{ path: briefValid, caption: 'Brief' }] })],
    );
    expect(withBrief.images).toHaveLength(8);
    expect(withBrief.images[0]).toEqual({ path: briefValid, caption: 'Brief' });
    expect(withBrief.images.map(i => i.path)).toEqual([briefValid, ...missing8.slice(0, 7)]);
  });
});

describe('stepSlide', () => {
  it('stays inside the deck, no wrap', () => {
    expect(stepSlide(0, 1, 3)).toBe(1);
    expect(stepSlide(2, 1, 3)).toBe(2);
    expect(stepSlide(0, -1, 3)).toBe(0);
  });
});
