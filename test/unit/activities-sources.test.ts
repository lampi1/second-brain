// «Attività pianificate» readers (src/main/activities/sources/devops.ts, mcp.ts, teams.ts) with fake script runs and a fake MCP
// call: DevOps news → items (newsLine prefix, unseen vote/review on older PRs surfaced once, a failed script = an error in
// words); the MCP reader maps Outlook plain-text and JSON answers, resolves dynamic servers, extracts structured errors
// without [object Object], and createTeamsReader fetches activity + bounded unread threads with markRead: false.
import { describe, expect, it, vi } from 'vitest';
import { devopsReader } from '../../src/main/activities/sources/devops';
import {
  createTeamsReader,
  mapOutlook,
  mapTeams,
  mcpReader,
  MCP_READ_ONLY_TOOLS,
  outlookConfig,
  payloadOf,
  teamsConfig,
  TEAMS_UNREAD_MAX,
} from '../../src/main/activities/sources/mcp';
import { defaultActivity, selectNew, type Activity } from '../../src/shared/activities';

const NOW = Date.parse('2026-11-28T10:00:00Z');
const act = (source: Activity['source'], filter: Partial<Activity['filter']> = {}): Activity => ({
  ...defaultActivity(source),
  filter: { ...defaultActivity(source).filter, ...filter },
  id: 'a', createdAt: 0, updatedAt: 0, propose: 'p',
});
const cursor = { at: 0, keys: [] };

describe('devops reader', () => {
  const stdout = JSON.stringify({ news: [
    { key: 'k1', at: '2026-11-28T09:00:00Z', kind: 'mention', who: 'Giulia', title: 'Bug sul login', detail: 'puoi guardare?', url: 'https://dev.azure.com/x/1' },
    { key: 'k2', at: '2026-11-28T09:30:00Z', kind: 'comment', who: 'Marco', title: 'Altro', url: 'https://dev.azure.com/x/2' },
    { key: 'k3', at: '2026-11-28T09:40:00Z', kind: 'review', who: 'Luca', title: 'PR #42', url: 'https://dev.azure.com/x/3' },
  ], assigned: [] });

  it('maps news to items with newsLine context and asks only for the days since the cursor', async () => {
    const run = vi.fn(async () => ({ stdout, stderr: '', code: 0 as number | null }));
    const r = await devopsReader(run).read(act('devops'), { at: NOW - 2 * 864e5, keys: [] }, NOW);
    expect(run).toHaveBeenCalledWith(2);
    expect(r.items).toMatchObject([
      { key: 'k1', from: 'Giulia', mentionsMe: true, unread: true, at: Date.parse('2026-11-28T09:00:00Z'), text: 'Giulia ti menziona · puoi guardare?' },
      { key: 'k2', mentionsMe: false, text: 'Marco commenta la tua PR' },
      { key: 'k3', mentionsMe: false, text: 'Luca ti chiede una review' },
    ]);
    expect(r.error).toBeUndefined();
  });

  it('surfaces unseen fresh vote/review on an older PR once when cursor is ready, without repeating', async () => {
    const oldPrAt = '2026-11-20T08:00:00Z';
    const voteStdout = JSON.stringify({ news: [
      { key: 'vote-1', at: oldPrAt, kind: 'vote', who: 'Paolo', title: 'PR vecchia', detail: 'ha votato -5', url: 'https://dev.azure.com/x/4' },
      { key: 'rev-1', at: oldPrAt, kind: 'review', who: 'Sara', title: 'PR vecchia 2', url: 'https://dev.azure.com/x/5' },
      { key: 'cmt-1', at: oldPrAt, kind: 'comment', who: 'Tea', title: 'Commento vecchio', url: 'https://dev.azure.com/x/6' },
    ], assigned: [] });
    const run = async () => ({ stdout: voteStdout, stderr: '', code: 0 as number | null });

    // Baseline (ready: false) keeps original timestamps
    const base = await devopsReader(run).read(act('devops'), { at: 0, keys: [], ready: false }, NOW);
    expect(base.items[0]!.at).toBe(Date.parse(oldPrAt));

    // Ready cursor after PR date: vote & review bump to NOW, comment stays old and is dropped by selectNew
    const c1 = { at: NOW - 3_600_000, keys: ['already-seen'], ready: true };
    const r1 = await devopsReader(run).read(act('devops'), c1, NOW);
    const sel1 = selectNew(r1.items, c1, act('devops').filter);
    expect(sel1.kept.map(i => i.key)).toEqual(['vote-1', 'rev-1']);
    expect(sel1.kept.every(i => i.at === NOW)).toBe(true);

    // Next run: keys are now in cursor.keys, so nothing repeats
    const r2 = await devopsReader(run).read(act('devops'), sel1.cursor, NOW + 60_000);
    const sel2 = selectNew(r2.items, sel1.cursor, act('devops').filter);
    expect(sel2.kept).toEqual([]);
  });

  it('a missing script, a failed run and a bad answer are errors in words, never throws', async () => {
    expect((await devopsReader(async () => null).read(act('devops'), cursor, NOW)).error).toContain('devops-me.mjs');
    expect((await devopsReader(async () => ({ stdout: '', stderr: 'DevOps: az login scaduto', code: 2 })).read(act('devops'), cursor, NOW)).error).toContain('az login');
    expect((await devopsReader(async () => ({ stdout: 'no', stderr: '', code: 0 })).read(act('devops'), cursor, NOW)).error).toContain('non riconosciuta');
  });
});

