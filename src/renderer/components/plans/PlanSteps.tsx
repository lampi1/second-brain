// The steps of a plan (ADR 0359), turn by turn: compact 2-line rows by default with role, state, resolved
// model/effort pill (interactive ModelPicker on todo steps via plans:change), and collapsed disclosure for optional
// detail, touches, proof and chats. Used by PlanView.tsx; tested in test/unit/plans/step-words.test.ts.
import { useRef, useState } from 'react';
import type { Harness } from '@shared/contract';
import type { PlanFull, PlanStepView } from '@shared/plan';
import { openChatRef } from '../../actions';
import { t } from '../../i18n';
import { ago, prettyModel } from '../../lib/format';
import { chatsOf, minutesText, resolveStepRouting, startsText, stateWords, STEP_TONE, turnLabel, turnsOf, whoOf, type StepModelResolved } from '../../lib/plans';
import { useAgents } from '../../store/agents';
import { useApp } from '../../store/store';
import { HarnessMark, IconChat } from '../Icons';
import { ModelPicker } from '../ModelPicker';
import { LiveChip, Stale } from './LiveBits';

function ChatButtons({ s }: { s: PlanStepView }) {
  const titles = useApp(st => st.chats);
  return <>{chatsOf(s).map(id => <button key={id} type="button" className="pl-boxchat" onClick={() => openChatRef(id)} title={titles[id]?.title ?? id} data-testid={`pl-step-chat-${s.n}-${id}`}><IconChat size={11} /><span>{titles[id]?.title ?? id}</span></button>)}</>;
}

export function StepRow({ planId, s, now, canEdit, resolved, excludedEngines }: {
  planId: string; s: PlanStepView; now: number; canEdit: boolean; resolved: StepModelResolved | null; excludedEngines?: readonly Harness[];
}) {
  const [more, setMore] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const modelAnchor = useRef<HTMLButtonElement>(null);
  const chats = chatsOf(s);
  const editable = canEdit && s.canEditRouting;
  const hasExtra = !!(s.detail || s.proof || chats.length > 0 || s.opens.length > 0 || s.touches.length > 0);
  const modelText = resolved ? `${prettyModel(resolved.model, resolved.engine)}${resolved.effort ? ` · ${resolved.effort}` : ''}` : null;
  const waits = startsText(s);

  return <li className="pl-step" data-s={STEP_TONE[s.state]} data-drop={s.drop ? '' : undefined} data-added={s.added ? '' : undefined} data-testid={`pl-step-${s.n}`}>
    <i className="pl-step-n" aria-hidden="true">{s.n}</i>
    <div className="pl-step-body">
      <div className="pl-step-row1">
        <b className="pl-step-title">{s.title}</b>
        <span className="pl-step-state" data-s={STEP_TONE[s.state]} data-testid={`pl-step-state-${s.n}`}>{stateWords(s, now)}</span>
        {s.added && <em data-k="new">{t('plans.step.new')}</em>}
        {s.drop && <em data-k="drop">{t('plans.step.drop')}</em>}
        {s.live && <LiveChip live={s.live} testid={`pl-step-live-${s.n}`} />}
      </div>
      <div className="pl-step-row2">
        <p className="pl-step-meta">
          {whoOf(s) && <span data-testid={`pl-step-who-${s.n}`}>{whoOf(s)}</span>}
          {resolved && modelText && (editable ? <>
            <button ref={modelAnchor} type="button" className="pl-step-model is-editable" aria-haspopup="dialog" aria-expanded={pickerOpen}
              data-overridden={resolved.overridden ? '' : undefined} title={t('plans.step.modelTip')}
              onClick={() => setPickerOpen(v => !v)} data-testid={`pl-step-model-${s.n}`}>
              <HarnessMark harness={resolved.engine} size={11} /><span>{modelText}</span><span className="pl-step-caret" aria-hidden="true">▾</span>
            </button>
            <ModelPicker scope={{ kind: 'planStep', planId, stepId: s.id, stepTitle: s.title, resolved, ...(excludedEngines?.length ? { excludedEngines } : {}) }} anchor={modelAnchor} open={pickerOpen} onClose={() => setPickerOpen(false)} testid={`pl-step-model-picker-${s.n}`} />
          </> : <span className="pl-step-model" data-overridden={resolved.overridden ? '' : undefined} title={t('plans.step.modelLockedTip')} data-testid={`pl-step-model-${s.n}`}>
            <HarnessMark harness={resolved.engine} size={11} /><span>{modelText}</span>
          </span>)}
          {waits && <span data-testid={`pl-step-waits-${s.n}`}>{waits}</span>}
          {s.minutes && <span>{minutesText(s.minutes)}</span>}
          {s.endedAt && <span>{ago(s.endedAt, now)}</span>}
          <Stale live={s.live} now={now} testid={`pl-step-stale-${s.n}`} />
        </p>
        {hasExtra && <button type="button" className="pl-step-more" aria-expanded={more} onClick={() => setMore(v => !v)} data-testid={`pl-step-more-${s.n}`}>
          <span>{s.proof ? t('plans.step.proof') : t('plans.step.details')}{chats.length > 0 ? ` · ${chats.length}` : ''}</span>
          <span aria-hidden="true">{more ? '▴' : '▾'}</span>
        </button>}
      </div>
      {hasExtra && more && <div className="pl-step-extra" data-testid={`pl-step-extra-${s.n}`}>
        {s.detail && <p className="pl-step-detail">{s.detail}</p>}
        {s.opens.length > 0 && <p className="pl-step-detail">{t('plans.step.opens', { list: s.opens.join(', ') })}</p>}
        {s.touches.length > 0 && <p className="pl-step-detail">{t('plans.step.touches')}: {s.touches.join(', ')}</p>}
        {s.proof && <p className="pl-step-proof" data-testid={`pl-step-proof-${s.n}`}><b>{t('plans.step.proof')}:</b> {s.proof.text}</p>}
        {chats.length > 0 && <div className="pl-step-chats"><ChatButtons s={s} /></div>}
      </div>}
    </div>
  </li>;
}

/** The steps in turns; edits to step content happen via the Orchestrator conversation, while per-step routing on todo steps edits directly. */
export function PlanSteps({ view, now, canEdit = true }: { view: PlanFull; now: number; canEdit?: boolean }) {
  const { turns, dropped } = turnsOf(view.steps);
  const { catalog } = useAgents();
  const profiles = catalog?.profiles ?? [];
  const models = catalog?.models;
  const excludedEngines = view.excludedEngines;
  if (!view.steps.length) return <p className="pl-muted" data-testid="pl-steps-empty">{t('plans.noPlan')}</p>;
  return <div className="pl-steps" data-testid="pl-steps" aria-label={t('plans.steps.label')}>
    {turns.map(g => <section key={g.turn} className="pl-turn2" data-together={g.together ? '' : undefined} data-testid={`pl-turn-${g.turn}`}>
      <h4>{turnLabel(g)}</h4>
      <ol>{g.steps.map(s => <StepRow key={s.id} planId={view.record.id} s={s} now={now} canEdit={canEdit} resolved={resolveStepRouting(s, profiles, models)} excludedEngines={excludedEngines} />)}</ol>
    </section>)}
    {dropped.length > 0 && <section className="pl-turn2" data-drop="" data-testid="pl-dropped">
      <h4>{t('plans.step.dropped')}</h4>
      <ol>{dropped.map(s => <StepRow key={s.id} planId={view.record.id} s={s} now={now} canEdit={false} resolved={resolveStepRouting(s, profiles, models)} excludedEngines={excludedEngines} />)}</ol>
    </section>}
  </div>;
}
