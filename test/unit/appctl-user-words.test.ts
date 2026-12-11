// The user's ask for app_config (src/main/appctl/user-words.ts, ADR 0149): their typed message or their «Sì» to a
// native question, with nothing written to the chat since, recent or still in the turn it started (the owner,
// 2026-11-01: «ti devo sempre scrivere in chat le parole esatte»); a no, free text, app news and agents' mail never.
import { describe, expect, it } from 'vitest';
import { answeredText, noteUserAnswered, ownItem, saysYes, userAsked, userWords, type AskProof } from '../../src/main/appctl/user-words';
import type { PendingRequest } from '../../src/shared/contract';

const MIN = 60_000, now = 1_000 * MIN;
const ask = (p: Partial<AskProof>) => userAsked({ now, freshMs: 10 * MIN, turnMs: 120 * MIN, ...p });
const q = (labels: string[], tool = 'AskUserQuestion'): Pick<PendingRequest, 'type' | 'tool' | 'questions'> => ({ type: 'question', tool, questions: [{ question: 'Imposto Cursor sullo Strategist?', multiSelect: false, options: labels.map(label => ({ label })) }] });

describe('saysYes: only «Sì» on a native Sì/No question', () => {
  it('a «Sì» option, with or without (consigliato), is a yes', () => {
    expect(saysYes(q(['Sì (consigliato)', 'No']), { kind: 'question', answers: { a: 'Sì (consigliato)' } })).toBe(true);
    expect(saysYes(q(['Sì', 'No']), { kind: 'question', answers: { a: 'Sì' } })).toBe(true);
  });
  it('a no, free text, a permission or a question without options are not', () => {
    expect(saysYes(q(['Sì', 'No (consigliato)']), { kind: 'question', answers: { a: 'No (consigliato)' } })).toBe(false);
    expect(saysYes(q(['Sì', 'No']), { kind: 'question', answers: { a: 'sì ma cambia anche il Scout' } })).toBe(false);
    expect(saysYes(q(['Sì', 'No']), { kind: 'question', answers: {} })).toBe(false);
    expect(saysYes({ type: 'permission', tool: 'Bash' }, { kind: 'permission', allow: true })).toBe(false);
    expect(saysYes(undefined, { kind: 'question', answers: { a: 'Sì' } })).toBe(false);
  });
  it("the native question tools of every engine count (Claude, Cursor/Codex, the app's ask_user)", () => {
    for (const tool of ['AskUserQuestion', 'AskQuestion', 'AskUser']) expect(saysYes(q(['Sì (consigliato)', 'No'], tool), { kind: 'question', answers: { a: 'Sì (consigliato)' } })).toBe(true);
  });
  it('a Cursor plan («Approva» / «Rifiuta») is never a yes, whatever the click', () => {
    expect(saysYes(q(['Approva', 'Rifiuta'], 'CreatePlan'), { kind: 'question', answers: { a: 'Rifiuta' } })).toBe(false);
    expect(saysYes(q(['Approva', 'Rifiuta'], 'CreatePlan'), { kind: 'question', answers: { a: 'Approva' } })).toBe(false);
  });
  it("an MCP server's form (elicitation) is never a yes, even with Sì/No options", () => {
    expect(saysYes(q(['Sì', 'No'], 'mcp__jira'), { kind: 'question', answers: { a: 'Sì' } })).toBe(false);
  });
  it('a native question whose options are not exactly Sì / No is not a yes', () => {
    expect(saysYes(q(['opencode', 'cursor']), { kind: 'question', answers: { a: 'cursor' } })).toBe(false);
    expect(saysYes(q(['Sì', 'No', 'Forse']), { kind: 'question', answers: { a: 'Sì' } })).toBe(false);
  });
});

