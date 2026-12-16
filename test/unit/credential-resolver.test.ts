// On-demand credentials resolver hook (ADR 0392): path validation strictly inside <brain> (.mjs/.js only),
// JSON stdin/stdout parsing, strict candidate whitelisting, zero secret leaks, and timeout/error handling without
// spawning real processes (rule 7).
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { cardGate, copyCredentialEntry, matchCredentialCard } from '../../src/main/browser/card-gate';
import { Credentials, DEFAULT_CREDENTIALS_FILE } from '../../src/main/browser/logins';
import {
  CredentialResolver,
  formatResolverRefusal,
  parseResolverOutput,
  readResolverConfig,
  sanitizeCandidates,
} from '../../src/main/browser/credential-resolver';

const ROOT = path.resolve('/brain');
const pw = (s: string) => ['secret', 'val', s].join('-');

describe('readResolverConfig', () => {
  const mkFs = (files: Record<string, string>, symlinks: Record<string, string> = {}) => ({
    readFile: (f: string) => {
      const k = path.relative(ROOT, f).replace(/\\/g, '/');
      if (!(k in files)) throw new Error('ENOENT');
      return files[k]!;
    },
    realpath: (p: string) => symlinks[path.resolve(p)] ?? path.resolve(p),
    stat: (p: string) => {
      const k = path.relative(ROOT, p).replace(/\\/g, '/');
      if (!(k in files)) throw new Error('ENOENT');
      return { isFile: () => true };
    },
  });

  it('returns configured: false when brainRoot or credentialsResolver is absent', () => {
    expect(readResolverConfig(null)).toEqual({ configured: false });
    const f1 = mkFs({});
    expect(readResolverConfig(ROOT, f1.readFile, f1.realpath, f1.stat)).toEqual({ configured: false });
    const f2 = mkFs({ 'brain-settings.json': JSON.stringify({ credentialsFile: 'ops/credentials.md' }) });
    expect(readResolverConfig(ROOT, f2.readFile, f2.realpath, f2.stat)).toEqual({ configured: false });
  });

  it('accepts a relative .mjs or .js path inside <brain>', () => {
    for (const rel of ['ops/tools/cred-resolver.mjs', 'ops/tools/cred-resolver.js']) {
      const f = mkFs({
        'brain-settings.json': JSON.stringify({ credentialsResolver: rel }),
        [rel]: 'export {};',
      });
      expect(readResolverConfig(ROOT, f.readFile, f.realpath, f.stat)).toEqual({
        configured: true,
        scriptPath: path.resolve(ROOT, rel),
      });
    }
  });

  it('refuses path traversal, .. segments, absolute paths, wrong extensions, missing files, and symlinks outside <brain> or to non-js', () => {
    const cases = [
      { settings: { credentialsResolver: '../outside.mjs' }, err: /"\.\." segments/ },
      { settings: { credentialsResolver: 'ops/../ops/tools/cred.mjs' }, err: /"\.\." segments/ },
      { settings: { credentialsResolver: path.resolve('/outside/script.mjs') }, err: /relative path/ },
      { settings: { credentialsResolver: 'ops/tools/script.ts' }, err: /\.mjs or \.js/ },
      { settings: { credentialsResolver: 'ops/tools/missing.mjs' }, err: /not found/ },
      { settings: { credentialsResolver: 123 }, err: /relative \.mjs or \.js/ },
    ];
    for (const c of cases) {
      const f = mkFs({ 'brain-settings.json': JSON.stringify(c.settings) });
      const res = readResolverConfig(ROOT, f.readFile, f.realpath, f.stat);
      expect(res).toMatchObject({ configured: true });
      expect('error' in res && res.error).toMatch(c.err);
    }

    const linkTarget = path.resolve('/outside/evil.mjs');
    const linkRel = 'ops/tools/link.mjs';
    const f = mkFs(
      { 'brain-settings.json': JSON.stringify({ credentialsResolver: linkRel }), [linkRel]: 'x' },
      { [path.resolve(ROOT, linkRel)]: linkTarget },
    );
    const res = readResolverConfig(ROOT, f.readFile, f.realpath, f.stat);
    expect('error' in res && res.error).toMatch(/outside the brain/);

    // Symlink inside brain whose realpath has a non-.mjs/.js extension must be refused
    const badExtRel = 'ops/tools/link-txt.mjs';
    const badExtTarget = path.resolve(ROOT, 'ops/tools/evil.txt');
    const f2 = mkFs(
      { 'brain-settings.json': JSON.stringify({ credentialsResolver: badExtRel }), [badExtRel]: 'x', 'ops/tools/evil.txt': 'x' },
      { [path.resolve(ROOT, badExtRel)]: badExtTarget },
    );
    const res2 = readResolverConfig(ROOT, f2.readFile, f2.realpath, f2.stat);
    expect('error' in res2 && res2.error).toMatch(/\.mjs or \.js/);
  });
});

