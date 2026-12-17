// Unit tests of main/appctl/digest.ts and the tool app_digest (appctl/tools.ts): the Orchestrator's whole status in one call,
// zero tokens. Waiting and failed chats always listed with what they ask; `since` keeps only what changed; closed chats,
// the user's command runs, PRs with QA failures first and unread Task news; the caller left out.
import { describe, expect, it } from 'vitest';
import type { ChatSummary, TasksState, PendingRequest, RunInfo } from '../../src/shared/contract';
import { ago, askLine, digest, prLines } from '../../src/main/appctl/digest';
import { appControlTools } from '../../src/main/appctl/tools';
import type { BrainService, BrowserService, ChatService } from '../../src/main/services';
import type { ActivitiesControl } from '../../src/main/appctl/activities';
import { activityTemplates, defaultFilter, type ActivitiesState, type ActivityRun, type ActivityView } from '../../src/shared/activities';

const NOW = Date.parse('2026-10-13T18:00:00Z');
const MIN = 60_000;
const chat = (id: string, o: Partial<ChatSummary> = {}): ChatSummary => ({
  id, harness: 'claude', origin: 'app', title: `Web · ${id}`, cwd: `C:\\repo\\${id}`, sessionId: null, model: null, effort: null, permissionMode: null,
  state: 'idle', costUsd: 0, pending: 0, isOrchestrator: false, lastText: '', updatedAt: NOW - 5 * MIN, browserTabIds: [], ...o,
});
const q = (chatId: string, text: string, at = NOW - 12 * MIN): PendingRequest =>
  ({ id: `q-${chatId}`, chatId, type: 'question', tool: 'AskUserQuestion', title: 'Domanda', detail: '', input: {}, at, questions: [{ question: text, options: [], multiSelect: false }] }) as PendingRequest;
const devops = (o: Partial<TasksState> = {}): TasksState => ({
  enabled: true, everyMin: 15, sound: false, running: false, at: NOW - 10 * MIN, nextAt: null, error: null, news: [], assigned: [], urgent: [],
  oldReviews: [], reviews: [], prs: [], details: {}, unread: 0, qa: [], qaError: null, repoDirs: {}, ...o,
}) as TasksState;
const base = { pending: [] as PendingRequest[], runs: [] as RunInfo[], tasks: null, now: NOW, since: null, warnTokens: 200_000 };

