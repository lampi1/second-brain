// German (de-AT) "?" explanations spread across the app; parity checked against the Italian source (explain.it.ts).
import type { explainIt } from './explain.it';
export const explainDe: typeof explainIt = {
  'explain.orch.title': 'Was der Orchestrator ist',
  'explain.orch.p1': 'Der Chat, der die Arbeit koordiniert: Er versteht, was du willst, teilt es in Aufgaben auf, startet die passenden Agenten aus dem Katalog und beantwortet ihre Post. Du kannst mehrere haben.',
  'explain.orch.p2': 'Der Status neben seinem Namen: „hört zu“ ist bereit für dich, „arbeitet“ antwortet oder koordiniert, „wartet auf dich“ hat eine Frage an dich, „in der Warteschlange“ heißt, deine Nachricht geht raus, wenn der Turn endet.',
  'explain.orch.p3': '„Details und Mitwirkende“ zeigt sein Profil und wer für ihn arbeitet: Die Zahl zählt die Mitwirkenden (Kind-Chats und Subagenten), die gerade für ihn arbeiten.',
  'explain.strip.title': 'Wie man eine Leiste liest',
  'explain.strip.p1': 'Modell und Kosten: das Modell des Chats und was er bisher verbraucht hat, die Summe seiner Turns. „≈“ heißt Schätzung (ein Turn läuft noch, oder Cursors Kostenbuch); „Kosten k. A.“, dass die Engine sie nicht meldet.',
  'explain.strip.p2': '„Arbeit N Min.“: die Zeit, die der Agent wirklich gearbeitet hat, ohne Warten auf dich, Berechtigungen oder die Warteschlange. Dann der Ordner, in dem er arbeitet.',
  'explain.strip.p3': 'Der Zähler rechts: wie viel Text der Chat enthält (Tausende Tokens, „~“ wenn geschätzt); der Balken ist der schon genutzte Anteil des Modellfensters. Wenn es fast voll ist, fasst Claude die Unterhaltung von selbst zusammen.',
  'explain.strip.p4': '„v2“ ist die Rollenversion, die läuft, „auto“ heißt, der Orchestrator hat ihn gestartet.',
  'explain.toasts.title': 'Dringend oder normal',
  'explain.toasts.p1': 'Dringend: ein Chat, der auf dich wartet, eine Frage an dich, eine Anmeldung, die neu nötig ist, ein Chat, der mit Fehler endete, das aufgebrauchte Budget. Normal: auch andere Neuigkeiten, etwa ein beendeter Run. Windows-Benachrichtigungen erscheinen nur, wenn die App nicht im Vordergrund ist, und gleichzeitige Neuigkeiten werden zu einer Benachrichtigung.',
  'explain.stall.title': 'Wann ein Kind-Chat „hängt“',
  'explain.stall.p1': 'Ein Kind-Chat, der arbeitet (nicht auf dich wartet, Ergebnis noch nicht geliefert) und in diesen Minuten nichts produziert, keinen Text, keine Tools, keine Statusänderung, gilt als hängend.',
  'explain.stall.p2': 'Sein Elternchat sieht das, wenn er seine Kinder prüft (agent_children: „stalled“ mit den stillen Minuten), und kann ihn mit einer Nachricht anstupsen oder schließen. Die App schließt ihn nie von selbst.',
  'explain.skills.title': 'Was ein Skill ist',
  'explain.skills.p1': 'Ein Skill ist, wie eine Arbeit gemacht wird, einmal aufgeschrieben (ein Paket: SKILL.md plus Skripte, Referenzen und Dateien) und von einem Agenten nur bei Bedarf geladen. Rollen sind, wer arbeitet, Skills sind, wie.',
  'explain.skills.p2': 'Der Tab Rollen zeigt, welche Rollen ihn bei jedem Start laden; der Orchestrator hat alle, und „/name“ ruft ihn in jedem Chat auf. Jede Änderung, deine, die des Orchestrators oder der Wartung, kommt mit „Rückgängig“ in den Verlauf.',
  'explain.team.title': 'Was diese Zahlen sagen',
  'explain.team.p1': '„Arbeitet“: Rollen mit mindestens einem gerade offenen Chat. „Auf Probe“: Rollen mit einer neuen Version auf Probe, die mit der vorigen verglichen wird, bevor sie bleibt.',
  'explain.team.p2': 'Auf jeder Karte: beendete Runs, Zeit, Erfolg (nur geprüfte Ergebnisse) und Mediankosten; das „?“ daneben zeigt jeweils die genaue Formel.',
};
