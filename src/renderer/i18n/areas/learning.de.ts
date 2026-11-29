// German (de-AT) texts of the evidence layer (ADR 0109): the claim line under each change in the maintenance panels.
// Same keys as learning.it.ts (the source). Spread into de.ts.
import type { learningIt } from './learning.it';
type N = { n: number };
export const learningDe: typeof learningIt = {
  'learn.v.aiuta': 'Hilft', 'learn.v.nessun-effetto': 'Keine Wirkung', 'learn.v.raccolta': 'Sammelt', 'learn.v.peggiora': 'Schlechter', 'learn.v.annullato': 'Rückgängig',
  'learn.hyp.fewer': 'Hypothese: senkt die Korrekturen pro Run',
  'learn.hyp.not-more': 'Hypothese: erhöht die Korrekturen pro Run nicht',
  'learn.scopeAll': 'jede Rolle',
  'learn.scope': (p: { roles: string }) => `gemessen an ${p.roles}`,
  'learn.scopeSkill': (p: { skill: string }) => `, nur die Runs, die «${p.skill}» laden`,
  'learn.claim.diff': (p: { d: string; n: number; low: string; high: string }) => `${p.d} Korrekturen pro Run über ${p.n} (90-%-KI ${p.low} bis ${p.high})`,
  'learn.claim.before': (p: { mean: string; n: number }) => `vorher ${p.mean} über ${p.n}`,
  'learn.claim.collecting': (p: { n: number; need: number }) => `sammelt ${p.n}/${p.need}`,
  'learn.claim.next': (p: { need: number }) => `nächster Prüfpunkt bei ${p.need}`,
  'learn.claim.noBaseline': (p: N) => `Nur ${p.n} messbare Runs vor der Änderung: Ein Vergleich braucht 20, also bekommt diese kein Urteil.`,
  'learn.claim.undone': 'vor einem Urteil rückgängig gemacht',
};
