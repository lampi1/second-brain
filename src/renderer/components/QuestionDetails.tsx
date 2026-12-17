// What «Dettagli ▾» opens on a question's short card in the Orchestrator (ADR 0376, mockup 4, owner 2026-11-29: «non so
// se si possono espandere per vedere più info»): why the chat asks, what it already did, what happens with Sì and with
// No (its brief, ADR 0150, else the options' own descriptions), and the question's visuals large: screenshots and a
// slide deck to browse (ADR 0382; the chat's last message is no longer repeated here). The parts are the pure
// detailsOf (exported for tests); the view loads the chat's items when they are not there yet.
// Used by OrchAskCard.tsx (QuestionCard) through QuestionsWindow.tsx.
import { useEffect, useState } from 'react';
import type { ChatItem, PendingRequest, UiBrief } from '@shared/contract';
import { bareLabel, isYesNo, yesNoOf } from '@shared/yes-no';
import { loadItems, useApp } from '../store/store';
import { t } from '../i18n';
import { QuestionVisuals } from './QuestionVisuals';
import { hasVisuals, questionVisuals } from '../lib/question-visuals';

export interface QuestionDetailParts { why: string | null; done: string[]; ifYes: string | null; ifNo: string | null }

/** The brief attached to this question (the last one), or null. */
export function briefOf(req: Pick<PendingRequest, 'id'>, items: readonly ChatItem[] | undefined): { brief: UiBrief; summary: string } | null {
  const art = (items ?? []).filter((i): i is Extract<ChatItem, { kind: 'artifact' }> => i.kind === 'artifact' && i.askId === req.id && i.ui.component === 'brief').pop();
  return art ? { brief: art.ui.props as UiBrief, summary: art.summary } : null;
}

/** The parts of a question's details (pure): its brief (the last one attached to it), else the options' descriptions. */
export function detailsOf(req: Pick<PendingRequest, 'id' | 'at' | 'questions'>, items: readonly ChatItem[] | undefined): QuestionDetailParts {
  const found = briefOf(req, items);
  const b = found?.brief ?? null;
  const q = req.questions?.[0];
  const yesNo = !!q && isYesNo(q);
  const opts = q?.options ?? [];
  const desc = (yes: boolean) => opts.find(o => yesNoOf(o.label) === (yes ? 'yes' : 'no') && o.description)?.description?.trim() || null;
  return {
    why: b?.why?.trim() || (found?.summary ? found.summary.trim() : null),
    done: b?.done?.filter(Boolean) ?? [],
    ifYes: yesNo ? (b?.ifYes?.trim() || desc(true)) : null,
    ifNo: yesNo ? (b?.ifNo?.trim() || desc(false)) : null,
  };
}

export function QuestionDetails({ req }: { req: PendingRequest }) {
  const items = useApp(s => s.items[req.chatId]);
  const closed = useApp(s => !!s.chats[req.chatId]?.closedAt);
  // one load per open: a failed one shows «no details» instead of loading forever
  const [tried, setTried] = useState(false);
  useEffect(() => { if (items === undefined && !closed && !tried) void loadItems(req.chatId).finally(() => setTried(true)); }, [items, closed, req.chatId, tried]);
  const d = detailsOf(req, items);
  const q = req.questions?.[0];
  const yesNo = !!q && isYesNo(q);
  const b = briefOf(req, items)?.brief;
  const optDescs = !yesNo
    ? (b?.options?.length
        ? b.options.map(o => ({ label: o.label, detail: o.detail }))
        : (q?.options ?? []).filter(o => o.description?.trim()).map(o => ({ label: bareLabel(o.label), detail: o.description!.trim() })))
    : [];
  const none = !d.why && !d.done.length && !d.ifYes && !d.ifNo && !optDescs.length && !hasVisuals(questionVisuals(req, items));
  return (
    <div className="oc-qmore" data-testid="orchestrator-ask-details">
      <QuestionVisuals req={req} size="l" testBase="orchestrator-ask-details-visuals" />
      {d.why && <><div className="oc-qk">{t('chat.questions.details.why')}</div><p>{d.why}</p></>}
      {d.done.length > 0 && <><div className="oc-qk">{t('chat.questions.details.done')}</div>{d.done.length === 1 ? <p>{d.done[0]}</p> : <ul>{d.done.map(x => <li key={x}>{x}</li>)}</ul>}</>}
      {(d.ifYes || d.ifNo || optDescs.length > 0) && <><div className="oc-qk">{t('chat.questions.details.then')}</div>
        {d.ifYes && <div className="oc-qopt"><b>{t('chat.questions.yes')}</b><span>{d.ifYes}</span></div>}
        {d.ifNo && <div className="oc-qopt"><b>{t('chat.questions.no')}</b><span>{d.ifNo}</span></div>}
        {optDescs.map((o, i) => <div key={`${o.label}-${i}`} className="oc-qopt oc-qopt-w"><b>{o.label}</b><span>{o.detail}</span></div>)}</>}
      {none && <p className="oc-qnone">{items === undefined && !tried && !closed ? t('chat.questions.details.loading') : t('chat.questions.details.none')}</p>}
    </div>
  );
}
