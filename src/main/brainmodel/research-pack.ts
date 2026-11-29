// The research's data pack (ADR 0132; skills only since ADR 0379), built at zero tokens from what the app already keeps:
// the jobs of the last 30 days (outcome, cost, time, corrections, skills used), the brain's skills with how often they
// were used, its rules, the changes of the period and the findings already proposed (so a research never proposes again
// what the user rejected), the user's repeated requests (repeats.ts, filled by research.ts) and the «decisions» section
// (ADR 0193: the user's yes / no / undo on each Proposte group). The research chat reads it by section through
// maintenance_pack (research-tools.ts). Also the free cleanup's zero-token forget candidates: brain skills no job used
// in 60 days. Pure. Used by research.ts; tests: test/unit/brainmodel/research.test.ts.
import type { AgentRun } from '../../shared/agents';
import type { BrainModelState, BrainSkill } from '../../shared/brain-model';
import type { ResearchForget, ResearchProposal } from '../../shared/maintenance-research';
import type { ProposalGroupPolicy } from '../../shared/proposals';

export const PACK_SECTIONS = ['summary', 'repeats', 'conversations', 'skills', 'runs', 'rules', 'changes', 'past', 'decisions', 'context'] as const;
export type PackSection = (typeof PACK_SECTIONS)[number];
export type Pack = Record<PackSection, string>;

const DAY = 86_400_000;
export const PACK_DAYS = 30;
/** A section never passes this (the tool's answer stays readable in one turn). */
const MAX_SECTION = 24_000;
/** Forget: a brain skill no job used for this long, made at least FORGET_AGE ago. */
export const FORGET_IDLE_DAYS = 60;
const FORGET_AGE_DAYS = 30;

export interface PackInput {
  now: number;
  runs: readonly AgentRun[];
  state: BrainModelState;
  past: readonly ResearchProposal[];
  appVersion: string;
  /** the Proposte ledger's policy per group (ADR 0193); absent = no ledger read */
  decisions?: readonly ProposalGroupPolicy[];
}

const one = (s: string | undefined | null, n: number): string => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const day = (ms: number | null | undefined): string => (ms ? new Date(ms).toISOString().slice(0, 10) : '—');
const usd = (n: number | null | undefined): string => (n === null || n === undefined ? '?' : `${n.toFixed(2)}$`);
const cut = (s: string): string => (s.length > MAX_SECTION ? `${s.slice(0, MAX_SECTION)}\n… (cut: ${s.length - MAX_SECTION} more characters)` : s);
const verdictOf = (r: AgentRun): string => r.outcome?.verdict ?? (r.endedAt ? 'unknown' : 'open');
const corrected = (r: AgentRun): number => (r.corrections?.tagged ?? 0) + (r.corrections?.afterReport ?? 0);

/** When each skill was last used by a job, and how many jobs used it, in the runs given. */
export function skillUse(runs: readonly AgentRun[]): Map<string, { last: number; uses: number }> {
  const out = new Map<string, { last: number; uses: number }>();
  for (const r of runs) for (const s of new Set([...(r.tags?.skills ?? []), ...(r.skillSuggestions?.used ?? [])])) {
    const at = r.endedAt ?? r.startedAt, cur = out.get(s);
    out.set(s, { last: Math.max(cur?.last ?? 0, at), uses: (cur?.uses ?? 0) + 1 });
  }
  return out;
}

/** The brain skills to propose forgetting: in the brain (not the user's own), made long enough ago, used by no job for
 *  FORGET_IDLE_DAYS. Only when the app has jobs with skill tags to judge by (a new install proposes nothing). */
export function forgetCandidates(skills: readonly BrainSkill[], runs: readonly AgentRun[], now: number): (ResearchForget & { description: string; usedBy: string[] })[] {
  const window = runs.filter(r => (r.endedAt ?? r.startedAt) >= now - FORGET_IDLE_DAYS * DAY);
  if (!window.some(r => r.tags)) return [];
  const used = skillUse(runs);
  return skills
    .filter(s => s.home === 'brain' && s.changedAt !== null && s.changedAt < now - FORGET_AGE_DAYS * DAY)
    .filter(s => (used.get(s.name)?.last ?? 0) < now - FORGET_IDLE_DAYS * DAY)
    .map(s => ({ what: 'skill' as const, name: s.name, lastUsed: used.get(s.name)?.last ?? null, uses: 0, description: s.description, usedBy: s.usedBy }));
}

