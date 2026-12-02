// Single entry (ADR 0239): a work chat's Sì/No question reaches the user through the Orchestrator's conversation; the
// user's own «sì» / «no» there answers it, never anything else. Fake deps, fake clock.
import { expect, it } from 'vitest';
import type { Answer, ChatItem, ChatSummary, PendingRequest } from '../../../src/shared/contract';
import { QuestionRelay, RELAY_MS } from '../../../src/main/chats/relay';

const chat = (p: Partial<ChatSummary> & { id: string }): ChatSummary => ({ title: p.id, state: 'waiting', pending: 1, isOrchestrator: false, ...p }) as ChatSummary;
const yesNo = (id: string, chatId: string, question = 'Applico la migrazione al DB locale?', tool = 'AskUserQuestion'): PendingRequest => ({
  id, chatId, type: 'question', tool, title: 'Domanda', detail: '', input: {}, at: 1,
  questions: [{ question, header: 'Migrazione', multiSelect: false, options: [{ label: 'Sì (consigliato)', description: '' }, { label: 'No', description: '' }] }],
} as PendingRequest);

function world(pending: PendingRequest[], items: ChatItem[] = []) {
  const answered: { chatId: string; requestId: string; answer: Answer; by: string }[] = [], told: string[] = [];
  let now = 1000, fail = false;
  const chats = [chat({ id: 'orch', isOrchestrator: true, title: 'Orchestrator' }), chat({ id: 'dev', title: 'Dev · migrazione' }), chat({ id: 'qa', title: 'QA' })];
  const r = new QuestionRelay({
    chats: () => chats, pending: () => pending, items: () => items, now: () => now, notify: (_o, text) => { told.push(text); },
    answer: async (chatId, requestId, answer, by) => {
      if (fail) throw new Error('engine gone');
      answered.push({ chatId, requestId, answer, by }); pending.splice(pending.findIndex(p => p.id === requestId), 1);
    },
  });
  return { r, answered, told, pending, items, at: (t: number) => { now = t; }, failing: () => { fail = true; } };
}

it('relays the question and answers it with the user\'s own «sì» in the Orchestrator chat', async () => {
  const w = world([yesNo('q1', 'dev')]);
  const out = w.r.relay('orch', 'dev');
  expect(out.write).toContain('Dev · migrazione chiede: Applico la migrazione al DB locale? Rispondi sì o no.');
  expect(out.write).toContain('ask nothing else');
  expect(await w.r.userSaid('orch', 'Sì.', 'phone')).toBe(true);
  expect(w.answered).toEqual([{ chatId: 'dev', requestId: 'q1', answer: { kind: 'question', answers: { 'Applico la migrazione al DB locale?': 'Sì (consigliato)' } }, by: 'phone' }]);
  expect(await w.r.userSaid('orch', 'no')).toBe(false);                                // used once
});

it('relays the app\'s card of a worker\'s question like an engine\'s own (ADR 0344)', async () => {
  const w = world([yesNo('q1', 'dev', 'Uso il nome nuovo?', 'app_ladder_question')]);
  expect(w.r.relay('orch', 'dev').write).toContain('Uso il nome nuovo?');
  expect(await w.r.userSaid('orch', 'sì')).toBe(true);
  expect(w.answered).toMatchObject([{ chatId: 'dev', requestId: 'q1' }]);
});

it('any other reply ends the relay: a later bare «no» is not taken as the answer', async () => {
  const w = world([yesNo('q1', 'dev')]);
  w.r.relay('orch', 'dev');
  expect(await w.r.userSaid('orch', 'aspetta, prima dimmi una cosa')).toBe(false);
  expect(w.told).toEqual([]);
  // the other message may have crossed the question: the bare «no» after it is not delivered, but it is told
  expect(await w.r.userSaid('orch', 'no')).toBe(false);
  expect(w.answered).toEqual([]);
  expect(w.told).toEqual([expect.stringContaining('chiuso l\'inoltro')]);
  expect(await w.r.userSaid('orch', 'sì')).toBe(false);       // told once
  expect(w.told).toHaveLength(1);
});

