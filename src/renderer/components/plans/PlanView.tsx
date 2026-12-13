// One plan, whole (ADR 0359): head with title, state chip, live status and version switcher; progress bar banner;
// clean read-only goal/why/constraints/links summary; action buttons; and tabs Passi, Dubbi e decisioni, Storico, Chat.
// Plan/word edits go through Orchestrator conversation; todo step routing can be adjusted directly per step in PlanSteps.
import { useEffect, useRef, useState } from 'react';
import { type PlanInfo, type PlanFull as View } from '@shared/plan';
import { openChatRef } from '../../actions';
import { t } from '../../i18n';
import { useNow } from '../../lib/clock';
import { ago } from '../../lib/format';
import { errText } from '../../lib/ipc-error';
import { buttonsOf, earlier, HELD_ACTIONS, heldBy, planTimeLabel, type PlanButton } from '../../lib/plans';
import { useApp } from '../../store/store';
import { toast } from '../../store/ui';
import { IconArrowLeft, IconChat } from '../Icons';
import { Select } from '../Select';
import { LiveLine, whyOf } from './LiveBits';
import { actionLabel, ProgressBar, StateChip, usePlanAction } from './PlanBits';
import { PlanDoubts } from './PlanDoubts';
import { PlanSteps } from './PlanSteps';
import './plans.css';

/** The plan at a version (null = now), read again at every change. undefined = not read yet, null = not there. */
function useView(id: string, version: number | null): View | null | undefined {
  const [view, setView] = useState<{ version: number | null; v: View | null }>();
  useEffect(() => {
    let live = true, turn = 0;
    const read = () => {
      const mine = ++turn;
      window.sb.invoke('plans:view', { id, ...(version === null ? {} : { version }) }).then(
        v => { if (live && mine === turn) setView({ version, v }); },
        (e: unknown) => { if (live && mine === turn) toast(t('plans.failed', { why: errText(e) }), 'err'); });
    };
    read();
    const off = window.sb.on('plans:changed', read);
    return () => { live = false; off(); };
  }, [id, version]);
  return view?.v;
}

/** The line under the buttons: what pressing them means, in the state the plan is in. */
export function noteOf(i: PlanInfo): string | null {
  if (i.deleted) return null;
  if (i.state === 'toApprove') return t(i.replanned ? 'plans.note.replanned' : 'plans.note.toApprove');
  if (i.state === 'planned') return t('plans.note.planned');
  if (i.state === 'stopped' && i.stopped) return whyOf(i);
  if (i.planning) return t(i.state === 'running' ? 'plans.note.replanning' : 'plans.note.planning');
  return i.state === 'idea' ? t('plans.note.idea') : null;
}

/** The buttons of a plan: only what PlanInfo.can allows. An open doubt holds approval and start with the reason shown. */
export function PlanButtons({ info }: { info: PlanInfo }) {
  const { busy, run } = usePlanAction();
  const [sure, setSure] = useState(false);
  const buttons = buttonsOf(info), held = heldBy(info);
  const off = (a: PlanButton) => !!held && HELD_ACTIONS.includes(a);
  if (!buttons.length) return null;
  return <>
    {held && <p className="pl-held" role="status" id={`pl-held-${info.id}`} data-testid="pl-held">{t('plans.doubt.blocks', { n: held.n, text: held.first })}</p>}
    <div className="pl-actions" data-testid="pl-actions">
      {buttons.map((a, i) => <button key={a} type="button" className={`btn btn-s ${i === 0 && ['approve', 'start', 'resume', 'restore'].includes(a) ? 'btn-primary' : a === 'archive' || a === 'delete' ? 'btn-subtle' : 'btn-ghost'}`} disabled={busy || off(a)}
        {...(off(a) ? { 'aria-describedby': `pl-held-${info.id}` } : {})} onClick={() => void run(info, a)} data-testid={`pl-do-${a}`}>{actionLabel(a, info.state)}</button>)}
      {info.deleted && (sure
        ? <button type="button" className="btn btn-s pl-danger" onClick={() => { void window.sb.invoke('plans:forget', { id: info.id }).catch((e: unknown) => toast(errText(e), 'err')); }} data-testid="pl-forget-yes">{t('plans.forget.yes')}</button>
        : <button type="button" className="btn btn-ghost btn-s" onClick={() => setSure(true)} data-testid="pl-forget">{t('plans.do.forget')}</button>)}
    </div>
    {info.can.includes('resume') && <p className="pl-muted" data-testid="pl-resume-note">{t('plans.note.resume')}</p>}
  </>;
}