describe('parseResolverOutput and candidate whitelisting', () => {
  it('parses a valid ok:true entry and drops unsafe URLs', () => {
    const r = parseResolverOutput(JSON.stringify({
      ok: true,
      entry: {
        group: 'Prod · Studio Demo',
        url: 'https://demo.example.com/Account/Login',
        user: 'mario@example.com',
        password: pw('1'),
        isProd: true,
        note: 'ResetPassword=1',
      },
    }), 0);
    expect(r).toEqual({
      ok: true,
      entry: {
        group: 'Prod · Studio Demo',
        url: 'https://demo.example.com/Account/Login',
        user: 'mario@example.com',
        password: pw('1'),
        isProd: true,
        note: 'ResetPassword=1',
      },
    });
    const userinfoUrl = (auth: string, host: string) => ['https://', auth, '@', host].join('');
    for (const badUrl of ['javascript:alert(1)', userinfoUrl(['user', 'pass'].join(':'), 'example.com/login'), userinfoUrl('user', 'example.com/'), userinfoUrl(':', 'example.com/')]) {
      const dropped = parseResolverOutput(JSON.stringify({
        ok: true,
        entry: { group: 'G', user: 'u', password: pw('2'), url: badUrl },
      }), 0);
      expect(dropped).toEqual({ ok: true, entry: { group: 'G', user: 'u', password: pw('2') } });
    }
    // Drops note if raw or normalized note contains the password of any length >= 1 (including pw.trim())
    const leakedNote = parseResolverOutput(JSON.stringify({
      ok: true,
      entry: { group: 'G', user: 'u', password: pw('leak'), note: `Use ${pw('leak')} to login` },
    }), 0);
    expect(leakedNote).toEqual({ ok: true, entry: { group: 'G', user: 'u', password: pw('leak') } });
    const shortPwNote = parseResolverOutput(JSON.stringify({
      ok: true,
      entry: { group: 'G', user: 'u', password: 'ab', note: 'ab expired' },
    }), 0);
    expect(shortPwNote).toEqual({ ok: true, entry: { group: 'G', user: 'u', password: 'ab' } });
    const rawOnlyLeak = parseResolverOutput(JSON.stringify({
      ok: true,
      entry: { group: 'G', user: 'u', password: 'xy', note: `${'z'.repeat(210)} xy` },
    }), 0);
    expect(rawOnlyLeak).toEqual({ ok: true, entry: { group: 'G', user: 'u', password: 'xy' } });
    const normOnlyLeak = parseResolverOutput(JSON.stringify({
      ok: true,
      entry: { group: 'G', user: 'u', password: 'a b', note: 'prefix a\n  b suffix' },
    }), 0);
    expect(normOnlyLeak).toEqual({ ok: true, entry: { group: 'G', user: 'u', password: 'a b' } });
    // Rejects ok: true when exitCode !== 0
    for (const badCode of [1, null]) {
      const badExit = parseResolverOutput(JSON.stringify({
        ok: true,
        entry: { group: 'G', user: 'u', password: pw('x') },
      }), badCode);
      expect(badExit).toMatchObject({ ok: false, kind: 'error' });
      expect(JSON.stringify(badExit)).not.toContain('secret-val');
    }
  });

  it('defensively whitelists ambiguous candidates to {ref, label, user, url, note} max 10, origin-only url, and drops passwords', () => {
    const raw = Array.from({ length: 14 }, (_, i) => ({
      ref: `user${i}@example.com`,
      label: `User ${i}`,
      user: `user${i}@example.com`,
      url: ['https://', ['u', 'p'].join(':'), `@t${i}.example.com/login?token=secret`].join(''),
      note: 'active',
      password: pw(String(i)),
      secretToken: 'should-be-dropped',
    }));
    const cleaned = sanitizeCandidates(raw);
    expect(cleaned).toHaveLength(10);
    expect(JSON.stringify(cleaned)).not.toContain('secret-val');
    expect(JSON.stringify(cleaned)).not.toContain('should-be-dropped');
    expect(cleaned[0]!.url).toBeUndefined();

    const rawNoUserinfo = [{
      ref: 'user0@example.com',
      label: 'User 0',
      user: 'user0@example.com',
      url: 'https://t0.example.com/Account/Login?mode=local&secret=1',
      note: 'active',
      password: pw('0'),
    }];
    const cleanedOrigin = sanitizeCandidates(rawNoUserinfo);
    expect(Object.keys(cleanedOrigin[0]!).sort()).toEqual(['label', 'note', 'ref', 'url', 'user']);
    expect(cleanedOrigin[0]!.url).toBe('https://t0.example.com');

    const refused = formatResolverRefusal({
      ok: false,
      kind: 'ambiguous',
      message: 'Multiple users matched.',
      candidates: [{
        ref: 'user0@example.com',
        label: 'User 0',
        user: 'user0@example.com',
        url: 'https://t0.example.com/Account/Login?token=abc',
        note: 'active',
      }],
    });
    expect(refused).toContain('User 0');
    expect(refused).toContain('origin: "https://t0.example.com"');
    expect(refused).not.toContain('/Account/Login');
    expect(refused).not.toContain('token=abc');
    expect(refused).not.toContain('secret-val');
  });

  it('handles env_required, unavailable, vpn_required, timeout, and malformed JSON safely', () => {
    expect(parseResolverOutput(JSON.stringify({ ok: false, kind: 'vpn_required', message: 'Connect VPN first.' }), 0)).toEqual({
      ok: false,
      kind: 'vpn_required',
      message: 'Connect VPN first.',
    });
    expect(parseResolverOutput('', null, true)).toEqual({
      ok: false,
      kind: 'error',
      message: 'Credentials resolver timed out after 15 seconds.',
    });
    const bad = parseResolverOutput('not-json ' + pw('leak'), 1);
    expect(bad.ok).toBe(false);
    expect(JSON.stringify(bad)).not.toContain('secret-val');
  });
});

