// What the plans' screens know, with no screen (ADR 0359): how the list is grouped by status, searched, filtered and
// sorted; which IPC call each button makes; which of a chat's plans is its own; the steps laid out in turns (what runs
// together, what waits for what). The buttons a plan shows are only those of PlanInfo.can. Pure, pinned by
// test/unit/plans/list.test.ts; used by components/plans/*, store/plans.ts, actions.ts, lib/where.ts and StrategyPanel.tsx.
import { t } from '../i18n';
import { ago } from './format';
import type { AgentModelChoice, AgentProfile } from '@shared/agents';
import type { Effort, Harness } from '@shared/contract';
import { cardPresets } from '@shared/model-presets';
import { waitsForUser, waitsOnUser, type PlanAction, type PlanInfo, type PlanSay, type PlanState, type PlanStepView, type PlanWaitFor } from '@shared/plan';

/** The groups of the list, in the order the user decided: what waits for them first, the finished last (closed by default). */
export const PLAN_GROUPS = ['wait', 'running', 'stopped', 'finished'] as const;
export type PlanGroup = (typeof PLAN_GROUPS)[number];
const GROUP: Record<PlanState, PlanGroup> = { toApprove: 'wait', running: 'running', stopped: 'stopped', planned: 'stopped', idea: 'stopped', finished: 'finished', archived: 'finished' };
/** A job under way whose chat waits for the user is with what waits for them; a draft being planned runs in «In corso»; drafts and planned stay in «Fermi». */
export const groupOf = (i: Pick<PlanInfo, 'state' | 'live' | 'planning'>): PlanGroup => (waitsForUser(i) ? 'wait' : i.state === 'idea' && i.planning ? 'running' : GROUP[i.state]);

/** How a live status is coloured: it waits for the user, for others, somebody works, something is wrong, done, not known. */
export type LiveKind = 'you' | 'wait' | 'work' | 'bad' | 'ok' | 'dim';
const KIND: Record<PlanSay, LiveKind> = { waiting: 'wait', failed: 'bad', closed: 'bad', gone: 'bad', blocked: 'bad', working: 'work', done: 'ok', interrupted: 'dim', unknown: 'dim', between: 'dim', partial: 'dim' };
export const liveKind = (l: { say?: PlanSay; waits?: PlanWaitFor; stale?: number }): LiveKind => (l.stale !== undefined || !l.say ? 'dim' : l.say === 'waiting' && waitsOnUser(l.waits) ? 'you' : KIND[l.say]);

/** Why «approve», «keep» and «start» wait: the first open doubt and how many are open; null = nothing holds them. */
export const heldBy = (i: Pick<PlanInfo, 'doubts'>): { n: number; first: string } | null => (i.doubts?.open ? { n: i.doubts.open, first: i.doubts.first ?? '' } : null);
export const HELD_ACTIONS: readonly PlanAction[] = ['approve', 'keep', 'start'];

export type PlanSort = 'recent' | 'oldest' | 'title' | 'progress';
export const PLAN_SORTS: readonly PlanSort[] = ['recent', 'oldest', 'title', 'progress'];
export interface PlanFilter { trash: boolean; query: string; /** '' = every project */ project: string; sort: PlanSort }

/** The projects of the filter, by name. */
export const allProjects = (infos: readonly PlanInfo[]): string[] => [...new Set(infos.flatMap(i => (i.project ? [i.project] : [])))].sort((a, b) => a.localeCompare(b));

const ORDER: Record<PlanSort, (a: PlanInfo, b: PlanInfo) => number> = {
  recent: (a, b) => b.updatedAt - a.updatedAt,
  oldest: (a, b) => a.updatedAt - b.updatedAt,
  title: (a, b) => a.title.localeCompare(b.title),
  progress: (a, b) => b.percent - a.percent || b.updatedAt - a.updatedAt,
};

/** The list as it is drawn: the groups with something in them (the trash is its own list, a flat one under «finished»'s place). */
export function arrange(infos: readonly PlanInfo[], f: PlanFilter): { group: PlanGroup; items: PlanInfo[] }[] {
  const kept = infos.filter(i => !!i.deleted === f.trash && (!f.project || i.project === f.project));
  if (f.trash) return kept.length ? [{ group: 'finished', items: [...kept].sort((a, b) => ORDER[f.sort](a, b) || a.id.localeCompare(b.id)) }] : [];
  return PLAN_GROUPS.flatMap(group => {
    const items = kept.filter(i => groupOf(i) === group).sort((a, b) => ORDER[f.sort](a, b) || a.id.localeCompare(b.id));
    return items.length ? [{ group, items }] : [];
  });
}

