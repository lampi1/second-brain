// Deterministic unit tests for scheduled-activities wiring helpers in src/main/wiring-builders.ts:
// dynamic Outlook / Teams MCP server resolution and per-source connector readiness.
import { describe, expect, it } from 'vitest';
import { activityConnectorStatuses, outlookServerId, teamsServerId } from '../../src/main/wiring-builders';

const srv = (id: string, extra: Record<string, unknown> = {}) => ({ id, enabled: true, ...extra }) as never;

describe('outlookServerId', () => {
  it('prefers outlook-msoutlook-mcp when enabled and not awaiting activation', () => {
    expect(outlookServerId([
      srv('custom-outlook', { lastTest: { ok: true, at: 1, ms: 1, tools: [{ name: 'outlook_list_emails', description: '', readOnly: true }] } }),
      srv('outlook-msoutlook-mcp'),
    ])).toBe('outlook-msoutlook-mcp');
  });

  it('falls back to the first enabled non-awaiting server whose tested tools include outlook_list_emails', () => {
    expect(outlookServerId([
      srv('outlook-msoutlook-mcp', { enabled: false }),
      srv('other', { lastTest: { ok: true, at: 1, ms: 1, tools: [{ name: 'teams_get_activity', description: '', readOnly: true }] } }),
      srv('work-mail', { lastTest: { ok: true, at: 1, ms: 1, tools: [{ name: 'outlook_list_emails', description: '', readOnly: true }] } }),
    ])).toBe('work-mail');
  });

  it('also reads tools from an explicit tests map and skips disabled or awaiting servers', () => {
    expect(outlookServerId(
      [
        srv('outlook-msoutlook-mcp', { awaiting: { runs: 'x', at: 1 } }),
        srv('mail-off', { enabled: false }),
        srv('mail-awaiting', { awaiting: { runs: 'y', at: 2 } }),
        srv('mail-custom'),
      ],
      {
        'mail-off': { tools: [{ name: 'outlook_list_emails', description: '', readOnly: true }] },
        'mail-awaiting': { tools: [{ name: 'outlook_list_emails', description: '', readOnly: true }] },
        'mail-custom': { tools: [{ name: 'outlook_list_emails', description: '', readOnly: true }] },
      },
    )).toBe('mail-custom');
    expect(outlookServerId([srv('other')])).toBeNull();
  });
});

describe('teamsServerId', () => {
  it('prefers teams-msteams-mcp when enabled and not awaiting activation', () => {
    expect(teamsServerId([
      srv('custom-teams', { lastTest: { ok: true, at: 1, ms: 1, tools: [{ name: 'teams_get_activity', description: '', readOnly: true }] } }),
      srv('teams-msteams-mcp'),
    ])).toBe('teams-msteams-mcp');
  });

  it('falls back to a tested server exposing teams_get_activity or teams_get_unread', () => {
    expect(teamsServerId([
      srv('teams-msteams-mcp', { enabled: false }),
      srv('t1', { lastTest: { ok: true, at: 1, ms: 1, tools: [{ name: 'teams_get_unread', description: '', readOnly: true }] } }),
    ])).toBe('t1');
    expect(teamsServerId([
      srv('t2', { lastTest: { ok: true, at: 1, ms: 1, tools: [{ name: 'teams_get_activity', description: '', readOnly: true }] } }),
    ])).toBe('t2');
    expect(teamsServerId([srv('teams-msteams-mcp', { awaiting: { runs: 'x', at: 1 } })])).toBeNull();
  });
});

describe('activityConnectorStatuses', () => {
  it('reports ready when devops script exists and MCP servers are connected and unheld', () => {
    expect(activityConnectorStatuses(
      true,
      { outlook: 'outlook-msoutlook-mcp', teams: 'teams-msteams-mcp', gmail: 'gmail' },
      () => null,
    )).toEqual({
      devops: { ready: true },
      outlook: { ready: true },
      teams: { ready: true },
      gmail: { ready: true },
    });
  });

  it('reports missing devops script, disconnected connectors, and held reasons', () => {
    expect(activityConnectorStatuses(
      false,
      { outlook: null, teams: 'teams-msteams-mcp', gmail: 'gmail' },
      id => (id === 'teams-msteams-mcp' ? 'accesso scaduto: premi «Accedi»' : null),
    )).toEqual({
      devops: { ready: false, reason: 'manca lo script di lettura di DevOps (devops-me.mjs)' },
      outlook: { ready: false, reason: 'Outlook non è collegato (Impostazioni → Connettori)' },
      teams: { ready: false, reason: 'accesso scaduto: premi «Accedi»' },
      gmail: { ready: true },
    });
  });
});
