// Daily opening card state in the renderer (ADR 0386, issue #503): asks main once per app/Orchestrator open
// (and on window focus/visibility, at most once a minute, with zero background watchers) whether a brain-configured
// deadlines file has items due today or within N days. Dismiss hides the card for the rest of the local day.
// Used by DailyOpeningCard.tsx (mounted inside OrchestratorTile.tsx).
import { useEffect } from 'react';
import type { DailyOpeningState } from '@shared/contract';
import { sb } from '../sb';
import { useApp } from './store';
import { createStore } from './createStore';

const NONE: DailyOpeningState = { configured: false, show: false, card: null };
export const dailyOpening = createStore<{ state: DailyOpeningState | null }>({ state: null });

let started = false;
let last = 0;
let inflight = false;

export async function openDailyOpening(force = false): Promise<void> {
  const now = Date.now();
  if (inflight || (!force && now - last < 60_000)) return;
  last = now;
  inflight = true;
  try {
    const state = await sb.invoke('brain:dailyOpening', { op: 'open' });
    dailyOpening.set({ state });
  } catch {
    if (!dailyOpening.get().state) dailyOpening.set({ state: NONE });
  } finally {
    inflight = false;
  }
}

const onFocusOrVisible = () => {
  if (typeof document === 'undefined' || document.visibilityState === 'visible') void openDailyOpening();
};

function start(): void {
  if (started) return;
  started = true;
  window.addEventListener('focus', onFocusOrVisible, { capture: true, passive: true });
  document.addEventListener('visibilitychange', onFocusOrVisible);
  void openDailyOpening(true);
}

export function useDailyOpening(): DailyOpeningState | null {
  const brainRoot = useApp(s => s.info?.brainRoot ?? null);
  useEffect(() => {
    const first = !started;
    start();
    if (!first) void openDailyOpening(true);
  }, [brainRoot]);
  return dailyOpening.use(s => s.state);
}

/** Dismisses the daily opening card for the rest of the local day. */
export async function dismissDailyOpening(): Promise<void> {
  dailyOpening.set(s => ({ state: s.state ? { ...s.state, show: false, card: null } : NONE }));
  try {
    const state = await sb.invoke('brain:dailyOpening', { op: 'dismiss' });
    dailyOpening.set({ state });
  } catch { /* already hidden locally */ }
}