describe('mcp readers', () => {
  const outlook = { value: [
    { id: 'm1', subject: 'Preventivo', from: { emailAddress: { name: 'Anna Rossi' } }, receivedDateTime: '2026-11-28T08:00:00Z', bodyPreview: 'ciao', isRead: false },
    { id: 'm2', subject: 'Letta', from: 'Luca', receivedDateTime: '2026-11-28T07:00:00Z', isRead: true },
    { subject: 'senza id' },
  ] };

  it('maps Outlook JSON mail: unread from isRead, sender from the nested name, rows without id dropped', () => {
    expect(mapOutlook(outlook, NOW)).toMatchObject([
      { key: 'm1', from: 'Anna Rossi', title: 'Preventivo', unread: true, text: 'ciao' },
      { key: 'm2', from: 'Luca', unread: false },
    ]);
  });

  it('maps Outlook plain-text blocks and handles No messages found.', () => {
    expect(mapOutlook('No messages found.', NOW)).toEqual([]);
    const plain = [
      'Found 2 messages:',
      '',
      '--- Message 1 ---',
      'ID: AAMk1',
      'Subject: Re: Preventivo 2026',
      'From: Anna Rossi <anna@example.com>',
      'To: Davide <davide@example.com>',
      'Date: 2026-11-28T08:15:00Z',
      'Read: No',
      'Has Attachments: Yes',
      'Flag: Flagged',
      'Web URL: https://outlook.office.com/mail/1',
      'Preview: Ciao Davide,',
      'From: quoted header inside preview',
      'ti mando il file.',
      '--- Message 2 ---',
      'ID: AAMk2',
      'Subject: Aggiornamento',
      'From: Luca <luca@example.com>',
      'To: Davide <davide@example.com>',
      'Date: 2026-11-28T07:00:00Z',
      'Read: Yes',
      'Has Attachments: No',
      'Preview: Tutto ok',
    ].join('\n');

    expect(mapOutlook(plain, NOW)).toEqual([
      {
        key: 'AAMk1',
        at: Date.parse('2026-11-28T08:15:00Z'),
        from: 'Anna Rossi <anna@example.com>',
        title: 'Re: Preventivo 2026',
        text: 'Ciao Davide,\nFrom: quoted header inside preview\nti mando il file.',
        unread: true,
        mentionsMe: false,
        url: 'https://outlook.office.com/mail/1',
      },
      {
        key: 'AAMk2',
        at: Date.parse('2026-11-28T07:00:00Z'),
        from: 'Luca <luca@example.com>',
        title: 'Aggiornamento',
        text: 'Tutto ok',
        unread: false,
        mentionsMe: false,
      },
    ]);
  });

  it('maps Teams messages: mention flag, chat topic as title', () => {
    expect(mapTeams([{ id: 't1', from: { displayName: 'Marco' }, text: 'ti serve?', chatTopic: 'Team Air', createdDateTime: '2026-11-28T08:00:00Z', isMention: true }], NOW))
      .toMatchObject([{ key: 't1', from: 'Marco', title: 'Team Air', mentionsMe: true, unread: true }]);
  });

  it('calls the configured tool with its arguments; text answers are parsed as JSON', async () => {
    const call = vi.fn(async () => ({ content: [{ type: 'text', text: JSON.stringify(outlook) }] }));
    const r = await mcpReader(outlookConfig(), { call }).read(act('outlook', { unreadOnly: true }), cursor, NOW);
    expect(call).toHaveBeenCalledWith('outlook-msoutlook-mcp', 'outlook_list_emails', { top: 50, unread_only: true, mark_read: false });
    expect(r.items).toHaveLength(2);
    expect(payloadOf({ content: [{ type: 'text', text: 'plain' }] })).toBe('plain');
    const t = await mcpReader(teamsConfig(), { call: async () => ({ content: [], structuredContent: [{ id: 'x', text: 'a' }] }) }).read(act('teams'), cursor, NOW);
    expect(t.items).toHaveLength(1);
  });

  it('resolves dynamic server functions and returns a disconnected error when null', async () => {
    const call = vi.fn(async () => ({ content: [{ type: 'text', text: 'No messages found.' }] }));
    const disconnected = await mcpReader(outlookConfig(() => null), { call }).read(act('outlook'), cursor, NOW);
    expect(disconnected).toEqual({ items: [], error: 'Outlook non è collegato: aggiungilo in Impostazioni → Connettori' });
    expect(call).not.toHaveBeenCalled();

    await mcpReader(outlookConfig(() => 'my-outlook'), { call }).read(act('outlook'), cursor, NOW);
    expect(call).toHaveBeenCalledWith('my-outlook', 'outlook_list_emails', expect.any(Object));
  });

  it('a held-back server is not called; extracts JSON isError without [object Object] and detects AUTH_REQUIRED', async () => {
    const call = vi.fn(async () => ({ content: [] }));
    const held = await mcpReader(teamsConfig(), { call, held: () => 'Teams chiede di accedere di nuovo' }).read(act('teams'), cursor, NOW);
    expect(held).toEqual({ items: [], error: 'Teams chiede di accedere di nuovo' });
    expect(call).not.toHaveBeenCalled();

    const auth = Object.assign(new Error('x'), { code: 'auth' });
    expect((await mcpReader(outlookConfig(), { call: async () => { throw auth; } }).read(act('outlook'), cursor, NOW)).error).toContain('Accedi');
    expect((await mcpReader(outlookConfig(), { call: async () => ({ content: [{ type: 'text', text: 'boom' }], isError: true }) }).read(act('outlook'), cursor, NOW)).error).toContain('errore');

    const jsonAuthErr = await mcpReader(outlookConfig(), {
      call: async () => ({ content: [{ type: 'text', text: JSON.stringify({ success: false, error: 'Token missing', errorCode: 'AUTH_REQUIRED' }) }], isError: true }),
    }).read(act('outlook'), cursor, NOW);
    expect(jsonAuthErr.error).toContain('accesso scaduto');
    expect(jsonAuthErr.error).toContain('Accedi');
    expect(jsonAuthErr.error).not.toContain('[object Object]');

    const jsonGenericErr = await mcpReader(outlookConfig(), {
      call: async () => ({ content: [{ type: 'text', text: JSON.stringify({ success: false, error: 'Mailbox busy' }) }], isError: true }),
    }).read(act('outlook'), cursor, NOW);
    expect(jsonGenericErr.error).toContain('Mailbox busy');
    expect(jsonGenericErr.error).not.toContain('[object Object]');
  });
});

