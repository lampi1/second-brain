// The one-click «Manutenzione» (ADR 0132, 0153): the button's state (a pass or the invisible research running, its cost,
// the last one's end), read from main ('maintenance:status') and again on 'maintenance:changed'; one click
// ('maintenance:run'), «Ferma» ('maintenance:stop'); 'maintenance:done' brings the end notice
// (lib/maintenance-notice.ts). Also Andamento → Manutenzione's data ('maintenance:overview', ADR 0379: the repeated
// requests, the skills the maintenance made, the cards waiting), read again on the same events and after a change is
// undone. Used by components/brain-model/MaintenanceButton.tsx and components/andamento/MaintenanceTab.tsx.
import { useEffect } from 'react';
import type { MaintenanceDone, MaintenanceOverview, MaintenanceStatus } from '@shared/maintenance-research';
import { announceMaintenanceDone } from '../lib/maintenance-notice';
import { sb } from '../sb';
import { createStore } from './createStore';
import { errText } from '../lib/ipc-error';

/** `justDone`: the end the button celebrates for a few seconds (null after) */
export const maintenance = createStore<{ status: MaintenanceStatus | null; error: string | null; justDone: MaintenanceDone | null }>({ status: null, error: null, justDone: null });
/** Andamento → Manutenzione (null until read) */
const maintenanceOverview = createStore<{ data: MaintenanceOverview | null; error: string | null }>({ data: null, error: null });
let started = false;
let doneTimer: ReturnType<typeof setTimeout> | null = null;

export async function refreshMaintenance(): Promise<void> {
  try { const status = await sb.invoke('maintenance:status', undefined); maintenance.set(s => ({ ...s, status })); }
  catch (e) { maintenance.set(s => ({ ...s, error: errText(e) })); }
}
function start(): void {
  if (started) return; started = true;
  sb.on('maintenance:changed', () => { void refreshMaintenance(); });
  sb.on('maintenance:done', d => {
    announceMaintenanceDone(d);
    maintenance.set(s => ({ ...s, justDone: d }));
    if (doneTimer) clearTimeout(doneTimer);
    doneTimer = setTimeout(() => { doneTimer = null; maintenance.set(s => ({ ...s, justDone: null })); }, 6000);
    void refreshMaintenance();
  });
}
export function useMaintenance() {
  useEffect(() => { start(); void refreshMaintenance(); }, []);
  return maintenance.use(s => s);
}

/** The click: the free cleanup, then the research in the background. An error text, or null. */
export async function runMaintenanceNow(): Promise<string | null> {
  start();
  // the button turns busy at once, before main answers
  maintenance.set(s => ({ ...s, error: null, status: s.status ? { ...s.status, running: true } : { running: true, research: null, last: null, canResearch: true } }));
  try { const status = await sb.invoke('maintenance:run', undefined); maintenance.set(s => ({ ...s, status })); return null; }
  catch (e) { const error = errText(e); maintenance.set(s => ({ ...s, error })); void refreshMaintenance(); return error; }
}
export async function stopMaintenance(): Promise<void> {
  try { const status = await sb.invoke('maintenance:stop', undefined); maintenance.set(s => ({ ...s, status })); } catch (e) { maintenance.set(s => ({ ...s, error: errText(e) })); }
}

async function refreshOverview(): Promise<void> {
  try { const data = await sb.invoke('maintenance:overview', undefined); maintenanceOverview.set({ data, error: null }); }
  catch (e) { maintenanceOverview.set(s => ({ ...s, error: errText(e) })); }
}
/** The tab's data, read when it opens and, while it is open, again when the maintenance, the brain or the cards change
 *  (one read for a burst of events: main sends proposals:changed after every brainmodel:changed). */
export function useMaintenanceOverview() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const later = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; void refreshOverview(); }, 400); };
    const offs = (['maintenance:changed', 'brainmodel:changed', 'proposals:changed'] as const).map(ev => sb.on(ev, later));
    void refreshOverview();
    return () => { if (timer) clearTimeout(timer); for (const off of offs) off(); };
  }, []);
  return maintenanceOverview.use(s => s);
}
