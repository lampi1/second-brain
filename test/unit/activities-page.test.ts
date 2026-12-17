// The pure side of the «Attività pianificate» page (src/renderer/lib/activities.ts) and the demo handlers that feed it
// (src/main/ipc-handlers/activities-demo.ts): Orchestrator prompt builders for create/edit, the run line «letti · tenuti
// · proposte · costo», status tones, and the demo catalog (proposedItems, baseline run, ready connectors, zero-token
// Gmail, and CRUD/history capped at 20).
import { describe, expect, it, vi } from 'vitest';
vi.mock('../../src/renderer/sb', () => ({ sb: { invoke: vi.fn(), on: vi.fn() } }));
import { ACTIVITY_HISTORY_MAX, type ActivitiesState } from '../../src/shared/activities';
import { editActivityPrompt, newActivityPrompt, runLine, STATUS_TONE } from '../../src/renderer/lib/activities';
import { activitiesDemoHandlers } from '../../src/main/ipc-handlers/activities-demo';

describe('Orchestrator prompt builders', () => {
  it('builds a non-empty creation prompt for the Orchestrator', () => {
    const p = newActivityPrompt();
    expect(p).toContain('Nuova'.toLowerCase().slice(1)); // mentions "nuova attività"
    expect(p).toMatch(/DevOps|Outlook|Teams|Gmail/);
  });

  it('builds an edit prompt naming the activity, its source, and its schedule', () => {
    const p = editActivityPrompt({
      name: 'DevOps: novità sui miei lavori',
      source: 'devops',
      scheduleText: 'ogni 30 min · lun-ven · 08:00-19:00',
    });
    expect(p).toContain('DevOps: novità sui miei lavori');
    expect(p).toContain('DevOps');
    expect(p).toContain('ogni 30 min · lun-ven · 08:00-19:00');
  });
});

describe('the run line and tones', () => {
  it('writes read · kept · proposals · cost, «costo 0» when nothing was measured', () => {
    expect(runLine({ read: 12, kept: 3, proposals: 1, costUsd: null })).toMatch(/^letti 12 · tenuti 3 · proposte 1 · /);
    expect(runLine({ read: 0, kept: 0, proposals: 0, costUsd: 0 })).toBe(runLine({ read: 0, kept: 0, proposals: 0, costUsd: null }));
  });
  it('gives every status a tone', () => {
    expect(Object.keys(STATUS_TONE).sort()).toEqual(['capped', 'error', 'idle', 'proposed', 'quiet']);
    expect(STATUS_TONE.error).toBe('bad');
  });
});

describe('the demo handlers', () => {
  const make = () => {
    const pushed: ActivitiesState[] = [];
    const h = activitiesDemoHandlers(s => pushed.push(s), () => Date.UTC(2026, 10, 28, 10, 0));
    const call = <K extends keyof typeof h>(k: K, arg: Parameters<(typeof h)[K]>[0]) => (h[k] as unknown as (a: unknown) => unknown)(arg);
    return { h, pushed, call };
  };

  it('starts with four activities, ready connectors, zero-token Gmail, proposedItems, and a baseline run', async () => {
    const { call } = make();
    const s = await call('activities:state', undefined) as ActivitiesState;
    expect(s.activities).toHaveLength(4);
    expect(s.gmailConnector).toBe(true);
    expect(s.connectors).toEqual({
      devops: { ready: true },
      outlook: { ready: true },
      teams: { ready: true },
      gmail: { ready: true },
    });
    expect(s.activities.find(a => a.source === 'gmail')?.usesModelToRead).toBe(false);
    expect(s.activities.every(a => a.scheduleText.startsWith('ogni'))).toBe(true);

    const dev = s.activities.find(a => a.source === 'devops')!;
    expect(dev.lastRun?.proposedItems?.length).toBeGreaterThanOrEqual(2);
    expect(dev.lastRun?.proposedItems?.[0]?.from).toBeTruthy();

    const devHistory = await call('activities:history', { id: dev.id }) as { baseline?: boolean }[];
    expect(devHistory.some(r => r.baseline === true)).toBe(true);
  });

  it('switches an activity, pushes the new state, and the pause clears every next run', async () => {
    const { call, pushed } = make();
    const s0 = await call('activities:state', undefined) as ActivitiesState;
    const off = s0.activities.find(a => !a.enabled)!;
    const r = await call('activities:enable', { id: off.id, on: true }) as { ok: true; state: ActivitiesState };
    expect(r.state.activities.find(a => a.id === off.id)?.enabled).toBe(true);
    expect(pushed).toHaveLength(1);
    const p = await call('activities:pause', { paused: true }) as ActivitiesState;
    expect(p.paused).toBe(true);
    expect(p.activities.every(a => a.nextAt === null)).toBe(true);
  });

  it('saves a new activity, refuses a wrong one, removes it', async () => {
    const { call } = make();
    const bad = await call('activities:save', { input: { name: 'x', source: 'teams', propose: '' } as never }) as { ok: boolean };
    expect(bad.ok).toBe(false);
    const ok = await call('activities:save', { input: { name: 'Nuova', source: 'teams', propose: 'avvisami' } as never }) as { ok: true; id: string; state: ActivitiesState };
    expect(ok.ok).toBe(true);
    expect(ok.state.activities).toHaveLength(5);
    const gone = await call('activities:remove', { id: ok.id }) as { ok: true; state: ActivitiesState };
    expect(gone.state.activities).toHaveLength(4);
    expect((await call('activities:remove', { id: 'nope' }) as { ok: boolean }).ok).toBe(false);
  });

  it('a manual run lands first in the history, which never passes the cap', async () => {
    const { call } = make();
    const s0 = await call('activities:state', undefined) as ActivitiesState;
    const id = s0.activities[0]!.id;
    for (let i = 0; i < ACTIVITY_HISTORY_MAX + 5; i++) await call('activities:run', { id });
    const hist = await call('activities:history', { id }) as { trigger: string }[];
    expect(hist).toHaveLength(ACTIVITY_HISTORY_MAX);
    expect(hist[0]!.trigger).toBe('manual');
  });
});