export function buildPack(i: PackInput): Pack {
  const since = i.now - PACK_DAYS * DAY;
  const runs = i.runs.filter(r => r.startedAt >= since && r.source !== 'oneshot');
  const ended = runs.filter(r => r.endedAt);

  // jobs: the notable ones in full (failed, partial, corrected, blocked), the rest only counted
  const notable = ended.filter(r => ['fail', 'partial'].includes(verdictOf(r)) || corrected(r) > 0 || r.report?.outcome === 'blocked')
    .sort((a, b) => b.startedAt - a.startedAt).slice(0, 80);
  const runLine = (r: AgentRun) => [
    `- ${r.runId} · ${r.agentId} · ${day(r.startedAt)} · ${verdictOf(r)} · ${usd(r.costUsd)} · ${r.executionMs ? `${Math.round(r.executionMs / 60_000)} min` : '? min'} · chat ${r.chatId}`,
    `  goal: ${one(r.goal, 200)}`,
    corrected(r) ? `  corrections by the user: ${corrected(r)}` : '',
    r.tags?.skills.length ? `  skills: ${r.tags.skills.join(', ')}` : '',
    r.report ? `  report (${r.report.outcome}): ${one(r.report.summary, 240)}` : '',
  ].filter(Boolean).join('\n');

  const used = skillUse(runs);
  const skillLines = i.state.skills.map(s => {
    const u = used.get(s.name);
    return `- ${s.name} [${s.home}] ${s.rel ?? ''} · ${s.lines} lines · used by ${u?.uses ?? 0} jobs in ${PACK_DAYS} days${u ? `, last ${day(u.last)}` : ''} · declared by ${s.usedBy.join(', ') || 'no role'} · changed ${day(s.changedAt)}${s.madeBy ? ` by ${s.madeBy}` : ''}\n  ${one(s.description, 200)}`;
  });
  const ruleLines = i.state.rules.map(r => `- ${r.file} · ${r.title} · loaded ${r.loaded} · ${r.lines} lines\n  ${one(r.summary, 200)}`);
  const changes = i.state.changes.filter(c => c.at >= since && c.kind === 'skill');
  const changeLines = changes.map(c => `- ${day(c.at)} · ${c.job} · ${c.action} ${c.target} · ${one(c.summary, 160)}${c.rolledBackAt ? ' · UNDONE by the user' : ''}`);
  const pastLines = i.past.filter(p => p.at >= i.now - 90 * DAY && (p.kind === 'skill' || p.kind === 'forget')).map(p => `- ${day(p.at)} · ${p.kind} · ${p.state} · ${one(p.title, 140)}`);

  const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
  const MODE: Record<ProposalGroupPolicy['mode'], string> = { never: 'always asked', ask: 'asked', auto: 'applied by itself, with Annulla' };
  const decisionLines = (i.decisions ?? []).filter(p => (p.group === 'skill' || p.group === 'forget') && (p.n > 0 || p.autoN > 0)).map(p =>
    `- ${p.group}${p.source ? ` from ${p.source}` : ''}: ${MODE[p.mode]} · ${p.n} decisions: approved ${p.yes}, rejected ${p.no - p.undone}, undone after approval ${p.undone} · approve rate low bound ${pct(p.low)} · auto-applied ${p.autoN}, undone ${p.autoUndone}`);

  const summary = [
    `Data pack of second-brain ${i.appVersion}, ${day(i.now)}: the last ${PACK_DAYS} days.`,
    `Jobs: ${runs.length} started, ${ended.length} ended · corrected by the user ${ended.filter(r => corrected(r) > 0).length}.`,
    `Brain: ${i.state.skills.length} skills (${i.state.skills.filter(s => s.home === 'brain').length} in the brain), ${changes.length} skill changes in the period (${changes.filter(c => c.rolledBackAt).length} undone by the user).`,
    `Skill findings already proposed (90 days): ${pastLines.length}. Never propose again what was rejected or undone unless new data says otherwise (say which).`,
    'Sections: repeats (the user\'s requests that came back), conversations (the chats since the previous maintenance), lessons (lines roles noted for a skill), skills (with their use), runs (failed, partial, corrected jobs), rules, changes (skill changes of the period), past, decisions, context (me.md, ai-errors.md).',
  ].join('\n');

  return {
    summary,
    repeats: 'No repeated requests computed for this pack.',
    conversations: 'No chat inventory for this pack.',
    context: 'Read me.md and ai-errors.md before proposing; unavailable files are not evidence of absence.',
    runs: cut([`Notable jobs (failed, partial, corrected or blocked), newest first: ${notable.length} of ${ended.length}.`, ...notable.map(runLine)].join('\n')),
    skills: cut(['Skills (brain = in the brain folder; user = the user\'s own, never proposed for removal):', ...skillLines].join('\n')),
    rules: cut(['Rule files (a skill never repeats what a rule loaded in every job already says):', ...ruleLines].join('\n')),
    changes: cut(['Skill changes of the period (maintenance and the user):', ...changeLines].join('\n')),
    past: cut(['Skill findings already proposed (newest last):', ...pastLines].join('\n')),
    decisions: cut(['How the user decided the skill cards:', ...(decisionLines.length ? decisionLines : ['- no decision recorded yet'])].join('\n')),
  };
}