describe('createTeamsReader', () => {
  const ok = (data: unknown) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });

  it('allows teams_get_activity and teams_get_thread in MCP_READ_ONLY_TOOLS', () => {
    expect(MCP_READ_ONLY_TOOLS).toContain('teams_get_activity');
    expect(MCP_READ_ONLY_TOOLS).toContain('teams_get_thread');
  });

  it('handles disconnected and held states without calling MCP', async () => {
    const call = vi.fn(async () => ok({}));
    expect(await createTeamsReader({ call, server: () => null }).read(act('teams'), cursor, NOW))
      .toEqual({ items: [], error: 'Teams non è collegato: aggiungilo in Impostazioni → Connettori' });
    expect(await createTeamsReader({ call, held: () => 'Teams in pausa' }).read(act('teams'), cursor, NOW))
      .toEqual({ items: [], error: 'Teams in pausa' });
    expect(call).not.toHaveBeenCalled();
  });

  it('reads teams_get_activity (skipping reactions) and only calls activity when mentionsOnly is true', async () => {
    const call = vi.fn(async (_s: string, tool: string) => {
      if (tool === 'teams_get_activity') {
        return ok({
          success: true,
          count: 3,
          activities: [
            { id: 'a1', type: 'mention', content: '@Davide controlla', sender: { mri: 'm1', displayName: 'Giulia' }, timestamp: '2026-11-28T09:00:00Z', conversationId: 'c1', topic: 'Team Air', activityLink: 'https://teams.microsoft.com/1' },
            { id: 'a2', type: 'reaction', content: '👍', sender: { mri: 'm2', displayName: 'Luca' }, timestamp: '2026-11-28T09:05:00Z', conversationId: 'c1' },
            { id: 'a3', type: 'reply', content: 'fatto', sender: { mri: 'm3', displayName: 'Marco' }, timestamp: '2026-11-28T09:10:00Z', conversationId: 'c2' },
          ],
        });
      }
      throw new Error(`unexpected ${tool}`);
    });

    const r = await createTeamsReader({ call }).read(act('teams', { mentionsOnly: true }), cursor, NOW);
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith('teams-msteams-mcp', 'teams_get_activity', { limit: 30 });
    expect(r.items).toEqual([
      { key: 'a1', at: Date.parse('2026-11-28T09:00:00Z'), from: 'Giulia', title: 'Team Air', text: '@Davide controlla', unread: true, mentionsMe: true, url: 'https://teams.microsoft.com/1' },
      { key: 'a3', at: Date.parse('2026-11-28T09:10:00Z'), from: 'Marco', title: 'Teams', text: 'fatto', unread: true, mentionsMe: false },
    ]);
  });

  it('fetches bounded unread threads (markRead: false), skips isFromMe, deduplicates, and tolerates partial thread failure', async () => {
    const chats = Array.from({ length: 12 }, (_, i) => ({
      conversationId: `chat-${i}`,
      displayName: i === 11 ? 'Progetto Urgente' : `Chat ${i}`,
      lastMessageFrom: `User ${i}`,
    }));
    const channels = [{ conversationId: 'chan-1', displayName: 'Generale Urgente', lastMessageFrom: 'Admin' }];
    const threadCalls: Array<{ conversationId: string; markRead: unknown }> = [];

    const call = vi.fn(async (_s: string, tool: string, args: Record<string, unknown>) => {
      if (tool === 'teams_get_activity') {
        return ok({
          success: true,
          activities: [
            { id: 'dup-1', type: 'mention', content: 'short', sender: { displayName: 'Anna' }, timestamp: '2026-11-28T09:00:00Z', conversationId: 'chat-11', topic: '' },
          ],
        });
      }
      if (tool === 'teams_get_unread') {
        return ok({ success: true, unreadChats: 12, unreadChannels: 1, chats, channels });
      }
      if (tool === 'teams_get_thread') {
        const cid = String(args.conversationId);
        threadCalls.push({ conversationId: cid, markRead: args.markRead });
        if (cid === 'chat-0') throw new Error('transient thread timeout');
        if (cid === 'chat-11') {
          return ok({
            success: true,
            conversationId: cid,
            messages: [
              { id: 'dup-1', content: 'full message content', sender: '', timestamp: '2026-11-28T09:00:00Z', isFromMe: false, messageLink: 'https://teams.microsoft.com/dup-1' },
              { id: 'mine-1', content: 'mia risposta', sender: 'Davide', timestamp: '2026-11-28T09:02:00Z', isFromMe: true },
            ],
          });
        }
        return ok({ success: true, conversationId: cid, messages: [] });
      }
      throw new Error(`unexpected ${tool}`);
    });

    const r = await createTeamsReader({ call, server: () => 'teams-custom' })
      .read(act('teams', { mentionsOnly: false, subjectWords: ['Urgente'] }), cursor, NOW);

    expect(r.error).toBeUndefined();
    expect(threadCalls).toHaveLength(TEAMS_UNREAD_MAX);
    expect(threadCalls.every(c => c.markRead === false)).toBe(true);
    // Subject-matching conversations prioritized first (chats before channels)
    expect(threadCalls[0]!.conversationId).toBe('chat-11');
    expect(threadCalls[1]!.conversationId).toBe('chan-1');
    // Deduplicated dup-1 keeps mentionsMe: true, non-fallback title, fuller text, and link
    expect(r.items).toEqual([
      {
        key: 'dup-1',
        at: Date.parse('2026-11-28T09:00:00Z'),
        from: 'User 11',
        title: 'Progetto Urgente',
        text: 'full message content',
        unread: true,
        mentionsMe: true,
        url: 'https://teams.microsoft.com/dup-1',
      },
    ]);
  });
});