it('one relayed question at a time: a second one waits for the first answer', async () => {
  const w = world([yesNo('q1', 'dev'), yesNo('q2', 'qa', 'Aggiungo anche i test?')]);
  w.r.relay('orch', 'dev');
  expect(() => w.r.relay('orch', 'qa')).toThrow(/one relayed question at a time/);
  await w.r.userSaid('orch', 'sì');
  expect(w.r.relay('orch', 'qa').question).toBe('Aggiungo anche i test?');
});

it('«no» picks the No option, from the PC', async () => {
  const w = world([yesNo('q1', 'dev')]);
  w.r.relay('orch', 'dev');
  await w.r.userSaid('orch', 'no');
  expect(w.answered[0]).toMatchObject({ answer: { answers: { 'Applico la migrazione al DB locale?': 'No' } }, by: 'pc' });
});

it('relays a Sì/No question, production ones too (ADR 0275); the rest the Orchestrator answers itself', () => {
  const perm = { ...yesNo('p1', 'dev'), type: 'permission', tool: 'Bash', questions: undefined } as PendingRequest;
  expect(() => world([perm]).r.relay('orch', 'dev')).toThrow(/app_resolve_question/);
  expect(world([yesNo('q1', 'dev', 'Faccio il deploy in produzione?')]).r.relay('orch', 'dev').question).toBe('Faccio il deploy in produzione?');
  expect(() => world([yesNo('q1', 'dev', 'Procedo?', 'mcp__x__form')]).r.relay('orch', 'dev')).toThrow(/app_resolve_question/);
  const three = yesNo('q1', 'dev');
  three.questions![0]!.options.push({ label: 'Forse', description: '' });
  expect(() => world([three]).r.relay('orch', 'dev')).toThrow(/Sì\/No/);
  expect(() => world([yesNo('q1', 'dev')]).r.relay('dev', 'dev')).toThrow(/Orchestrator/);  // only the Orchestrator relays
  expect(() => world([]).r.relay('orch', 'dev')).toThrow(/waits for no answer/);
});

it('a «sì» that cannot land is told to the Orchestrator: expired or failed delivery; a brief naming production still lands', async () => {
  const e = world([yesNo('q1', 'dev')]);
  e.r.relay('orch', 'dev');
  e.at(1000 + RELAY_MS + 1);
  expect(await e.r.userSaid('orch', 'sì')).toBe(false);
  expect(e.answered).toEqual([]);
  expect(e.told).toEqual([expect.stringContaining('NON è arrivata a «Dev · migrazione»: l\'inoltro era scaduto')]);
  const f = world([yesNo('q1', 'dev')]);
  f.r.relay('orch', 'dev');
  f.failing();
  expect(await f.r.userSaid('orch', 'sì')).toBe(false);
  expect(f.told).toEqual([expect.stringContaining('la consegna alla chat non è riuscita')]);
  const b = world([yesNo('q1', 'dev')]);
  b.r.relay('orch', 'dev');
  b.items.push({ kind: 'artifact', id: 'x', at: 2, askId: 'q1', title: 'Brief', summary: '', ui: { component: 'brief', props: { done: ['fatto'], ifYes: 'faccio il push in produzione', ifNo: 'mi fermo' } } } as unknown as ChatItem);
  expect(await b.r.userSaid('orch', 'sì')).toBe(true);
  expect(b.told).toEqual([]);
});

it('a question answered elsewhere first, or an old relay, takes no later «sì»', async () => {
  const w = world([yesNo('q1', 'dev')]);
  w.r.relay('orch', 'dev');
  w.pending.splice(0, 1);                                    // answered on the PC panel
  expect(await w.r.userSaid('orch', 'sì')).toBe(false);
  expect(w.r.current('orch')).toBeUndefined();
  const o = world([yesNo('q1', 'dev')]);
  o.r.relay('orch', 'dev');
  o.at(1000 + RELAY_MS + 1);
  expect(await o.r.userSaid('orch', 'sì')).toBe(false);
  expect(o.answered).toEqual([]);
  expect(w.told).toEqual([]);                                // answered on the PC: nothing was lost
});

