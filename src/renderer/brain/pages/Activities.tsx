// «Attività pianificate» (ADR 0374): the page that replaces Task. One row per activity: the switch, the source, a
// one-line preview of what it proposes, the schedule in words (describeSchedule), the last run («letti · tenuti · proposte
// · costo» or baseline / error), and «Esegui ora», «Dettaglio» (filter summary, cap/cost, last 20 runs with nested
// proposedItems), «Modifica» (drafts an edit prompt into the Orchestrator), «Elimina». On top the global pause and one
// «Nuova attività» button that places a creation prompt in the Orchestrator (no manual form). State and actions:
// store/activities.ts (main pushes 'activities:changed'); pure parts: lib/activities.ts. Styles: activities.css. Used by
// brain/index.tsx (page 'attivita').
import { useContext, useEffect, useState } from 'react';
import { ACTIVITY_SOURCE_NAME, describeFilter, type ActivityConnectorStatus, type ActivityRun, type ActivitySource, type ActivityView } from '@shared/activities';
import { activityHistory, removeActivity, runActivity, setActivityOn, setPaused, useActivities } from '../../store/activities';
import { editActivityPrompt, newActivityPrompt, runLine, STATUS_TONE } from '../../lib/activities';
import { IconEdit, IconPlay, IconTrash } from '../../components/Icons';
import { DiscussContext, IconChat } from '../components/Discuss';
import { Empty, Loading } from '../components/States';
import { Pill, toast } from '../components/ui';
import { fmt } from '../lib/format';
import { formatCost } from '../../lib/format';
import { now as clockNow } from '../../lib/clock';
import { t, type TextKey } from '../../i18n';
import './activities.css';

function Switch({ on, label, onChange, testId }: { on: boolean; label: string; onChange: (on: boolean) => void; testId: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`ac-switch${on ? ' on' : ''}`} onClick={() => onChange(!on)} data-testid={testId}><span aria-hidden="true" /></button>;
}

function SourceGlyph({ source }: { source: ActivitySource }) {
  return <span className={`ac-src s-${source}`} title={ACTIVITY_SOURCE_NAME[source]} aria-label={ACTIVITY_SOURCE_NAME[source]} data-testid={`ac-src-${source}`}>{ACTIVITY_SOURCE_NAME[source].charAt(0)}</span>;
}

