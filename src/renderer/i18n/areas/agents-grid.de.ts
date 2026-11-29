// German (de-AT) role cards of the Agenti catalogue; parity checked against the Italian source (agents-grid.it.ts).
import type { agentsGridIt } from './agents-grid.it';
export const agentsGridDe: typeof agentsGridIt = {
  'agentsGrid.runs': 'Beendet', 'agentsGrid.open': 'Offen', 'agentsGrid.cost': 'Kosten',
  'agentsGrid.working': 'Arbeitet','agentsGrid.openProfile': 'Rolle bearbeiten', 'agentsGrid.count': ({ n }) => n === 1 ? '1 Rolle' : `${n} Rollen`,
  'agentsGrid.workingCount': ({ n }) => n === 1 ? '1 arbeitet' : `${n} arbeiten`,
  'agentsGrid.trialCount': ({ n }) => `${n} auf Probe`,
  'agentsGrid.wins': ({ n }) => n === 1 ? '1 geprüfter Erfolg' : `${n} geprüfte Erfolge`,
  'agentsGrid.success': 'Erfolg',
  'agentsGrid.successFew': ({ n, min }: { n: number; min: number }) => `Zu wenige geprüfte Ergebnisse: ${n} von ${min}`,
  'agentsGrid.successNote': ({ n, min }: { n: number; min: number }) => `geprüft: ${n} von ${min} nötig`,
  'agentsGrid.successHelp': ({ min }: { min: number }) => `Der Anteil der beendeten Aufgaben mit geprüftem Ergebnis, von dir oder einem unabhängigen Review, die gelungen sind; ein Teilerfolg zählt halb. Unter ${min} geprüften Ergebnissen kein Prozentwert: nur wie viele von ${min}. Anders als Performance, die auch die Stimmen des Orchestrators und der Prüfer gewichtet.`,
  'agentsGrid.costHelp': 'Die Mediankosten eines beendeten Runs: Die Hälfte der Runs kostet weniger, die Hälfte mehr. Es zählen nur Runs, deren Engine Kosten meldet.',
  'agentsGrid.medianTime': 'Zeit',
  'agentsGrid.medianTimeFull': 'Mediane Ausführungszeit',
};
