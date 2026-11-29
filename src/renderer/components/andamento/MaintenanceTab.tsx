// Andamento → Manutenzione (ADR 0379; owner, 2026-11-29: «quello che deve fare è proporre nuove skill o modificarne di
// vecchie in base all'utilizzo, lettura delle chat per capire se l'utente chiede spesso la stessa cosa»). Three blocks:
// the hero (the last maintenance, its cost and the skills it made; «Avvia manutenzione» or, while it works, what it
// spent and «Ferma»), «Richieste che ripeti» (the user's own messages grouped by shared words at zero tokens,
// brainmodel/repeats.ts, each with examples and the skill that covers it or «nessuna skill»), and «Cosa ha cambiato»:
// every change the maintenance made in the last 30 days (skills first of all), a skill with its uses since, each with
// «Annulla» (the change log's rollback): the one place where the maintenance's work is taken back.
// Under them, how many cards still wait (a skill to forget, a log bug) with a link to Proposte. Data:
// 'maintenance:overview' and 'maintenance:status' (store/maintenance.ts). Rendered by AndamentoPage.tsx; styles:
// styles/andamento.css (mt-*).
import { useState } from 'react';
import { RESEARCH_CAP_USD, type MaintenanceChange, type RepeatGroup } from '@shared/maintenance-research';
import { go } from '../../actions';
import { fmt } from '../../brain/lib/format';
import { t } from '../../i18n';
import { rollbackChange, useBrainModel } from '../../store/brain-model';
import { runMaintenanceNow, stopMaintenance, useMaintenance, useMaintenanceOverview } from '../../store/maintenance';
import { toast } from '../../store/ui';
import { IconSparkle } from '../Icons';

const usd = (n: number) => `${n.toFixed(2)} $`;
/** the local day (not UTC's) as fmt.day reads it */
const day = (ms: number) => { const d = new Date(ms); return fmt.day(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); };
/** a research ends within two hours of its start (research.ts RESEARCH_MAX_MS): its skills are the ones made then */
const RESEARCH_SPAN = 2 * 60 * 60_000;

function Hero({ changes }: { changes: readonly MaintenanceChange[] }) {
  const { state } = useBrainModel(true);
  const { status } = useMaintenance();
  const running = !!status?.running, research = status?.research ?? null, last = status?.last ?? null;
  const made = last ? changes.filter(c => c.kind === 'skill' && c.action !== 'remove' && c.at <= last.at && c.at >= last.at - RESEARCH_SPAN).length : 0;
  const start = async () => { const err = await runMaintenanceNow(); if (err) toast(err, 'err'); };
  return <section className="mt-hero" data-testid="mt-hero" data-state={running ? 'running' : 'idle'}>
    <div className="mt-hero-text">
      <h2>{running ? t('mt.running') : last ? t('mt.last', { at: fmt.when(last.at), cost: usd(last.costUsd), n: made }) : t('mt.never')}</h2>
      <p>{running ? research ? t('mt.live', { cost: usd(research.costUsd), cap: usd(research.capUsd), n: research.proposals }) : t('mt.cleanup') : t('mt.lead', { cap: usd(RESEARCH_CAP_USD) })}</p>
    </div>
    {running
      ? research && <button type="button" className="btn btn-ghost btn-m" onClick={() => void stopMaintenance()} data-testid="mt-stop">{t('mt.stop')}</button>
      : <button type="button" className="btn btn-primary btn-m mt-start" disabled={!state?.root} title={state?.root ? undefined : t('mt.noBrain')}
        onClick={() => void start()} data-testid="mt-start"><IconSparkle size={15} />{t('mt.start')}</button>}
  </section>;
}

