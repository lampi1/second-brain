// The Orchestrator column after retiring Argomenti/topics (ADR 0383, #501): no topic bar, no topic menu, no topic chips
// on messages; old `[Topic]` prefixes render clean without their prefix, and the search bar filters by text only.
// Screenshots: test-results/shots/orchestrator-no-topics.png.
import { expect, test } from '@playwright/test';
import { launchDemo, openOrchestrator, shot } from './helpers';

test('Orchestrator column has no TopicBar or topic chips, strips legacy [Topic] prefixes, and searches text cleanly', async () => {
  const { app, page } = await launchDemo({ orchestrator: true });
  try {
    await openOrchestrator(page);
    const tile = page.getByTestId('tile-orchestrator');
    for (const gone of ['.orch-topicbar', '.orch-topic-pill', '.orch-topic-more', '.msg-topic', '.msg-topic-movable']) {
      await expect(tile.locator(gone)).toHaveCount(0);
    }
    await expect(tile.getByRole('button', { name: /Argomenti/i })).toHaveCount(0);

    // a message recorded with an old `[Topic]` prefix renders clean without the prefix or a chip
    await app.evaluate(() => {
      (globalThis as unknown as { __sbDemo: { say(c: string, t: string): void } }).__sbDemo.say('orchestrator', '[Air 401] Token scaduto, rinnovato.');
    });
    await expect(tile).toContainText('Token scaduto, rinnovato.');
    await expect(tile).not.toContainText('[Air 401]');
    await expect(tile.locator('.msg-topic, .msg-topic-movable')).toHaveCount(0);

    // opening search shows only the text search bar (no topic bar beside it) and filters by text
    await page.getByTestId('orchestrator-search').click();
    await expect(page.getByTestId('orchestrator-search-bar')).toBeVisible();
    await expect(tile.locator('.orch-topicbar')).toHaveCount(0);
    await page.getByTestId('orchestrator-search-input').fill('rinnovato');
    await expect(page.getByTestId('orchestrator-search-count')).toHaveText('1 trovato');
    await expect(tile).toContainText('Token scaduto, rinnovato.');
    await shot(page, 'orchestrator-no-topics');

    await page.getByTestId('orchestrator-search-input').press('Escape');
    await expect(page.getByTestId('orchestrator-search-bar')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
