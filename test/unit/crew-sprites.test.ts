// Unit tests for scripts/crew-sprites.mjs: verifies the five live crew roles (no Herald), HTML/SVG scene generation
// from the app's sprite modules, and deterministic RIFF animated WebP muxing without launching Electron.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM script without types
import * as cs from '../../scripts/crew-sprites.mjs';

const { CREW_ROLES, buildCrewHtml, encodeAnimatedWebp, extractWebpFrameChunks, loadSpriteRuntime } = cs as {
  CREW_ROLES: string[];
  loadSpriteRuntime(): Promise<unknown>;
  buildCrewHtml(roleId: string, css: string, runtime: unknown): string;
  extractWebpFrameChunks(webp: Buffer): { chunks: Buffer; hasAlpha: boolean };
  encodeAnimatedWebp(frames: Buffer[], width: number, height: number, durationMs: number): Buffer;
};

/** Builds a minimal valid single-frame RIFF WebP buffer with a VP8L chunk (supports alpha). */
function fakeFrameWebp(tag: 'VP8 ' | 'VP8L' = 'VP8L'): Buffer {
  const payload = Buffer.from([0x2f, 0x00, 0x00, 0x00, 0x10]);
  const pad = payload.length % 2 === 1 ? Buffer.from([0]) : Buffer.alloc(0);
  const chunk = Buffer.concat([Buffer.from(tag, 'ascii'), Buffer.from([payload.length, 0, 0, 0]), payload, pad]);
  const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), chunk]);
  const size = Buffer.allocUnsafe(4);
  size.writeUInt32LE(body.length, 0);
  return Buffer.concat([Buffer.from('RIFF', 'ascii'), size, body]);
}

describe('crew-sprites', () => {
  it('includes exactly the five live roles and excludes Herald', () => {
    expect(CREW_ROLES).toEqual(['orchestrator', 'strategist', 'scout', 'artisan', 'sentinel']);
    expect(CREW_ROLES).not.toContain('herald');
  });

  it('builds animated SVG HTML from the app sprite runtime for each live role', async () => {
    const runtime = await loadSpriteRuntime();
    const css = fs.readFileSync(path.resolve(import.meta.dirname, '../../src/renderer/styles/agent-sprite.css'), 'utf8');
    for (const role of CREW_ROLES) {
      const html = buildCrewHtml(role, css, runtime);
      expect(html).toContain(`data-sprite="${role}"`);
      expect(html).toContain('@keyframes spk-');
      expect(html).toContain('<svg viewBox=');
    }
  });

  it('muxes single-frame WebPs into a looping RIFF animated WebP with VP8X, ANIM and ANMF chunks', () => {
    const out = encodeAnimatedWebp([fakeFrameWebp('VP8L'), fakeFrameWebp('VP8L')], 132, 111, 50);
    expect(out.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(out.subarray(8, 12).toString('ascii')).toBe('WEBP');
    expect(out.readUInt32LE(4)).toBe(out.length - 8);
    expect(out.subarray(12, 16).toString('ascii')).toBe('VP8X');
    expect(out[20]! & 0x12).toBe(0x12); // animation + alpha flags
    const chunkIds: string[] = [];
    let off = 12;
    while (off + 8 <= out.length) {
      const id = out.subarray(off, off + 4).toString('ascii');
      const sz = out.readUInt32LE(off + 4);
      chunkIds.push(id);
      off += 8 + sz + (sz % 2);
    }
    expect(chunkIds).toEqual(['VP8X', 'ANIM', 'ANMF', 'ANMF']);
  });

  it('rejects non-WebP buffers in extractWebpFrameChunks', () => {
    expect(() => extractWebpFrameChunks(Buffer.from('PNG_NOT_WEBP'))).toThrow(/Invalid WebP/);
  });
});
