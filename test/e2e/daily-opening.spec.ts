// E2E of ADR 0386 / issue #503 (frozen demo, SB_DAILY_OPENING=1): daily opening card reads a brain-configured file
// (`brain.json` dailyOpening) once per day at open, shows due items in the Orchestrator column without typing or model
// calls, opens the file at the item's line in the read-only viewer, and stays hidden for the rest of the day once
// dismissed with Ok (including across app restarts). Written, not run on branch per repo rule 7.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchDemo, shot, waitForExit } from './helpers';

test('daily opening card shows due items from brain.json, opens viewer on click, and stays dismissed for the day', async () => {
  const brainDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-daily-brain-'));
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-daily-profile-'));
  try {
    fs.writeFileSync(
      path.join(brainDir, 'brain.json'),
      JSON.stringify({ machinery: 'product-v1', dailyOpening: { file: 'scadenze.md', days: 7 } }, null, 2),
    );
    // FROZEN_EPOCH is 2026-10-11 10:30 Rome
    fs.writeFileSync(
      path.join(brainDir, 'scadenze.md'),
      [
        '# Scadenze personali',
        '',
        '- 2026-10-09 · bolletta · Plenitude luce: verifica addebito',
        '- 2026-10-11 · casa · Conferma convocazione assemblea',
        '- 2026-10-14 · bolletta · TARI saldo 97,00 € con F24',
        '- 2026-10-30 · camper · Controllo annuale (fuori finestra)',
        '- [x] 2026-10-11 · casa · Voce già completata',
      ].join('\n'),
    );

    const first = await launchDemo({ userData, env: { SB_BRAIN: brainDir, SB_DAILY_OPENING: '1' } });
    const card = first.page.getByTestId('daily-opening-card');
    await expect(card).toBeVisible();
    const items = card.getByTestId('daily-opening-item');
    await expect(items).toHaveCount(3);
    await expect(card).toContainText('Plenitude luce');
    await expect(card).toContainText('Conferma convocazione assemblea');
    await expect(card).toContainText('TARI saldo 97,00 € con F24');
    await expect(card).not.toContainText('Controllo annuale');
    await expect(card).not.toContainText('Voce già completata');

    await shot(first.page, 'daily-opening-card');

    // Clicking an item opens the configured brain file in the read-only viewer
    await items.first().click();
    await expect(first.page.getByTestId('viewer-overlay')).toBeVisible();
    await expect(first.page.getByTestId('viewer-name')).toContainText('scadenze.md');
    await first.page.getByTestId('viewer-close').click();
    await expect(first.page.getByTestId('viewer-overlay')).toHaveCount(0);

    // Dismissing hides the card for the rest of the day
    await first.page.getByTestId('daily-opening-ok').click();
    await expect(card).toHaveCount(0);
    await first.app.close();
    await waitForExit(userData);

    // Reopening the app on the same day keeps the card dismissed
    const second = await launchDemo({ userData, env: { SB_BRAIN: brainDir, SB_DAILY_OPENING: '1' } });
    await expect(second.page.getByTestId('daily-opening-card')).toHaveCount(0);
    await second.app.close();
  } finally {
    await waitForExit(userData).catch(() => {});
    fs.rmSync(brainDir, { recursive: true, force: true });
    fs.rmSync(userData, { recursive: true, force: true });
  }
});
