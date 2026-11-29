// The Andamento page's places (ADR 0202; two tabs since ADR 0379): its tabs in order (Manutenzione, Qualità), the page
// arg that opens one ("andamento/<tab>"), and the old places that land on a tab: costi, qualita and classificatori were
// pages of their own, apprendimento a tab of Memoria, then Costi, Apprendimento and Uso were tabs here until ADR 0379
// removed them; their ids, links ("costi/30", "memoria/apprendimento") and words still open the matching tab
// (Manutenzione for the ones that left, Qualità for the quality ones). Pure: used by actions.ts go() and placeOf (the
// redirect), brain/index.tsx parseTarget, components/andamento/AndamentoPage.tsx (the tab bar) and lib/app-map.ts.
// Tests: test/unit/andamento.test.ts.

export const TREND_TABS = ['manutenzione', 'qualita'] as const;
export type TrendTab = (typeof TREND_TABS)[number];
export const DEFAULT_TREND_TAB: TrendTab = 'manutenzione';

/** Old page and tab ids (and words people or the Orchestrator may type) → the tab that replaces them. */
export const TREND_PAGES: Readonly<Record<string, TrendTab>> = {
  manutenzione: 'manutenzione', maintenance: 'manutenzione',
  // the tabs that left (ADR 0379): Costi, Apprendimento and Uso open Manutenzione
  costi: 'manutenzione', costs: 'manutenzione', cost: 'manutenzione', spesa: 'manutenzione',
  apprendimento: 'manutenzione', learning: 'manutenzione', uso: 'manutenzione', usage: 'manutenzione', 'uso-app': 'manutenzione',
  qualita: 'qualita', quality: 'qualita', errori: 'qualita',
  // Confronto modelli went (ADR 0201) and the Classificatori section (ADR 0291): their old links open Qualità
  confronto: 'qualita', classificatori: 'qualita', classifiers: 'qualita',
};

const isTab = (s: string): s is TrendTab => (TREND_TABS as readonly string[]).includes(s);

/** "qualita/x" → { tab: 'qualita', rest: 'x' }; an old id → its tab without its old arg; anything else → the default tab. */
export function parseTrendArg(arg: string | null | undefined): { tab: TrendTab; rest: string | null } {
  const [head = '', ...more] = String(arg ?? '').split('/');
  const key = head.trim().toLowerCase();
  const tab = isTab(key) ? key : TREND_PAGES[key];
  if (!tab) return { tab: DEFAULT_TREND_TAB, rest: null };
  // an old tab's own arg («costi/30») means nothing on the tab that replaced it
  const rest = isTab(key) ? more.join('/') : '';
  return { tab, rest: rest || null };
}

/** The page arg of a tab (with its own arg). */
export const trendArg = (tab: TrendTab, rest?: string | null): string => (rest ? `${tab}/${rest}` : tab);

/** An old page and its arg → the Andamento place that replaces it, or null when it is not one of them. Memoria's old
 *  «Apprendimento» tab ("memoria/apprendimento") lands on Manutenzione. */
export function trendRedirect(page: string, arg: string | null | undefined): { page: 'andamento'; arg: string } | null {
  if (page === 'memoria') {
    const [head = ''] = String(arg ?? '').split('/');
    const k = head.trim().toLowerCase();
    return k === 'apprendimento' || k === 'learning' ? { page: 'andamento', arg: trendArg('manutenzione') } : null;
  }
  const tab = page === 'andamento' ? null : TREND_PAGES[page];
  return tab ? { page: 'andamento', arg: trendArg(tab, page === tab ? arg ?? null : null) } : null;
}
