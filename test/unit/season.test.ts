// Unit tests for src/renderer/lib/season.ts: checks all 12 meteorological months, season boundaries, invalid input
// fallback, and frozen clock integration via src/renderer/lib/clock.ts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freezeClock, now } from '../../src/renderer/lib/clock';
import { seasonOf, type Season } from '../../src/renderer/lib/season';

const localMs = (year: number, monthIndex: number, day: number, hour = 12, minute = 0): number =>
  new Date(year, monthIndex, day, hour, minute, 0, 0).getTime();

describe('seasonOf (meteorological seasons)', () => {
  const EXPECTED: readonly [number, string, Season][] = [
    [0, 'January', 'winter'],
    [1, 'February', 'winter'],
    [2, 'March', 'spring'],
    [3, 'April', 'spring'],
    [4, 'May', 'spring'],
    [5, 'June', 'summer'],
    [6, 'July', 'summer'],
    [7, 'August', 'summer'],
    [8, 'September', 'autumn'],
    [9, 'October', 'autumn'],
    [10, 'November', 'autumn'],
    [11, 'December', 'winter'],
  ];

  for (const [month, name, expected] of EXPECTED) {
    it(`maps ${name} (month ${month}) to ${expected}`, () => {
      expect(seasonOf(localMs(2026, month, 15))).toBe(expected);
    });
  }

  it('transitions at midnight on meteorological boundaries', () => {
    expect(seasonOf(localMs(2026, 1, 28, 23, 59))).toBe('winter');
    expect(seasonOf(localMs(2026, 2, 1, 0, 0))).toBe('spring');
    expect(seasonOf(localMs(2026, 4, 31, 23, 59))).toBe('spring');
    expect(seasonOf(localMs(2026, 5, 1, 0, 0))).toBe('summer');
    expect(seasonOf(localMs(2026, 7, 31, 23, 59))).toBe('summer');
    expect(seasonOf(localMs(2026, 8, 1, 0, 0))).toBe('autumn');
    expect(seasonOf(localMs(2026, 10, 30, 23, 59))).toBe('autumn');
    expect(seasonOf(localMs(2026, 11, 1, 0, 0))).toBe('winter');
  });

  it('falls back to winter on non-finite timestamps', () => {
    expect(seasonOf(Number.NaN)).toBe('winter');
    expect(seasonOf(Number.POSITIVE_INFINITY)).toBe('winter');
  });

  afterEach(() => { vi.unstubAllGlobals(); });

  it('follows freezeClock from lib/clock.ts', () => {
    vi.stubGlobal('document', { documentElement: { dataset: {} as Record<string, string> } });
    freezeClock(localMs(2026, 6, 15));
    expect(seasonOf(now())).toBe('summer');
    freezeClock(localMs(2026, 9, 15));
    expect(seasonOf(now())).toBe('autumn');
    freezeClock(localMs(2026, 11, 15));
    expect(seasonOf(now())).toBe('winter');
  });
});
