// Daily opening card (ADR 0386, issue #503): shows due items from the brain-configured file once per day when the
// user opens the app or the Orchestrator column. Clicking any item opens the file at that line in the read-only
// viewer; clicking Ok (or pressing Esc) dismisses it for the rest of the local day. Mounted by OrchestratorTile.tsx.
import type { KeyboardEvent } from 'react';
import type { DailyOpeningCard as DailyCard, DailyOpeningItem } from '@shared/contract';
import { openFileViewer } from '../actions';
import { t } from '../i18n';
import { dismissDailyOpening, useDailyOpening } from '../store/daily-opening';
import '../styles/alive.css';

function dueLabel(item: DailyOpeningItem): string {
  if (item.urgency === 'overdue') return t('alive.d.overdue');
  if (item.daysDelta === 0) return t('alive.d.today');
  if (item.daysDelta === 1) return t('alive.d.tomorrow');
  return t('alive.d.inDays', { n: item.daysDelta });
}

function errorText(card: DailyCard): string | null {
  if (!card.error) return null;
  if (card.error === 'invalidConfig') return t('alive.d.err.invalidConfig');
  if (card.error === 'missingFile') return t('alive.d.err.missingFile', { file: card.file });
  return t('alive.d.err.unreadable', { file: card.file });
}

export function DailyOpeningCard() {
  const st = useDailyOpening();
  if (!st?.show || !st.card) return null;
  const card = st.card;
  const err = errorText(card);
  const windowText = card.days === 0 ? t('alive.d.windowToday') : t('alive.d.windowDays', { n: card.days });
  const hiddenCount = Math.max(0, card.total - card.items.length);
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      void dismissDailyOpening();
    }
  };

  return (
    <section className="daily-opening" aria-label={t('alive.d.label')} data-testid="daily-opening-card" onKeyDown={onKey}>
      <header className="daily-opening-head">
        <div className="daily-opening-title-wrap">
          <h4 className="daily-opening-title">{t('alive.d.title')}</h4>
          <span className="daily-opening-window">{windowText}</span>
        </div>
        <div className="daily-opening-head-actions">
          {card.filePath && (
            <button type="button" className="link-btn" onClick={() => openFileViewer(card.filePath)} data-testid="daily-opening-open-file">
              {t('alive.d.openFile')}
            </button>
          )}
          <button type="button" className="btn btn-primary btn-s" onClick={() => void dismissDailyOpening()} data-testid="daily-opening-ok">
            {t('alive.d.ok')}
          </button>
        </div>
      </header>
      {err ? (
        <p className="daily-opening-error" role="alert" data-testid="daily-opening-error">{err}</p>
      ) : (
        <ul className="daily-opening-list" data-testid="daily-opening-list">
          {card.items.map(item => (
            <li key={`${item.line}:${item.date}`} className="daily-opening-row" data-urgency={item.urgency} data-testid="daily-opening-item">
              <button
                type="button"
                className="daily-opening-item-btn"
                onClick={() => openFileViewer(card.filePath ? `${card.filePath}:${item.line}` : card.file)}
                title={`${item.date} · ${item.text}`}
              >
                <span className="daily-opening-badge">{dueLabel(item)}</span>
                {item.category && <span className="daily-opening-cat">{item.category}</span>}
                <span className="daily-opening-text">{item.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {hiddenCount > 0 && card.filePath && (
        <button type="button" className="link-btn daily-opening-more" onClick={() => openFileViewer(card.filePath)} data-testid="daily-opening-more">
          {t('alive.d.more', { n: hiddenCount })}
        </button>
      )}
    </section>
  );
}