// ADR 0259 §4: the same parts as the PC's card, and a command the chat left is relayed as «Eseguo sul PC?»
const brief = (askId: string): ChatItem => ({ kind: 'artifact', id: 'b1', at: 1, askId, title: 'Brief', summary: '', ui: { component: 'brief', props: {
  why: 'Il totale ordine sbaglia lo sconto.', done: ['Fix scritto'], todo: ['Apri il carrello di prova'], ifYes: 'faccio il commit', ifNo: 'lascio le modifiche', yesSteps: ['Commit', 'PR'] } } } as unknown as ChatItem);
const cmd = (id: string, chatId: string, code: string, prod?: string): PendingRequest => ({
  id, chatId, type: 'command', tool: 'Esegui', title: 'Comando da eseguire', detail: code, input: {}, at: 0,
  command: { itemId: 'a1', code, lang: 'powershell', lead: 'Lancia i test:', ...(prod ? { prod } : {}) } } as PendingRequest);

function withCommands(cmds: PendingRequest[], pending: PendingRequest[] = []) {
  const ran: string[] = [], dismissed: string[] = [], told: string[] = [];
  const chats = [chat({ id: 'orch', isOrchestrator: true, title: 'Orchestrator' }), chat({ id: 'dev', title: 'Dev' })];
  const said: ChatItem[] = [];
  const r = new QuestionRelay({ chats: () => chats, pending: () => pending, items: id => (id === 'orch' ? said : []), answer: async () => {}, notify: (_o, text) => { told.push(text); },
    commands: { pending: () => cmds, run: (_c, id, confirmed) => { ran.push(confirmed ? `${id}:confirmed` : id); cmds.splice(cmds.findIndex(x => x.id === id), 1); }, dismiss: (_c, id) => { dismissed.push(id); cmds.splice(cmds.findIndex(x => x.id === id), 1); } } });
  /** the Orchestrator writes the relayed text to the user */
  const wrote = (text: string) => { said.push({ kind: 'assistant', id: `a${said.length}`, at: Date.now(), text } as ChatItem); };
  /** relay, then write it word for word */
  const show = (chatId = 'dev') => { const out = r.relay('orch', chatId); wrote(out.write); return out; };
  /** the user's own message in the Orchestrator's chat: from the PC, Telegram ('phone') or Remote Control ('remote') */
  const userWrote = (text: string, via?: 'phone' | 'remote') => { said.push({ kind: 'user', id: `u${said.length}`, at: Date.now(), text, ...(via ? { via: 'phone' as const, ...(via === 'remote' ? { remote: true as const } : {}) } : {}) } as ChatItem); };
  return { r, ran, dismissed, told, wrote, show, userWrote };
}

it('relays the brief\'s parts with the question', () => {
  const w = world([yesNo('q1', 'dev', 'Faccio il commit del fix?')], [brief('q1')]);
  const out = w.r.relay('orch', 'dev').write;
  for (const part of ['Faccio il commit del fix?', 'Il totale ordine sbaglia lo sconto.', 'Tocca a te:', '1. Apri il carrello di prova', '• Fix scritto', 'Se Sì: Commit → PR', 'Se No: lascio le modifiche', 'Rispondi sì o no.']) expect(out).toContain(part);
});

it('a command is relayed first; «sì» runs it on the PC, «no» puts it aside', async () => {
  const w = withCommands([cmd('c1', 'dev', 'npm test')], [yesNo('q1', 'dev')]);
  const out = w.show();
  expect(out.question).toBe('Eseguo questo comando sul tuo PC?');
  expect(out.write).toContain('npm test');
  expect(await w.r.userSaid('orch', 'sì')).toBe(true);
  expect(w.ran).toEqual(['c1:confirmed']);
  const n = withCommands([cmd('c2', 'dev', 'npm run lint')]);
  n.show();
  expect(await n.r.userSaid('orch', 'no')).toBe(true);
  expect(n.dismissed).toEqual(['c2']);
});

