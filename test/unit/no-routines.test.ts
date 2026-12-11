// The app has no routine section and no scheduled requests (ADR 0325): no channel, no event and no tool of either may
// come back by accident, and no app code names the folders routines leave on disk (issue #450: the user keeps running
// routines from a terminal, so the app must never delete, move or rewrite them). The terminal engine is not the app.
import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { EVENT_CHANNELS, INVOKE_CHANNELS } from '../../src/shared/contract';
import { TOOL_CATALOG } from '../../src/main/appctl/tool-catalog';

const SRC = path.resolve(__dirname, '../../src');

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) return sources(f);
    return /\.(m?[jt]sx?)$/.test(e.name) ? [f] : [];
  });
}

/** The routine data the app once kept (userData/routines, routine-runs, flows, the site logins, schedules.json) and the
 *  terminal engine's own run root (routine-runtime/runs): a file or folder name an app module could build a path from. */
const ROUTINE_DATA = [
  /routine-runs|routine-site-credentials|schedules\.json/,
  /join\(.*['"`](routines|flows|routine-runtime)['"`]/,
  /['"`][^'"`\n]*[/\\](routines|flows|routine-runtime)[/\\]?['"`]/,
];

it('no app module names a routine data folder, so none can delete, move or rewrite one', () => {
  const hits = sources(SRC).flatMap(file => fs.readFileSync(file, 'utf8').split('\n').flatMap((line, i) =>
    // imports of the shared engine helpers name the package, not a data folder
    /^\s*(import|export)\b.*from\s+['"]/.test(line) ? [] : ROUTINE_DATA.filter(re => re.test(line)).map(() => `${path.relative(SRC, file)}:${i + 1}`)));
  expect(hits).toEqual([]);
});

it('no routine or schedule channel is in the contract', () => {
  expect([...INVOKE_CHANNELS, ...EVENT_CHANNELS].filter(c => /^(routines|schedules|flows):/.test(c))).toEqual([]);
});

it('no routine or schedule tool is in the catalog', () => {
  expect(Object.keys(TOOL_CATALOG).filter(name => /^app_(routine|schedule|flow)/.test(name))).toEqual([]);
});