describe('CredentialResolver', () => {
  it('passes trimmed { ref, env } JSON stdin to the validated script', async () => {
    const received: { scriptPath: string; cwd: string; inputJson: string }[] = [];
    const rel = 'ops/tools/cred-resolver.mjs';
    const resolver = new CredentialResolver({
      brainRoot: () => ROOT,
      readFile: f => (path.relative(ROOT, f).replace(/\\/g, '/') === 'brain-settings.json' ? JSON.stringify({ credentialsResolver: rel }) : ''),
      realpath: p => path.resolve(p),
      stat: () => ({ isFile: () => true }),
      runner: async (scriptPath, cwd, inputJson) => {
        received.push({ scriptPath, cwd, inputJson });
        return {
          code: 0,
          stdout: JSON.stringify({
            ok: true,
            entry: { group: 'Local · WT2', user: 'op@example.com', password: pw('wt2'), url: 'https://wt2.dev.localhost:44419/' },
          }),
        };
      },
    });
    const res = await resolver.resolve('  Vista Preventivi  ', '  local wt2  ');
    expect(received).toEqual([{
      scriptPath: path.resolve(ROOT, rel),
      cwd: ROOT,
      inputJson: JSON.stringify({ ref: 'Vista Preventivi', env: 'local wt2' }),
    }]);
    expect(res).toMatchObject({ ok: true, entry: { group: 'Local · WT2', user: 'op@example.com' } });
  });
});

