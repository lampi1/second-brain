// UI acceptance of the classifiers and statistics cleanup (ADR 0186) on the frozen demo, no provider requests: the Agenti
// card front shows the success share (or n/5 under the sample) with its "?" and no review switch (ADR 0380),
// a role's page shows its results by model. Screenshots dark and
// light in test-results/shots/honest-*.png.
import { expect, test } from '@playwright/test';
import { launchDemo, openAgentOverview, openAgents, shot } from './helpers';

for (const scheme of ['dark'] as const) { // dark only (ADR 0366)
  test(`honest statistics on the Agenti page (${scheme})`, async () => {
    test.setTimeout(150_000);
    const { app, page } = await launchDemo({ scheme, height: 1600 });
    try {
      // the Agenti card: one success definition on its front
      await openAgentOverview(page);
      const success = page.getByTestId('catalog-success-artisan');
      await expect(success).toBeVisible();
      await expect(success).toContainText(/%|\d\/5/);
      await expect(success.locator('.help-tip')).toHaveCount(1);
      await shot(page, `honest-agents-${scheme}`);
      // no review switch any more (ADR 0380)
      await expect(page.getByTestId('judging-switch')).toHaveCount(0);

      // a role's page: its results by model (ADR 0284), with the runs and the performance
      await openAgents(page, 'artisan');
      await page.getByTestId('agent-models').scrollIntoViewIfNeeded();
      await expect(page.getByTestId('agent-models').locator('tbody tr').first()).toBeVisible();
      await shot(page, `honest-models-${scheme}`);
    } finally { await app.close(); }
  });
}
