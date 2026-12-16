// The gate of the Orchestrator's credential card (ADR 0367, ADR 0392): an entry the card shows is live for
// CREDENTIAL_CARD_MS (1 hour) from the moment app_show_credentials matched it; only while it is live does main answer
// the renderer its URL and user (credentials:card) and, on «Mostra», its password (credentials:reveal). Supports both
// static file entries (read from the file again at each answer) and ephemeral in-memory entries from credentialsResolver
// (never persisted to disk, auto-purged on expiry and cleared on shutdown). Also exports `matchCredentialCard` and
// `copyCredentialEntry` so `browser/service.ts` and unit tests share the exact lookup, fallback, and click-to-copy
// paths. Pure apart from the clock; logging stays with the caller, id only.
import crypto from 'node:crypto';
import type { CardMatch } from './logins';
import { formatResolverRefusal, type CredentialResolver, type ResolverEntry } from './credential-resolver';
import { CREDENTIAL_CARD_MS } from '../../shared/credential-card';

export interface CardSource {
  cardMatch(ref: string, opts?: { allowProduction?: boolean; env?: string }): CardMatch;
  cardFields(id: string): { user: string; url?: string } | null;
  cardPassword(id: string): string | null;
}

interface EphemeralEntry {
  until: number;
  user: string;
  password: string;
  url?: string;
  timer?: ReturnType<typeof setTimeout>;
}

export function cardGate(src: CardSource, now: () => number = Date.now) {
  const live = new Map<string, number>();
  const ephemeral = new Map<string, EphemeralEntry>();

  const purge = (t = now()): void => {
    for (const [id, until] of live) {
      if (until <= t) live.delete(id);
    }
    for (const [id, e] of ephemeral) {
      if (e.until <= t) {
        if (e.timer) clearTimeout(e.timer);
        ephemeral.delete(id);
      }
    }
  };

  const isLive = (id: string): boolean => {
    purge();
    return ephemeral.has(id) || live.has(id);
  };

  return {
    /** app_show_credentials: static file match (id, group, optional prod/note, or refusal); a hit goes live for CREDENTIAL_CARD_MS. */
    match(ref: string, opts?: { allowProduction?: boolean; env?: string }): CardMatch {
      purge();
      const m = src.cardMatch(ref, opts);
      if ('id' in m) live.set(m.id, now() + CREDENTIAL_CARD_MS);
      return m;
    },
    /** Stores a resolved entry ONLY in memory for CREDENTIAL_CARD_MS; returns opaque id and non-secret metadata. */
    putEphemeral(entry: ResolverEntry): { id: string; group: string; isProd?: boolean; note?: string } {
      purge();
      const id = `eph-${crypto.randomBytes(8).toString('hex')}`;
      const timer = setTimeout(() => { ephemeral.delete(id); }, CREDENTIAL_CARD_MS);
      (timer as { unref?: () => void }).unref?.();
      ephemeral.set(id, {
        until: now() + CREDENTIAL_CARD_MS,
        user: entry.user,
        password: entry.password,
        ...(entry.url ? { url: entry.url } : {}),
        timer,
      });
      return {
        id,
        group: entry.group,
        ...(entry.isProd ? { isProd: true } : {}),
        ...(entry.note ? { note: entry.note } : {}),
      };
    },
    fields(id: string): { user: string; url?: string } | null {
      purge();
      const e = ephemeral.get(id);
      if (e) return { user: e.user, ...(e.url ? { url: e.url } : {}) };
      return live.has(id) ? src.cardFields(id) : null;
    },
    reveal(id: string): string | null {
      purge();
      const e = ephemeral.get(id);
      if (e) return e.password;
      return live.has(id) ? src.cardPassword(id) : null;
    },
    isLive,
    ephemeralCount: () => { purge(); return ephemeral.size; },
    clear(): void {
      for (const e of ephemeral.values()) if (e.timer) clearTimeout(e.timer);
      ephemeral.clear();
      live.clear();
    },
  };
}

export type CardGate = ReturnType<typeof cardGate>;

/** Resolves a credential card match: static file (unless `fresh`) -> configured `credentialsResolver` -> refusal. */
export async function matchCredentialCard(
  d: {
    cards: CardGate;
    resolver: Pick<CredentialResolver, 'config' | 'resolve'>;
    onEvent?: (msg: string, data: Record<string, unknown>) => void;
  },
  ref: string,
  opts?: { env?: string; fresh?: boolean },
): Promise<CardMatch> {
  const cleanRef = typeof ref === 'string' ? ref.trim().slice(0, 200) : '';
  if (!cleanRef) return { refusal: 'Refused: ref is empty. Pass the host, the user name or the words the user used ("test 3").' };
  const env = typeof opts?.env === 'string' ? opts.env.trim().slice(0, 100) : undefined;
  const fresh = opts?.fresh === true;
  let staticRes: CardMatch | null = null;
  if (!fresh) {
    staticRes = d.cards.match(cleanRef, { allowProduction: true, ...(env ? { env } : {}) });
    if ('id' in staticRes) {
      d.onEvent?.('credentials card shown', { id: staticRes.id, ...(staticRes.isProd ? { prod: true } : {}) });
      return staticRes;
    }
  }
  const cfg = d.resolver.config();
  if (!cfg.configured) {
    return fresh
      ? { refusal: 'Refused: fresh lookup requested, but no credentialsResolver is configured in brain-settings.json.' }
      : staticRes!;
  }
  if ('error' in cfg) return { refusal: cfg.error };
  const resolved = await d.resolver.resolve(cleanRef, env);
  if (resolved.ok) {
    const m = d.cards.putEphemeral(resolved.entry);
    d.onEvent?.('credentials card shown (ephemeral)', { id: m.id, ...(m.isProd ? { prod: true } : {}) });
    return m;
  }
  d.onEvent?.('credentials resolver did not match', { kind: resolved.kind });
  return { refusal: formatResolverRefusal(resolved) };
}

/** Handles `credentials:copy` for both live cards (static or ephemeral) and the Credenziali panel (`byId`). */
export function copyCredentialEntry(
  d: {
    cards: CardGate;
    staticCardFields: (id: string) => { user: string; url?: string } | null;
    staticById: (id: string) => { user: string; password: string } | null;
    writeText: (text: string) => void;
    copyPassword: (pw: string) => void;
    onPasswordCopy?: (msg: string, id: string) => void;
  },
  id: string,
  field: 'user' | 'password' | 'url',
): boolean {
  if (field === 'url') {
    const f = d.cards.fields(id) ?? d.staticCardFields(id);
    if (!f?.url) return false;
    d.writeText(f.url);
    return true;
  }
  if (d.cards.isLive(id)) {
    if (field === 'user') {
      const f = d.cards.fields(id);
      if (!f) return false;
      d.writeText(f.user);
      return true;
    }
    const pw = d.cards.reveal(id);
    if (!pw) return false;
    d.copyPassword(pw);
    d.onPasswordCopy?.('password copied from the credentials card', id);
    return true;
  }
  const e = d.staticById(id);
  if (!e) return false;
  if (field === 'user') { d.writeText(e.user); return true; }
  d.copyPassword(e.password);
  d.onPasswordCopy?.('password copied from the Credenziali panel', id);
  return true;
}