/** Of a chat's plans, the one of the job it is on now (main/plans/service.ts ofChat, on the list's rows). */
export function mapOfChat(infos: readonly PlanInfo[], chatId: string): PlanInfo | null {
  const mine = infos.filter(i => i.ownerChatId === chatId && !i.deleted);
  return mine.find(i => i.stopped?.by !== 'replaced' && i.state !== 'archived') ?? mine[mine.length - 1] ?? null;
}

/** The buttons of a plan in the order they are drawn; `seen` and `replan` are never drawn (replanning happens via Orchestrator). */
export type PlanButton = Exclude<PlanAction, 'seen' | 'replan'>;
export const PLAN_BUTTONS: readonly PlanButton[] = ['approve', 'keep', 'start', 'resume', 'stop', 'reopen', 'archive', 'delete', 'restore'];
export const buttonsOf = (i: Pick<PlanInfo, 'can'>): PlanButton[] => PLAN_BUTTONS.filter(a => i.can.includes(a));
/** The buttons of a row: «Apri» is the row itself. */
export const ROW_BUTTONS: readonly PlanButton[] = ['resume', 'archive', 'delete', 'restore'];

export interface PlanAttentionBreakdown {
  total: number;
  toApprove: number;
  waiting: number;
  doubts: number;
}

/** Whether a plan needs the user's attention right now (to approve, waiting on user, or active non-stopped open doubts); excludes finished/archived/deleted. */
export function planNeedsAttention(p: Pick<PlanInfo, 'deleted' | 'state' | 'live' | 'planning' | 'doubts'>): boolean {
  if (p.deleted || p.state === 'finished' || p.state === 'archived') return false;
  if (p.state === 'toApprove' || waitsForUser(p)) return true;
  return (p.state === 'running' || (p.state === 'idea' && !!p.planning)) && (p.doubts?.open ?? 0) > 0;
}

/** Mutually exclusive breakdown of active plans needing attention right now (toApprove + waiting + doubts === total). */
export function planAttentionBreakdown(rows: readonly PlanInfo[] | null | undefined): PlanAttentionBreakdown {
  const out: PlanAttentionBreakdown = { total: 0, toApprove: 0, waiting: 0, doubts: 0 };
  if (!rows) return out;
  for (const p of rows) {
    if (!planNeedsAttention(p)) continue;
    out.total++;
    if (p.state === 'toApprove') out.toApprove++;
    else if (waitsForUser(p)) out.waiting++;
    else out.doubts++;
  }
  return out;
}

/** Plans needing the user's attention right now (to approve, waiting on user, or active non-stopped open doubts). */
export function planAttentionCount(rows: readonly PlanInfo[] | null | undefined): number {
  return planAttentionBreakdown(rows).total;
}

/** The versions «Versione» lists under «Adesso», the newest first: never the last one, which is «Adesso» itself. */
export const earlier = <T extends { version: number }>(history: readonly T[]): T[] => [...history].sort((a, b) => b.version - a.version).slice(1);

export type PlanCall =
  | { channel: 'plans:approve' | 'plans:keep'; args: { id: string; at: number } }
  | { channel: 'plans:start' | 'plans:stop' | 'plans:resume' | 'plans:archive' | 'plans:reopen' | 'plans:seen' | 'plans:delete' | 'plans:restore'; args: { id: string } };
/** The IPC call of an action; null = the plan does not allow it, it has no UI button (`replan`), or it misses what
 *  it needs (the plan's revision on screen), or an open doubt holds it. */
export function callOf(i: Pick<PlanInfo, 'id' | 'can' | 'planAt' | 'doubts'>, action: PlanAction): PlanCall | null {
  if (action === 'replan' || !i.can.includes(action) || heldBy(i) && HELD_ACTIONS.includes(action)) return null;
  const id = i.id;
  if (action === 'approve' || action === 'keep') return i.planAt === undefined ? null : { channel: `plans:${action}`, args: { id, at: i.planAt } };
  return { channel: `plans:${action}`, args: { id } };
}

