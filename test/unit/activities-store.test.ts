// The saved state of the scheduled activities (src/main/activities/store.ts) and the two small rules the integration review
// added around it: the per-day triage counter and the outbox survive a file round trip (a bad row is dropped), a cursor from
// an older file is not «ready» unless it says so, and the Gmail connector is told by its URL host, never by its id
// (src/main/wiring-builders.ts gmailServerId); an Outlook/Teams reader refuses a tool that is not read-only.
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ActivitiesStore, OUTBOX_MAX, emptySaved, savedOf } from '../../src/main/activities/store';
import { mcpReader, MCP_READ_ONLY_TOOLS, type McpSourceConfig } from '../../src/main/activities/sources/mcp';
import { gmailServerId } from '../../src/main/wiring-builders';
import { defaultActivity, TRIAGE_PROPOSALS_MAX, type Activity } from '../../src/shared/activities';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const tmpFile = (): string => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'activities-store-')); dirs.push(d); return path.join(d, 'activities.json'); };
const act = (id: string): Activity => ({ ...defaultActivity('outlook'), name: 'Posta', propose: 'x', id, createdAt: 1, updatedAt: 2 });
const news = (activityId: string, n: number) => ({ runId: `r${n}`, activityId, activityName: 'Posta', source: 'outlook' as const, proposals: [{ key: 'a', from: 'Pippo', title: 'A', action: 'Rispondi' }], text: `t${n}` });

describe('activities store', () => {
  it('round trip: cursor (ready), triage counter and outbox come back as saved', () => {
    const file = tmpFile();
    const s = emptySaved();
    s.activities = [act('a1')];
    s.cursors.a1 = { at: 5, keys: ['k'], ready: true };
    s.triage.a1 = { day: '2026-11-28', n: 7 };
    s.outbox = [news('a1', 1)];
    new ActivitiesStore(file).save(s);
    const back = new ActivitiesStore(file).load();
    expect(back.cursors.a1).toEqual({ at: 5, keys: ['k'], ready: true });
    expect(back.triage.a1).toEqual({ day: '2026-11-28', n: 7 });
    expect(back.outbox).toEqual([expect.objectContaining({ runId: 'r1', activityId: 'a1', text: 't1', proposals: [{ key: 'a', from: 'Pippo', title: 'A', action: 'Rispondi' }] })]);
  });

  it('validates and restores proposedItems on history runs (stripping control chars, capping length and count)', () => {
    const tooMany = Array.from({ length: TRIAGE_PROPOSALS_MAX + 3 }, (_, i) => ({
      key: `k${i}`,
      from: `Sender\n\u0007 ${i}`,
      title: `Title\t${i}`,
      action: `Action ${i}`,
      url: `https://example.test/${i}`,
    }));
    const back = savedOf({
      activities: [act('a1')],
      history: {
        a1: [{
          id: 'run1',
          at: 100,
          status: 'proposed',
          proposals: 2,
          proposedItems: [
            { key: '', title: 'Missing key', action: 'skip' },
            { key: 'ok', title: 'Valid', action: '' },
            ...tooMany,
          ],
        }],
      },
    });
    const run = back.history.a1![0]!;
    expect(run.proposedItems).toHaveLength(TRIAGE_PROPOSALS_MAX);
    expect(run.proposedItems![0]).toEqual({
      key: 'k0',
      from: 'Sender 0',
      title: 'Title 0',
      action: 'Action 0',
      url: 'https://example.test/0',
    });
  });

  it('a cursor without «ready» (an older file): one that already looked at something stays ready, an empty one starts from a baseline', () => {
    const back = savedOf({ activities: [act('a1'), act('a2')], cursors: { a1: { at: 5, keys: ['k'] }, a2: { at: 0, keys: [] } } });
    expect(back.cursors.a1!.ready).toBe(true);
    expect(back.cursors.a2!.ready).toBe(false);
  });

  it('drops outbox news of an unknown activity and a bad counter, and keeps at most OUTBOX_MAX news', () => {
    const many = Array.from({ length: OUTBOX_MAX + 5 }, (_, i) => news('a1', i));
    const back = savedOf({ activities: [act('a1')], triage: { a1: { day: 5, n: -1 } }, outbox: [news('ghost', 0), ...many] });
    expect(back.triage.a1).toBeUndefined();
    expect(back.outbox).toHaveLength(OUTBOX_MAX);
    expect(back.outbox.every(n => n.activityId === 'a1')).toBe(true);
    expect(back.outbox.at(-1)!.runId).toBe(`r${OUTBOX_MAX + 4}`);
  });
});

describe('gmailServerId', () => {
  const srv = (id: string, url: string | undefined, extra: Record<string, unknown> = {}) => ({ id, url, enabled: true, ...extra }) as never;
  it('is the enabled connector whose URL host is Gmail\'s, whatever its id', () => {
    expect(gmailServerId([srv('other', 'https://example.test/mcp'), srv('posta', 'https://gmailmcp.googleapis.com/mcp/v1')])).toBe('posta');
  });
  it('is not a server that only has «gmail» in its id, a switched-off one, or one waiting for «Attiva»', () => {
    expect(gmailServerId([srv('gmail-fake', 'https://evil.example/mcp')])).toBeNull();
    expect(gmailServerId([srv('g', 'https://gmailmcp.googleapis.com/mcp', { enabled: false })])).toBeNull();
    expect(gmailServerId([srv('g', 'https://gmailmcp.googleapis.com/mcp', { awaiting: { runs: 'x', at: 1 } })])).toBeNull();
    expect(gmailServerId([srv('g', undefined)])).toBeNull();
  });
});

describe('Outlook / Teams reader allowlist', () => {
  const cfg = (tool: string): McpSourceConfig => ({ source: 'outlook', server: 's', tool, args: () => ({}), map: () => [] });
  it('refuses any tool that is not read-only before calling anything', async () => {
    let called = 0;
    const call = async () => { called++; return { content: [] }; };
    for (const tool of ['outlook_send_email', 'outlook_delete_email', 'teams_send_message']) {
      const r = await mcpReader(cfg(tool), { call }).read(act('a1'), { at: 0, keys: [], ready: true }, 1);
      expect(r.error).toContain('non è di sola lettura');
    }
    expect(called).toBe(0);
    for (const tool of MCP_READ_ONLY_TOOLS) {
      expect((await mcpReader(cfg(tool), { call }).read(act('a1'), { at: 0, keys: [], ready: true }, 1)).error).toBeUndefined();
    }
    expect(called).toBe(MCP_READ_ONLY_TOOLS.length);
  });
});
