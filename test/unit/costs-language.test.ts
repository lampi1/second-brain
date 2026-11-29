// The cost words switch languages (the top bar's live costs, LiveCosts.tsx); a cost row never acquires an inferred
// originating model.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { costsIt } from '../../src/renderer/i18n/areas/costs.it';
import { costsEn } from '../../src/renderer/i18n/areas/costs.en';
import { setLang, t } from '../../src/renderer/i18n';
import { fmt, minutesAgo } from '../../src/renderer/brain/lib/format';
import { LiveCostList } from '../../src/renderer/components/LiveCosts';
import { HelpTip } from '../../src/renderer/components/HelpTip';
afterEach(() => { setLang('it'); });
it('keeps cost dictionaries in parity and resolves parameterized copy through the registered language', () => {
  expect(Object.keys(costsEn).sort()).toEqual(Object.keys(costsIt).sort());
  setLang('en'); expect(t('costs.daysAgo', { count: 3 })).toBe('3 days ago');
  expect(minutesAgo(2)).toBe('2 min ago'); expect(fmt.usd(1.84)).toBe('1.84 $');
  setLang('it'); expect(minutesAgo(2)).toBe('2 min fa'); expect(fmt.usd(1.84)).toBe('1,84 $');
});
it('server-renders a genuinely closed help button without a document or portal substitute', () => {
  setLang('en'); expect(typeof document).toBe('undefined');
  const html = renderToStaticMarkup(createElement(HelpTip, {label:'Observed cost',children:'Only recorded values'}));
  expect(html).toContain('aria-expanded="false"'); expect(html).toContain('Explanation: Observed cost');
  expect(html).not.toContain('role="tooltip"');
});
it('discloses missing event provenance once per list, outside row buttons, without fabricating a model', () => {
  setLang('en');
  const rows = ['a', 'b'].map(key => ({ key, chatId: key, title: key, harness: 'claude' as const, usd: 1, approx: false, running: false, closed: false }));
  const html = renderToStaticMarkup(createElement(LiveCostList, { rows, onOpen: vi.fn() }));
  expect(html.match(/Model provenance/g)).toHaveLength(1);
  expect(html).toContain('<details'); expect(html).toContain('Originating model unavailable');
  expect(html).not.toContain('Model: Not available'); expect(html).not.toContain('model-origin');
  expect(html.indexOf('Model provenance')).toBeGreaterThan(html.indexOf('</ul>'));
});