/** The chats a step carries: its own, then those these delegated that work, wait or failed now. */
export const chatsOf = (b: Pick<PlanStepView, 'chatIds' | 'live'>): string[] => [...new Set([...b.chatIds, ...(b.live?.chats ?? []).filter(w => w.below && ['working', 'waiting', 'failed'].includes(w.say)).map(w => w.chatId)])];

/** The steps in turns: the steps of one turn may run together; the steps a replan takes away are apart. `lane`: how many
 *  run side by side in the widest turn. */
export interface PlanTurn { turn: number; steps: PlanStepView[]; together: boolean }
export function turnsOf(steps: readonly PlanStepView[]): { turns: PlanTurn[]; dropped: PlanStepView[]; lanes: number } {
  const live = steps.filter(s => !s.drop), numbers = [...new Set(live.map(s => s.turn))].sort((a, b) => a - b);
  const turns = numbers.map(turn => { const own = live.filter(s => s.turn === turn); return { turn, steps: own, together: own.length > 1 }; });
  return { turns, dropped: steps.filter(s => s.drop), lanes: Math.max(1, ...turns.map(t => t.steps.length)) };
}

/** The state words of a step, for the list and the tests. */
export const STEP_TONE: Record<PlanStepView['state'], 'todo' | 'now' | 'ok' | 'part' | 'bad' | 'off' | 'check'> = { todo: 'todo', now: 'now', done: 'ok', partial: 'part', blocked: 'bad', cancelled: 'off', check: 'check' };

/** «12 min» or «1 h 20»; the time one after the other and in parallel, tolerant of partial estimates. */
export function minutesText(n: number): string { return n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60}` : ''}` : `${n} min`; }

/** Formats a plan's time estimate: prefers remaining parallel/sequential time when progress has started, plus `+N n.d.` if some steps lack estimates. */
export function planTimeLabel(time: NonNullable<PlanInfo['time']>): string {
  const unknown = time.unknown && time.unknown > 0 ? ` (+${time.unknown} n.d.)` : '';
  const hasRem = time.remainingRow !== undefined && time.remainingParallel !== undefined;
  if (hasRem && time.remainingRow! < time.row) {
    if (time.remainingRow === 0) return `0 min residui (tot ${minutesText(time.parallel)})${unknown}`;
    const rem = time.remainingParallel === time.remainingRow
      ? `~${minutesText(time.remainingParallel!)} residui`
      : `~${minutesText(time.remainingParallel!)} par · ${minutesText(time.remainingRow!)} seq residui`;
    return `${rem} (tot ${minutesText(time.parallel)})${unknown}`;
  }
  const base = time.parallel === time.row
    ? `~${minutesText(time.parallel)}`
    : t('plans.time', { row: minutesText(time.row), par: minutesText(time.parallel) });
  return `${base}${unknown}`;
}

/** Who does a step, on one line: «Artisan · Base», the role and the preset of its card (ADR 0346: never the model, which is the
 *  card's when the step starts). null for a step the Strategist does itself. */
export function whoOf(s: Pick<PlanStepView, 'role' | 'preset'>): string | null {
  if (!s.role) return null;
  return [s.role[0]!.toUpperCase() + s.role.slice(1), ...(s.preset ? [t(`delegation.preset.${s.preset}`)] : [])].join(' · ');
}

/** When a step starts, in words: right away, or after which steps; nothing once it is under way or over. */
export function startsText(s: Pick<PlanStepView, 'state' | 'waitsFor'>): string {
  if (s.waitsFor.length) return t('plans.step.waits', { list: s.waitsFor.join(', ') });
  return s.state === 'todo' ? t('plans.step.starts') : '';
}

/** How far a step is, in words: «in corso da 10 min», «fatto in 5 min», else its state. */
export function stateWords(s: Pick<PlanStepView, 'state' | 'startedAt' | 'endedAt'>, now: number): string {
  if (s.state === 'now') { const a = s.startedAt ? ago(s.startedAt, now) : ''; return a && a !== t('appText.format.now') ? t('plans.step.nowSince', { at: a }) : t('plans.step.now'); }
  if (s.state === 'done' && s.startedAt && s.endedAt && s.endedAt > s.startedAt) return t('plans.step.doneIn', { time: minutesText(Math.max(1, Math.round((s.endedAt - s.startedAt) / 60_000))) });
  return t(`plans.step.${s.state}`);
}

