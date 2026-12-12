// Exports the five live crew characters (Orchestrator, Strategist, Scout, Artisan, Sentinel — never Herald) as
// GitHub-playable animated WebPs from the app's own sprite scenes (src/renderer/lib/agent-sprites.ts,
// src/renderer/lib/sprite-rig.ts, src/renderer/styles/agent-sprite.css). Uses a hidden transparent Electron window
// stepping Web Animations deterministically and muxes frames into RIFF animated WebP with zero new npm dependencies.
// Run standalone (`node scripts/crew-sprites.mjs`) or called by test/shots/readme.spec.ts (`npm run shots`).
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CREW_ROLES = ['orchestrator', 'strategist', 'scout', 'artisan', 'sentinel'];
/** Loop period in ms of each role's 'work' scene in src/renderer/lib/agent-sprites.ts (exact multiples of 50 ms). */
export const CREW_PERIOD_MS = { orchestrator: 3200, strategist: 4000, scout: 4200, artisan: 3600, sentinel: 5000 };
export const CREW_FRAME_MS = 50; // 20 fps
export const CREW_SIZE = { width: 132, height: 111 };
const VIEWBOX = '-4 -4 88 74';
const MAX_BYTES = 300 * 1024;

/** Loads spriteScene, keyframesCss and nodeSvg from the TypeScript renderer modules in memory via esbuild. */
export async function loadSpriteRuntime() {
  const result = await esbuild.build({
    stdin: {
      contents: `
        export { spriteScene } from './src/renderer/lib/agent-sprites.ts';
        export { keyframesCss, nodeSvg } from './src/renderer/lib/sprite-rig.ts';
      `,
      resolveDir: ROOT,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    mainFields: ['module', 'main'],
  });
  const code = Buffer.from(result.outputFiles[0].text, 'utf8').toString('base64');
  return import(`data:text/javascript;base64,${code}`);
}

/** Builds a self-contained HTML page rendering `roleId`'s animated 'work' sprite on a transparent canvas. */
export function buildCrewHtml(roleId, spriteCss, { spriteScene, keyframesCss, nodeSvg }) {
  const scene = spriteScene(roleId, 'work');
  const kf = keyframesCss(scene.nodes);
  const body = scene.nodes.map(nodeSvg).join('');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; padding: 0; width: ${CREW_SIZE.width}px; height: ${CREW_SIZE.height}px; background: transparent; overflow: hidden; display: grid; place-items: center; }
  :root { --bg: #0d1117; --text-2: #8b949e; }
  ${spriteCss}
  .agent-sprite { cursor: default; }
  ${kf}
</style>
</head>
<body>
  <span class="agent-sprite is-big" data-sprite="${roleId}" data-sprite-state="work">
    <svg viewBox="${VIEWBOX}" width="${CREW_SIZE.width}" height="${CREW_SIZE.height}">${body}</svg>
  </span>
</body>
</html>`;
}

const u24le = n => Buffer.from([n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff]);
const u16le = n => Buffer.from([n & 0xff, (n >> 8) & 0xff]);
const u32le = n => { const b = Buffer.allocUnsafe(4); b.writeUInt32LE(n >>> 0, 0); return b; };

function chunk(fourcc, payload) {
  const pad = payload.length % 2 === 1 ? Buffer.from([0]) : Buffer.alloc(0);
  return Buffer.concat([Buffer.from(fourcc, 'ascii'), u32le(payload.length), payload, pad]);
}

/** Extracts bitstream chunks (`ALPH`, `VP8 `, `VP8L`) from a single-frame RIFF WebP buffer. */
export function extractWebpFrameChunks(webp) {
  if (webp.subarray(0, 4).toString('ascii') !== 'RIFF' || webp.subarray(8, 12).toString('ascii') !== 'WEBP') {
    throw new Error('Invalid WebP header');
  }
  const kept = [];
  let hasAlpha = false;
  let off = 12;
  while (off + 8 <= webp.length) {
    const id = webp.subarray(off, off + 4).toString('ascii');
    const size = webp.readUInt32LE(off + 4);
    const data = webp.subarray(off + 8, off + 8 + size);
    if (id === 'ALPH' || id === 'VP8 ' || id === 'VP8L') {
      if (id === 'ALPH' || id === 'VP8L') hasAlpha = true;
      kept.push(chunk(id, data));
    }
    off += 8 + size + (size % 2);
  }
  if (!kept.length) throw new Error('WebP frame had no VP8/VP8L chunk');
  return { chunks: Buffer.concat(kept), hasAlpha };
}

/** Muxes single-frame WebP buffers into one looping RIFF animated WebP buffer. */
export function encodeAnimatedWebp(frameWebps, width, height, durationMs) {
  if (!frameWebps.length) throw new Error('Need at least one frame');
  const extracted = frameWebps.map(extractWebpFrameChunks);
  const hasAlpha = extracted.some(f => f.hasAlpha);
  const vp8xFlags = 0x02 | (hasAlpha ? 0x10 : 0x00); // animation + optional alpha
  const vp8x = chunk('VP8X', Buffer.concat([Buffer.from([vp8xFlags, 0, 0, 0]), u24le(width - 1), u24le(height - 1)]));
  const anim = chunk('ANIM', Buffer.concat([Buffer.from([0, 0, 0, 0]), u16le(0)])); // transparent bg, loop forever
  const anmfHeader = Buffer.concat([
    u24le(0), u24le(0), // frame x/2, y/2
    u24le(width - 1), u24le(height - 1),
    u24le(durationMs),
    Buffer.from([0x03]), // bit 1 = do not blend (overwrite), bit 0 = dispose to background
  ]);
  const frames = extracted.map(f => chunk('ANMF', Buffer.concat([anmfHeader, f.chunks])));
  const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), vp8x, anim, ...frames]);
  return Buffer.concat([Buffer.from('RIFF', 'ascii'), u32le(body.length), body]);
}

/** Renders all five crew characters in a hidden Electron window and returns `{ roleId: { webp, sha256, bytes } }`. */
export async function generateCrewWebps(outDir, { maxBytes = MAX_BYTES } = {}) {
  const runtime = await loadSpriteRuntime();
  const spriteCss = fs.readFileSync(path.join(ROOT, 'src/renderer/styles/agent-sprite.css'), 'utf8');
  const htmlByRole = Object.fromEntries(CREW_ROLES.map(r => [r, buildCrewHtml(r, spriteCss, runtime)]));

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-crew-sprites-'));
  const outJson = path.join(work, 'result.json');
  const runnerPath = path.join(work, 'main.cjs');
  const jobs = CREW_ROLES.map(r => ({
    role: r,
    html: htmlByRole[r],
    frameCount: Math.round(CREW_PERIOD_MS[r] / CREW_FRAME_MS),
    frameMs: CREW_FRAME_MS,
  }));

  fs.writeFileSync(runnerPath, `const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');
const jobs = ${JSON.stringify(jobs)};
const W = ${CREW_SIZE.width}, H = ${CREW_SIZE.height};
app.whenReady().then(async () => {
  const w = new BrowserWindow({
    show: false,
    width: W,
    height: H,
    useContentSize: true,
    transparent: true,
    frame: false,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: false },
  });
  try {
    const out = {};
    for (const job of jobs) {
      await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(job.html));
      const pngs = [];
      for (let i = 0; i < job.frameCount; i++) {
        const tMs = i * job.frameMs;
        await w.webContents.executeJavaScript(\`new Promise(resolve => {
          for (const a of document.getAnimations()) { a.pause(); a.currentTime = \${tMs}; }
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        })\`);
        const img = await w.webContents.capturePage({ x: 0, y: 0, width: W, height: H });
        pngs.push(img.toPNG().toString('base64'));
      }
      // Convert PNG frames to single-frame WebPs inside Chromium at requested qualities
      const byQuality = await w.webContents.executeJavaScript(\`(async () => {
        const pngs = \${JSON.stringify(pngs)};
        const bmps = await Promise.all(pngs.map(d => createImageBitmap(new Blob([Uint8Array.from(atob(d), c => c.charCodeAt(0))], { type: 'image/png' }))));
        const c = new OffscreenCanvas(${CREW_SIZE.width}, ${CREW_SIZE.height});
        const g = c.getContext('2d');
        const outQ = {};
        for (const q of [0.92, 0.84, 0.76, 0.68]) {
          const arr = [];
          for (const b of bmps) {
            g.clearRect(0, 0, ${CREW_SIZE.width}, ${CREW_SIZE.height});
            g.drawImage(b, 0, 0);
            const blob = await c.convertToBlob({ type: 'image/webp', quality: q });
            const buf = new Uint8Array(await blob.arrayBuffer());
            let s = '';
            for (let j = 0; j < buf.length; j += 0x8000) s += String.fromCharCode(...buf.subarray(j, j + 0x8000));
            arr.push(btoa(s));
          }
          outQ[String(q)] = arr;
        }
        return outQ;
      })()\`);
      out[job.role] = byQuality;
    }
    fs.writeFileSync(${JSON.stringify(outJson)}, JSON.stringify(out));
    app.exit(0);
  } catch (e) { console.error(e); app.exit(1); }
});
`);

  try {
    const electron = createRequire(import.meta.url)('electron');
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const run = spawnSync(electron, [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), runnerPath], { stdio: 'inherit', env });
    if (run.status !== 0) throw new Error(`Electron exited with ${run.status}`);
    const raw = JSON.parse(fs.readFileSync(outJson, 'utf8'));
    if (outDir) fs.mkdirSync(outDir, { recursive: true });
    const results = {};
    for (const role of CREW_ROLES) {
      let chosen = null;
      for (const q of ['0.92', '0.84', '0.76', '0.68']) {
        const frames = raw[role][q].map(b64 => Buffer.from(b64, 'base64'));
        const webp = encodeAnimatedWebp(frames, CREW_SIZE.width, CREW_SIZE.height, CREW_FRAME_MS);
        chosen = { webp, quality: Number(q) };
        if (webp.length <= maxBytes) break;
      }
      if (outDir) fs.writeFileSync(path.join(outDir, `crew-${role}.webp`), chosen.webp);
      results[role] = {
        webp: chosen.webp,
        quality: chosen.quality,
        bytes: chosen.webp.length,
        sha256: createHash('sha256').update(chosen.webp).digest('hex'),
      };
    }
    return results;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

async function main() {
  const outDir = path.join(ROOT, 'docs', 'screenshots');
  const results = await generateCrewWebps(outDir);
  for (const role of CREW_ROLES) {
    const r = results[role];
    console.log(`crew-${role}.webp ${Math.round(r.bytes / 1024)} KB (quality ${r.quality}) · .guardallow line:\ndocs/screenshots/crew-${role}.webp binary-media sha256:${r.sha256}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
