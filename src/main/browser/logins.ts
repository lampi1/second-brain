// The user's credentials file, read only for login hand-offs: an agent names an account (user name or e-mail), the
// banner shows that entry's user, URL and note, and the password is read again only when the user clicks "Copia
// password" (service.ts puts it on the clipboard). So a password never travels in a tool argument, an agent's context,
// the renderer or a log (the user, 2026-10-11: the chat had written the credentials only in its reasoning; ADR 0012).
// The file lives in the brain folder: `credentialsFile` in <brain>/brain-settings.json (a path inside the brain), else
// ops/credentials.md. Format: a .json file, or a .md/.txt file with JSON code blocks; every object with a string
// "password" and one of email | username | user | login is an entry (optional url, note). Pure (no Electron), unit-tested;
// used by browser/tabs.ts (owner), browser/tools.ts (lookup) and browser/service.ts (copy).
// The "Credenziali" panel (the user asked "dammi url e credenziali di test X" ~12 times in 6 days) lists every entry the
// same way: list() gives group, user, URL and note with an id, byId(id) reads the file again at the Copia click.
// Sign-in by name (#386, ADR 0310): siteCredential() gives the browser's fill_credential tool the user name and the
// password of an entry, only for the site the entry is for (the host of its url, or of an optional loginUrl when the
// sign-in page lives on another host) and never for an entry that looks like production. The agent names the account;
// the value goes from the file to the page's password field, never to the agent.
// Linking a site (#429): when the named account's entry is for another host (a test environment that moved), the
// refusal carries a link offer; the browser shows the user a Sì/No banner on the tab (hand-off kind "link": the user's
// click only, never an agent or the Orchestrator), and Sì makes linkSite() add the page's origin to the entry's loginUrl
// (a string, or a list once it has several). Only that key of that entry changes; the password is never read for it.
// The Orchestrator's credentials card (ADR 0367): cardMatch() finds the entry the user asked for («le credenziali di test
// 3») by a reference (a host, a user name or the words of its group), returning only its id and group to the tool;
// cardFields() gives the renderer its URL and user name, byId() its password, only on the user's click.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CredentialEntry, HandoffAccount } from '../../shared/contract';
import { ToolRefusal } from '../mcp/refusal';
import { renameWithRetry } from '../agents/local-store';

export const DEFAULT_CREDENTIALS_FILE = 'ops/credentials.md';
const USER_KEYS = ['email', 'username', 'user', 'login'] as const;

/** group: the keys that lead to the entry ("ExampleApp · test"), array indexes left out. */
interface Entry { user: string; password: string; url?: string; loginUrls?: string[]; note?: string; group: string }

/** An entry fill_credential could use on this page once the user links the page's site to it (#429). */
export interface LinkOffer { entryId: string; user: string; group: string; sites: string[]; host: string; origin: string }

/** fill_credential's refusal that comes with a link the user can allow (tools.ts opens the banner). */
export class LinkRefusal extends ToolRefusal {
  constructor(message: string, readonly link: LinkOffer) { super(message); }
}

/** What fill_credential may type, or why not (a text for the agent, with the fix; never a password), and maybe the link
 *  the user can allow with one click. */
export type SiteCredential = { user: string; password: string } | { refusal: string; link?: LinkOffer };

const oneLine = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);
const hostOf = (u: string | undefined): string => { try { return u ? new URL(u).host.toLowerCase() : ''; } catch { return ''; } };
/** "https://test-4.example.com/" of a page URL ('' for a page that is not http or https). */
const originOf = (u: string): string => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? `${x.origin}/` : ''; } catch { return ''; } };

/** The JSON documents of a file's text: the whole text, else each JSON code block of a Markdown file, with where the
 *  block's body sits (start, end) so linkSite can write it back in place. */