it('production, database and Azure commands are relayed whole; his «sì» runs them, confirmed (ADR 0275)', async () => {
  for (const c of [cmd('c1', 'dev', 'npm run build', 'prod'), cmd('c2', 'dev', 'az webapp restart -n shop'), cmd('c3', 'dev', 'dotnet ef database update'), cmd('c4', 'dev', 'git push origin main')]) {
    const w = withCommands([c]);
    expect(w.show().write).toContain(c.command!.code);
    expect(await w.r.userSaid('orch', 'sì')).toBe(true);
    expect(w.ran).toEqual([`${c.id}:confirmed`]);
  }
});

it('a «sì» never runs a relayed command the Orchestrator did not write whole to the user (ADR 0275)', async () => {
  const w = withCommands([cmd('c1', 'dev', 'az webapp restart -n shop')]);
  w.r.relay('orch', 'dev');
  w.wrote('Riavvio il sito, va bene?');
  expect(await w.r.userSaid('orch', 'sì')).toBe(false);
  expect(w.ran).toEqual([]);
});

it('a «sì» from Telegram never runs a command it could not show, and the Orchestrator is told what to say (#390)', async () => {
  const p = withCommands([cmd('c2', 'dev', 'npm test')]);
  p.show();                                                  // relayed while he wrote from the PC
  expect(await p.r.userSaid('orch', 'sì', 'phone')).toBe(false);
  expect(p.ran).toEqual([]);
  expect(p.told.join('\n')).toMatch(/Telegram.*Esegui.*Controllo remoto/);
});

it('while he writes from Telegram a command it cannot show is refused up front, never asked and then dropped (#390)', async () => {
  const p = withCommands([cmd('c2', 'dev', 'npm test')]);
  p.userWrote('come va?', 'phone');
  expect(() => p.r.relay('orch', 'dev')).toThrow(/Telegram.*Do not ask him yes or no.*Esegui on the PC.*Remote Control/s);
  expect(p.r.current('orch')).toBeUndefined();               // nothing armed: a later «sì» answers nothing
  expect(await p.r.userSaid('orch', 'sì', 'phone')).toBe(false);
  expect(p.ran).toEqual([]);
  expect(p.told).toEqual([]);
  // a command Telegram shows whole is still relayed there, and his «sì» runs it
  const q = withCommands([cmd('c3', 'dev', 'riavvia il servizio')]);
  q.userWrote('come va?', 'phone');
  q.show();
  expect(await q.r.userSaid('orch', 'sì', 'phone')).toBe(true);
  expect(q.ran).toEqual(['c3:confirmed']);
});

it('on Telegram a command it cannot show waits for the PC, and the chat\'s own Sì/No question is relayed instead (#390)', async () => {
  const p = withCommands([cmd('c2', 'dev', 'npm test')], [yesNo('q1', 'dev', 'Faccio il commit del fix?')]);
  p.userWrote('come va?', 'phone');
  expect(p.r.relay('orch', 'dev').question).toBe('Faccio il commit del fix?');
  expect(p.ran).toEqual([]);
});

it('Remote Control shows the reply whole: his «sì» there runs the relayed command, as on the PC (#390)', async () => {
  const p = withCommands([cmd('c2', 'dev', 'npm test')]);
  p.userWrote('come va?', 'remote');
  p.show();
  expect(await p.r.userSaid('orch', 'sì', 'remote')).toBe(true);
  expect(p.ran).toEqual(['c2:confirmed']);
  // still only what he read: a reply without the whole command runs nothing
  const q = withCommands([cmd('c4', 'dev', 'npm test')]);
  q.r.relay('orch', 'dev');
  q.wrote('Lancio i test, va bene?');
  expect(await q.r.userSaid('orch', 'sì', 'remote')).toBe(false);
  expect(q.ran).toEqual([]);
});

