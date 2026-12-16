// On-demand credentials resolver hook (ADR 0392): runs a brain-configured Node script (`credentialsResolver` in
// <brain>/brain-settings.json) with `{ ref, env? }` on stdin and strict JSON on stdout so the Orchestrator's
// `app_show_credentials` card can look up accounts beyond the static credentials file (e.g. local, test or production
// databases) without secrets ever touching disk, logs or the model's context. Security boundaries: the configured path
// must be a relative `.mjs`/`.js` file strictly inside `<brain>` (realpath-checked), invoked only via `execFile` with
// `shell: false`, 15 s timeout and 256 KB maxBuffer; stdout is never logged or saved, and ambiguous candidates are
// defensively whitelisted to `{ ref, label, user, url, note }`. Used by main/browser/service.ts; unit-tested in
// test/unit/credential-resolver.test.ts.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { findNode } from '../update/source';

export const RESOLVER_TIMEOUT_MS = 15_000;
export const RESOLVER_MAX_BUFFER = 256 * 1024;
export const RESOLVER_MAX_CANDIDATES = 10;

export interface ResolverEntry {
  group: string;
  user: string;
  password: string;
  url?: string;
  isProd?: boolean;
  note?: string;
}

export interface ResolverCandidate {
  ref: string;
  label: string;
  user: string;
  url?: string;
  note?: string;
}

export type ResolverKind = 'ambiguous' | 'env_required' | 'unavailable' | 'not_found' | 'vpn_required' | 'error';

export type ResolverResult =
  | { ok: true; entry: ResolverEntry }
  | { ok: false; kind: ResolverKind; message: string; candidates?: ResolverCandidate[] };

export type ResolverConfig =
  | { configured: false }
  | { configured: true; scriptPath: string }
  | { configured: true; error: string };

export interface ResolverRunOutput {
  stdout: string;
  code: number | null;
  killed?: boolean;
}

export type ResolverRunner = (scriptPath: string, cwd: string, inputJson: string) => Promise<ResolverRunOutput>;

