// The Orchestrator's topic tabs (ADR 0369, 0375; owner 2026-11-29): one row of tabs, the most recent first, that scrolls
// sideways with the mouse wheel and fades at the edge with more to see, and a fixed «Argomenti ▾» menu at its end with
// every topic (open and closed, each with when it was last touched). A tab says the state of its work at a glance, so
// the old «Stai aspettando» row is gone: a dot in the accent colour while a chat of the topic works, waits or follows
// its plan, a green ✓ once all its chats finished; no mark for a topic with no chat. Tabs show the topics touched in the
// last day (and the one picked); the rest live in the menu. A click picks a topic (the transcript shows only it), a
// second click goes back to all. Used by OrchestratorTile.tsx; the data comes from lib/orchestrator-topics.ts.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { ChatItem, ChatSummary, OrchestratorTopic } from '@shared/contract';
import { sameTopic } from '@shared/orchestrator-topics';
import { useApp } from '../store/store';
import { useOrchestratorTopics } from '../lib/orchestrator-topics';
import { ago } from '../lib/format';
import { useTick } from '../lib/use-tick';
import { MenuItem, MenuLabel, MenuSep, Popover } from './ui';
import { t } from '../i18n';

/** Tabs show the topics touched within this long; older open ones sit in the menu. */
export const TAB_RECENT_MS = 24 * 60 * 60_000;

export type TopicState = 'run' | 'done' | null;

/** The state of a topic's work (pure, exported for tests): 'run' while one of its chats works, waits for an answer or
 *  follows a plan not finished; 'done' when it has chats and all are finished or closed; null when it has none. */
export function topicState(chatIds: readonly string[], chats: Readonly<Record<string, Pick<ChatSummary, 'state' | 'pending' | 'closedAt' | 'plan' | 'userWait'> | undefined>>): TopicState {
  const own = chatIds.map(id => chats[id]).filter((c): c is NonNullable<typeof c> => !!c);
  if (!own.length) return null;
  const working = own.some(c => !c.closedAt && c.userWait?.doneAt === undefined && (c.state === 'running' || c.state === 'starting' || c.state === 'waiting' || c.pending > 0
    || (!!c.plan?.steps?.length && c.plan.steps.some(s => s.state !== 'done' && s.state !== 'cancelled'))));
  return working ? 'run' : 'done';
}

/** The tabs in order: the picked one, then the recent open topics newest first, then the old [Topic] prefixes of the
 *  loaded items (pure, exported for tests). */
export function tabLabels(stored: readonly Pick<OrchestratorTopic, 'label' | 'lastAt' | 'open'>[], fallback: readonly string[], picked: string, now: number): string[] {
  const out: string[] = [];
  const add = (l: string) => { if (l && !out.some(x => sameTopic(x, l))) out.push(l); };
  if (picked) add(picked);
  for (const tp of [...stored].filter(x => x.open && now - x.lastAt <= TAB_RECENT_MS).sort((a, b) => b.lastAt - a.lastAt)) add(tp.label);
  if (!stored.length) for (const l of [...fallback].reverse()) add(l);
  return out;
}

function Mark({ state }: { state: TopicState }) {
  if (state === 'done') return <span className="orch-topic-done" aria-label={t('chat.orch.topicDone')}>✓</span>;
  if (state === 'run') return <span className="orch-topic-dot" aria-label={t('chat.orch.topicRun')} />;
  return null;
}

