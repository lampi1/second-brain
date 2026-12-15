// German (de-AT) catalogue overview strings; parity checked against the Italian source (catalog.it.ts).
import type { catalogIt } from './catalog.it';
export const catalogDe: typeof catalogIt = {
  'runs.version': 'Beim Start festgelegte Version',
  'runs.auto': 'Vom Orchestrator gestartet',
  'catalog.title': 'Agenten',
  'catalog.intro': 'Jede Arbeit geht an eine dieser Rollen: Der Orchestrator delegiert sie, und eine Rolle kann ihrerseits an sichtbare Chats unter ihrem eigenen delegieren. Du kannst Anweisungen, Engine, Modell, Tools und Skills ändern; „Standard wiederherstellen“ stellt das Original her.',
  'catalog.subtitle': 'Die Rollen deines Teams, was sie tun und die beobachteten Ergebnisse.',
  'catalog.runs': 'Beendete Runs',
  'catalog.success': 'Geprüfter Erfolg',
  'catalog.cost': 'Mediankosten / Run', 'catalog.last': 'Letzter beobachteter Start', 'catalog.unknown': 'Nicht verfügbar',
  'catalog.samples': ({ n, total }) => `${n} von ${total} Runs`,
  'catalog.note': 'Die Statistik umfasst bekannte Versionen. Erfolg zählt nur geprüfte Ergebnisse; der letzte Start umfasst verfügbare Chats. Fehlende Daten bedeuten nicht null.',
  'catalog.costs': 'Kosten', 'catalog.costPerWin': 'Kosten / geprüfter Erfolg',
  'catalog.costsRuns': ({ n }) => n === 1 ? '1 beendeter Run' : `${n} beendete Runs`,
  'catalog.costsNone': 'Noch kein beendeter Run: Kosten erscheinen ab dem ersten.',
  'catalog.costsWhy.noWins': 'Kosten pro Erfolg: noch kein geprüfter Erfolg.',
  'catalog.costsWhy.noTotal': 'Kosten pro Erfolg: Die Summe der ältesten Runs fehlt; sie erscheint mit den nächsten.',
  'catalog.costsWhy.partial': ({ n, total }) => `Kosten pro Erfolg: Die Kosten sind nur für ${n} von ${total} Runs bekannt.`,
  'catalog.costsHelp': 'Mediankosten: Die Hälfte der beendeten Runs mit bekannten Kosten war billiger. Kosten pro geprüftem Erfolg: die Kosten aller beendeten Runs geteilt durch die geprüft erfolgreichen. Zu API-Listenpreisen: Mit einem Abo ist das nicht, was du zahlst.',
  'catalog.metricsError': 'Statistik nicht verfügbar. Versuch es noch einmal.', 
  // the built-in roles' purpose (name, purpose and character always come from the role: lib/role-text.ts)
  'catalog.purpose.orchestrator': 'Koordiniert die Arbeit: verwaltet Pläne, delegiert an die passenden Rollen und hält dich über den Stand auf dem Laufenden.',
  'catalog.purpose.strategist': 'Zerlegt große Ziele in mehrstufige Pläne und gibt die Teile an die passenden Rollen.',
  'catalog.purpose.scout': 'Sucht und prüft Fakten: Code, Logs, Web und Seiten, ohne etwas zu ändern.',
  'catalog.purpose.artisan': 'Macht die Änderungen: Code, Dateien, Dokumente, Notizen im Gedächtnis und Nachrichtenentwürfe mit deiner Freigabe.',
  'catalog.purpose.sentinel': 'Prüft: führt Tests und Kontrollen aus oder beurteilt das Ergebnis anhand der Belege, wenn nichts auszuführen ist, und sagt, was besteht und was nicht.',
};
