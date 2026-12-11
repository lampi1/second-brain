// Tracked Orchestrator requests list panel and header trigger (ADR 0384): 1-gesture ordered list in the Orchestrator
// column (needs_you -> unseen finished/blocked -> working -> asked; seen filterable/findable), with 1-click thread
// jump and manual seen/unseen toggle. Used by OrchestratorTile.tsx; tested in orchestrator-requests-ui.test.ts.
import { useState } from 'react';
import { attentionCountOf, type TrackedRequest, type TrackedRequestState } from '@shared/requests';
import { openTrackedRequest } from '../actions';
import { t } from '../i18n';
import { now } from '../lib/clock';
import { ago } from '../lib/format';
import { sameList } from '../store/state';
import { markRequestSeen, useApp } from '../store/store';
import { setRequestsOpen, toggleRequestsOpen, ui } from '../store/ui';
import { IconCheck, IconList, IconSearch, IconX } from './Icons';

const EMPTY_REQUESTS: readonly TrackedRequest[] = [];

const TONE_OF: Record<TrackedRequestState, string> = {
  needs_you: 'warn',
  finished: 'ok',
  blocked: 'err',
  working: 'run',
  asked: 'wait',
  seen: 'off',
};

/** 1-gesture header button with live needs_you + unseen finished/blocked attention counter. */
export function OrchestratorRequestsButton() {
  const open = ui.use(s => !!s.requestsOpen);
  const requests = useApp(s => s.requests ?? EMPTY_REQUESTS, sameList);
  const attention = attentionCountOf(requests);
  const total = requests.filter(r => r.state !== 'seen').length;
  return (
    <button
      type="button"
      className={`orch-req-btn${open ? ' on' : ''}${attention > 0 ? ' has-attn' : ''}`}
      aria-expanded={open}
      onClick={() => toggleRequestsOpen()}
      data-testid="orchestrator-requests-btn"
      data-tip={t('chat.req.buttonTip')}
    >
      <IconList size={13} />
      <span>{t('chat.req.button')}</span>
      {(attention > 0 || total > 0) && (
        <span className={`orch-req-badge${attention > 0 ? ' attn' : ''}`} data-testid="orchestrator-requests-count">
          {attention > 0 ? attention : total}
        </span>
      )}
    </button>
  );
}

/** Ordered panel under the Orchestrator header: needs_you -> unseen finished/blocked -> working -> asked, plus filterable seen. */
export function OrchestratorRequestsPanel() {
  const open = ui.use(s => !!s.requestsOpen);
  const requests = useApp(s => s.requests ?? EMPTY_REQUESTS, sameList);
  const [showSeen, setShowSeen] = useState(false);
  const [query, setQuery] = useState('');
  if (!open) return null;

  const active = requests.filter(r => r.state !== 'seen');
  const seen = requests.filter(r => r.state === 'seen');
  const q = query.trim().toLowerCase();
  const base = q ? requests : showSeen ? [...active, ...seen] : active;
  const visible = q
    ? base.filter(r =>
        r.title.toLowerCase().includes(q)
        || r.prompt.toLowerCase().includes(q)
        || r.threads.some(th => th.title.toLowerCase().includes(q)))
    : base;
  const ts = now();

  return (
    <section className="orch-req-panel" aria-label={t('chat.req.title')} data-testid="orchestrator-requests-panel">
      <div className="orch-req-head">
        <span className="orch-req-heading">{t('chat.req.title')}</span>
        {seen.length > 0 && (
          <button
            type="button"
            className={`orch-req-seen-btn${showSeen ? ' on' : ''}`}
            aria-pressed={showSeen}
            onClick={() => setShowSeen(v => !v)}
            data-testid="orchestrator-requests-seen-toggle"
          >
            {t('chat.req.showSeen', { n: seen.length })}
          </button>
        )}
        <span className="sp" />
        <button
          type="button"
          className="orch-search-clear"
          aria-label={t('chat.req.close')}
          onClick={() => setRequestsOpen(false)}
          data-testid="orchestrator-requests-close"
        >
          <IconX size={13} />
        </button>
      </div>
      {(requests.length > 3 || showSeen || q.length > 0) && (
        <div className="orch-search-bar orch-req-search">
          <IconSearch size={12} />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('chat.req.filterPlaceholder')}
            aria-label={t('chat.req.filterPlaceholder')}
            data-testid="orchestrator-requests-filter"
          />
          {query && (
            <button type="button" className="orch-search-clear" onClick={() => setQuery('')} aria-label={t('chat.orch.searchClear')}>
              <IconX size={11} />
            </button>
          )}
        </div>
      )}
      {visible.length === 0 ? (
        <p className="orch-req-empty" data-testid="orchestrator-requests-empty">
          {t(requests.length === 0 ? 'chat.req.empty' : 'chat.req.emptyActive')}
        </p>
      ) : (
        <ul className="orch-req-list" data-testid="orchestrator-requests-list">
          {visible.map(r => {
            const canToggleSeen = r.state === 'finished' || r.state === 'blocked' || r.state === 'seen';
            const nextSeen = r.state !== 'seen' && r.unseen;
            return (
              <li
                key={r.id}
                className={`orch-req-row tone-${TONE_OF[r.state]}${r.unseen ? ' is-unseen' : ''}`}
                data-testid={`orch-req-${r.id}`}
                data-request-id={r.id}
                data-state={r.state}
                data-unseen={r.unseen ? 'true' : 'false'}
              >
                <button
                  type="button"
                  className="orch-req-main"
                  onClick={() => openTrackedRequest(r)}
                  data-testid={`orch-req-open-${r.id}`}
                >
                  <div className="orch-req-top">
                    <span className={`orch-req-state tone-${TONE_OF[r.state]}`}>{t(`chat.req.state.${r.state}`)}</span>
                    {r.unseen && <span className="orch-req-unseen" aria-label={t('chat.req.unseenBadge')} />}
                    <span className="orch-req-title">{r.title}</span>
                    <span className="orch-req-age">{ago(r.stateAt, ts)}</span>
                  </div>
                  {r.reason && <div className="orch-req-reason">{r.reason}</div>}
                </button>
                <div className="orch-req-actions">
                  {r.threads.map(th => (
                    <button
                      key={th.chatId}
                      type="button"
                      className="orch-req-thread-chip"
                      onClick={() => openTrackedRequest({ ...r, resultChatId: th.chatId, needsChatId: r.needsChatId === th.chatId ? th.chatId : undefined })}
                      data-testid={`orch-req-thread-${th.chatId}`}
                      title={th.title}
                    >
                      {th.title}
                    </button>
                  ))}
                  {canToggleSeen && (
                    <button
                      type="button"
                      className="orch-req-toggle-seen"
                      onClick={e => { e.stopPropagation(); void markRequestSeen(r.id, nextSeen); }}
                      data-testid={`orch-req-toggle-seen-${r.id}`}
                      aria-label={t(nextSeen ? 'chat.req.markSeen' : 'chat.req.markUnseen')}
                      data-tip={t(nextSeen ? 'chat.req.markSeen' : 'chat.req.markUnseen')}
                    >
                      <IconCheck size={12} />
                      <span>{t(nextSeen ? 'chat.req.markSeen' : 'chat.req.markUnseen')}</span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
