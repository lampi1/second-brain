// Meteorological season (winter | spring | summer | autumn) driven by lib/clock.ts (`useDayStart`): sets
// `:root[data-season]` in App.tsx and OverlayApp.tsx so seasonal accent tokens in styles/tokens.css follow the local
// calendar (respecting frozen demo clocks automatically, no manual selector). Tested by test/unit/season.test.ts.
import { useDayStart } from './clock';

export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

/** Meteorological season for a local timestamp: Dec-Feb winter, Mar-May spring, Jun-Aug summer, Sep-Nov autumn. */
export function seasonOf(ms: number): Season {
  if (!Number.isFinite(ms)) return 'winter';
  const month = new Date(ms).getMonth();
  if (month === 11 || month <= 1) return 'winter';
  if (month <= 4) return 'spring';
  if (month <= 7) return 'summer';
  return 'autumn';
}

/** Reactive meteorological season updated once per local day (or immediately when the clock freezes). */
export function useSeason(): Season {
  return seasonOf(useDayStart());
}
