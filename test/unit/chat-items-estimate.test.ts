// The user's bubble in the transcript (ChatItems.tsx, ADR 0367): his words only; the app's routing estimate, kept as
// the item's metadata (or still as a line in an older or engine-echoed item), is never drawn (ADR 0375); an old
// message of the retired topics draws without its [Topic] prefix or tag (ADR 0383); a credentials card item draws the
// card, a result item one thin row.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ChatItem } from '../../src/shared/contract';

const state = { chats: {}, items: {}, pending: [] };
vi.mock('../../src/renderer/sb', () => ({ sb: { invoke: vi.fn(() => Promise.resolve(null)) } }));
vi.mock('../../src/renderer/store/store', async orig => ({ ...(await orig<object>()), useApp: (sel: (s: typeof state) => unknown) => sel(state) }));
vi.mock('../../src/renderer/actions', () => ({ openChatRef: vi.fn() }));
vi.mock('../../src/renderer/components/AgentAvatar', () => ({ AgentAvatar: () => null }));
// a reply goes through DOMPurify, which needs a DOM: here its words are drawn as they are
vi.mock('../../src/renderer/lib/markdown', async orig => ({ ...(await orig<object>()), renderMarkdown: (t: string) => t }));
import { Item } from '../../src/renderer/components/ChatItems';
import { estimateLine } from '../../src/shared/task-estimate';
import { credentialCardItem } from '../../src/main/appctl/credential-card-tool';

const render = (item: ChatItem) => renderToStaticMarkup(createElement(Item, { item }));

describe('the user bubble and the estimate', () => {
  it('shows only the words: the estimate metadata is never drawn (ADR 0375)', () => {
    const out = render({ kind: 'user', id: 'u1', at: 1, text: 'parlami di dentia', estimate: { path: 'self', why: '1 lettura, ~10 s' } });
    expect(out).toContain('>parlami di dentia</div>');
    expect(out).not.toContain('msg-estimate');
    expect(out).not.toContain('stima');
    expect(out).not.toContain('1 lettura');
  });
  it('takes an old line out of the words and draws nothing for it', () => {
    const out = render({ kind: 'user', id: 'u2', at: 1, text: `ciao\n\n${estimateLine({ path: 'tree', why: 'due parti' })}` });
    expect(out).toContain('>ciao</div>');
    expect(out).not.toContain('[app estimate');
    expect(out).not.toContain('stima');
  });
  it('draws an old message of the retired topics clean: no [Topic] prefix, no chip for its stored tag (ADR 0383)', () => {
    // as an older transcript holds them: the words prefixed, the tag still on the item
    const user = render({ kind: 'user', id: 'u3', at: 1, text: '[Air 401] controlla i log', topic: 'Air 401', topicBy: 'user' } as unknown as ChatItem);
    expect(user).toContain('>controlla i log</div>');
    const reply = render({ kind: 'assistant', id: 'a3', at: 1, text: '[Air 401] Token scaduto, rinnovato.', topic: 'Air 401' } as unknown as ChatItem);
    expect(reply).toContain('Token scaduto, rinnovato.');
    for (const out of [user, reply]) {
      expect(out).not.toContain('[Air 401]');
      expect(out).not.toContain('Air 401');
      expect(out).not.toMatch(/topic/i);
    }
  });
  it('draws the credentials card and the thin result row', () => {
    expect(render(credentialCardItem('e1', 'Air · test3', Date.now()))).toContain('data-testid="credential-card"');
    const res = render({ kind: 'system', id: 'r', at: 1, level: 'info', code: 'resultReady', text: '', params: { role: 'Scout', title: 'Log', summary: 'Tre errori 500. Altro.', chatId: 'x' } });
    expect(res).toContain('class="oc-evt"');
    expect(res).toContain('Tre errori 500');
  });
});
