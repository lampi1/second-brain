// Back and forward through the chat open on the Grindhouse (actions.ts noteOpenChat/back/forward, ADR 0375): entering
// the Grindhouse with a chat open is one step, a chat closed since is replaced in place (the steps ahead stay), and
// the palette's recent places list the Grindhouse once whatever chat was open.
import { beforeEach, expect, it, vi } from 'vitest';
import type { ChatSummary } from '../../src/shared/contract';
vi.mock('../../src/renderer/sb', () => ({ sb: { invoke: vi.fn(), on: () => () => {} } }));
import { back, forward, go, noteOpenChat, recentPlaces } from '../../src/renderer/actions';
import { dispatch } from '../../src/renderer/store/store';
import { ui } from '../../src/renderer/store/ui';

const chat = (id: string, closedAt?: number) => ({ id, title: id, state: 'idle', browserTabIds: [], ...(closedAt ? { closedAt } : {}) }) as unknown as ChatSummary;

beforeEach(() => {
  dispatch({ type: 'init', chats: [chat('x'), chat('y')], pending: [], tabs: [], feed: [], usage: null, info: null });
  ui.set(s => ({ ...s, history: [], hist: -1 }));
});

it('entering the Grindhouse with a chat open is one step: back leaves the page', () => {
  go({ page: 'memoria' });
  go({ page: 'home' });
  noteOpenChat('x'); // the chat view mounts with x open
  expect(ui.get().history.map(p => [p.page, p.chat])).toEqual([['memoria', undefined], ['home', 'x']]);
  noteOpenChat('y');
  back();
  expect(ui.get().history[ui.get().hist]).toMatchObject({ page: 'home', chat: 'x' });
  back();
  expect(ui.get().page).toBe('memoria');
  expect(recentPlaces().filter(p => p.page === 'home')).toHaveLength(1);
});

it('a chat closed since is replaced in place, so the steps ahead stay', () => {
  go({ page: 'home' });
  noteOpenChat(null);
  noteOpenChat('x');
  noteOpenChat('y');
  back();
  dispatch({ type: 'init', chats: [chat('x', 1), chat('y')], pending: [], tabs: [], feed: [], usage: null, info: null });
  noteOpenChat(null); // x could not open again: the strips
  expect(ui.get().history.map(p => p.chat ?? null)).toEqual([null, null, 'y']);
  forward();
  expect(ui.get().history[ui.get().hist]).toMatchObject({ chat: 'y' });
});
