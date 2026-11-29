// Italian texts of the evidence layer (ADR 0109): the claim line under each change in the maintenance panels (the
// «Apprendimento» page left with ADR 0379). Spread into it.ts; learning.en.ts has the same keys (typed by this object).
type N = { n: number };
export const learningIt = {
  'learn.v.aiuta': 'Aiuta', 'learn.v.nessun-effetto': 'Nessun effetto', 'learn.v.raccolta': 'In raccolta', 'learn.v.peggiora': 'Peggiora', 'learn.v.annullato': 'Annullata',
  'learn.hyp.fewer': 'Ipotesi: riduce le correzioni per esecuzione',
  'learn.hyp.not-more': 'Ipotesi: non aumenta le correzioni per esecuzione',
  'learn.scopeAll': 'tutti i ruoli',
  'learn.scope': (p: { roles: string }) => `misurata su ${p.roles}`,
  'learn.scopeSkill': (p: { skill: string }) => `, solo le esecuzioni che caricano «${p.skill}»`,
  'learn.claim.diff': (p: { d: string; n: number; low: string; high: string }) => `${p.d} correzioni per esecuzione su ${p.n} (IC 90% da ${p.low} a ${p.high})`,
  'learn.claim.before': (p: { mean: string; n: number }) => `prima ${p.mean} su ${p.n}`,
  'learn.claim.collecting': (p: { n: number; need: number }) => `in raccolta ${p.n}/${p.need}`,
  'learn.claim.next': (p: { need: number }) => `prossima tappa a ${p.need}`,
  'learn.claim.noBaseline': (p: N) => `Prima del cambiamento solo ${p.n} esecuzioni misurabili: servono 20 per un confronto, questo non avrà un verdetto.`,
  'learn.claim.undone': 'annullata prima di un verdetto',
};
