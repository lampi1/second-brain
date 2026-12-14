// Build: main (ESM) and preload (CJS, sandboxed) with esbuild, renderer with Vite, plus the icons and the publish guard's
// scanner (out/guard/scan.mjs). Output in out/.
// Usage: node scripts/build.mjs [--dev]   (--dev: sourcemaps, no minify)
import { build as esbuild } from 'esbuild';
import { build as vite } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
fs.rmSync(path.join(root, 'out'), { recursive: true, force: true });

const common = { bundle: true, platform: 'node', target: 'node22', sourcemap: dev ? 'inline' : false, minify: false, logLevel: 'warning', alias: { '@shared': path.join(root, 'src/shared') } };
await esbuild({ ...common, entryPoints: [path.join(root, 'src/main/rules/runtime.ts')], outfile: path.join(root, 'out/rules/runtime.mjs'), format: 'esm' });
await esbuild({ ...common, entryPoints: [path.join(root, 'src/main/rules/cli.ts')], outfile: path.join(root, 'out/rules/cli.mjs'), format: 'esm' });
fs.cpSync(path.join(root, 'src/main/rules/hooks'), path.join(root, 'out/rules/hooks'), { recursive: true });
// the Task page's own DevOps reader for brains without ops/tools/devops-me.mjs (tasks/service.ts appScript, issue #95)
fs.mkdirSync(path.join(root, 'out/tasks'), { recursive: true });
fs.copyFileSync(path.join(root, 'src/main/tasks/devops-me.mjs'), path.join(root, 'out/tasks/devops-me.mjs'));
await esbuild({ ...common, entryPoints: [path.join(root, 'src/main/index.ts')], outfile: path.join(root, 'out/main/index.js'), format: 'esm', external: ['electron', 'playwright-core'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });

// Read-only page and estimate calculations, started lazily on the first request.
await esbuild({ ...common, entryPoints: [path.join(root, 'src/main/agent-runtime/entry.ts')], outfile: path.join(root, 'out/main/agent-runtime.js'), format: 'esm', external: ['electron'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });
await esbuild({ ...common, entryPoints: [path.join(root, 'src/main/read-worker.ts')], outfile: path.join(root, 'out/main/read-worker.js'), format: 'esm' });
// run_code's file reads (Read, Grep, Glob of Code Mode, ADR 0331) off the main process, in their own thread
await esbuild({ ...common, entryPoints: [path.join(root, 'src/main/code-mode/fs-worker.ts')], outfile: path.join(root, 'out/main/code-mode-fs-worker.js'), format: 'esm' });

// the hybrid search's worker thread (src/main/search/hybrid/worker.ts), next to the main bundle
await esbuild({ ...common, entryPoints: [path.join(root, 'src/main/search/hybrid/worker.ts')], outfile: path.join(root, 'out/main/search-worker.js'), format: 'esm',
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });
// its runtime packages (loaded with createRequire, never bundled: native code, ADR 0094) travel in out/node_modules, so
// the dev build and every release (a copy of out/) resolve them; onnxruntime-node keeps only this platform's CPU binaries.
// TypeScript declarations stay out: nothing loads them at run time, and the deepest one made the Windows installer's
// longest path (Inno Setup 6 stops at 259 characters, ADR 0314)
// the voice process (src/main/voice/worker.ts, ADR 0152): its own bundle, sherpa-onnx (native, with its own onnxruntime)
// beside it in out/node_modules
await esbuild({ ...common, entryPoints: [path.join(root, 'src/main/voice/worker.ts')], outfile: path.join(root, 'out/main/voice-worker.js'), format: 'esm', external: ['sherpa-onnx-node'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } });
const runtime = ['onnxruntime-node', 'onnxruntime-common', '@huggingface/tokenizers', 'sqlite-vec', `sqlite-vec-${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`,
  'sherpa-onnx-node', `sherpa-onnx-${process.platform === 'win32' ? 'win' : process.platform}-${process.arch}`, 'playwright-core'];
for (const pkg of runtime) {
  const src = path.join(root, 'node_modules', pkg);
  if (!fs.existsSync(src)) continue; // another platform's optional package
  fs.cpSync(src, path.join(root, 'out', 'node_modules', pkg), { recursive: true, filter: f => {
    const rel = path.relative(src, f).replace(/\\/g, '/');
    if (/\.d\.[cm]?ts$/.test(rel)) return false;
    if (pkg !== 'onnxruntime-node' || !rel.startsWith('bin/')) return true;
    const [, , plat, arch, file] = rel.split('/'); // bin/napi-v6/<platform>/<arch>/<file>
    if (plat && plat !== process.platform) return false;
    if (arch && arch !== process.arch) return false;
    return !file || !/^(DirectML|dxcompiler|dxil)\.dll$/i.test(file); // GPU (DirectML) only: the search runs on CPU
  } });
}
await esbuild({ ...common, entryPoints: [path.join(root, 'src/preload/index.ts')], outfile: path.join(root, 'out/preload/index.cjs'), format: 'cjs', external: ['electron'] });
// Page scripts injected into browser tabs: plain strings built from TS sources
await vite({ configFile: path.join(root, 'vite.config.ts'), mode: dev ? 'development' : 'production', logLevel: 'warn' });
// the app icon (window, taskbar, shortcuts): build/icon.ico from scripts/make-icon.cjs
for (const f of ['icon.ico', 'icon.png']) fs.copyFileSync(path.join(root, 'build', f), path.join(root, 'out', f));
// the chess engine of the Scacchi page (ADR 0304): Stockfish's two files with its licence, copied as they are; the app
// starts the script as its own process and speaks UCI to it (src/main/chess/engine.ts), nothing of it is bundled
fs.cpSync(path.join(root, 'vendor', 'stockfish'), path.join(root, 'out', 'chess-engine'), { recursive: true });
// Code Mode's sandbox (ADR 0331): QuickJS's WASM binary beside the main bundle (code-mode/sandbox.ts reads it from
// there); its JS glue is bundled, so a release (a copy of out/) needs no node_modules for it
fs.copyFileSync(path.join(root, 'node_modules', '@jitl', 'quickjs-wasmfile-release-sync', 'dist', 'emscripten-module.wasm'), path.join(root, 'out', 'main', 'quickjs.wasm'));
// the notices a release (a copy of out/) must carry: the third-party entries, and the licences of the chess pieces,
// chess.js, and the bundled Inter and JetBrains Mono fonts
fs.copyFileSync(path.join(root, 'NOTICE'), path.join(root, 'out', 'NOTICE'));
fs.mkdirSync(path.join(root, 'out', 'licenses'), { recursive: true });
fs.copyFileSync(path.join(root, 'node_modules', 'chess.js', 'LICENSE'), path.join(root, 'out', 'licenses', 'CHESS-JS-LICENSE.txt'));
fs.copyFileSync(path.join(root, 'src', 'renderer', 'assets', 'chess', 'chessnut', 'LICENSE.txt'), path.join(root, 'out', 'licenses', 'CHESSNUT-PIECES-LICENSE.txt'));
fs.copyFileSync(path.join(root, 'node_modules', '@fontsource-variable', 'inter', 'LICENSE'), path.join(root, 'out', 'licenses', 'INTER-FONT-LICENSE.txt'));
fs.copyFileSync(path.join(root, 'node_modules', '@fontsource-variable', 'jetbrains-mono', 'LICENSE'), path.join(root, 'out', 'licenses', 'JETBRAINS-MONO-FONT-LICENSE.txt'));
// the publish guard's scanner (tools/guard/scan.mjs, ADR 0061): brain/guard.ts runs it before each domain push; here it
// travels with out/, so the dev build and every release (a copy of out/, scripts/release.mjs) find it at out/guard/
fs.mkdirSync(path.join(root, 'out', 'guard'), { recursive: true });
fs.copyFileSync(path.join(root, 'tools', 'guard', 'scan.mjs'), path.join(root, 'out', 'guard', 'scan.mjs'));
console.log(`built ${dev ? '(dev) ' : ''}→ out/`);