export interface StepModelResolved {
  engine: Harness;
  model: string | null;
  effort: Effort | null;
  overridden: boolean;
}

/** Resolves a step's engine, model and effort:
 *  - Started/ended/dropped steps (`!canEditRouting` or non-todo) strictly show their recorded run model (`actual`), never mutable role cards.
 *  - Editable `todo` steps check `routing` -> `defaultRouting` / role card preset -> catalog model fallback (no bare "predefinito" when a model is known). */
export function resolveStepRouting(
  step: Pick<PlanStepView, 'role' | 'preset' | 'routing' | 'actual' | 'defaultRouting'> & Partial<Pick<PlanStepView, 'state' | 'canEditRouting'>>,
  profiles: readonly AgentProfile[],
  models?: readonly AgentModelChoice[],
): StepModelResolved | null {
  const isTodo = step.canEditRouting !== undefined ? step.canEditRouting : (step.state === undefined || step.state === 'todo');
  if (!isTodo) {
    if (step.actual) {
      return {
        engine: step.actual.engine,
        model: step.actual.model,
        effort: step.actual.effort ?? null,
        overridden: !!step.routing,
      };
    }
    if (step.routing) {
      return {
        engine: step.routing.engine ?? 'claude',
        model: step.routing.model ?? null,
        effort: step.routing.effort ?? null,
        overridden: true,
      };
    }
    return null;
  }
  const roleId = step.role ?? 'strategist';
  const profile = profiles.find(p => p.id === roleId) ?? null;
  const presetKey = step.preset ?? 'base';
  const levelFirst = profile?.levels?.[presetKey]?.[0];
  const presetPick = profile
    ? (levelFirst ?? cardPresets({ model: profile.model, ...(profile.effort ? { effort: profile.effort } : {}), ...(profile.presets ? { presets: profile.presets } : {}) })[presetKey])
    : null;
  let baseEngine = levelFirst?.engine ?? profile?.engine;
  let baseModel = presetPick?.model ?? profile?.model ?? null;
  let baseEffort = presetPick?.effort ?? profile?.effort ?? null;
  if (baseModel === null && step.defaultRouting) {
    baseEngine = step.defaultRouting.engine;
    baseModel = step.defaultRouting.model;
    baseEffort = baseEffort ?? step.defaultRouting.effort ?? null;
  } else if (!baseEngine && step.defaultRouting) {
    baseEngine = step.defaultRouting.engine;
    baseModel = step.defaultRouting.model;
    baseEffort = step.defaultRouting.effort ?? null;
  }
  const pickEngine = step.routing?.engine ?? baseEngine ?? 'claude';
  const engineChoice = models?.find(m => m.engine === pickEngine);
  if (!step.routing && baseModel === null && engineChoice?.models.length) {
    const firstModel = engineChoice.models[0]!;
    baseModel = firstModel.id;
    baseEffort = baseEffort ?? firstModel.defaultEffort ?? null;
  }
  if (step.routing) {
    const model = step.routing.model !== undefined ? step.routing.model : baseModel;
    const modelMeta = model ? engineChoice?.models.find(m => m.id === model) : undefined;
    const effort = step.routing.effort !== undefined
      ? step.routing.effort
      : (step.routing.model !== undefined ? (modelMeta?.defaultEffort ?? null) : baseEffort);
    return { engine: pickEngine, model, effort, overridden: true };
  }
  if (!baseEngine) return null;
  return { engine: baseEngine, model: baseModel, effort: baseEffort, overridden: false };
}

/** The heading of a turn: «Turno 2 · 5 insieme · 3 al lavoro, 2 fatti» for steps that run together, counted live. */
export function turnLabel(g: Pick<PlanTurn, 'turn' | 'steps' | 'together'>): string {
  if (!g.together) return t('plans.turn', { n: g.turn });
  const n = (state: PlanStepView['state']) => g.steps.filter(s => s.state === state).length;
  const parts = ([[n('now'), 'working'], [n('done') + n('partial'), 'done'], [n('blocked'), 'blocked'], [n('todo'), 'idle']] as const).filter(([k]) => k > 0).map(([k, key]) => t(`plans.turn.live.${key}`, { n: k }));
  return `${t('plans.turn.together', { n: g.turn, k: g.steps.length })}${parts.length ? ` · ${parts.join(', ')}` : ''}`;
}