function documents(text: string): { doc: unknown; start: number; end: number }[] {
  const t = text.replace(/^\uFEFF/, ''), bom = text.length - t.length;
  try { return [{ doc: JSON.parse(t), start: bom, end: text.length }]; } catch { /* Markdown */ }
  const out: { doc: unknown; start: number; end: number }[] = [];
  for (const m of t.matchAll(/```[a-z]*\r?\n([\s\S]*?)```/gi)) {
    try { const start = bom + m.index! + m[0].length - 3 - m[1]!.length; out.push({ doc: JSON.parse(m[1]!), start, end: start + m[1]!.length }); } catch { /* not JSON */ }
  }
  return out;
}

const httpList = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === 'string' && /^https?:\/\//i.test(x));

/** Every entry object of a document, in order (pre-order, as parseEntries reads them), with the keys that lead to it. */
function walkEntries(doc: unknown, visit: (o: Record<string, unknown>, keys: string[]) => void): void {
  const walk = (v: unknown, depth: number, keys: string[]): void => {
    if (depth > 12 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1, keys); return; }
    const o = v as Record<string, unknown>;
    const key = USER_KEYS.find(k => typeof o[k] === 'string' && (o[k] as string).trim());
    if (key && typeof o.password === 'string' && o.password) visit(o, keys);
    for (const [k, x] of Object.entries(o)) walk(x, depth + 1, [...keys, k]);
  };
  walk(doc, 0, []);
}

/** Every entry of the file's text (a JSON document, or the JSON code blocks of a Markdown file). */
export function parseEntries(text: string): Entry[] {
  const out: Entry[] = [];
  for (const { doc } of documents(text)) walkEntries(doc, (o, keys) => {
    const key = USER_KEYS.find(k => typeof o[k] === 'string' && (o[k] as string).trim())!;
    const logins = httpList(o.loginUrl);
    out.push({
      user: (o[key] as string).trim(), password: o.password as string, group: oneLine(keys.join(' · '), 120),
      ...(typeof o.url === 'string' && /^https?:\/\//i.test(o.url) ? { url: o.url } : {}),
      ...(logins.length ? { loginUrls: logins } : {}),
      ...(typeof o.note === 'string' && o.note.trim() ? { note: oneLine(o.note, 200) } : {}),
    });
  });
  return out;
}

/** The file's text with `origin` added to the loginUrl of its index-th entry (a string, then a list), or null when that
 *  entry is not there. Only that key changes; the document (or its Markdown block) is written back as 2-space JSON with
 *  the file's own line ends. Pure. */
export function addLoginUrl(text: string, index: number, origin: string): string | null {
  let n = 0;
  for (const d of documents(text)) {
    let hit: Record<string, unknown> | null = null;
    walkEntries(d.doc, o => { if (n++ === index) hit = o; });
    if (!hit) continue;
    const o = hit as Record<string, unknown>, have = httpList(o.loginUrl);
    if (!have.some(u => hostOf(u) === hostOf(origin))) o.loginUrl = have.length ? [...have, origin] : origin;
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    let body = JSON.stringify(d.doc, null, 2).replace(/\n/g, eol);
    const old = text.slice(d.start, d.end);
    if (/\r?\n$/.test(old)) body += eol;
    return text.slice(0, d.start) + body + text.slice(d.end);
  }
  return null;
}

/** A stable id for the panel: position, group, user, URL and note (never the password), so a Copia after the file
 *  changed finds no entry instead of the wrong one (byId also refuses an id two entries share). */
export function entryId(e: Entry, index: number): string {
  return crypto.createHash('sha256').update(JSON.stringify([index, e.group, e.user, e.url ?? '', e.note ?? ''])).digest('hex').slice(0, 16);
}

/** What the panel shows of each entry (never the password). */
export function publicEntries(entries: Entry[]): CredentialEntry[] {
  return entries.map((e, i) => ({ id: entryId(e, i), group: e.group, user: e.user, ...(e.url ? { url: e.url } : {}), ...(e.note ? { note: e.note } : {}) }));
}

/** The hosts (with port) an entry signs in on: its url and its loginUrl. */
const hostsOf = (e: Pick<Entry, 'url' | 'loginUrls'>): string[] => [hostOf(e.url), ...(e.loginUrls ?? []).map(hostOf)].filter(Boolean);

/** The entry for an account: same user name (case-insensitive); with several, the one whose URL host is the page's. */
export function pick(entries: Entry[], account: string, pageUrl: string): Entry | undefined {
  const want = account.trim().toLowerCase();
  const same = entries.filter(e => e.user.toLowerCase() === want);
  const host = hostOf(pageUrl);
  return same.find(e => host && hostsOf(e).includes(host)) ?? same[0];
}

/** An entry that looks like a production account: "prod", "production" or "produzione" as a word of its group (the
 *  keys that lead to it) or a label of its hosts. The app types only test accounts (#386). */
export function looksProduction(e: Pick<Entry, 'group' | 'url' | 'loginUrls'>): boolean {
  const word = /(?:^|[^a-z0-9])(?:prod|production|produzione)(?:[^a-z0-9]|$)/i;
  return word.test(e.group) || [hostOf(e.url), ...(e.loginUrls ?? []).map(hostOf)].some(h => word.test(h));
}

/** What app_show_credentials learns of the entry it showed: an id (opaque), group label, and optional non-secret prod/note flags; or why none. */
export type CardMatch = { id: string; group: string; isProd?: boolean; note?: string } | { refusal: string };

const words = (s: string): string[] => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w));
const STOP = new Set(['di', 'del', 'della', 'per', 'le', 'la', 'il', 'lo', 'gli', 'i', 'of', 'the', 'for', 'credenziali', 'credentials', 'account', 'login', 'utente', 'user', 'password', 'https', 'http', 'www']);
const ENV_PROD = /(?:^|[^a-z0-9])(?:prod|production|produzione)(?:[^a-z0-9]|$)/i;
const ENV_TEST = /(?:^|[^a-z0-9])test(?:[^a-z0-9]|$)/i;
const ENV_LOCAL = /(?:^|[^a-z0-9])(?:local|localhost)(?:[^a-z0-9]|$)/i;
const ENV_GENERIC = new Set(['prod', 'production', 'produzione', 'test', 'local', 'localhost']);
const MARKET_WORDS = new Set(['it', 'at', 'de', 'fr', 'es', 'uk', 'us', 'ch', 'nl', 'be', 'pt', 'pl', 'eu']);
const hostBase = (h: string): string => {
  const parts = h.replace(/:\d+$/, '').split('.');
  if (parts.length >= 2 && /^[a-z]+$/i.test(parts[parts.length - 1]!)) parts.pop();
  return parts.join('.');
};