// ADR 0376 (amended 2026-12-02): on Remote Control, relayed questions and commands go as plain Orchestrator text
// (never opening a second AskUserQuestion panel on the PC); the user's typed «sì»/«no» via 'remote' answers them.
const remoteUser = (text = 'come va?'): ChatItem => ({ kind: 'user', id: 'ur', at: 1, text, via: 'phone', remote: true } as ChatItem);

it('from Remote Control a relayed Sì/No question goes as plain text (no AskUserQuestion) and typed «sì» answers it', async () => {
  const w = world([yesNo('q1', 'dev')], [remoteUser()]);
  const out = w.r.relay('orch', 'dev');
  expect(out.write).toContain('do not call AskUserQuestion');
  expect(out.write).toContain('Dev · migrazione chiede: Applico la migrazione al DB locale? Rispondi sì o no.');
  expect(await w.r.userSaid('orch', 'Sì', 'remote')).toBe(true);
  expect(w.answered).toEqual([{ chatId: 'dev', requestId: 'q1', answer: { kind: 'question', answers: { 'Applico la migrazione al DB locale?': 'Sì (consigliato)' } }, by: 'phone' }]);
  expect(await w.r.userSaid('orch', 'no', 'remote')).toBe(false);
});

it('from Remote Control a command is written whole as plain text (no AskUserQuestion); typed «sì» runs it', async () => {
  const q = withCommands([cmd('c3', 'dev', 'Get-Date')]);
  q.userWrote('come va?', 'remote');
  const out = q.r.relay('orch', 'dev');
  expect(out.write).toContain('do not call AskUserQuestion');
  expect(out.write).toContain('Get-Date');
  expect(out.write).toContain('Rispondi sì o no.');
  // before the Orchestrator wrote the command whole, «sì» runs nothing
  expect(await q.r.userSaid('orch', 'sì', 'remote')).toBe(false);
  expect(q.ran).toEqual([]);
  const ok = withCommands([cmd('c4', 'dev', 'Get-Date')]);
  ok.userWrote('come va?', 'remote');
  ok.show();
  expect(await ok.r.userSaid('orch', 'sì', 'remote')).toBe(true);
  expect(ok.ran).toEqual(['c4:confirmed']);
});

it('switch guard: after A closes on PC and B is armed with no reply in chat, a late «sì»/«no» is refused and re-armed B waits for a new assistant message before accepting «sì»', async () => {
  const w = world([yesNo('q1', 'dev', 'Elimino i file temporanei?'), yesNo('q2', 'qa', 'Faccio push su main?')]);
  w.r.relay('orch', 'dev');
  // A is answered on PC (no user message in Orchestrator chat), then B is armed and shown once
  w.pending.splice(0, 1);
  const bOut = w.r.relay('orch', 'qa');
  w.items.push({ kind: 'assistant', id: 'a-before', at: 1000, text: bOut.write } as ChatItem);
  // Re-arming B again before any user message must NOT clear the switch guard
  w.r.relay('orch', 'qa');
  expect(await w.r.userSaid('orch', 'sì', 'remote')).toBe(false);
  expect(w.answered).toEqual([]);
  expect(w.pending.map(p => p.id)).toEqual(['q2']);
  expect(w.told).toEqual([expect.stringContaining('NON è arrivata a «QA»')]);
  expect(w.told[0]).toContain('Dev · migrazione');
  expect(w.told[0]).toContain('relay_question');
  // Re-arming B after refusal: a second «sì» BEFORE the Orchestrator publishes a new assistant message is STILL refused
  // (even though the pre-refusal assistant message 'a-before' is already in items at the same timestamp)
  w.r.relay('orch', 'qa');
  expect(await w.r.userSaid('orch', 'sì', 'remote')).toBe(false);
  expect(w.answered).toEqual([]);
  expect(w.told).toHaveLength(2);
  expect(w.told[1]).toContain('non gli hai ancora mostrato di nuovo la domanda');
  // Once the Orchestrator re-relays B AND publishes a fresh assistant message with B's text, confirming «sì» lands on B
  const bReshow = w.r.relay('orch', 'qa');
  w.items.push({ kind: 'assistant', id: 'a-reshow', at: 1000, text: bReshow.write } as ChatItem);
  expect(await w.r.userSaid('orch', 'sì', 'remote')).toBe(true);
  expect(w.answered).toEqual([{ chatId: 'qa', requestId: 'q2', answer: { kind: 'question', answers: { 'Faccio push su main?': 'Sì (consigliato)' } }, by: 'phone' }]);
});