export const TopicBar = memo(function TopicBar({ chatId, items, picked, pick }: { chatId: string | null; items: readonly ChatItem[] | undefined; picked: string; pick: (topic: string) => void }) {
  const { labels, topics } = useOrchestratorTopics(chatId, items);
  const chats = useApp(s => s.chats);
  const now = useTick(60_000);
  const row = useRef<HTMLDivElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const [edge, setEdge] = useState({ left: false, right: false });
  const tabs = useMemo(() => tabLabels(topics, labels, picked, now), [topics, labels, picked, now]);
  const shown = tabs.length >= 2 || topics.length >= 2;
  const stateOf = (label: string): TopicState => topicState(topics.find(x => sameTopic(x.label, label))?.chatIds ?? [], chats);
  // a picked topic renamed or gone (ADR 0375: a topic gets its clear name a moment after it opens): back to all
  useEffect(() => { if (picked && topics.length && !topics.some(x => sameTopic(x.label, picked)) && !labels.some(l => sameTopic(l, picked))) pick(''); }, [picked, topics, labels, pick]);
  const measure = () => { const el = row.current; if (el) setEdge({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 }); };
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    measure();
    // the wheel scrolls the tabs sideways (a mouse has no horizontal wheel); passive: false to keep the page still
    const wheel = (e: WheelEvent) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) { e.preventDefault(); el.scrollLeft += e.deltaY; } };
    el.addEventListener('wheel', wheel, { passive: false });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => { el.removeEventListener('wheel', wheel); ro?.disconnect(); };
  }, [shown, tabs.length]);
  if (!shown) return null;
  const open = [...topics].filter(x => x.open).sort((a, b) => b.lastAt - a.lastAt);
  const closed = [...topics].filter(x => !x.open).sort((a, b) => b.lastAt - a.lastAt).slice(0, 30);
  return (
    <div className={`orch-topicbar${edge.left ? ' fade-l' : ''}${edge.right ? ' fade-r' : ''}`}>
      <div className="orch-topics" ref={row} onScroll={measure} role="group" aria-label={t('chat.orch.topicsAria')} data-testid="orchestrator-topics">
        <button type="button" className={`orch-topic-pill${!picked ? ' on' : ''}`} onClick={() => pick('')}>{t('chat.orch.topicsAll')}</button>
        {tabs.map(tp => (
          <button key={tp} type="button" className={`orch-topic-pill${sameTopic(picked, tp) ? ' on' : ''}`} onClick={() => pick(sameTopic(picked, tp) ? '' : tp)} title={tp} data-testid="orchestrator-topic-tab" data-state={stateOf(tp) ?? ''}>
            <Mark state={stateOf(tp)} />{tp}
          </button>
        ))}
      </div>
      <button ref={menuBtn} type="button" className="orch-topic-more" onClick={() => setMenu(m => !m)} aria-haspopup="menu" aria-expanded={menu} data-testid="orchestrator-topics-menu">
        {t('chat.orch.topicsMenu', { n: topics.length || tabs.length })} ▾
      </button>
      <Popover anchor={menuBtn} open={menu} onClose={() => setMenu(false)} width={300} testid="orchestrator-topics-pop">
        <MenuItem checked={!picked} onSelect={() => { pick(''); setMenu(false); }}>{t('chat.orch.topicsAll')}</MenuItem>
        {open.length > 0 && <><MenuSep /><MenuLabel>{t('chat.orch.topicsOpen')}</MenuLabel></>}
        {open.map(x => <MenuItem key={x.label} checked={sameTopic(picked, x.label)} onSelect={() => { pick(x.label); setMenu(false); }}>
          <span className="orch-topic-row"><Mark state={stateOf(x.label)} /><span className="orch-topic-name">{x.label}</span><span className="orch-topic-ago">{ago(x.lastAt, now)}</span></span>
        </MenuItem>)}
        {closed.length > 0 && <><MenuSep /><MenuLabel>{t('chat.orch.topicsClosed')}</MenuLabel></>}
        {closed.map(x => <MenuItem key={x.label} checked={sameTopic(picked, x.label)} onSelect={() => { pick(x.label); setMenu(false); }}>
          <span className="orch-topic-row"><span className="orch-topic-name">{x.label}</span><span className="orch-topic-ago">{ago(x.lastAt, now)}</span></span>
        </MenuItem>)}
      </Popover>
    </div>
  );
});
