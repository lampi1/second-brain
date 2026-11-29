// "?" explanations spread across the app (owner, 2026-10-19: "tooltip ? che spiegano ogni cosa di come viene
// calcolato tutto"): the Orchestrator's head, a strip's facts, the run verdict, Settings, the Skill page and the Agenti
// summary. Italian source; English counterpart in explain.en.ts (parity checked, ADR 0057). Used with HelpTip.
export const explainIt = {
  'explain.orch.title': 'Cos’è l’Orchestrator',
  'explain.orch.p1': 'È la chat che coordina il lavoro: capisce cosa chiedi, lo divide in compiti, avvia gli agenti giusti del catalogo e risponde alla loro posta. Puoi averne più di uno.',
  'explain.orch.p2': 'Lo stato accanto al nome: «ti ascolta» è pronto per te, «al lavoro» sta rispondendo o coordinando, «ti aspetta» ha una domanda per te, «in coda» il tuo messaggio parte appena finisce il turno.',
  'explain.orch.p3': '«Dettagli e collaboratori» mostra il suo profilo e chi lavora per lui: il numero conta i collaboratori (chat figlie e sottoagenti) al lavoro per lui adesso.',
  'explain.strip.title': 'Come leggere la striscia',
  'explain.strip.p1': 'Modello e costo: il modello della chat e quanto ha speso finora, somma dei suoi turni. «≈» vuol dire stima (un turno ancora in corso, o il registro dei costi di Cursor); «costo n/d» che il motore non lo riporta.',
  'explain.strip.p2': '«lavoro N min»: il tempo in cui l’agente ha lavorato davvero, senza le attese di te, dei permessi o della coda. Poi la cartella in cui lavora.',
  'explain.strip.p3': 'Il contatore a destra: quanto testo ha in memoria la chat (in migliaia di token, «~» se stimato); la barra è la parte della finestra del modello già usata. Vicino al pieno, Claude riassume da sé la conversazione.',
  'explain.strip.p4': '«v2» è la versione del ruolo con cui lavora, «auto» vuol dire che l’ha avviata l’Orchestrator.',
  'explain.outcome.title': 'A cosa serve il tuo voto',
  'explain.outcome.p1': 'Dice se il lavoro è riuscito, riuscito in parte o fallito. È il voto che conta di più: entra nella performance dell’agente con peso pieno (× 1), come quello di una revisione indipendente; l’Orchestrator pesa × 0,6; il resoconto dell’agente su sé stesso non conta.',
  'explain.outcome.p2': 'Un voto perde metà del peso ogni 30 giorni, così la performance segue com’è l’agente oggi. Puoi cambiarlo quando vuoi.',
  'explain.outcome.p3': 'Il resoconto è una dichiarazione dell’agente. Nessuna correzione osservata è solo un proxy, anche dopo 7 giorni; non aumenta la riuscita verificata. Servono il tuo voto o una revisione indipendente verificata.',
  'explain.toasts.title': 'Urgenti o normali',
  'explain.toasts.p1': 'Urgenti: una chat che ti aspetta, una domanda per te, un accesso da rifare, una chat finita con errore, il budget esaurito. Normali: anche le altre novità, come un lavoro finito. Le notifiche di Windows compaiono solo quando l’app non è in primo piano, e più novità insieme diventano una notifica sola.',
  'explain.stall.title': 'Quando una chat figlia è «ferma»',
  'explain.stall.p1': 'Una chat figlia che sta lavorando (non ti aspetta, non ha ancora consegnato il risultato) e non produce nulla per questi minuti, né testo né strumenti né cambi di stato, risulta ferma.',
  'explain.stall.p2': 'Il genitore lo vede quando controlla le figlie (agent_children: «stalled» con i minuti di silenzio) e può sollecitarla con un messaggio o chiuderla. L’app non la chiude da sola.',
  'explain.skills.title': 'Cos’è una skill',
  'explain.skills.p1': 'Una skill è il modo di fare un lavoro, scritto una volta (un pacchetto: SKILL.md più script, riferimenti e file) e caricato dall’agente solo quando serve. I ruoli sono chi lavora, le skill come.',
  'explain.skills.p2': 'La scheda Ruoli dice quali ruoli la caricano a ogni avvio; l’Orchestrator le ha tutte e con «/nome» la chiami in ogni chat. Ogni modifica, tua, dell’Orchestrator o della manutenzione, finisce in Cronologia con «Annulla».',
  'explain.team.title': 'Cosa dicono questi numeri',
  'explain.team.p1': '«Al lavoro»: ruoli con almeno una chat aperta adesso. «In prova»: ruoli con una nuova versione in prova, confrontata con la precedente prima di tenerla.',
  'explain.team.p2': 'Su ogni carta: lavori conclusi, tempo, riuscite (solo esiti verificati) e costo mediano; il «?» accanto a ciascuno dà la formula esatta.',
};