function Repeat({ g }: { g: RepeatGroup }) {
  const others = g.examples.slice(0, 2);
  return <li className="mt-row" data-testid="mt-repeat">
    <div className="mt-row-main">
      <b className="mt-quote">«{g.label}»</b>
      <span className="mt-meta">{t('mt.repeatMeta', { n: g.count, chats: g.chats, day: day(g.last) })}</span>
      {others.length > 0 && <ul className="mt-examples" aria-label={t('mt.examples')}>
        {others.map((e, i) => <li key={i}>«{e.text}» <span className="mt-meta">· {e.chatTitle}, {day(e.at)}</span></li>)}
      </ul>}
    </div>
    <span className={`mt-chip ${g.skill ? 'ok' : 'warn'}`} data-testid="mt-repeat-skill">{g.skill ? t('mt.skill', { name: g.skill }) : t('mt.noSkill')}</span>
  </li>;
}

function ChangeRow({ s }: { s: MaintenanceChange }) {
  const [busy, setBusy] = useState(false);
  const undo = async () => {
    setBusy(true);
    const err = await rollbackChange(s.changeId);
    setBusy(false);
    toast(err ?? t('mt.undoneToast'), err ? 'err' : 'ok');
  };
  // the change log's summary is «Nuova skill «x»: <what it does>»: the part after the name says what it is
  const what = s.summary.includes(': ') ? s.summary.slice(s.summary.indexOf(': ') + 2) : s.summary;
  const tag = s.action === 'create' ? 'create' : s.action === 'remove' ? 'remove' : 'update';
  return <li className={`mt-row${s.rolledBackAt ? ' gone' : ''}`} data-testid="mt-change">
    <div className="mt-row-main">
      <span className="mt-change-head"><span className={`mt-tag ${tag}`}>{t(`mt.tag.${tag}`)}</span>{s.kind !== 'skill' && <span className="mt-kind">{t(`bm.kind.${s.kind}`)}</span>}<b>{s.name}</b></span>
      <span className="mt-meta">{what} · {day(s.at)}</span>
    </div>
    <span className="mt-row-side">
      {s.uses !== null && !s.rolledBackAt && <span className={`mt-chip ${s.uses ? 'ok' : ''}`} data-testid="mt-change-uses">{s.uses ? t('mt.used', { n: s.uses }) : t('mt.unused')}</span>}
      {s.rolledBackAt ? <span className="mt-meta">{t('mt.undone')}</span>
        : s.canRollback && <button type="button" className="btn btn-ghost btn-s" disabled={busy} onClick={() => void undo()} data-testid="mt-change-undo">{t('mt.undo')}</button>}
    </span>
  </li>;
}

export function MaintenanceTab() {
  const { data, error } = useMaintenanceOverview();
  return <div className="mt-tab" data-testid="mt-tab">
    <Hero changes={data?.changes ?? []} />
    {error && !data && <p className="bx-warnline" role="note">{t('mt.error')}: {error}</p>}
    <section className="mt-block" data-testid="mt-repeats" aria-labelledby="mt-repeats-h">
      <header><h2 id="mt-repeats-h">{t('mt.repeats')}</h2><span className="mt-note">{t('mt.repeatsNote', { n: data?.repeats.length ?? 0 })}</span></header>
      <p className="mt-lead">{t('mt.repeatsLead')}</p>
      {data && (data.repeats.length
        ? <ul className="mt-list">{data.repeats.map((g, i) => <Repeat key={i} g={g} />)}</ul>
        : <p className="mt-empty">{t('mt.repeatsEmpty')}</p>)}
    </section>
    <section className="mt-block" data-testid="mt-changes" aria-labelledby="mt-changes-h">
      <header><h2 id="mt-changes-h">{t('mt.changes')}</h2><span className="mt-note">{t('mt.changesNote')}</span></header>
      {data && (data.changes.length
        ? <ul className="mt-list">{data.changes.map(c => <ChangeRow key={c.changeId} s={c} />)}</ul>
        : <p className="mt-empty">{t('mt.changesEmpty')}</p>)}
    </section>
    {data && data.waiting > 0 && <p className="mt-waiting" data-testid="mt-waiting">{t('mt.waiting', { n: data.waiting })} ·{' '}
      <button type="button" className="bx-go" onClick={() => go({ page: 'memoria', arg: 'proposte' })}>{t('mt.openProposals')}</button></p>}
  </div>;
}
