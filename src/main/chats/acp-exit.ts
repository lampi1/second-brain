// Windows exit codes that say an ACP engine was ended from outside, not that it failed (#512): the status Windows (or a
// debugger) gives a process it terminates, and the one a console signal gives it. Five idle Antigravity engines exited
// together with 0x40010004 and no stderr while the app kept running (stable log, 2026-12-03): no engine error to file.
// Pure. Used by acp.ts onClose (ADR 0389).

/** One known outside end: the code as Windows writes it and what it means, for the log line. */
export interface OutsideEnd { hex: string; why: string }

const OUTSIDE: ReadonlyMap<number, OutsideEnd> = new Map([
  // NTSTATUS DBG_TERMINATE_PROCESS: a debugger, or Windows itself (a forced shutdown or sign-out ends the processes that
  // did not quit), terminated the process; never an exit the CLI chose
  [0x40010004, { hex: '0x40010004', why: 'DBG_TERMINATE_PROCESS: Windows or a debugger terminated the process' }],
  // NTSTATUS STATUS_CONTROL_C_EXIT: Ctrl+C, Ctrl+Break or a console close reached the process; the app sends none
  [0xC000013A, { hex: '0xC000013A', why: 'STATUS_CONTROL_C_EXIT: a console signal (Ctrl+C, Ctrl+Break, console close) ended the process' }],
]);

/** The outside end an exit code stands for on Windows; null for any other code, platform or a missing code. Node gives
 *  these NTSTATUS values unsigned (1073807364, 3221225786); a signed one is read the same. */
export function endedFromOutside(code: number | null | undefined, platform: NodeJS.Platform = process.platform): OutsideEnd | null {
  if (platform !== 'win32' || typeof code !== 'number' || !Number.isInteger(code)) return null;
  return OUTSIDE.get(code >>> 0) ?? null;
}
