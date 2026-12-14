// An Orchestrator: one of the user's always-on coordinating chats, shown in the floating overlay (OrchestratorOverlay.tsx, one tab
// per Orchestrator; ADR 0021), violet, with its own name. Its input has
// the default focus; every chat's open questions, permissions, commands and plans show at its bottom as one row each,
// opened in place (OrchestratorAsks, ADR 0269: no window over the page); its own messages' shell blocks have
// "Esegui" too (the run and "Manda l'esito alla chat" belong to the Orchestrator). Completed results appear as compact
// source-chat links in the transcript, one thin row each (ResultRow.tsx); no topic tabs (retired by ADR 0383), its
// search (Ctrl+F) filters the transcript by text. Its ⋯ menu is the chat menu (ChatMenu) plus "Ricomincia da
// capo", "Cambia motore" (both open the Nuovo Orchestrator confirm) and "Pulisci"; the eraser on its head is "Pulisci" in
// one click, without the confirm (clearOrchestratorNow, the quick /clear). With no Orchestrator yet it offers to create
// one. In its head, one line with its model, the chats it started today by state and the cost apart, its own and theirs (#153,
// lib/orchestrator-tally.ts), and its details; «Manutenzione» is on the top bar (ADR 0287); the plans button is on the top bar and on its head (ADR 0301); on its head the moon of «Modalità notte» with its line while on (AwayToggle.tsx, ADR 0191); the phone of «Controllo remoto» with the claude.ai link while on (RemoteControl.tsx, ADR 0229); the morning block's line while strips are open (no plan panel: the strips carry each estimate, #124) (MorningBlock.tsx, ADR 0102). When it drives a browser, it wears that pair's accent like any chat (lib/pairs.ts). Used by OrchestratorOverlay.tsx.
import { AwayButton, AwayLine } from './AwayToggle';
import { RemoteButton, RemoteLine } from './RemoteControl';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { chatCost, formatCost, modelWithEffort } from '../lib/format';
import { sameTally, tallyOf } from '../lib/chat-derived';
import { engineName } from '../lib/engines';
import { isBusy, sameList, showsWork } from '../store/state';
import { catchUpOrchestrator, ensureOrchestrator, stop, useApp } from '../store/store';
import { setFocused, ui } from '../store/ui';
import { catchUpAttention } from '@shared/chat-unread';
import type { HeldNewsItem } from '@shared/contract';
import { t } from '../i18n';
import { pairHover, usePair } from '../lib/pairs';
import { awaitingCard, clearOrchestratorNow, go } from '../actions';
import { ItemList, turnActivity, Typing } from './ChatItems';
import { matchesSearch } from '@shared/orchestrator-text';
import { SpriteCtx } from './AgentSprite';
import { useOwnPicture } from '../lib/agent-images';
import { ChatInput, type ChatInputHandle } from './ChatInput';
import { ChatMenu, TitleInput } from './ChatMenu';
import { ModelChip } from './ModelChip';
import { ORCHESTRATOR_ROLE_ID } from '@shared/roles';
import { AgentIdentity } from './AgentIdentity';
import {AgentAvatar}from'./AgentAvatar';
import { ChildStrips } from './ChildStrips';
import { PlansButton } from './PlansButton';
import { MorningLine } from './MorningBlock';
import { DailyOpeningCard } from './DailyOpeningCard';
import { useFlash } from './ChatTile';
import { StrategyPanel } from './StrategyPanel';
import { planCards } from '../lib/plan-ask';
import { OrchestratorAsks } from './QuestionsWindow';
import { HarnessMark, IconEraser, IconMore, IconRefresh, IconSearch, IconStop, IconX } from './Icons';
import { IconButton, StatePill } from './ui';
import { Select } from './Select';
import { requestFocus } from '../store/ui';