function envContradicts(e: Pick<Entry, 'group' | 'url' | 'loginUrls'>, env: string): boolean {
  const hint = env.trim();
  if (!hint) return false;
  const prod = looksProduction(e);
  const hosts = hostsOf(e).join(' ');
  const local = ENV_LOCAL.test(e.group) || /(?:^|\.)localhost(?::|$)|^127\.0\.0\.1(?::|$)/i.test(hosts);
  if (ENV_PROD.test(hint) && !prod) return true;
  if (ENV_TEST.test(hint) && (prod || local)) return true;
  if (ENV_LOCAL.test(hint) && !local) return true;
  const envWords = words(hint);
  const specific = envWords.filter(w => !ENV_GENERIC.has(w));
  if (specific.length) {
    const groupWords = words(e.group);
    const groupMarkets = groupWords.filter(w => MARKET_WORDS.has(w));
    const envMarkets = specific.filter(w => MARKET_WORDS.has(w));
    if (groupMarkets.length && envMarkets.length && !envMarkets.every(m => groupMarkets.includes(m))) return true;
    const entryWords = words([e.group, ...hostsOf(e).map(hostBase)].join(' '));
    const joined = envWords.join('');
    if (!(joined && entryWords.includes(joined)) && !specific.every(x => entryWords.includes(x))) return true;
  }
  return false;
}

/** The one plain answer to a reference that names no single entry: none or several all read the
 *  same, so a model cannot probe the file for user names, hosts or groups by trying references (security review). */
