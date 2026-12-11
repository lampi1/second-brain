// Pure rules for tracked Orchestrator requests (ADR 0384): filtering non-requests, joining follow-ups,
// short titles, legacy [Topic] stripping, priority sorting, and attention counting.
import { describe, expect, it } from 'vitest';
import {
  FOLLOW_UP_MS,
  activeRequestsOf,
  attentionCountOf,
  cleanRequestText,
  isFollowUpMessage,
  isNonRequestMessage,
  requestTitle,
  sortRequests,
  type TrackedRequest,
} from '../../../src/shared/requests';

function makeReq(partial: Partial<TrackedRequest> & { id: string; state: TrackedRequest['state'] }): TrackedRequest {
  return {
    title: partial.title ?? partial.id,
    prompt: partial.prompt ?? partial.id,
    createdAt: partial.createdAt ?? 1000,
    updatedAt: partial.updatedAt ?? partial.stateAt ?? 1000,
    stateAt: partial.stateAt ?? 1000,
    unseen: partial.unseen ?? false,
    orchestratorChatId: 'orch-1',
    threadIds: partial.threadIds ?? [],
    threads: partial.threads ?? [],
    ...partial,
  };
}

describe('shared/requests rules', () => {
  it('strips legacy [Topic] prefix when cleaning request text', () => {
    expect(cleanRequestText('[Billing]   Fix invoice\n  rounding  ')).toBe('Fix invoice\n  rounding');
    expect(cleanRequestText('[app · nota] Keep system brackets')).toBe('[app · nota] Keep system brackets');
  });

  it('ignores plain acks, thanks, greetings, and status queries', () => {
    for (const msg of ['ok', 'Sì!', 'grazie mille', 'vai', 'procedi', 'fatto', 'a che punto siamo?', 'Fai il punto', '   ']) {
      expect(isNonRequestMessage(msg)).toBe(true);
    }
    expect(isNonRequestMessage('Fix the invoice PDF layout')).toBe(false);
    expect(isNonRequestMessage('Controlla i log del deploy')).toBe(false);
  });

  it('detects brief follow-ups within the follow-up window without swallowing fresh requests', () => {
    const active = makeReq({ id: 'r1', state: 'working', updatedAt: 100_000 });
    expect(isFollowUpMessage('e aggiungi anche il test e2e', active, { now: 100_000 + 60_000, orchestratorHasPending: false, orchestratorRunning: false })).toBe(true);
    expect(isFollowUpMessage('ma subito?', active, { now: 100_000 + 60_000, orchestratorHasPending: false, orchestratorRunning: false })).toBe(true);
    expect(isFollowUpMessage('e aggiungi anche il test e2e', active, { now: 100_000 + FOLLOW_UP_MS + 1, orchestratorHasPending: false, orchestratorRunning: false })).toBe(false);
    expect(isFollowUpMessage('[nuova chat]\n\nApri uno Scout sui log', active, { now: 100_000 + 10_000, orchestratorHasPending: false, orchestratorRunning: false })).toBe(false);
    expect(isFollowUpMessage('Investiga il timeout su FatturaPA nel servizio SDI', active, { now: 100_000 + 10_000, orchestratorHasPending: false, orchestratorRunning: false })).toBe(false);
    expect(isFollowUpMessage('Usa environment di test', active, { now: 100_000 + FOLLOW_UP_MS + 10_000, orchestratorHasPending: true, orchestratorRunning: false })).toBe(true);
  });

  it('builds readable short titles without polite filler', () => {
    expect(requestTitle('Per favore puoi controllare i log di produzione sul timeout?')).toBe('Puoi controllare i log di produzione sul timeout');
    expect(requestTitle('[nuova chat]\n\nRefactor auth middleware per Air')).toBe('Refactor auth middleware per Air');
  });

  it('sorts needs_you -> unseen finished/blocked -> working -> asked -> seen, and counts attention', () => {
    const list: TrackedRequest[] = [
      makeReq({ id: 'seen', state: 'seen', unseen: false, stateAt: 9000 }),
      makeReq({ id: 'asked', state: 'asked', stateAt: 8000 }),
      makeReq({ id: 'working', state: 'working', stateAt: 7000 }),
      makeReq({ id: 'fin-unseen', state: 'finished', unseen: true, stateAt: 4000 }),
      makeReq({ id: 'blk-unseen', state: 'blocked', unseen: true, stateAt: 5000 }),
      makeReq({ id: 'needs', state: 'needs_you', stateAt: 2000 }),
      makeReq({ id: 'fin-read', state: 'finished', unseen: false, stateAt: 6000 }),
    ];
    expect(sortRequests(list).map(r => r.id)).toEqual(['needs', 'blk-unseen', 'fin-unseen', 'working', 'asked', 'fin-read', 'seen']);
    expect(attentionCountOf(list)).toBe(3);
    expect(activeRequestsOf(list).map(r => r.id)).not.toContain('seen');
  });
});
