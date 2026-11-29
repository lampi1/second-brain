// The Miglioramento page's clicks (src/main/brain/learn.ts): only apply/reject of a well-formed proposal id and rollback
// of a well-formed policy reach the brain's improve.mjs (a fake one here, recording its arguments), one at a time; its
// JSON answer becomes the page's message, its {ok:false} error the page's error; no brain or no ops/improve said plainly.
// The page's read (/api/improve) of a brain without improve.mjs is answered by main with an empty "loop missing" status
// (learnStatusWithoutCli), so the brain's server child is never asked (it would print a MODULE_NOT_FOUND stack).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BY, Learn, learnArgs, learnMessage, learnStatusWithoutCli } from '../../../src/main/brain/learn';
import { BrainApi } from '../../../src/main/brain/api';
import { plainNode, tmpDir } from './helpers';

const brain = (): string => {
  const d = tmpDir();
  fs.mkdirSync(path.join(d, 'ops', 'improve'), { recursive: true });
  // a fake improve.mjs: logs its args; "reject x-9" fails like the real one (exit 1, {ok:false,error})
  fs.writeFileSync(path.join(d, 'ops', 'improve', 'improve.mjs'), [
    "import fs from 'node:fs';",
    'const a = process.argv.slice(2);',
    "fs.appendFileSync(new URL('./args.txt', import.meta.url), JSON.stringify(a) + '\\n');",
    "if (a[1] === 'x-9') { console.log(JSON.stringify({ ok: false, error: 'proposta x-9 non aperta' })); process.exit(1); }",
    "if (a[0] === 'apply') console.log(JSON.stringify({ ok: true, proposal: { id: a[1], domain: 'estimates', status: 'applicata', version: 3 } }));",
    "else if (a[0] === 'reject') console.log(JSON.stringify({ ok: true, proposal: { id: a[1], status: 'rifiutata' } }));",
    "else console.log(JSON.stringify({ ok: true, version: 1, from: 2 }));",
  ].join('\n'));
  return d;
};

describe('learn clicks', () => {
  it('lets through only the three actions with well-formed names', () => {
    expect(learnArgs({ action: 'apply', id: 'estimates-3' })).toEqual({ ok: true, args: ['apply', 'estimates-3', '--by', BY, '--json'] });
    expect(learnArgs({ action: 'rollback', domain: 'routing' })).toEqual({ ok: true, args: ['rollback', '--domain', 'routing', '--by', BY, '--json'] });
    for (const bad of [{ action: 'apply', id: '--state=x' }, { action: 'apply', id: 'estimates' }, { action: 'reject' }, { action: 'rollback', domain: '../x' }, { action: 'propose' }, null, 'apply'])
      expect(learnArgs(bad).ok).toBe(false);
  });

  it('turns the CLI answer into the page message', () => {
    expect(learnMessage(['apply'], { proposal: { domain: 'estimates', version: 3 } })).toBe('Applicata: estimates ora è alla v3');
    expect(learnMessage(['reject'], {})).toBe('Proposta scartata');
    expect(learnMessage(['rollback'], { version: 1, from: 2 })).toBe('Ripristinata la v1 (era v2)');
  }); // three node children in a row: slow under a full parallel run

  it('says when there is no brain or no loop in it', async () => {
    expect(await new Learn(() => null, plainNode).act({ action: 'apply', id: 'estimates-1' })).toEqual({ ok: false, error: 'nessuna cartella del brain scelta' });
    expect((await new Learn(() => tmpDir(), plainNode).act({ action: 'apply', id: 'estimates-1' })).ok).toBe(false);
  });

  it('answers the page itself when the brain has no improve.mjs: an empty status that says the loop is missing', async () => {
    // a brain of today (work-keys.mjs only, like the owner's, or a new user's): no CLI → main's answer, the server's shape
    const d = tmpDir();
    fs.mkdirSync(path.join(d, 'ops', 'improve'), { recursive: true });
    fs.writeFileSync(path.join(d, 'ops', 'improve', 'work-keys.mjs'), 'export const x = 1;\n');
    expect(learnStatusWithoutCli(d, 1000)).toEqual({ value: { policies: [], loop: 'missing' }, at: 1000, refreshing: false, error: null });
    // the CLI is there → undefined: the brain's server answers; no brain chosen → undefined: that error is the server's
    expect(learnStatusWithoutCli(brain())).toBeUndefined();
    expect(learnStatusWithoutCli(null)).toBeUndefined();
    // through the proxy, as brain/index.ts wires it: no server child is started (the brain has no brain-site.mjs at all)
    const local = new Map([['/api/improve', () => learnStatusWithoutCli(d, 1000)]]);
    const api = new BrainApi(d, plainNode, undefined, local);
    expect(await api.get('/api/improve')).toEqual({ ok: true, data: { value: { policies: [], loop: 'missing' }, at: 1000, refreshing: false, error: null } });
    expect(await api.get('/api/improve?fresh=1')).toMatchObject({ ok: true });
    expect((await api.get('/api/cost')).ok).toBe(false); // the other paths still need the server
  });
});
