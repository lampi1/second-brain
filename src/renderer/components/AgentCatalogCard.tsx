// Role card of the Agenti catalogue (AgentCatalogPage): on the front the role's little person at its vice, large, in the
// workshop (ADR 0313), playing it again and again and speaking at a click (ADR 0295, the vice ADR 0311, ADR 0312; a picture the
// user gave the role stays a portrait in its circle), its name only (what it is for, the engine and the model are on
// the back: the owner, 2026-11-15, «si ripetono troppe info»), a live status and four compact run metrics (the success
// rate among them: verified verdicts only, shared/success.ts, ADR 0186), each with a "?" giving the formula; no level
// and no origin label (ADR 0380). A click anywhere on the card flips it in 3D (#81) to the back: the role's
// instructions, the skills it loads at every launch, the marks of the engines its levels use (no model, no permissions,
// no version: owner 2026-11-24, ADR 0347), the run facts, its costs (median per run, per verified success, over how many
// runs: the only per-agent costs in the app since #125) and "Apri". A second click, or Esc, flips it back; the hidden
// face is inert, so keyboard and screen readers only reach the visible one. The front stays quiet (ADR 0287): the status
// only while it works or is on trial, the "?" marks only under the pointer or the focus. Under prefers-reduced-motion
// the faces fade instead of turning.
// Authoritative run metrics keep their sample sizes and unknown values: a missing value is shown as a dash with "Non
// disponibile" for screen readers and in its tooltip, never as zero. Styles: styles/agent-catalog.css (card) and
// styles/brain-model.css (flip).
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { completedRuns, type AgentMetrics, type AgentProfile } from '@shared/agents';
import { characterOf } from '@shared/characters';
import { MIN_SUCCESS_SAMPLE, enoughVerdicts } from '@shared/success';
import { characterTone } from '../lib/character-art';
import { locale, t } from '../i18n';
import { AgentAvatar } from './AgentAvatar';
import { AgentSprite } from './AgentSprite';
import { isSpriteId } from '../lib/agent-sprites';
import { useOwnPicture } from '../lib/agent-images';
import { cardPresets } from '@shared/model-presets';
import { levelEngines, levelsOf } from '@shared/model-levels';
import { HarnessMark } from './Icons';
import { HelpTip } from './HelpTip';
import { formatCost, minutes } from '../lib/format';
import { rolePurpose } from '../lib/role-text';
import { useApp } from '../store/store';
import { isBusy } from '../store/state';

/** How many open chats of this role are working right now (a turn running or starting), from the live chat list: «Al
 *  lavoro» says what is true now, never an open run whose chat waits, closed or went away (2026-10-22). */
export function useWorkingChats(agentId: string): number {
  return useApp(s => Object.values(s.chats).filter(c => c.agent?.id === agentId && !c.closedAt && isBusy(c)).length);
}

/** note: a short visible line under the value (the success under its sample: how many of the verdicts it needs) */
type Value = { text: string | null; samples?: string; note?: string };

function Metric({ label, full, value, unknown, help, testid }: { label: string; full: string; value: Value; unknown: string; help?: ReactNode; testid?: string }) {
  const tip = [full, value.text ?? unknown, value.samples].filter(Boolean).join(' · ');
  return <div title={tip} data-testid={testid}>
    <dt>{label}{help}</dt>
    <dd>{value.text ?? <><span aria-hidden="true">—</span><span className="sr-only">{unknown}</span></>}</dd>
    {value.note && <small className="catalog-stat-note" data-testid={testid ? `${testid}-note` : undefined}>{value.note}</small>}
  </div>;
}

/** The back's costs (#125): only numbers that exist. A missing one is a dash, and one line says why, once. */
function Costs({ id, metrics, wins, loaded }: { id: string; metrics: AgentMetrics['all'] | undefined; wins: number | null; loaded: boolean }) {
  const ended = metrics?.ended ?? 0, med = metrics?.costPerRun.median, total = metrics?.costPerRun.total ?? null;
  const known = med?.n ?? 0;
  const perWin = total !== null && known === ended && ended > 0 && wins ? total / wins : null;
  const why = !loaded || !ended ? null : !wins ? t('catalog.costsWhy.noWins') : perWin === null ? (known === ended ? t('catalog.costsWhy.noTotal') : t('catalog.costsWhy.partial', { n: known, total: ended })) : null;
  const dash = <><span aria-hidden="true">—</span><span className="sr-only">{t('catalog.unknown')}</span></>;
  return <section className="catalog-costs" aria-label={t('catalog.costs')} data-testid={`catalog-costs-${id}`}>
    <h4>{t('catalog.costs')}<HelpTip label={t('catalog.costs')} testid={`catalog-costs-help-${id}`}>{t('catalog.costsHelp')}</HelpTip>
      {loaded && ended > 0 && <small>{t('catalog.costsRuns', { n: ended })}</small>}</h4>
    {!loaded ? <p className="catalog-costs-note">{t('catalog.unknown')}</p> : !ended ? <p className="catalog-costs-note">{t('catalog.costsNone')}</p> : <>
      <dl className="catalog-costs-grid">
        <div data-testid={`catalog-cost-median-${id}`}><dt>{t('catalog.cost')}</dt><dd>{med?.value != null ? formatCost(med.value) : dash}
          {med?.value != null && known < ended && <small>{t('catalog.samples', { n: known, total: ended })}</small>}</dd></div>
        <div data-testid={`catalog-cost-win-${id}`}><dt>{t('catalog.costPerWin')}</dt><dd>{perWin !== null ? formatCost(perWin) : dash}
          {perWin !== null && <small>{t('agentsGrid.wins', { n: wins! })}</small>}</dd></div>
      </dl>
      {why && <p className="catalog-costs-note" data-testid={`catalog-costs-why-${id}`}>{why}</p>}
    </>}
  </section>;
}