it('switch guard: after an unanswered A→B switch to a command, a late «sì» never runs B and a late «no» never dismisses B (also before reshow)', async () => {
  const runCase = async (reply: 'sì' | 'no') => {
    const pending = [yesNo('q1', 'dev', 'Continuo con la build?')];
    const cmds: PendingRequest[] = [];
    const ran: string[] = [], dismissed: string[] = [], told: string[] = [];
    const chats = [chat({ id: 'orch', isOrchestrator: true, title: 'Orchestrator' }), chat({ id: 'dev', title: 'Dev' })];
    const said: ChatItem[] = [];
    const r = new QuestionRelay({
      chats: () => chats, pending: () => pending, items: id => (id === 'orch' ? said : []), answer: async () => {},
      notify: (_o, text) => { told.push(text); },
      commands: { pending: () => cmds, run: (_c, id, confirmed) => { ran.push(confirmed ? `${id}:confirmed` : id); cmds.splice(cmds.findIndex(x => x.id === id), 1); }, dismiss: (_c, id) => { dismissed.push(id); cmds.splice(cmds.findIndex(x => x.id === id), 1); } },
    });
    r.relay('orch', 'dev');                                    // arm question A
    pending.splice(0, 1);                                      // A answered on PC
    cmds.push(cmd('c1', 'dev', 'git push origin main'));       // command B arrives and is armed + shown whole
    const out = r.relay('orch', 'dev');
    said.push({ kind: 'assistant', id: 'a1', at: Date.now(), text: out.write } as ChatItem);
    // Even though command B was shown whole, the switch guard refuses the late reply
    expect(await r.userSaid('orch', reply, 'remote')).toBe(false);
    expect(ran).toEqual([]);
    expect(dismissed).toEqual([]);
    expect(cmds).toHaveLength(1);
    expect(told).toEqual([expect.stringContaining('NON è arrivata a «Dev»')]);
    // Re-armed B without a fresh assistant message still refuses both «sì» and «no»
    r.relay('orch', 'dev');
    expect(await r.userSaid('orch', reply, 'remote')).toBe(false);
    expect(ran).toEqual([]);
    expect(dismissed).toEqual([]);
    expect(cmds).toHaveLength(1);
    // After Orchestrator re-relays B and shows it again in a new assistant item, a fresh «sì» runs it
    const out2 = r.relay('orch', 'dev');
    said.push({ kind: 'assistant', id: 'a2', at: Date.now(), text: out2.write } as ChatItem);
    expect(await r.userSaid('orch', 'sì', 'remote')).toBe(true);
    expect(ran).toEqual(['c1:confirmed']);
  };
  await runCase('sì');
  await runCase('no');
});

