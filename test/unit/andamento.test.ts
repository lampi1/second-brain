// Andamento's places (ADR 0202, 0379, src/renderer/lib/andamento.ts): its two tabs, the args that open one, and the
// old statistics pages and tabs landing on a tab through go(), links, parseTarget and the G-keys: Costi, Apprendimento
// and Uso left (ADR 0379) and open Manutenzione; qualita, classificatori and confronto open Qualità.
import { describe, expect, it, vi } from 'vitest';
vi.mock('../../src/renderer/sb', () => ({ sb: { invoke: vi.fn(), on: () => () => {} } }));
import { DEFAULT_TREND_TAB, TREND_TABS, parseTrendArg, trendArg, trendRedirect } from '../../src/renderer/lib/andamento';
import { BRAIN_PAGES, GO_ALIASES, parseTarget } from '../../src/renderer/brain';
import { go, goTarget, placeOf } from '../../src/renderer/actions';
import { ui } from '../../src/renderer/store/ui';
import { HUB_TABS } from '../../src/renderer/lib/memory-hub';

describe('the Andamento tabs', () => {
  it('keeps the agreed order and opens on Manutenzione', () => {
    expect(TREND_TABS).toEqual(['manutenzione', 'qualita']);
    expect(DEFAULT_TREND_TAB).toBe('manutenzione');
  });
  it('parses a tab and the words people type; an old tab\'s arg is dropped', () => {
    expect(parseTrendArg('Qualita')).toEqual({ tab: 'qualita', rest: null });
    expect(parseTrendArg('maintenance')).toEqual({ tab: 'manutenzione', rest: null });
    for (const old of ['costi/30', 'learning', 'usage', 'apprendimento']) expect(parseTrendArg(old)).toEqual({ tab: 'manutenzione', rest: null });
    expect(parseTrendArg('classificatori')).toEqual({ tab: 'qualita', rest: null });
    expect(parseTrendArg(null)).toEqual({ tab: 'manutenzione', rest: null });
    expect(parseTrendArg('boh/x')).toEqual({ tab: 'manutenzione', rest: null });
    expect(trendArg('qualita', 'x')).toBe('qualita/x');
    expect(trendArg('manutenzione')).toBe('manutenzione');
  });
  it('redirects the old pages and Memoria\'s old tab, and nothing else', () => {
    expect(trendRedirect('costi', '30')).toEqual({ page: 'andamento', arg: 'manutenzione' });
    expect(trendRedirect('qualita', null)).toEqual({ page: 'andamento', arg: 'qualita' });
    expect(trendRedirect('classificatori', null)).toEqual({ page: 'andamento', arg: 'qualita' });
    expect(trendRedirect('apprendimento', null)).toEqual({ page: 'andamento', arg: 'manutenzione' });
    expect(trendRedirect('memoria', 'apprendimento')).toEqual({ page: 'andamento', arg: 'manutenzione' });
    expect(trendRedirect('memoria', 'skill')).toBeNull();
    expect(trendRedirect('andamento', 'uso')).toBeNull();
    expect(trendRedirect('task', null)).toBeNull();
  });
});

describe('one page, the old ids as aliases', () => {
  it('lists Andamento once (G C) and no longer the old pages; G Q stays an alias, G J is gone (ADR 0379)', () => {
    const ids = BRAIN_PAGES.map(p => p.id) as string[];
    expect(ids).toContain('andamento');
    for (const old of ['costi', 'qualita', 'apprendimento', 'classificatori', 'uso']) expect(ids).not.toContain(old);
    expect(BRAIN_PAGES.find(p => p.id === 'andamento')?.key).toBe('G C');
    expect(GO_ALIASES).toEqual(expect.arrayContaining([{ id: 'qualita', key: 'G Q' }]));
    expect(GO_ALIASES.map(a => a.key)).not.toContain('G J');
    expect(GO_ALIASES.map(a => a.key)).not.toContain('G K'); // left with the Classificatori section (ADR 0291)
    expect(HUB_TABS).not.toContain('apprendimento' as never);
  });
  it('go(), links and the brain pages\' targets land on the tab', () => {
    go({ page: 'qualita' as never });
    expect(ui.get().page).toBe('andamento');
    expect(ui.get().pageArg).toBe('qualita');
    go({ page: 'memoria', arg: 'apprendimento' });
    expect([ui.get().page, ui.get().pageArg]).toEqual(['andamento', 'manutenzione']);
    goTarget('costi/30');
    expect([ui.get().page, ui.get().pageArg]).toEqual(['andamento', 'manutenzione']);
    expect(placeOf('classificatori')).toEqual({ page: 'andamento', arg: 'qualita' });
    expect(parseTarget('andamento/classificatori')).toEqual({ map: false, id: 'andamento', arg: 'classificatori' });
    expect(parseTarget('costi/90')).toEqual({ map: false, id: 'andamento', arg: 'manutenzione' });
    expect(parseTarget('uso')).toEqual({ map: false, id: 'andamento', arg: 'manutenzione' });
    expect(parseTarget('memoria/apprendimento')).toEqual({ map: false, id: 'andamento', arg: 'manutenzione' });
    expect(parseTarget('memoria')).toEqual({ map: false, id: 'memoria' });
  });
});

describe('the retired Confronto page (ADR 0201)', () => {
  it('its links and id land on Andamento → Qualità', () => {
    expect(parseTarget('confronto')).toEqual({ map: false, id: 'andamento', arg: 'qualita' });
    expect(placeOf('confronto')).toEqual({ page: 'andamento', arg: 'qualita' });
    expect(trendRedirect('confronto', null)).toEqual({ page: 'andamento', arg: 'qualita' });
    expect(BRAIN_PAGES.map(p => String(p.id))).not.toContain('confronto');
  });
});