function OrchestratorSetup() {
  const info = useApp(s => s.info), settings = useApp(s => s.settings);
  const engines = (info?.engines ?? []).filter(e => e.trusted && settings?.engineOn[e.id] === true && settings.engines[e.id] !== false);
  const [engine, setEngine] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    const pick = engines.find(e => e.id === engine);
    if (busy || !info?.brainRoot || !pick) return;
    setBusy(true);
    try { const chat = await ensureOrchestrator(pick.id); if (chat) requestFocus(chat.id); }
    finally { setBusy(false); }
  };
  return <div className="orchestrator-setup">
    <span className="orchestrator-column-mark" aria-hidden="true">✦</span>
    <h2>{t('home.orchestratorStart')}</h2>
    <p>{t('home.orchestratorIntro')}</p>
    <label htmlFor="orchestrator-engine">{t('home.chooseEngine')}</label>
    <Select id="orchestrator-engine" value={engine} onChange={e => setEngine(e.target.value)} disabled={busy}>
      <option value="">{t('home.chooseEngine')}</option>{engines.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}
    </Select>
    <button type="button" className="btn btn-primary btn-m" disabled={!engine || busy || !info?.brainRoot} onClick={() => void create()} data-testid="orchestrator-create">{t('dialogs.orchestrator.createButton')}</button>
    {!info?.brainRoot && <button type="button" className="btn btn-ghost btn-m" onClick={() => go({ page: 'agenti' })}>{t('home.manageAgents')}</button>}
  </div>;
}

export function CatchUpButton() {
  const chats = useApp(s => s.chats);
  const [heldItems, setHeldItems] = useState<HeldNewsItem[]>([]);
  const [catching, setCatching] = useState(false);

  useEffect(() => {
    let live = true;
    void window.sb?.invoke?.('orchestrator:held', undefined)?.then(
      st => { if (live) setHeldItems(st.items); },
      () => {},
    );
    const off = window.sb?.on?.('orchestrator:heldChanged', st => {
      if (live) setHeldItems(st.items);
    });
    return () => {
      live = false;
      off?.();
    };
  }, []);

  const { held, unread, total } = catchUpAttention(heldItems, chats);
  const parts = [
    held > 0 && t('chat.orch.catchUpHeld', { n: held }),
    unread > 0 && t('chat.orch.catchUpUnread', { n: unread }),
  ].filter((x): x is string => !!x);
  const tip = parts.length ? `${t('chat.orch.catchUpTip')} (${parts.join(' · ')})` : t('chat.orch.catchUpTip');

  return (
    <button
      type="button"
      className="orch-catchup-btn"
      disabled={catching}
      title={tip}
      onClick={() => {
        setCatching(true);
        void catchUpOrchestrator().finally(() => setCatching(false));
      }}
      data-testid="orchestrator-catchup"
    >
      <IconRefresh size={13} className={catching ? 'spin' : undefined} />
      <span>{t('chat.orch.catchUp')}</span>
      {total > 0 && (
        <span className="orch-catchup-badge" data-testid="orchestrator-catchup-badge">
          {total}
        </span>
      )}
    </button>
  );
}

/** chatId = the Orchestrator shown (the overlay's tab); null = none yet */
/** The chats it started today by state and the cost apart, its own and theirs (#153): always visible under its head. */
function TallyLine({ chat }: { chat: Parameters<typeof chatCost>[0] }) {
  const tally = useApp(s => tallyOf(s.chats), sameTally); // once per chats object for every subscriber (lib/chat-derived.ts)
  const { started, counts: c, startedUsd } = tally;
  const parts = started ? [c.done && t('dialogs.orchestrator.tallyDone', { n: c.done }), c.run && t('dialogs.orchestrator.tallyRun', { n: c.run }),
    c.wait && t('dialogs.orchestrator.tallyWait', { n: c.wait }), c.stuck && t('dialogs.orchestrator.tallyStuck', { n: c.stuck })].filter((x): x is string => !!x) : [];
  return <div className="orch-tally" data-testid="orchestrator-tally">
    {started > 0 && <span data-testid="orchestrator-tally-chats">{t('dialogs.orchestrator.tallyStarted', { n: started })}{parts.length ? `: ${parts.join(' · ')}` : ''}</span>}
    <span data-testid="orchestrator-tally-cost">{t('dialogs.orchestrator.tallyOwn', { cost: chatCost(chat) })}{started > 0 ? ` · ${t('dialogs.orchestrator.tallyChats', { cost: formatCost(startedUsd) })}` : ''}</span>
  </div>;
}

