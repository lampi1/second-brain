// German (de-AT) UI texts of the Memoria hub (ADR 0122): the same keys as memory-hub.it.ts (typed by it), spread into
// de.ts. Glossary: Gedächtnis, Regeln, Skills (der Skill), Skripte, Abfragen, Ideen, Lernen, Wartung, Agenten,
// Vorschläge.
import type { memoryHubIt } from './memory-hub.it';
type N = { n: number };
export const memoryHubDe: typeof memoryHubIt = {
  'mh.eyebrow': 'Das Gehirn, gerade jetzt',
  'mh.lead': 'Das Tagebuch, die Artifacts, die Skills mit allen ihren Dateien und die Vorschläge der Wartung zum Entscheiden. Es aktualisiert sich selbst, während die Agenten arbeiten.',
  'mh.pulseLabel': 'Live-Zähler',
  'mh.pulse.proposals': 'Offene Vorschläge', 'mh.pulse.proposalsHelp': 'Die Vorschläge, die auf dein Ja oder Nein warten: sie öffnen sich unter Vorschläge.',
  'mh.pulse.working': 'Agenten bei der Arbeit', 'mh.pulse.workingHelp': 'Die offenen Arbeits-Chats, die gerade laufen (ohne Orchestrator).',
  'mh.pulse.waiting': 'Warten auf dich', 'mh.pulse.waitingHelp': 'Die Chats, die auf eine Antwort von dir warten: eine Frage oder eine Berechtigung.',
  'mh.pulse.changes': 'Änderungen in 24 Stunden', 'mh.pulse.changesHelp': 'Was das Brain in den letzten 24 Stunden geändert hat (Skills, Regeln, Gedächtnis, Rollen, Skripte), ohne die rückgängig gemachten: Details im Log.',

  'mh.activity': 'Letzte Änderungen',
  'mh.activityEmpty': 'Noch keine Änderung: sie erscheinen hier, sobald die Wartung oder du etwas ändert.',
  'mh.ago.now': 'jetzt', 'mh.ago.min': (p: N) => `vor ${p.n} Min.`, 'mh.ago.hours': (p: N) => (p.n === 1 ? 'vor 1 Stunde' : `vor ${p.n} Stunden`), 'mh.ago.days': (p: N) => (p.n === 1 ? 'gestern' : `vor ${p.n} Tagen`),
  'mh.tabsLabel': 'Bereiche des Gedächtnisses',
  'mh.tab.proposte': 'Vorschläge', 'mh.tab.skill': 'Skills', 'mh.tab.file': 'Tagebuch',
  'mh.badge': (p: N) => (p.n === 1 ? '1 offener Vorschlag' : `${p.n} offene Vorschläge`),
  'mb.lead': (p: N) => `${p.n === 1 ? 'Ein Dokument' : `${p.n} Dokumente`} des Gedächtnisses außerhalb der Skills: was du gerade machst, das Tagebuch Tag für Tag, die Fehler der KI und die Notizen. Durchsuch alles, öffne, was du brauchst.`,
  'mb.lead0': 'Das Gedächtnis außerhalb der Skills: was du gerade machst, das Tagebuch, die Fehler der KI und die Notizen.',
  'mb.search': 'Tagebuch, Fehler, Notizen durchsuchen…', 'mb.searchLabel': 'Gedächtnis durchsuchen', 'mb.clear': 'Suche löschen',
  'mb.shelfLabel': 'Was zeigen', 'mb.shelf.all': 'Alles', 'mb.shelf.diary': 'Tagebuch', 'mb.shelf.errors': 'Fehler', 'mb.shelf.notes': 'Notizen',
  'mb.kind.now': 'Jetzt', 'mb.kind.journal': 'Tagebuch', 'mb.kind.ideas': 'Ideen', 'mb.kind.errors': 'Fehler', 'mb.kind.knowledge': 'Notiz', 'mb.kind.shared': 'Gemeinsam', 'mb.kind.agent': 'Altes Gedächtnis',
  'mb.title.now': 'Jetzt', 'mb.title.ideas': 'Ideen', 'mb.title.errors': 'Fehler der KI',
  'mb.group.Clienti': 'Kunden', 'mb.group.Ambienti': 'Umgebungen', 'mb.group.Persone': 'Personen', 'mb.group.Riferimenti': 'Referenzen',
  'mb.omitted': (p: N) => `${p.n} ältere Tagebuchtage nicht gezeigt: der Viewer öffnet sie`,
  'mb.count': (p: { shown: number; n: number }) => (p.shown === p.n ? (p.n === 1 ? '1 Dokument' : `${p.n} Dokumente`) : `${p.shown} von ${p.n} Dokumenten`),
  'mb.matches': (p: N) => (p.n === 1 ? '1 Zeile gefunden' : `${p.n} Zeilen gefunden`),
  'mb.empty': 'Noch nichts: now.md, das Tagebuch, ideas.md und ai-errors.md entstehen bei der ersten Nutzung und erscheinen hier.',
  'mb.emptySearch': 'Nichts passt zur Suche.',
  'mb.open': 'Im Viewer öffnen', 'mb.truncated': 'Die Datei ist lang: hier ist ihr erster Teil, der Viewer öffnet sie ganz.',
  'mb.noBrain': 'Wähle zuerst den Brain-Ordner.', 'mb.loadError': 'Das Gedächtnis wurde nicht geladen:',
};
