// Pure routing and focus rules for tracked Orchestrator request notices (ADR 0384): builds notice payloads for real
// state transitions (finished / needs_you / blocked) and keeps them quiet when the user is actively focused in another
// work chat (no modal, no focus steal, no interrupting sound). Used by store/store.ts; tested in test/unit/orchestrator-requests-ui.test.ts.
import type { RequestStateNotice } from '@shared/contract';
import type { UiState } from '../store/ui';

export interface RequestFocusInput {
  focusMode: string | null;
  maximized: string | null;
  focused: string | null;
  later: boolean;
}

/** Whether the user is actively focused inside another chat (never interrupt their typing with a popup/sound). */
export function isFocusedInOtherChat(
  u: Pick<UiState, 'focusMode' | 'maximized' | 'focused'> | RequestFocusInput,
  orchestratorChatId?: string | null,
  activeChatId?: string | null,
): boolean {
  if (activeChatId && activeChatId !== orchestratorChatId) return true;
  if (u.focusMode && u.focused !== 'orchestrator') return true;
  if (u.focused && u.focused.startsWith('chat:')) return true;
  if (u.maximized && u.maximized.startsWith('chat:')) return true;
  return false;
}

/** Whether an in-app toast should pop for this notice (suppressed while focused in another chat or when later pauses asks). */
export function shouldShowRequestToast(
  notice: RequestStateNotice,
  u: Pick<UiState, 'focusMode' | 'maximized' | 'focused' | 'later'> | RequestFocusInput,
  activeChatId?: string | null,
): boolean {
  if (isFocusedInOtherChat(u, notice.orchestratorChatId, activeChatId)) return false;
  if (u.later && notice.state === 'needs_you') return false;
  return true;
}

export function activeElementChatId(): string | null {
  if (typeof document === 'undefined') return null;
  const el = document.activeElement as HTMLElement | null;
  const tile = el?.closest?.('[data-chat-id]') as HTMLElement | null;
  return tile?.getAttribute('data-chat-id') ?? null;
}

export function noticeToneForRequest(state: RequestStateNotice['state']): 'ok' | 'attention' | 'err' {
  if (state === 'needs_you') return 'attention';
  if (state === 'blocked') return 'err';
  return 'ok';
}

export function noticeMuteKindForRequest(state: RequestStateNotice['state']): string {
  if (state === 'needs_you') return 'request-needs-you';
  if (state === 'blocked') return 'request-blocked';
  return 'request-finished';
}
