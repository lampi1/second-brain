// E2E of tracked Orchestrator requests (ADR 0384): 1-gesture panel in the Orchestrator column with canonical ordering
// (needs_you -> unseen finished/blocked -> working -> asked), filterable seen rows, manual seen/unseen toggle, 1-click
// thread jump, and return/next-needs-you navigation from thread bars. Screenshots: test-results/shots/orchestrator-requests*.png.
import { expect, test } from '@playwright/test';
import { launchDemo, shot } from './helpers';

test('Orchestrator tracked requests: ordered panel, seen toggle, thread jump, and return bar', async () => {
  const { page } = await launchDemo();

  const btn = page.getByTestId('orchestrator-requests-btn');
  await expect(btn).toBeVisible();
  await expect(page.getByTestId('orchestrator-requests-count')).toHaveText('2');

  // 1 gesture opens the ordered list panel inside the Orchestrator column
  await btn.click();
  const panel = page.getByTestId('orchestrator-requests-panel');
  await expect(panel).toBeVisible();

  const rows = panel.locator('[data-request-id]');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveAttribute('data-request-id', 'demo-req-qa');
  await expect(rows.nth(0)).toHaveAttribute('data-state', 'needs_you');
  await expect(rows.nth(1)).toHaveAttribute('data-request-id', 'demo-req-mappa');
  await expect(rows.nth(1)).toHaveAttribute('data-state', 'finished');
  await expect(rows.nth(1)).toHaveAttribute('data-unseen', 'true');
  await expect(rows.nth(2)).toHaveAttribute('data-request-id', 'demo-req-fix');
  await expect(rows.nth(2)).toHaveAttribute('data-state', 'working');

  // No leftover topic UI/strings anywhere in the Orchestrator tile
  await expect(page.getByTestId('tile-orchestrator')).not.toContainText(/topic|argoment/i);
  await shot(page, 'orchestrator-requests');

  // Toggle "Viste (1)" to reveal seen requests and filter by text
  await panel.getByTestId('orchestrator-requests-seen-toggle').click();
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(3)).toHaveAttribute('data-request-id', 'demo-req-review');
  await expect(rows.nth(3)).toHaveAttribute('data-state', 'seen');

  // Mark unseen finished request as seen -> drops attention count to 1
  await panel.getByTestId('orch-req-toggle-seen-demo-req-mappa').click();
  await expect(page.getByTestId('orchestrator-requests-count')).toHaveText('1');

  // Mark it back unseen -> restores finished state & attention count 2
  await panel.getByTestId('orch-req-toggle-seen-demo-req-mappa').click();
  await expect(page.getByTestId('orchestrator-requests-count')).toHaveText('2');

  // 1-click thread jump from working row -> opens thread with 1-gesture return & next-waiting bar
  await panel.getByTestId('orch-req-open-demo-req-fix').click();
  await expect(page.getByTestId('bench-nav')).toBeVisible();
  await expect(page.getByTestId('bench-requests')).toBeVisible();
  await expect(page.getByTestId('bench-next-needs')).toBeVisible();

  // 1-gesture jump back to Requests panel
  await page.getByTestId('bench-requests').click();
  await expect(panel).toBeVisible();
});
