// English texts of the evidence layer (ADR 0109): the claim line under each change in the maintenance panels.
// Same keys as learning.it.ts (the source). Spread into en.ts.
import type { learningIt } from './learning.it';
type N = { n: number };
export const learningEn: typeof learningIt = {
  'learn.v.aiuta': 'Helps', 'learn.v.nessun-effetto': 'No effect', 'learn.v.raccolta': 'Collecting', 'learn.v.peggiora': 'Worse', 'learn.v.annullato': 'Undone',
  'learn.hyp.fewer': 'Hypothesis: lowers the corrections per run',
  'learn.hyp.not-more': 'Hypothesis: does not raise the corrections per run',
  'learn.scopeAll': 'every role',
  'learn.scope': (p: { roles: string }) => `measured on ${p.roles}`,
  'learn.scopeSkill': (p: { skill: string }) => `, only the runs that load «${p.skill}»`,
  'learn.claim.diff': (p: { d: string; n: number; low: string; high: string }) => `${p.d} corrections per run over ${p.n} (90% CI ${p.low} to ${p.high})`,
  'learn.claim.before': (p: { mean: string; n: number }) => `before ${p.mean} over ${p.n}`,
  'learn.claim.collecting': (p: { n: number; need: number }) => `collecting ${p.n}/${p.need}`,
  'learn.claim.next': (p: { need: number }) => `next checkpoint at ${p.need}`,
  'learn.claim.noBaseline': (p: N) => `Only ${p.n} measurable runs before the change: a comparison needs 20, so this one will not get a verdict.`,
  'learn.claim.undone': 'undone before a verdict',
};
