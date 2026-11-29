// E2E of the agent cards' front (owner, 2026-10-19; ADR 0380) on the frozen demo (made-up runs, main/demo-agent-runs.ts):
// every card shows the character large and centred and four run metrics, each with a "?" giving the formula; no level,
// no XP and no «Personalizzato» label (owner, 2026-11-29). The «?» beside «N ruoli · N al lavoro» sits centred on the
// line. The flip to the back still works, and the back holds the agent's costs (#125): median per run and per verified
// success, with their counts, never a raw timestamp. «Modifica il ruolo» on the back opens the role's editor (#126).
// Screenshots dark and light: test-results/shots/agent-cards-*.png.
import { expect, test, type Page } from '@playwright/test';
import { goPage, launchDemo, shot } from './helpers';

/** the demo's questions window is open at launch and would take the clicks: «Rispondi dopo» */
async function laterQuestions(page: Page) {
  const later = page.getByTestId('qwin-later'), backdrop = page.getByTestId('qwin-backdrop');
  await backdrop.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  for (let i = 0; i < 10 && await backdrop.count(); i++) {
    if (await later.isVisible()) await later.click(); else await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  await expect(backdrop).toHaveCount(0);
}

async function theme(page: Page, scheme: 'dark' | 'light') {
  await page.emulateMedia({ colorScheme: scheme });
  await page.waitForTimeout(250);
}

test('agent cards: big centred character and run metrics with their "?" formulas, no level, dark and light', async () => {
  test.setTimeout(90_000);
  const { app, page } = await launchDemo({ width: 1440, height: 1000 });
  try {
    await laterQuestions(page);
    await goPage(page, 'agenti');
    const overview = page.getByTestId('agent-overview');
    const artisan = overview.getByTestId('catalog-card-artisan');
    await expect(artisan).toBeVisible();
    // no level, no XP bar, no origin label on any card (ADR 0380)
    await expect(overview.locator('.catalog-level, .catalog-standing, .catalog-origin')).toHaveCount(0);
    await expect(overview).not.toContainText(/\bXP\b|Lv \d|Personalizzato/);
    // the four metrics, the success with its "?"
    await expect(artisan.locator('.catalog-stats > div')).toHaveCount(4);
    await expect(artisan.getByTestId('catalog-success-help-artisan')).toBeAttached();
    await expect(artisan.getByTestId('catalog-engine-artisan').locator('.mark').first()).toBeAttached();
    const big = await artisan.locator('.catalog-hero .agent-sprite').boundingBox(); // the role's little person (ADR 0295)
    expect(big!.width).toBeGreaterThanOrEqual(96);
    await expect(overview.getByTestId('catalog-card-pulse')).toHaveCount(0);
    // the summary's "?" is centred on its line, and its circle holds the "?" in the middle
    const line = await page.getByTestId('catalog-summary').boundingBox(), mark = await page.getByTestId('catalog-summary-help').locator('.help-tip-mark').boundingBox();
    expect(Math.abs((mark!.y + mark!.height / 2) - (line!.y + line!.height / 2))).toBeLessThanOrEqual(2);
    expect(await page.getByTestId('catalog-summary-help').locator('.help-tip-mark').evaluate(el => getComputedStyle(el).display)).toMatch(/grid/); // a flex item: «inline-grid» computes to «grid»

    await page.mouse.move(2, 2);
    await overview.evaluate(el => { for (let e: Element | null = el; e; e = e.parentElement) e.scrollTop = 0; });
    await page.waitForTimeout(300);
    await shot(page, 'agent-cards-dark');
    // the flip still works from the front; the back has the agent's costs (#125)
    await artisan.getByTestId('catalog-flip-artisan').click();
    await expect(artisan).toHaveAttribute('data-flipped', 'true');
    const costs = artisan.getByTestId('catalog-costs-artisan');
    await expect(costs).toContainText(/\d+ lavori conclusi/);
    await expect(artisan.getByTestId('catalog-cost-median-artisan')).toContainText(/\d+,\d\d\s\$/);
    await expect(costs).not.toContainText(/\d{10,}/); // no timestamp read as a count
    await costs.scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    await shot(page, 'agent-cards-back-costs-dark');
    await page.keyboard.press('Escape');
    await expect(artisan).toHaveAttribute('data-flipped', 'false');

    // the back's «Apri» lands on the role's own page, focus in the instructions (ADR 0347: one page, each change saves)
    const studio = page.getByTestId('agent-studio');
    await artisan.getByTestId('catalog-flip-artisan').click();
    await artisan.getByTestId('catalog-open-artisan').click();
    await expect(studio).toBeVisible();
    await expect(page.getByTestId('agent-instructions')).toBeFocused();
    await expect(page.getByTestId('role-levels')).toBeVisible();
    await shot(page, 'agent-cards-edit-dark');

    await theme(page, 'light');
    await goPage(page, 'agenti');
    await expect(page.getByTestId('catalog-card-artisan')).toBeVisible();
    await page.mouse.move(2, 2);
    await page.getByTestId('agent-overview').evaluate(el => { for (let e: Element | null = el; e; e = e.parentElement) e.scrollTop = 0; });
    await page.waitForTimeout(400);
    await shot(page, 'agent-cards-light');
  } finally { await app.close(); }
});

test('"?" explanations across the app: Orchestrator, strips, Agenti summary, Settings, Skill', async () => {
  test.setTimeout(90_000);
  const { app, page } = await launchDemo({ width: 1440, height: 1000 });
  const open = async (id: string, text: string | RegExp, name: string) => {
    const mark = page.getByTestId(id).first();
    await mark.scrollIntoViewIfNeeded();
    await mark.click();
    const bubble = page.getByTestId(`${id}-bubble`).first();
    await expect(bubble).toBeVisible();
    await expect(bubble).toContainText(text);
    await shot(page, name);
    await page.keyboard.press('Escape');
    await expect(bubble).toBeHidden();
  };
  try {
    await laterQuestions(page);
    await goPage(page, 'agenti');
    await open('catalog-summary-help', 'In prova', 'explain-agents-dark');
    await goPage(page, 'impostazioni');
    await expect(page.getByTestId('settings-page')).toBeVisible();
    await open('st-toasts-help', 'Urgenti', 'explain-settings-toasts-dark');
    await open('st-stall-help', 'agent_children', 'explain-settings-stall-dark');
  } finally { await app.close(); }
});
