// The Orchestrator input's send modes, Fast and Plan (ADR 0382, Group Q point 6): Fast is the user's own setting, kept
// after a send, a chat switch and a restart until he turns it off (one flag in localStorage, the same for every
// Orchestrator chat); Plan is one-shot: it applies to the next message and is gone after it (Fast, if on, comes back).
// The two are exclusive on one message. Pure, the storage passed in: components/ChatInput.tsx reads and writes it.
// Unit tests: test/unit/send-mode.test.ts.
import type { SendMode } from '@shared/newchat';

/** Where the Fast setting is kept ('1' = on). */
export const FAST_KEY = 'sb.chat.fast-on.v1';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The input's mode for the next message and whether Fast is the user's setting. */
export interface ModeState { mode: SendMode | null; fast: boolean }

/** Fast as the user left it; off when the storage is missing or unreadable. */
export function readFast(store: Store | null | undefined): boolean {
  try { return store?.getItem(FAST_KEY) === '1'; } catch { return false; }
}

/** Keep the Fast setting (a storage that refuses it keeps the session's value: never an error for the user). */
export function writeFast(store: Store | null | undefined, on: boolean): void {
  try { if (on) store?.setItem(FAST_KEY, '1'); else store?.removeItem(FAST_KEY); } catch { /* the session still has it */ }
}

/** The mode a freshly mounted input starts with: a Plan ticked for this chat and not sent yet, else Fast if on. */
export const startMode = (fast: boolean, ticked: SendMode | null | undefined): ModeState =>
  ({ mode: ticked === 'plan' ? 'plan' : fast ? 'fast' : null, fast });

/** A click on a mode's toggle. Fast turns the setting on or off; Plan ticks or unticks the next message only. */
export function toggleMode(s: ModeState, m: SendMode): ModeState {
  if (m === 'fast') return s.mode === 'fast' ? { mode: null, fast: false } : { mode: 'fast', fast: true };
  return s.mode === 'plan' ? { mode: s.fast ? 'fast' : null, fast: s.fast } : { mode: 'plan', fast: s.fast };
}

/** After a message is sent: Plan is spent, Fast stays as the user set it. */
export const afterSend = (s: ModeState): ModeState => ({ mode: s.fast ? 'fast' : null, fast: s.fast });