export const CARD_REFUSAL = 'Refused: no single entry of the user\'s credentials file matches this ref. Ask him in one line which environment he means (the words of its group, or its host), never for a password.';

/** The entry a reference names: an exact user name or host (with port) first; then every word of the reference found
 *  among the whole words of its group and hosts ("test 3" also matches "test3"); then words inside longer words of the
 *  group only. A user name matches only whole, never a part of it, so it cannot be guessed letter by letter. One hit,
 *  or CARD_REFUSAL naming nothing. Production entries are allowed for the user-only card unless allowProduction is false. Pure. */
export function cardMatch(all: Entry[], ref: string, opts: { allowProduction?: boolean; env?: string } = {}): CardMatch {
  const want = ref.trim().toLowerCase();
  if (!want) return { refusal: 'Refused: ref is empty. Pass the host, the user name or the words the user used ("test 3").' };
  const indexed = all.map((e, i) => ({ e, i }));
  const host = hostOf(/^https?:\/\//.test(want) ? want : `https://${want}`);
  let hits = indexed.filter(({ e }) => e.user.toLowerCase() === want || (!!host && hostsOf(e).includes(host)));
  if (!hits.length) {
    const ws = words(want);
    // whole words of group and hosts first ("test 3" = the words test and 3, or the word test3), then inside the group's
    const strict = ({ e }: { e: Entry }) => { const w = words([e.group, ...hostsOf(e)].join(' ')); return ws.every(x => w.includes(x)) || w.includes(ws.join('')); };
    const loose = ({ e }: { e: Entry }) => { const g = words(e.group).join(' '); return ws.every(x => g.includes(x)); };
    hits = !ws.length ? [] : indexed.filter(strict);
    if (!hits.length && ws.length) hits = indexed.filter(loose);
  }
  if (opts.allowProduction === false) hits = hits.filter(({ e }) => !looksProduction(e));
  if (opts.env?.trim()) hits = hits.filter(({ e }) => !envContradicts(e, opts.env!));
  if (hits.length !== 1) return { refusal: CARD_REFUSAL };
  const { e, i } = hits[0]!;
  return {
    id: entryId(e, i),
    group: e.group,
    ...(looksProduction(e) ? { isProd: true } : {}),
  };
}

/** Writes the file where it really is (a link to a file outside the brain stays a link, the secrets stay out of the
 *  brain) with its own mode, through a temporary file beside it and a rename. */
function writeKeeping(f: string, text: string): void {
  const real = fs.realpathSync(f), mode = fs.statSync(real).mode & 0o777, tmp = `${real}.${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, text, { mode }); fs.chmodSync(tmp, mode); renameWithRetry(tmp, real); } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch { /* none */ } throw e; }
}

export class Credentials {
  private copiedUntil = 0;

  constructor(private root: () => string | null = () => null, private readonly read: (f: string) => string = f => fs.readFileSync(f, 'utf8'),
    private readonly write: (f: string, text: string) => void = writeKeeping) {}

  setRoot(fn: () => string | null): void { this.root = fn; }

  /** A password went to the clipboard: agents may not paste (Ctrl+V) until it is cleared, or they could read it back. */
  markCopied(ms: number, now = Date.now()): void { this.copiedUntil = now + ms; }
  cleared(): void { this.copiedUntil = 0; }
  pasteBlocked(now = Date.now()): boolean { return now < this.copiedUntil; }

  /** Absolute path of the credentials file, or null (no brain, or a configured path outside the brain). */
  file(): string | null {
    const root = this.root();
    if (!root) return null;
    let rel = DEFAULT_CREDENTIALS_FILE;
    try {
      const j = JSON.parse(this.read(path.join(root, 'brain-settings.json')).replace(/^﻿/, '')) as { credentialsFile?: unknown };
      if (typeof j.credentialsFile === 'string' && j.credentialsFile.trim()) rel = j.credentialsFile.trim();
    } catch { /* no brain settings: the default */ }
    const abs = path.resolve(root, rel);
    const inside = path.relative(path.resolve(root), abs);
    return inside && !inside.startsWith('..') && !path.isAbsolute(inside) ? abs : null;
  }

  /** For messages to the agent: where the file is expected (relative to the brain), never its content. */
  describe(): string {
    const f = this.file();
    const root = this.root();
    return f && root ? path.relative(root, f).replace(/\\/g, '/') : 'no credentials file';
  }

  private entries(): Entry[] {
    const f = this.file();
    if (!f) return [];
    try { return parseEntries(this.read(f)); } catch { return []; }
  }

  /** What the banner shows for an account (never the password). */
  lookup(account: string, pageUrl: string): HandoffAccount {
    const e = pick(this.entries(), account, pageUrl);
    if (!e) return { user: oneLine(account, 200), found: false };
    return { user: e.user, found: true, ...(e.url ? { url: e.url } : {}), ...(e.note ? { note: e.note } : {}) };
  }

  /** User names of the entries whose host (url or loginUrl, with port) is the page's: the accounts meant for this site (rules.ts). */
  accountsFor(pageUrl: string): string[] {
    const host = hostOf(pageUrl);
    return host ? [...new Set(this.entries().filter(e => hostsOf(e).includes(host)).map(e => e.user))] : [];
  }

  /** The account fill_credential types into a sign-in form of the page at pageUrl (the frame that holds the password
   *  field), read from the file now. account '' = the only entry for that host. Refused, with the fix, when the entry
   *  is for another site, has no url, looks like production, or cannot be told apart. */
  siteCredential(account: string, pageUrl: string): SiteCredential {
    const host = hostOf(pageUrl), file = this.describe(), all = this.entries();
    if (!host) return { refusal: 'Refused: the password field is not in a web page (http or https). Open the sign-in page first.' };
    if (!this.file()) return { refusal: 'Refused: there is no credentials file (no brain folder, or credentialsFile points outside it). Use handoff_to_user kind "login".' };
    const here = all.filter(e => hostsOf(e).includes(host));
    const names = [...new Set(here.map(e => e.user))].map(u => `"${u}"`).join(', ');
    const want = account.trim().toLowerCase();
    let e: Entry | undefined;
    if (want) {
      const same = all.filter(x => x.user.toLowerCase() === want);
      e = same.find(x => hostsOf(x).includes(host));
      if (!e && same.length) {
        const sites = [...new Set(same.flatMap(hostsOf))];
        const head = `Refused: account "${account.trim()}" in the user's credentials file (${file}) is ${sites.length ? `for ${sites.join(', ')}` : 'without a url'}, and this sign-in form is on ${host}.`;
        // one test entry with that name: the user can link this site to it with one click (#429)
        const linkable = same.map(x => ({ x, i: all.indexOf(x) })).filter(({ x }) => !looksProduction(x));
        const origin = originOf(pageUrl);
        // a production-looking host is never linked: it would turn the whole entry into one the app refuses
        if (linkable.length === 1 && origin && !looksProduction({ group: '', loginUrls: [origin] })) {
          const { x, i } = linkable[0]!;
          return { refusal: `${head} The app asked the user, with a banner on your tab, whether to link ${host} to this account: wait for the answer (handoff_to_user with the handoff_id below). On Sì call fill_credential again; on No sign in another way (handoff_to_user kind "login"). Do not navigate to the entry's old host meanwhile.`,
            link: { entryId: entryId(x, i), user: x.user, group: x.group, sites: hostsOf(x), host, origin } };
        }
        return { refusal: `${head} The app types a password only on the site of its entry${sites.length ? ': open that site' : ''}; if ${host} is its sign-in page, the user adds "${sites.length ? 'loginUrl' : 'url'}": "https://${host}/…" to the entry (ask them in one line, never for the password).` };
      }
      if (!e) return { refusal: `Refused: no account "${account.trim()}" in the user's credentials file (${file}). ${names ? `Entries for ${host}: ${names}.` : `It has no entry for ${host}: the user adds one ({ "user", "password", "url" }), or use handoff_to_user kind "login".`}` };
    } else {
      if (!here.length) return { refusal: `Refused: the user's credentials file (${file}) has no entry for ${host}. If one of its accounts is meant for this site, call fill_credential with account = its user name: the app asks the user to link the site to it. Otherwise the user adds one ({ "user", "password", "url": "https://${host}/…" }), or use handoff_to_user kind "login". Never ask for a password in chat.` };
      if (new Set(here.map(x => x.user.toLowerCase())).size > 1) return { refusal: `Refused: several accounts for ${host} in the user's credentials file (${file}): ${names}. Call fill_credential again with account = one of them.` };
      e = here[0]!;
    }
    if (looksProduction(e)) return { refusal: `Refused: account "${e.user}"${e.group ? ` (${e.group})` : ''} looks like a production account. The app types test accounts only: use handoff_to_user kind "login" with this account.` };
    return { user: e.user, password: e.password };
  }

  /** The user said Sì to linking a site (#429): the origin goes into the loginUrl of the entry with that id, read from
   *  the file now. Refused when the file changed so that the id names no entry (or two), or the entry looks like
   *  production. Never reads or writes the password. */
  linkSite(id: string, origin: string): { ok: true } | { error: string } {
    const f = this.file();
    if (!f) return { error: 'there is no credentials file' };
    let text: string;
    try { text = this.read(f); } catch (e) { return { error: `the credentials file cannot be read: ${e instanceof Error ? e.message : String(e)}` }; }
    const all = parseEntries(text), idx = all.map((e, n) => (entryId(e, n) === id ? n : -1)).filter(n => n >= 0);
    if (idx.length !== 1) return { error: 'the credentials file changed meanwhile: the entry is no longer there' };
    if (looksProduction(all[idx[0]!]!)) return { error: 'the entry looks like a production account' };
    const next = addLoginUrl(text, idx[0]!, origin);
    if (next === null) return { error: 'the entry could not be found in the file' };
    try { this.write(f, next); } catch (e) { return { error: `the credentials file cannot be written: ${e instanceof Error ? e.message : String(e)}` }; }
    return { ok: true };
  }

  /** The entry the Orchestrator's card shows for a reference (ADR 0367, ADR 0392): its id, group and optional flags, never a value. */
  cardMatch(ref: string, opts?: { allowProduction?: boolean; env?: string }): CardMatch {
    if (!this.file()) return { refusal: 'There is no credentials file (no brain folder, or credentialsFile points outside it): tell the user in one line.' };
    return cardMatch(this.entries(), ref, { allowProduction: opts?.allowProduction ?? true, env: opts?.env });
  }

  /** The card's URL and user name of an entry, read from the file now (renderer only, never a tool result). */
  cardFields(id: string): { user: string; url?: string } | null {
    const e = this.cardEntry(id);
    return e ? { user: e.user, ...(e.url ? { url: e.url } : {}) } : null;
  }

  /** The card's password, on «Mostra» (renderer only). */
  cardPassword(id: string): string | null { return this.cardEntry(id)?.password ?? null; }

  /** The card's entry, read from the file now (user-only card allows production entries; fill_credential keeps its own guard). */
  private cardEntry(id: string): Entry | null {
    const all = this.entries();
    const hits = all.filter((e, n) => entryId(e, n) === id);
    return hits.length === 1 ? hits[0]! : null;
  }

  /** Every entry for the "Credenziali" panel: group, user, URL, note and an id (never the password). */
  list(): CredentialEntry[] { return publicEntries(this.entries()); }

  /** A panel entry by id, read from the file now: its user name and password (for the clipboard only). */
  byId(id: string): { user: string; password: string } | null {
    const all = this.entries();
    const hits = all.filter((e, n) => entryId(e, n) === id);
    return hits.length === 1 ? { user: hits[0]!.user, password: hits[0]!.password } : null;
  }

  /** The password of an account, read from the file now (for the clipboard only). */
  password(account: string, pageUrl: string): string | null {
    return pick(this.entries(), account, pageUrl)?.password ?? null;
  }
}
