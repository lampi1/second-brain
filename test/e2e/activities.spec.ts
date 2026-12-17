// E2E of «Attività pianificate» (ADR 0374), the page that took Task's place in ☰: on the demo's in-memory catalog (four
// activities, ipc-handlers/activities-demo.ts) it opens from the menu and from the old G O key; there is no manual form
// or template buttons; «Nuova attività» and row «Modifica» open the Orchestrator with a ready prompt; «Dettaglio» shows
// the plain-Italian filter, rule, cap/cost, baseline indicator and proposedItems; switch, «Esegui ora», global pause and
// delete work; Gmail no longer shows the stale token-cost note. Screenshots: test-results/shots/activities-*.png.
import { expect, test } from '@playwright/test';
import { goPage, launchDemo, navMenu, shot } from './helpers';

test('Attività pianificate: list, prompt drafting, detail with filter/baseline/proposals, switch, run now, pause, delete', async () => {
  const { page } = await launchDemo();
  await navMenu(page, 'attivita');
  const ac = page.getByTestId('activities-page');
  await expect(ac).toBeVisible();
  await expect(page.getByTestId('nav-task')).toHaveCount(0); // Task is gone from the menu
  await expect(ac.getByTestId('ac-form')).toHaveCount(0); // no manual creation/edit form
  await expect(ac.locator('[data-testid^="ac-template-"]')).toHaveCount(0); // no template buttons
  await expect(ac.getByTestId('ac-gmail-note')).toHaveCount(0); // zero-token Gmail connector is active

  const rows = ac.getByTestId('ac-row');
  await expect(rows).toHaveCount(4);
  const dev = rows.filter({ hasText: 'DevOps: novità sui miei lavori' });
  await expect(dev.getByTestId('ac-sched')).toContainText('ogni 30 min');
  await expect(dev.getByTestId('ac-last')).toContainText('letti 14 · tenuti 3 · proposte 2');
  await expect(dev.getByTestId('ac-src-devops')).toBeVisible();
  await shot(page, 'activities-list');

  // «Nuova attività» opens the Orchestrator and places a creation prompt in its input (not sent)
  await ac.getByTestId('ac-new').click();
  const orchInput = page.getByTestId('orchestrator-input');
  await expect(orchInput).toBeVisible();
  await expect(orchInput).toBeFocused();
  await expect(orchInput).toHaveValue(/Crea una nuova attività pianificata/);
  await shot(page, 'activities-prompt');

  // row «Modifica» places an edit prompt naming the activity in the Orchestrator input
  await dev.getByTestId('ac-edit').click();
  await expect(orchInput).toHaveValue(/DevOps: novità sui miei lavori/);
  await orchInput.fill('');

  // «Dettaglio» shows plain-Italian filter, rule, cap/cost, baseline indicator and proposedItems
  await dev.getByTestId('ac-details').click();
  const detail = ac.getByTestId('ac-detail');
  await expect(detail).toBeVisible();
  await expect(detail.getByTestId('ac-detail-filter')).toContainText('solo non lette');
  await expect(detail.getByTestId('ac-detail-cap')).toContainText('2 di 20 analisi');
  await expect(detail.getByTestId('ac-run')).toHaveCount(4);
  await expect(detail.getByTestId('ac-run').last()).toContainText('prima lettura di base');
  const proposals = detail.getByTestId('ac-proposal');
  await expect(proposals).toHaveCount(2);
  await expect(proposals.first()).toContainText('Giulia Conti');
  await expect(proposals.nth(1)).toContainText('Marco Bellini');
  await shot(page, 'activities-detail');

  // «Esegui ora» adds a manual run to the detail
  await dev.getByTestId('ac-run-now').click();
  await expect(dev.getByTestId('ac-last')).toContainText('letti 6');
  await expect(detail.getByTestId('ac-run')).toHaveCount(5);
  await expect(detail.getByTestId('ac-run').first()).toContainText('Esegui ora');
  await detail.getByTestId('ac-detail-close').click();
  await expect(detail).toHaveCount(0);

  // the switch of an off activity
  const teams = rows.filter({ hasText: 'Teams: menzioni' });
  await expect(teams.getByTestId('ac-switch')).toHaveAttribute('aria-checked', 'false');
  await teams.getByTestId('ac-switch').click();
  await expect(teams.getByTestId('ac-switch')).toHaveAttribute('aria-checked', 'true');

  // the global pause: no next run is announced
  await expect(dev.getByTestId('ac-sched')).toContainText('prossimo');
  await ac.getByTestId('ac-pause-switch').click();
  await expect(dev.getByTestId('ac-sched')).not.toContainText('prossimo');
  await ac.getByTestId('ac-pause-switch').click();

  // delete asks first
  const gmail = rows.filter({ hasText: 'Gmail: fatture dei fornitori' });
  await gmail.getByTestId('ac-remove').click();
  await gmail.getByTestId('ac-remove-yes').click();
  await expect(rows).toHaveCount(3);

  // the old G O key opens the same page
  await page.getByTestId('nav-home').click();
  await goPage(page, 'task');
  await expect(page.getByTestId('activities-page')).toBeVisible();
});