const pct = (v: number) => new Intl.NumberFormat(locale(), { style: 'percent', maximumFractionDigits: 0 }).format(v);

export function AgentCatalogCard({ profile, metrics, loaded, engine: _engine, lastStart, onOpen, onSkill, index = 0 }: {
  profile: AgentProfile; metrics?: AgentMetrics; loaded: boolean; engine: string; lastStart: number | null; onOpen: () => void;
  index?: number;
  /** a skill chip on the back: go to that skill */ onSkill?: (name: string) => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const backId = useId();
  const front = useRef<HTMLButtonElement>(null), back = useRef<HTMLButtonElement>(null), moved = useRef(false);
  const flip = (on: boolean) => { moved.current = true; setFlipped(on); };
  // the focus follows the turn: the face that just became visible gets it (only after the user's own flip)
  useEffect(() => { if (moved.current) { moved.current = false; (flipped ? back : front).current?.focus({ preventScroll: true }); } }, [flipped]);
  useEffect(() => {
    if (!flipped) return;
    // capture, and stopped: Esc flips the card back instead of leaving the page (the app's global Esc)
    // an open picker on the back (a Select list) takes its own Esc first
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.ui-select-list[role="listbox"]')) { e.preventDefault(); e.stopImmediatePropagation(); flip(false); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [flipped]);
  const stats = metrics?.all, wins = loaded ? metrics?.standing?.wins ?? 0 : null;
  const ended = loaded ? completedRuns(metrics) : null;
  const unknown = t('catalog.unknown');
  const rate = stats?.successRate, cost = stats?.costPerRun.median, execTime = stats?.timeToDone.execution;
  const sample = (n: number) => loaded ? t('catalog.samples', { n, total: ended ?? 0 }) : unknown;
  const values: Record<'runs' | 'time' | 'success' | 'cost', Value> = {
    runs: { text: ended?.toLocaleString(locale()) ?? null },
    time: { text: execTime?.value != null ? minutes(execTime.value) : null, samples: sample(execTime?.n ?? 0) },
    // the one success definition (ADR 0186): verified verdicts only; under MIN_SUCCESS_SAMPLE the count, «troppo pochi»
    success: !loaded || !rate?.n || rate.value === null ? { text: null, samples: sample(rate?.n ?? 0) }
      : enoughVerdicts(rate) ? { text: pct(rate.value), samples: sample(rate.n) }
      : { text: null, samples: t('agentsGrid.successFew', { n: rate.n, min: MIN_SUCCESS_SAMPLE }), note: t('agentsGrid.successNote', { n: rate.n, min: MIN_SUCCESS_SAMPLE }) },
    cost: { text: cost?.value != null ? formatCost(cost.value) : null, samples: sample(cost?.n ?? 0) },
  };
  const trial = !!profile.trial;
  const busy = useWorkingChats(profile.id);
  const working = !trial && busy > 0;
  // the role's little person (ADR 0295), unless the user gave the role a picture of their own or it has none
  const ownPicture = useOwnPicture(profile.avatar);
  const person = !ownPicture && profile.avatar.kind === 'character' && isSpriteId(profile.avatar.value) ? profile.avatar.value : null;
  const state = trial ? 'trial' : working ? 'working' : 'active';
  const skills = profile.skills;
  const last = lastStart === null ? unknown : new Date(lastStart).toLocaleString(locale());
  const prompt = profile.instructions.trim();
  const engines = levelEngines(levelsOf(profile, cardPresets(profile, null)));
  const purpose = rolePurpose(profile.id, profile.purpose);
  const isOrch = profile.id === 'orchestrator';
  return <article className={`catalog-card bm-flip${isOrch ? ' is-orchestrator' : ''}`} data-testid={`catalog-card-${profile.id}`} data-state={state} data-flipped={flipped}
    style={{ '--row-index': Math.min(index, 8), '--tone': characterTone(characterOf(profile.id)) } as CSSProperties}>
    <div className="bm-flip-inner">
      <div className="bm-face bm-face-front" inert={flipped} aria-hidden={flipped || undefined} data-testid={`catalog-front-${profile.id}`}>
        {state !== 'active' && <div className="catalog-front-top">
          <span className="catalog-badge" data-state={state}>
            <i aria-hidden="true" />{trial ? t('studio.trial') : t('agentsGrid.workingCount', { n: busy })}</span>
        </div>}
        <header className="catalog-hero">
          <span className="catalog-hero-avatar" data-person={person ? true : undefined}>
            {person ? <AgentSprite id={person} state="idle" restless talk height={128} label={t('product.avatar', { name: profile.name })} tip={t('sprite.tip')} />
              : <AgentAvatar avatar={profile.avatar} name={profile.name} size={104} />}</span>
          <div className="catalog-hero-info">
            <div className="catalog-hero-title">
              <h3><button ref={front} type="button" onClick={() => flip(true)} aria-expanded={flipped} aria-controls={backId} aria-describedby={`${backId}-f`} data-testid={`catalog-flip-${profile.id}`}>{profile.name}</button></h3>
              <span className="catalog-front-engines" aria-label={t('rolePage.engines')}>
                {engines.map(h => <HarnessMark key={h} harness={h} size={14} />)}
              </span>
            </div>
            {purpose && <p className="catalog-purpose">{purpose}</p>}
          </div>
          <span id={`${backId}-f`} className="sr-only">{t('bm.card.flip', { name: profile.name })}</span>
        </header>
        <dl className="catalog-stats">
          <Metric label={t('agentsGrid.runs')} full={t('catalog.runs')} value={values.runs} unknown={unknown} />
          <Metric label={t('agentsGrid.medianTime')} full={t('agentsGrid.medianTimeFull')} value={values.time} unknown={unknown} />
          <Metric label={t('agentsGrid.success')} full={t('catalog.success')} value={values.success} unknown={unknown} testid={`catalog-success-${profile.id}`}
            help={<HelpTip label={t('catalog.success')} testid={`catalog-success-help-${profile.id}`}>{t('agentsGrid.successHelp', { min: MIN_SUCCESS_SAMPLE })}</HelpTip>} />
          <Metric label={t('agentsGrid.cost')} full={t('catalog.cost')} value={values.cost} unknown={unknown}
            help={<HelpTip label={t('catalog.cost')} testid={`catalog-cost-help-${profile.id}`}>{t('agentsGrid.costHelp')}</HelpTip>} />
        </dl>
      </div>
      <div className="bm-face bm-face-back" id={backId} inert={!flipped} aria-hidden={!flipped || undefined} data-testid={`catalog-back-${profile.id}`}>
        <header className="bm-back-head">
          <span className="catalog-avatar"><AgentAvatar avatar={profile.avatar} name={profile.name} size={34} /></span>
          <h3><button ref={back} type="button" onClick={() => flip(false)} aria-describedby={`${backId}-b`} data-testid={`catalog-unflip-${profile.id}`}>{profile.name}</button></h3>
          <span id={`${backId}-b`} className="sr-only">{t('bm.card.flipBack', { name: profile.name })}</span>
        </header>
        <section className="catalog-prompt" aria-label={t('agentDetail.prompt')}>
          <h4>{t('agentDetail.prompt')}{prompt && <small>{t('agentDetail.promptSize', { n: prompt.length })}</small>}</h4>
          {prompt ? <pre tabIndex={0} data-testid={`catalog-prompt-${profile.id}`}>{prompt}</pre> : <p>{t('agentDetail.promptEmpty')}</p>}
        </section>
        <section className="bm-back-skills" aria-label={t('bm.card.skills')} data-testid={`catalog-skills-${profile.id}`}>
          <h4>{t('bm.card.skills')}</h4>
          {skills.length ? <div className="bm-chips">{skills.map(s => onSkill
            ? <button key={s} type="button" className="bm-chip" onClick={() => onSkill(s)}>{s}</button>
            : <span key={s} className="bm-chip">{s}</span>)}</div>
            : <p>{t('bm.card.noSkills')}</p>}
        </section>
        <dl>
          {/* no model here (owner, 2026-11-24, ADR 0347): a role has several, on several engines; only their marks */}
          <div><dt>{t('rolePage.engines')}</dt><dd className="catalog-engines" data-testid={`catalog-engine-${profile.id}`}>{engines.map(h => <HarnessMark key={h} harness={h} size={16} />)}</dd></div>
          <div><dt>{t('catalog.last')}</dt><dd>{last}</dd></div>
        </dl>
        <Costs id={profile.id} metrics={stats} wins={wins} loaded={loaded} />
        <footer className="bm-back-foot">
          <span className="bm-flip-hint" aria-hidden="true">{t('bm.card.back')}</span>
          <button type="button" className="btn btn-ghost btn-s" onClick={onOpen} data-testid={`catalog-open-${profile.id}`}>{t('agentsGrid.openProfile')}</button>
        </footer>
      </div>
    </div>
  </article>;
}
