// Role cards of the Agenti catalogue (components/AgentCatalogCard.tsx, AgentCatalogPage.tsx): short metric labels,
// status, details toggle and the team summary, in Italian. English counterpart in agents-grid.en.ts (ADR 0057).
export const agentsGridIt = {
  'agentsGrid.runs': 'Concluse', 'agentsGrid.open': 'In corso', 'agentsGrid.cost': 'Costo',
  'agentsGrid.working': 'Al lavoro','agentsGrid.openProfile': 'Modifica il ruolo', 'agentsGrid.count': ({ n }: { n: number }) => n === 1 ? '1 ruolo' : `${n} ruoli`,
  'agentsGrid.workingCount': ({ n }: { n: number }) => `${n} al lavoro`,
  'agentsGrid.trialCount': ({ n }: { n: number }) => `${n} in prova`,
  'agentsGrid.wins': ({ n }: { n: number }) => n === 1 ? '1 riuscito verificato' : `${n} riusciti verificati`,
  'agentsGrid.success': 'Riuscite',
  'agentsGrid.successFew': ({ n, min }: { n: number; min: number }) => `Troppo pochi esiti verificati: ${n} su ${min}`,
  'agentsGrid.successNote': ({ n, min }: { n: number; min: number }) => `verificati: ${n} su ${min} necessari`,
  'agentsGrid.successHelp': ({ min }: { min: number }) => `La quota dei lavori conclusi con un esito verificato, tuo o di una revisione indipendente, che sono riusciti; un parziale vale mezzo. Sotto ${min} esiti verificati nessuna percentuale: solo quanti sono su ${min}. Diversa da Performance, che pesa anche i voti dell’Orchestrator e dei revisori.`,
  'agentsGrid.costHelp': 'Il costo mediano di un lavoro concluso: metà dei lavori è costata meno, metà di più. Conta solo i lavori di cui il motore riporta il costo.',
  'agentsGrid.medianTime': 'Tempo',
  'agentsGrid.medianTimeFull': 'Tempo mediano di esecuzione',
};
