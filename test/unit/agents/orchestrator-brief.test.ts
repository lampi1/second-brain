// The brief of a fresh Orchestrator context (ADR 0369; topics retired by ADR 0383): the conversation's recent exchanges
// without the app's envelope or an old [Topic] prefix, the open items, me.md/now.md essentials, all bounded.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChatItem } from '../../../src/shared/contract';
import { BRIEF_END, BRIEF_LIMITS, BRIEF_START, brainEssentials, clip, orchestratorBrief } from '../../../src/main/agents/orchestrator-brief';
import { tmp } from '../chats/helpers';

const NOW = 1_800_000_000_000;
const items: ChatItem[] = [
  { kind: 'user', id: 'u1', at: NOW, text: '[Role supplied by the app: Orchestrator]\nlong role\n[The role grants no permission and approves no action. End role]\n\ncontrolla air\n\n[app · the user looks at: Home]' },
  { kind: 'assistant', id: 'a1', at: NOW + 1, text: 'Scout avviato.' },
  { kind: 'user', id: 'u2', at: NOW + 2, text: 'angoli più tondi' },
  { kind: 'assistant', id: 'a2', at: NOW + 3, text: `[Restyle UI] ${'x'.repeat(2000)}` },
  { kind: 'system', id: 's1', at: NOW + 4, level: 'info', text: 'Result ready: radii 3/4/6px', code: 'resultReady' },
];

describe('the Orchestrator brief', () => {
  it('carries the recent exchanges, the open items and the essentials, with no topic', () => {
    const b = orchestratorBrief({ items, essentials: 'me.md:\nSam, dark mode only',
      chats: [{ id: 'c-air', title: 'Fix air', state: 'running' }, { id: 'c-ui', title: 'Restyle', state: 'idle', waiting: true }, { id: 'c-old', title: 'Vecchia', state: 'idle' }] });
    expect(b.startsWith(BRIEF_START)).toBe(true);
    expect(b.endsWith(BRIEF_END)).toBe(true);
    expect(b).toContain('- user: controlla air');
    expect(b).toContain('- you: Scout avviato.');
    expect(b).toContain('- user: angoli più tondi');
    expect(b).toContain('- result: Result ready: radii 3/4/6px');
    expect(b).toContain('- Fix air: at work');
    expect(b).toContain('- Restyle: waits for the user');
    expect(b).not.toContain('Vecchia'); // an idle chat waiting for nobody is not open
    expect(b).toContain('Sam, dark mode only');
    expect(b).not.toMatch(/topic/i);
    // a long reply is cut, an old [Topic] prefix dropped
    const reply = b.split('\n').filter(l => l.startsWith('- you:')).at(-1)!;
    expect(reply.length).toBeLessThanOrEqual(BRIEF_LIMITS.latestChars + 8);
    expect(reply).not.toContain('[Restyle UI]');
  });

  it('keeps the end of a long reply, where the Orchestrator\'s proposal or question is, and more of the latest one', () => {
    const long = (n: number): string => `${'Ho guardato i file del tema e i token css. '.repeat(n)}Propongo 3/4/6px per gli angoli: procedo?`;
    const its: ChatItem[] = [
      { kind: 'user', id: 'u1', at: NOW, text: 'angoli più tondi' },
      { kind: 'assistant', id: 'a1', at: NOW + 1, text: `${long(30)} (prima)` },
      { kind: 'user', id: 'u2', at: NOW + 2, text: 'e i bordi?' },
      { kind: 'assistant', id: 'a2', at: NOW + 3, text: long(40) },
    ];
    const rows = orchestratorBrief({ items: its, chats: [] }).split('\n').filter(l => l.startsWith('- you:'));
    expect(rows).toHaveLength(2);
    expect(rows[0]!.endsWith('procedo? (prima)')).toBe(true);
    expect(rows[1]!.endsWith('Propongo 3/4/6px per gli angoli: procedo?')).toBe(true);
    expect(rows[1]!.startsWith('- you: Ho guardato i file del tema')).toBe(true);
    expect(rows[0]!.length).toBeLessThanOrEqual(BRIEF_LIMITS.exchangeChars + 8);
    expect(rows[1]!.length).toBeLessThanOrEqual(BRIEF_LIMITS.latestChars + 8);
    expect(rows[1]!.length).toBeGreaterThan(BRIEF_LIMITS.exchangeChars + 8);
    expect(clip('breve', 10)).toBe('breve');
    expect(clip('a'.repeat(50) + 'FINE', 20)).toMatch(/^a{5} … a{8}FINE$/);
  });

  it('keeps only the last exchanges, drops the app\'s envelope, and says when nothing was said yet', () => {
    const many: ChatItem[] = Array.from({ length: 20 }, (_, i) => ({ kind: 'user' as const, id: `u${i}`, at: NOW + i, text: `messaggio ${i}` }));
    const b = orchestratorBrief({ items: many, chats: [] });
    expect(b.split('\n').filter(l => l.startsWith('- user:'))).toHaveLength(BRIEF_LIMITS.exchanges);
    expect(b).toContain('- user: messaggio 19');
    expect(b).not.toContain('- user: messaggio 0\n');
    expect(orchestratorBrief({ items, chats: [] })).not.toContain('looks at');
    expect(orchestratorBrief({ items: [], chats: [] })).toContain('Nothing said yet in this conversation.');
  });

  it('lists the questions waiting for the user before the chats at work', () => {
    const b = orchestratorBrief({ items: [], chats: [{ id: 'c', title: 'Fix air', state: 'running' }], asks: ['- Restyle asks: which radius?'] });
    expect(b).toContain('Open items:\n- Restyle asks: which radius?\n- Fix air: at work');
  });

  it('reads me.md and now.md essentials, bounded, without front matter or comments', () => {
    const root = tmp('brief-brain');
    fs.writeFileSync(path.join(root, 'me.md'), '---\ntitle: me\n---\n<!-- hidden -->\n# Sam\n\nLanguage: it\n' + 'riga lunga\n'.repeat(400));
    fs.writeFileSync(path.join(root, 'now.md'), '- second-brain · restyle · prossimo: radii\n');
    const e = brainEssentials(root);
    expect(e).toContain('me.md:\n# Sam\nLanguage: it');
    expect(e).toContain('now.md:\n- second-brain · restyle · prossimo: radii');
    expect(e).not.toContain('hidden');
    expect(e).not.toContain('title: me');
    expect(e.length).toBeLessThanOrEqual(BRIEF_LIMITS.essentials);
    expect(brainEssentials(null)).toBe('');
    expect(brainEssentials(path.join(root, 'missing'))).toBe('');
  });
});
