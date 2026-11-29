// What «Dettagli ▾» opens on a question's short card in the Orchestrator (ADR 0376, mockup 4, owner 2026-11-29: «non so
// se si possono espandere per vedere più info»): why the chat asks, what it already did, what happens with Sì and with
// No (its brief, ADR 0150, else the options' own descriptions), and the chat's last message before the question. The
// parts are the pure detailsOf (exported for tests); the view loads the chat's items when they are not there yet.
// Used by OrchAskCard.tsx (QuestionCard) through QuestionsWindow.tsx.
import { useEffect, useState } from 'react';
import type { ChatItem, PendingRequest, UiBrief } from '@shared/contract';
import { yesNoOf } from '@shared/yes-no';
import { loadItems, useApp } from '../store/store';
import { t } from '../i18n';

export interface QuestionDetailParts { why: string | null; done: string[]; ifYes: string | null; ifNo: string | null; last: string | null }

const LAST_MAX = 320;
const plain = (s: string): string => s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();

/** The parts of a question's details (pure): its brief (the last one attached to it), else the options' descriptions;
 *  the chat's last message before the question, cut to a few lines. */
export function detailsOf(req: Pick<PendingRequest, 'id' | 'at' | 'questions'>, items: readonly ChatItem[] | undefined): QuestionDetailParts {
  const list = items ?? [];
  const art = list.filter((i): i is Extract<ChatItem, { kind: 'artifact' }> => i.kind === 'artifact' && i.askId === req.id && i.ui.component === 'brief').pop();
  const b = art ? art.ui.props as UiBrief : null;
  const opts = req.questions?.[0]?.options ?? [];
  const desc = (yes: boolean) => opts.find(o => yesNoOf(o.label) === (yes ? 'yes' : 'no') && o.description)?.description?.trim() || null;
  const msg = list.filter(i => i.kind === 'assistant' && i.at <= req.at + 1000).pop();
  const text = msg?.kind === 'assistant' ? plain(msg.text) : '';
  return {
    why: b?.why?.trim() || (art?.summary ? art.summary.trim() : null),
    done: b?.done?.filter(Boolean) ?? [],
    ifYes: b?.ifYes?.trim() || desc(true),
    ifNo: b?.ifNo?.trim() || desc(false),
    last: text ? (text.length > LAST_MAX ? `${text.slice(0, LAST_MAX - 1)}…` : text) : null,
  };
}

export function QuestionDetails({ req }: { req: PendingRequest }) {
  const items = useApp(s => s.items[req.chatId]);
  const closed = useApp(s => !!s.chats[req.chatId]?.closedAt);
  // one load per open: a failed one shows «no details» instead of loading forever
  const [tried, setTried] = useState(false);
  useEffect(() => { if (items === undefined && !closed && !tried) void loadItems(req.chatId).finally(() => setTried(true)); }, [items, closed, req.chatId, tried]);
  const d = detailsOf(req, items);
  const none = !d.why && !d.done.length && !d.ifYes && !d.ifNo && !d.last;
  return (
    <div className="oc-qmore" data-testid="orchestrator-ask-details">
      {d.why && <><div className="oc-qk">{t('chat.questions.details.why')}</div><p>{d.why}</p></>}
      {d.done.length > 0 && <><div className="oc-qk">{t('chat.questions.details.done')}</div>{d.done.length === 1 ? <p>{d.done[0]}</p> : <ul>{d.done.map(x => <li key={x}>{x}</li>)}</ul>}</>}
      {(d.ifYes || d.ifNo) && <><div className="oc-qk">{t('chat.questions.details.then')}</div>
        {d.ifYes && <div className="oc-qopt"><b>{t('chat.questions.yes')}</b><span>{d.ifYes}</span></div>}
        {d.ifNo && <div className="oc-qopt"><b>{t('chat.questions.no')}</b><span>{d.ifNo}</span></div>}</>}
      {d.last && <><div className="oc-qk">{t('chat.questions.details.last')}</div><p className="oc-qlast">«{d.last}»</p></>}
      {none && <p className="oc-qnone">{items === undefined && !tried && !closed ? t('chat.questions.details.loading') : t('chat.questions.details.none')}</p>}
    </div>
  );
}
