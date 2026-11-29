// UI acceptance of the classifiers and statistics cleanup (ADR 0186) on the frozen demo, no provider requests: the Agenti
// card front shows the success share (or n/5 under the sample) with its "?", the reviews switch says when it is off,
// a role's versions show runs, verified outcomes and success ± (or «troppo pochi»). Screenshots dark and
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
      // the reviews switch off: the page says so and since when
      const sw = page.getByTestId('judging-switch');
      if (await page.getByTestId('judging-on').getAttribute('aria-checked') === 'true') await page.getByTestId('judging-on').click();
      await expect(sw.getByTestId('judging-off')).toBeVisible();
      await sw.scrollIntoViewIfNeeded();
      await shot(page, `honest-judging-off-${scheme}`);

      // a role's versions with their numbers
      await openAgents(page, 'artisan');
      await page.getByTestId('agent-versions').scrollIntoViewIfNeeded();
      await expect(page.getByTestId('agent-versions').getByTestId('version-stats').first()).toContainText(/run|Nessuna run|No finished run/);
      await shot(page, `honest-versions-${scheme}`);
    } finally { await app.close(); }
  });
}