type Tab = 'steps' | 'doubts' | 'history' | 'chats';
const TABS: readonly Tab[] = ['steps', 'doubts', 'history', 'chats'];

/** Read-only summary of goal, why, constraints and links above the tabs. */
function Words({ view }: { view: View }) {
  const { record: m } = view;
  const hasAny = !!(m.goal || m.why || m.constraints.length || m.links.length || m.from?.length);
  if (!hasAny) return null;
  return <div className="pl-words" data-testid="pl-words">
    {m.goal && <div className="pl-field"><h4>{t('plans.goal')}</h4><p data-testid="pl-goal">{m.goal}</p></div>}
    {m.why && <div className="pl-field"><h4>{t('plans.why')}</h4><p data-testid="pl-why">{m.why}</p></div>}
    {m.constraints.length > 0 && <div className="pl-field"><h4>{t('plans.constraints')}</h4>
      <ul className="pl-list">{m.constraints.map((c, i) => <li key={`${c}-${i}`}>{c}</li>)}</ul></div>}
    {m.links.length > 0 && <div className="pl-field"><h4>{t('plans.links')}</h4>
      <ul className="pl-list">{m.links.map((l, i) => <li key={`${l.ref}-${i}`}><code>{l.ref}</code>{l.label ? ` · ${l.label}` : ''}</li>)}</ul></div>}
    {m.from && m.from.length > 0 && <p className="pl-muted" data-testid="pl-from">{t('plans.from')}: {m.from.join(', ')}</p>}
  </div>;
}

export function PlanView({ id, onBack }: { id: string; onBack: () => void }) {
  const [version, setVersion] = useState<number | null>(null), [tab, setTab] = useState<Tab>('steps');
  const view = useView(id, version), now = useNow(15_000);
  const owner = view?.info.ownerChatId, chat = useApp(s => (owner ? s.chats[owner]?.title : undefined));
  const { run } = usePlanAction();
  const first = useRef(true), said = useRef(false);
  const unseen = version === null && !!view?.info.can.includes('seen');
  const see = () => { if (!view || said.current) return; said.current = true; void run(view.info, 'seen').then(ok => { if (!ok) said.current = false; }); };
  useEffect(() => { if (!view) return; if (first.current && unseen) see(); first.current = false; });
  const back = <button type="button" className="btn btn-ghost btn-s" onClick={onBack} data-testid="pl-back"><IconArrowLeft size={13} />{t('plans.back')}</button>;
  if (!view) return <section className="pl" data-testid="pl-view"><div className="pl-head">{back}</div><div className="pl-empty">{view === null ? t('plans.gone') : t('plans.loading')}</div></section>;
  const { info, history } = view, note = version === null ? noteOf(info) : null;
  const live = () => { if (unseen) see(); };
  const canEdit = version === null && !info.deleted;

  return <section className="pl" data-testid="pl-view" data-state={info.state} onPointerDownCapture={live} onKeyDownCapture={live}>
    <div className="pl-head">
      {back}
      <h2 data-testid="pl-title">{info.title}</h2>
      <StateChip info={info} />
      {info.project && <span className="pl-project" title={t('plans.project')}>{info.project}</span>}
      {version === null && <LiveLine live={info.live} id="plan" now={now} />}
      <span className="sp" />
      {owner && chat !== undefined && <button type="button" className="btn btn-ghost btn-s" onClick={() => openChatRef(owner)} title={chat} data-testid="pl-open-chat"><IconChat size={13} />{t('plans.openChat')}</button>}
      {history.length > 1 && <Select value={version === null ? '' : String(version)} onChange={e => setVersion(e.target.value ? Number(e.target.value) : null)} aria-label={t('plans.version')} data-testid="pl-version">
        <option value="">{t('plans.version.now')}</option>
        {earlier(history).map(h => <option key={h.version} value={String(h.version)}>{t('plans.version.item', { n: h.version, at: ago(h.at, now), what: h.summary })}</option>)}
      </Select>}
    </div>
    {info.steps > 0 && <div className="pl-bigbar" data-testid="pl-bigbar"><ProgressBar info={info} testid="pl-progress" />
      {info.next && <span data-testid="pl-next">{t('plans.next', { title: info.next.title })}</span>}
      {info.ready > 1 && <span className="pl-ready">{t('plans.ready', { n: info.ready })}</span>}
      {info.time && <span className="pl-time" data-testid="pl-time">{planTimeLabel(info.time)}</span>}</div>}
    {version !== null && <div className="pl-old" role="status" data-testid="pl-old">{t('plans.old', { n: view.record.version })} <button type="button" className="btn btn-ghost btn-s" onClick={() => setVersion(null)} data-testid="pl-old-back">{t('plans.old.back')}</button></div>}
    {version === null && <div className="pl-do" data-s={info.state}>{note && <p data-testid="pl-note">{note}</p>}<PlanButtons key={info.id} info={info} /></div>}
    <Words view={view} />
    <div className="pl-tabs" role="tablist" aria-label={t('plans.tab.label')}>
      {TABS.map(k => <button key={k} type="button" role="tab" aria-selected={tab === k} className="pl-tab" data-on={tab === k ? '' : undefined} onClick={() => setTab(k)} data-testid={`pl-tab-${k}`}>{t(`plans.tab.${k}`)}</button>)}
    </div>
    {tab === 'steps' && <PlanSteps view={view} now={now} canEdit={canEdit} />}
    {tab === 'doubts' && <Decisions view={view} now={now} />}
    {tab === 'history' && <History view={view} now={now} onPick={v => setVersion(v)} />}
    {tab === 'chats' && <Chats view={view} />}
  </section>;
}

