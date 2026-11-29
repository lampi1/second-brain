// E2E of «Andamento» (ADR 0202, 0379) on the frozen demo: one rail entry, two tabs (Manutenzione, the default, and
// Qualità) under a sticky head; Manutenzione shows the last maintenance with «Avvia manutenzione», the request the demo
// repeats every week under «Richieste che ripeti» and what the maintenance changed with «Annulla»; the old ids (costi,
// uso, apprendimento, classificatori) and G Q land on their tab. Screenshots dark and light in
// test-results/shots/andamento-*.png.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { goPage, launchDemo, shot } from './helpers';

/** the brain-ui fixture brain (as qualita.spec.ts): quality data for the Qualità tab */
const FIX = path.resolve(import.meta.dirname, '..', 'fixtures', 'brain-ui');
function fixtureBrain(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-e2e-andamento-'));
  fs.mkdirSync(path.join(d, 'ops', 'tools'), { recursive: true });
  fs.copyFileSync(path.join(FIX, 'brain-site.mjs'), path.join(d, 'ops', 'tools', 'brain-site.mjs'));
  fs.copyFileSync(path.join(FIX, 'data.mjs'), path.join(d, 'ops', 'tools', 'brain-ui-data.mjs'));
  return d;
}

async function theme(page: Page, scheme: 'dark' | 'light') {
  await page.emulateMedia({ colorScheme: scheme });
  await page.waitForTimeout(250);
}

async function openLink(page: Page, link: string) {
  await page.keyboard.press('Control+K');
  await page.getByTestId('palette-input').fill(link);
  await page.getByTestId('palette-item-link').click();
}

test('Andamento: two tabs, the repeated requests and the maintenance changes, old ids as aliases', async () => {
  test.setTimeout(120_000);
  const { app, page } = await launchDemo({ height: 1100, env: { SB_BRAIN: fixtureBrain() } });
  try {
    // the ☰ menu: one entry for Andamento, the old pages nowhere
    await page.getByTestId('nav-menu-btn').click();
    await expect(page.getByTestId('nav-andamento')).toBeVisible();
    for (const gone of ['costi', 'qualita', 'classificatori', 'apprendimento', 'uso']) await expect(page.getByTestId(`nav-${gone}`)).toHaveCount(0);
    await page.getByTestId('nav-andamento').click();
    const an = page.getByTestId('andamento-page');
    await expect(an.locator('h1')).toHaveText('Andamento');
    await expect(an.getByRole('tab')).toHaveCount(2);
    for (const gone of ['costi', 'apprendimento', 'uso']) await expect(page.getByTestId(`an-tab-${gone}`)).toHaveCount(0);
    await expect(page.getByTestId('an-tab-manutenzione')).toHaveAttribute('aria-selected', 'true');
    // Manutenzione: the start button, the weekly report the demo asks again and again, the changes with Annulla
    const mt = page.getByTestId('mt-tab');
    await expect(mt.getByTestId('mt-start')).toBeVisible();
    const repeat = mt.getByTestId('mt-repeat').first();
    await expect(repeat).toContainText(/report/i);
    await expect(repeat).toContainText('3');
    await expect(mt.getByTestId('mt-change').first()).toBeVisible();
    await expect(mt.getByTestId('mt-change-undo').first()).toBeEnabled();
    await shot(page, 'andamento-manutenzione-dark');
    // the title stays on screen while a tab scrolls
    await page.locator('.an-scroll').evaluate(el => el.scrollTo({ top: 600 }));
    await expect(an.locator('h1')).toBeInViewport();
    await theme(page, 'light');
    await page.locator('.an-scroll').evaluate(el => el.scrollTo({ top: 0 }));
    await shot(page, 'andamento-manutenzione-light');
    await theme(page, 'dark');
    // the arrow keys move between tabs
    await page.getByTestId('an-tab-manutenzione').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('an-tab-qualita')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('an-panel-qualita').getByTestId('bx-q-trovati')).toBeVisible({ timeout: 30_000 });
    await shot(page, 'andamento-qualita-dark');
    // old keys and links land on their tab
    for (const link of ['sb://costi', 'sb://uso', 'sb://memoria/apprendimento']) {
      await page.getByTestId('an-tab-qualita').click();
      await openLink(page, link);
      await expect(page.getByTestId('an-tab-manutenzione')).toHaveAttribute('aria-selected', 'true');
    }
    await openLink(page, 'sb://classificatori');
    await expect(page.getByTestId('an-tab-qualita')).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('an-tab-manutenzione').click();
    await goPage(page, 'qualita');
    await expect(page.getByTestId('an-tab-qualita')).toHaveAttribute('aria-selected', 'true');
  } finally { await app.close(); }
});