describe('app_digest', () => {
  it('one line per chat: waiting with the question, failed with its error, working, finished with its last line', () => {
    const t = digest({ ...base,
      chats: [
        chat('sms', { pending: 1, lastText: 'Ti chiedo sotto.' }),
        chat('ord', { state: 'error', lastError: 'ECONNRESET' }),
        chat('map', { state: 'running', background: 2, contextTokens: 420_000 }),
        chat('qa', { lastText: 'Report pronto: 8 test su 9.', lastResult: { at: NOW - 30 * MIN, isError: false } }),
        chat('orchestrator', { isOrchestrator: true, title: 'Orchestrator' }),
      ],
      pending: [q('sms', 'Apro il bug?')], selfId: 'orchestrator', branch: cwd => (cwd.endsWith('map') ? 'feat/map' : null),
    });
    expect(t).toMatch(/^Stato alle \d\d:\d\d: 4 chat aperte, 1 richieste per l'utente, 1 in errore, 1 al lavoro\./);
    expect(t).toContain("- «Web · sms» (Claude, sms): aspetta l'utente da 12 min: domanda «Apro il bug?»");
    expect(t).toContain('- «Web · ord» (Claude, ord): ferma su un errore: ECONNRESET');
    expect(t).toContain('- «Web · map» (Claude, map): al lavoro (aggiornata 5 min fa) · ramo feat/map · contesto lungo 420k · 2 attività in background');
    expect(t).toContain('- «Web · qa» (Claude, qa): turno finito 30 min fa · ultima riga «Report pronto: 8 test su 9.»');
    expect(t).not.toContain('Orchestrator'); // the caller is left out
    expect(t).toContain('Task (Azure DevOps): non letti dall\'app');
  });

  it('a chat waiting in the CPU queue is queued, never "turno finito" (no turn ran yet)', () => {
    const t = digest({ ...base, chats: [chat('os', { queued: { kind: 'start', position: 3, since: NOW - 20 * MIN, cpu: 86, freeRam: 23 } })] });
    expect(t).toContain('- «Web · os» (Claude, os): in coda per il carico della macchina (posizione 3, da 20 min)');
    expect(t).not.toContain('turno');
  });

  it('since: unchanged chats in one line; waiting and failed ones always named, their text only when new', () => {
    const t = digest({ ...base, since: NOW - 3 * MIN,
      chats: [chat('old', { updatedAt: NOW - 60 * MIN }), chat('new', { updatedAt: NOW - MIN, lastText: 'Fatto.' }), chat('err', { state: 'error', updatedAt: NOW - 60 * MIN, lastError: 'x' }), chat('wait', { updatedAt: NOW - 60 * MIN })],
      pending: [q('wait', 'Unisco?', NOW - 60 * MIN)],
    });
    expect(t).toContain('(novità dalle');
    expect(t).toContain('Hanno finito il turno da allora:');
    expect(t).toContain('«Web · new»');
    expect(t).toContain('Invariate: «Web · old».');
    // already told before since: named, without their text again (app_digest without since has it)
    expect(t).toContain('Ancora come prima (dettagli in app_digest senza since): «Web · err» (errore), «Web · wait» (aspetta l\'utente).');
    expect(t).toContain('1 richieste per l\'utente, 1 in errore');
    expect(t).not.toContain('Unisco?');
    const fresh = digest({ ...base, since: NOW - 3 * MIN,
      chats: [chat('err', { state: 'error', updatedAt: NOW - MIN, lastError: 'x' }), chat('wait', { updatedAt: NOW - MIN })],
      pending: [q('wait', 'Unisco?', NOW - MIN)],
    });
    expect(fresh).toContain('«Web · err» (Claude, err): ferma su un errore');
    expect(fresh).toContain('domanda «Unisco?»');
    expect(fresh).not.toContain('Task (Azure DevOps)'); // the "not read" hint only without since
  });

  it('closed chats and the commands the user ran', () => {
    const t = digest({ ...base,
      chats: [chat('done', { closedAt: NOW - 20 * MIN, closedBy: 'auto', lastText: 'Merge fatto.' }), chat('ancient', { closedAt: NOW - 48 * 3600_000 })],
      runs: [{ id: 'r', chatId: 'done', itemId: 'i', code: 'npm run check\nmore', cwd: 'C:/x', state: 'ok', exitCode: 0, output: '', startedAt: NOW - 25 * MIN, endedAt: NOW - 22 * MIN }],
    });
    expect(t).toContain('- «Web · done» chiusa 20 min fa (automaticamente; chiusura ≠ lavoro completato) · ultima riga «Merge fatto.»');
    expect(t).not.toContain('ancient');
    expect(t).toContain('- «Web · done»: `npm run check` ok, uscita 0');
    // a secret in the command line never reaches the Orchestrator's context
    const s = digest({ ...base, chats: [chat('done')], runs: [{ id: 'r', chatId: 'done', itemId: 'i', code: 'curl -H "Authorization: Bearer abcdefghijklmnop" https://x', cwd: 'C:/x', state: 'ok', exitCode: 0, output: '', startedAt: NOW - 5 * MIN, endedAt: NOW - 4 * MIN }] });
    expect(s).not.toContain('abcdefghijklmnop');
    expect(s).toContain('[redacted]');
  });

  it('PRs named after their bug, QA failures first; unread news; reviews waiting', () => {
    const wi = (id: number, title: string) => ({ id, type: 'Bug', title, state: 'Active', project: 'P', priority: 2, assignedTo: null, iteration: null, changedAt: null, url: `u${id}` });
    const pr = (id: number, w: ReturnType<typeof wi>, o = {}) => ({ id, title: `PR ${id}`, repo: 'Shop.Web', project: 'P', author: null, createdAt: '', url: `https://dev/pr/${id}`, target: 'main', draft: false, autoComplete: false, reviewers: [], build: null, workItems: [w], ...o });
    const d = devops({
      prs: [pr(1, wi(10, 'Totale ordini sbagliato'), { build: { result: 'succeeded', status: 'completed', number: '1', url: '', at: null }, reviewers: [{ name: 'Paolo Rossi', vote: 10, label: '', required: true }, { name: 'Sara Bianchi', vote: 0, label: '', required: true }] }),
        pr(2, wi(20, 'Rimborso con sconto'))],
      details: { 20: { tests: [{ id: 1, title: 't', outcome: 'Failed', url: '' }, { id: 2, title: 't2', outcome: 'Blocked', url: '' }] } } as unknown as TasksState['details'],
      news: [{ key: 'n', at: new Date(NOW - MIN).toISOString(), kind: 'comment', who: 'Anna Verdi', title: 'Rimborso con sconto', detail: 'non va', url: 'https://dev/n', unread: true }],
      reviews: [{ id: 3, title: 'x', repo: 'r', project: 'p', author: null, createdAt: '', url: '' }],
    });
    const lines = prLines(d);
    expect(lines[0]).toBe('- Rimborso con sconto (Shop.Web → main): QA: 1 test falliti, 1 bloccati https://dev/pr/2');
    expect(lines[1]).toBe('- Totale ordini sbagliato (Shop.Web → main): build succeeded · Paolo approvata · aspetta Sara https://dev/pr/1');
    const t = digest({ ...base, chats: [], tasks: d });
    expect(t).toContain('Novità Task non lette (1):');
    expect(t).toContain('- comment · Anna: Rimborso con sconto — non va https://dev/n');
    expect(t).toContain('Review che aspettano il suo voto: 1.');
  });

  it('helpers: ago, askLine for permissions and commands', () => {
    expect([ago(5 * MIN), ago(130 * MIN), ago(50 * 3600_000)]).toEqual(['5 min', '2 h', '2 g']);
    expect(askLine({ id: 'p', chatId: 'c', type: 'permission', tool: 'Bash', title: 'Bash · git push', detail: '', input: {}, at: 0 })).toBe('permesso «Bash · git push»');
    expect(askLine({ id: 'c', chatId: 'c', type: 'command', tool: 'Esegui', title: 'Comando', detail: '', input: {}, at: 0, command: { itemId: 'i', code: 'npm run promote\nx', lang: 'powershell' } })).toBe('comando da eseguire `npm run promote`');
  });

  it('the tool: since "last" remembers the previous call per caller; every chat is shown', async () => {
    let list: ChatSummary[] = [chat('w', { updatedAt: NOW - 60 * MIN }), chat('fix', { lastText: 'segreto' })];
    const chats = { list: () => list, pending: () => [], items: () => [] } as unknown as ChatService;
    const brain = { settings: () => ({ contextWarnTokens: 200_000 }) } as unknown as BrainService;
    const tool = appControlTools({ chats, browser: {} as BrowserService, brain, window: () => null, emitUi: () => {}, version: '0', tasks: () => null }).find(t => t.name === 'app_digest')!;
    const first = String(await tool.run({}));
    expect(first).toContain('«Web · w»');
    expect(first).toContain('fix');
    list = [chat('w', { updatedAt: Date.now() - 60 * MIN })];
    const second = String(await tool.run({ since: 'last' }));
    expect(second).toContain('Invariate: «Web · w».');
    await expect(Promise.resolve().then(() => tool.run({ since: 'ieri' }))).rejects.toThrow(/since/);
  });

  it('includes live Plans (waiting, running, stopped, unseen finished) and marks unread finished chats', () => {
    const t = digest({
      ...base,
      chats: [
        chat('unread', { lastText: 'Finito tutto.', lastResult: { at: NOW - 10 * MIN, isError: false } }),
        chat('seen', { lastText: 'Visto.', lastResult: { at: NOW - 20 * MIN, isError: false }, seenAt: NOW - 5 * MIN }),
        chat('closedUnread', { closedAt: NOW - 3 * MIN, closedBy: 'auto', lastText: 'Chiusa.', lastResult: { at: NOW - 4 * MIN, isError: false } }),
      ],
      plans: [
        { id: 'pl_1', title: 'Piano approvazione', state: 'toApprove', steps: 2, done: 0, now: 0, blocked: 0, partial: 0, check: 0, ready: 0, percent: 0, createdAt: 1, updatedAt: NOW - 50 * MIN, can: ['approve'] },
        { id: 'pl_2', title: 'Piano attivo', state: 'running', steps: 4, done: 2, now: 1, blocked: 0, partial: 1, check: 0, ready: 0, percent: 62, createdAt: 1, updatedAt: NOW - 2 * MIN, can: ['stop'] },
        { id: 'pl_3', title: 'Piano fermo', state: 'stopped', steps: 2, done: 0, now: 0, blocked: 1, partial: 0, check: 0, ready: 0, percent: 0, createdAt: 1, updatedAt: NOW - 30 * MIN, can: ['resume'] },
        { id: 'pl_4', title: 'Piano non letto', state: 'finished', steps: 2, done: 2, now: 0, blocked: 0, partial: 0, check: 0, ready: 0, percent: 100, createdAt: 1, updatedAt: NOW - 15 * MIN, finishedAt: NOW - 15 * MIN, can: ['seen', 'archive'] },
        { id: 'pl_5', title: 'Piano archiviato', state: 'archived', steps: 1, done: 1, now: 0, blocked: 0, partial: 0, check: 0, ready: 0, percent: 100, createdAt: 1, updatedAt: NOW - 5 * MIN, seenAt: NOW - 2 * MIN, archivedAt: NOW - 2 * MIN, can: [] },
      ],
    });
    expect(t).toContain('Piani:');
    expect(t).toContain('«Piano approvazione» (pl_1): aspetta approvazione · 0/2 (0%)');
    expect(t).toContain('«Piano attivo» (pl_2): in corso · 2/4 (62%) · 1 parziali');
    expect(t).toContain('«Piano fermo» (pl_3): fermo · 0/2 (0%) · 1 bloccati');
    expect(t).toContain('«Piano non letto» (pl_4): finito · non letto · 2/2 (100%)');
    expect(t).not.toContain('Piano archiviato');
    expect(t).toContain('«Web · unread» (Claude, unread): turno finito 10 min fa · ultima riga «Finito tutto.» · non letto');
    expect(t).not.toContain('Visto.» · non letto');
    expect(t).toContain('«Web · closedUnread» chiusa 3 min fa (automaticamente; chiusura ≠ lavoro completato) · ultima riga «Chiusa.» · non letto');
  });

  it('the tool surfaces scheduled activity proposals, error/capped attention and pause without raw bodies', async () => {
    const now = Date.now();
    const mkView = (id: string, name: string, source: ActivityView['source'], enabled: boolean, lastRun: ActivityRun | null): ActivityView => ({
      id, name, source, enabled, dailyCap: 20, propose: 'proponi',
      schedule: { everyMin: 30, days: [], window: null }, scheduleText: 'ogni 30 min',
      filter: defaultFilter(), createdAt: now - 10_000, updatedAt: now - 10_000,
      lastRun, nextAt: enabled ? now + 60_000 : null, running: false, todayTriage: 1, todayCostUsd: 0.001, usesModelToRead: false,
    });
    const proposedRun: ActivityRun = {
      id: 'r-prop', activityId: 'a1', at: now - 5 * MIN, durationMs: 500, trigger: 'timer', status: 'proposed',
      read: 2, kept: 1, proposals: 1,
      proposedItems: [{ key: 'm1', from: 'Pippo', title: 'Deploy', action: 'Pippo chiede conferma sul deploy: rispondi con l\'orario', url: 'https://example.test/m1' }],
      usedModel: true, tokens: 100, costUsd: 0.001, model: 'cheap',
    };
    const oldProposedRun: ActivityRun = {
      ...proposedRun, id: 'r-old', at: now - 2 * 3600_000,
    };
    const errorRun: ActivityRun = {
      id: 'r-err', activityId: 'a2', at: now - 10 * MIN, durationMs: 100, trigger: 'timer', status: 'error',
      read: 0, kept: 0, proposals: 0, usedModel: false, tokens: null, costUsd: null, model: null, error: 'accesso scaduto',
    };
    const cappedRun: ActivityRun = {
      id: 'r-cap', activityId: 'a3', at: now - 15 * MIN, durationMs: 100, trigger: 'timer', status: 'capped',
      read: 1, kept: 1, proposals: 0, usedModel: false, tokens: null, costUsd: null, model: null, error: 'Tetto giornaliero raggiunto',
    };
    const disabledErrorRun: ActivityRun = {
      ...errorRun, id: 'r-dis', activityId: 'a4',
    };
    const st: ActivitiesState = {
      paused: true, gmailConnector: false, templates: activityTemplates(),
      activities: [
        mkView('a1', 'Posta', 'outlook', true, { ...proposedRun, id: 'r-idle', at: now - MIN, status: 'idle', proposals: 0, proposedItems: undefined }),
        mkView('a2', 'Teams', 'teams', true, errorRun),
        mkView('a3', 'DevOps', 'devops', true, cappedRun),
        mkView('a4', 'Spenta', 'outlook', false, disabledErrorRun),
      ],
    };
    const activities: ActivitiesControl = {
      state: () => st,
      history: ({ id }) => (id === 'a1' ? [proposedRun, oldProposedRun] : []),
      save: () => { throw new Error('unused'); },
      enable: () => { throw new Error('unused'); },
      remove: () => { throw new Error('unused'); },
      run: () => { throw new Error('unused'); },
      pause: () => st,
    };
    const chats = { list: () => [], pending: () => [], items: () => [] } as unknown as ChatService;
    const brain = { settings: () => ({ contextWarnTokens: 200_000 }) } as unknown as BrainService;
    const tool = appControlTools({ chats, browser: {} as BrowserService, brain, window: () => null, emitUi: () => {}, version: '0', tasks: () => null, activities }).find(t => t.name === 'app_digest')!;

    const first = await tool.run({}) as { digest: string; activities: { paused?: boolean; proposed?: unknown[]; attention?: unknown[] } };
    expect(typeof first.digest).toBe('string');
    expect(first.activities.paused).toBe(true);
    expect(first.activities.proposed).toHaveLength(2);
    expect(first.activities.proposed![0]).toEqual({
      activity: 'Posta',
      source: 'Outlook',
      at: new Date(proposedRun.at).toISOString(),
      proposals: [{ from: 'Pippo', title: 'Deploy', action: 'Pippo chiede conferma sul deploy: rispondi con l\'orario', url: 'https://example.test/m1' }],
    });
    expect(first.activities.attention).toEqual([
      { activity: 'Teams', source: 'Teams', status: 'error', error: 'accesso scaduto' },
      { activity: 'DevOps', source: 'DevOps', status: 'capped', error: 'Tetto giornaliero raggiunto' },
    ]);
    expect(JSON.stringify(first)).not.toMatch(/Spenta|body|snippet/);

    // since "last": old proposed runs are filtered out, sticky paused & attention remain; when clean & unpaused, returns string
    const second = await tool.run({ since: 'last' }) as { digest: string; activities: { paused?: boolean; proposed?: unknown[]; attention?: unknown[] } };
    expect(second.activities.proposed).toBeUndefined();
    expect(second.activities.paused).toBe(true);
    expect(second.activities.attention).toHaveLength(2);

    st.paused = false;
    st.activities = [mkView('a1', 'Posta', 'outlook', true, { ...proposedRun, id: 'r-idle', at: now - MIN, status: 'idle', proposals: 0, proposedItems: undefined })];
    const clean = await tool.run({ since: 'last' });
    expect(typeof clean).toBe('string');
  });
});