function RunRow({ run }: { run: ActivityRun }) {
  const items = run.proposedItems;
  return (
    <li className="ac-run" data-testid="ac-run">
      <div className="ac-run-head">
        {run.baseline
          ? <Pill tone="blue">{t('activities.baseline')}</Pill>
          : <Pill tone={STATUS_TONE[run.status]}>{t(`activities.status.${run.status}` as TextKey)}</Pill>}
        <span className="when" title={fmt.when(run.at)}>{fmt.when(run.at)}</span>
        <span className={`ac-run-line${run.status === 'error' ? ' is-error' : ''}`}>
          {run.status === 'error' && run.error ? run.error : runLine(run)}{run.note ? ` · ${run.note}` : ''}
        </span>
        <span className="who">
          {t(`activities.trigger.${run.trigger}` as TextKey)}
          {run.usedModel ? ` · ${t('activities.usedModel')}${run.model ? ` (${run.model})` : ''}` : ''}
        </span>
      </div>
      {items && items.length > 0 && (
        <ul className="ac-proposals" data-testid="ac-run-proposals" aria-label={t('activities.proposalsLabel')}>
          {items.map(item => (
            <li key={item.key} className="ac-proposal" data-testid="ac-proposal">
              <span className="ac-proposal-head">
                {item.from && <span className="ac-proposal-from">{item.from}</span>}
                <span className="ac-proposal-title">{item.title}</span>
              </span>
              <span className="ac-proposal-action">→ {item.action}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Detail panel of one activity: rule, plain-Italian filter, daily cap/cost, and the last 20 runs. */
function Detail({ a, onClose }: { a: ActivityView; onClose: () => void }) {
  const [runs, setRuns] = useState<ActivityRun[] | null>(null);
  const lastId = a.lastRun?.id ?? '';
  useEffect(() => {
    let alive = true;
    void activityHistory(a.id).then(r => { if (alive) setRuns(r); });
    return () => { alive = false; };
  }, [a.id, lastId]);
  const todayCost = a.todayCostUsd !== null && a.todayCostUsd > 0 ? formatCost(a.todayCostUsd) : t('activities.costNone');
  return (
    <section className="ac-detail" aria-label={t('activities.detailsTitle', { name: a.name })} data-testid="ac-detail">
      <div className="ac-detail-head">
        <h3>{t('activities.detailsTitle', { name: a.name })}</h3>
        <button type="button" className="bx-btn s" onClick={onClose} data-testid="ac-detail-close">{t('activities.close')}</button>
      </div>
      <dl className="ac-meta-grid">
        <div className="ac-meta-row">
          <dt>{t('activities.ruleLabel')}</dt>
          <dd className="ac-propose">{a.propose}</dd>
        </div>
        <div className="ac-meta-row">
          <dt>{t('activities.filterLabel')}</dt>
          <dd data-testid="ac-detail-filter">{describeFilter(a.filter)}</dd>
        </div>
      </dl>
      <div className="ac-detail-cap" data-testid="ac-detail-cap">
        {t('activities.capLabel', { n: a.todayTriage, cap: a.dailyCap, cost: todayCost })}
      </div>
      {runs === null ? <Loading lines={2} /> : runs.length === 0 ? <p className="ac-muted">{t('activities.noRuns')}</p> : <ul className="ac-runs">{runs.map(r => <RunRow key={r.id} run={r} />)}</ul>}
    </section>
  );
}

function Row({ a, paused, connector, open, onDetail, onEdit }: {
  a: ActivityView;
  paused: boolean;
  connector?: ActivityConnectorStatus;
  open: boolean;
  onDetail: () => void;
  onEdit: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const run = async () => { setBusy(true); try { await runActivity(a.id, a.name); } finally { setBusy(false); } };
  const last = a.lastRun;
  const connectorDown = connector?.ready === false;
  return (
    <div className={`ac-row${a.enabled ? ' on' : ''}`} data-testid="ac-row" data-activity={a.name}>
      <Switch on={a.enabled} label={t('activities.enable', { name: a.name })} onChange={on => void setActivityOn(a.id, on)} testId="ac-switch" />
      <SourceGlyph source={a.source} />
      <div className="ac-main">
        <div className="ac-name">
          <b>{a.name}</b>
          {a.running
            ? <Pill tone="blue">{t('activities.running')}</Pill>
            : <Pill tone={a.enabled ? 'good' : 'outline'}>{a.enabled ? t('activities.on') : t('activities.off')}</Pill>}
        </div>
        <div className="ac-sched" data-testid="ac-sched">
          {a.scheduleText}
          {a.enabled && !paused && a.nextAt !== null && !a.running ? ` · ${t('activities.next', { when: fmt.when(a.nextAt) })}` : ''}
        </div>
        <div className="ac-propose-preview" title={a.propose}>{a.propose}</div>
        <div className="ac-last" data-testid="ac-last">
          {last ? (
            <>
              <span>{t('activities.lastAt', { ago: fmt.ago(last.at, clockNow()) })}</span>
              {' · '}
              {last.baseline
                ? <span className="ac-last-baseline">{t('activities.baseline')}</span>
                : last.status === 'error' && last.error
                  ? <span className="ac-last-error">{last.error}</span>
                  : <span>{runLine(last)}</span>}
            </>
          ) : t('activities.lastNone')}
          {a.todayTriage > 0 && (
            <span>
              {' · '}
              {t('activities.today', { n: a.todayTriage, cap: a.dailyCap })}
              {a.todayCostUsd !== null && a.todayCostUsd > 0 ? ` (${formatCost(a.todayCostUsd)})` : ''}
            </span>
          )}
        </div>
        {connectorDown && (
          <div className="ac-warn" data-testid="ac-connector-warn">
            {t('activities.connectorMissing', { source: ACTIVITY_SOURCE_NAME[a.source], reason: connector.reason })}
          </div>
        )}
        {!connectorDown && a.usesModelToRead && (
          <div className="ac-warn" data-testid="ac-gmail-note">{t('activities.gmailNote')}</div>
        )}
      </div>
      <div className="ac-actions">
        {confirm ? (
          <>
            <span className="ac-confirm">{t('activities.removeConfirm', { name: a.name })}</span>
            <button type="button" className="bx-btn s danger" onClick={() => void removeActivity(a.id)} data-testid="ac-remove-yes">{t('activities.remove')}</button>
            <button type="button" className="bx-btn s" onClick={() => setConfirm(false)}>{t('common.cancel')}</button>
          </>
        ) : (
          <>
            <button type="button" className="bx-btn s" disabled={busy || a.running} onClick={() => void run()} data-testid="ac-run-now"><IconPlay /> {t('activities.runNow')}</button>
            <button type="button" className={`bx-btn s${open ? ' on' : ''}`} aria-expanded={open} onClick={onDetail} data-testid="ac-details">{t('activities.details')}</button>
            <button type="button" className="bx-btn s icon" aria-label={t('activities.editViaOrchestrator')} title={t('activities.editViaOrchestrator')} onClick={onEdit} data-testid="ac-edit"><IconEdit /></button>
            <button type="button" className="bx-btn s icon" aria-label={t('activities.remove')} title={t('activities.remove')} onClick={() => setConfirm(true)} data-testid="ac-remove"><IconTrash /></button>
          </>
        )}
      </div>
    </div>
  );
}

export function ActivitiesPage() {
  const state = useActivities(s => s);
  const bridge = useContext(DiscussContext);
  const [detail, setDetail] = useState<string | null>(null);

  const draftPrompt = (prompt: string) => {
    if (!bridge || !bridge.draftToOrchestrator(prompt, () => {})) {
      toast(t('activities.noOrchestrator'));
    }
  };

  if (!state) return <section className="ac-page" data-testid="activities-page"><Loading label={t('activities.loading')} lines={4} /></section>;
  return (
    <section className="ac-page" aria-label={t('activities.title')} data-testid="activities-page">
      <header className="ac-head">
        <div className="ac-head-copy">
          <h1>{t('activities.title')}</h1>
          <p className="ac-lead">{t('activities.lead')}</p>
        </div>
        <div className="ac-pause" data-testid="ac-pause">
          <Switch on={state.paused} label={t('activities.pause')} onChange={p => void setPaused(p)} testId="ac-pause-switch" />
          <span><b>{t('activities.pause')}</b><small>{state.paused ? t('activities.pauseOn') : t('activities.pauseOff')}</small></span>
        </div>
      </header>
      {state.activities.length === 0 ? (
        <Empty title={t('activities.title')}>
          <p className="ac-empty-text">{t('activities.empty')}</p>
          <button type="button" className="bx-btn primary" onClick={() => draftPrompt(newActivityPrompt())} data-testid="ac-new">
            <IconChat /> {t('activities.new')}
          </button>
        </Empty>
      ) : (
        <>
          <div className="ac-toolbar" data-testid="ac-toolbar">
            <button type="button" className="bx-btn primary" onClick={() => draftPrompt(newActivityPrompt())} data-testid="ac-new">
              <IconChat /> {t('activities.new')}
            </button>
          </div>
          <ul className="ac-list" data-testid="ac-list">
            {state.activities.map(a => (
              <li key={a.id} className="ac-item">
                <Row
                  a={a}
                  paused={state.paused}
                  connector={state.connectors?.[a.source]}
                  open={detail === a.id}
                  onDetail={() => setDetail(d => d === a.id ? null : a.id)}
                  onEdit={() => draftPrompt(editActivityPrompt(a))}
                />
                {detail === a.id && <Detail a={a} onClose={() => setDetail(null)} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
