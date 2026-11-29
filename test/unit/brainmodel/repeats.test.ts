// «Richieste che ripeti» (src/main/brainmodel/repeats.ts, ADR 0379): the user's own messages grouped by shared words at
// zero tokens: a group needs 3 messages on 2 days, short replies never group, paths and code are not the ask, the skill
// whose words match is named, the pack section says when nothing came back, and only the user's own typed messages count.
import { describe, expect, it } from 'vitest';
import { repeatedAsks, repeatsSection, userMessagesOf, words, type UserMessage } from '../../../src/main/brainmodel/repeats';
import { PLAN_RESUMED } from '../../../src/shared/strategy';

const DAY = 86_400_000, NOW = Date.parse('2026-11-29T12:00:00Z');
const m = (text: string, daysAgo: number, chatId = 'o1'): UserMessage => ({ text, chatId, chatTitle: 'Orchestrator', at: NOW - daysAgo * DAY });

describe('words', () => {
  it('keeps content words, cut to six letters, without stop words, paths, links or code', () => {
    expect([...words('Controlla le pipeline di deploy fallite')]).toEqual(['contro', 'pipeli', 'deploy', 'fallit']);
    expect(words('ok procedi').size).toBeLessThan(3);
    expect([...words('apri C:/repo/x.ts e https://x.y/z poi ```rm -rf``` controlla')]).toEqual(['apri', 'contro']);
  });
});

describe('repeatedAsks', () => {
  const deploy = [m('Controlla le pipeline di deploy fallite stanotte', 1), m('controlla pipeline deploy fallite di ieri', 2, 'o2'), m('Controllami le pipeline di deploy fallite', 3)];

  it('groups a request that comes back on two or more days, newest last-seen, with examples and chats', () => {
    const [g, ...rest] = repeatedAsks([...deploy, m('ok procedi', 1), m('ok procedi', 2), m('ok procedi', 3)], [], NOW);
    expect(rest).toEqual([]);
    expect(g).toMatchObject({ count: 3, days: 3, chats: 2, last: NOW - DAY, skill: null });
    expect(g!.examples).toHaveLength(2); // the label's own message is not repeated among them
    expect(g!.label).toMatch(/pipeline/);
  });

  it('needs three messages on two different days, inside the window', () => {
    const sameDay = [m('Controlla le pipeline di deploy fallite', 1), m('controlla pipeline deploy fallite', 1), m('controlla le pipeline deploy fallite ora', 1)];
    expect(repeatedAsks(sameDay, [], NOW)).toEqual([]);
    expect(repeatedAsks(deploy.slice(0, 2), [], NOW)).toEqual([]);
    expect(repeatedAsks([...deploy.slice(0, 2), m('controlla pipeline deploy fallite', 40)], [], NOW)).toEqual([]);
  });

  it('names the skill whose name and description share the group\'s words', () => {
    const skills = [{ name: 'deploy-falliti', description: 'Controlla le pipeline di deploy fallite e dice perché' }, { name: 'wiz-cli', description: 'Legge Wiz dalla CLI' }];
    expect(repeatedAsks(deploy, skills, NOW)[0]?.skill).toBe('deploy-falliti');
  });

  it('puts the most frequent first', () => {
    const notes = [m('scrivi la release note del rilascio', 1), m('scrivi release note rilascio di oggi', 2), m('scrivimi la release note del rilascio', 4), m('scrivi release note rilascio', 5)];
    expect(repeatedAsks([...deploy, ...notes], [], NOW).map(g => g.count)).toEqual([4, 3]);
  });
});

describe('repeatsSection and userMessagesOf', () => {
  it('cleans each whole message before it is cut (a cut secret would escape the scrub)', () => {
    const long = (d: number) => m(`Controlla le pipeline di deploy fallite e scrivi a mario.rossi@example.com ${'x'.repeat(200)}`, d);
    const [g] = repeatedAsks([long(1), long(2), long(3)], [], NOW, 30, s => s.replace(/\S+@\S+/g, '<email>'));
    expect(JSON.stringify(g)).not.toMatch(/mario/);
  });
  it('says when nothing came back, and wraps the groups as data', () => {
    expect(repeatsSection([], s => s, 'n')).toMatch(/^No request of the user came back/);
    const out = repeatsSection(repeatedAsks([m('Controlla le pipeline di deploy fallite', 1), m('controlla pipeline deploy fallite ieri', 2), m('controlla pipeline deploy fallite oggi', 3)], [], NOW), s => `<<${s}>>`, 'NOTE');
    expect(out.startsWith('NOTE\n')).toBe(true);
    expect(out).toMatch(/<<\[\{"label"/);
    expect(out).toContain('"last":"2026-11-28"');
  });

  it('takes only what the user typed, in chats active since then, never the research chat', () => {
    const chats = [{ id: 'a', title: 'A', updatedAt: NOW }, { id: 'r', title: 'Manutenzione', updatedAt: NOW, research: {} }, { id: 'old', title: 'Old', updatedAt: NOW - 60 * DAY },
      { id: 'mine', title: 'Mine', updatedAt: NOW, run: { startedBy: 'user' } }, { id: 'brief', title: 'Delegated', updatedAt: NOW, run: { startedBy: 'orchestrator' } }, { id: 'replay', title: 'Replay', updatedAt: NOW, run: { startedBy: 'app' } }];
    const items = (id: string) => [{ kind: 'user', at: NOW - DAY, text: `ciao ${id}` }, { kind: 'user', at: NOW - DAY, text: 'relay', from: 'x' }, { kind: 'assistant', at: NOW, text: 'no' }, { kind: 'user', at: NOW - 40 * DAY, text: 'old' },
      { kind: 'user', at: NOW - DAY, text: '[nota dell\'app] il lavoro è finito' }, { kind: 'user', at: NOW - DAY, text: PLAN_RESUMED }];
    expect(userMessagesOf(chats, items, NOW - 30 * DAY).map(m => m.text)).toEqual(['ciao a', 'ciao mine']);
  });
});