function Decisions({ view, now }: { view: View; now: number }) {
  const known = view.record.plan?.clarified ?? [];
  if (!(view.record.plan?.doubts?.length || view.questions.length || known.length)) return <p className="pl-muted" data-testid="pl-decisions-empty">{t('plans.decisions.empty')}</p>;
  return <div data-testid="pl-decisions">
    <PlanDoubts view={view} now={now} />
    {known.length > 0 && <section className="pl-doubts"><h4>{t('plans.answers')}</h4><ul className="pl-list">{known.map((c, i) => <li key={i}><b>{c.q}</b> · {c.a}</li>)}</ul></section>}
  </div>;
}

function History({ view, now, onPick }: { view: View; now: number; onPick: (v: number) => void }) {
  const list = earlier(view.history);
  if (!list.length) return <p className="pl-muted" data-testid="pl-history-empty">{t('plans.history.empty')}</p>;
  return <ol className="pl-history" data-testid="pl-history">{[...view.history].sort((a, b) => b.version - a.version).map(h => <li key={h.version}>
    <button type="button" className="pl-row-main" onClick={() => onPick(h.version)} data-testid={`pl-history-${h.version}`}><b>{h.version === view.record.version ? t('plans.version.now') : `v${h.version}`}</b> <span>{h.summary}</span> <small>{ago(h.at, now)} · {h.by}</small></button></li>)}</ol>;
}

function Chats({ view }: { view: View }) {
  const titles = useApp(s => s.chats);
  const rows = [...(view.record.owner ? [{ id: view.record.owner.chatId, n: 0 }] : []), ...view.steps.flatMap(s => s.chatIds.map(id => ({ id, n: s.n })))];
  const seen = new Set<string>(), list = rows.filter(r => !seen.has(r.id) && !!seen.add(r.id));
  if (!list.length) return <p className="pl-muted" data-testid="pl-chats-empty">{t('plans.chats.none')}</p>;
  return <ul className="pl-list" data-testid="pl-chats">{list.map(r => <li key={r.id}><button type="button" className="pl-boxchat" onClick={() => openChatRef(r.id)} data-testid={`pl-chats-${r.id}`}><IconChat size={11} /><span>{titles[r.id]?.title ?? r.id}</span></button>{r.n > 0 && <small> · {t('plans.chats.step', { n: r.n })}</small>}</li>)}</ul>;
}
