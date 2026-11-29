// E2E of the one-click «Manutenzione» (ADR 0132, 0153) on the frozen demo: one click on the top bar's button and nothing
// else (no dialog): it says it started, breathes while the invisible research works (its chat never shows as a strip
// or in the sidebar), and ends in the celebrate notice with what it made and «Apri Manutenzione». In Proposte a
// bug about the app is a card «Apro su GitHub la issue …?» with the issue as it will be opened; approving it opens it
// (the demo records the page instead of reaching GitHub) and the card leaves. The research makes skills only (ADR 0379):
// the new skill it made applies by itself and shows under Andamento → Manutenzione with «Annulla»; a skill to forget
// is asked. Screenshots: test-results/shots/maintenance-one-click-*.png.
import { expect, test } from '@playwright/test';
import { goPage, launchDemo, moreAction, shot } from './helpers';

test('Manutenzione: one click, invisible research, end notice, the skill it made, cards in Proposte', async () => {
  test.setTimeout(150_000);
  const { app, page } = await launchDemo({ orchestrator: true, height: 1100 });
  try {
    await moreAction(page, 'topbar-maint-run'); // under the gear (ADR 0287)
    await expect(page.getByTestId('topbar-maint-dialog')).toHaveCount(0);
    await expect(page.getByTestId('toast').filter({ hasText: 'Manutenzione avviata' })).toBeVisible();
    // the end notice: celebrate, with chips and «Apri Manutenzione»
    const notice = page.locator('.notif.tone-celebrate');
    await expect(notice).toBeVisible({ timeout: 30_000 });
    await expect(notice).toContainText('Manutenzione finita');
    await expect(notice.locator('.notif-chip').first()).toBeVisible();
    await page.mouse.move(2, 2);
    await shot(page, 'maintenance-one-click-done-dark');
    // the research chat stayed out of sight
    await expect(page.getByTestId('sidebar').getByText('Manutenzione', { exact: true })).toHaveCount(0);
    await notice.getByTestId('toast-action').click();

    // the skill the research made applied by itself: Andamento → Manutenzione lists it with «Annulla»
    const change = page.getByTestId('mt-tab').getByTestId('mt-change').filter({ hasText: 'stato-routine' });
    await expect(change).toBeVisible({ timeout: 20_000 });
    await expect(change.getByTestId('mt-change-undo')).toBeEnabled();
    await page.mouse.move(2, 2);
    await shot(page, 'maintenance-one-click-changes-dark');

    // Proposte: a skill to forget is always asked (ADR 0379)
    await goPage(page, 'memoria');
    await page.getByTestId('mh-tab-proposte').click();
    const deck = page.getByTestId('proposals-deck');
    await expect(deck).toBeVisible();
    await deck.getByTestId('pd-chip-forget').click();
    await expect(deck.getByTestId('pd-card-top')).toContainText('pulizia-ambiente');

    // Proposte: the issue cards
    await deck.getByTestId('pd-chip-issue').click();
    await expect(deck).toContainText('Apro su GitHub la issue');
    await expect(deck).toContainText('La issue, come sarà aperta');
    await page.mouse.move(2, 2);
    await shot(page, 'maintenance-one-click-issue-dark');
    const before = await deck.getByTestId('pd-chip-issue').innerText();
    await deck.getByTestId('pd-approve').click();
    await expect.poll(() => deck.getByTestId('pd-chip-issue').innerText().catch(() => ''), { timeout: 20_000 }).not.toBe(before);
    // the hero shows the last one
    await expect(page.getByTestId('bm-maint-now-last')).toContainText('Ultima');
  } finally { await app.close(); }
});