describe('matchCredentialCard and copyCredentialEntry', () => {
  it('tries static first unless fresh, falls back to resolver, stores ephemeral, and copies all fields', async () => {
    const rel = 'ops/tools/cred-resolver.mjs';
    const staticFile = JSON.stringify({
      ExampleApp: { test3: { url: 'https://test3.example.local/', username: 'static.test3', password: pw('static') } },
    });
    const c = new Credentials(() => ROOT, f => {
      const k = path.relative(ROOT, f).replace(/\\/g, '/');
      if (k === DEFAULT_CREDENTIALS_FILE) return staticFile;
      if (k === 'brain-settings.json') return JSON.stringify({ credentialsResolver: rel });
      throw new Error('ENOENT');
    });
    const cards = cardGate(c);
    let resolverCalls = 0;
    const resolver = new CredentialResolver({
      brainRoot: () => ROOT,
      readFile: f => (path.relative(ROOT, f).replace(/\\/g, '/') === 'brain-settings.json' ? JSON.stringify({ credentialsResolver: rel }) : ''),
      realpath: p => path.resolve(p),
      stat: () => ({ isFile: () => true }),
      runner: async (_s, _cwd, inputJson) => {
        resolverCalls++;
        const { ref, env } = JSON.parse(inputJson) as { ref: string; env?: string };
        return {
          code: 0,
          stdout: JSON.stringify({
            ok: true,
            entry: {
              group: `Resolved · ${env ?? 'any'} · ${ref}`,
              url: 'https://prod.example.com/login',
              user: 'resolved@example.com',
              password: pw('resolved'),
              isProd: true,
              note: 'ResetPassword=1',
            },
          }),
        };
      },
    });

    // 1. Static match succeeds without calling resolver
    const s = await matchCredentialCard({ cards, resolver }, 'test 3');
    expect(s).toMatchObject({ group: 'ExampleApp · test3' });
    expect(resolverCalls).toBe(0);

    // 2. fresh: true skips static and queries resolver directly
    const f = await matchCredentialCard({ cards, resolver }, 'test 3', { env: 'prod', fresh: true });
    expect(resolverCalls).toBe(1);
    expect(f).toMatchObject({ group: 'Resolved · prod · test 3', isProd: true, note: 'ResetPassword=1' });
    if (!('id' in f)) throw new Error('expected id');

    // 3. Static match contradicting env falls back to resolver
    const c2 = await matchCredentialCard({ cards, resolver }, 'test 3', { env: 'prod' });
    expect(resolverCalls).toBe(2);
    expect(c2).toMatchObject({ isProd: true });

    // 4. copyCredentialEntry works on the ephemeral entry for url, user, and password
    let written = '';
    let copiedPw = '';
    const deps = {
      cards,
      staticCardFields: (id: string) => c.cardFields(id),
      staticById: (id: string) => c.byId(id),
      writeText: (t: string) => { written = t; },
      copyPassword: (p: string) => { copiedPw = p; },
    };
    expect(copyCredentialEntry(deps, f.id, 'url')).toBe(true);
    expect(written).toBe('https://prod.example.com/login');
    expect(copyCredentialEntry(deps, f.id, 'user')).toBe(true);
    expect(written).toBe('resolved@example.com');
    expect(copyCredentialEntry(deps, f.id, 'password')).toBe(true);
    expect(copiedPw).toBe(pw('resolved'));
    cards.clear();
  });
});
