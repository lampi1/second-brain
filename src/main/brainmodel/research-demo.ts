// The demo's maintenance findings (ADR 0132, skills only since ADR 0379): a few made-up cards of a past research,
// written once into the real store (a skill section, the never-used «pulizia-ambiente» to forget, a bug from the logs
// with its issue already written), and the canned finding a research started in the demo proposes while its demo chat
// answers. Used by demo-wiring.ts.
import type { ResearchProposal } from '../../shared/maintenance-research';
import type { ResearchStore } from './research-store';

type Card = Omit<ResearchProposal, 'id' | 'at' | 'state'>;
const PAST = 'demo-research';

export const DEMO_RESEARCH: readonly Card[] = [
  { chatId: PAST, kind: 'skill', title: 'Note di rilascio: il formato che l\'utente corregge sempre',
    adds: 'Una sezione nella skill «note-di-rilascio»: titoli per area, al massimo 5 righe ciascuno, niente nomi di branch.',
    removes: '', why: 'Le ultime 3 note di rilascio sono state riscritte dall\'utente nello stesso modo (titoli per area, niente branch).',
    evidence: ['run artisan-08, artisan-14, artisan-21', 'skill note-di-rilascio: 3 usi, 3 correzioni'], sources: [],
    expected: 'Le prossime note escono già nel formato giusto.', risk: 'Nessuno: tocca solo questa skill.',
    change: { target: 'skill', name: 'note-di-rilascio', text: 'Scrivi le note per area (un titolo per area), al massimo 5 righe per area. Mai nomi di branch o di commit.' } },
  { chatId: PAST, kind: 'forget', title: 'Dimenticare la skill «pulizia-ambiente»',
    adds: '', removes: 'La skill «pulizia-ambiente»: nessun ruolo la carica e nessun lavoro l\'ha usata da quando l\'app tiene il conto.',
    why: '0 usi in 60 giorni su 42 lavori: occupa posto nella scelta delle skill senza aiutare.', evidence: ['skill pulizia-ambiente: 0 usi in 60 giorni'], sources: [],
    expected: 'Una skill in meno tra cui scegliere.', risk: 'Se servisse ancora, «Annulla» la rimette com\'era.',
    forget: { what: 'skill', name: 'pulizia-ambiente', lastUsed: null, uses: 0 } },
  { chatId: PAST, kind: 'app-bug', title: 'La lettura delle novità di DevOps fallisce con HTTP 503',
    adds: '', removes: 'L\'errore «Lettura delle novità failed» che torna ogni ora.', why: 'Nei log dell\'app: 12 errori uguali in 2 giorni, sempre sulla query wiql.',
    evidence: ['task | Lettura delle novità failed | Error: HTTP 503 on wiql ×12'], sources: [], expected: '', risk: '',
    issue: { title: 'Tasks: DevOps news read fails with HTTP 503 on wiql and is retried every hour', labels: ['bug'],
      body: '**What happens**\n\nThe Azure DevOps news read fails with `HTTP 503 on wiql` and the app retries it every hour, logging the same error.\n\n**Evidence**\n\n- log group `task | Lettura delle novità failed | Error: HTTP 503 on wiql`, 12 times in 2 days\n\n**Proposal**\n\nBack off after a 503 (15, 30, 60 minutes) and show the connector as «non raggiungibile» instead of logging each retry.\n\n**To verify**\n\nWith the service down, the log shows one line per back-off step, not one per hour.' } },
];

/** Written once (an empty store): the cards above, as a past research made them. */
export function writeDemoResearch(store: ResearchStore, now: number): void {
  if (store.all().length || store.runs().length) return;
  for (const c of DEMO_RESEARCH) store.add(c);
  store.saveRun({ chatId: PAST, startedAt: now - 3 * 86_400_000, endedAt: now - 3 * 86_400_000 + 14 * 60_000, harness: 'claude', model: 'opus', effort: 'xhigh', capUsd: 20, costUsd: 2.4, state: 'done', proposals: DEMO_RESEARCH.length });
}

/** What a research started in the demo proposes while its chat answers. */
export const DEMO_LIVE: readonly Record<string, unknown>[] = [
  { kind: 'skill', title: 'Stato della routine notturna: dove guardare', adds: 'Una skill nuova «stato-routine»: dove stanno i run, il lock e il registro della routine notturna, e come capire se è ferma.', removes: '',
    why: 'Hai chiesto 4 volte in 3 giorni «come sta la routine?» e ogni volta l\'agente ha cercato da zero dove guardare.', evidence: ['richiesta ripetuta: «come sta la routine?» ×4', 'chat c-demo-1, c-demo-4'], expected: 'La prossima domanda sulla routine ha la risposta in un passo.', risk: 'Se la routine cambia cartella, la skill va aggiornata.',
    change: { name: 'stato-routine', text: '---\nname: stato-routine\ndescription: Stato della routine notturna: dove stanno run, lock e registro, e come capire se è ferma. Usala quando l\'utente chiede come sta la routine.\n---\n\n1. Leggi l\'ultimo run in `routine/runs/` (il più recente per data).\n2. Se c\'è `routine/lock` più vecchio di 2 ore, la routine è ferma.\n3. Riporta stato, ora dell\'ultimo run ed errori dal registro.' } },
];
