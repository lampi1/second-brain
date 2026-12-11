// ChatManager layer (ADR 0200): the Orchestrator's context rollover (ADR 0369; its topics were retired by ADR 0383).
// When the Orchestrator's context starts again (a new session, or the rollover of an ACP engine past its budget:
// orchestrator-rollover.ts) its first message carries the brief (agents/orchestrator-brief.ts) instead of the whole
// history. The rollover never touches the stop or queue logic: it runs only when the engine is idle, before the user's
// message is delivered (manager.ts deliverNow).
import crypto from 'node:crypto';
import { engineOf } from '../engines/registry';
import { errText, log } from '../log';
import { orchestratorBrief, type BriefChat } from '../agents/orchestrator-brief';
import { AFTER_CALLS } from './continuity';
import { ManagerContinuity } from './manager-continuity';
import { coldDivider } from './manager-helpers';
import type { Rec, RollTurns, RolloverStep } from './manager-types';
import { ROLLOVER_POLICY, rolloverDue } from './orchestrator-rollover';

export abstract class ManagerRollover extends ManagerContinuity {
  /** The open Orchestrator's id (null = none). */
  orchestratorId(): string | null { return this.openOrchestrator()?.s.id ?? null; }

  /** The brief of an Orchestrator's fresh context (agents/orchestrator-brief.ts). `exclude` = the message being sent
   *  (it follows the brief itself). */
  protected orchestratorBriefFor(r: Rec, exclude?: string): string {
    const chats: BriefChat[] = [...this.chats.values()].filter(c => !c.s.isOrchestrator && !c.s.closedAt && !c.s.parentId).map(c => ({
      id: c.s.id, title: c.s.title, state: c.s.state, ...(c.pending.size > 0 || c.s.plan?.phase === 'proposed' ? { waiting: true } : {}),
    }));
    let essentials = '';
    try { essentials = this.opts.orchestratorEssentials?.() ?? ''; } catch { essentials = ''; }
    return orchestratorBrief({ items: exclude ? r.items.filter(i => i.id !== exclude) : r.items, chats, essentials });
  }

