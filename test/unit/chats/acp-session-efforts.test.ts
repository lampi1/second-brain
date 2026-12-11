// #490: a Cursor session's thought_level parameter tells the efforts its current model takes; the list the session
// reports carries them on that model's row (chats/acp.ts withSessionEfforts), so the catalog offers them.
import { describe, expect, it } from 'vitest';
import { modelParams, withSessionEfforts } from '../../../src/main/chats/acp';

const list = [{ id: 'auto', name: 'Auto' }, { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen' }, { id: 'gemini-4-neon', name: 'Gemini 4 Neon' }];
const thought = (values: string[]) => modelParams([
  { id: 'context', name: 'Context', category: 'model_config', currentValue: '256k', options: [{ value: '256k' }, { value: '500k' }] },
  { id: 'reasoning_effort', name: 'Effort', category: 'thought_level', currentValue: values[0], options: values.map(value => ({ value, name: value })) },
]);

describe('withSessionEfforts (#490)', () => {
  it('puts the thought_level values that are app efforts on the current model only', () => {
    const out = withSessionEfforts(list, 'gemini-4-hydrogen', thought(['low', 'medium', 'high', 'xhigh']));
    expect(out.find(x => x.id === 'gemini-4-hydrogen')).toEqual({ id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', efforts: ['low', 'medium', 'high', 'xhigh'] });
    expect(out.find(x => x.id === 'gemini-4-neon')).not.toHaveProperty('efforts');
    expect(out.find(x => x.id === 'auto')).not.toHaveProperty('efforts');
  });
  it('any case, in the app order, other values left out; a current id with pinned parameters is its bare model', () => {
    const out = withSessionEfforts(list, 'gemini-4-neon[context=256k,reasoning_effort=High]', thought(['High', 'none', 'Low', 'MAX']));
    expect(out.find(x => x.id === 'gemini-4-neon')?.efforts).toEqual(['low', 'high', 'max']);
  });
  it('no thought_level, no app effort among its values, or no current model: the list unchanged (efforts unknown)', () => {
    expect(withSessionEfforts(list, 'gemini-4-hydrogen', modelParams([]))).toEqual(list);
    expect(withSessionEfforts(list, 'gemini-4-hydrogen', thought(['on', 'off']))).toEqual(list);
    expect(withSessionEfforts(list, null, thought(['low']))).toEqual(list);
  });
});