const ALLOWED_KINDS = new Set<ResolverKind>(['ambiguous', 'env_required', 'unavailable', 'not_found', 'vpn_required', 'error']);
const oneLine = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const httpUrl = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return undefined;
  if (/^https?:\/\/[^/?#]*@/i.test(trimmed)) return undefined;
  try {
    const u = new URL(trimmed);
    if (!/^https?:$/.test(u.protocol)) return undefined;
    if (u.username || u.password) return undefined;
    return u.href.slice(0, 500);
  } catch {
    return undefined;
  }
};

const originOf = (v: unknown): string | undefined => {
  const safe = httpUrl(v);
  if (!safe) return undefined;
  try {
    return new URL(safe).origin;
  } catch {
    return undefined;
  }
};

function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Reads and validates `credentialsResolver` in `<brain>/brain-settings.json`: relative `.mjs`/`.js` inside `<brain>`. */
export function readResolverConfig(
  brainRoot: string | null,
  readFile: (f: string) => string = f => fs.readFileSync(f, 'utf8'),
  realpath: (p: string) => string = p => fs.realpathSync(p),
  stat: (p: string) => { isFile(): boolean } = p => fs.statSync(p),
): ResolverConfig {
  if (!brainRoot) return { configured: false };
  let raw: unknown;
  try {
    const parsed = JSON.parse(readFile(path.join(brainRoot, 'brain-settings.json')).replace(/^\uFEFF/, '')) as Record<string, unknown>;
    raw = parsed?.credentialsResolver;
  } catch {
    return { configured: false };
  }
  if (raw === undefined || raw === null) return { configured: false };
  if (typeof raw !== 'string') return { configured: true, error: 'Refused: credentialsResolver in brain-settings.json must be a relative .mjs or .js path.' };
  const rel = raw.trim();
  if (!rel) return { configured: false };
  if (path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || rel.startsWith('/') || rel.startsWith('\\')) {
    return { configured: true, error: 'Refused: credentialsResolver must be a relative path inside the brain folder.' };
  }
  if (rel.split(/[\\/]/).includes('..')) {
    return { configured: true, error: 'Refused: credentialsResolver must not contain ".." segments.' };
  }
  if (!/\.(?:mjs|js)$/i.test(rel)) {
    return { configured: true, error: 'Refused: credentialsResolver must point to a .mjs or .js script.' };
  }
  const resolvedRoot = path.resolve(brainRoot);
  const abs = path.resolve(resolvedRoot, rel);
  if (!isInside(resolvedRoot, abs)) {
    return { configured: true, error: 'Refused: credentialsResolver escapes the brain folder.' };
  }
  try {
    const realRoot = realpath(resolvedRoot);
    const realAbs = realpath(abs);
    if (!isInside(realRoot, realAbs)) {
      return { configured: true, error: 'Refused: credentialsResolver realpath resolves outside the brain folder.' };
    }
    if (!/\.(?:mjs|js)$/i.test(realAbs)) {
      return { configured: true, error: 'Refused: credentialsResolver target must be a .mjs or .js script.' };
    }
    if (!stat(realAbs).isFile()) {
      return { configured: true, error: 'Refused: credentialsResolver is not a regular file.' };
    }
    return { configured: true, scriptPath: realAbs };
  } catch {
    return { configured: true, error: 'Refused: configured credentialsResolver script was not found inside the brain folder.' };
  }
}

/** Whitelists candidate fields strictly to `{ ref, label, user, url, note }`, dropping any unexpected property. */
export function sanitizeCandidates(raw: unknown): ResolverCandidate[] {
  if (!Array.isArray(raw)) return [];
  const out: ResolverCandidate[] = [];
  for (const item of raw) {
    if (out.length >= RESOLVER_MAX_CANDIDATES) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const c = item as Record<string, unknown>;
    const ref = oneLine(c.ref, 200);
    const label = oneLine(c.label, 200);
    const user = oneLine(c.user, 200);
    if (!ref && !label && !user) continue;
    const url = originOf(c.url);
    const note = oneLine(c.note, 200) || undefined;
    out.push({
      ref: ref || user || label,
      label: label || user || ref,
      user,
      ...(url ? { url } : {}),
      ...(note ? { note } : {}),
    });
  }
  return out;
}

/** Parses and validates the single UTF-8 JSON object written by the resolver script to stdout. Never logs stdout. */
export function parseResolverOutput(stdout: string, exitCode: number | null, killed?: boolean): ResolverResult {
  if (killed) {
    return { ok: false, kind: 'error', message: 'Credentials resolver timed out after 15 seconds.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    return {
      ok: false,
      kind: 'error',
      message: exitCode !== 0 && exitCode !== null
        ? 'Credentials resolver failed without returning valid JSON.'
        : 'Credentials resolver returned an invalid response.',
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, kind: 'error', message: 'Credentials resolver returned an invalid response object.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.ok === true) {
    if (exitCode !== 0) {
      return { ok: false, kind: 'error', message: 'Credentials resolver exited with a non-zero status.' };
    }
    const rawEntry = obj.entry;
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      return { ok: false, kind: 'error', message: 'Credentials resolver returned an invalid entry.' };
    }
    const e = rawEntry as Record<string, unknown>;
    const group = oneLine(e.group, 120);
    const user = oneLine(e.user, 200);
    const pw = typeof e.password === 'string' && e.password.length > 0 ? e.password : '';
    if (!group || !user || !pw) {
      return { ok: false, kind: 'error', message: 'Credentials resolver returned an incomplete entry.' };
    }
    const url = httpUrl(e.url);
    const isProd = e.isProd === true ? true : undefined;
    const rawNote = typeof e.note === 'string' ? e.note : '';
    const normNote = oneLine(e.note, 200);
    const pwTrim = pw.trim();
    const noteLeaksPw = (s: string): boolean => s.includes(pw) || (pwTrim.length > 0 && s.includes(pwTrim));
    const note = normNote && !noteLeaksPw(rawNote) && !noteLeaksPw(normNote) ? normNote : undefined;
    return {
      ok: true,
      entry: {
        group,
        user,
        password: pw,
        ...(url ? { url } : {}),
        ...(isProd ? { isProd: true } : {}),
        ...(note ? { note } : {}),
      },
    };
  }
  if (obj.ok === false) {
    const kind: ResolverKind = typeof obj.kind === 'string' && ALLOWED_KINDS.has(obj.kind as ResolverKind)
      ? (obj.kind as ResolverKind)
      : 'error';
    const message = oneLine(obj.message, 500) || 'Credentials resolver could not resolve this reference.';
    if (kind === 'ambiguous') {
      return { ok: false, kind, message, candidates: sanitizeCandidates(obj.candidates) };
    }
    return { ok: false, kind, message };
  }
  return { ok: false, kind: 'error', message: 'Credentials resolver returned an unexpected response shape.' };
}

/** Formats a non-secret refusal message for `app_show_credentials`, including whitelisted candidates if ambiguous. */
export function formatResolverRefusal(r: Extract<ResolverResult, { ok: false }>): string {
  if (r.kind === 'ambiguous' && r.candidates?.length) {
    const lines = r.candidates.map(c => {
      const origin = originOf(c.url);
      const parts = [
        `ref: "${c.ref}"`,
        ...(c.user ? [`user: "${c.user}"`] : []),
        ...(origin ? [`origin: "${origin}"`] : []),
        ...(c.note ? [`note: "${c.note}"`] : []),
      ];
      return `- ${c.label} (${parts.join(', ')})`;
    });
    return `Refused: ${r.message}\n${lines.join('\n')}\nAsk the user which account to show (pass its ref), never a password.`;
  }
  return /^Refused\b/i.test(r.message) ? r.message : `Refused (${r.kind}): ${r.message}`;
}

/** Executes the validated resolver script with `shell: false`, 15 s timeout, 256 KB maxBuffer, JSON stdin/stdout. */
export function defaultResolverRunner(scriptPath: string, cwd: string, inputJson: string): Promise<ResolverRunOutput> {
  const nodeExe = findNode();
  const exe = nodeExe ?? process.execPath;
  const env = nodeExe ? process.env : { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
  return new Promise(resolve => {
    const child = execFile(
      exe,
      [scriptPath, 'resolve'],
      { cwd, env, shell: false, timeout: RESOLVER_TIMEOUT_MS, maxBuffer: RESOLVER_MAX_BUFFER, windowsHide: true },
      (err, stdout) => {
        const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : null) : 0;
        const e = err as { killed?: boolean } | null;
        resolve({ stdout: String(stdout ?? ''), code, ...(e?.killed ? { killed: true } : {}) });
      },
    );
    child.stdin?.on('error', () => { /* child exited before reading stdin */ });
    child.stdin?.end(inputJson);
  });
}

export interface CredentialResolverDeps {
  brainRoot: () => string | null;
  runner?: ResolverRunner;
  readFile?: (f: string) => string;
  realpath?: (p: string) => string;
  stat?: (p: string) => { isFile(): boolean };
}

export class CredentialResolver {
  private readonly runner: ResolverRunner;
  constructor(private readonly deps: CredentialResolverDeps) {
    this.runner = deps.runner ?? defaultResolverRunner;
  }

  config(): ResolverConfig {
    return readResolverConfig(this.deps.brainRoot(), this.deps.readFile, this.deps.realpath, this.deps.stat);
  }

  async resolve(ref: string, env?: string): Promise<ResolverResult> {
    const root = this.deps.brainRoot();
    const cfg = readResolverConfig(root, this.deps.readFile, this.deps.realpath, this.deps.stat);
    if (!cfg.configured) {
      return { ok: false, kind: 'error', message: 'No credentialsResolver is configured in brain-settings.json.' };
    }
    if ('error' in cfg) {
      return { ok: false, kind: 'error', message: cfg.error };
    }
    const payload = {
      ref: ref.trim().slice(0, 200),
      ...(env?.trim() ? { env: env.trim().slice(0, 100) } : {}),
    };
    const out = await this.runner(cfg.scriptPath, path.resolve(root!), JSON.stringify(payload));
    return parseResolverOutput(out.stdout, out.code, out.killed);
  }
}