it('switch guard: free text («Cosa cambia?») after re-arm preserves mustShow for both questions and commands until a fresh assistant reshow', async () => {
  // Question path: switch refusal → re-arm → «Cosa cambia?» → re-arm → «sì» before reshow refused → fresh reshow → «sì» delivered
  const w = world([yesNo('q1', 'dev', 'Elimino la cache?'), yesNo('q2', 'qa', 'Faccio push su main?')]);
  w.r.relay('orch', 'dev');
  w.pending.splice(0, 1);
  const bFirst = w.r.relay('orch', 'qa');
  w.items.push({ kind: 'assistant', id: 'a1', at: 1000, text: bFirst.write } as ChatItem);
  expect(await w.r.userSaid('orch', 'sì', 'remote')).toBe(false); // switch refusal -> reconfirm set
  w.r.relay('orch', 'qa');                                        // re-arm (mustShow = true)
  expect(await w.r.userSaid('orch', 'Cosa cambia?', 'remote')).toBe(false); // free text must preserve reconfirm
  const bSecond = w.r.relay('orch', 'qa');                        // re-arm again -> still mustShow = true
  expect(await w.r.userSaid('orch', 'sì', 'remote')).toBe(false); // before fresh assistant message: refused!
  expect(w.answered).toEqual([]);
  expect(w.told.at(-1)).toContain('non gli hai ancora mostrato di nuovo la domanda');
  w.r.relay('orch', 'qa');
  w.items.push({ kind: 'assistant', id: 'a2', at: 1000, text: bSecond.write } as ChatItem);
  expect(await w.r.userSaid('orch', 'sì', 'remote')).toBe(true);
  expect(w.answered).toHaveLength(1);

  // Command path: switch refusal → re-arm → «Cosa cambia?» → re-arm → «no» before reshow never dismisses command
  const pending = [yesNo('q1', 'dev', 'Continuo?')];
  const cmds: PendingRequest[] = [];
  const ran: string[] = [], dismissed: string[] = [], told: string[] = [];
  const chats = [chat({ id: 'orch', isOrchestrator: true, title: 'Orchestrator' }), chat({ id: 'dev', title: 'Dev' })];
  const said: ChatItem[] = [];
  const r = new QuestionRelay({
    chats: () => chats, pending: () => pending, items: id => (id === 'orch' ? said : []), answer: async () => {},
    notify: (_o, text) => { told.push(text); },
    commands: { pending: () => cmds, run: (_c, id, confirmed) => { ran.push(confirmed ? `${id}:confirmed` : id); cmds.splice(cmds.findIndex(x => x.id === id), 1); }, dismiss: (_c, id) => { dismissed.push(id); cmds.splice(cmds.findIndex(x => x.id === id), 1); } },
  });
  r.relay('orch', 'dev');
  pending.splice(0, 1);
  cmds.push(cmd('c1', 'dev', 'git push origin main'));
  const cFirst = r.relay('orch', 'dev');
  said.push({ kind: 'assistant', id: 'ca1', at: Date.now(), text: cFirst.write } as ChatItem);
  expect(await r.userSaid('orch', 'sì', 'remote')).toBe(false);   // switch refusal -> reconfirm set
  r.relay('orch', 'dev');                                         // re-arm (mustShow = true)
  expect(await r.userSaid('orch', 'Cosa cambia?', 'remote')).toBe(false); // free text preserves reconfirm
  const cSecond = r.relay('orch', 'dev');                         // re-arm again -> still mustShow = true
  expect(await r.userSaid('orch', 'no', 'remote')).toBe(false);   // before reshow: «no» never dismisses command
  expect(dismissed).toEqual([]);
  expect(ran).toEqual([]);
  expect(cmds).toHaveLength(1);
  r.relay('orch', 'dev');
  said.push({ kind: 'assistant', id: 'ca2', at: Date.now(), text: cSecond.write } as ChatItem);
  expect(await r.userSaid('orch', 'sì', 'remote')).toBe(true);
  expect(ran).toEqual(['c1:confirmed']);
});

it('the Orchestrator\'s own command block is relayed too (Esegui is a PC button), never its own questions', async () => {
  const p = withCommands([cmd('c9', 'orch', 'Get-Date')]);
  expect(p.show('orch').question).toBe('Eseguo questo comando sul tuo PC?');
  expect(await p.r.userSaid('orch', 'sì', 'remote')).toBe(true);
  expect(p.ran).toEqual(['c9:confirmed']);
  expect(() => withCommands([]).r.relay('orch', 'orch')).toThrow(/only a command block of yours/);
});