export const OrchestratorTile = memo(function OrchestratorTile({ chatId: id }: { chatId: string | null }) {
  const chat = useApp(s => (id ? s.chats[id] : undefined));
  const items = useApp(s => (id ? s.items[id] : undefined));
  const reqs = useApp(s => (id ? s.pending : []), sameList);
  const plans = useApp(s => Object.values(s.chats).filter(c => c && !c.closedAt && c.plan && ['asking', 'revising', 'proposed'].includes(c.plan.phase)), sameList);
  const ready = useApp(s => s.ready);
  // the wizard on the working line, unless the user gave the Orchestrator a picture of their own (then the spark)
  const ownPicture = useOwnPicture(chat?.agent?.avatar);
  const isFocused = ui.use(s => s.focused === 'orchestrator');
  const focusReq = ui.use(s => (id && s.focusReq?.chatId === id ? s.focusReq.n : 0));
  const flash = useFlash('orchestrator');
  const pair = usePair(id);
  const input = useRef<ChatInputHandle>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [remoteHidden, setRemoteHidden] = useState(false);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchMatchCount = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    return (items ?? []).filter(it => matchesSearch(it, q)).length;
  }, [items, searchQuery]);
  const openSearch = () => { setSearchOpen(true); requestAnimationFrame(() => searchInput.current?.focus()); };
  const closeSearch = () => { setSearchOpen(false); setSearchQuery(''); };
  // the Orchestrator's input has the default focus (once the chat exists)
  const focusedOnce = useRef(false);
  useEffect(() => {
    if (!chat || focusedOnce.current) return;
    focusedOnce.current = true;
    // not while Ctrl+J waits for a card: a key typed right after it would land in the input
    if ((!document.activeElement || document.activeElement === document.body) && !awaitingCard()) input.current?.focus();
  }, [chat]);
  useEffect(() => { if (focusReq) input.current?.focus(); }, [focusReq]);

  if (!chat) {
    return (
      <section className="tile orchestrator-tile empty" role="region" aria-label={t('dialogs.orchestrator.name')} data-testid="tile-orchestrator">
        <header className="tile-head"><div className="th-row"><HarnessMark harness="claude" orchestrator /><h3 className="th-title orchestrator-name">{t('dialogs.orchestrator.name')}</h3></div></header>
        <DailyOpeningCard />
        <div className="empty-state">
          {ready ? (
            <>
              <OrchestratorSetup />
            </>
          ) : (
            <div className="skeleton"><i /><i /><i className="short" /></div>
          )}
        </div>
        {/* a chat can ask before any Orchestrator exists: its question still needs a place to be answered (2026-11-13) */}
        <OrchestratorAsks />
      </section>
    );
  }

  const busy = isBusy(chat);
  return (
    <section className={`tile orchestrator-tile ${isFocused ? 'focused' : ''} ${flash ? 'flash' : ''} ${pair.cls}`} style={pair.style} role="region" aria-label={t('dialogs.orchestrator.tileLabel', { title: chat.title })} data-testid="tile-orchestrator" data-chat-id={chat.id} data-sb-id="orchestrator"
      onFocus={() => setFocused('orchestrator')} onPointerDown={() => setFocused('orchestrator')}
      onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openSearch(); } }}
      {...pairHover(chat.id)} data-pair={pair.index ?? undefined}>
      <header className="tile-head">
        <div className="th-row">
          <AgentAvatar avatar={chat.agent?.avatar} name={chat.agent?.name||chat.title} size={24}/>
          {renaming ? <TitleInput chat={chat} onDone={() => setRenaming(false)} /> : <h3 className="th-title orchestrator-name" onDoubleClick={() => setRenaming(true)}>{chat.agent?.name||chat.title}</h3>}
          <span className="orch-engine-pill" data-tip={t('dialogs.orchestrator.engineTip', { name: engineName(chat.harness) })}>
            <HarnessMark harness={chat.harness} size={12} /><span>{engineName(chat.harness)}</span>
          </span>
          <StatePill chat={chat} testid="orchestrator-state" />
          <span className="sp" />
          <IconButton label={t('chat.orch.searchTip')} aria-pressed={searchOpen} className={searchOpen ? 'on' : ''} onClick={() => (searchOpen ? closeSearch() : openSearch())} testid="orchestrator-search"><IconSearch size={14} /></IconButton>
          <AwayButton />
          <RemoteButton chat={chat} reveal={() => { setRemoteHidden(false); setRemoteOpen(v => !v); }} />
          {/* the plans from the Orchestrator's head too (ADR 0301): they open where the user talks to it */}
          <CatchUpButton />
          <PlansButton testid="orchestrator-plans" size={14} />
          {busy && <IconButton label={t('dialogs.orchestrator.stopLabel')} shortcut={t('dialogs.orchestrator.stopShortcut')} tone="danger" onClick={() => void stop(chat.id)} testid="orchestrator-stop"><IconStop size={14} /></IconButton>}
          <IconButton label={t('chat.clearContext')} disabled={busy} onClick={() => void clearOrchestratorNow(chat.id)} testid="orchestrator-clear"><IconEraser size={14} /></IconButton>
          <IconButton ref={menuBtn} label={t('dialogs.orchestrator.menuLabel')} onClick={() => setMenu(m => !m)} aria-expanded={menu} aria-haspopup="menu" testid="orchestrator-menu"><IconMore /></IconButton>
        </div>
        {/* one quiet line: its model, what it started today with the cost, its details (ADR 0287: its name is said once) */}
        <div className="orch-meta"><ModelChip chat={chat} profileId={ORCHESTRATOR_ROLE_ID} testid="orchestrator-model" />{chat.title.trim() !== (chat.agent?.name || 'Orchestrator') && chat.title.trim() !== 'Orchestrator' && <span className="chat-topic">{chat.title}</span>}<TallyLine chat={chat} /><AgentIdentity chat={chat}/></div>
        <AwayLine />
        {!remoteHidden && <RemoteLine chat={chat} forceOpen={remoteOpen} dismiss={() => { setRemoteHidden(true); setRemoteOpen(false); }} />}
        {searchOpen && (
          <div className="orch-subbar">
            <div className="orch-search-bar" data-testid="orchestrator-search-bar">
              <IconSearch size={13} />
              <input ref={searchInput} type="search" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); closeSearch(); } }}
                placeholder={t('chat.orch.searchPlaceholder')} aria-label={t('chat.orch.searchAria')} data-testid="orchestrator-search-input" />
              {searchQuery.trim() && searchMatchCount !== null && (
                <span className="orch-search-count" data-testid="orchestrator-search-count">{t('chat.orch.searchCount', { n: searchMatchCount })}</span>
              )}
              {searchQuery && <button type="button" className="orch-search-clear" onClick={() => setSearchQuery('')} aria-label={t('chat.orch.searchClear')}><IconX size={11} /></button>}
              <button type="button" className="orch-search-clear" onClick={closeSearch} aria-label={t('chat.orch.searchClose')}><IconX size={12} /></button>
            </div>
          </div>
        )}
        <div className="th-sub sr-only" data-testid="orchestrator-sub">
          <span className="th-engine" data-tip={t('dialogs.orchestrator.engineTip', { name: engineName(chat.harness) })} aria-label={t('dialogs.orchestrator.engineTip', { name: engineName(chat.harness) })} role="img" data-engine={chat.harness} data-testid="orchestrator-engine"><HarnessMark harness={chat.harness} size={14} /></span>
          <span className="th-sub-text">{[!['Orchestrator', 'Orchestrator'].includes(chat.title.trim()) ? chat.title : '', modelWithEffort(chat), chatCost(chat)].filter(Boolean).join(' · ')}</span>
        </div>
      </header>
      {/* the Orchestrator's own sub-agents (its background Agent tools): visible here, it sits outside the strips */}
      <ChildStrips chatId={chat.id} />
      {/* "Mentre eri via" in one line while strips (or another page) take the Grindhouse's place (ADR 0102) */}
      <MorningLine />
      <DailyOpeningCard />
      {/* a plan to approve is its row below (the same steps twice took the room of the open card and the input) */}
      {planCards(plans, reqs).filter(({ chat: c }) => c.plan?.phase !== 'proposed').map(({ chat: c, question }) => <StrategyPanel key={c.id} chat={c} question={question} />)}
      <ItemList chatId={chat.id} items={items ?? []} searchQuery={searchQuery} empty={t('dialogs.orchestrator.emptyPrompt')} footer={showsWork(chat) ? <SpriteCtx.Provider value={ownPicture ? null : 'orchestrator'}><Typing what={turnActivity(items)} testid="typing-orchestrator" items={items} /></SpriteCtx.Provider> : null} />
      {/* every chat's questions, permissions, commands and plans: one row each, opened in place (ADR 0269) */}
      <OrchestratorAsks />
      {/* in the place of the old "Novità" feed (#88): what the app holds back for this Orchestrator */}
      <ChatInput ref={input} chat={chat} orchestrator testid="orchestrator-input" voice="orchestrator" />
      <ChatMenu chat={chat} anchor={menuBtn} open={menu} onClose={() => setMenu(false)} onRename={() => setRenaming(true)} orchestrator />
    </section>
  );
});
