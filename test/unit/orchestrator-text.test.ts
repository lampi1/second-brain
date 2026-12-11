// The Orchestrator's messages after its topics were retired (ADR 0383): an old `[Topic]` prefix is recognised and left
// out, the app's own labels, links and references never count, and the view's search reads the text only.
import { describe, expect, it } from 'vitest';
import type { ChatItem } from '../../src/shared/contract';
import { legacyTag, matchesSearch, withoutLegacyTag } from '../../src/shared/orchestrator-text';

describe('an old [Topic] prefix', () => {
  it('is read and left out of the text', () => {
    expect(legacyTag('[second-brain] fatto')).toEqual({ tag: 'second-brain', body: 'fatto' });
    expect(legacyTag('  [Air  401]   controlla i log\nriga 2')).toEqual({ tag: 'Air 401', body: 'controlla i log\nriga 2' });
    expect(withoutLegacyTag('[Restyle UI] angoli più tondi')).toBe('angoli più tondi');
  });

  it('never counts for the app\'s labels, links, references, a bare tag or plain text', () => {
    for (const s of ['[evento app] x', '[Messaggio di un agente] x', '[app · context] x', '[Task 3] x', '[Role supplied by the app] x']) expect(legacyTag(s)).toBeNull();
    expect(legacyTag('[link](https://example.com) testo')).toBeNull();
    expect(legacyTag('[ref]: https://example.com')).toBeNull();
    expect(legacyTag('[solo]')).toBeNull();
    expect(legacyTag('[x] uno solo carattere')).toBeNull();
    expect(withoutLegacyTag('nessun prefisso')).toBe('nessun prefisso');
  });
});

describe('the Orchestrator view\'s search', () => {
  const user: ChatItem = { kind: 'user', id: 'u', at: 0, text: 'Angoli più tondi' };
  const tool: ChatItem = { kind: 'tool', id: 't', at: 0, name: 'Grep', summary: 'radius in css', input: {}, status: 'ok' };
  it('matches the text case-insensitively, a tool by its name and summary, everything on an empty query', () => {
    expect(matchesSearch(user, 'angoli')).toBe(true);
    expect(matchesSearch(user, '  ANGOLI ')).toBe(true);
    expect(matchesSearch(user, 'bordi')).toBe(false);
    expect(matchesSearch(tool, 'radius')).toBe(true);
    expect(matchesSearch(tool, 'grep')).toBe(true);
    expect(matchesSearch(user, '')).toBe(true);
  });
});
