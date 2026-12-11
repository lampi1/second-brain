// A question's details in the Orchestrator (QuestionDetails.tsx detailsOf, ADR 0376, 0382): its brief first (why, what
// was done, what Sì and No do), else the options' own descriptions. The chat's last message is no longer part of them
// (Group Q point 4: «via il blocco Ultimo messaggio della chat»).
import { describe, expect, it, vi } from 'vitest';
vi.mock('../../src/renderer/sb', () => ({ sb: {} }));
import type { ChatItem, PendingRequest } from '../../src/shared/contract';
import { detailsOf } from '../../src/renderer/components/QuestionDetails';

const req = (o: Partial<PendingRequest> = {}): PendingRequest => ({ id: 'r1', chatId: 'w', type: 'question', tool: 'AskUserQuestion', title: 'Aggiungo il lock?', detail: '', input: {}, at: 100,
  questions: [{ question: 'Aggiungo il lock?', multiSelect: false, options: [{ label: 'Sì (consigliato)', description: 'aggiunge il lock' }, { label: 'No', description: 'lascia il codice' }] }], ...o });

describe('a question\'s details', () => {
  it('read its brief, never the chat\'s last message', () => {
    const items = [
      { kind: 'assistant', id: 'a1', at: 50, text: 'Ho il ramo **pulito** e i log.' },
      { kind: 'artifact', id: 'b1', at: 90, key: 'k', title: 'Lock', summary: 'Il test fallisce 1 su 20', target: 'next-ask', askId: 'r1',
        ui: { component: 'brief', props: { why: 'Il test fallisce su master.', done: ['Lanciato 20 volte'], ifYes: 'Lock da 5 s', ifNo: 'Scrive nel ledger' } } },
      { kind: 'assistant', id: 'a2', at: 5000, text: 'dopo la domanda' },
    ] as ChatItem[];
    const d = detailsOf(req(), items);
    expect(d).toEqual({ why: 'Il test fallisce su master.', done: ['Lanciato 20 volte'], ifYes: 'Lock da 5 s', ifNo: 'Scrive nel ledger' });
    expect(JSON.stringify(d)).not.toContain('pulito');
  });
  it('without a brief, the options say what Sì and No do', () => {
    const d = detailsOf(req(), [{ kind: 'assistant', id: 'a', at: 10, text: 'x'.repeat(500) }] as ChatItem[]);
    expect(d).toEqual({ why: null, done: [], ifYes: 'aggiunge il lock', ifNo: 'lascia il codice' });
    expect(detailsOf(req({ questions: [] }), undefined)).toEqual({ why: null, done: [], ifYes: null, ifNo: null });
  });
});