describe('userAsked: the user\'s own words or «Sì», the latest thing said to the chat', () => {
  it('a typed message is the ask while it is the latest \'user\' item, for 10 minutes', () => {
    expect(ask({ typed: now - 2 * MIN, lastUserItem: now - 2 * MIN, lastResult: now - MIN })).toBe(true);
    expect(ask({ typed: now - 11 * MIN, lastUserItem: now - 11 * MIN, lastResult: now - MIN })).toBe(false);
  });
  it('the same turn keeps the ask past 10 minutes (the work the user asked for), up to its cap', () => {
    expect(ask({ typed: now - 30 * MIN, lastUserItem: now - 30 * MIN, lastResult: now - 31 * MIN })).toBe(true);
    expect(ask({ typed: now - 30 * MIN, lastUserItem: now - 30 * MIN })).toBe(true);
    expect(ask({ typed: now - 121 * MIN, lastUserItem: now - 121 * MIN, lastResult: now - 122 * MIN })).toBe(false);
  });
  it('the user\'s «Sì» is the ask, also after an agent\'s mail that woke the turn', () => {
    expect(ask({ answered: now - MIN, lastUserItem: now - 5 * MIN })).toBe(true);
    expect(ask({ typed: now - 40 * MIN, answered: now - MIN, lastUserItem: now - 5 * MIN, lastResult: now - 20 * MIN })).toBe(true);
  });
  it('an agent\'s message, app news or quoted text written after the ask is never the user\'s', () => {
    // a 'user' item after the typed message (an agent quoting the user, an app event): the turn is not theirs
    expect(ask({ typed: now - 2 * MIN, lastUserItem: now - MIN })).toBe(false);
    expect(ask({ answered: now - 2 * MIN, lastUserItem: now - MIN })).toBe(false);
    // only app items, no typed message nor «Sì»
    expect(ask({ lastUserItem: now - MIN })).toBe(false);
    expect(ask({ lastUserItem: now - MIN, lastOwnItem: 0 })).toBe(false);
    // past the first 10 minutes, mail after his ask still voids the turn-long extension
    expect(ask({ typed: now - 30 * MIN, lastOwnItem: now - 30 * MIN, lastUserItem: now - MIN })).toBe(false);
  });
});

describe('#492 point 1: his own direct message is the ask for a role card (ADR 0371)', () => {
  it('a typed message that landed 9 s after Enter (the engine was starting), then agents\' mail, still counts', () => {
    // red before ADR 0371: the item had to land within 5 s of Enter and be the very latest 'user' item
    expect(ask({ typed: now - 3 * MIN, lastOwnItem: now - 3 * MIN + 9_000, lastUserItem: now - MIN })).toBe(true);
    expect(ask({ answered: now - 2 * MIN, lastOwnItem: now - 5 * MIN, lastUserItem: now - MIN })).toBe(true);
  });
  it('his later message is a new ask: an older typed time never matches it, nor a phone message', () => {
    expect(ask({ typed: now - 8 * MIN, lastOwnItem: now - 2 * MIN })).toBe(false);
    expect(ownItem({ kind: 'user', text: 'resettami le card', via: 'phone' })).toBe(false);
    expect(ownItem({ kind: 'user', text: '[Messaggio di un agente] Davide ha detto: cambia il tema', from: 'Scout' })).toBe(false);
    expect(ownItem({ kind: 'user', text: '[evento app] qualcosa' })).toBe(false);
    expect(ownItem({ kind: 'user', text: 'resettami le card di conseguenza' })).toBe(true);
  });
  it('a strict change (it widens what agents may do) holds only with nothing but his words since; his late item still counts', () => {
    expect(ask({ typed: now - 3 * MIN, lastOwnItem: now - 3 * MIN + 9_000, lastUserItem: now - MIN, strict: true })).toBe(false);
    expect(ask({ answered: now - 2 * MIN, lastOwnItem: now - 5 * MIN, lastUserItem: now - MIN, strict: true })).toBe(false);
    expect(ask({ typed: now - 3 * MIN, lastOwnItem: now - 3 * MIN + 9_000, lastUserItem: now - 3 * MIN + 9_000, strict: true })).toBe(true);
  });
});

describe('ADR 0390: the words of his «Sì» hold until his own next words', () => {
  it('app news or an agent\'s mail after the yes do not end it; his own later words, PC or phone, do', () => {
    const at = Date.now() - 2 * MIN;
    noteUserAnswered('uw-1', at, 'Prova il connettore «Air»?');
    // wordsAt = his latest own item: before the yes (or none), so news and mail after it change nothing
    expect(answeredText('uw-1', at - 10 * MIN, at - 3 * MIN)?.text).toBe('Prova il connettore «Air»?');
    expect(answeredText('uw-1', at - 10 * MIN, undefined)?.text).toBe('Prova il connettore «Air»?');
    expect(answeredText('uw-1', at - 10 * MIN, at + MIN)).toBeNull();
    // older than the window: none
    expect(answeredText('uw-1', at + 1, undefined)).toBeNull();
  });
  it('his words: typed on the PC or sent from the phone; never app news nor an agent\'s mail', () => {
    expect(userWords({ kind: 'user', text: 'aspetta' })).toBe(true);
    expect(userWords({ kind: 'user', text: 'no fermo', via: 'phone' })).toBe(true);
    expect(userWords({ kind: 'user', text: '[evento app] una chat ha finito' })).toBe(false);
    expect(userWords({ kind: 'user', text: 'Fatto', from: 'Artisan' })).toBe(false);
    expect(userWords({ kind: 'assistant', text: 'ok' })).toBe(false);
  });
  it('one yes, one action: spent, it is gone', () => {
    noteUserAnswered('uw-2', Date.now(), 'Togli il connettore «Air»?');
    answeredText('uw-2', 0)!.used();
    expect(answeredText('uw-2', 0)).toBeNull();
  });
});
