// E2E (written, not run before union): Group Q (ADR 0382) — visuals (before/after pair, GIF, browsable SlideDeck) inside
// the collapsed Orchestrator row, «Dettagli» (without «Ultimo messaggio della chat») and open card; 2-4 short options
// plus «Altro…»; sticky Fast toggle surviving send and reload while Plan remains one-shot. Screenshots:
// test-results/shots/group-q-*.png.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { expect, test, type ElectronApplication } from '@playwright/test';
import { launchDemo, shot } from './helpers';

type D = { stop(id: string): Promise<void>; ask(id: string, r: object): void; say(id: string, t: string): void; show(id: string, a: object): string };
const demo = <A extends unknown[]>(app: ElectronApplication, fn: (d: D, ...a: A) => unknown, ...a: A) =>
  app.evaluate((_e, [src, args]) => { const d = (globalThis as unknown as { __sbDemo: D }).__sbDemo; return new Function('d', 'a', `return (${src})(d, ...a)`)(d, args); }, [fn.toString(), a] as const);

function png(w: number, h: number, rgb: [number, number, number]): Buffer {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * (w * 3 + 1) + 1 + x * 3;
    const head = y < h / 6;
    const [r, g, b] = head ? rgb.map(v => v * 0.6) : rgb.map(v => Math.min(255, v + 80));
    raw[o] = r!; raw[o + 1] = g!; raw[o + 2] = b!;
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// minimal valid 1x1 GIF89a
const TINY_GIF = Buffer.from('R0lGODlhAQABAPABAP///wAAACH5BAEKAAAALAAAAAABAAEAAAICRAEAOw==', 'base64');

test('visuals everywhere, 2-4 choices, no last message, and sticky Fast toggle', async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-e2e-group-q-'));
  const ev = path.join(userData, 'evidence', 'ux-q');
  fs.mkdirSync(ev, { recursive: true });
  const before = path.join(ev, 'bar-before.png'), after = path.join(ev, 'bar-after.png'), anim = path.join(ev, 'spin.gif');
  const slide1 = path.join(ev, 'slide-1.png'), slide2 = path.join(ev, 'slide-2.png');
  fs.writeFileSync(before, png(320, 180, [160, 70, 70]));
  fs.writeFileSync(after, png(320, 180, [50, 130, 80]));
  fs.writeFileSync(anim, TINY_GIF);
  fs.writeFileSync(slide1, png(320, 180, [60, 90, 160]));
  fs.writeFileSync(slide2, png(320, 180, [90, 60, 160]));

  const { app, page } = await launchDemo({ scheme: 'dark', width: 1500, height: 900, userData });
  try {
    // 1. Visuals (before/after, GIF, browsable SlideDeck) in collapsed row, Dettagli (no last message), and open card
    await demo(app, (d, id, t) => d.say(id, t), 'fix', 'Messaggio vecchio che non deve comparire nei Dettagli.');
    expect(await demo(app, (d, id, a) => d.show(id, a), 'fix', {
      id: 'brief-q1', target: 'next-ask', component: 'brief', title: 'Nuova barra e slide', summary: 'Confronto barra e deck',
      props: {
        why: 'Controlla il prima/dopo della barra, la GIF e le slide.',
        done: ['Esportate 2 slide e catturati gli screenshot'],
        ifYes: 'Pubblico la modifica', ifNo: 'Lascio tutto fermo',
        images: [{ path: before, caption: 'Prima' }, { path: after, caption: 'Dopo' }, { path: anim, caption: 'Animazione' }],
        slides: [slide1, slide2],
      },
    })).toContain('Mostrato');
    await demo(app, (d, id, q) => d.ask(id, q), 'fix', {
      type: 'question', tool: 'AskUserQuestion', title: 'Approvi la nuova barra e le slide?', detail: 'Approvi la nuova barra e le slide?', input: {},
      questions: [{ question: 'Approvi la nuova barra e le slide?', header: 'UI', multiSelect: false, options: [{ label: 'Sì (consigliato)' }, { label: 'No' }] }],
    });

    const row = page.getByTestId('orchestrator-ask-card').first();
    await expect(row.getByTestId('orchestrator-ask-visuals-imgs')).toBeVisible();
    await expect(row.getByTestId('orchestrator-ask-visuals-img-compare')).toBeVisible();
    await expect(row.getByTestId('orchestrator-ask-visuals-slides')).toBeVisible();
    await expect(row.getByTestId('orchestrator-ask-visuals-slide-n')).toHaveText('1 / 2');
    await row.getByTestId('orchestrator-ask-visuals-slide-next').click();
    await expect(row.getByTestId('orchestrator-ask-visuals-slide-n')).toHaveText('2 / 2');
    await shot(page, 'group-q-visuals-row');

    await row.getByTestId('orchestrator-ask-more').click();
    const details = row.getByTestId('orchestrator-ask-details');
    await expect(details).toBeVisible();
    await expect(details.getByTestId('orchestrator-ask-details-visuals-slides')).toBeVisible();
    await expect(details).not.toContainText('Ultimo messaggio della chat');
    await expect(details).not.toContainText('Messaggio vecchio che non deve comparire');
    await shot(page, 'group-q-visuals-details');

    await row.getByTestId('orchestrator-ask-own').click();
    const card = page.getByTestId('qwin-card');
    await expect(card).toBeVisible();
    await expect(card.getByTestId('qwin-card-imgs')).toBeVisible();
    await expect(card.getByTestId('qwin-card-slides')).toBeVisible();
    await shot(page, 'group-q-visuals-card');
    await page.getByTestId('qwin-later').click();

    // 2. Short choice (3 options + Altro…) on collapsed row
    await demo(app, (d, id, q) => d.ask(id, q), 'qa', {
      type: 'question', tool: 'AskUserQuestion', title: 'Che layout uso per la pagina?', detail: 'Che layout uso per la pagina?', input: {},
      questions: [{ question: 'Che layout uso per la pagina?', header: 'Layout', multiSelect: false,
        options: [{ label: 'Due colonne (consigliato)' }, { label: 'Una colonna' }, { label: 'Schede' }] }],
    });
    await expect(page.getByTestId('orchestrator-ask-opt-0')).toHaveText('Due colonne');
    await expect(page.getByTestId('orchestrator-ask-opt-1')).toHaveText('Una colonna');
    await expect(page.getByTestId('orchestrator-ask-opt-2')).toHaveText('Schede');
    await expect(page.getByTestId('orchestrator-ask-own')).toBeVisible();
    await shot(page, 'group-q-choice-row');

    // 3. Sticky Fast toggle persists across send and reload; Plan stays one-shot
    const fastBtn = page.getByTestId('orchestrator-input-mode-fast');
    const planBtn = page.getByTestId('orchestrator-input-mode-plan');
    const input = page.getByTestId('orchestrator-input');
    await fastBtn.click();
    await expect(fastBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.composer-box[data-fast="on"]')).toHaveCount(1);
    await input.fill('Controllo veloce');
    await page.getByTestId('orchestrator-input-send').click();
    await expect(fastBtn).toHaveAttribute('aria-pressed', 'true');

    // Plan overrides once and returns to Fast after send
    await planBtn.click();
    await expect(planBtn).toHaveAttribute('aria-pressed', 'true');
    await input.fill('Piano rapido');
    await page.getByTestId('orchestrator-input-send').click();
    await expect(planBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(fastBtn).toHaveAttribute('aria-pressed', 'true');
    await shot(page, 'group-q-fast-sticky');

    await page.reload();
    await expect(page.getByTestId('orchestrator-input-mode-fast')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('orchestrator-input-mode-fast').click();
    await expect(page.getByTestId('orchestrator-input-mode-fast')).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await app.close();
  }
});