  /** Before the user's own message (manager.ts deliverNow): an idle ACP Orchestrator grown past its budget since its
   *  session started ends its session; the next one starts fresh and its first message carries the role text and the
   *  brief. After a restart (no engine yet, nothing known of the session but its reported size) the budget alone
   *  decides. null = it goes on in the same session. */
  protected async orchestratorRollover(r: Rec): Promise<RolloverStep | null> {
    const engine = engineOf(r.s.harness);
    if (!r.s.isOrchestrator || !engine || r.switching || (!r.session && !r.s.sessionId)) return null;
    const policy = this.opts.rolloverPolicy ? this.opts.rolloverPolicy(engine.kind) : ROLLOVER_POLICY[engine.kind] ?? null;
    if (!policy) return null;
    // the session as the rule reads it: the messages since a rollover started it, its first turn's size
    let st = r.rollTurns;
    if (st && st.session !== undefined && st.session !== r.s.sessionId) st = undefined; // another session since (a cold switch, a new chat)
    if (st && st.session === undefined && st.turns > 0) st = { ...st, session: r.s.sessionId };
    if (st && st.fresh && st.base === undefined && st.turns > 0 && (r.s.contextTokens ?? 0) > 0) st = { ...st, base: r.s.contextTokens };
    const idle = !this.midTurn(r) && !r.pending.size && !r.commandsOpen?.size && !r.handoffTurn && !r.archiving && !r.releasing && !r.opening && !(r.s.background ?? 0) && !r.s.queued;
    const reason = rolloverDue({
      kind: engine.kind, contextTokens: r.s.contextTokens ?? 0, idle, remote: !!r.s.remoteControl?.on,
      ...(st?.fresh ? { turns: st.turns, ...(st.base ? { baseTokens: st.base } : {}) } : {}),
    }, policy);
    const counted: RollTurns = st ? { ...st, turns: st.turns + 1 } : { session: r.s.sessionId, turns: 1, fresh: false };
    if (!reason) { r.rollTurns = counted; return null; }
    const run = (async (): Promise<RolloverStep | null> => {
      const old = r.s.sessionId, at = Date.now(), contextTokens = r.s.contextTokens ?? 0;
      const prev = { sessionId: old, contextTokens: r.s.contextTokens, contextMaxTokens: r.s.contextMaxTokens, costTotalUsd: r.costTotalUsd, ctxSince: r.ctxSince, after: r.after, rolePrimed: r.rolePrimed, rollTurns: counted };
      // the brief is kept as the divider's note, like a cold continuation's hand-off: written first, so a disk that
      // refuses it leaves the session as it is; the note it replaces comes back if the fresh session does not start
      let notePath: string, prevNote: string | null;
      try {
        prevNote = this.handoffs.snapshot(r.s.id);
        const note = this.handoffs.write(r.s.id, { title: r.s.title, text: this.orchestratorBriefFor(r), at, source: 'auto', ...(contextTokens ? { contextTokens } : {}) });
        notePath = old && /^[\w-]{1,64}$/.test(old) ? this.handoffs.archive(r.s.id, old) : note.path;
      } catch (e) {
        log.warn('chats', 'Orchestrator rollover note not written', { chat: r.s.id, cause: errText(e), hint: 'it goes on in the same session; the next message tries again' });
        r.rollTurns = counted;
        return null;
      }
      const sess = r.session;
      if (sess) {
        r.autoEnding = true;
        try { await this.closeKeeping(r, sess); } finally { r.autoEnding = false; }
      }
      // a question or a turn came while the session closed: it goes on in the old one, with the note it had
      if (r.pending.size || this.midTurn(r)) { r.rollTurns = counted; this.putNoteBack(r, prevNote); return null; }
      r.s.sessionId = engine.caps.transcript ? crypto.randomUUID() : null;
      delete r.s.contextTokens; delete r.s.contextMaxTokens;
      r.costTotalUsd = 0; r.ctxSince = undefined; r.rolePrimed = undefined;
      r.after = { kind: 'continuation', left: AFTER_CALLS };
      // this message is the fresh session's first; its id is known once the engine started (the next message reads it)
      r.rollTurns = { session: engine.caps.transcript ? r.s.sessionId : undefined, turns: 1, fresh: true };
      this.persist(true);
      log.info('chats', 'Orchestrator: fresh session past its context budget', { chat: r.s.id, data: { reason, contextTokens, base: st?.base ?? null, harness: r.s.harness, from: old } });
      return { reason, old, at, contextTokens, notePath, prev, prevNote };
    })();
    r.switching = run.then((): null => null);
    try { return await run; } finally { r.switching = undefined; }
  }

  /** The chat's own hand-off note as it was before the brief took its place (the same bytes, or none). */
  private putNoteBack(r: Rec, raw: string | null): void {
    try { this.handoffs.restore(r.s.id, raw); } catch (e) {
      log.warn('chats', 'hand-off note not put back', { chat: r.s.id, cause: errText(e), hint: 'the brief stays as the chat\'s note; the next hand-off replaces it' });
    }
  }

  /** The fresh session started: the divider folds the old one. */
  protected rolloverDone(r: Rec, step: RolloverStep): void {
    this.addItem(r, coldDivider(step.old ?? `roll-${step.at}`, step.at, step.notePath), false);
    this.updated(r);
  }

  /** The fresh session did not start: back to the old one (resumed by the next message). */
  protected rolloverUndo(r: Rec, step: RolloverStep): void {
    if (r.session) return;
    const p = step.prev;
    r.s.sessionId = p.sessionId;
    if (p.contextTokens !== undefined) r.s.contextTokens = p.contextTokens;
    if (p.contextMaxTokens !== undefined) r.s.contextMaxTokens = p.contextMaxTokens;
    r.costTotalUsd = p.costTotalUsd; r.ctxSince = p.ctxSince; r.after = p.after; r.rolePrimed = p.rolePrimed; r.rollTurns = p.rollTurns;
    this.putNoteBack(r, step.prevNote);
    this.persist();
    this.updated(r);
    log.warn('chats', 'Orchestrator fresh session not started', { chat: r.s.id, cause: r.s.lastError ?? 'engine did not start', hint: 'it goes on in its old session; the next message tries the fresh one again' });
  }
}
