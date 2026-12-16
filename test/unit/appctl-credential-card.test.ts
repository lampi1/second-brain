// app_show_credentials (ADR 0367, ADR 0392): the Orchestrator names an environment or account («test 3», «prod»),
// the app finds the entry in the user's credentials file (or falls back to the configured resolver) and shows him a
// card; the tool's result and the card's chat item carry only an opaque id, the group label, and optional non-secret
// prod/note flags, never the URL, user name or password (synthetic values below). Unknown or ambiguous references get
// one plain refusal without values; the card gate answers the renderer for 1 hour (60 minutes) and auto-purges
// ephemeral entries from memory on expiry without ever writing to disk.
import { afterEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import type { ChatItem } from '../../src/shared/contract';
import { CARD_REFUSAL, cardMatch, Credentials, DEFAULT_CREDENTIALS_FILE, entryId, parseEntries } from '../../src/main/browser/logins';
import { cardGate } from '../../src/main/browser/card-gate';
import { credentialCardItem, credentialsCardTool, CREDENTIALS_TOOL } from '../../src/main/appctl/credential-card-tool';
import { ORCHESTRATOR_APP_REQUIRED } from '../../src/shared/role-tools';
import { cardMinutesLeft, CREDENTIAL_CARD_MS } from '../../src/shared/credential-card';

// Synthetic values, built at run time so no literal looks like a secret.
const pw = (n: string) => ['pw', 'made-up', n].join('-');
const ROOT = path.resolve('/brain');
const FILE = ['# Accounts', '```json', JSON.stringify({
  ExampleApp: {
    test3: { url: 'https://test3.example.local/', username: 'admin.test3', password: pw('3') },
    test4: { url: 'https://test4.example.local/', username: 'admin.test4', password: pw('4') },
    test13: { url: 'https://test13.example.local/', username: 'admin.test13', password: pw('13') },
    prod: { url: 'https://app.example.com/', username: 'admin.prod', password: pw('prod'), note: 'production operator' },
  },
}, null, 2), '```'].join('\n');
const VALUES = [pw('3'), pw('4'), pw('13'), pw('prod'), pw('eph'), 'admin.test3', 'test3.example.local', 'admin.test4', 'admin.prod', 'app.example.com', 'eph.user@example.com', 'production operator'];
const creds = () => new Credentials(() => ROOT, f => {
  if (path.relative(ROOT, f).replace(/\\/g, '/') !== DEFAULT_CREDENTIALS_FILE) throw new Error('ENOENT');
  return FILE;
});
const noValues = (text: string) => { for (const v of VALUES) expect(text).not.toContain(v); };
const entryIdOf = (user: string) => { const all = parseEntries(FILE), i = all.findIndex(e => e.user === user); return entryId(all[i]!, i); };

afterEach(() => {
  vi.useRealTimers();
});

describe('cardMatch', () => {
  const all = parseEntries(FILE);
  it('finds test and production entries by user words, host or user name', () => {
    const three = cardMatch(all, 'test 3');
    expect(three).toMatchObject({ group: 'ExampleApp · test3' });
    expect(cardMatch(all, 'test3.example.local')).toEqual(three);
    expect(cardMatch(all, 'https://test3.example.local/login')).toEqual(three);
    expect(cardMatch(all, 'admin.test3')).toEqual(three);
    expect(cardMatch(all, 'credenziali di test 4')).toMatchObject({ group: 'ExampleApp · test4' });
    const prodMatch = cardMatch(all, 'prod');
    expect(prodMatch).toEqual({ id: entryIdOf('admin.prod'), group: 'ExampleApp · prod', isProd: true });
    expect(prodMatch).not.toHaveProperty('note');
    expect(cardMatch(all, 'app.example.com')).toMatchObject({ group: 'ExampleApp · prod', isProd: true });
  });
  it('refuses unknown and ambiguous references with one plain answer that names nothing', () => {
    for (const ref of ['test 9', 'test', 'exampleapp']) {
      const m = cardMatch(all, ref);
      expect(m).toEqual({ refusal: CARD_REFUSAL });
      noValues(JSON.stringify(m));
    }
    expect(CARD_REFUSAL).not.toContain('ExampleApp');
    expect(cardMatch(all, '')).toHaveProperty('refusal');
    expect(cardMatch(all, 'prod', { allowProduction: false })).toEqual({ refusal: CARD_REFUSAL });
  });
  it('respects env hints and rejects contradicting static matches including market/region', () => {
    expect(cardMatch(all, 'test 3', { env: 'prod' })).toEqual({ refusal: CARD_REFUSAL });
    expect(cardMatch(all, 'prod', { env: 'test' })).toEqual({ refusal: CARD_REFUSAL });
    expect(cardMatch(all, 'test 3', { env: 'test 3' })).toMatchObject({ group: 'ExampleApp · test3' });
    expect(cardMatch(all, 'test 13', { env: 'test 3' })).toEqual({ refusal: CARD_REFUSAL });
    const regional = parseEntries(JSON.stringify({
      'Prod IT': { url: 'https://it.example.com/', username: 'u.it', password: pw('it') },
      'Prod AT': { url: 'https://at.example.com/', username: 'u.at', password: pw('at') },
    }));
    expect(cardMatch(regional, 'u.at', { env: 'prod it' })).toEqual({ refusal: CARD_REFUSAL });
    expect(cardMatch(regional, 'u.it', { env: 'prod at' })).toEqual({ refusal: CARD_REFUSAL });
    expect(cardMatch(regional, 'u.it', { env: 'prod it' })).toMatchObject({ group: 'Prod IT', isProd: true });
    expect(cardMatch(regional, 'u.at', { env: 'prod at' })).toMatchObject({ group: 'Prod AT', isProd: true });
    const tldConflict = parseEntries(JSON.stringify({
      'Prod AT': { url: 'https://example.it/', username: 'u.at.tld', password: pw('at-tld') },
    }));
    expect(cardMatch(tldConflict, 'u.at.tld', { env: 'prod it' })).toEqual({ refusal: CARD_REFUSAL });
    expect(cardMatch(tldConflict, 'u.at.tld', { env: 'prod at' })).toMatchObject({ group: 'Prod AT', isProd: true });
  });
  it('never matches a part of a user name, so it cannot be guessed letter by letter', () => {
    for (const ref of ['admin', 'admin.test', 'admin.t', 'dmin']) expect(cardMatch(all, ref)).toEqual({ refusal: CARD_REFUSAL });
    expect(cardMatch(all, 'admin.test4')).toMatchObject({ group: 'ExampleApp · test4' });
  });
});

describe('the card gate (credentials:card and credentials:reveal)', () => {
  const setup = () => {
    let now = 1_000;
    const c = creds();
    const gate = cardGate(c, () => now);
    return { gate, c, tick: (ms: number) => { now += ms; } };
  };
  it('answers only for an entry shown in the last 1 hour (static test or prod)', () => {
    const { gate, tick } = setup();
    const id = entryIdOf('admin.test3');
    expect(gate.fields(id)).toBeNull();
    expect(gate.reveal(id)).toBeNull();
    const m = gate.match('test 3');
    expect(m).toMatchObject({ id });
    expect(gate.fields(id)).toEqual({ user: 'admin.test3', url: 'https://test3.example.local/' });
    expect(gate.reveal(id)).toBe(pw('3'));
    // production entry is also allowed on the user-only card (static note is never exported)
    const prodId = entryIdOf('admin.prod');
    const pm = gate.match('prod');
    expect(pm).toEqual({ id: prodId, group: 'ExampleApp · prod', isProd: true });
    expect(gate.fields(prodId)).toEqual({ user: 'admin.prod', url: 'https://app.example.com/' });
    expect(gate.reveal(prodId)).toBe(pw('prod'));
    // another entry never shown, and an id that names nothing
    expect(gate.fields(entryIdOf('admin.test4'))).toBeNull();
    expect(gate.reveal(entryIdOf('admin.test4'))).toBeNull();
    expect(gate.fields('0123456789abcdef')).toBeNull();
    expect(gate.reveal('0123456789abcdef')).toBeNull();
    tick(CREDENTIAL_CARD_MS);
    expect(gate.fields(id)).toBeNull();
    expect(gate.reveal(id)).toBeNull();
    expect(gate.fields(prodId)).toBeNull();
  });
  it('holds ephemeral resolver entries only in memory and auto-purges them on expiry', () => {
    vi.useFakeTimers();
    let now = 1_000;
    const gate = cardGate(creds(), () => now);
    const meta = gate.putEphemeral({
      group: 'Prod · Studio Demo',
      user: 'eph.user@example.com',
      password: pw('eph'),
      url: 'https://prod.example.com/login',
      isProd: true,
      note: 'ResetPassword=1',
    });
    expect(meta.id).toMatch(/^eph-[0-9a-f]+$/);
    expect(meta).toMatchObject({ group: 'Prod · Studio Demo', isProd: true, note: 'ResetPassword=1' });
    noValues(JSON.stringify(meta));
    expect(gate.ephemeralCount()).toBe(1);
    expect(gate.fields(meta.id)).toEqual({ user: 'eph.user@example.com', url: 'https://prod.example.com/login' });
    expect(gate.reveal(meta.id)).toBe(pw('eph'));
    now += CREDENTIAL_CARD_MS;
    vi.advanceTimersByTime(CREDENTIAL_CARD_MS);
    expect(gate.ephemeralCount()).toBe(0);
    expect(gate.fields(meta.id)).toBeNull();
    expect(gate.reveal(meta.id)).toBeNull();
    gate.clear();
  });
});

describe(CREDENTIALS_TOOL, () => {
  const setup = (orchestrator: string | null = 'orch') => {
    const shown: { chatId: string; item: Extract<ChatItem, { kind: 'system' }> }[] = [];
    const c = creds();
    const calls: { ref: string; opts?: { env?: string; fresh?: boolean } }[] = [];
    const tool = credentialsCardTool({
      match: (ref, opts) => {
        calls.push({ ref, opts });
        return c.cardMatch(ref, opts);
      },
      orchestratorId: () => orchestrator,
      show: (chatId, item) => shown.push({ chatId, item }),
      now: () => 1_000,
    });
    return { tool, shown, c, calls };
  };
  it('shows a card in the Orchestrator and never returns a value to the model', async () => {
    const { tool, shown, c, calls } = setup();
    const out = await tool.run({ ref: 'test 3', env: 'test 3', fresh: false });
    expect(calls[0]).toEqual({ ref: 'test 3', opts: { env: 'test 3' } });
    expect(out).toContain('ExampleApp · test3');
    expect(out).toContain('1 hour');
    noValues(out);
    expect(shown).toHaveLength(1);
    const { chatId, item } = shown[0]!;
    expect(chatId).toBe('orch');
    expect(item).toMatchObject({ kind: 'system', code: 'credentialCard', at: 1_000, params: { group: 'ExampleApp · test3' } });
    noValues(JSON.stringify(item));
    const id = String(item.params!.entryId);
    expect(c.cardFields(id)).toEqual({ user: 'admin.test3', url: 'https://test3.example.local/' });
    expect(c.byId(id)?.password).toBe(pw('3'));
  });
  it('shows production card with prod=true, never exporting static note or secret values', async () => {
    const { tool, shown } = setup();
    const out = await tool.run({ ref: 'prod' });
    expect(out).toContain('[PRODUZIONE]');
    noValues(out);
    expect(shown[0]!.item.params).toEqual({ entryId: entryIdOf('admin.prod'), group: 'ExampleApp · prod', prod: true });
    noValues(JSON.stringify(shown[0]!.item));
  });
  it('refuses without the Orchestrator, and refusals carry no values', async () => {
    await expect(setup(null).tool.run({ ref: 'test 3' })).rejects.toThrow(/only the open Orchestrator/);
    const { tool, shown } = setup();
    for (const ref of ['test', 'unknown-env']) {
      let message = '';
      try { await tool.run({ ref }); } catch (e) { message = (e as Error).message; }
      expect(message).toMatch(/Refused/);
      noValues(message);
    }
    expect(shown).toHaveLength(0);
  });
  it('is one of the Orchestrator\'s required tools, and its card lives 1 hour (60 minutes)', () => {
    expect(ORCHESTRATOR_APP_REQUIRED).toContain(CREDENTIALS_TOOL);
    expect(CREDENTIAL_CARD_MS).toBe(60 * 60_000);
    expect(credentialCardItem('abc', 'g', 5).id).toBe('cred-abc-5');
    expect(cardMinutesLeft(0, 0)).toBe(60);
    expect(cardMinutesLeft(0, CREDENTIAL_CARD_MS - 61_000)).toBe(2);
    expect(cardMinutesLeft(0, CREDENTIAL_CARD_MS)).toBe(0);
  });
});
