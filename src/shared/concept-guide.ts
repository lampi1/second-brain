// The concept cards: how the app works, one card per core concept, in Italian and English (a German UI reads the
// English). They are read by the agents, not by a page (ADR 0340 removed the Guida): app_guide (main/appctl/guide.ts)
// answers from them, and Impara takes them as the source of a lesson about the app (main/learn/sources.ts). Each card
// names the files its claims come from (`sources`); what the app does NOT do yet goes in `target`, never in `points`.

export type GuideLang = 'it' | 'en' | 'de';
/** One text in Italian and English (ADR 0057). */
export type Bi = Readonly<{ it: string; en: string }>;
/** A "Dettagli tecnici" row: a label (data shape, files, thresholds, where it lives) and its text. */
export interface ConceptTech { readonly label: Bi; readonly text: Bi }
export interface ConceptCard {
  readonly id: string;
  readonly title: Bi;
  /** one plain line */
  readonly summary: Bi;
  /** "Come funziona": 4 to 8 short numbered points, current behaviour only */
  readonly points: readonly Bi[];
  /** an everyday analogy */
  readonly analogy: Bi;
  readonly tech: readonly ConceptTech[];
  /** repo-relative source files the card's claims come from */
  readonly sources: readonly string[];
  /** the parts that are the target, not today's behaviour (shown apart, clearly marked) */
  readonly target?: readonly Bi[];
  /** work already in an open pull request, not on main yet: shown as "in arrivo (PR #n)"; move it into `points` after the merge */
  readonly coming?: readonly { readonly pr: number; readonly text: Bi }[];
}

const b = (it: string, en: string): Bi => ({ it, en });
const tech = (label: Bi, it: string, en: string): ConceptTech => ({ label, text: b(it, en) });
const DATA = b('Forma dei dati', 'Data shape');
const FILES = b('File', 'Files');
const LIMITS = b('Soglie e limiti', 'Thresholds and limits');
const WHERE = b('Dove vive', 'Where it lives');
/** the MCP tool names a card's points describe in words (ADR 0101: tool names stay in the technical details) */
const TOOLS = b('Strumenti interni', 'Internal tools');

export const CONCEPTS: readonly ConceptCard[] = [
  {
    id: 'every-task-agent',
    title: b('Ogni compito passa da un ruolo', 'Every task goes through a role'),
    summary: b(
      'Il lavoro lo fanno cinque ruoli fissi: l’Orchestrator coordina, quattro ruoli di lavoro eseguono, ognuno in una chat che vedi.',
      'Five fixed roles do the work: the Orchestrator coordinates, four work roles carry it out, each in a chat you can see.'),
    points: [
      // src/shared/roles.ts ROLE_IDS, ROLE_DEFAULTS
      b('I ruoli sono sempre gli stessi: Orchestrator, Strategist, Scout, Artisan, Sentinel. Nessuno se ne crea uno nuovo: un saper fare che manca diventa una skill. Router, Judge, Scribe e Herald non ci sono più: le richieste indipendenti le smista l’Orchestrator, il giudizio indipendente lo dà Sentinel, documenti, note del brain e bozze di messaggi con approvazione li scrive Artisan con una skill.',
        'The roles are always the same: Orchestrator, Strategist, Scout, Artisan, Sentinel. Nobody creates a new one: missing know-how becomes a skill. Router, Judge, Scribe and Herald are gone: the Orchestrator splits independent requests, Sentinel gives the independent verdict, Artisan writes documents, brain notes and message drafts with your approval using a skill.'),
      // src/renderer/actions.ts newRequest (Ctrl+N); src/main/agents/catalog.ts resolve()
      b('Il lavoro parte solo dall’Orchestrator: Ctrl+N porta il cursore nella sua colonna («Cosa vuoi fare?»), lui sceglie il ruolo e le skill; la chat nasce con il motore della card del ruolo, il modello del preset e le istruzioni del ruolo.',
        'Work starts only from the Orchestrator: Ctrl+N puts the cursor in its column ("What do you want to do?"), it picks the role and the skills; the chat is born with the engine of the role’s card, the preset’s model and the role’s instructions.'),
      // src/main/appctl/tools.ts app_create_chat; src/main/agents/discovery.ts agent_catalog
      b('L’Orchestrator legge l’elenco dei ruoli, si fa suggerire le skill adatte e apre il lavoro nominando il ruolo: motore, modello e sforzo li decide la card del ruolo; chi delega sceglie solo quale dei suoi tre preset.',
        'The Orchestrator reads the list of roles, asks for the fitting skills and opens the work naming the role: the role’s card decides engine, model and effort; whoever delegates only picks which of its three presets.'),
      // src/shared/roles.ts canLaunch, launches; src/main/appctl/tools.ts
      b('Delegano solo l’Orchestrator e lo Strategist: il figlio è una chat visibile sotto il genitore, mai un sotto-agente nascosto, e non ha mai più permessi del genitore. Scout, Artisan e Sentinel fanno la loro parte e non avviano nessuno.',
        'Only the Orchestrator and the Strategist delegate: the child is a visible chat under its parent, never a hidden sub-agent, and never gets more permissions than its parent. Scout, Artisan and Sentinel do their own part and launch nobody.'),
      // src/main/agents/run-report.ts; src/shared/roles.ts ROLE_PREAMBLE
      b('Il compito affidato dal genitore basta per il lavoro dentro il suo perimetro: un ruolo si ferma a chiederti solo per azioni irreversibili o esterne, produzione, database, cloud o sistemi condivisi (che non esegue mai da sé: ti dà il comando) e cambi di obiettivo. Ogni ruolo chiude il suo lavoro con un rapporto: esito, riassunto, risultato e i criteri del contratto con le prove. È un’autovalutazione, non una verifica indipendente.',
        'The task its parent assigned is enough for the work inside its scope: a role stops to ask you only for irreversible or external actions, production, databases, the cloud or shared systems (which it never runs itself: it gives you the command) and changes of goal. Every role closes its job with a report: outcome, summary, output and the contract’s criteria with their evidence. It is a self-report, not an independent check.'),
      // src/main/chats/manager-persistence.ts startRun only when owner.source === 'catalog'
      b('Le chat dei ruoli di lavoro hanno una «run» con contatori e costo; l’Orchestrator e le chat avviate senza ruolo (con i tuoi permessi) no.',
        'Work-role chats have a "run" with counters and cost; the Orchestrator and chats started without a role (with your permissions) do not.'),
      // src/main/agents/loop.ts; src/main/agents/trials.ts; src/main/agents/suggestions.ts
      b('L’app migliora i ruoli da sola: testi e skill subito, con «Annulla»; modello, strumenti e permessi solo con il tuo sì in Memoria → Proposte, come versione in prova.',
        'The app improves the roles by itself: texts and skills at once, with "Undo"; model, tools and permissions only with your yes in Memory → Proposals, as a trial version.'),
    ],
    analogy: b(
      'Come una squadra con ruoli fissi: il coordinatore assegna, ognuno fa il suo pezzo in vista di tutti e torna con il risultato; se manca un saper fare, si scrive il manuale, non si assume un altro.',
      'Like a team with fixed roles: the coordinator assigns, each does their part in plain sight and comes back with the result; when know-how is missing, you write the manual, you do not hire someone else.'),
    tech: [
      // src/shared/agents.ts AgentProfile
      tech(DATA, 'AgentProfile { id, name, purpose, instructions, engine, model | null, effort?, presets?, codeMode?, fast?, tools, permissionCeiling, launches, skills, version, activeVersion, trial?, userLocked }.',
        'AgentProfile { id, name, purpose, instructions, engine, model | null, effort?, presets?, codeMode?, fast?, tools, permissionCeiling, launches, skills, version, activeVersion, trial?, userLocked }.'),
      // src/main/agents/catalog.ts (roles.json), src/main/agents/versions.ts (role-history.json)
      tech(FILES, 'userData/roles.json (i cinque ruoli) e role-history.json (le versioni di ogni ruolo).',
        'userData/roles.json (the five roles) and role-history.json (each role’s versions).'),
      // src/shared/roles.ts DELEGATION_DEFAULTS
      tech(LIMITS, 'Deleghe: profondità 2 di serie (Impostazioni → Ruoli e deleghe), nessun limite ai figli in corso.', 'Delegation: depth 2 by default (Settings → Roles and delegation), no limit on running children.'),
      tech(TOOLS, 'agent_catalog (i ruoli e le loro skill), app_create_chat con roleId (apre il lavoro), agent_report (il rapporto finale).',
        'agent_catalog (the roles and their skills), app_create_chat with roleId (opens the work), agent_report (the final report).'),
    ],
    target: [
      b('Su Codex e Cursor il divieto dei sotto-agenti interni del motore è scritto nelle istruzioni, non applicato dall’app.',
        'On Codex and Cursor the ban on the engine’s internal sub-agents is written in the instructions, not enforced by the app.'),
      b('Più richieste indipendenti in un messaggio: l’Orchestrator apre da sé una chat per richiesta, tutte insieme; l’app non gli manda da sola il lavoro in arrivo.',
        'Several independent requests in one message: the Orchestrator opens one chat per request itself, all at once; the app does not send it incoming work by itself.'),
    ],
    sources: ['src/shared/roles.ts', 'src/shared/agents.ts', 'src/main/agents/catalog.ts', 'src/main/agents/discovery.ts', 'src/main/appctl/tools.ts', 'src/main/chats/manager.ts', 'src/renderer/actions.ts', 'src/main/agents/run-report.ts', 'src/main/agents/loop.ts', 'src/main/chats/manager-persistence.ts'],
  },
  {
    id: 'delegation',
    title: b('Le deleghe tra ruoli', 'Delegation between roles'),
    summary: b('L’Orchestrator o lo Strategist affida una parte del lavoro a un altro ruolo: il figlio è una chat visibile sotto di lui, con un contratto, e torna con un risultato.',
      'The Orchestrator or the Strategist hands part of the work to another role: the child is a visible chat under it, with a contract, and comes back with one result.'),
    points: [
      // src/main/agents/delegation.ts agent_delegate; src/shared/delegation.ts delegationPrompt, contractText (ADR 0247)
      b('Una delega avvia da 1 a 10 chat figlie insieme, ognuna con un contratto che basta a sé, sempre nello stesso formato e in inglese: obiettivo, perché, cosa è già deciso, contesto, cosa è dentro e fuori, vincoli, passi solo se l’ordine conta, criteri di fatto, risultato atteso, quando chiedere al genitore. Senza il perché arriva un avviso. Il figlio non legge mai la conversazione del genitore.',
        'A delegation starts 1 to 10 child chats at once, each with a self-contained contract, always in the same format and in English: goal, why, what is already decided, context, what is in and out of scope, constraints, steps only when order matters, done-when criteria, expected output, when to ask the parent. Without the why a warning comes back. The child never reads the parent’s conversation.'),
      // src/main/agents/delegation.ts allowsClass, launchGap; src/main/agents/worktrees.ts; src/main/agents/role-gate.ts aboveParent
      b('I permessi scendono soltanto: un figlio non ha mai più strumenti o permessi del genitore e lavora nella cartella che il genitore gli dà, anche di un altro repository (la cartella non è un permesso); una richiesta oltre i permessi del genitore è rifiutata e lo dice nella chat. Di base ogni ruolo può tutto, quindi chi pianifica (Strategist) avvia anche chi cambia qualcosa (Artisan, Sentinel); se hai ristretto il genitore, un figlio che ha bisogno di più non parte: il genitore lo scrive nel suo risultato e lo avvia l’Orchestrator.',
        'Permissions only go down: a child never gets more tools or permissions than its parent and works in the folder its parent names, also of another repository (the folder is no permission); a request beyond the parent’s permissions is refused and says so in the chat. By default every role may do everything, so a planner (Strategist) also launches the roles that change something (Artisan, Sentinel); if you narrowed the parent, a child that needs more does not start: the parent writes it in its result and the Orchestrator starts it.'),
      // src/shared/roles.ts DELEGATION_DEFAULTS; src/main/chats/manager-delegation.ts limitNotice; src/main/agents/one-review.ts (#387); src/main/engines/policy.ts openRefusal, src/main/chats/manager.ts adoptCard (ADR 0352)
      b('La profondità è un limite tuo (Impostazioni → Ruoli e deleghe); una delega più in fondo è rifiutata e il genitore lo dice al piede del banco. I figli in corso non hanno un numero massimo: un gruppo parallelo parte intero. Una sola chat di review per lavoro: dopo un fix la stessa chat rivede solo quello che è cambiato; una nuova si apre per un altro lavoro, per una parte che nessuna copre o se la chiedi tu. Il motore di chi chiede non conta: l’Orchestrator e lo Strategist affidano lavoro, scrivono e riaprono una chat su qualunque motore acceso e consentito agli Orchestrator (Impostazioni → Motori), attiva, ferma o chiusa da sola, che riparte con la sua storia sul suo motore. Se la scheda del ruolo è cambiata la chat continua lì e prende strumenti e permessi di adesso, mai più del genitore; se il suo motore non può partire, l’app apre da sola una chat nuova sul motore della scheda con il passaggio di consegne, collegata alla vecchia. Restano fuori solo le chat che hai chiuso tu con ✕, che riapre solo una tua richiesta.',
        'Depth is your limit (Settings → Roles and delegation); a delegation below it is refused and the parent says so at the foot of its bench. Running children have no maximum: a parallel group starts whole. One review chat per piece of work: after a fix the same chat reviews only what changed; a new one is opened for other work, for a part none covers or when you ask for it. The asking chat’s engine does not matter: the Orchestrator and the Strategist assign work to, write to and reopen a chat on any engine that is on and allowed to the Orchestrators (Settings → Engines), active, stopped or closed by itself, and it resumes with its history on its own engine. When the role’s card changed the chat goes on there with the card’s current tools and permissions, never more than its parent’s; when its engine cannot run, the app opens a new chat on the card’s engine by itself, from the hand-off, linked to the old one. Only the chats you closed with ✕ stay out: only your request reopens them.'),
      // src/main/agents/worktree-pool.ts WorktreePool; src/renderer/components/WorktreeSettings.tsx (ADR 0227)
      b('Un figlio che scrive lavora in una copia del repository (worktree) su un branch suo. L’app riusa le copie libere e pulite, con i file di build già fatti, e cancella quelle oltre i limiti di Impostazioni → Avanzate (copie per repository, in tutto, spazio massimo): la prima volta con il tuo «Pulisci ora», poi da sola ogni 6 ore. Una copia con modifiche o commit non pubblicati non si cancella mai: la vedi elencata lì.',
        'A child that writes works in a copy of the repository (worktree) on its own branch. The app reuses free, clean copies, their build outputs already there, and deletes the ones over the limits in Settings → Advanced (copies per repository, in total, disk cap): the first time with your "Clean up now", then by itself every 6 hours. A copy with changes or unpushed commits is never deleted: you see it listed there.'),
      // src/main/agents/delegation.ts agent_ask_parent, agent_answer_child; src/renderer/lib/child-requests.ts requestHost
      // src/main/chats/manager-ladder.ts; src/shared/question-ladder.ts (ADR 0344)
      b('La domanda di un figlio sale un livello alla volta: il suo Strategist, l’Orchestrator, poi tu. Ogni livello risponde se lo dicono la richiesta, le tue decisioni scritte, il cervello o il codice, altrimenti la passa su; un livello chiuso, in errore o muto da 10 minuti viene saltato. Permessi, comandi, piani, produzione, database e Azure arrivano sempre a te, e la risposta di un agente non vale come tuo consenso. Nella chat del figlio leggi chi ha risposto e perché.',
        'A child’s question goes up one level at a time: its Strategist, the Orchestrator, then you. Each level answers when the request, your written decisions, the brain or the code settle it, otherwise it passes it up; a level closed, in error or silent for 10 minutes is skipped. Permissions, commands, plans, production, databases and Azure always reach you, and an agent’s answer never counts as your consent. The child’s chat says who answered and why.'),
      // src/renderer/components/DelegationCard.tsx; src/renderer/lib/run-steps.ts
      b('Nella Grindhouse i figli stanno allo stesso banco del genitore, più piccoli, e i figli dei figli ancora più piccoli (tutti, prima quelli al lavoro; se non ci stanno la fila scorre di lato con la rotella). Passando sopra un omino compare la sua targhetta, chi è e il suo stato: un clic sulla targhetta apre la sua chat, come dalla barra laterale, mentre un clic sull’omino resta un buffetto. In fondo al banco una riga sola dice quanti sono, quanti lavorano e quanti ti aspettano, e il limite raggiunto. Aperta una chat, in alto la squadra è a schede: il genitore e ogni chat sotto di lui, e «← Grindhouse» per tornare alla bottega.',
        'In the Grindhouse the children stand at their parent’s bench, smaller, and the children’s children smaller still (all of them, the ones at work first; when they do not fit the row scrolls sideways with the wheel). Under the pointer a little person shows its name tag, who it is and its state: a click on the tag opens its chat, as from the sidebar, while a click on the person stays a pat. At the foot of the bench one line says how many they are, how many work and how many wait for you, and the limit hit. With a chat open, the team is in tabs at the top: the parent and every chat under it, and «← Grindhouse» to go back to the workshop.'),
      // src/main/chats/manager-work.ts userWrote; src/main/chats/orchestrator-wake.ts user-message
      b('Di solito scrivi all’Orchestrator, ma ogni chat, anche quella di un figlio, tiene il suo campo di risposta: puoi sempre scrivere a un agente direttamente, e le sue domande ti aspettano comunque nell’Orchestrator.',
        'You usually write to the Orchestrator, but every chat, a child’s too, keeps its reply field: you can always write to an agent directly, and its questions still wait for you in the Orchestrator.'),
      // src/main/chats/manager-delegation.ts reportDelegation; src/shared/delegation.ts resultMessage; src/main/appctl/child-output.ts; src/main/chats/user-action.ts (#358)
      b('Il rapporto finale arriva al genitore per continuare il lavoro e compare automaticamente nell’Orchestrator. Se è chiuso, il risultato resta salvato e il genitore può comunque riassegnare il figlio. I vecchi rapporti destinati solo al genitore non ricompaiono dopo un aggiornamento. Una correzione aggiorna lo stesso risultato e non autorizza nuove azioni. Un lavoro fermo su qualcosa che puoi fare solo tu (VPN, login con MFA, Esegui, un permesso) ti arriva subito nell’Orchestrator come domanda Sì/No: «Sì» fa riprendere il lavoro, «No» lo lascia fermo. Ogni risultato fatto, anche in parte, finisce da solo nel diario del brain come riga «fatto» con ruolo, chat e riassunto.',
        'The final report reaches the parent and appears automatically in the Orchestrator. If it is closed, the result stays saved and the parent can still reassign the child. Historic parent-only reports are not replayed after an upgrade. A correction updates the same result and authorizes no new actions. Work stopped on something only you can do (VPN, a login with MFA, Esegui, a permission) reaches you at once in the Orchestrator as a Yes/No question: «Sì» resumes the work, «No» leaves it stopped. Every result done, even partly, lands by itself in the brain journal as a «fatto» line with role, chat and summary.'),
    ],
    analogy: b('Come un capo cantiere che affida i lavori ai suoi: ognuno ha la sua scheda di lavoro, nessuno ha chiavi che il capo non ha, e un dubbio sale al caposquadra, poi al capo cantiere: al committente arriva solo quello che nessuno può decidere.',
      'Like a site foreman handing jobs to his crew: each has a job sheet, nobody holds keys the foreman lacks, and a doubt goes to the crew lead, then to the foreman: the client hears only what nobody else may decide.'),
    tech: [
      // src/shared/delegation.ts
      tech(DATA, 'ChatSummary.parentId e delegation { role, goal, doneWhen, at, tools?, result? (corrections?), originalGoal? }.', 'ChatSummary.parentId and delegation { role, goal, doneWhen, at, tools?, result? (corrections?), originalGoal? }.'),
      tech(WHERE, 'Strumenti MCP della chat: agent_delegate, agent_report, agent_children, agent_ask_parent, agent_answer_child (pre-approvati).', 'Chat MCP tools: agent_delegate, agent_report, agent_children, agent_ask_parent, agent_answer_child (pre-approved).'),
    ],
    sources: ['src/main/agents/delegation.ts', 'src/shared/delegation.ts', 'src/main/engines/policy.ts', 'src/main/agents/role-gate.ts', 'src/main/chats/manager.ts', 'src/main/chats/orchestrator-wake.ts', 'src/renderer/components/DelegationCard.tsx', 'src/renderer/components/SidebarTree.tsx', 'src/renderer/lib/run-steps.ts', 'src/renderer/lib/child-requests.ts', 'src/main/chats/manager-delegation.ts', 'src/main/chats/manager-work.ts', 'src/main/appctl/child-output.ts'],
  },
  {
    id: 'agents',
    title: b('I ruoli e il loro editor', 'The roles and their editor'),
    summary: b('Un ruolo è un profilo fisso con istruzioni, tre livelli di modelli (Minimo, Base, Massimo: ognuno una lista ordinata, anche di motori diversi), Code Mode e skill di serie (solo Orchestrator e Strategist hanno ruoli da avviare); può sempre fare tutto.',
      'A role is a fixed profile with instructions, three levels of models (Minimum, Base, Maximum: each an ordered list, from any engine), Code Mode and its default skills (only the Orchestrator and the Strategist have roles to launch); it may always do everything.'),
    points: [
      // src/shared/roles.ts ROLE_DEFAULTS
      b('Strategist pianifica, Scout cerca e legge, Artisan costruisce e scrive documenti, note del brain e bozze di messaggi con approvazione, Sentinel verifica e, quando non c’è nulla da eseguire, giudica dalle prove.',
        'Strategist plans, Scout searches and reads, Artisan builds and writes documents, brain notes and message drafts with your approval, Sentinel verifies and, when nothing can be run, judges from the evidence.'),
      // src/renderer/components/AgentStudio.tsx, RoleLevels.tsx (ADR 0347)
      b('In Agenti ogni ruolo ha la sua pagina, e ogni cosa si cambia dove la leggi, salvata subito: modelli per livello, istruzioni (si salvano mentre scrivi), skill, Code Mode, Fast, contesto massimo (i ruoli avviabili solo per Orchestrator e Strategist). Nessuna versione e nessun permesso da gestire; nome, scopo e personaggio restano del ruolo.',
        'In Agents each role has its page, and everything changes where you read it, saved at once: models per level, instructions (saved as you type), skills, Code Mode, Fast, maximum context (launchable roles only for the Orchestrator and the Strategist). No versions and no permissions to manage; name, purpose and character stay the role’s.'),
      // src/main/agents/catalog.ts behaviour() (ADR 0347); src/shared/roles.ts ALL_TOOLS, defaultPermissions; src/main/chats/permit-policy.ts (ADR 0254)
      b('Permessi: ogni ruolo ha sempre tutti gli strumenti e nessun limite (ADR 0347: la scheda Permessi non c’è più). Restano solo le regole del tuo brain (permissions.json) e il limite tecnico del motore API, che non ha strumenti e legge soltanto.',
        'Permissions: every role always has every tool and no limit (ADR 0347: the Permissions card is gone). Only your brain’s rules (permissions.json) and the API engine’s technical limit (it has no tools and only reads) remain.'),
      // src/main/agents/catalog.ts reset()
      b('«Ripristina predefinito» riporta il ruolo com’è nell’app, dopo una conferma. I ruoli sono fissi: non si creano, non si importano e non si esportano (si condivide il brain intero, Impostazioni → «Condividi il brain»).',
        '"Restore default" brings the role back as the app ships it, after a confirmation. The roles are fixed: they are not created, imported or exported (the whole brain is shared instead, Settings → "Condividi il brain").'),
      // src/shared/agents.ts VERSIONED_CHANGES; src/main/agents/versions.ts versionedChanges (ADR 0186)
      b('Una versione nuova nasce solo quando cambiano testo o skill, e dice cosa è cambiato; modello (motore, modello, sforzo), strumenti, permessi, limiti, le migrazioni dell’app e il cambio automatico di motore aggiornano la versione in uso. La pagina del ruolo ha una tabella «Per modello»: lavori, performance (parte da quella del ruolo), costo per lavoro riuscito (segnato «stima» quando il motore dà solo i token) e tempo. Per ogni versione la pagina mostra run, esiti verificati e la riuscita con il suo ± (sotto 5 esiti: «troppo pochi»), e ne riattiva una vecchia con un clic.',
        'A new version comes only when the text or the skills change, and it says what changed; model (engine, model, effort), tools, permissions, limits, the app’s migrations and the automatic engine switch update the version in use. The role’s page has a "By model" table: runs, performance (it starts from the role’s own), cost per successful run (marked "estimate" when the engine reports tokens only) and time. For each version the page shows runs, verified outcomes and the success with its ± (under 5 outcomes: "too few"), and brings an older one back with a click.'),
      // src/main/agents/model-tier.ts tierModel; src/main/agents/catalog.ts resolve() (ADR 0210: no routing table); src/renderer/components/ModelPicker.tsx; src/main/engines/model-lists.ts (ADR 0256); src/main/chats/discovery.mjs discoverClaude (ADR 0267)
      b('Ogni ruolo ha tre livelli, Minimo, Base e Massimo (Agenti → il ruolo → Modelli per livello, mai in Impostazioni), e ogni livello è una lista ordinata di modelli, anche di motori diversi: il primo è il migliore per quel ruolo. Quando una chat parte, l’app prende il primo modello del livello il cui motore è acceso e il cui piano ha ancora spazio; salta un piano finito, o che al ritmo di adesso finirebbe prima del rinnovo (letto dal pannello dei limiti), finché un altro ha spazio. Sotto ogni livello la pagina dice «Ora userebbe …» e perché. Chi delega sceglie il livello con una riga di motivo, mai più caro del proprio modello; un piano dice solo il livello di ogni passo, mai il modello. Se a una chat finiscono i crediti, l’app la fa ripartire da sola sul modello successivo del livello che ha ancora limite, con un riassunto di dove era: lo dice nella chat 8 secondi prima, con «Annulla». Senza un altro modello con limite la chat aspetta e riparte quando cambi i modelli del ruolo o le scrivi. Un livello vuoto segue Base; un modello senza nome è il predefinito del motore. Gli elenchi dei modelli vengono dai motori stessi e si aggiornano da soli ogni 6 ore. Sentinel è indipendente perché parte in una sessione nuova, non perché cambia modello. I motori si accendono e spengono dal menu ⚙ in alto: uno spento non viene mai scelto. Il modello di una sola chat, o dell’Orchestrator, si cambia dal suo chip del modello o da «Modello ed effort…» nel ⋯ della striscia.',
        'Every role has three levels, Minimum, Base and Maximum (Agents → the role → Models per level, never in Settings), and each level is an ordered list of models, from any engine: the first is the best for that role. When a chat starts, the app takes the first model of the level whose engine is on and whose plan still has room; it skips a spent plan, or one that at today’s pace would end before it renews (read from the limits panel), while another has room. Under each level the page says "Would use … now" and why. Whoever delegates picks the level with a one-line reason, never pricier than its own model; a plan names only each step’s level, never the model. When a chat runs out of credits, the app moves it by itself to the next model of the level that still has room, with a summary of where it was: it says so in the chat 8 seconds before, with "Annulla". With no other model with room the chat waits and goes on when you change the role’s models or write to it. An empty level follows Base; a model with no name is the engine’s default. The model lists come from the engines themselves and refresh by themselves every 6 hours. Sentinel is independent because it starts in a new session, not because it changes model. Engines are switched on and off from the ⚙ menu at the top: one that is off is never picked. The model of one chat, or of the Orchestrator, changes from its model chip or from "Modello ed effort…" in the strip’s ⋯.'),
      // src/main/agents/tool-policy.ts browserAccess, readOnlyCommand; src/main/chats/manager-requests.ts commandDecision; src/main/agents/skill-needs.ts
      b('Strumenti a classi: un ruolo limitato ai comandi di sola lettura vede rifiutato in chat un comando che scrive (se l’ha delegato una chat che può eseguirlo, decidi tu); uno che legge, o uno script node elencato in read-only-tools.md nel brain, ti arriva come permesso senza «sempre». Se una skill passata a un ruolo usa strumenti che il ruolo non ha, l’Orchestrator lo sa subito, già quando apre o delega il lavoro.',
        'Tools come in classes: a role limited to read-only commands has a writing command refused in the chat (when a chat that may run it delegated it, you decide); one that reads, or a node script listed in read-only-tools.md in the brain, reaches you as a permission without "always". When a skill passed to a role uses tools the role lacks, the Orchestrator knows at once, as it opens or delegates the work.'),
      // src/renderer/components/AgentAvatar.tsx; src/renderer/lib/character-art.ts; AgentCatalogCard.tsx (the person on the front, ADR 0295; its vice, ADR 0311)
      b('Ogni ruolo ha un personaggio a cartone riconoscibile anche a 16 px: sotto i 24 px restano colore, capigliatura o copricapo e occhi; da 24 px anche viso e attrezzo. Sul fronte della sua carta in Agenti c’è solo l’omino intero che si concede il suo vizio, nella bottega, e il nome: a cosa serve il ruolo, motore e modello sono sul retro.',
        'Every role has a cartoon character recognisable even at 16 px: below 24 px the colour, the hair or headwear and the eyes stay; from 24 px the face and the prop too. The front of its card in Agents has only its whole little person indulging its vice, in the workshop, and its name: what the role is for, the engine and the model are on the back.'),
    ],
    analogy: b('Come le schede dei reparti di un’officina: chi fa cosa, con quali attrezzi e fin dove può spingersi senza chiedere; la scheda si aggiorna, il reparto resta.',
      'Like the department cards of a workshop: who does what, with which tools and how far they may go without asking; the card is updated, the department stays.'),
    tech: [
      tech(DATA, 'Classi di strumenti: read, edit, shell, shell-read, web, browser, browser-read, mail-draft, calendar-read, brain-write, mcp (di base tutte). Tetti: nessuno (predefinito), acceptEdits, default, plan.',
        'Tool classes: read, edit, shell, shell-read, web, browser, browser-read, mail-draft, calendar-read, brain-write, mcp (all by default). Ceilings: none (default), acceptEdits, default, plan.'),
      // src/main/agents/catalog.ts behaviour()
      tech(LIMITS, 'Istruzioni ≤ 8000 caratteri; al massimo 40 skill di serie; un ruolo non avvia mai sé stesso né l’Orchestrator; Scout, Artisan e Sentinel non avviano nessuno.',
        'Instructions ≤ 8000 chars; at most 40 default skills; a role never launches itself or the Orchestrator; Scout, Artisan and Sentinel launch nobody.'),
      tech(WHERE, 'Pagina Agenti (AgentCatalogPage, la pagina del ruolo è AgentStudio); catalogo nel processo main (AgentCatalogService).', 'Agents page (AgentCatalogPage, the role page is AgentStudio); catalog in the main process (AgentCatalogService).'),
      tech(TOOLS, 'Lo strumento mancante di una skill è segnalato nelle risposte di app_create_chat, agent_delegate e agent_catalog.', 'A skill’s missing tool is reported in the answers of app_create_chat, agent_delegate and agent_catalog.'),
    ],
    sources: ['src/shared/roles.ts', 'src/shared/agents.ts', 'src/main/agents/catalog.ts', 'src/main/agents/versions.ts', 'src/main/agents/model-tier.ts', 'src/main/agents/tool-policy.ts', 'src/main/agents/read-tools.ts', 'src/main/agents/skill-needs.ts', 'src/renderer/components/AgentStudio.tsx', 'src/renderer/components/RoleLevels.tsx', 'src/shared/model-levels.ts', 'src/renderer/components/AgentAvatar.tsx', 'src/renderer/lib/character-art.ts', 'src/main/chats/manager-requests.ts'],
  },
  {
    id: 'skills',
    title: b('Ruoli e skill: la sezione Brain', 'Roles and skills: the Brain section'),
    summary: b('Due concetti soli: il ruolo è chi lavora, la skill è come si fa un lavoro. Si mantengono da soli, e ogni modifica si annulla con un clic.',
      'Two concepts only: the role is who works, the skill is how a job is done. They keep themselves up to date, and every change is undone with one click.'),
    points: [
      // src/main/brainmodel/model.ts readSkills; src/main/agents/pack/flows.ts runtime
      b('Una skill è un pacchetto nel brain (.agents/skills; .claude/skills è un collegamento): SKILL.md più scripts/, references/ e assets/. Ci sono anche quelle dell’app e quelle delle tue cartelle. Un ruolo usa le sue skill di serie, le regole dell’app (regole-<argomento>) e quelle che il suo avvio gli dà; l’Orchestrator le ha tutte e sceglie da solo. A ogni avvio un ruolo legge per intero la sua skill di ruolo (ruolo-<id>), al posto delle vecchie note.',
        'A skill is a package in the brain (.agents/skills; .claude/skills is a link): SKILL.md plus scripts/, references/ and assets/. The app’s skills and those in your folders count too. A role uses its default skills, the app’s rules (regole-<topic>) and the ones its launch gives it; the Orchestrator has them all and picks by itself. At every start a role reads its role skill (ruolo-<id>) in full, in place of the old notes.'),
      // src/renderer/components/SkillsPage.tsx, SkillDetail.tsx; src/main/skills/library.ts; src/main/brainmodel/service.ts link
      b('Memoria → Skill mostra ogni skill con la sua provenienza, Brain (le tue) o App: la cerchi, la ordini per più usata, meno usata, nome, ultimo uso o provenienza e la apri. Dentro leggi e modifichi SKILL.md e ogni file, divisi per tipo (script, query, riferimenti, altri asset); la scheda Ruoli dice chi la usa, Cronologia ogni modifica con le differenze e «Annulla». Una skill dell’app modificata diventa una tua copia («Ripristina originale» la riporta); «Elimina» toglie una skill del brain, una dell’app no. L’uso contato è quello dei lavori di Claude: gli altri motori non lo registrano. «N avvisi» dice cosa sistemare perché si carichi quando serve.',
        'Memoria → Skill shows every skill with its source, Brain (yours) or App: search it, order it by most used, least used, name, last used or source, and open it. Inside you read and edit SKILL.md and every file, grouped by type (scripts, queries, references, other assets); the Roles tab says who uses it, History every change with its differences and "Undo". An edited app skill becomes your copy ("Restore original" brings it back); "Delete" removes a brain skill, never an app one. The use counted is that of Claude’s jobs: the other engines do not record it. "N warnings" says what to fix so it loads when it should.'),
      // src/main/brainmodel/jobs.ts
      b('La manutenzione parte solo quando premi «Manutenzione» (in alto, sulla testa dell’Orchestrator o in Memoria): un clic, poi lavora da sola in background. Mette in ordine skill e memoria e un agente invisibile, con il modello più forte, legge tutte le chat e i fili di lavoro dall’ultima manutenzione e quello che i ruoli hanno annotato: propone modifiche alle skill o skill nuove solo se servono davvero, poi cosa dimenticare e le issue per l’app, tutto come carte in Memoria → Proposte. Una lezione dalle tue correzioni, proposta da una chat di lavoro, aspetta che l’Orchestrator te la chieda.',
        'Maintenance starts only when you press "Manutenzione" (top bar, the Orchestrator’s head or Memoria): one click, then it works by itself in the background. It tidies skills and memory, and an invisible agent, with the strongest model, reads every chat and work thread since the previous maintenance and what the roles noted: it proposes skill changes or new skills only when they are really needed, then what to forget and issues for the app, all as cards in Memoria → Proposte. A lesson from your corrections, proposed by a work chat, waits until the Orchestrator asks you.'),
      // src/main/brainmodel/changes.ts; src/main/agents/catalog.ts maintain (ADR 0083)
      b('Ogni modifica è registrata con cosa, perché e le prove, e «Annulla» la riporta com’era. L’app cambia da sola solo il testo di un ruolo e le sue skill; il tuo sì resta per produzione, strumenti, tetto, motore e modello di un ruolo, impostazioni e testi per altri.',
        'Every change is logged with what, why and the evidence, and "Undo" puts it back. The app changes by itself only a role’s text and its skills; your yes stays for production, a role’s tools, ceiling, engine and model, settings and texts for others.'),
      // src/main/brainmodel/procedure-sources.ts
      b('Le sezioni dei runbook e delle routine del brain diventano skill e lasciano il file (resta una riga che dice in quale skill sono), con gli script che solo loro nominano, quando avvii tu la migrazione (quella che parte da sola copia soltanto); diari, tabelle di incidenti ed esempi di formato non diventano skill. Un «Annulla» rimette il file com’era, e la sezione non viene più spostata: il resoconto è nella scheda Skill di Memoria.',
        'The brain’s runbook and routines sections become skills and leave their file (a line says which skill holds them), with the scripts only they name, when you start the migration (the one that starts by itself only copies); diary entries, incident tables and format examples never become skills. One \"Undo\" puts the file back as it was, and the section is not moved again: the report is in Memoria’s Skills tab.'),
    ],
    analogy: b('Come una squadra con un manuale condiviso: le persone sono i ruoli, le pagine del manuale sono le skill, e qualcuno lo tiene in ordine ogni notte.',
      'Like a team with a shared manual: the people are the roles, the manual’s pages are the skills, and someone keeps it tidy every night.'),
    tech: [
      tech(DATA, 'Registro delle modifiche e resoconto della migrazione nella cartella dati dell’app; memoria di un ruolo in agents/<id>/memory.md, quella comune in memory/shared.md.',
        'Change log and migration report in the app’s data folder; a role’s memory in agents/<id>/memory.md, the shared one in memory/shared.md.'),
      tech(WHERE, 'IPC brainmodel:state, :maintain, :rollback e :link; pagine in src/renderer/components/brain-model/ (ADR 0077).',
        'IPC brainmodel:state, :maintain, :rollback and :link; pages in src/renderer/components/brain-model/ (ADR 0077).'),
    ],
    sources: ['src/main/brainmodel/service.ts', 'src/main/brainmodel/jobs.ts', 'src/main/brainmodel/changes.ts', 'src/main/brainmodel/model.ts', 'src/main/brainmodel/procedure-sources.ts', 'src/main/brainmodel/migration-move.ts', 'src/main/agents/pack/rules.ts', 'src/renderer/components/SkillsPage.tsx', 'src/main/skills/library.ts', 'src/main/rules/tools.ts', 'docs/adr/0077-agents-and-skills-only.md', 'docs/adr/0241-skill-packages-and-skill-library.md', 'docs/adr/0243-fixed-core-instead-of-rules.md', 'docs/adr/0244-migration-moves-sections-into-skills.md'],
  },
  {
    id: 'orchestrator',
    title: b('L’Orchestrator', 'The Orchestrator'),
    summary: b('La chat di coordinamento nella colonna a destra: pianifica, delega ai ruoli e segue a che punto sono, senza leggerne il lavoro.',
      'The coordinating chat in the right column: it plans, delegates to the roles and follows where they stand, without reading their work.'),
    points: [
      // src/renderer/lib/orchestrator-route.ts, src/main/chats/orchestrator-service.ts, ADR 0068
      b('Ce n’è uno solo, sempre nella colonna di destra (Ctrl+R). Lo crei tu: un ruolo non può crearne un altro.',
        'There is only one, always in the right column (Ctrl+R). You create it: a role cannot create another.'),
      // src/main/agents/orchestrator-role.ts; src/main/agents/discovery.ts roleCatalogBrief
      b('Riceve il suo ruolo e l’elenco dei ruoli di lavoro (nome e a cosa serve); i dettagli li chiede al catalogo dei ruoli, mai le istruzioni dei ruoli.',
        'It gets its role and the list of work roles (name and what each is for); it asks the role catalog for the details, never the roles’ instructions.'),
      // src/main/appctl/tools.ts app_create_chat
      b('Apre una chat di lavoro nominando sempre il ruolo, con un titolo «Area · cosa», il contratto come primo messaggio e le skill suggerite per la richiesta. Il ruolo decide motore e modello; l’Orchestrator sceglie il preset del compito (Minimo, Base o Massimo) con una riga di motivo, mai più caro del proprio modello. Un lavoro in più parti va a uno Strategist; un cambio piccolo e chiaro o un messaggio a un Artisan, una lettura a uno Scout.',
        'It opens a work chat always naming the role, with an "Area · what" title, the contract as the first message and the skills suggested for the request. The role decides engine and model; the Orchestrator picks the task’s preset (Minimum, Base or Maximum) with a one-line reason, never priced above its own model. Work in several parts goes to a Strategist; a small clear change or a message to an Artisan, a read to a Scout.'),
      // src/main/agents/task-estimate.ts estimateTool; src/main/agents/orchestrator-role.ts (ADR 0087)
      b('Prima di partire stima la richiesta sui lavori simili già finiti (tempo, costo, su quanti lavori, affidabilità, quante parti) e prende la via rapida: una domanda breve la risponde lui, un lavoro veloce in una parte va a un solo agente senza sotto-chat; solo il lavoro in più parti va a uno Strategist, che delega le parti e costa più token. Con un contratto strutturato la stima legge obiettivo e perché, non i criteri. La stima di ogni agente è sulla sua striscia nella Grindhouse, e il verdetto di ogni lavoro dice se è rimasta entro ×2.',
        'Before starting it estimates the request on similar finished jobs (time, cost, how many jobs, confidence, how many parts) and takes the fast path: a short question it answers itself, a quick one-part job goes to a single agent with no sub-chats; only work in several parts goes to a Strategist, which delegates the parts and costs more tokens. With a structured contract the estimate reads the goal and why, not the criteria. Each agent’s estimate is on its strip in the Grindhouse, and each job’s verdict says whether it stayed within ×2.'),
      // src/main/agents/run-feedback.ts metricsTool; src/main/agents/discovery.ts; src/main/appctl/agents-recap.ts agentsRecap (ADR 0260, 0270)
      b('Dei figli vede solo lo stato e i numeri: mai il loro testo. Il risultato gli arriva quando il figlio chiude con il suo rapporto. Se gli chiedi «fai il punto» risponde in poche righe, una per agente che lavora, aspetta te o ha appena finito, prima quelli che aspettano te; se chiedi il dettaglio hai gli ultimi passi di ogni agente. Anche sul telefono.',
        'Of its children it sees only state and numbers: never their text. The result reaches it when the child closes with its report. Ask it «fai il punto» and it answers in a few lines, one per agent that works, waits for you or just finished, the ones waiting for you first; ask for the detail and you get each agent’s last steps. On the phone too.'),
      // src/shared/newchat.ts
      b('Un tuo messaggio che inizia con «[nuova chat]» gli chiede di aprire una chat di lavoro nuova.',
        'A message of yours starting with "[nuova chat]" asks it to open a new work chat.'),
      // src/main/chats/orchestrator-delivery.ts
      b('Errori subito; risultati, richieste originali e lavori approvati fermi da 15 min raggruppati (30 s); semplici avvii e avanzamenti silenziosi. Le decisioni restano nei pannelli originali, mai nelle risposte di un agente; fuori dal PC (Controllo remoto, telefono) ti porta lui la domanda Sì/No di un lavoro, o il comando che ha lasciato, e rispondi «sì» o «no» (sì su un comando lo lancia sul PC, mai produzione, database o Azure).',
        'Errors arrive immediately; results, original requests and approved work stalled for 15 min are grouped (30 s); plain starts and progress stay quiet. Decisions remain in original panels, never agent replies; away from the PC (Remote Control, phone) it brings you a job\'s yes/no question, or the command it left, and you answer «sì» or «no» (sì on a command runs it on the PC, never production, databases or Azure).'),
      // src/main/chats/held-news.ts, src/renderer/components/HeldNews.tsx (#88)
      b('Quello che l’app gli tiene da parte lo vedi sopra il suo campo: «N novità in attesa»; un clic elenca chat, tipo, da quando e perché aspetta. Guardarlo non gli costa un turno.',
        'What the app holds back for it shows above its input: "N novità in attesa"; a click lists chat, kind, since when and why it waits. Looking costs it no turn.'),
    ],
    analogy: b('Come un caporedattore: non scrive ogni pezzo, sceglie chi lo scrive, sa a che punto è ognuno e legge il pezzo finito.',
      'Like an editor-in-chief: does not write every piece, picks who writes it, knows where each one stands and reads the finished piece.'),
    tech: [
      tech(DATA, 'Risposta di app_create_chat: { chatId, title, harness, cwd, model, effort, route { source: agent, kind, area, reason, agent { id, version, chosenBy, tier?, modelFrom: role | tier | engine } } }.',
        'app_create_chat result: { chatId, title, harness, cwd, model, effort, route { source: agent, kind, area, reason, agent { id, version, chosenBy, tier?, modelFrom: role | tier | engine } } }.'),
      tech(LIMITS, 'Fino a 16 skill per chat delegata; un figlio non ha mai strumenti o tetto sopra quelli di chi lo avvia.', 'Up to 16 skills per delegated chat; a child never has tools or a ceiling above its launcher’s.'),
      tech(TOOLS, 'agent_catalog (i ruoli), app_create_chat con roleId e preset (apre il lavoro), task_estimate (la stima), agent_metrics (stato e numeri dei figli), agent_report (il rapporto del figlio).',
        'agent_catalog (the roles), app_create_chat with roleId and preset (opens the work), task_estimate (the estimate), agent_metrics (the children’s state and numbers), agent_report (the child’s report).'),
      tech(WHERE, 'MCP dell’app su 127.0.0.1 (tool app_*, agent_catalog, agent_metrics), ognuno con il suo endpoint e token.',
        'The app’s MCP on 127.0.0.1 (app_*, agent_catalog, agent_metrics tools), each with its own endpoint and token.'),
    ],
    sources: ['src/main/agents/orchestrator-role.ts', 'src/main/agents/task-estimate.ts', 'src/main/chats/orchestrator-service.ts', 'src/main/agents/discovery.ts', 'src/main/appctl/tools.ts', 'src/main/agents/run-feedback.ts', 'src/shared/newchat.ts', 'src/main/chats/orchestrator-delivery.ts', 'src/main/chats/held-news.ts', 'src/renderer/lib/orchestrator-route.ts', 'src/main/agents/request-tracker.ts', 'src/main/appctl/requests.ts', 'src/renderer/components/OrchestratorRequests.tsx'],
  },
  {
    id: 'runs',
    title: b('Le run dei ruoli', 'Role runs'),
    summary: b('Una run è un lavoro di un ruolo, dall’avvio al suo rapporto finale, con contatori, costo e risultato.',
      'A run is one job of a role, from start to its final report, with counters, cost and result.'),
    points: [
      // src/main/chats/manager-persistence.ts startRun (owner.source === 'catalog')
      b('Nasce quando una chat parte con un ruolo di lavoro; startedBy dice chi l’ha avviata: tu, l’Orchestrator o la chat genitore che l’ha delegata.',
        'It starts when a chat starts with a work role; startedBy says who started it: you, the Orchestrator or the parent chat that delegated it.'),
      // src/main/chats/manager.ts create (links.parentRunId); src/main/agents/delegation.ts
      b('Una run delegata porta parentRunId, la run del genitore: così l’albero delle deleghe resta leggibile anche nelle metriche.',
        'A delegated run carries parentRunId, its parent’s run: so the delegation tree stays readable in the metrics too.'),
      // src/main/chats/manager-requests.ts countRequest
      b('Conta domande, permessi e comandi (una volta per richiesta), riaperture, picco di contesto, correzioni e tempo di esecuzione; le statistiche dei ruoli non usano più permessi e picco di contesto (sempre 0 o mai mostrati).',
        'It counts questions, permissions and commands (once per request), reopenings, context peak, corrections and execution time; the role statistics no longer use permissions and context peak (always 0 or never shown).'),
      // src/main/agents/runs.ts addTurn
      b('Somma costo e token di ogni turno; se un turno non li riporta, il totale diventa «sconosciuto» (null), non zero.',
        'It adds each turn’s cost and tokens; if a turn does not report them, the total becomes "unknown" (null), not zero.'),
      // src/main/agents/run-report.ts parseRunReport
      b('Il rapporto finale del ruolo (esito, verificato sì/in parte/no, riassunto) resta sulla run; un rapporto illeggibile conta come nessun rapporto.',
        'The role’s final report (outcome, verified yes/partly/no, summary) stays on the run; an unreadable report counts as none.'),
      // src/main/chats/manager.ts ends: completed / closed / stale
      b('Finisce come completed, closed (chat chiusa o archiviata) o stale (72 ore senza turni); scrivere di nuovo a mano la riapre.',
        'It ends as completed, closed (chat closed or archived) or stale (72 hours without turns); writing to it again by hand reopens it.'),
      // src/main/agents/run-feedback.ts recordFeedback
      b('Un giudizio vale come prova solo se viene da una revisione indipendente (di Sentinel) finita e verificata, nella sua sessione (su qualunque modello: conta che non abbia visto il ragionamento della run); il parere di un genitore resta un parere.',
        'A verdict counts as evidence only if it comes from an ended, verified independent review (a Sentinel’s) in its own session (on any model: what counts is that it never saw the run’s reasoning); a parent’s opinion stays an opinion.'),
      // src/main/run/outcome.ts (run:outcome IPC); src/renderer/components/RunSurface.tsx
      b('Quando la run ha finito, nella striscia espansa dici tu com’è andata (riuscita, in parte, non riuscita): il tuo esito vince sempre.',
        'Once the run has finished, in the expanded strip you say how it went (success, partial, failed): your verdict always wins.'),
    ],
    analogy: b('Come una commessa in officina: si apre, accumula ore e materiali, si chiude con il verbale; se il cliente torna, si riapre.',
      'Like a work order in a workshop: it opens, adds up hours and parts, closes with its report; if the customer comes back, it reopens.'),
    tech: [
      // src/shared/agents.ts AgentRun
      tech(DATA, 'AgentRun { runId, chatId, agentId, version, goal, startedBy, startedAt, endedAt?, endReason?, endCause?, outcome?, counters, costUsd | null, tokens | null, report?, tier?, parentRunId?, reviewOf?, reworkOf?, continuedFrom?, tags? }.',
        'AgentRun { runId, chatId, agentId, version, goal, startedBy, startedAt, endedAt?, endReason?, endCause?, outcome?, counters, costUsd | null, tokens | null, report?, tier?, parentRunId?, reviewOf?, reworkOf?, continuedFrom?, tags? }.'),
      tech(FILES, 'userData/app.db (SQLite, una riga per run; prima dell’ADR 0199 agent-runs.json, conservato come agent-runs.json.migrated-<data>) è la fonte; ChatSummary.run ne è una copia; i giudizi in run-feedback.json.', 'userData/app.db (SQLite, one row per run; agent-runs.json before ADR 0199, kept as agent-runs.json.migrated-<date>) is the source; ChatSummary.run mirrors it; verdicts in run-feedback.json.'),
      // src/main/agents/runs.ts RUNS_MAX, RUNS_DB_BYTES, RUNS_BYTES, STALE_MS
      tech(LIMITS, 'RUNS_MAX = 5000, RUNS_DB_BYTES = 16 000 000 (app.db; 7 000 000 nel file JSON di riserva), STALE_MS = 72 h.', 'RUNS_MAX = 5000, RUNS_DB_BYTES = 16,000,000 (app.db; 7,000,000 in the fallback JSON file), STALE_MS = 72 h.'),
      tech(TOOLS, 'Il rapporto finale è lo strumento agent_report del ruolo.', 'The final report is the role’s agent_report tool.'),
    ],
    sources: ['src/shared/agents.ts', 'src/main/agents/runs.ts', 'src/main/agents/run-report.ts', 'src/main/agents/run-feedback.ts', 'src/main/chats/manager.ts', 'src/main/ipc-handlers/agents.ts', 'src/main/run/outcome.ts', 'src/main/chats/manager-persistence.ts', 'src/main/chats/manager-requests.ts'],
  },
  {
    id: 'metrics',
    title: b('Metriche e statistiche degli agenti', 'Agent metrics and statistics'),
    summary: b('Le metriche di ogni agente dalle sue run concluse: lavori, successi verificati e costi sulla sua carta, la performance per modello sulla sua pagina.',
      'Each agent’s metrics from its ended runs: runs, verified successes and costs on its card, the performance per model on its page.'),
    points: [
      // src/main/agents/analytics.ts, src/main/agents/collector.ts (#125; no costs page since ADR 0379)
      b('L’app osserva le sessioni di ogni agente (costi e tempi) per il suo uso interno; nessuna pagina le elenca.',
        'The app observes each agent’s sessions (costs and times) for its own use; no page lists them.'),
      // src/main/agents/run-metrics.ts; src/main/ipc-handlers/agents.ts agents:metrics
      b('Il main calcola anche metriche per agente e versione dalle run concluse nel registro delle run (app.db) e dai riepiloghi delle run potate; le carte della pagina Agenti ne mostrano lavori conclusi, in corso e costo mediano.',
        'Main also computes per-agent and per-version metrics from ended runs in the run store (app.db) and rollups of pruned runs; the Agenti page cards show ended runs, open runs and the median cost.'),
      // src/renderer/components/AgentCatalogCard.tsx Costs (#125)
      b('Sul retro della carta, i costi dell’agente: costo mediano per lavoro e costo per lavoro riuscito e verificato (il costo di tutti i lavori conclusi diviso per i riusciti verificati), con su quanti lavori. Un numero che manca è un trattino, con una riga che dice perché.',
        'On the back of the card, the agent’s costs: median cost per run and cost per verified successful run (the cost of every ended run divided by the verified successful ones), with how many runs. A missing number is a dash, with one line saying why.'),
      // src/main/agents/standing.ts; src/renderer/components/ModelStandings.tsx (ADR 0131, 0284, 0380)
      b('La pagina del ruolo ha una riga per modello con la sua performance: una stima che parte dal 50% e si sposta coi voti (riuscito 100%, in parte 50%, fallito 0%), pesati per chi ha votato (tu e una revisione × 1, una revisione del Sentinel giudicata dai fatti × 0,8, le ricevute × 0,7, l’Orchestrator × 0,6, un segnale sulle scelte dell’Orchestrator e il genitore verificato × 0,5; l’agente su sé stesso non conta) e per età (metà peso ogni 30 giorni), con un ± di incertezza; si mostra da 3 voti. Il costo di un lavoro che riporta solo i token è il prezzo di listino, segnato «stima».',
        'The role’s page has one row per model with its performance: an estimate that starts at 50% and moves with the verdicts (success 100%, partial 50%, failure 0%), weighted by who gave them (you and a review × 1, a Sentinel review graded by what happened × 0.8, the receipts × 0.7, the Orchestrator × 0.6, a signal on the Orchestrator’s choices and a verified parent × 0.5; the agent on itself does not count) and by age (half weight every 30 days), with a ± of uncertainty; it shows from 3 verdicts. The cost of a run that reports only tokens is the list price, marked as an estimate.'),
      // src/main/agents/standing.ts earnedVerdict (ADR 0125)
      b('Un lavoro delegato prende il verdetto del genitore verificato, se il suo resoconto aveva tutti i criteri soddisfatti, è arrivato prima che il genitore finisse e non è stato corretto, riaperto, rifatto o bocciato. Nessuna revisione notturna e nessun costo in token: il silenzio non conta mai.',
        'A delegated run takes its verified parent’s verdict, when its report met every criterion, arrived before the parent ended and was not corrected, reopened, redone or rejected. No nightly review and no token cost: silence never counts.'),
      // src/main/agents/receipts.ts; src/main/agents/run-verdicts.ts (ADR 0130)
      b('I segnali gratis: le ricevute del lavoro, registrate mentre girava (i comandi con il loro codice di uscita, i file cambiati, i commit e le PR). Se i test o i controlli del progetto, non toccati dall’agente, sono passati dopo l’ultima modifica e l’agente dice di aver finito, il lavoro è riuscito (peso × 0,7); se falliscono e l’agente lo ammette, è fallito. Un lavoro che hai già votato, rifatto o riaperto resta com’è.',
        'The free signals: the run’s receipts, recorded while it ran (the commands with their exit code, the files changed, commits and PRs). If the project’s tests or checks, untouched by the agent, passed after the last change and the agent says it finished, the run succeeded (weight × 0.7); if they fail and the agent admits it, it failed. A run you already judged, a redone or reopened run stays as it is.'),
      // src/shared/ppi.ts; src/main/agents/judge-agreement.ts; src/renderer/components/AgentStudio.tsx (ADR 0197)
      b('Accanto ai successi verificati, da 5 lavori giudicati sia da te sia da un giudice automatico, la «Stima con tutti i giudizi»: la media dei giudizi automatici (revisioni del Sentinel, ricevute) corretta da quanto sbagliano rispetto a te (prediction-powered inference), con la sua forchetta al 90%; e l’«Accordo Sentinel–te» (quota e kappa di Cohen, con quanti lavori).',
        'Beside the verified successes, from 5 runs judged both by you and by an automatic judge, the «Estimate with every judgment»: the mean of the automatic judgments (Sentinel reviews, receipts) corrected by how far they are from you (prediction-powered inference), with its 90% range; and the «Sentinel–you agreement» (share and Cohen’s kappa, with how many runs).'),
    ],
    analogy: b('Come il cruscotto di una flotta: consumi e tempi per veicolo, con scritto quando un dato manca invece di inventarlo.',
      'Like a fleet dashboard: consumption and times per vehicle, saying when a figure is missing instead of inventing it.'),
    tech: [
      tech(DATA, 'AgentMeasure { total, knownSubtotal, knownSessions, unknownSessions }; timing per categoria con medianMs.', 'AgentMeasure { total, knownSubtotal, knownSessions, unknownSessions }; timing per category with medianMs.'),
      // src/main/wiring.ts /api/agents/analytics
      tech(WHERE, 'Metriche delle run: IPC agents:metrics, anche filtrate per tag skill, app e repo; le statistiche delle sessioni restano interne (/api/agents/analytics).', 'Run metrics: agents:metrics IPC, also filtered by skill, app and repo tags; the session statistics stay internal (/api/agents/analytics).'),
    ],
    sources: ['src/main/agents/analytics.ts', 'src/main/agents/run-metrics.ts', 'src/main/agents/standing.ts', 'src/main/agents/run-verdicts.ts', 'src/renderer/components/AgentCatalogCard.tsx', 'src/renderer/components/ModelStandings.tsx', 'src/main/ipc-handlers/agents.ts', 'src/main/agents/collector.ts', 'docs/agent-evidence.md', 'docs/adr/0125-every-role-levels-up-from-outcomes.md', 'src/main/agents/receipts.ts', 'docs/adr/0130-run-receipts-before-reviews.md', 'docs/adr/0131-levels-by-job-size-and-bayesian-performance.md', 'docs/adr/0380-no-agent-levels.md', 'src/shared/ppi.ts', 'src/main/agents/judge-agreement.ts'],
  },
  {
    id: 'errors-rules',
    title: b('Errori e correzioni', 'Errors and corrections'),
    summary: b('Gli errori degli agenti finiscono nel brain; l’app li raggruppa, e tu puoi correggere un ragionamento mentre avviene.',
      'Agents’ errors land in the brain; the app groups them, and you can correct a line of reasoning while it happens.'),
    points: [
      // ADR 0037; src/renderer/brain/lib/stats.ts
      b('Quando correggi un agente, gli strumenti del brain scrivono una riga in ai-errors.md; l’app legge e raggruppa, non scrive.',
        'When you correct an agent, the brain’s tools write a line to ai-errors.md; the app reads and groups, it does not write.'),
      b('Ci sono 11 tipi ufficiali (es. test-passato-a-torto, richiesta-fraintesa, regola-ignorata); una riga illeggibile è «Formato non riconosciuto».',
        'There are 11 official types (e.g. test-passato-a-torto, richiesta-fraintesa, regola-ignorata); an unreadable line is "Unrecognised format".'),
      b('Un tipo è «ricorrente» da 2 righe in su; si confronta la settimana con la precedente.', 'A type is "recurring" from 2 rows up; the week is compared with the previous one.'),
      // src/renderer/lib/correction.ts, src/renderer/components/CorrectThought.tsx (ADR 0058)
      b('«Correggi» su un pezzo di ragionamento manda all’agente la citazione e la tua correzione; è bloccato se c’è una domanda aperta.',
        '"Correct" on a piece of reasoning sends the agent the quote and your fix; it is blocked while a question is open.'),
      // src/main/chats/manager.ts; src/main/agents/run-metrics.ts (ADR 0186: no ai-errors column)
      b('Le run contano correzioni esplicite e riaperture dell’utente dopo un report valido. Le righe di ai-errors.md non entrano nelle metriche delle run: il comando error dell’app non scrive la run.',
        'Runs count explicit corrections and user reopenings after a valid report. ai-errors.md lines are not part of the run metrics: the app’s error command does not write the run.'),
    ],
    analogy: b('Come il registro degli incidenti di un reparto: si annota, si raggruppa e si guarda se l’incidente torna.',
      'Like a department’s incident log: write it down, group it, and watch whether the incident comes back.'),
    tech: [
      tech(FILES, 'Nel brain: ai-errors.md (scritto da ops/tools/mem.mjs), politiche lette da /api/improve.', 'In the brain: ai-errors.md (written by ops/tools/mem.mjs), policies read from /api/improve.'),
      // src/renderer/lib/correction.ts QUOTE_MAX
      tech(LIMITS, 'Citazione della correzione ≤ 400 caratteri.', 'Correction quote ≤ 400 chars.'),
      tech(DATA, 'Messaggio: [Reasoning correction] / In your reasoning you wrote: «…» / Not like that: … ; «Al prossimo passo» solo con Claude.',
        'Message: [Reasoning correction] / In your reasoning you wrote: «…» / Not like that: … ; "At the next step" on Claude only.'),
    ],
    sources: ['src/main/chats/manager.ts', 'src/main/agents/run-metrics.ts', 'src/renderer/brain/lib/stats.ts', 'src/renderer/lib/correction.ts', 'src/renderer/components/CorrectThought.tsx', 'docs/adr/0037-useful-errors-and-stats.md', 'docs/adr/0058-correct-the-thought.md'],
  },
  {
    id: 'brain-scripts',
    title: b('Script e changelog del brain', 'Brain scripts and changelog'),
    summary: b('Gli script provati dei tuoi agenti stanno nel brain, riutilizzabili; ogni cambiamento al brain finisce nel changelog, che leggi nel Log.',
      'Your agents’ tested scripts live in the brain, ready to reuse; every change to the brain lands in the changelog, which you read in the Log.'),
    points: [
      // src/main/brain/scripts.ts
      b('Gli script stanno nella skill che li usa, nella sua cartella scripts/ (le query salvate in assets/queries/), come nel formato Agent Skills; l’intestazione dice titolo, cosa fa, come si usa, tag e l’ultimo test.',
        'Scripts live in the skill that uses them, in its scripts/ folder (saved queries in assets/queries/), as in the Agent Skills format; their header says title, what it does, how to run it, tags and the last test.'),
      // src/main/brain/scripts-tools.ts brain_scripts
      b('Ogni chat può cercarli prima di scrivere uno script nuovo, per riusarne uno che funziona.',
        'Every chat can look them up before writing a new script, to reuse one that works.'),
      // src/main/brain/scripts-tools.ts brain_script_save, brain_script_delete, brain_script_add; src/main/brain/auto-scripts.ts
      b('Senza chiederti l’ok: una chat aggiunge lo script che ha provato alla skill del compito (di base quella del suo ruolo), l’app salva da sola nella skill del ruolo un comando riutilizzabile riuscito con Esegui, l’Orchestrator corregge o elimina. Le credenziali sono rifiutate; un eliminato torna solo con Annulla nella cronologia della skill.',
        'Without asking you: a chat adds the script it ran to the task’s skill (by default its role’s own), the app saves a reusable command that worked with Esegui in the role’s skill by itself, the Orchestrator fixes or deletes. Credentials are refused; a deleted one comes back only with Undo in the skill’s history.'),
      // src/main/brain/changelog.ts
      b('Ogni cambiamento è una riga in changelog.md: quando, cosa, quale file, chi e perché. L’Orchestrator vi annota anche regole, skill e note che cambia.',
        'Every change is a line in changelog.md: when, what, which file, who and why. The Orchestrator also logs the rules, skills and notes it changes.'),
      // src/renderer/components/skills/SkillParts.tsx, UnassignedPanel.tsx; src/main/skills/assets.ts (ADR 0263); src/renderer/components/LogPage.tsx (ADR 0111)
      b('Ogni skill mostra sopra le istruzioni i suoi script, query, riferimenti e asset; un clic apre il file, nessun bottone esegue uno script. Gli script e le query delle vecchie cartelle scripts/ e queries/ passano da soli nella skill che li nomina, con una copia di sicurezza e Annulla (uno spostamento annullato non si rifà da solo); quelli che nessuna skill sola nomina, o che non sono testo UTF-8, li assegni tu dalla pagina Skill. Le righe del changelog stanno nel Log, tipo «Brain».',
        'Each skill shows its scripts, queries, references and assets above its instructions; a click opens the file, no button runs a script. The scripts and queries of the old scripts/ and queries/ folders move by themselves into the skill that names them, with a backup copy and Undo (a move you undo is not done again by itself); the ones no single skill names, or that are not UTF-8 text, you assign on the Skills page. The changelog lines are on the Log page, kind "Brain".'),
      // docs/adr/0076-brain-scripts-and-changelog.md
      b('Nessun classificatore sceglie gli script: con pochi script che si descrivono da soli basta la ricerca per parole.',
        'No classifier picks scripts: with a few self-describing scripts a word search is enough.'),
    ],
    analogy: b('Come la cassetta degli attrezzi di un’officina con il registro accanto: ogni attrezzo ha l’etichetta, e chi lo cambia lo scrive.',
      'Like a workshop toolbox with a logbook beside it: every tool is labelled, and whoever changes one writes it down.'),
    tech: [
      tech(TOOLS, 'brain_scripts (cerca), brain_script_add (aggiunge), brain_script_save e brain_script_delete (l’Orchestrator).', 'brain_scripts (search), brain_script_add (add), brain_script_save and brain_script_delete (the Orchestrator).'),
      tech(FILES, 'In ogni skill: scripts/<nome> e assets/queries/<nome>; nel brain: changelog.md; la copia della migrazione in <userData>/backups/scripts-queries/.', 'In each skill: scripts/<name> and assets/queries/<name>; in the brain: changelog.md; the move’s copy in <userData>/backups/scripts-queries/.'),
      tech(WHERE, 'Pagine: /api/scripts, /api/script?id=…, /api/changelog; evento scripts:changed.', 'Pages: /api/scripts, /api/script?id=…, /api/changelog; event scripts:changed.'),
      tech(LIMITS, 'Uno script ≤ 200 KB; la pagina legge le ultime 500 righe del changelog.', 'A script ≤ 200 KB; the page reads the latest 500 changelog lines.'),
    ],
    sources: ['src/main/brain/scripts.ts', 'src/main/brain/queries.ts', 'src/main/brain/scripts-tools.ts', 'src/main/brain/changelog.ts', 'src/main/skills/assets.ts', 'src/renderer/components/skills/SkillParts.tsx', 'src/renderer/components/LogPage.tsx', 'docs/adr/0076-brain-scripts-and-changelog.md', 'docs/adr/0263-scripts-and-queries-live-in-skills.md'],
  },
  {
    id: 'classifiers',
    title: b('I classificatori', 'The classifiers'),
    summary: b('Dove l’app smista qualcosa da sola senza spendere token: il tipo di lavoro, la posta dell’Orchestrator, i comandi delicati.',
      'Where the app sorts something by itself without spending tokens: the kind of work, the Orchestrator’s mail, sensitive commands.'),
    points: [
      // src/main/agents/discovery.ts agent_catalog (ADR 0186: the suggester is gone)
      b('Skill per un compito: nessun suggeritore (ADR 0186: 3 consigli giusti su 4129); l’Orchestrator, o il ruolo che delega, passa per nome le skill che servono. Un ruolo parte con le skill che il suo avvio gli dà e può usare anche quelle del motore e le tue personali, senza chiedere.',
        'Skills for a task: no suggester (ADR 0186: 3 right suggestions in 4129); the Orchestrator, or the role that delegates, passes the skills it needs by name. A role starts with the skills its launch gives it and may use the engine’s own and your personal ones too, without asking.'),
      // src/shared/work-concepts.ts CONCEPTS
      b('Italiano e inglese si incontrano: un piccolo lessico di lavori («correggi» = fix, «revisiona» = review, «fonti» = sources…) unisce le richieste in italiano e le skill scritte in inglese.',
        'Italian and English meet: a small lexicon of kinds of work ("correggi" = fix, "revisiona" = review, "fonti" = sources…) joins Italian requests and skills written in English.'),
      // src/shared/work-concepts.ts taskOf, builtinTask
      b('Tipo di lavoro, uno solo per tutta l’app (registro degli esiti, registro dei costi, stime): prima le regole del brain (estimates.json), poi il lessico integrato, poi «altro». Una richiesta che costruisce o corregge vince su un titolo che nomina solo un tema. Il tipo non sceglie il modello: lo decide la card del ruolo.',
        'Kind of work, one taxonomy for the whole app (outcome ledger, cost ledger, estimates): the brain’s rules first (estimates.json), then the built-in lexicon, then "altro". A request that builds or fixes wins over a title that only names a topic. The kind does not pick the model: the role’s card does.'),
      // src/main/chats/orchestrator-delivery.ts mailClassifier
      b('Posta per l’Orchestrator: urgente → subito; richiesta, finito o errore → raggruppata; solo avanzamento → silenziosa. Nel dubbio raggruppata: una richiesta tenuta ferma costa più di un’attesa.',
        'Mail for the Orchestrator: urgent → now; a request, done or error → grouped; progress only → quiet. When in doubt grouped: a request held back costs more than a wait.'),
      // src/shared/runnable.ts prodRisk; src/main/agents/tool-policy.ts readOnlyCommand
      b('Comandi: quelli di produzione (az, sqlcmd, script ops) chiedono un secondo clic e il main ricontrolla; per un ruolo a sola lettura un comando conta come lettura solo se è un lettore noto, senza concatenazioni, redirezioni, sottoespressioni né opzioni che scrivono o eseguono (sort e uniq solo dopo una pipe).',
        'Commands: production ones (az, sqlcmd, ops scripts) ask for a second click and main checks again; for a read-only role a command counts as reading only if it is a known reader, with no chaining, redirection, subexpression or option that writes or runs (sort and uniq only after a pipe).'),
      // src/renderer/lib/foreign.ts; src/main/chats/admission.ts; src/shared/waiting.ts
      // src/shared/roles.ts ROLE_DEFAULTS.orchestrator
      b('Altri: messaggi non scritti da te (mostrati attenuati), «Aspetta un lavoro» sul testo, la coda degli avvii a freddo (di base metà dei core alla volta; freno d’emergenza con CPU > 95% o RAM libera < 10%; tutti e tre in Impostazioni → Avanzate). Permessi e domande non sono indovinati: arrivano strutturati dalla CLI. Smistare un lotto di lavoro (una inbox, una lista di ticket) lo fa invece l’Orchestrator, una chat per richiesta, quando glielo affidi.',
        'Others: messages you did not type (shown muted), "Waits for work" on the text, the cold-start queue (by default half the cores at once; emergency brake at CPU > 95% or free RAM < 10%; all three in Settings → Advanced). Permissions and questions are not guessed: they arrive structured from the CLI. Triaging a batch of work (an inbox, a list of tickets) is instead the Orchestrator’s, one chat per request, when you hand it one.'),
    ],
    analogy: b('Come lo smistamento della posta in portineria: regole scritte, una casella «varie» quando non si capisce, e per un sacco intero di posta si chiama chi smista di mestiere.',
      'Like mail sorting at the front desk: written rules, a "misc" box when it is unclear, and for a whole sack of mail you call the person whose job is sorting.'),
    tech: [
      // src/shared/contract.ts TaskKind
      tech(DATA, 'TaskKind: qa-run, review, bug-fix, ops-read, writing, triage, research-web, investigation, app-feature, orchestrator, altro.',
        'TaskKind: qa-run, review, bug-fix, ops-read, writing, triage, research-web, investigation, app-feature, orchestrator, altro.'),
    ],
    sources: ['src/main/agents/discovery.ts', 'src/shared/work-concepts.ts', 'src/main/brain/routing.ts', 'src/main/brain/estimates.ts', 'src/shared/runnable.ts',
      'src/main/agents/tool-policy.ts', 'src/main/chats/orchestrator-delivery.ts', 'src/renderer/lib/foreign.ts', 'src/main/chats/admission.ts', 'src/shared/waiting.ts', 'src/shared/roles.ts'],
  },
  {
    id: 'permissions',
    title: b('Permessi e tetto dei permessi', 'Permissions and the permission ceiling'),
    summary: b('Quando un ruolo vuole fare qualcosa di delicato, la CLI chiede: l’app ti mostra il pannello e rispetta il tetto del ruolo.',
      'When a role wants to do something sensitive, the CLI asks: the app shows you the panel and enforces the role’s ceiling.'),
    points: [
      // src/main/chats/claude.ts onControlRequest; src/main/chats/acp.ts
      b('La richiesta arriva dal motore (Claude, Cursor, o Codex per comandi e modifiche) e diventa un pannello con le risposte disponibili.',
        'The request comes from the engine (Claude, Cursor, or Codex for commands and file changes) and becomes a panel with the available responses.'),
      b('«Consenti sempre», dove disponibile, vale solo per questa sessione. OpenCode e Cursor restano su una sola esecuzione: i consensi memorizzati dal motore potrebbero saltare i controlli successivi dell’app. Nessun file di impostazioni viene modificato.',
        '"Allow always", where available, lasts for this session only. OpenCode and Cursor stay once-only: remembered engine grants could skip later app checks. No settings file is changed.'),
      // src/main/brain/adapters/opencode-permission.ts (ADR 0232)
      b('OpenCode parte ogni volta con le regole dell’app: ciò che il ruolo può già fare (comandi, letture anche nel cervello, modifiche) va senza pannello; ciò che Claude ti blocca resta bloccato, qualunque cosa dica la configurazione di OpenCode; push, cancellazioni, file protetti e codice passato a una shell (bash -c, python -c) chiedono ancora. Mai più poteri del ruolo.',
        'OpenCode starts every time with the app’s rules: what the role may already do (commands, reads in the brain too, edits) runs without a panel; what Claude blocks for you stays blocked, whatever OpenCode’s own config says; pushes, deletions, protected files and code handed to a shell (bash -c, python -c) still ask. Never more than the role.'),
      // src/shared/contract/chats.ts PermissionMode; src/renderer/lib/format.ts labels
      b('Modalità: Chiedi ogni volta, Accetta le modifiche, Automatico, Solo piano, Senza permessi; si sceglie all’avvio o dal menu ⋯ (solo Claude).',
        'Modes: Ask every time, Accept edits, Automatic, Plan only, No permissions; chosen at start or from the ⋯ menu (Claude only).'),
      // src/main/chats/manager-sessions.ts launchMode (ADR 0290); src/main/chats/auto-permit.ts
      b('Una chat di Claude senza una modalità scelta da te parte in «Chiedi ogni volta», ma a rispondere è l’app: una richiesta passa, se non la trattiene una regola del tuo brain (per esempio Esegui per la produzione), o il limite che hai messo tu al ruolo. Così non decide il classificatore della modalità automatica di Claude Code. Se scegli tu una modalità sulla chat, vale la tua; «Solo piano» come predefinito del tuo Claude Code resta.',
        'A Claude chat with no mode chosen by you starts in "Ask every time", but the app is the one that answers: a request passes unless a rule of your brain (for example Esegui for production), or the limit you set on the role holds it. So the classifier of Claude Code’s automatic mode does not decide. A mode you choose on the chat wins; "Plan only" as your Claude Code default stays.'),
      // src/shared/agents.ts PERMISSION_CEILINGS; src/main/agents/tool-policy.ts
      b('Il tetto di un ruolo può essere plan, default o acceptEdits (lo cambi nella pagina Agenti, dopo la tua approvazione): una modalità più alta viene abbassata al tetto.',
        'A role’s ceiling can be plan, default or acceptEdits (changed on the Agenti page, after your approval): a higher mode is lowered to the ceiling.'),
      // src/main/chats/manager.ts (reset above ceiling, chat:set refusal)
      b('Se il motore sale da solo sopra il tetto, l’app lo riporta giù; cambiarlo a mano sopra il tetto è rifiutato.',
        'If the engine climbs above the ceiling by itself, the app sets it back; raising it by hand above the ceiling is refused.'),
      // src/main/agents/tool-policy.ts FAIL_CLOSED
      b('Una politica salvata illeggibile vale «solo lettura, tetto plan».', 'An unreadable stored policy means "read only, plan ceiling".'),
    ],
    analogy: b('Come la carta aziendale con un massimale: puoi chiedere un’autorizzazione, ma oltre il tetto non passa.',
      'Like a company card with a limit: you can ask for approval, but above the limit it does not go through.'),
    tech: [
      tech(TOOLS, 'Claude: can_use_tool; Cursor: session/request_permission; Codex: le approvazioni di comandi e modifiche.', 'Claude: can_use_tool; Cursor: session/request_permission; Codex: command and file-change approvals.'),
      tech(DATA, "PendingRequest { id, chatId, type: 'permission' | 'question' | 'command', tool, title, detail, input, noAlways?, alwaysRules? }.",
        "PendingRequest { id, chatId, type: 'permission' | 'question' | 'command', tool, title, detail, input, noAlways?, alwaysRules? }."),
      tech(LIMITS, 'Ordine: plan 0 < default 1 < acceptEdits 2 < auto 3 < bypassPermissions 4; auto e bypass non possono essere un tetto.',
        'Order: plan 0 < default 1 < acceptEdits 2 < auto 3 < bypassPermissions 4; auto and bypass cannot be a ceiling.'),
      tech(WHERE, 'Su Cursor (ACP) «sempre» è ignorato e solo il tetto plan è applicato; gli altri tetti risultano «dichiarati, non applicati».',
        'On Cursor (ACP) "always" is ignored and only the plan ceiling is enforced; other ceilings are "declared, not enforced".'),
      tech(WHERE, 'Su Codex plan/default impongono una sandbox in sola lettura; acceptEdits usa approvazioni on-request.',
        'On Codex, plan/default enforce a read-only sandbox; acceptEdits uses on-request approvals.'),
    ],
    sources: ['src/main/chats/claude.ts', 'src/main/chats/acp.ts', 'src/main/chats/codex.ts', 'src/shared/contract/chats.ts', 'src/shared/agents.ts', 'src/main/agents/tool-policy.ts', 'src/main/chats/manager.ts', 'src/main/chats/manager-sessions.ts', 'src/main/chats/auto-permit.ts', 'src/renderer/lib/format.ts'],
  },
  {
    id: 'questions',
    title: b('Domande e decisioni', 'Questions and decisions'),
    summary: b('Quando una chat «ti aspetta», la domanda resta in attesa finché rispondi: in fondo all’Orchestrator, una riga per ognuna.',
      'When a chat "waits for you", the question stays pending until you answer: at the bottom of the Orchestrator, one row each.'),
    points: [
      // src/renderer/store/state.ts pending; src/main/chats/manager.ts
      b('Ogni domanda, permesso o comando da rivedere entra nell’elenco «pending»; la chat resta ferma finché non rispondi.',
        'Every question, permission or command to review joins the "pending" list; the chat stays blocked until you answer.'),
      // src/renderer/components/QuestionsWindow.tsx OrchestratorAsks (ADR 0269); src/shared/answer-in-words.ts;
      // src/renderer/lib/field-answer.ts (ADR 0329); src/renderer/lib/quick-choice.ts (ADR 0382)
      b('Ogni richiesta è una riga in fondo all’Orchestrator (chi chiede, la domanda, le eventuali immagini o slide e i bottoni: Sì/No oppure 2-4 scelte brevi con una consigliata, più «Altro…» per rispondere con parole tue): un clic la apre lì come scheda, che scorre fino in fondo con il campo dell’Orchestrator sempre visibile sotto: per rispondere a una domanda o a un piano scrivi lì: con la scheda aperta quello che scrivi va diretto a chi chiede, come risposta, e la riga sparisce subito (una riga sopra il campo lo dice; per un piano è cosa cambiare, o l’ok se scrivi solo «approvo» o «sì»); se chiedi una spiegazione («in che senso?») arriva all’Orchestrator e la riga resta, e così un messaggio che stavi già scrivendo quando la scheda si è aperta. Con la scheda chiusa scrivi all’Orchestrator: se il messaggio risponde a una richiesta aperta le passa tutto il tuo messaggio e la riga sparisce, se parli d’altro resta. Scritto nella chat di chi chiede, è la sua risposta. Le proposte di lavoro e i comandi tengono il loro campo. Nessuna finestra sopra la pagina; nella chat dell’agente resta solo una riga «mandata all’Orchestrator · Vai».',
        'Every request is a row at the bottom of the Orchestrator (who asks, the question, any attached images or slides and its buttons: Yes/No or 2-4 short choices with one recommended, plus «Altro…» to answer in your own words): a click opens it there as a card, which scrolls to its end with the Orchestrator’s field always in sight below: to answer a question or a plan in your own words, write there: with the card open what you write goes straight to who asks, as your answer, and the row goes at once (a line over the field says so; for a plan it is what to change, or the ok when you write only «approvo» or «sì»); if you ask for an explanation («in che senso?») it reaches the Orchestrator and the row stays, and so does a message you were already writing when the card opened. With the card closed you write to the Orchestrator: if the message answers an open request it passes your whole message on and the row goes, if you talk of other things it stays. Written in the asking chat, it is its answer. Work proposals and commands keep their own field. No window over the page; the agent’s own chat keeps only a «sent to the Orchestrator · Go» line.'),
      // src/renderer/components/QuestionsWindow.tsx; OrchAskCard.tsx, QuestionDetails.tsx, QuestionVisuals.tsx, main/chats/remote-push.ts (ADR 0376, 0382)
      b('Puoi rispondere in qualsiasi ordine; Esc o la ✕ della riga vogliono dire «Ci penso dopo», non «rifiuta»: la riga va in una sola riga chiusa «N da rispondere dopo». La scheda aperta non cambia mentre la leggi: se l’agente scrive altro compare un avviso, e «Mostra» lo aggiunge. Un comando lasciato dalla chat viene prima della sua domanda: «Sì, eseguilo» lo lancia qui e l’esito risponde da solo. Su ogni domanda di un agente «Apri chat ↗» apre quella chat accanto all’Orchestrator per scrivergli, «Dettagli ▾» mostra lì le immagini grandi o le slide da sfogliare, perché lo chiede, cosa ha fatto e cosa succede (senza ripetere l’ultimo messaggio della chat); con il Controllo remoto acceso l’app porta da sola ogni domanda sul telefono.',
        'You can answer in any order; Esc or the row’s ✕ mean "Think about it later", not "deny": the row moves into one folded «N to answer later» line. The open card does not change while you read it: if the agent writes more a notice appears, and "Show" adds it. A command the chat left comes before its question: "Yes, run it" runs it here and the result answers by itself. On every agent question «Apri chat ↗» opens that chat beside the Orchestrator to write to it, «Dettagli ▾» shows in place large visuals or browsable slides, why it asks, what it did and what happens next (without repeating the chat’s last message); with Remote Control on, the app takes each question to the phone by itself.'),
      // src/renderer/lib/askContext.ts lastThoughtOf, src/renderer/components/AskContext.tsx AskThought (owner, 2026-11-10);
      // src/shared/ask-once.ts, src/main/chats/manager-requests.ts heldAsRepeat (ADR 0327);
      // src/shared/yes-no.ts mappedYesNo; src/main/chats/claude.ts refuseNotYesNo; src/main/chats/acp.ts (#378)
      b('La scheda aperta dice ogni cosa una volta, nell’ordine in cui si legge: la domanda, perché te la fa, le due strade con i loro bottoni, poi i dettagli («Cosa ho fatto», modifiche, controlli, file); scorre tutta insieme, senza riquadri che scorrono dentro. Per la domanda di un agente vedi anche il «Messaggio della chat»; il suo ragionamento è chiuso in «Ragionamento della chat» e contiene solo l’ultimo pezzo. Se rispondi con parole tue chiedendo una spiegazione, l’Orchestrator ti spiega in chat con parole semplici e la riga resta aperta; la stessa domanda torna solo dopo una risposta alle tue parole, mai da sola, e non compare due volte: la domanda di un agente non viene rifatta dall’Orchestrator come sua. Se uno strumento dell’agente accetta solo le sue etichette (per esempio «Approve Plan» e «Request Changes»), la scheda ti mostra comunque Sì e No e la tua risposta gli arriva come quell’etichetta, la stessa che avresti scelto tu nella sua chat.',
        'The open card says each thing once, in reading order: the question, why it asks, the two roads with their buttons, then the details («What I did», changes, checks, files); it scrolls as one page, with no box scrolling inside it. For an agent’s question you also see the «Chat message»; its reasoning is folded in «Chat reasoning» and holds only the last piece. When you answer in your own words asking for an explanation, the Orchestrator explains in the chat in plain words and the row stays open; the same question comes back only after a reply to your words, never by itself, and never shows twice: the Orchestrator does not ask an agent’s question again as its own. When a tool of the agent accepts only its own labels (for example «Approve Plan» and «Request Changes»), the card still shows you Sì and No and your answer reaches it as that label, the same one you would have picked in its chat.'),
      // src/main/chats/manager-requests.ts answerForUser; src/main/chats/user-action.ts (ADR 0269)
      b('Quello che dice l’Orchestrator vale come se l’avessi detto tu, sempre: scrive agli agenti come te e risponde alle loro domande, permessi e piani quando il tuo obiettivo o il brain bastano, poi te lo dice in una riga; non ti manda mai a scrivere nella chat di un agente o al PC. Solo produzione, database e Azure aspettano te: ti mostra il comando intero e lo lancia o risponde dopo il tuo sì, anche da Telegram o Controllo remoto. Un passo che puoi fare solo tu (VPN, login, un comando) arriva come messaggio semplice: se c’è un comando premi Esegui, altrimenti scrivi «fatto».',
        'What the Orchestrator says counts as if you had said it, always: it writes to agents as you and answers their questions, permissions and plans when your goal or the brain settle them, then tells you in one line; it never sends you to an agent’s chat or to the PC. Only production, databases and Azure wait for you: it shows you the whole command and runs it or answers after your yes, from Telegram or Remote Control too. A step only you can do (VPN, login, a command) arrives as a plain message: with a command press Run, without one write «fatto».'),
      // src/shared/command-dupes.ts, src/main/run/runner.ts start, src/renderer/components/CodeBlock.tsx RefLine (ADR 0299)
      b('Un comando, un pannello: se un messaggio ripete un comando che un’altra chat ha già lasciato per Esegui, o che sta già girando, non compare un secondo Esegui ma un rimando a quello («in attesa», «in corso», «finito, exit N») con «Apri». Un comando identico già in corso non parte mai una seconda volta: Esegui ti dice «Già in corso da N s, avviato da «chat»» e ti mostra il suo output. Se è finito da meno di 10 minuti ti chiede «Eseguito N min fa, exit X. Rieseguire?»; per produzione, database e Azure lo chiede per tutta la sessione dell’app. Vale anche da Telegram e Controllo remoto.',
        'One command, one panel: when a message repeats a command another chat already left for Esegui, or one that is already running, no second Esegui shows but a pointer to that one («waiting», «running», «finished, exit N») with «Open». An identical command already running never starts a second time: Esegui tells you «Already running for N s, started by «chat»» and shows its output. If it finished less than 10 minutes ago it asks «Ran N min ago, exit X. Run again?»; for production, databases and Azure it asks for the whole app session. The same holds from Telegram and Remote Control.'),
      // src/renderer/lib/later.ts, src/main/later.ts; src/main/chats/orchestrator-wake.ts QUIET (no timeout)
      b('«Rispondi dopo» mette da parte solo quella richiesta in «Da rispondere»; Ctrl+J apre la prossima cosa che ti aspetta. Non c’è scadenza: la richiesta sparisce solo se rispondi, se la CLI la ritira o se chiudi la chat.',
        '"Answer later" sets only that request aside in "To answer"; Ctrl+J opens the next thing waiting for you. There is no timeout: the request goes away only if you answer, the CLI withdraws it, or you close the chat.'),
      // src/renderer/components/AskImages.tsx, QuestionVisuals.tsx, SlideDeck.tsx, src/main/ask-image.ts SCREENSHOT_HINT (ADR 0382)
      b('Gli screenshot e le GIF che l’agente cita (PNG/JPG/WebP/GIF nella domanda, in un’opzione o nel brief, prima e dopo affiancati) e le slide esportate come immagini compaiono dentro la riga chiusa, nei Dettagli e nella scheda aperta; le slide si sfogliano e un clic apre tutto grande.',
        'Screenshots and GIFs the agent names (PNG/JPG/WebP/GIF in the question, an option or the brief, before and after side by side) and slides exported as images show inside the closed row, in Details and in the open card; slides are browsable and a click opens them large.'),
    ],
    analogy: b('Come i post-it sulla scrivania: restano lì finché non li togli tu, e puoi decidere di guardarli dopo pranzo.',
      'Like sticky notes on the desk: they stay until you remove them, and you can decide to look at them after lunch.'),
    tech: [
      tech(DATA, "Answer = { kind: 'permission', allow, always?, message? } | { kind: 'question', answers }.", "Answer = { kind: 'permission', allow, always?, message? } | { kind: 'question', answers }."),
      tech(FILES, 'Nessuna impostazione; le richieste messe da parte con «Rispondi dopo» restano in memoria fino alla risposta.', 'No setting; requests set aside with "Answer later" stay in memory until answered.'),
      tech(WHERE, 'Le domande non svegliano l’Orchestrator da sole (orchestrator-wake.ts); l’ordine è quello di arrivo.', 'Questions never wake the Orchestrator by themselves (orchestrator-wake.ts); the order is arrival order.'),
    ],
    sources: ['src/renderer/store/state.ts', 'src/renderer/lib/questions.ts', 'src/renderer/components/QuestionsWindow.tsx', 'src/renderer/components/QuestionVisuals.tsx', 'src/renderer/components/SlideDeck.tsx', 'src/renderer/lib/question-visuals.ts', 'src/renderer/lib/quick-choice.ts', 'src/shared/answer-in-words.ts', 'src/shared/ask-once.ts', 'src/renderer/lib/askContext.ts', 'src/renderer/components/AskContext.tsx', 'src/shared/yes-no.ts', 'src/renderer/components/AskImages.tsx', 'src/main/ask-image.ts', 'src/renderer/lib/later.ts', 'src/main/later.ts', 'src/main/chats/orchestrator-wake.ts', 'src/shared/contract/chats.ts', 'docs/adr/0382-question-visuals-choices-and-sticky-fast.md'],
  },
  {
    id: 'grindhouse',
    title: b('La Grindhouse', 'The Grindhouse'),
    summary: b('La pagina iniziale: un banco per ogni agente al lavoro, come in una bottega; la chat aperta mostra i browser che guida.',
      'The home page: one bench per working agent, as in a workshop; the open chat shows the browsers it drives.'),
    points: [
      // src/renderer/brain/pages/Home.tsx
      b('La pagina mostra un banco quadrato per agente, come in una bottega: l’omino del ruolo, grande, che fa il suo mestiere mentre la chat lavora (l’Artisan martella sull’incudine, la Sentinel pianta l’alabarda a terra) e cambia con lo stato (pensa, ti aspetta, ha finito, ha sbagliato, riposa), sotto il nome, cosa sta facendo adesso, il modello e l’effort con cui lavora («Opus 5.5 · high»), poi tempo e costo finora accanto alla stima (in ambra se la superano) e, mentre lavora, «In attività» in parole semplici, come sulle righe di ciò che ha avviato. I dettagli (modello, stima completa, link) si aprono dalla ⓘ della finestra aperta. Ferma e ✕ restano sempre in vista su ogni banco, gli altri comandi compaiono al passaggio del mouse; le richieste in attesa sono raccolte nell’Orchestrator, mantenendo il collegamento al worker originale. L’Orchestrator non ha un banco: il suo omino sta nella riga «sta pensando» della chat. Un clic sull’omino è un buffetto, un clic destro una bastonata: l’omino reagisce e, su un banco, il lavoro di quella chat ne tiene conto pochissimo nella performance del ruolo (un ventesimo di un tuo voto, una volta sola per lavoro: vale l’ultimo, cento clic contano come uno; tutti i lavori insieme al massimo mezzo voto). Sull’Orchestrator e sul fronte delle carte reagisce soltanto. Tutti i banchi sono alti uguali: quello che li farebbe crescere (una coda, un errore, il conto alla rovescia, i puntini del piano, i figli, i sotto-agenti del motore) sta in una riga sola in fondo. Lo sfondo è una bottega (assi di legno, barili, casse, una finestra sul tramonto); una torcia è accesa mentre la chat lavora e spenta quando riposa, e tutti gli omini restano ben visibili: vedi subito chi lavora. Una sosta di un istante (un permesso che l’app risolve da sola, il passaggio tra due turni) non fa lampeggiare «Ti aspetta». L’omino fa vedere quello che la chat sta facendo davvero: legge un libro, gira una clessidra per un comando, pesa i test su una bilancia d’ottone (l’Artisan invece martella per una modifica, un comando e i test), cerca con la lente, riceve una pagina web da un piccione viaggiatore, lancia un aeroplanino quando passa il lavoro a un altro: niente computer né schermi. Quando riposa, ogni ruolo ogni tanto si concede il suo vizio, una volta e poi sta fermo a lungo: l’Orchestrator la pipa, lo Strategist gli scacchi, lo Scout la fiaschetta, l’Artisan la birra, la Sentinel la lattina; sul fronte della sua carta in Agenti il vizio riparte subito. Gli omini parlano solo lì e a scacchi: due parole senza senso in un fumetto che sparisce da solo, ognuno col suo carattere (l’Orchestrator vecchio mago sereno, la Sentinel guardia spietata, l’Artisan fabbro burbero col sigaro…), a ogni clic; nella Grindhouse stanno zitti. Le frasi fisse non consumano token; una volta al giorno il modello più leggero ne scrive di nuove, con un tema del giorno, che restano una settimana (per spegnerle chiedi all’Orchestrator di spegnere le frasi del giorno, impostazione quipsDaily).',
        'The page shows one square bench per agent, as in a workshop: the role’s little person, large, doing its job while the chat works (the Artisan hammers on the anvil, the Sentinel slams its halberd on the ground) and changing with the state (thinking, waiting for you, done, failed, resting), below it the name, what it is doing now, the model and the effort it runs with («Opus 5.5 · high»), then time and cost so far next to the estimate (amber once past it) and, while it works, «Working» in plain words, as on the rows of what it started. The details (model, full estimate, links) open from the ⓘ of the open window. Stop and ✕ stay in sight on every bench, the other controls appear under the pointer; pending requests are collected in the Orchestrator while keeping the link to the original worker. The Orchestrator has no bench: its little person stands on the chat’s "thinking" line. A click on the little person is a pat, a right click a whack of the stick: it reacts and, on a bench, that chat’s job counts it very little in the role’s performance (a twentieth of a verdict of yours, once per job: the last one stands, a hundred clicks count as one; all the jobs together half a verdict at most). On the Orchestrator and on the front of the cards it only reacts. All the benches are the same height: what would make one grow (a queue, an error, the countdown, the plan’s dots, the children, the engine’s own sub-agents) is one line at its foot. The backdrop is a workshop (wooden planks, barrels, crates, a window on the sunset); a torch burns while the chat works and is out when it rests, and every person stays fully visible: you see at once who works. A stop of an instant (a permission the app answers by itself, the gap between two turns) does not flash «Waiting for you». The little person shows what the chat is really doing: it reads a book, turns an hourglass over for a command, weighs the tests on a brass balance (the Artisan hammers instead, for an edit, a command and the tests), searches with a lens, gets a web page from a carrier pigeon, throws a paper plane when it hands the work to another: no computers, no screens. At rest each role now and then allows itself its vice, once, then it stays still for a long while: the Orchestrator its pipe, the Strategist chess, the Scout its flask, the Artisan beer, the Sentinel a can; on the front of its card in Agents the vice starts again at once. The little people speak only there and at chess: two words of nonsense in a bubble that goes away by itself, each in its own character (the Orchestrator a serene old wizard, the Sentinel a merciless guard, the Artisan a gruff blacksmith with a cigar…), at every click; in the Grindhouse they keep quiet. The fixed lines use no tokens; once a day the lightest model writes new ones, with a theme of the day, kept for a week (to turn them off ask the Orchestrator to turn the lines of the day off, setting quipsDaily).'),
      // src/renderer/lib/agent-order.ts
      b('I banchi sono raggruppati per area, cioè l’ultima cartella del percorso di lavoro della chat.',
        'Benches are grouped by area, i.e. the last folder of the chat’s working path.'),
      // src/renderer/components/ChatTile.tsx (the three views), FullScreen.tsx (ADR 0287)
      b('Chat e browser di un agente sono una finestra sola con tre viste: «Chat», «Affiancati» e «Browser». In «Affiancati» trascini la linea tra i due per dare più spazio a uno (doppio clic la rimette al centro), e più pagine dello stesso agente sono schede sopra il browser. Lo schermo intero (F11 o Ctrl+Shift+F) copre tutta l’app, per la chat e per il browser, con le stesse tre viste; Ctrl+R mostra o nasconde l’Orchestrator accanto, Esc esce. Un browser che richiede il tuo intervento si apre da solo; uno non in vista continua a lavorare fuori schermo.',
        'An agent’s chat and browser are one window with three views: "Chat", "Side by side" and "Browser". In "Side by side" you drag the line between them to give one more room (a double click centres it again), and several pages of the same agent are tabs above the browser. Full screen (F11 or Ctrl+Shift+F) covers the whole app, for the chat and for the browser, with the same three views; Ctrl+R shows or hides the Orchestrator beside it, Esc leaves. A browser that needs you opens by itself; one out of view keeps working off screen.'),
      // src/renderer/components/ChildStrips.tsx
      b('Sotto ogni striscia compaiono i sottoagenti e i comandi ancora al lavoro, ciascuno con il nome dell’agente dell’app con cui gira, o con il tipo del motore («Explore · sola lettura» per la ricerca in sola lettura, l’unico permesso nelle chat dei ruoli; «nessun agente» solo se il motore non lo dice); quelli finiti spariscono subito (l’elenco completo resta in «Dettagli e collaboratori»). Finché un sottoagente lavora, la striscia madre dice «in attesa», non «finito».',
        'Under each strip appear the subagents and commands still at work, each with the name of the app agent it runs as, or the engine’s type ("Explore · read-only" for the read-only search, the only one allowed in role chats; "no agent" only when the engine names none); finished ones leave at once (the full list stays in "Details and collaborators"). While a subagent works, the parent strip says "waiting", not "finished".'),
      // src/renderer/components/RunEstimate.tsx, src/main/agents/task-estimate.ts (ADR 0087)
      b('Una striscia di un agente mostra una stima tratteggiata, «stima ~4 min · ~0,12 $ · su 12 task simili»: la mediana dei task simili già finiti (stesso agente sullo stesso modello, poi stesso agente, poi stesso tipo di lavoro; almeno 3), mai il tempo né il costo di questa esecuzione. Finito il lavoro diventa «~4 min → 6 min» con ✓ se il reale sta tra la metà e il doppio. Il «?» spiega il calcolo e quanto sono state precise le stime.',
        'An agent strip shows a dashed estimate, "estimate ~4 min · ~0,12 $ · from 12 similar tasks": the median of similar finished tasks (same agent on the same model, then same agent, then same kind of work; at least 3), never this run’s own time or cost. Once done it becomes "~4 min → 6 min" with ✓ when the actual is between half and double. The "?" explains the computation and how accurate the estimates have been.'),
      // src/main/chats/manager-delegation.ts settleReport; src/main/chats/auto-close.ts; src/renderer/components/AutoCloseNotice.tsx (ADR 0084)
      b('Un agente conclude l’incarico con un report finale esplicito, non con una mail di avanzamento. Quando non lavora più si chiude dopo il tempo scelto in Impostazioni (lo ritrovi con Ctrl+K). Se aspetta te, un permesso, i colleghi, figli o task in background resta aperto. Un piano non concluso lo tiene aperto fino al report finale, che chiude il piano (i passi rimasti diventano parziali).',
        'An agent completes its assignment with an explicit final report, not progress mail. Once idle it closes after the delay set in Settings (Ctrl+K finds it). It stays open while waiting for you, a permission, colleagues, children or background tasks. An unfinished plan keeps it open until its final report, which closes the plan (steps left become partial).'),
      // src/renderer/components/ChatTile.tsx
      b('Un banco mostra agente, attività e stato; un clic apre la chat, con modello, costi e cronologia. Per i lavori delegati di solito scrivi all’Orchestrator, ma ogni chat, anche quella di un agente delegato, mantiene il suo campo di risposta e «Continua»: puoi sempre scrivere a un agente direttamente. Le sue domande e i suoi comandi invece aspettano nell’Orchestrator: sul banco trovi solo «Vai». Sotto il nome ci sono le skill usate come piccoli chip (per Claude quelle che ha caricato; per gli altri motori quelle di cui ha letto lo SKILL.md, altrimenti «uso non tracciato»). La voce Grindhouse del menu, Ctrl+1 ed Esc ti portano sempre alla panoramica con tutti gli agenti, non al singolo agente. Chiudi una chat dal suo menu o con Ctrl+W.',
        'A bench shows agent, activity and state; a click opens the chat, with the model, the costs and the history. For delegated work you usually write to the Orchestrator, but every chat, a delegated agent’s too, keeps its reply field and Continue: you can always write to an agent directly. Its questions and commands wait in the Orchestrator instead: the bench only shows «Go». Under the name the skills used show as small chips (for Claude the ones it loaded; for other engines the ones whose SKILL.md it read, otherwise "use not tracked"). The Grindhouse entry of the menu, Ctrl+1 and Esc always take you to the overview with all the agents, not to a single agent. Close a chat from its menu or with Ctrl+W.'),
    ],
    analogy: b('Come il banco di orchestrator di uno studio: un fader per ogni canale, e il monitor di ciascuno sotto.',
      'Like a studio mixing desk: one fader per channel, and each one’s monitor below it.'),
    tech: [
      tech(WHERE, 'Pagina «home» (brain/pages/Home.tsx), strisce in components/AgentStrips.tsx, ordine in lib/agent-order.ts; ADR 0068.',
        'Page "home" (brain/pages/Home.tsx), strips in components/AgentStrips.tsx, order in lib/agent-order.ts; ADR 0068.'),
      tech(DATA, 'Una striscia è aperta se prefs.chatExpanded[id]; la vista è prefs.agentView[id] (chat, split, browser) e la proporzione prefs.agentSplit[id]; nessun ordine salvato, nessun trascinamento. ADR 0287.', 'A strip is expanded if prefs.chatExpanded[id]; its view is prefs.agentView[id] (chat, split, browser) and the ratio prefs.agentSplit[id]; no saved order, no dragging. ADR 0287.'),
    ],
    sources: ['src/renderer/brain/pages/Home.tsx', 'src/renderer/components/AgentStrips.tsx', 'src/renderer/lib/agent-order.ts', 'src/renderer/lib/grid.ts', 'src/renderer/components/ChatTile.tsx', 'src/renderer/components/RunEstimate.tsx', 'src/renderer/components/BrowserTile.tsx', 'src/main/chats/manager-delegation.ts'],
  },
  {
    id: 'memory-hub',
    title: b('La Memoria, un posto solo', 'Memoria, one place'),
    summary: b('Memoria è il posto unico di tutto quello che il brain contiene: in cima è viva (i contatori dal vivo, le ultime modifiche, «Manutenzione»), sotto le quattro schede Diario, Artifact, Skill e Proposte.',
      'Memoria is the one place for everything the brain holds: its top is alive (live counters, the latest changes, \"Maintenance\"), below it the four tabs Journal, Artifacts, Skills and Proposals.'),
    points: [
      // src/renderer/lib/memory-hub.ts, src/renderer/actions.ts, src/renderer/components/Sidebar.tsx
      b('Skill è una scheda di Memoria; i vecchi link e il tasto G S aprono la scheda giusta, quelli di Script (G T) aprono Skill sulla skill dello script; Approvate, Sempre caricato e Idee non ci sono più e i loro vecchi link aprono Memoria; «memoria/<scheda>» apre una scheda da un link. Statistiche non c’è più (contava regole e note): «memoria/statistiche» apre Skill, dove c’è l’uso di ogni skill.',
        'Skills is a Memoria tab; old links and the G S key open the right tab, the Script ones (G T) open Skills on the script’s skill; Approved, Always loaded and Ideas are gone and their old links open Memoria; \"memoria/<tab>\" opens a tab from a link. Statistics is gone (it counted rules and notes): \"memoria/statistiche\" opens Skills, where each skill’s use is.'),
      b('La voce Memoria nella barra porta il numero delle proposte che aspettano te; la scheda Proposte le mostra una alla volta.',
        'The Memoria entry in the rail carries the number of proposals waiting for you; the Proposals tab shows them one at a time.'),
      // src/renderer/components/brain-model/MemoryBrowser.tsx, src/main/brainmodel/memory-docs.ts (ADR 0245)
      b('«Diario e note» mostra la memoria fuori dalle skill: Adesso (now.md), i giorni del diario dal più recente, le idee, gli errori dell’AI e le note di conoscenza, divisi in scaffali. La ricerca trova i documenti che hanno tutte le parole (senza badare ad accenti e maiuscole), dice quante righe corrispondono e le evidenzia nel testo; «Apri nel visore» apre il file. Sola lettura, le righe con credenziali restano nascoste.',
        '\"Journal & notes\" shows the memory outside skills: Now (now.md), the journal days newest first, the ideas, the AI’s errors and the knowledge notes, on shelves. The search finds the documents holding every word (accents and case ignored), says how many lines match and highlights them in the text; \"Open in the viewer\" opens the file. Read-only, lines with credentials stay hidden.'),
      // src/renderer/components/library/ArtifactsTab.tsx, src/renderer/components/library/ArtifactBar.tsx, src/main/library/service.ts, src/main/library/tools.ts, src/shared/library.ts (ADR 0328)
      b('«Artifact» tiene solo quello che hai chiesto di preparare: un report, un’analisi, un documento, un piano, un confronto. L’agente che lo scrive lo dichiara da solo e il file resta dov’è sul disco; screenshot, prove, log e file di lavoro non ci entrano mai. Una lista sola, dal più recente, con la ricerca e la vista a griglia o elenco, 20 alla volta («Mostra altri»). Il clic apre ogni artifact qui nell’app: HTML e Markdown formattati, PDF, immagini e GIF, tabelle, e Word, Excel e PowerPoint come testo e tabelle («Apri con l’app» li apre con il loro programma, con l’impaginazione originale). La barra porta alla chat di origine, alle versioni (lo stesso report riscritto è un artifact solo con la sua storia) e ai correlati. La ✕ sulla scheda lo toglie dalla lista, il file resta. Un file sparito resta, segnato «File mancante».',
        '"Artifacts" holds only what you asked to have prepared: a report, an analysis, a document, a plan, a comparison. The agent that writes it declares it by itself and the file stays where it is on disk; screenshots, evidence, logs and working files never come in. One list, newest first, with search and a grid or list view, 20 at a time ("Show more"). A click opens every artifact here in the app: HTML and Markdown formatted, PDFs, pictures and GIFs, tables, and Word, Excel and PowerPoint as text and tables ("Open with the app" opens them with their own program, in their original layout). The bar leads to the source chat, the versions (the same report rewritten is one artifact with its history) and the related ones. The ✕ on a card takes it off the list, the file stays. A file that went stays, marked "File missing".'),
      b('La Dashboard non c’è più: i contatori sono in cima a Memoria, gli errori che si ripetono in Qualità, gli spunti dell’AI in ideas.md (scheda Diario); il resto erano doppioni.',
        'The Dashboard is gone: the counters are at the top of Memoria, the errors that repeat in Quality, the AI’s tips in ideas.md (Journal tab); the rest were duplicates.'),
      b('Ogni numero ha un «?» che dice come è calcolato; ogni pannello ha «Discuti», che prepara una bozza all’Orchestrator senza mai inviarla.',
        'Every number has a \"?\" saying how it is computed; every panel has \"Discuss\", which drafts for the Orchestrator and never sends.'),
    ],
    analogy: b('Come lo studio di casa dove tieni tutto: la scrivania con la posta da aprire e gli scaffali in ordine.',
      'Like the study at home where you keep everything: the desk with the mail to open and tidy shelves.'),
    tech: [
      tech(WHERE, 'Schede in lib/memory-hub.ts (HUB_TABS, parseHubArg, hubRedirect), reindirizzamento in actions.ts go(); pagina components/brain-model/MemoryPage.tsx; ADR 0122.',
        'Tabs in lib/memory-hub.ts (HUB_TABS, parseHubArg, hubRedirect), redirect in actions.ts go(); page components/brain-model/MemoryPage.tsx; ADR 0122.'),
      tech(TOOLS, 'artifact_save (ogni chat): l’agente dichiara il file che ha scritto perché l’hai chiesto; è l’unico modo in cui un file entra in Artifact (ADR 0328).',
        'artifact_save (every chat): the agent declares the file it wrote because you asked for it; the only way a file comes into Artifacts (ADR 0328).'),
      tech(DATA, 'Eliminare o modificare una skill passa dal registro delle modifiche; «Annulla» è brainmodel:rollback.',
        'Deleting or editing a skill goes through the change log; "Undo" is brainmodel:rollback.'),
    ],
    sources: ['src/renderer/components/brain-model/MemoryPage.tsx', 'src/renderer/components/brain-model/MemoryBrowser.tsx', 'src/main/brainmodel/memory-docs.ts', 'docs/adr/0245-memory-browser.md', 'src/renderer/lib/memory-hub.ts', 'src/main/brainmodel/service.ts'],
  },
  {
    id: 'tasks',
    title: b('Lettura DevOps', 'The DevOps read'),
    summary: b('La pagina Task non c’è più: la lettura di Azure DevOps resta e alimenta le attività pianificate, il riassunto del mattino e le notizie.',
      'The Task page is gone: the Azure DevOps read stays and feeds the scheduled activities, the morning brief and the news.'),
    points: [
      // src/main/tasks/service.ts
      b('La lettura usa il lettore devops-me.mjs: quello incluso nell’app, o quello del brain se c’è; legge le tue PR, le review, i work item e le menzioni, in sola lettura, a zero token.',
        'The read uses the devops-me.mjs reader: the one shipped with the app, or the brain’s own when it has one; it reads your PRs, reviews, work items and mentions, read-only, at zero tokens.'),
      // src/main/activities/sources/devops.ts
      b('Per vederla e filtrarla apri «Attività pianificate» (G O) e accendi un’attività DevOps; i vecchi link a Task, Oggi, Adesso e DevOps aprono quella pagina.',
        'To see and filter it, open "Scheduled activities" (G O) and turn on a DevOps activity; the old links to Task, Today, Now and DevOps open that page.'),
      b('Le impostazioni tasks.enabled, tasks.everyMin e tasks.sound non avviano più nulla: la lettura è quella dell’attività DevOps, che con una sola lettura per giro aggiorna anche questi dati (riassunto del mattino, qualità, chip). Senza un’attività DevOps accesa si aggiornano all’avvio dell’app e all’apertura del riassunto del mattino, che dice l’ora dei dati. Un solo avviso, quello dell’attività.',
        'The settings tasks.enabled, tasks.everyMin and tasks.sound no longer start anything: the read is the DevOps activity\'s, and its single read per run also refreshes this data (morning brief, quality, chips). Without a DevOps activity on, it refreshes at app start and when the morning brief opens, which shows the time of the data. One notice only, the activity\'s.'),
      // src/main/activities/sources/devops.ts
      b('Ogni attività DevOps fa la sua lettura con lo stesso lettore e tiene solo ciò che è nuovo dall’ultima volta: se non c’è niente, il giro costa zero token.',
        'Each DevOps activity does its own read with the same reader and keeps only what is new since last time: if there is nothing, the run costs zero tokens.'),
    ],
    analogy: b('È il contatore della posta: lo leggono le attività, la pagina Task era solo una finestra.',
      'It is the post meter: the activities read it, the Task page was just a window.'),
    tech: [
      tech(DATA, 'La cache tasks.json nella cartella dati dell’app; IPC tasks:get e l’evento tasks:state.',
        'The tasks.json cache in the app’s data folder; IPC tasks:get and the event tasks:state.'),
      tech(WHERE, 'Lettura e avvisi in src/main/tasks/, la sorgente delle attività in src/main/activities/sources/devops.ts (ADR 0374).',
        'Reads and alerts in src/main/tasks/, the activities’ source in src/main/activities/sources/devops.ts (ADR 0374).'),
    ],
    sources: ['src/main/tasks/service.ts', 'src/main/activities/sources/devops.ts'],
  },
  {
    id: 'setup',
    title: b('La prima configurazione', 'The first setup'),
    summary: b('Una sola finestra, tre momenti: lingua e nome, la tua AI, la prima richiesta vera all’Orchestrator. Il resto lo propone lui quando serve.',
      'One window, three moments: language and name, your AI, the first real request to the Orchestrator. It proposes the rest when it is needed.'),
    points: [
      // src/renderer/components/SetupLanguage.tsx; src/renderer/i18n/LangRoot.tsx
      b('Lingua e nome su una schermata: tre pulsanti, già scelta la lingua del sistema, e il campo del nome. Un clic cambia subito la lingua dell’app; il nome resta. La stessa lingua va in me.md per le chat e nel brain nuovo.',
        'Language and name on one screen: three buttons, the system language already picked, and the name field. A click changes the app’s language at once; the name stays. The same language goes into me.md for the chats and into the new brain.'),
      // src/renderer/components/SetupEngines.tsx; src/renderer/lib/setup-wizard.ts
      b('La tua AI: l’app cerca da sola Claude Code, Codex, Cursor e OpenCode su questo computer. Una già connessa è pronta senza clic. «Accedi» apre l’accesso ufficiale in una finestra a parte; la configurazione resta aperta e ricontrolla da sola ogni pochi secondi. La prima scelta è quella dell’Orchestrator e dei ruoli.',
        'Your AI: the app looks by itself for Claude Code, Codex, Cursor and OpenCode on this computer. One already signed in is ready with no click. "Accedi" opens the official sign-in in a separate window; the setup stays open and checks again by itself every few seconds. The first one chosen is the Orchestrator’s and the roles’.'),
      // src/renderer/components/FirstInterview.tsx; src/main/brain/projects-folder.ts; src/modules/ai-first/default-brain.ts
      b('Nessun’altra domanda: «Continua con …» crea un brain nuovo e vuoto nel posto predefinito, salva la cartella dei progetti se l’app la trova da sola e scrive nome e lingua in me.md. Un brain che hai già lo indichi in Impostazioni → Il mio spazio.',
        'No other question: "Continua con …" creates a new, empty brain in the default place, saves the projects folder when the app finds it by itself and writes name and language into me.md. A brain you already have is pointed to in Settings → My workspace.'),
      // src/renderer/components/SetupStage.tsx
      b('La prima richiesta si scrive dentro la stessa finestra: a destra l’anteprima diventa la chat vera dell’Orchestrator, con la squadra che si accende quando un ruolo lavora. Strumenti, cartelle e obiettivi non si chiedono qui: li propone l’Orchestrator la prima volta che servono.',
        'The first request is typed inside the same window: on the right the preview becomes the Orchestrator’s real chat, with the team lighting up when a role works. Tools, folders and goals are not asked here: the Orchestrator proposes them the first time they are needed.'),
      // src/renderer/components/ui.tsx Modal
      b('Niente dentro la finestra la chiude da solo: un clic fuori non fa nulla. «Più tardi» o Esc salvano la bozza e riprendono dallo stesso momento; la si riapre da Impostazioni → «Configura il mio lavoro».',
        'Nothing inside the window closes it by itself: a click outside does nothing. "Più tardi" or Esc save the draft and resume on the same moment; you reopen it from Settings → "Configura il mio lavoro".'),
    ],
    analogy: b('Come il primo giorno in un ufficio nuovo: ti chiedono come ti chiami, ti danno il badge e ti presentano subito la squadra al lavoro.',
      'Like the first day at a new office: they ask your name, hand you the badge and introduce you to the team at work right away.'),
    tech: [
      tech(WHERE, 'Le scelte stanno in config.json (brainRoot, projectsRoot, engineOn, orchestratorChats.harness); la bozza in setup.json; il brain nuovo usa projectsRoot come cartella dei repository (REPOS).',
        'The choices live in config.json (brainRoot, projectsRoot, engineOn, orchestratorChats.harness); the draft in setup.json; a new brain uses projectsRoot as its repositories folder (REPOS).'),
      tech(LIMITS, 'Ricerca dei progetti: solo nomi di cartelle e presenza di .git, al massimo 300 cartelle note alle CLI; nessun file aperto. Ricontrollo degli accessi: ogni 4 secondi per 3 minuti. La ricerca delle AI non consuma token.',
        'Projects search: folder names and .git presence only, at most 300 folders known to the CLIs; no file opened. Sign-in re-checks: every 4 seconds for 3 minutes. Looking for the AI tools spends no tokens.'),
    ],
    sources: ['src/renderer/components/FirstInterview.tsx', 'src/renderer/components/SetupEngines.tsx', 'src/renderer/components/SetupLanguage.tsx', 'src/renderer/components/SetupStage.tsx', 'src/renderer/lib/setup-wizard.ts', 'src/main/brain/projects-folder.ts', 'src/renderer/components/ProjectsFolderSetting.tsx', 'src/modules/ai-first/default-brain.ts', 'src/renderer/components/ui.tsx'],
  },
  {
    id: 'brain',
    title: b('Il brain: le note e la memoria', 'The brain: notes and memory'),
    summary: b('Una cartella di note, nuova e vuota alla prima configurazione (o un brain che hai già): gli agenti la leggono e la scrivono, l’app la mostra dal vivo.',
      'A folder of notes, new and empty at the first setup (or a brain you already have): agents read and write it, the app shows it live.'),
    points: [
      // src/main/agents/run-examples.ts, src/renderer/components/AgentContextInspector.tsx (ADR 0236)
      b('Quando un ruolo parte riceve fino a 2 esempi brevi di sue run passate riuscite e verificate (da te, da una review o dai controlli, mai dalla sola parola dell’agente) su compiti simili nello stesso repository: compito, risultato, controlli passati. Il Contesto della run dice quali ha ricevuto.',
        'When a role starts it gets up to 2 short examples of its own past runs that succeeded and were verified (by you, a review or the checks, never by the agent’s word alone) on similar tasks in the same repository: task, result, checks passed. The run’s Context says which it got.'),
      // src/main/brain/detect.ts isBrainFolder
      b('Si riconosce da brain.json (un brain nuovo) oppure da AGENTS.md più ops/tools/brain-site.mjs (un brain di prima); il percorso è salvato in config.json (brainRoot).',
        'It is recognised by brain.json (a new brain) or by AGENTS.md plus ops/tools/brain-site.mjs (an older brain); the path is saved in config.json (brainRoot).'),
      // src/main/rules/new-brain.ts writeFreshBrain, src/main/rules/tools.ts (ADR 0072)
      b('Un brain nuovo contiene solo me.md (il tuo profilo) e brain.json: regole, skill, agenti e strumenti dell’app restano nell’app e arrivano a ogni chat. now.md, ideas.md, ai-errors.md e journal/ nascono al primo uso.',
        'A new brain holds only me.md (your profile) and brain.json: the app’s rules, skills, agents and tools stay in the app and reach every chat. now.md, ideas.md, ai-errors.md and journal/ appear on first use.'),
      // brain-template/ops/tools/mem.mjs; src/main/brain/profile.ts; src/main/chats/mail.ts; src/main/skills/service.ts
      b('Gli strumenti del brain aggiornano le note con mem.mjs; l’app scrive anche il profilo me.md, la posta in ops/state/inbox/, brain-settings.json e file di skill/agenti, oltre allo stato in ops/state/improve/.',
        'Brain tools update notes through mem.mjs; the app also writes the me.md profile, mail under ops/state/inbox/, brain-settings.json and skill/agent files, as well as state in ops/state/improve/.'),
      // src/main/brain/live.ts
      b('Il feed dal vivo osserva la cartella e mostra le novità (idee, errori, decisioni…); «mentre eri via» segna quelle arrivate a app chiusa.',
        'The live feed watches the folder and shows what changed (ideas, errors, decisions…); "while you were away" marks those that came while the app was closed.'),
      // src/main/brainmodel/procedure-sources.ts (ADR 0077)
      b('Runbook e routine di un brain di prima diventano skill una volta sola e lasciano il file per una riga che rimanda alla skill; una sezione con righe che sembrano credenziali resta anche nel file, perché quelle righe non passano mai nella skill.',
        'Runbooks and routines of an older brain become skills once and leave their file for a line pointing to the skill; a section with lines that look like credentials stays in the file too, because those lines never pass into the skill.'),
      // src/main/brain/domains.ts, src/main/brain/sync.ts
      b('Più domini e sincronizzazione tra PC sono opzionali (domain.json); prima di ogni push passa il controllo di pubblicazione.',
        'Several domains and sync between PCs are optional (domain.json); every push goes through the publish guard first.'),
    ],
    analogy: b('Come il quaderno di bordo condiviso di un equipaggio: chi entra in turno lo legge, chi esce scrive cosa è successo.',
      'Like a crew’s shared logbook: whoever starts a shift reads it, whoever ends one writes what happened.'),
    tech: [
      // src/main/brain/live.ts debounce; src/main/brain/index.ts FEED_MAX
      tech(LIMITS, 'Feed: osservazione con attesa di 400 ms, 500 eventi tenuti.',
        'Feed: watching with a 400 ms debounce, 500 events kept.'),
      tech(DATA, "domain.json { name, scope: 'everywhere' | 'this-pc', remote?, denyList? }; senza file = un dominio «solo questo PC».",
        "domain.json { name, scope: 'everywhere' | 'this-pc', remote?, denyList? }; no file = one \"this PC only\" domain."),
      tech(WHERE, 'Il server dati del brain (brain-site.mjs) gira su una porta 127.0.0.1; il main inoltra solo GET su percorsi ammessi.',
        'The brain’s data server (brain-site.mjs) runs on a 127.0.0.1 port; main forwards only GETs on allowed paths.'),
    ],
    sources: ['src/main/rules/new-brain.ts', 'src/main/rules/tools.ts', 'src/main/brain/detect.ts', 'src/main/brain/live.ts', 'src/main/brain/index.ts', 'src/main/brainmodel/procedure-sources.ts', 'src/main/brain/domains.ts', 'src/main/brain/sync.ts', 'src/main/brain/profile.ts', 'src/main/chats/mail.ts', 'src/main/brain/brain-settings.ts', 'src/main/skills/service.ts', 'brain-template/ops/tools/mem.mjs', 'brain-template/map.md'],
  },
  {
    id: 'search',
    title: b('La ricerca (Ctrl+K)', 'Search (Ctrl+K)'),
    summary: b('Cerca in chat, messaggi, branch e note del brain; nelle note del brain anche per significato, con un modello locale e offline.',
      'Searches chats, messages, branches and brain notes; in the brain notes by meaning too, with a local, offline model.'),
    points: [
      // src/main/search/service.ts
      b('Indicizza le chat degli ultimi 30 giorni (sempre quelle aperte), i branch git delle cartelle delle chat e i file .md del brain.',
        'It indexes chats of the last 30 days (open ones always), the git branches of the chats’ folders and the brain’s .md files.'),
      // src/main/search/text-index.ts
      b('Ogni parola della ricerca deve comparire; maiuscole e accenti non contano.', 'Every word of the query must appear; case and accents do not matter.'),
      b('Punteggio: corrispondenza nel titolo, poi frase intera, poi parole sparse, più un premio per le cose recenti.',
        'Score: a match in the title, then the whole phrase, then loose words, plus a bonus for recent things.'),
      b('L’indice di chat e branch si aggiorna solo quando cerchi (al massimo ogni 2 secondi), senza timer né osservatori.', 'The chats and branches index refreshes only when you search (at most every 2 seconds), with no timer or watcher.'),
      // src/main/search/hybrid/service.ts, engine.ts (ADR 0094 hybrid brain search)
      b('Il gruppo «Nel brain» usa la ricerca ibrida: parole (BM25, anche con un errore di battitura) e significato (multilingual-e5, scaricato una volta e poi offline), così una frase in inglese trova una nota in italiano. Finché il modello non è pronto cerca solo per parole.',
        'The "In the brain" group uses the hybrid search: words (BM25, a typo allowed too) and meaning (multilingual-e5, downloaded once then offline), so an English phrase finds an Italian note. Until the model is ready it searches by words only.'),
      // src/renderer/components/CommandPalette.tsx
      b('Risultati in gruppi: «Chat trovate», «Nei messaggi», «Branch», «Nel brain»; al massimo 6 per gruppo.',
        'Results in groups: "Chats found", "In messages", "Branches", "In the brain"; at most 6 per group.'),
    ],
    analogy: b('Come l’indice analitico di un libro, con un bibliotecario che per le note del brain capisce anche cosa intendi.',
      'Like a book’s index, with a librarian who, for the brain notes, also understands what you mean.'),
    tech: [
      tech(LIMITS, 'Ricerca da 2 a 200 caratteri; 2 000 000 caratteri per chat; 4000 file del brain, 1 MB l’uno.', 'Query from 2 to 200 chars; 2,000,000 chars per chat; 4000 brain files, 1 MB each.'),
      tech(DATA, 'Titolo 600 + testo + recentezza (fino a 150, lineare su 30 giorni); frase 200; parole 100.', 'Title 600 + text + recency (up to 150, linear over 30 days); phrase 200; words 100.'),
      tech(WHERE, 'Chat e branch: indice in memoria nel processo main (src/main/search), canale search:query. Brain: indice ibrido in userData/search/index.db, in un worker, lo stesso usato da /api/search e dallo strumento brain_search delle chat.', 'Chats and branches: in-memory index in the main process (src/main/search), channel search:query. Brain: hybrid index in userData/search/index.db, in a worker, the same one /api/search and the chats’ brain_search tool use.'),
    ],
    sources: ['src/main/search/service.ts', 'src/main/search/text-index.ts', 'src/main/search/sources.ts', 'src/main/search/hybrid/service.ts', 'src/main/search/hybrid/engine.ts', 'src/renderer/components/CommandPalette.tsx', 'docs/adr/0023-full-text-search.md', 'docs/adr/0094-hybrid-brain-search.md'],
  },
  {
    id: 'file-viewer',
    title: b('Il visualizzatore di file', 'The file viewer'),
    summary: b('Apre in sola lettura un file citato in chat o nel brain, alla riga giusta, solo dentro le cartelle di lavoro.',
      'Opens a file mentioned in a chat or the brain read-only, at the right line, only inside the working folders.'),
    points: [
      // src/main/ipc-handlers/app.ts (allowed roots); src/main/file-view.ts
      b('Cartelle ammesse: il brain, la cartella del repo dell’app (Impostazioni) e la cartella della chat.',
        'Allowed folders: the brain, the app’s repo folder (Settings) and the chat’s folder.'),
      b('Rifiuta file fuori da queste cartelle (controllato prima e dopo aver risolto il percorso reale), radici di disco e condivisioni di rete.',
        'It refuses files outside these folders (checked before and after resolving the real path), drive roots and network shares.'),
      b('Non mostra file «privati»: cartelle che iniziano con un punto (tranne .github e .githooks) o nomi come secret, token, password.',
        'It does not show "private" files: folders starting with a dot (except .github and .githooks) or names like secret, token, password.'),
      b('Testo fino a 1 MB; .jsonl come tabella; il resto come codice numerato, colorato come in un editor con le guide di rientro. Un percorso relativo scritto in chat si cerca nella cartella della chat, poi in quelle delle chat che ha avviato, dei progetti e delle altre chat. Word, Excel e PowerPoint si aprono come testo e tabelle, senza l’impaginazione originale.',
        'Text up to 1 MB; .jsonl as a table; the rest as numbered code, coloured as in an editor with indent guides. A relative path written in a chat is looked for in the chat’s folder, then in those of the chats it started, of the projects and of the other chats. Word, Excel and PowerPoint open as text and tables, without their original layout.'),
      // src/renderer/brain/components/ReportHtml.tsx, ReportImages.tsx
      b('Report Markdown e HTML con le loro immagini (incorporate in base64 o file accanto al report), mai da internet; un clic su un’immagine la apre grande. L’HTML è ripulito: niente script, moduli o caricamenti esterni.',
        'Markdown and HTML reports with their images (embedded as base64 or files beside the report), never from the internet; a click on an image opens it large. The HTML is cleaned: no scripts, forms or external loads.'),
      // src/renderer/components/viewer/ViewerOverlay.tsx, ShotsCompare.tsx; brain/components/FindBar.tsx, Toc.tsx; brain/pages/FileDiff.tsx; src/main/full-screen.ts
      b('Si apre sopra la pagina, che resta com’era: Esc lo chiude, Alt+←/→ passano tra i file aperti. «Schermo intero» (F11) porta la finestra dell’app a tutto schermo e il file la occupa tutta; Esc esce dallo schermo intero, un altro Esc chiude. Ctrl+F cerca nel testo, un documento lungo ha l’indice a lato, Confronta mostra le modifiche affiancate parola per parola, e gli screenshot prima e dopo di un agente si confrontano affiancati o con un cursore.',
        'It opens above the page, which stays as it was: Esc closes it, Alt+←/→ move between the files opened. "Full screen" (F11) puts the app window on the whole screen and the file takes all of it; Esc leaves full screen, another Esc closes. Ctrl+F searches the text, a long document has its contents beside it, Compare shows the changes side by side word by word, and an agent’s before and after screenshots compare side by side or with a slider.'),
      // src/main/peek-file.ts
      b('Cliccare un percorso in chat apre prima un’anteprima piccola (14 righe), senza scrivere né eseguire nulla.',
        'Clicking a path in a chat first opens a small preview (14 lines), writing and running nothing.'),
    ],
    analogy: b('Come una teca di museo: guardi da vicino, ma non tocchi e non porti via.', 'Like a museum display case: you look closely, but you do not touch or take it away.'),
    tech: [
      // src/shared/file-view.ts FileReference
      tech(DATA, 'FileReference { path, line?, column?, chatId? }, da «percorso:riga:colonna» o «#L10C2».', 'FileReference { path, line?, column?, chatId? }, from "path:line:column" or "#L10C2".'),
      tech(LIMITS, 'FILE_VIEW_BYTES = 1 000 000; immagini png/jpg/webp ≤ 4 MB e 4096 px per lato; oltre 4000 righe una finestra attorno alla riga citata.',
        'FILE_VIEW_BYTES = 1,000,000; png/jpg/webp images ≤ 4 MB and 4096 px a side; beyond 4000 lines a window around the cited line.'),
      tech(WHERE, 'Canale app:readFile → readFileView nel main; pagina «file» (brain/pages/FileViewer.tsx).', 'Channel app:readFile → readFileView in main; page "file" (brain/pages/FileViewer.tsx).'),
    ],
    sources: ['src/shared/file-view.ts', 'src/main/file-view.ts', 'src/main/peek-file.ts', 'src/main/ipc-handlers/app.ts', 'src/renderer/brain/pages/FileViewer.tsx', 'src/renderer/brain/components/ReportHtml.tsx', 'src/renderer/brain/components/ReportImages.tsx'],
  },
  {
    id: 'costs',
    title: b('Costi e limiti di utilizzo', 'Cost and usage limits'),
    summary: b('La barra in alto mostra la spesa di oggi e le finestre del piano; i limiti di spesa avvisano, non fermano.',
      'The top bar shows today’s spend and the plan’s windows; spending limits warn, they do not stop.'),
    points: [
      // src/renderer/components/UsageBar.tsx
      b('In alto: spesa di oggi e limite settimanale di ogni harness fissata (Claude di base; la finestra di 5 ore di Claude da 70% in su). Un clic apre tutte le harness (Claude, Cursor, Codex, OpenCode, Antigravity) con sessione, settimana o piano e quando si azzerano; la puntina fissa o toglie una harness dalla barra; sotto, le chat di oggi dalla più cara. Verde sotto 70%, ambra da 70%, rosso da 90%.',
        'At the top: today’s spend and the weekly limit of every pinned harness (Claude by default; Claude’s 5-hour window from 70% up). A click opens every harness (Claude, Cursor, Codex, OpenCode, Antigravity) with its session, week or plan and when they reset; the pin adds or removes a harness from the bar; below, today’s chats from the most expensive. Green below 70%, amber from 70%, red from 90%.'),
      // ADR 0379: the Costi page left (it read Claude's costs only)
      b('Non c’è una pagina dei costi: leggeva solo i costi di Claude. I costi restano un calcolo interno (stime, metriche degli agenti) e la barra in alto; i costi per agente sono sul retro della sua carta in Agenti.',
        'There is no costs page: it read Claude’s costs only. Costs stay an internal calculation (estimates, the agents’ metrics) and the top bar; per-agent costs are on the back of its card in Agenti.'),
      // src/main/chats/live-cost.ts priceUsage
      b('Il costo di un turno si calcola dai token ai prezzi di models.json, poi viene sostituito dal costo reale che la CLI riporta a fine turno.',
        'A turn’s cost is computed from tokens at models.json prices, then replaced by the real cost the CLI reports at the end of the turn.'),
      b('Per Claude è un prezzo di listino API: con l’abbonamento è un costo equivalente, non una fattura.',
        'For Claude it is an API list price: on a subscription it is an equivalent cost, not an invoice.'),
      // src/main/brain/budget.ts
      b('I limiti di spesa (al giorno, per chat) avvisano all’80% e al 100%, una volta sola; al 100% arriva anche un avviso urgente.',
        'Spending limits (per day, per chat) warn at 80% and 100%, once each; at 100% an urgent alert comes too.'),
      b('Nessun limite ferma una chat da solo.', 'No limit stops a chat by itself.'),
      // src/main/brain/settings-schema.ts COMPACT_WINDOW
      b('Claude compatta automaticamente il contesto vicino alla finestra configurata da «Compatta le chat Claude a (token)», default 200 000.',
        'Claude automatically compacts context near the window configured by "Compact Claude chats at (tokens)", default 200,000.'),
    ],
    analogy: b('Come il contachilometri con la spia della riserva: ti avvisa, ma l’auto non si spegne da sola.',
      'Like a fuel gauge with the reserve light: it warns you, but the car does not switch itself off.'),
    tech: [
      tech(FILES, 'Spesa di Claude da <brain>/ops/tools/cost.mjs ogni 3 minuti; stato degli avvisi in budget-state.json.', 'Claude spend from <brain>/ops/tools/cost.mjs every 3 minutes; alert state in budget-state.json.'),
      tech(DATA, 'Costo = (input·prezzo + scritture cache + letture cache + output·prezzo) / 1e6, con fascia per prompt lunghi.', 'Cost = (input·price + cache writes + cache reads + output·price) / 1e6, with a long-prompt tier.'),
    ],
    target: [
      // src/shared/contract/settings.ts budget 'ask' mode; nothing subscribes to the alert
      b('La modalità «chiedi» dei limiti (fermare o continuare?) è descritta ma oggi aggiunge solo una nota all’avviso.',
        'The limits’ "ask" mode (stop or continue?) is described but today only adds a note to the alert.'),
    ],
    sources: ['src/renderer/components/UsageBar.tsx', 'src/main/chats/live-cost.ts', 'src/main/brain/budget.ts', 'src/main/brain/usage.ts', 'src/main/brain/settings-schema.ts'],
  },
  {
    id: 'mcp-servers',
    title: b('Connettori e server MCP', 'Connectors and MCP servers'),
    summary: b('In Impostazioni → Connettori aggiungi una volta i server MCP: l’app li dà a Claude, Cursor e Codex, con i token cifrati e i limiti di ogni agente.',
      'In Settings → Connectors you add MCP servers once: the app gives them to Claude, Cursor and Codex, with encrypted tokens and each agent’s limits.'),
    points: [
      // src/renderer/components/ConnectorsHub.tsx; src/modules/onboarding/AppScreen.tsx
      b('Una sola sezione: gli account dell’app (Azure DevOps, GitHub, Jira) e i server MCP come schede, ognuna con stato, uso, strumenti, ruoli e un solo «Prova».',
        'One section: the app’s accounts (Azure DevOps, GitHub, Jira) and the MCP servers as cards, each with state, use, tools, roles and one "Prova".'),
      // src/main/mcp-servers/store.ts
      b('Un server è locale (un comando, es. npx) o remoto (un indirizzo https); il token si scrive una volta, viene cifrato sul computer e poi si vede solo mascherato. Un token incollato nel JSON non finisce mai in un file: passa nel campo mascherato. Un server remoto con login OAuth (es. Keycloak) ha «Accedi»: il login si fa nel browser e l’app tiene l’accesso cifrato e lo rinnova da sola.',
        'A server is local (a command, e.g. npx) or remote (an https address); the token is typed once, encrypted on the computer and then shown only masked. A token pasted in the JSON never lands in a file: it moves to the masked field. A remote server with an OAuth login (e.g. Keycloak) has "Accedi": you log in in the browser and the app keeps the access encrypted and renews it by itself.'),
      // src/shared/mcp-paste.ts; src/renderer/components/McpAddPanel.tsx; src/main/mcp-servers/service.ts test()
      b('«Aggiungi server MCP»: incolli il JSON del README (mcpServers), una riga di comando o un indirizzo e il modulo si compila da solo, oppure scegli un server tra i più usati. «Salva e prova» (e «Prova» su ogni scheda) apre il server come farebbe una chat, elenca i suoi strumenti e, se non va, dice l’errore e come sistemarlo.',
        '"Aggiungi server MCP": paste the README’s JSON (mcpServers), a command line or an address and the form fills itself, or pick a popular server. "Salva e prova" (and "Prova" on each card) opens the server as a chat would, lists its tools and, when it fails, says the error and how to fix it.'),
      // src/main/mcp-servers/gateway.ts
      b('Le chat raggiungono i server solo attraverso l’app (127.0.0.1): il token resta nell’app, mai nei file di configurazione dei motori. Un server il cui programma non parte non viene riavviato per ogni chat: la sua scheda mostra l’errore e l’app lo riprova dopo 10 minuti, o subito con «Prova». Un server che rifiuta l’accesso (login scaduto, token sbagliato) lo dice sulla sua scheda, con «Accedi» o il campo Token: finché non lo sistemi le chat non lo usano.',
        'Chats reach the servers only through the app (127.0.0.1): the token stays in the app, never in the engines’ config files. A server whose program does not start is not started again for every chat: its card shows the error and the app tries it again after 10 minutes, or at once with "Prova". A server that refuses the access (an expired login, a wrong token) says so on its card, with "Accedi" or the Token field: until you fix it, chats cannot use it.'),
      // src/shared/mcp-servers.ts chainAllows, effectiveAccess; src/renderer/components/McpAddPanel.tsx ServerRoles
      b('Ogni scheda server ha i ruoli da accendere con un clic, Orchestrator compreso.',
        'Each server card has role chips to turn on with one click, the Orchestrator included.'),
      b('Un lavoratore non ha mai più accesso della chat che l’ha avviato, e una modifica vale subito anche per le chat aperte.',
        'A worker never has more access than the chat that started it, and a change applies at once to open chats too.'),
      // src/main/mcp-servers/import.ts
      b('«Importa da Claude e Cursor» legge le loro configurazioni senza cambiarle e senza copiare i segreti: i token li reinserisci tu.',
        '"Importa da Claude e Cursor" reads their configs without changing them and without copying secrets: you type the tokens again.'),
      // src/main/appctl/config.ts connector; src/main/mcp-servers/service.ts agentSave
      b('All’Orchestrator basta chiedere: aggiunge, cambia, prova o toglie un server e lo dà a un ruolo, con «Annulla» nel feed. Un server che aggiunge, o di cui cambia cosa avvia, resta spento finché non premi «Attiva» sulla sua scheda, che mostra esattamente il comando. I token non li vede mai: li scrivi tu.',
        'Just ask the Orchestrator: it adds, changes, tests or removes a server and gives it to a role, with "Annulla" in the feed. A server it adds, or whose command it changes, stays off until you press "Attiva" on its card, which shows exactly the command. It never sees tokens: you type them.'),
    ],
    analogy: b('Come un portiere d’albergo che tiene le chiavi: gli ospiti chiedono a lui di aprire, e lui apre solo le stanze del loro piano.',
      'Like a hotel concierge who keeps the keys: guests ask him to open a door, and he opens only the rooms on their floor.'),
    tech: [
      tech(FILES, 'userData/mcp-servers.json (server, accesso per ruolo, ultima prova) e mcp-secrets.json (token cifrati con safeStorage).',
        'userData/mcp-servers.json (servers, per-role access, last test) and mcp-secrets.json (tokens encrypted with safeStorage).'),
      tech(WHERE, '/mcp/ext/<chat>/<server>/<token>; Claude con --mcp-config, Cursor in ACP session/new, Codex con -c mcp_servers.<id>.url.',
        '/mcp/ext/<chat>/<server>/<token>; Claude via --mcp-config, Cursor in ACP session/new, Codex via -c mcp_servers.<id>.url.'),
      tech(DATA, 'Accesso per ruolo e server: all, read, none o un elenco di strumenti; assente = all. «Lettura» = annotations.readOnlyHint.',
        'Access per role and server: all, read, none or a list of tools; absent = all. "Read" = annotations.readOnlyHint.'),
    ],
    target: [
      b('I server che chiedono un accesso OAuth nel browser e quelli solo SSE (vecchio trasporto) non sono ancora supportati.',
        'Servers that need an OAuth sign-in in the browser and SSE-only ones (old transport) are not supported yet.'),
    ],
    sources: ['src/main/mcp-servers/store.ts', 'src/shared/mcp-paste.ts', 'src/renderer/components/McpAddPanel.tsx', 'src/main/mcp-servers/gateway.ts', 'src/main/mcp-servers/service.ts', 'src/main/mcp-servers/import.ts', 'src/shared/mcp-servers.ts',
      'src/renderer/components/ConnectorsHub.tsx', 'docs/adr/0086-app-managed-mcp-servers.md'],
  },
  {
    id: 'updates',
    title: b('Aggiornamenti', 'Updates'),
    summary: b('Tu usi una copia stabile e congelata. «Aggiorna» in Impostazioni → Aggiornamenti la porta all’ultima versione con un clic.',
      'You use a frozen stable copy. "Aggiorna" in Settings → Updates brings it to the latest version with one click.'),
    points: [
      // ADR 0007; scripts/release.mjs
      b('Stabile = una release congelata in %LOCALAPPDATA%/second-brain/releases; dev = tutto ciò che parte dal repo, con dati separati.',
        'Stable = a frozen release in %LOCALAPPDATA%/second-brain/releases; dev = anything run from the repo, with separate data.'),
      b('npm run promote accetta solo main pulito, esegue tutti i controlli e copia la build in una release mai sovrascritta.',
        'npm run promote accepts only a clean main, runs all checks and copies the build into a release that is never overwritten.'),
      b('Se la finestra nuova non compare entro 30 secondi la release è segnata come guasta e riparte la precedente.',
        'If the new window does not appear within 30 seconds the release is marked bad and the previous one starts.'),
      // src/main/update/download.ts; src/main/index.ts (45 s)
      b('Nella versione Windows installata, 45 secondi dopo l’avvio l’app cerca l’ultima release su GitHub, la scarica e verifica gli sha256.',
        'In the installed Windows version, 45 seconds after start the app looks for the latest release on GitHub, downloads it and checks the sha256s.'),
      // src/main/update/wiring.ts RESTART_LIFECYCLE_VERIFIED = false: the ready package says it cannot be applied yet
      b('Quando il pacchetto è pronto lo vedi in «Aggiornamenti»: scaricato e preparato, ma non installato (l’applicazione automatica è spenta).',
        'When the package is ready you see it in "Updates": downloaded and prepared, but not installed (automatic apply is switched off).'),
      // ADR 0075; src/main/update/source.ts, src/renderer/components/AppUpdateSettings.tsx
      b('«Aggiorna» in Impostazioni → Aggiornamenti conta cosa c’è di nuovo su GitHub, poi scarica (solo avanzamento rapido), ricostruisce e riavvia sull’ultima versione, senza la suite di test.',
        '"Aggiorna" in Settings → Updates counts what is new on GitHub, then downloads it (fast-forward only), rebuilds and restarts on the latest version, without the test suite.'),
      // ADR 0074; src/main/appctl/tools.ts app_update_code
      b('Puoi anche chiedere all’Orchestrator «aggiornati»: porta la cartella del codice all’ultima versione, ma passarci resta il tuo clic su «Aggiorna».',
        'You can also ask the Orchestrator to "update": it brings the code folder to the latest version, but switching to it stays your click on "Aggiorna".'),
    ],
    analogy: b('Come il cambio di una gomma con la ruota di scorta pronta: se la nuova non tiene, rimetti quella di prima.',
      'Like changing a tyre with the spare ready: if the new one does not hold, you put the old one back.'),
    tech: [
      tech(FILES, 'current.json (current, previous, bad), launch.cmd; userData second-brain (stabile, MCP 4319) e second-brain-dev (dev, MCP 4329).',
        'current.json (current, previous, bad), launch.cmd; userData second-brain (stable, MCP 4319) and second-brain-dev (dev, MCP 4329).'),
      tech(LIMITS, 'JSON della release ≤ 2 MB, zip ≤ 1,5 GB, cache ≤ 4 GB; checkpoint ≤ 8 MB.', 'Release JSON ≤ 2 MB, zip ≤ 1.5 GB, cache ≤ 4 GB; checkpoint ≤ 8 MB.'),
    ],
    target: [
      // src/main/update/wiring.ts RESTART_LIFECYCLE_VERIFIED = false; src/main/update/checkpoint.ts
      b('Installare il pacchetto preparato e riavviare (checkpoint di bozze e preferenze, poi ripristino automatico se fallisce): il codice c’è ma è spento finché il riavvio non è verificato.',
        'Installing the prepared package and restarting (checkpoint of drafts and preferences, then automatic rollback on failure): the code is there but switched off until the restart is verified.'),
    ],
    sources: ['scripts/release.mjs', 'scripts/pull.mjs', 'src/main/update/source.ts', 'src/renderer/components/AppUpdateSettings.tsx', 'src/main/update/download.ts', 'src/main/update/wiring.ts', 'src/main/update/checkpoint.ts', 'docs/adr/0007-self-hosting.md', 'docs/adr/0075-update-button-without-tests.md'],
  },
  {
    id: 'maintenance',
    title: b('La manutenzione del brain', 'Brain maintenance'),
    summary: b('Solo quando premi «Manutenzione»: un clic, l’app riordina skill e memoria e un agente invisibile crea o aggiorna le skill da come lavori davvero; ogni cambio ha un perché e un «Annulla».',
      'Only when you press "Manutenzione": one click, the app tidies skills and memory and an invisible agent creates or updates skills from how you really work; every change has a reason and an "Undo".'),
    points: [
      // src/main/brainmodel/service.ts start(), brainmodel/research.ts runAll (ADR 0153, 0379)
      b('Parte solo dal tuo clic, mai da sola: la pulizia non spende token (lavoro sul testo fatto sul tuo PC), poi la ricerca usa il modello più forte con un tetto di 20 $ e ti avvisa quando finisce. La ricerca fa una cosa sola: crea skill nuove, aggiorna quelle che ci sono e propone di togliere quelle che non servono. Legge le chat dall’ultima manutenzione, le righe che i ruoli hanno annotato per una skill e le richieste che ripeti.',
        'It starts only from your click, never by itself: the cleanup spends no tokens (text work on your PC), then the research uses the strongest model with a 20 $ cap and gives you a notice when it ends. The research does one thing: it creates new skills, updates the existing ones and proposes removing those that do not help. It reads the chats since the previous maintenance, the lines the roles noted for a skill and the requests you repeat.'),
      // src/main/brainmodel/repeats.ts (ADR 0379)
      b('«Richieste che ripeti»: i tuoi messaggi degli ultimi 30 giorni, raggruppati per parole in comune senza spendere token; un gruppo conta se torna almeno 3 volte in 2 giorni diversi. Andamento → Manutenzione li mostra con gli esempi e la skill che li copre, o «nessuna skill»; la ricerca parte da lì.',
        '"Requests you repeat": your messages of the last 30 days, grouped by shared words without spending tokens; a group counts when it comes back at least 3 times on 2 different days. Trends → Maintenance shows them with examples and the skill that covers them, or "no skill"; the research starts from there.'),
      // src/main/proposals/policy.ts (ADR 0379)
      b('Una skill nuova o cambiata dalla ricerca entra da sola, con «Annulla» in Andamento → Manutenzione (dove vedi anche quante volte è stata usata dopo); se annulli più del 5% delle ultime 20, torna a chiedere. Togliere una skill si chiede sempre. Un errore nuovo nei log dell’app diventa una carta «Apro la issue?»: con il tuo sì apre la issue su GitHub; se l’elenco delle issue aperte non si è potuto leggere tutto («dedup da verificare»), apre la pagina di GitHub già compilata e premi tu Submit. Se rifiuti le ultime cinque carte di questo tipo (o ne approvi una sola), l’app smette di proportele per tre mesi.',
        'A skill the research creates or changes goes in by itself, with "Undo" in Trends → Maintenance (where you also see how often it was used afterwards); if you undo more than 5% of the last 20, it asks again. Removing a skill is always asked. A new error in the app’s logs becomes a card "Open the issue?": with your yes it opens the issue on GitHub; if the list of open issues could not be read in full («dedup da verificare»), it opens GitHub\'s pre-filled page and you press Submit. If you turn down the last five cards of this kind (or approve only one), the app stops proposing them for three months.'),
      // src/main/brainmodel/jobs.ts repeated-task, merge-skills, corrections, merge-memory
      b('Se tre o più lavori finiti chiedono la stessa cosa e nessuna skill la copre, scrive una skill nuova; due skill quasi uguali diventano una. Le lezioni imparate dalle tue correzioni vanno nel testo del ruolo o in una skill.',
        'When three or more finished jobs ask the same thing and no skill covers it, it writes a new skill; two near-identical skills become one. Lessons learnt from your corrections go to the role’s text or a skill.'),
      // src/main/brainmodel/jobs.ts migration, src/main/brainmodel/upgrade.ts, src/shared/brain-layout.ts
      b('Una volta sola, i vecchi runbook e le sezioni «routines» del brain diventano skill, con un resoconto. Con una nuova versione, il brain si mette in pari da solo: l’app descrive dove tiene ogni tipo di contenuto e ciò che nelle note ora ha un suo posto ci viene spostato, con un rimando dove stava: uno script in scripts/, una query SQL o KQL in queries/ (da lì script e query passano nella skill che li usa), un’idea («Idea:», «💡», le voci sotto «## Idee») in ideas.md con la nota da cui viene, la data e se era tua o dell’IA. Un agente senza strumenti decide solo quando c’è qualcosa da spostare.',
        'Once, the brain’s old runbooks and "routines" sections become skills, with a report. With a new version the brain catches up by itself: the app describes where it keeps each kind of content, and what in the notes now has a place of its own moves there, with a pointer where it was: a script to scripts/, an SQL or KQL query to queries/ (from there scripts and queries move into the skill that uses them), an idea ("Idea:", "💡", the items under "## Ideas") to ideas.md with the note it came from, the date and whether it was yours or the AI’s. An agent with no tools decides only when there is something to move.'),
      // src/main/brainmodel/brain-lint.ts, lint-cards.ts, rules/launch-memory.ts (ADR 0194)
      b('Al clic controlla anche il brain senza spendere token: note che nessuna nota collega, link che non portano a niente, parole citate in tre note senza una nota loro, fatti e skill che citano file che non ci sono più («Il file citato non c’è più: tolgo il fatto?»). Un fatto così non viene più dato agli agenti.',
        'On the click it also checks the brain without spending tokens: notes no note links to, links that lead nowhere, words cited in three notes with no note of their own, facts and skills citing files that are gone ("The cited file is gone: remove the fact?"). Such a fact is no longer given to the agents.'),
      // src/main/brainmodel/changes.ts rollback, item-delta.ts, success-check.ts (ADR 0194)
      b('Cambia una riga alla volta, mai un file riscritto da capo (una modifica che toglierebbe righe senza dire perché è rifiutata); ogni cambio finisce nel registro con cosa, perché e le prove, e «Annulla» rimette il testo di prima se nessuno l’ha cambiato dopo. Ogni proposta dice «riuscito se…» con una misura che l’app calcola da sola: una settimana dopo, se è andata peggio, una carta chiede «Questo cambio non ha aiutato: lo annullo?» con i numeri.',
        'It changes one line at a time, never a file rewritten from scratch (a change that would drop lines without saying why is refused); every change goes to the log with what, why and the evidence, and "Undo" puts the earlier text back if nobody changed it since. Every proposal says "worked if…" with a measure the app computes by itself: a week later, if it got worse, a card asks "This change did not help: undo it?" with the numbers.'),
      // jobs.ts header, research-prompt.ts researchFrame, research.ts propose: research limits (ADR 0379)
      b('Non tocca mai da sola regole, permessi, strumenti, motore, modello o limiti di un ruolo, né l’app: propone solo skill. Prima di proporre apre le chat che mostrano il bisogno e le skill vicine: se una skill lo copre ma non è servita, cambia quella invece di farne una nuova; una skill nuova solo se almeno 3 richieste o 2 chat mostrano lo stesso bisogno. Al massimo cinque skill e tre da togliere per ricerca, sette in tutto, le più utili per prime.',
        'It never changes rules, a role’s permissions, tools, engine, model or limits, or the app, by itself: it proposes skills only. Before proposing it opens the chats that show the need and the nearby skills: if a skill covers it but did not help, it changes that one instead of making a new one; a new skill only when at least 3 requests or 2 chats show the same need. At most five skills and three to remove per research, seven in all, the most useful first.'),
    ],
    analogy: b('Come chi riordina l’archivio quando glielo chiedi: unisce i doppioni, scrive le schede che mancano e lascia un biglietto per ogni cosa spostata, così la rimetti a posto se non ti piace.',
      'Like someone who tidies the archive when you ask: merges duplicates, writes the missing cards and leaves a note for everything moved, so you can put it back if you do not like it.'),
    tech: [
      tech(DATA, 'BrainChange { id, at, job, kind: skill | agent | rule | memory, action, target, summary, reason, evidence, rolledBackAt?, canRollback }.',
        'BrainChange { id, at, job, kind: skill | agent | rule | memory, action, target, summary, reason, evidence, rolledBackAt?, canRollback }.'),
      tech(FILES, 'userData/brain-changes.json: ultimi 400 cambi, istantanee prima/dopo fino a 256 KB ciascuna.', 'userData/brain-changes.json: last 400 changes, before/after snapshots up to 256 KB each.'),
      // src/main/log-digest.ts, src/main/brainmodel/log-scan.ts (ADR 0192)
      tech(FILES, 'userData/logs/digest-YYYY-MM.jsonl: un riepilogo al giorno dei log, tenuto 90 giorni (i log completi 14, la pagina Log 7); la manutenzione ci trova gli errori nuovi dell’app anche dei giorni i cui log non ci sono più.', 'userData/logs/digest-YYYY-MM.jsonl: one summary per day of the logs, kept 90 days (the full logs 14, the Log page 7); the maintenance finds the app’s new errors there, also for days whose logs are gone.'),
      tech(LIMITS, 'Lavori: migration, upgrade, corrections, repeated-task, merge-skills, merge-memory; solo al clic su «Manutenzione», la migrazione un minuto dopo l’avvio.', 'Jobs: migration, upgrade, corrections, repeated-task, merge-skills, merge-memory; only on a «Manutenzione» click, the migration a minute after start.'),
    ],
    sources: ['src/main/brainmodel/jobs.ts', 'src/main/brainmodel/upgrade.ts', 'src/shared/brain-layout.ts', 'src/main/brain/queries.ts', 'src/main/brainmodel/changes.ts', 'src/main/brainmodel/service.ts', 'src/shared/brain-model.ts', 'src/renderer/components/brain-model/MaintenanceButton.tsx',
      'src/main/brainmodel/item-delta.ts', 'src/main/brainmodel/brain-lint.ts', 'src/main/brainmodel/success-check.ts', 'docs/adr/0194-itemized-maintenance-lint-and-success-criteria.md'],
  },
  {
    id: 'proposals',
    title: b('Memoria → Proposte', 'Memory → Proposals'),
    summary: b('Tutto quello che l’app propone e aspetta il tuo sì è una carta in un solo mazzo: una alla volta, approvi o rifiuti.',
      'Everything the app proposes and that waits for your yes is a card in a single deck: one at a time, you approve or reject.'),
    points: [
      // ADR 0123; src/main/proposals/sources.ts (SOURCES), src/main/proposals/service.ts, src/renderer/components/brain-model/ProposalsDeck.tsx, src/renderer/lib/proposals.ts
      b('Il mazzo raccoglie le proposte della manutenzione (modifiche alle skill, skill nuove, cosa dimenticare, issue per l’app), skill candidate, richieste di impostazioni degli agenti, modelli e prove dei ruoli, politiche dell’auto-miglioramento e i cambi che la manutenzione ha già fatto negli ultimi 14 giorni. Quello che un ruolo impara in un lavoro non è una carta: lo legge la manutenzione.',
        'The deck gathers the maintenance’s proposals (skill changes, new skills, what to forget, issues for the app), skill candidates, the agents’ setting requests, the roles’ models and trials, the self-improvement policies and the changes the maintenance already made in the last 14 days. What a role learns in a job is not a card: the maintenance reads it.'),
      b('Ogni carta dice chi l’ha proposta, dove (chat e run), quando e con quali prove; la più recente sta in cima, i filtri sopra la dividono per gruppo.',
        'Every card says who proposed it, where (chat and run), when and with what evidence; the newest is on top, the filters above split it by group.'),
      b('Trascina a destra o premi ✓ (→) per approvare, a sinistra o ✕ (←) per rifiutare; Z o Ctrl+Z annulla l’ultima scelta finché non è partita, dopo circa 6 secondi o alla scelta seguente.',
        'Drag right or press ✓ (→) to approve, left or ✕ (←) to reject; Z or Ctrl+Z undoes the last choice until it is sent, after about 6 seconds or at the next choice.'),
      b('Un cambio già applicato si mostra «già applicato» con Tieni o Annulla: Annulla è il ripristino del registro dei cambi, Tieni lo toglie dal mazzo.',
        'A change already made shows as "already applied" with Keep or Undo: Undo is the change log’s rollback, Keep takes it off the deck.'),
      b('Ogni decisione passa dalla strada di sempre della sua fonte, e prima l’app ricontrolla che la carta sia ancora aperta; se la fonte rifiuta, la carta torna con il motivo.',
        'Every decision goes through its source’s usual path, and first the app checks again that the card is still open; if the source refuses, the card comes back with the reason.'),
      b('Una skill candidata si approva solo dopo aver aperto la bozza e le prove; le altre pagine non decidono più, rimandano qui. Il numero accanto a Memoria conta le carte aperte.',
        'A skill candidate can be approved only after opening its draft and evidence; the other pages no longer decide, they point here. The number beside Memory counts the open cards.'),
      // ADR 0193; src/main/proposals/policy.ts, src/main/proposals/ledger.ts
      b('Le carte ovvie si applicano da sole: un tipo (skill, regole, fatti, apprendimento) che arriva dalla stessa fonte e su cui hai detto sì almeno 10 volte con margine sicuro si applica senza chiederti e finisce in «Applicate da sole», con Annulla e il conto delle carte risparmiate questa settimana. Una skill nuova o cambiata dalla ricerca della manutenzione entra da sola fin dalla prima (ADR 0379). I «Tieni» sui cambi già fatti non contano per le proposte nuove.',
        'Obvious cards apply by themselves: a kind (skills, rules, facts, learning) from the same source you said yes to at least 10 times with a safe margin applies without asking and lands in "Applied by themselves", with Undo and the count of cards saved this week. A skill the maintenance’s research creates or changes goes in by itself from the first one (ADR 0379). Keeping changes already made does not count for new proposals.'),
      b('Ruoli, permessi, strumenti, hook, impostazioni, produzione, script e query, ciò che toglie qualcosa o annulla un cambio, issue e testi verso l’esterno si chiedono sempre. Se annulli più del 5% delle ultime 20 applicate da sole, quel tipo torna a chiedere. Ogni carta rimasta dice «Te la chiedo perché: …», senza suggerirti la risposta.',
        'Roles, permissions, tools, hooks, settings, production, scripts and queries, what removes something or takes a change back, issues and texts going outside are always asked. If you undo more than 5% of the last 20 that applied by themselves, that kind asks again. Every card left says "I’m asking because: …", without suggesting the answer.'),
    ],
    analogy: b('Come la pila della posta sulla scrivania: una busta alla volta, la apri, decidi, passi alla prossima, finché la pila è vuota.',
      'Like the pile of mail on the desk: one envelope at a time, you open it, decide, move to the next, until the pile is empty.'),
    tech: [
      tech(DATA, 'Proposal { id `<fonte>:<id>`, source, group, applied, title, content, facts, provenance { who, chat?, runId?, files?, at, evidence }, canApprove, canReject, blocked?, readFirst? }.',
        'Proposal { id `<source>:<id>`, source, group, applied, title, content, facts, provenance { who, chat?, runId?, files?, at, evidence }, canApprove, canReject, blocked?, readFirst? }.'),
      tech(WHERE, 'IPC proposals:list, proposals:count, proposals:decide; evento proposals:changed { count }. I «Tieni» in userData/proposals-reviewed.json (60 giorni).',
        'IPC proposals:list, proposals:count, proposals:decide; event proposals:changed { count }. The "Keep" marks in userData/proposals-reviewed.json (60 days).'),
      tech(LIMITS, 'Decisioni in userData/proposal-decisions.json (ultime 2000); da sola quando il limite inferiore di Wilson al 90% del sì è ≥ 0,80, cioè 11 sì di fila (sale di 0,05 per ogni annullata, al massimo 0,95); un annullamento dal registro dei cambi conta come no. IPC proposals:shown, proposals:undoAuto.',
        'Decisions in userData/proposal-decisions.json (last 2000); by itself when the 90% Wilson lower bound of the yes share is ≥ 0.80, that is 11 yes in a row (up 0.05 for each one undone, at most 0.95); a rollback from the change log counts as a no. IPC proposals:shown, proposals:undoAuto.'),
    ],
    sources: ['src/shared/proposals.ts', 'src/main/proposals/sources.ts', 'src/main/proposals/service.ts', 'src/renderer/lib/proposals.ts', 'src/renderer/components/brain-model/ProposalsDeck.tsx'],
  },
  {
    id: 'trials',
    title: b('Versioni in prova', 'Trial versions'),
    summary: b('Quello che l’app non cambia da sola diventa una proposta in Memoria → Proposte, con i numeri prima e dopo.',
      'What the app does not change by itself becomes a proposal in Memory → Proposals, with the numbers before and after.'),
    points: [
      // src/main/agents/lifecycle.ts header
      b('Testi e skill dei ruoli si aggiornano da soli; modello, strumenti e permessi solo con il tuo sì, su una carta di Memoria → Proposte (la pagina Agenti rimanda lì).',
        'The roles’ texts and skills update by themselves; model, tools and permissions only with your yes, on a card of Memory → Proposals (the Agents page points there).'),
      // src/main/agents/trials.ts evaluateTrial
      b('Una versione in prova si confronta con la versione di prima sugli stessi lavori (stesso ruolo, stesse skill): fino a 21 giorni, servono almeno 5 lavori per parte.',
        'A trial version is compared with the version before on the same jobs (same role, same skills): up to 21 days, at least 5 jobs on each side.'),
      // src/main/agents/trials.ts: improved / safe
      b('Propone di tenerla solo se migliora qualcosa che conta (riuscita, correzioni, rifacimenti) senza costare, durare o chiedere molto di più; altrimenti propone di tornare indietro.',
        'It proposes keeping it only when something that matters improves (success, corrections, rework) without costing, lasting or asking much more; otherwise it proposes going back.'),
      // src/main/agents/trials.ts: coverage < 60%
      b('Se meno del 60% dei lavori ha un esito, aspetta: senza esiti non c’è niente da confrontare. Il tuo voto sulla striscia è ciò che riempie il confronto.',
        'When fewer than 60% of the jobs have an outcome, it waits: without outcomes there is nothing to compare. Your vote on the strip is what fills the comparison.'),
      // src/main/agents/suggestions.ts (tier rule); src/main/proposals/sources.ts (trial, tier)
      b('Ogni proposta dice perché, cosa cambia e i numeri con quanti lavori li sostengono; la decidi tu, o la chiudi.',
        'Every proposal says why, what changes and the numbers with how many jobs back them; you decide it, or dismiss it.'),
    ],
    analogy: b('Come provare una ricetta nuova accanto alla vecchia per tre settimane, sugli stessi piatti, e decidere solo quando hai assaggiato abbastanza.',
      'Like trying a new recipe beside the old one for three weeks, on the same dishes, and deciding only once you have tasted enough.'),
    tech: [
      tech(LIMITS, 'TRIAL_DAYS = 21 giorni; almeno 5 lavori comparabili per parte; copertura degli esiti ≥ 60%; successo −5 punti = ritorno; costo e tempo entro ×1,25.',
        'TRIAL_DAYS = 21 days; at least 5 comparable jobs per side; outcome coverage ≥ 60%; success −5 points = revert; cost and time within ×1.25.'),
      tech(FILES, 'userData/agent-lifecycle.json (le proposte); le versioni in role-history.json.', 'userData/agent-lifecycle.json (the proposals); the versions in role-history.json.'),
    ],
    sources: ['src/main/agents/trials.ts', 'src/main/agents/lifecycle.ts', 'src/main/agents/suggestions.ts', 'src/main/proposals/sources.ts'],
  },
  {
    id: 'auto-close',
    title: b('La chiusura automatica', 'Automatic close'),
    summary: b('Un agente che ha consegnato il rapporto e non lavora più si chiude da sé; chi aspetta qualcosa resta aperto e dice cosa.',
      'An agent that has delivered its report and no longer works closes by itself; one waiting for something stays open and says what.'),
    points: [
      // ADR 0084; src/main/chats/auto-close.ts
      b('Quando un ruolo di lavoro ha mandato il rapporto finale ed è fermo, dopo il tempo scelto in Impostazioni (di serie 2 minuti) la sua chat viene archiviata.',
        'When a work role has sent its final report and is idle, after the time chosen in Settings (2 minutes by default) its chat is archived.'),
      // src/main/chats/auto-close.ts AUTO_CLOSE_WARNING_MS
      b('Prima di chiudere mostra un avviso di 2 minuti sulla striscia: «Resta aperto» la ferma.',
        'Before closing it shows a 2-minute notice on the strip: "Keep open" (Resta aperto) stops it.'),
      // src/shared/auto-close.ts AutoCloseWaiting; src/renderer/lib/waiting-label.ts (#359)
      b('Resta aperta una chat che aspetta qualcosa di vero, scritto in breve sulla striscia al posto dello stato: «Aspetta te: domanda», «Aspetta te: permesso», «Aspetta te: piano», «Aspetta te: passo» (un passo tuo fuori dalla chat, scritto nell’Orchestrator: mai «domanda» senza una domanda aperta), «Aspetta Esegui», «Aspetta 2 sotto-chat», «In background: 1», «Aspetta posta», «Senza report» o «Non salvato» (modifiche non committate o commit non pushati). Non lo indovina mai dalle parole della risposta, e l’etichetta cambia appena cambia lo stato.',
        'A chat that waits for something real stays open, said briefly on its strip in place of the state: «Needs you: question», «Needs you: permission», «Needs you: plan», «Needs you: step» (a step of yours outside the chat, written in the Orchestrator: never «question» without an open question), «Awaits Run», «Awaits 2 sub-chats», «In background: 1», «Awaits mail», «No report» or «Not saved» (uncommitted changes or unpushed commits). It never guesses it from the words of the answer, and the label changes as soon as the state does.'),
      // src/main/chats/auto-close.ts: presence lease
      b('Chiude anche se non guardi l’avviso o la finestra è ridotta a icona, e dopo un riavvio dell’app; una bozza, una chat in primo piano o messaggi in coda la tengono aperta.',
        'It closes even if you do not look at the notice or the window is minimized, and after the app restarts; a draft, a chat in focus or queued messages keep it open.'),
      // src/renderer/components/AutoCloseNotice.tsx; the palette's "Chiuse"
      b('L’Orchestrator e le chat senza ruolo non si chiudono mai da sole; una chat chiusa resta nell’archivio e si riapre scrivendole.',
        'The Orchestrator and chats without a role never close by themselves; a closed chat stays in the archive and reopens when you write to it.'),
      // src/main/chats/manager-lifecycle.ts autoCloseCandidates (ADR 0111)
      b('Un albero di deleghe si chiude tutto insieme: le chat che hanno finito aspettano le altre, e il tempo parte quando ha finito l’ultima.',
        'A delegation tree closes as one: the chats that finished wait for the others, and the time starts when the last one finished.'),
      // src/renderer/components/SidebarTree.tsx
      b('Nella barra laterale ci sono solo le chat aperte: una chiusa sparisce (la ritrovi con Ctrl+K) e torna al suo posto quando la riapri. Puoi chiudere una chat anche da lì: passa sopra la sua riga e premi ✕ (6 secondi per Annulla). Chiudere con ✕ ferma la chat e tutte le sue figlie: lavoro, domande e processi finiscono e non ripartono da soli; Annulla riapre solo quella chat. Il pallino della riga resta del colore «in corso» finché la chat ha ancora un comando, un sottoagente o una chat delegata al lavoro.',
        'The sidebar lists only open chats: a closed one leaves it (Ctrl+K finds it) and comes back to its place when reopened. You can also close a chat from there: hover its row and press ✕ (6 seconds to undo). Closing with ✕ stops the chat and all its children: their work, questions and processes end and they do not restart by themselves; Undo brings back only that chat. A row’s dot keeps the busy colour while the chat still has a command, a subagent or a delegated chat at work.'),
    ],
    analogy: b('Come un collega che, consegnato il lavoro, sgombra la scrivania: ma se aspetta una tua firma resta lì, con il foglio in mano.',
      'Like a colleague who clears the desk after handing in the work: but when waiting for your signature, stays there, paper in hand.'),
    tech: [
      tech(LIMITS, 'Avviso AUTO_CLOSE_WARNING_MS = 120 s; presenza della finestra rinnovata ogni 15 s; tempo in Impostazioni (autoCloseMin, 0 = mai).',
        'Notice AUTO_CLOSE_WARNING_MS = 120 s; window presence renewed every 15 s; time in Settings (autoCloseMin, 0 = never).'),
      tech(DATA, 'AutoCloseStatus { chatId, deadline, warningStartedAt, keptOpen, reason, waitingFor?, waitingN? }; waitingFor: answer | permission | plan | command | step | browser | children | background | work | mail | report | unsaved | gitcheck.',
        'AutoCloseStatus { chatId, deadline, warningStartedAt, keptOpen, reason, waitingFor?, waitingN? }; waitingFor: answer | permission | plan | command | step | browser | children | background | work | mail | report | unsaved | gitcheck.'),
    ],
    sources: ['src/main/chats/auto-close.ts', 'src/shared/auto-close.ts', 'src/renderer/components/AutoCloseNotice.tsx', 'docs/adr/0084-finished-workers-close-by-themselves.md', 'docs/adr/0111-the-log-page.md', 'docs/adr/0134-finished-chats-close-by-default.md', 'src/main/chats/manager-lifecycle.ts'],
  },
  {
    id: 'log',
    title: b('Il Log', 'The Log'),
    summary: b('Una pagina sola con tutto quello che l’app fa, in tempo reale e leggibile: ogni incarico passo per passo, i classificatori, le stime, gli errori e la memoria scritti nel brain.',
      'One page with everything the app does, live and readable: each task step by step, the classifiers, the estimates, the errors and memory written to the brain.'),
    points: [
      // src/main/activity/chat-watch.ts
      b('Ogni incarico è una catena: chi ha scelto quale agente e perché, il suo lavoro con costo, strumenti ed errori, il risultato, la verifica (o «non effettuata»).',
        'Each task is a chain: who chose which agent and why, its work with cost, tools and errors, the result, the verification (or "not done").'),
      // src/renderer/lib/log-view.ts flagsOf
      b('Regole dell’app segnalano da sole le anomalie: risposta duplicata, approvazione nascosta (un permesso chiuso senza la tua risposta), revisione senza verdetto.',
        'App rules flag anomalies by themselves: a duplicate reply, a hidden approval (a permission closed without your answer), a review without a verdict.'),
      // src/main/activity/journal.ts
      b('Leggerlo non consuma token: sono eventi e contatori salvati dall’app. Solo «Fai analizzare all’IA» prepara un messaggio per l’Orchestrator, che parte se lo invii tu.',
        'Reading it spends no tokens: these are events and counters the app saved. Only "Fai analizzare all’IA" prepares a message for the Orchestrator, sent only if you send it.'),
      // src/main/activity/journal.ts clean
      b('Si pulisce da solo: tiene 7 giorni e al massimo 20 MB, il resto si cancella.',
        'It cleans itself: it keeps 7 days and at most 20 MB, the rest is deleted.'),
    ],
    analogy: b('Come la scatola nera di un aereo, ma scritta in italiano e da leggere mentre voli.',
      'Like a plane’s black box, but written in plain words and readable while you fly.'),
    tech: [
      tech(FILES, 'userData/activity/log-AAAA-MM-GG.jsonl, una riga JSON per evento, segreti oscurati.', 'userData/activity/log-YYYY-MM-DD.jsonl, one JSON line per event, secrets redacted.'),
      tech(WHERE, 'IPC log:list (gli ultimi 3000 eventi) ed evento log:events (in diretta); pagina G N.', 'IPC log:list (the last 3000 events) and event log:events (live); page G N.'),
      tech(LIMITS, '7 giorni, 20 MB in tutto, 2000 caratteri per campo.', '7 days, 20 MB in all, 2000 characters per field.'),
    ],
    sources: ['src/main/activity/journal.ts', 'src/main/activity/chat-watch.ts', 'src/main/activity/wiring.ts', 'src/renderer/components/LogPage.tsx', 'src/renderer/lib/log-view.ts', 'docs/adr/0111-the-log-page.md', 'docs/adr/0134-finished-chats-close-by-default.md'],
  },
  {
    id: 'impara',
    title: b('Impara: lezioni a pezzi', 'Impara: lessons piece by piece'),
    summary: b('Una lezione su una tua PR, un argomento (anche il tuo lavoro, il tuo brain o l’app) o un testo: prima la ricerca e la verifica delle fonti, poi lo schema che si muove mentre la voce spiega, tu vai avanti quando hai capito.',
      'A lesson on one of your PRs, a topic (your work, your brain or the app too) or a text: first the sources are researched and checked, then the diagram moves while the voice explains, you go on when you got it.'),
    points: [
      // src/main/learn/material.ts
      b('Per una PR l’app legge da sola descrizione e diff (gh per GitHub, git nella copia locale per le PR del Task), in sola lettura e con il tuo login.',
        'For a PR the app itself reads the description and the diff (gh for GitHub, git in the local clone for the Task page’s PRs), read-only, with your own login.'),
      // src/main/learn/service.ts research, gate
      b('Prima di spiegare cerca le fonti: sul web (solo Claude, vede solo la tua domanda, mai i tuoi file) e nei file (il materiale, il tuo brain, la guida e il codice dell’app). Dai file escono anche gli standard da cercare sul web (es. «OAuth 2.0 RFC 6749»): l’app toglie tutto ciò che può essere privato e te li mostra 5 secondi, «Dai tuoi file · cercherò sul web», con ✕ per toglierli; in Modalità notte partono subito. Un secondo modello verifica ogni fatto sulla sua fonte: confermato, corretto o da verificare. Se una ricerca non riesce (per esempio il motore rifiuta gli strumenti di lettura o il modello), la pagina della lezione lo dice in rosso, con la causa: la lezione si basa su meno fonti verificate. Poi la lezione segue sempre lo stesso filo: il problema, un esempio concreto, la regola; in una lezione Quiz anche un esempio svolto, uno a metà, poi tocchi tu e una domanda ogni due pezzi; in Spiegazione nessuna domanda e un disegno per ogni pezzo; la mappa finale. Prima che tu la veda, un controllo rapido la confronta con una lista fissa (un’idea per pezzo, un esempio, una fonte per ogni frase, disegni piccoli; in Quiz domande che fanno pensare, in Spiegazione un disegno per ogni pezzo) e riscrive una volta solo i pezzi che non passano.',
        'Before explaining it looks for sources: on the web (Claude only, it sees only your question, never your files) and in the files (the material, your brain, the app’s guide and code). The files also give the standards to search on the web (e.g. «OAuth 2.0 RFC 6749»): the app removes anything that may be private and shows them for 5 seconds, «From your files · I will search the web», with ✕ to drop one; in Night mode they start at once. A second model checks each fact against its source: confirmed, corrected or unconfirmed. If a research fails (for example the engine refuses the reading tools or the model), the lesson page says so in red, with its cause: the lesson stands on fewer verified sources. Then the lesson always follows the same thread: the problem, a concrete example, the rule; in a Quiz lesson also a worked example, a half-done one, then your turn and a question every two pieces; in Explanation no questions and a picture on every piece; the closing mind map. Before you see it, a quick check compares it with a fixed list (one idea per piece, an example, a source for every sentence, small pictures; in Quiz questions that make you think, in Explanation a picture on every piece) and rewrites once only the pieces that fail.'),
      // src/renderer/components/impara/ImparaStart.tsx, src/renderer/components/impara/ImparaOptions.tsx
      b('Si parte da un solo campo: un argomento, il link di una PR o un testo lungo, e il tipo di lezione si capisce da solo (un clic per sceglierlo tu). File e cartelle si aggiungono con «Aggiungi fonte» o trascinandoli, letti dalla pagina senza file nascosti né binari. Una riga riassume tipo (Spiegazione, di base, o Quiz), livello, durata, chi spiega e voce: «Cambia» li apre; senza scelta Claude con il modello più forte, impegno alto. «Chi spiega» offre ogni modello del motore, con una ricerca quando sono tanti; con Cursor solo quelli che le sue esecuzioni nascoste accettano. Ctrl+Invio avvia. Se la domanda può voler dire cose diverse, ti chiede al massimo due cose (una sola in Spiegazione); «Fonti» in alto raccoglie tutte le fonti.',
        'You start from one field: a topic, a PR link or a long text, and the kind of lesson is worked out by itself (one click to pick it yourself). Files and folders are added with «Add source» or by dragging them, read by the page without hidden files or binaries. One line sums up kind (Explanation, the default, or Quiz), level, length, who explains and voice: «Change» opens them; with no choice, Claude with its strongest model, high effort. «Who explains» offers every model of the engine, with a search when there are many; with Cursor only those its hidden runs accept. Ctrl+Enter starts. If the question can mean different things, it asks you at most two things (one in Explanation); «Sources» at the top gathers all the sources.'),
      // src/renderer/components/impara/LessonStage.tsx, LessonVisual.tsx
      b('La lezione è a tutto schermo (Esc per uscire). Lo schema si muove frase per frase: si accendono i nodi di cui parla, una luce corre lungo la freccia, «Qui» indica il punto. Quelli già visti restano calmi, quelli che verranno sono sbiaditi. Un pezzo può avere un disegno suo: una sequenza di messaggi, gli stati, una linea del tempo, una mappa mentale, il codice riga per riga, una formula con i suoi simboli, un grafico o un prima/dopo affiancato (uno sopra l’altro se gli schemi sono larghi), che crescono e si illuminano allo stesso modo.',
        'The lesson is full screen (Esc to leave). The diagram moves sentence by sentence: the nodes it talks about light up, a light runs along the arrow, «Here» marks the spot. Seen ones stay calm, coming ones are faint. A piece can have a picture of its own: a sequence of messages, states, a timeline, a mind map, code line by line, a formula with its symbols, a chart or a before/after side by side (one above the other when the diagrams are wide), which grow and light up the same way.'),
      b('In basso un solo pulsante, «Ho capito, avanti». «Non mi è chiaro» apre «Spiegamelo meglio» (M), «Fammi un esempio» (E), «Mostrami il codice» (C) e «Domanda» (D): i primi tre aggiungono un pezzo subito dopo. Con «Rispondo a voce» dici «avanti», «ripeti», «non ho capito», «la b».',
        'At the bottom one button only, «Got it, next». «Not clear» opens «Explain it better» (M), «Give me an example» (E), «Show me the code» (C) and «Question» (D): the first three add a piece right after. With «I answer by voice» you say «next», «repeat», «I don’t understand», «b».'),
      // src/renderer/components/impara/ImparaTutor.tsx, ImparaStudio.tsx
      b('Accanto alla lezione una colonna con due schede. «Tutor» (o T): scrivi, parli o clicchi una parte dello schema, e la risposta arriva parola per parola dai fatti verificati, con le fonti; in una lezione Quiz «Prima provo io» ti dà prima un indizio. «Studio» prepara, solo dai fatti verificati e con una corsa breve ciascuno, mappa mentale, riassunto, glossario, flashcard (vanno nel ripasso), quiz di 10 domande, linea del tempo e un podcast letto dalle voci dell’app; restano salvati con la lezione. In cima tre riquadri dove fai tu: «Esercitati» (esercizi da risolvere, ognuno corretto con la soluzione), «Interrogazione a voce» (cinque domande lette ad alta voce, rispondi parlando, poi il voto su 10) e «Mettimi alla prova» (domande scritte).',
        'Beside the lesson, a column with two tabs. «Tutor» (or T): write, speak or click a part of the diagram, and the answer arrives word by word from the verified facts, with its sources; in a Quiz lesson «Let me try first» gives you a hint first. «Studio» makes, from the verified facts only and with one short run each, a mind map, a summary, a glossary, flashcards (they go into your reviews), a 10-question quiz, a timeline and a podcast read by the app’s voices; they stay saved with the lesson. At the top three tiles where you do the work: «Practise» (exercises to solve, each corrected with its solution), «Oral exam» (five questions read aloud, you answer by speaking, then a mark out of 10) and «Test me» (written questions).'),
      // src/renderer/brain/components/RecordDiscussButton.tsx, src/main/appctl/impara.ts
      b('Si impara anche da dove sei: «Capiscila» su una PR o un work item del Task. Oppure chiedi all’Orchestrator «spiegami come funziona…».',
        'You learn from where you are too: «Understand it» on a PR or work item of the Task page. Or ask the Orchestrator «explain how … works».'),
      // src/shared/quiz.ts, src/renderer/components/impara/ImparaReview.tsx, src/shared/mastery.ts
      b('Nelle lezioni Quiz verifiche dopo alcuni pezzi (scelta, vero o falso col perché, metti in ordine, completa il codice, abbina, clic sullo schema), «Spiegalo tu» alla fine; in Spiegazione nessuna verifica e «Spiegalo tu» solo se lo apri tu sull’ultimo pezzo. Ogni lezione Quiz lascia carte di ripasso dai fatti verificati; una lezione Spiegazione no, salvo le carte dei riquadri Flashcard e Quiz dello Studio quando li apri tu: «Ripassa ora» e il «Quiz» di ogni materia le ripropongono quando stai per dimenticarle (FSRS), con esito subito a colori e suono, serie di giuste, «Rifai le sbagliate» e, se la accendi, «Sfida a tempo». In cima il punteggio 0-100 è memoria stimata oggi × quota di carte solide (stabilità ≥ 21 giorni): scende se non ripassi. Ogni materia ha un livello, da Iniziato a Padroneggiato.',
        'In Quiz lessons, checks after some pieces (choice, true or false with the why, put in order, complete the code, match, click on the diagram), «Explain it yourself» at the end; in Explanation no checks and «Explain it yourself» only if you open it on the last piece. Every Quiz lesson leaves review cards from the verified facts; an Explanation lesson does not, except the cards of the Studio’s Flashcards and Quiz tiles when you open them: «Review now» and each subject’s «Quiz» bring them back when you are about to forget them (FSRS), with the outcome at once in colour and sound, a streak of right answers, «Redo the wrong ones» and, if you turn it on, «Timed challenge». At the top the 0-100 score is estimated memory today × share of solid cards (stability ≥ 21 days): it falls if you do not review. Each subject has a level, from Started to Mastered.'),
    ],
    analogy: b('Come un collega che prima si documenta, poi ti spiega alla lavagna indicando il punto giusto mentre parla.',
      'Like a colleague who reads up first, then explains at the whiteboard pointing at the right spot while talking.'),
    tech: [
      tech(FILES, 'userData/news/state.json: edizioni, fonti e notizie salvate del Giornale.', 'userData/news/state.json: editions, sources and saved stories of the News reader.'),
      tech(WHERE, 'Pagina G X (Giornale & Fonti in Svago); approfondimento diretto tramite l’Orchestrator con E.', 'Page G X (News & sources in Leisure); direct deep-dive via the Orchestrator with E.'),
      tech(TOOLS, 'app_news, app_news_edition, app_news_source, app_news_refresh sull’endpoint dell’Orchestrator.', 'app_news, app_news_edition, app_news_source, app_news_refresh on the Orchestrator’s endpoint.'),
    ],
    sources: ['src/renderer/components/impara/ImparaPage.tsx', 'src/renderer/components/impara/news/NewsPage.tsx', 'src/renderer/components/impara/news/NewsReader.tsx', 'docs/adr/0265-impara-ai-newspaper.md', 'docs/adr/0280-newspaper-by-editions.md'],
  },
  {
    id: 'impara-news',
    title: b('Giornale: notizie e fonti a edizioni', 'News: curated stories and sources by edition'),
    summary: b('Un giornale tuo, a edizioni: ogni edizione è un argomento che scegli, con le sue fonti lette senza token, la stessa notizia unita, poche notizie in prima pagina e un riassunto con «Perché conta per te».',
      'A newspaper of your own, by editions: each edition is a subject you choose, its sources read at zero tokens, the same story merged, a few stories on the front page and a summary with «Why it matters to you».'),
    points: [
      // src/renderer/components/impara/ImparaPage.tsx, src/renderer/components/impara/news/NewsReader.tsx
      b('Il Giornale vive in Svago (G X) e mostra subito le tue edizioni, sezioni e fonti. «Approfondisci» (E) prepara una bozza direttamente nell’Orchestrator senza lezioni a pagamento.',
        'News lives in Leisure (G X) and opens straight onto your editions, sections and sources. «Ask Orchestrator» (E) drafts a prompt directly in the Orchestrator without slow paid lessons.'),
      // src/renderer/components/impara/news/NewsNewEdition.tsx, src/main/news/sources.ts
      b('Un’edizione è un argomento qualsiasi (l’AI per chi costruisce agenti, le auto elettriche, il tuo settore): un nome, una frase su cosa ti interessa, le sue sezioni e le sue fonti. All’inizio non ce n’è nessuna: «Nuova edizione» chiede all’Orchestrator di trovare e provare le fonti, ne crea una vuota, oppure parte da un’edizione pronta.',
        'An edition is any subject (AI for people who build agents, electric cars, your own field): a name, a sentence on what interests you, its sections and its sources. At first there is none: «New edition» asks the Orchestrator to find and try the sources, makes an empty one, or starts from a ready-made edition.'),
      // src/main/news/dedup.ts, src/main/news/rank.ts
      b('«Aggiorna» (R) legge le fonti dell’edizione senza token. La stessa notizia data da più fonti diventa una sola, con la fonte primaria in testa. L’ordine somma novità, peso della fonte, attinenza alle parole dell’edizione ed eco; «Perché è qui» mostra le quattro parti.',
        '«Refresh» (R) reads the edition’s sources at zero tokens. The same story told by several sources becomes one, the primary source first. The order adds up recency, the source’s weight, relevance to the edition’s words and echo; «Why it is here» shows the four parts.'),
      // src/shared/news.ts#frontPage
      b('La prima pagina tiene poche notizie: le migliori 7 degli ultimi 7 giorni (il numero lo scegli per edizione), mai una che l’AI ha giudicato fuori tema; le altre aspettano sotto «Altre». «Meno così» (X) toglie una notizia e fa pesare un po’ meno la sua fonte.',
        'The front page holds a few stories: the best 7 of the last 7 days (you choose the number per edition), never one the AI judged off topic; the others wait under «More». «Less like this» (X) removes a story and makes its source weigh a little less.'),
      // src/main/news/summarize.ts
      b('Poi una sola passata AI per edizione (Claude, nessuno strumento) scrive riassunto, «Perché conta per te» e quanto conta, per le notizie migliori che non ce l’hanno. In alto quanti token e dollari è costato l’ultimo aggiornamento; con Claude spento le notizie arrivano senza riassunto.',
        'Then one AI pass per edition (Claude, no tool) writes the summary, «Why it matters to you» and how much it matters, for the best stories that lack one. At the top, how many tokens and dollars the last refresh cost; with Claude off the stories arrive without a summary.'),
      // src/renderer/components/impara/news/NewsPage.tsx
      b('In alto le edizioni, sotto tre colonne: le sezioni dell’edizione con le non lette, le notizie con la prima in evidenza, la notizia aperta con data, fonte e link. J/K si muove, 1-9 cambia sezione, [ e ] cambiano edizione, S salva, U letta o da leggere, E «Approfondisci», O apre la fonte.',
        'The editions at the top, three columns below: the edition’s sections with the unread ones, the stories with the first one large, the open story with date, source and links. J/K moves, 1-9 changes section, [ and ] change edition, S saves, U read or unread, E «Ask Orchestrator», O opens the source.'),
      // src/renderer/components/impara/news/NewsSources.tsx
      b('«Fonti» (,) è il pannello dell’edizione: nome, cosa ti interessa, sezioni (una per riga, con le parole che ci mandano una notizia), quante notizie in prima pagina, e ogni fonte con la sua ultima lettura o l’errore. Incolla un link (GitHub, feed o pagina) e «Prova» dice quante notizie ci trova prima di aggiungerlo; una fonte è solo un link https pubblico.',
        '«Sources» (,) is the edition’s panel: name, what interests you, sections (one per line, with the words that send a story there), how many stories on the front page, and every source with its last reading or the error. Paste a link (GitHub, feed or page) and «Try» says how many stories it finds there before adding it; a source is a public https link only.'),
      // src/main/appctl/news.ts
      b('L’Orchestrator fa tutto questo da solo quando glielo chiedi: crea e cambia edizioni, prova un link, aggiunge, toglie o mette in pausa una fonte, aggiorna. Non chiede conferme: sono link pubblici e ogni cosa si rifà in un minuto.',
        'The Orchestrator does all of this by itself when you ask: it makes and changes editions, tries a link, adds, removes or pauses a source, refreshes. It asks no confirmation: these are public links and everything is redone in a minute.'),
    ],
    analogy: b('Come un’edicola dove ogni testata la componi tu: scegli l’argomento, e ogni mattina trovi in prima pagina solo quello che vale la pena leggere.',
      'Like a newsstand where you compose each paper: you choose the subject, and each morning the front page holds only what is worth reading.'),
    tech: [
      tech(FILES, 'userData/news/state.json: edizioni, fonti con l’ultima lettura, al massimo 400 notizie per 30 giorni (le salvate sempre), ultimi 60 aggiornamenti; solo titoli, riassunti brevi e link.', 'userData/news/state.json: editions, sources with their last reading, at most 400 stories for 30 days (saved ones always), the last 60 refreshes; only titles, short summaries and links.'),
      tech(WHERE, 'Pagina G X (Giornale & Fonti); IPC news:state, news:refresh, news:mark, news:edition, news:sources, news:test, news:schedule, evento news:changed; strumenti app_news, app_news_edition, app_news_source, app_news_refresh.', 'Page G X (News); IPC news:state, news:refresh, news:mark, news:edition, news:sources, news:test, news:schedule, event news:changed; tools app_news, app_news_edition, app_news_source, app_news_refresh.'),
      tech(LIMITS, 'Al massimo 12 edizioni e 8 sezioni per edizione; riassunti per al massimo 14 notizie degli ultimi 14 giorni per edizione (il doppio della prima pagina se è di più); novità dimezzata ogni 36 ore; l’aggiornamento giornaliero è spento finché non lo accendi.', 'At most 12 editions and 8 sections per edition; summaries for at most 14 stories of the last 14 days per edition (twice the front page when that is more); recency halves every 36 hours; the daily refresh is off until you turn it on.'),
    ],
    sources: ['src/shared/news.ts', 'src/main/news/service.ts', 'src/main/news/parse.ts', 'src/main/news/sources.ts', 'src/main/news/dedup.ts', 'src/main/news/rank.ts', 'src/main/news/summarize.ts', 'src/main/appctl/news.ts', 'src/renderer/components/impara/ImparaPage.tsx', 'src/renderer/components/impara/news/NewsPage.tsx', 'src/renderer/components/impara/news/NewsReader.tsx', 'src/renderer/components/impara/news/NewsSources.tsx', 'src/renderer/components/impara/news/NewsNewEdition.tsx', 'docs/adr/0265-impara-ai-newspaper.md', 'docs/adr/0280-newspaper-by-editions.md'],
  },
  {
    id: 'held-news',
    title: b('Le novità trattenute', 'Held news'),
    summary: b('«N novità in attesa»: notizie dei lavori che l’app non ha ancora passato all’Orchestrator, e perché.',
      '"N news waiting": news from the jobs the app has not passed to the Orchestrator yet, and why.'),
    points: [
      // src/main/chats/orchestrator-delivery.ts
      b('Un lavoro che finisce, fallisce, chiede qualcosa o scrive all’Orchestrator produce una notizia, e così un lavoro approvato che nessuno muove da 15 minuti; l’app la consegna all’Orchestrator, ma non sempre subito.',
        'A job that finishes, fails, asks something or writes to the Orchestrator makes a piece of news, and so does approved work nothing has moved for 15 minutes; the app delivers it to the Orchestrator, but not always at once.'),
      // src/main/chats/orchestrator-delivery.ts ORCHESTRATOR_GROUP_MS
      b('Mentre l’Orchestrator aspetta te trattiene le notizie non urgenti. Richieste originali e risultati sono raggruppati per 30 secondi; semplici avvii e fine turno viaggiano con la prossima consegna.',
        'While the Orchestrator waits for you it holds non-urgent news. Original requests and results are grouped for 30 seconds; plain starts and turn endings ride with the next delivery.'),
      // src/renderer/components/HeldNews.tsx
      b('Sulla colonna dell’Orchestrator vedi quante sono; un clic le elenca (chat, tipo, da quando, perché aspetta) e una riga apre la sua chat.',
        'On the Orchestrator’s column you see how many there are; a click lists them (chat, kind, since when, why it waits) and a row opens its chat.'),
      // src/main/chats/held-news.ts seen; src/main/chats/orchestrator-wake.ts seen (#123)
      b('Una riga che apri è letta: esce dall’elenco e non sveglia più l’Orchestrator, che la riceve solo insieme alla prossima consegna. Guardare l’elenco non spende nulla.',
        'A row you open is read: it leaves the list and no longer wakes the Orchestrator, which gets it only with the next delivery. Looking at the list spends nothing.'),
      // src/main/chats/manager-delegation.ts releaseResult; src/shared/sys.ts resultReady (#123); folded and no delivery line (#351)
      b('Il risultato compare automaticamente nell’Orchestrator come una riga sottile: la testa dell’agente, il titolo della chat e la prima frase dell’esito; › lo apre tutto («Finito quello che aspettavi» quando lo aspettavi tu). Il messaggio di consegna che l’app manda all’Orchestrator non è disegnato in chat. Di base parte anche la sintesi per il canale di conversazione: non serve premere «Sintetizza». Le correzioni aggiornano lo stesso risultato.',
        'The result appears automatically in the Orchestrator as one thin row: the agent’s head, the chat’s title and the first sentence of its outcome; › opens it in full («Finito quello che aspettavi» when you were waiting for it). The delivery message the app sends the Orchestrator is not drawn in the chat. By default channel synthesis also starts: no Synthesize click is needed. Corrections update the same result.'),
    ],
    analogy: b('Come la posta che la segreteria tiene da parte mentre sei in riunione: non si perde, arriva tutta insieme quando esci.',
      'Like the mail the front desk keeps aside while you are in a meeting: nothing is lost, it all arrives together when you come out.'),
    tech: [
      tech(LIMITS, 'Raggruppamento ORCHESTRATOR_GROUP_MS = 30 s.', 'Grouping ORCHESTRATOR_GROUP_MS = 30 s.'),
      tech(WHERE, 'Code: OrchestratorWake (notizie dei lavori) e ChatMail (posta); lette da HeldNewsHub (IPC orchestrator:held).', 'Queues: OrchestratorWake (job news) and ChatMail (mail); read by HeldNewsHub (IPC orchestrator:held).'),
    ],
    sources: ['src/main/chats/held-news.ts', 'src/main/chats/orchestrator-delivery.ts', 'src/main/chats/orchestrator-wake.ts', 'src/main/chats/manager.ts', 'src/shared/sys.ts', 'src/renderer/components/HeldNews.tsx', 'src/main/chats/manager-delegation.ts'],
  },
  {
    id: 'orchestrator-requests',
    title: b('Le richieste all’Orchestrator', 'Orchestrator requests'),
    summary: b('Un elenco unico e ordinato delle richieste che mandi all’Orchestrator, con stato, avvisi sui cambiamenti reali e salto in un clic.',
      'One ordered list of the requests you send to the Orchestrator, with state, notices on real changes and 1-click jump.'),
    points: [
      // src/shared/requests.ts, src/main/agents/request-tracker.ts (ADR 0384)
      b('Ogni messaggio nuovo all’Orchestrator che non è una semplice conferma o risposta diventa una richiesta tracciata; aggiunte brevi vicine si uniscono alla stessa richiesta.',
        'Every new message to the Orchestrator that is not a plain acknowledgement or answer becomes a tracked request; short follow-ups nearby join the same request.'),
      // src/main/agents/request-tracker.ts reconcile
      b('Lo stato (richiesta, al lavoro, ti aspetta, finita, bloccata, vista) si aggiorna da solo da chat, turni, deleghe, rapporti e domande aperte, senza chiamare modelli.',
        'The state (asked, working, needs you, finished, blocked, seen) updates automatically from chats, turns, delegations, reports and open questions, with zero model calls.'),
      // src/renderer/components/OrchestratorRequests.tsx, src/shared/requests.ts sortRequests
      b('Nella colonna dell’Orchestrator il pulsante «Richieste» le ordina così: chi aspetta te, poi finite o bloccate non ancora viste, poi al lavoro e richieste appena mandate; le «Viste» sono filtrabili.',
        'In the Orchestrator column the "Requests" button orders them as: needs you first, then unseen finished or blocked ones, then working and newly asked; "Seen" ones stay searchable.'),
      // src/main/agents/request-tracker.ts publishFeed, src/renderer/store/store.ts handleRequestNotice
      b('Avvisi in app, notifiche Windows e contatore su icona e titolo partono solo quando una richiesta entra davvero in «ti aspetta», «finita» o «bloccata», rispettano il focus e non si ripetono al riavvio.',
        'In-app notices, Windows notifications and taskbar/title count fire only on a real transition into needs you, finished or blocked, stay quiet when you focus another chat and never re-fire on restart.'),
      // src/renderer/actions.ts openTrackedRequest, jumpNextNeedsYou; src/renderer/components/AgentStrips.tsx, FullTools.tsx
      b('Un clic su una riga apre la chat che lavora o aspetta te e segna viste le finite; da qualunque chat o schermata intera torni all’elenco «Richieste» o salti alla prossima che ti aspetta.',
        'One click on a row opens the working or asking thread and marks finished ones seen; from any chat or full-screen view you can jump back to Requests or to the next one waiting for you.'),
      // src/main/appctl/requests.ts
      b('L’Orchestrator legge esattamente lo stesso elenco tramite lo strumento dedicato alle richieste, così quello che dice e quello che vedi sullo schermo non divergono.',
        'The Orchestrator reads the exact same list through its dedicated requests tool, so what it reports matches the screen.'),
    ],
    analogy: b('Come la lavagna degli ordini in cucina: ogni richiesta ha il suo biglietto che passa da «in preparazione» a «pronto» una sola volta, senza leggere due volte lo stesso scontrino.',
      'Like an order board in a kitchen: each request has one ticket moving from cooking to ready once, never ringing twice for the same slip.'),
    tech: [
      tech(DATA, 'TrackedRequest (stati asked | working | needs_you | finished | blocked | seen); IPC orchestrator:requests, orchestrator:requestSeen; eventi orchestrator:requestsChanged, orchestrator:requestNotice.',
        'TrackedRequest (states asked | working | needs_you | finished | blocked | seen); IPC orchestrator:requests, orchestrator:requestSeen; events orchestrator:requestsChanged, orchestrator:requestNotice.'),
      tech(TOOLS, 'app_requests (includeSeen?, limit?) sull’endpoint dell’Orchestrator.', 'app_requests (includeSeen?, limit?) on the Orchestrator endpoint.'),
      tech(FILES, 'userData/orchestrator-requests.json (stato visto/non visto e fino a 100 richieste).', 'userData/orchestrator-requests.json (seen/unseen flags and up to 100 requests).'),
    ],
    sources: ['src/shared/requests.ts', 'src/main/agents/request-tracker.ts', 'src/main/agents/request-tracker-store.ts', 'src/main/appctl/requests.ts', 'src/renderer/components/OrchestratorRequests.tsx', 'docs/adr/0384-tracked-orchestrator-requests.md'],
  },
  {
    id: 'context',
    title: b('Il contesto e il passaggio di una chat lunga', 'Context and hand-off of a long chat'),
    summary: b('Una chat rilegge tutta la sua storia a ogni passo: più è lunga, più costa. L’app la riassume o la fa ripartire da un passaggio di consegne.',
      'A chat re-reads its whole history at every step: the longer, the costlier. The app summarises it or restarts it from a hand-off note.'),
    points: [
      // src/shared/context.ts NEAR_COMPACTION; src/renderer/components/ContextBar.tsx
      b('La barra del contesto sulla striscia diventa ambra quando la chat è vicina al suo limite (l’80% della finestra; per Cursor la soglia in Impostazioni, di serie 200k token).',
        'The context bar on the strip turns amber when the chat is near its limit (80% of the window; for Cursor the threshold in Settings, 200k tokens by default).'),
      // src/main/chats/continuity.ts compact
      b('Una chat Claude al limite si riassume da sola nella stessa sessione; l’Orchestrator anche una volta al giorno nuovo.',
        'A Claude chat at its limit summarises itself in the same session; the Orchestrator also once on each new day.'),
      // src/main/chats/continuity.ts fresh session (coldHandoffMin)
      b('Una chat di lavoro ferma da tempo (di serie 50 minuti) scrive una nota mentre la sua memoria temporanea è ancora calda; il tuo messaggio dopo riparte da quella nota, invece di rileggere tutto.',
        'A work chat idle for a while (50 minutes by default) writes a note while its short-term cache is still warm; your next message starts from that note instead of re-reading everything.'),
      // src/main/chats/handoff.ts handoffRequest; «Riprendi»
      b('«Riprendi in chat nuova» chiede alla chat un passaggio di consegne (stato, file, decisioni, cosa è stato provato, prossimo passo) e apre una chat nuova che parte da lì.',
        '"Resume" asks the chat for a hand-off note (state, files, decisions, what was tried, next step) and opens a new chat that starts from it.'),
      // src/main/chats/handoff.ts: token-free fallback note
      b('Se la chat non può rispondere, l’app scrive la nota da ciò che ha visto (file, comandi, ultimi messaggi) e lo dice.',
        'When the chat cannot answer, the app writes the note from what it saw (files, commands, last messages) and says so.'),
      // src/main/chats/manager-rollover.ts, src/main/chats/orchestrator-rollover.ts, src/main/agents/orchestrator-brief.ts (ADR 0369, 0383)
      b('Su Antigravity, OpenCode e Cursor, oltre 60k token l’Orchestrator riparte in una sessione nuova con gli ultimi scambi della conversazione, le cose aperte (domande che aspettano te, chat al lavoro) e l’essenziale di me.md e now.md. Lo stesso riassunto lo riceve ogni volta che il suo contesto riparte, su ogni motore.',
        'On Antigravity, OpenCode and Cursor, past 60k tokens the Orchestrator goes on in a fresh session with the conversation’s last exchanges, the open items (questions waiting for you, chats at work) and the essentials of me.md and now.md. It gets the same summary whenever its context starts again, on every engine.'),
      // src/main/chats/manager-sink.ts decideFor; src/main/chats/manager-requests.ts gateDecision; src/main/code-mode/sandbox.ts (ADR 0331)
      b('Code Mode (per ruolo, sulla sua card: Agenti → il ruolo → Configurazione; spento di serie, mai sull’Orchestrator): le chat del ruolo, su ogni motore con agente, scrivono un piccolo programma che fa molte letture e ricerche in un passo solo, così la storia cresce meno. Ogni chiamata passa dalle stesse regole di sempre: un rifiuto resta un rifiuto, una richiesta ti arriva come pannello, un’azione da Esegui ferma il programma e trovi il solito bottone Esegui. Su Claude è pieno, sugli altri motori «parziale» (la card lo dice). Vale per le chat avviate dopo.',
        'Code Mode (per role, on its card: Agents → the role → Configuration; off by default, never on the Orchestrator): the role’s chats, on every engine that runs an agent, write a small program that makes many reads and searches in one step, so the history grows less. Every call meets the usual rules: a refusal stays a refusal, a request reaches you as a panel, an Esegui action stops the program and you find the usual Esegui button. It is full on Claude, "partial" on the other engines (the card says so). It applies to chats started afterwards.'),
    ],
    analogy: b('Come cambiare turno in reparto: invece di rileggere tutto il diario, chi arriva legge la pagina di consegne.',
      'Like a shift change on a ward: instead of re-reading the whole log, whoever arrives reads the hand-over page.'),
    tech: [
      tech(LIMITS, 'Ambra all’80% della finestra (NEAR_COMPACTION); contextWarnTokens = 200 000; coldHandoffMin = 50; nota al massimo 6000 caratteri.',
        'Amber at 80% of the window (NEAR_COMPACTION); contextWarnTokens = 200,000; coldHandoffMin = 50; note at most 6000 chars.'),
      tech(FILES, 'userData/handoffs/<chatId>.md.', 'userData/handoffs/<chatId>.md.'),
    ],
    sources: ['src/shared/context.ts', 'src/main/chats/continuity.ts', 'src/main/chats/handoff.ts', 'src/renderer/components/ContextBar.tsx', 'src/main/code-mode/sandbox.ts', 'src/main/agents/orchestrator-brief.ts', 'src/main/chats/orchestrator-rollover.ts'],
  },
  {
    id: 'quality',
    title: b('La pagina Qualità', 'The Quality page'),
    summary: b('Tre numeri su come lavora l’IA, ciascuno con la sua fonte, i giorni che copre e il prossimo passo.',
      'Three numbers on how the AI works, each with its source, the days it covers and the next step.'),
    points: [
      // src/renderer/brain/pages/Qualita.tsx 1); src/main/brain/user-corrections.ts (ADR 0197)
      b('Correzioni che hai dovuto fare tu ogni 100 turni: i tuoi messaggi alle chat dell’app riconosciuti come correzione quando li mandi («Correggi il pensiero», una correzione dopo il report, il rilevatore del brain; mai il testo salvato), più le righe di ai-errors.md viste da te oltre quelle; diviso per i turni finiti negli stessi giorni. «Come lo conto» lo spiega; senza dati dice «nessun dato», mai zero.',
        'Corrections you had to make per 100 turns: your messages to the app’s chats recognised as a correction when sent («Correggi il pensiero», a correction after the report, the brain’s detector; the text is never saved), plus the ai-errors.md rows seen by you beyond those; divided by the turns finished on the same days. «Come lo conto» explains it; with no data it says «no data», never zero.'),
      // Qualita.tsx 2) 3); src/main/brain/quality.ts
      b('PR ferme per una build o un QA fallito, e bug risolti che sono tornati aperti (da Azure DevOps, in sola lettura).',
        'PRs held by a failed build or QA, and resolved bugs sent back to open (from Azure DevOps, read only).'),
      // Qualita.tsx: patterns (ADR 0037)
      b('Sotto i numeri, gli errori che si ripetono raggruppati per tipo, con questa settimana contro la precedente.',
        'Under the numbers, the errors that repeat grouped by kind, with this week against the one before.'),
      // Qualita.tsx header: each number has its reading
      b('Ogni numero dice da dove viene e su quanti casi; quando i casi sono pochi lo dice invece di mostrare una percentuale.',
        'Every number says where it comes from and on how many cases; when the cases are few it says so instead of showing a percentage.'),
    ],
    analogy: b('Come il cruscotto di un’officina che conta i resi dei clienti, non i complimenti: pochi numeri, tutti verificabili.',
      'Like a workshop’s dashboard that counts the customers’ returns, not the compliments: few numbers, all checkable.'),
    tech: [
      tech(FILES, 'ai-errors.md nel brain; turni dai log dell’app (14 giorni); bug riaperti da ops/tools/bug-reopen.mjs, al massimo ogni 12 h.', 'ai-errors.md in the brain; turns from the app’s logs (14 days); reopened bugs from ops/tools/bug-reopen.mjs, at most every 12 h.'),
      tech(WHERE, 'Scheda Qualità di Andamento (sidebar → Andamento, o G Q); dati da /api/tables e /api/quality.', 'Quality tab of Trends (sidebar → Trends, or G Q); data from /api/tables and /api/quality.'),
    ],
    sources: ['src/renderer/brain/pages/Qualita.tsx', 'src/main/brain/quality.ts', 'src/renderer/brain/lib/quality.ts', 'src/main/brain/user-corrections.ts', 'docs/adr/0197-corrections-kind-examples-and-ppi.md'],
  },
  {
    id: 'trends',
    title: b('Andamento: manutenzione e qualità', 'Trends: maintenance and quality'),
    summary: b('Andamento ha due schede: Manutenzione (cosa ha fatto, le richieste che ripeti, cosa ha cambiato con «Annulla») e Qualità (tre numeri e gli errori che si ripetono).',
      'Trends has two tabs: Maintenance (what it did, the requests you repeat, what it changed with "Undo") and Quality (three numbers and the errors that repeat).'),
    points: [
      // src/renderer/components/andamento/AndamentoPage.tsx, MaintenanceTab.tsx (ADR 0202, 0379)
      b('Una voce sola nella barra (Andamento, G C) con due schede, Manutenzione e Qualità; il titolo e le schede restano in vista mentre scorri. Costi, Apprendimento e Uso non ci sono più: leggevano solo Claude o non servivano.',
        'One entry in the rail (Trends, G C) with two tabs, Maintenance and Quality; the title and the tabs stay on screen while you scroll. Costs, Learning and Usage are gone: they read Claude only or were of no use.'),
      b('Manutenzione: in alto l’ultima manutenzione con il costo e le skill fatte, e «Avvia manutenzione» (mentre lavora, quanto ha speso e «Ferma»); poi «Richieste che ripeti», con gli esempi e la skill che le copre o «nessuna skill»; poi «Cosa ha cambiato» negli ultimi 30 giorni, ogni cambio con «Annulla» e, per una skill, quante volte è stata usata dopo; sotto, quante carte aspettano in Memoria → Proposte.',
        'Maintenance: at the top the last maintenance with its cost and the skills it made, and "Avvia manutenzione" (while it works, what it spent and "Stop"); then "Requests you repeat", with examples and the skill that covers them or "no skill"; then "What it changed" in the last 30 days, each change with "Undo" and, for a skill, how often it was used afterwards; below, how many cards wait in Memory → Proposals.'),
      // src/renderer/brain/pages/Qualita.tsx
      b('Qualità: i tre numeri dei lavori e, sotto, gli errori che si ripetono raggruppati per tipo. Niente altro: proposte, feedback, temi ed errori dell’app sono stati tolti perché vuoti o già altrove.',
        'Quality: the three numbers of the jobs and, below, the errors that repeat grouped by kind. Nothing else: proposals, feedback, themes and the app’s own errors were removed because they were empty or shown elsewhere.'),
      // src/renderer/lib/andamento.ts, src/renderer/actions.ts go(), src/renderer/brain/index.tsx GO_ALIASES
      b('Le vecchie pagine portano alla loro scheda: «costi», «uso», «apprendimento» e «memoria/apprendimento» aprono Manutenzione; «qualita», «classificatori» e il tasto G Q aprono Qualità.',
        'The old pages lead to their tab: "costi", "uso", "apprendimento" and "memoria/apprendimento" open Maintenance; "qualita", "classificatori" and the G Q key open Quality.'),
    ],
    analogy: b('Come il quaderno di chi ti tiene in ordine l’archivio: cosa ha fatto, cosa gli chiedi spesso, e ogni cosa spostata si rimette a posto con un tratto di penna.',
      'Like the notebook of whoever keeps your archive tidy: what they did, what you often ask them, and every moved thing goes back with a stroke of the pen.'),
    tech: [
      tech(WHERE, 'Pagina andamento (sidebar → Andamento, G C); «andamento/<scheda>» apre una scheda (manutenzione, qualita); IPC maintenance:overview (richieste che ripeti, cambi degli ultimi 30 giorni, carte in attesa) e maintenance:status.', 'Page andamento (sidebar → Trends, G C); "andamento/<tab>" opens a tab (manutenzione, qualita); IPC maintenance:overview (repeated requests, changes of the last 30 days, waiting cards) and maintenance:status.'),
      tech(DATA, 'Richieste che ripeti: i messaggi dell’utente degli ultimi 30 giorni dalle chat dell’app, raggruppati per parole in comune (zero token, brainmodel/repeats.ts); tenuti 10 minuti.', 'Requests you repeat: the user’s messages of the last 30 days from the app’s chats, grouped by shared words (zero tokens, brainmodel/repeats.ts); kept 10 minutes.'),
    ],
    sources: ['src/renderer/components/andamento/AndamentoPage.tsx', 'src/renderer/components/andamento/MaintenanceTab.tsx', 'src/renderer/brain/pages/Qualita.tsx', 'src/renderer/lib/andamento.ts', 'src/main/brainmodel/repeats.ts', 'src/main/brainmodel/research.ts', 'docs/adr/0379-andamento-cleanup.md'],
  },
  {
    id: 'fast',
    title: b('Il campo dell’Orchestrator: Fast, Plan, un modello per un lavoro, citare un testo',
      'The Orchestrator’s field: Fast, Plan, a model for one job, quoting a text'),
    summary: b('Sotto il campo dell’Orchestrator, «Fast» chiede una risposta subito, breve e senza deleghe; «Plan» passa la richiesta a uno Strategist. E puoi far partire un agente con il modello che nomini, senza toccare la sua carta. Un testo selezionato si cita con il clic destro.',
      'Under the Orchestrator’s field, "Fast" asks for an answer right away, short and with no delegation; "Plan" hands the request to a Strategist. And you can start an agent on the model you name, without touching its card. A selected text is quoted with a right click.'),
    points: [
      // src/shared/newchat.ts MODE_LINES; src/renderer/components/ChatInput.tsx; src/renderer/lib/send-mode.ts (ADR 0296, 0382)
      b('«Fast» acceso: l’Orchestrator risponde lui, in poche righe, prima la risposta. Usa solo ciò che sa o legge al momento; se non lo sa o serve un lavoro vero, lo dice in una riga invece di inventare. Resta acceso dopo l’invio, cambiando chat e al riavvio finché non lo spegni, e il campo lo segnala con il bordo viola.',
        '"Fast" on: the Orchestrator answers by itself, in a few lines, answer first. It uses only what it knows or reads right then; when it does not know or real work is needed, it says so in one line instead of making things up. It stays on after a send, across chat switches and restarts until you turn it off, and the input shows it with its violet edge.'),
      // src/main/appctl/tools.ts fastTurn
      b('In un messaggio Fast l’app rifiuta all’Orchestrator di aprire o assegnare chat di lavoro: nessuna delega, nessuna attesa.',
        'In a Fast message the app refuses to let the Orchestrator open or assign work chats: no delegation, no waiting.'),
      // src/shared/newchat.ts MODE_LINES plan
      b('«Plan» acceso: la richiesta va a una chat Strategist che pianifica e delega le parti. Vale solo per il prossimo messaggio e si spegne dopo l’invio (se Fast era acceso, torna attivo subito dopo).',
        '"Plan" on: the request goes to a Strategist chat that plans and delegates the parts. It applies to the next message only and turns off after sending (if Fast was on, it comes right back afterward).'),
      // src/main/agents/catalog.ts resolve userModel (ADR 0296)
      b('«Fallo con Opus», «usa gpt-5 per questo»: l’Orchestrator avvia quel solo agente con il modello che nomini, se è uno dei tre preset del ruolo sul suo motore. La carta del ruolo non cambia e il lavoro dopo torna al suo modello.',
        '"Do it with Opus", "use gpt-5 for this": the Orchestrator starts that one agent on the model you name, when it is one of the role’s three presets on its engine. The role’s card does not change and the next job goes back to its model.'),
      // src/renderer/lib/quote.ts quoteAt; src/renderer/actions.ts startQuote (ADR 0300)
      b('Per rispondere su un punto preciso: seleziona un testo dove vuoi nell’app e fai clic destro sopra. Finisce citato nel campo dell’Orchestrator, non inviato, e scrivi sotto. Il testo di una chat di lavoro aperta va nel campo di quella chat.',
        'To answer about one precise point: select a text anywhere in the app and right-click on it. It lands quoted in the Orchestrator’s field, not sent, and you write under it. The text of an open work chat goes in that chat’s own field.'),
    ],
    analogy: b('Come dire a un collega «dimmelo al volo» oppure «organizzalo tu»; e come chiedere a un idraulico di usare per una volta un attrezzo diverso, senza cambiargli la cassetta.',
      'Like telling a colleague "just tell me quickly" or "you organise it"; and like asking a plumber to use another tool this once, without changing their toolbox.'),
    tech: [
      tech(WHERE, 'Prima riga del messaggio: [fast] o [strategist]; app_create_chat con userModel {engine?, model, effort?}; agent_catalog con models true elenca i modelli di ogni motore.',
        'First line of the message: [fast] or [strategist]; app_create_chat with userModel {engine?, model, effort?}; agent_catalog with models true lists each engine’s models.'),
    ],
    sources: ['src/shared/newchat.ts', 'src/renderer/components/ChatInput.tsx', 'src/renderer/lib/send-mode.ts', 'src/main/appctl/tools.ts', 'src/main/agents/catalog.ts', 'src/main/agents/discovery.ts', 'src/renderer/lib/quote.ts'],
  },
  {
    id: 'orchestrator-app',
    title: b('L’Orchestrator conosce l’app',
      'The Orchestrator knows the app'),
    summary: b('Chiedi all’Orchestrator dove sta una cosa o di cambiare un’impostazione: legge la mappa dell’app dal vivo e la cambia per te, con «Annulla».',
      'Ask the Orchestrator where something is, or to change a setting: it reads the app’s map live and changes it for you, with "Undo".'),
    points: [
      // src/main/appctl/guide.ts app_guide; src/main/appctl/tool-catalog.ts TOOL_CATALOG (ADR 0208)
      b('Quando gli serve, legge la mappa dell’app così come è disegnata ora: le voci della barra, le pagine, le schede di Memoria, le sezioni delle Impostazioni con i valori attuali, le scorciatoie, i testi dei «?», queste carte e ogni strumento dell’app, anche quelli che hanno solo le chat di lavoro, il browser o il brain.',
        'When it needs to, it reads the app’s map as it is drawn now: the rail’s items, the pages, Memoria’s tabs, the Settings sections with their current values, the shortcuts, the "?" texts, these cards and every tool of the app, also the ones only the work chats, the browser or the brain have.'),
      // src/main/appctl/guide.ts outline (window.__sbScreen)
      b('Sa anche cosa c’è sullo schermo adesso e dove sta ogni controllo, senza leggere il contenuto privato delle chat.',
        'It also knows what is on screen right now and where each control sits, without reading the chats’ private content.'),
      // src/main/appctl/config.ts app_config
      b('Cambia per te ogni configurazione: impostazioni, vista (densità), la carta di un ruolo, i connettori (aggiungere, cambiare, provare, togliere, darli a un ruolo), il tuo profilo, «Rispondi dopo». Anche le impostazioni protette cambiano subito.',
        'It changes every configuration for you: settings, the view (density), a role’s card, connectors (add, change, test, remove, give to a role), your profile, "Answer later". Protected settings change at once too.'),
      // src/main/appctl/user-words.ts
      b('Cambia qualcosa solo se gliel’hai chiesto tu: un tuo messaggio, o il tuo «Sì» a una sua domanda, che sia l’ultima cosa arrivata nella sua chat; vale per dieci minuti o per tutto il lavoro che quella richiesta ha avviato. Le notizie dell’app, la posta di un agente o il «Sì» dato a un’altra chat non bastano.',
        'It changes something only if you asked: your own message, or your "Sì" to one of its questions, being the latest thing in its chat; it holds for ten minutes or for the whole piece of work that ask started. The app’s news, an agent’s mail or a "Sì" given to another chat are not enough.'),
      // src/main/appctl/config.ts: logged as the agent’s change
      b('Ogni impostazione cambiata finisce nel registro dei cambi con il suo «Annulla» (e la pagina Impostazioni mostra «Modificato dall’Orchestrator»); la carta di un ruolo torna alla versione di prima; un connettore cambiato ha «Annulla» nel feed; vista e profilo si rimettono chiedendoglielo di nuovo.',
        'Every setting change goes to the change log with its "Undo" (and the Settings page shows "Modificato dall’Orchestrator"); a role’s card can go back to its previous version; a changed connector has "Annulla" in the feed; the view and profile are set back by asking again.'),
      // src/main/appctl/config.ts: secrets, own tools
      b('Non tocca mai segreti, chiavi o password, né i suoi stessi strumenti e permessi: quelli restano un tuo clic. Per un connettore con token ti apre il modulo già compilato.',
        'It never touches secrets, keys or passwords, nor its own tools and permissions: those stay your click. For a connector with a token it opens the form prefilled for you.'),
    ],
    analogy: b('Come un assistente che conosce l’ufficio a memoria: gli dici «abbassa il riscaldamento» e lo fa, lasciando un biglietto per rimetterlo com’era.',
      'Like an assistant who knows the office by heart: you say "turn the heating down" and they do it, leaving a note so you can put it back.'),
    tech: [
      tech(TOOLS, 'app_guide (la mappa, su richiesta), app_ui «outline» (lo schermo), app_config (setting, view, agent, connector, profile, later).',
        'app_guide (the map, on demand), app_ui "outline" (the screen), app_config (setting, view, agent, connector, profile, later).'),
      tech(LIMITS, 'app_config solo sull’endpoint dell’Orchestrator (app_guide e app_ui anche altrove, senza i valori delle impostazioni); nessun costo di token negli altri turni: la mappa si legge solo quando serve.',
        'app_config only on the Orchestrator’s endpoint (app_guide and app_ui elsewhere too, without the settings’ values); no token cost in its other turns: the map is read only when needed.'),
    ],
    sources: ['src/main/appctl/guide.ts', 'src/main/appctl/tool-catalog.ts', 'src/main/appctl/config.ts', 'src/main/appctl/user-words.ts', 'src/renderer/lib/app-map.ts'],
  },
  {
    id: 'voice',
    title: b('La voce: dettare e parlare',
      'Voice: dictate and talk'),
    summary: b('Detti nel campo di testo con il microfono, oppure parli con l’Orchestrator e lui risponde a voce. Tutto gira sul tuo PC, gratis.',
      'Dictate into the text field with the mic, or talk to the Orchestrator and hear it answer. It all runs on your PC, for free.'),
    points: [
      // src/renderer/lib/voice.ts dictation
      b('Il microfono nel campo dell’Orchestrator (o Ctrl+M) è solo dettatura: scrive quello che dici nel campo, non invia niente e non legge niente ad alta voce.',
        'The mic in the Orchestrator’s field (or Ctrl+M) is dictation only: it writes what you say into the field, sends nothing and reads nothing aloud.'),
      // src/renderer/lib/voice.ts conversation; src/renderer/components/VoiceSettings.tsx
      b('La conversazione a voce si accende in Impostazioni → Voce (o Ctrl+Maiusc+Spazio): ciò che dici va all’Orchestrator come messaggio e la risposta viene letta mentre si scrive, frase per frase.',
        'The voice conversation is switched on in Settings → Voice (or Ctrl+Shift+Space): what you say goes to the Orchestrator as a message and the reply is read while it is being written, sentence by sentence.'),
      // src/renderer/lib/voice.ts barge-in
      b('Se parli sopra l’app, lei smette subito di parlare e ascolta te.',
        'If you talk over the app, it stops speaking at once and listens to you.'),
      // src/renderer/lib/voice.ts useVoiceQuestion, parseSpokenAnswer
      b('Con la conversazione accesa, le carte di domanda si leggono ad alta voce: un «sì», un «no» o «non voglio rispondere» detti valgono come il clic; qualsiasi altra frase va come tua risposta scritta, mai come un sì.',
        'With the conversation on, question cards are read aloud: a spoken "yes", "no" or "I don’t want to answer" counts as the click; any other sentence goes as your written answer, never as a yes.'),
      // src/main/voice/service.ts; src/main/voice/catalog.ts
      b('Trascrizione con Parakeet o Whisper e voce italiana con Piper, sul tuo PC: niente esce dal computer, a parte lo scarico una tantum dei modelli, controllati con la loro impronta.',
        'Transcription with Parakeet or Whisper and an Italian voice with Piper, on your PC: nothing leaves the computer except the one-time model downloads, checked against their hash.'),
      // src/renderer/lib/mic.ts
      b('In Impostazioni → Voce scegli la trascrizione (Parakeet, il più rapido; Whisper veloce; Whisper preciso), la voce (Paola, Miro, Dii), quanto veloce parla e il microfono; uno USB collegato mentre l’app è aperta si usa subito.',
        'In Settings → Voice you pick the transcription (Parakeet, the quickest; Whisper fast; Whisper accurate), the voice (Paola, Miro, Dii), how fast it speaks and the microphone; a USB one plugged in while the app runs is used at once.'),
      // src/renderer/lib/voice.ts header
      b('L’app non parla mai di sua iniziativa: solo per rispondere a te.',
        'The app never speaks on its own initiative: only to answer you.'),
    ],
    analogy: b('Come un interfono in ufficio: premi per dettare un appunto, oppure lo lasci aperto e parli con chi coordina.',
      'Like an office intercom: press it to dictate a note, or leave it open and talk to the coordinator.'),
    tech: [
      tech(WHERE, 'Un processo a parte (voice/worker.ts, sherpa-onnx); il microfono manda pezzi a 16 kHz; Silero taglia le frasi.',
        'A separate process (voice/worker.ts, sherpa-onnx); the mic streams 16 kHz chunks; Silero cuts the sentences.'),
      tech(LIMITS, 'Modelli: Veloce 374 MB, Precisa 1 GB; la voce in modalità conversazione non registra niente su disco.',
        'Models: Fast 374 MB, Accurate 1 GB; voice mode records nothing to disk.'),
    ],
    sources: ['src/renderer/lib/voice.ts', 'src/main/voice/service.ts', 'src/main/voice/catalog.ts', 'src/renderer/lib/mic.ts', 'src/renderer/components/VoiceSettings.tsx'],
  },
  {
    id: 'phone',
    title: b('Il telefono: l’Orchestrator su Telegram',
      'The phone: the Orchestrator on Telegram'),
    summary: b('Un tuo bot Telegram privato porta all’Orchestrator i messaggi e i vocali che scrivi dal telefono; tu rispondi Sì/No alle domande semplici. Il resto aspetta il PC.',
      'A private Telegram bot of yours brings the messages and voice notes you send from the phone to the Orchestrator; you answer simple yes/no questions. The rest waits for the PC.'),
    points: [
      // src/renderer/components/PhoneSettings.tsx; src/main/phone/token-store.ts
      b('In Impostazioni → Telefono incolli il token che ti dà BotFather: viene cifrato su questo PC e non si rilegge più, né da te né dagli agenti.',
        'In Settings → Phone you paste the token BotFather gives you: it is encrypted on this PC and never read back, by you or by the agents.'),
      // src/renderer/components/PhoneSettings.tsx pairing
      b('«Associa telefono» mostra un codice di 6 cifre che scade (poi «Nuovo codice» ne dà un altro): lo mandi al bot con /start e da quel momento risponde solo al tuo account Telegram. I tentativi sbagliati di altri account restano tra i messaggi scartati.',
        '"Pair phone" shows a 6-digit code that expires ("New code" then gives another): you send it to the bot with /start, and from then on it answers only your Telegram account. Wrong tries from other accounts show among the dropped messages.'),
      // src/main/ipc-handlers/phone.ts
      b('Dal telefono rispondi con i pulsanti alle domande Sì/No semplici e alle scelte brevi (2-4 opzioni), che arrivano con le stesse parti della scheda sul PC, e ai piani dello Strategist. Sì su un comando lo lancia sul PC, anche se tocca produzione, database o Azure, e l’esito va alla chat, solo se Telegram può mostrarlo intero (il filtro nasconde quasi tutti i comandi: allora te lo mostra l’Orchestrator da Controllo remoto). Il resto lo risponde l’Orchestrator per te: scrivigli dal telefono come al PC.',
        'From the phone you answer with the buttons simple yes/no questions and short choices (2-4 options), which arrive with the same parts as the card on the PC, and the Strategist’s plans. Yes on a command runs it on the PC, production, databases or Azure included, and the result goes to the chat, only if Telegram can show it whole (the filter hides most commands: then the Orchestrator shows it to you from Remote Control). The rest the Orchestrator answers for you: write to it from the phone as on the PC.'),
      // src/renderer/lib/phone-voice.ts
      b('Un vocale dal telefono viene trascritto sul tuo PC come la voce dell’app, senza creare una registrazione.',
        'A voice note from the phone is transcribed on your PC like the app’s voice, without creating a recording.'),
      // src/renderer/lib/phone.ts watchFocus
      b('Con Focus attivo, al telefono arriva solo quello che Focus lascerebbe passare sul PC; fuori orario i messaggi non urgenti arrivano senza suono.',
        'With Focus on, the phone gets only what Focus would let through on the PC; in quiet hours non-urgent messages arrive without sound.'),
      // src/renderer/components/PhoneSettings.tsx state
      b('Il bot gira solo nell’istanza stable dell’app. Da Telegram /pausa lo mette in pausa e /stop lo ferma e spegne l’interruttore Collegamento finché non lo riaccendi da qui.',
        'The bot runs only in the stable instance of the app. From Telegram /pausa pauses it and /stop stops it and turns the Link switch off until you turn it on again here.'),
    ],
    analogy: b('Come un citofono con un solo inquilino: suona solo per te, e dalla strada puoi dire sì o no, ma per aprire la cassaforte devi salire.',
      'Like an intercom with a single tenant: it rings only for you, and from the street you can say yes or no, but to open the safe you have to go upstairs.'),
    tech: [
      tech(WHERE, 'Il processo principale chiede i messaggi a api.telegram.org (long polling); il token cifrato con safeStorage resta nel processo principale.',
        'The main process asks api.telegram.org for messages (long polling); the token, encrypted with safeStorage, stays in the main process.'),
      tech(LIMITS, 'Telegram non cifra end-to-end le chat con i bot. Vocali fino a 5 minuti e 20 MB.',
        'Telegram does not encrypt bot chats end to end. Voice notes up to 5 minutes and 20 MB.'),
    ],
    sources: ['src/renderer/components/PhoneSettings.tsx', 'src/main/phone/token-store.ts', 'src/main/ipc-handlers/phone.ts', 'src/renderer/lib/phone-voice.ts', 'src/renderer/lib/phone.ts'],
  },
  {
    id: 'recordings',
    title: b('Le registrazioni delle call',
      'Call recordings'),
    summary: b('Registri una call (audio del PC e microfono) o importi un file: Whisper la trascrive sul tuo PC, a zero token, e l’Orchestrator la trova da solo.',
      'Record a call (the PC’s audio and your mic) or import a file: Whisper transcribes it on your PC at zero tokens, and the Orchestrator finds it by itself.'),
    points: [
      // src/renderer/lib/recorder.ts
      b('«Registra call» prende il tuo microfono e l’audio del PC (Teams, Meet, qualsiasi cosa suoni) in due canali: a sinistra «Tu», a destra «Altri». Senza l’audio del PC registra solo il microfono.',
        '"Record call" takes your mic and the PC’s audio (Teams, Meet, anything playing) on two channels: left "You", right "Others". Without the PC’s audio it records the mic alone.'),
      // src/renderer/components/TopBar.tsx REC pill
      b('Mentre registri, la pillola REC con il tempo resta in alto su ogni pagina e la ferma con un clic. La conversazione a voce si spegne: risponderebbe alla call.',
        'While recording, the REC pill with the timer stays at the top on every page and stops it in one click. The voice conversation turns off: it would answer the call.'),
      // src/main/recordings/service.ts
      b('Alla fine, Whisper la trascrive in locale, una alla volta, a zero token; nella pagina cerchi nel testo, la riascolti o la copi.',
        'At the end Whisper transcribes it locally, one at a time, at zero tokens; on the page you search the text, listen again or copy it.'),
      // src/main/recordings/find.ts
      b('«Trovate sul PC» elenca i file audio e video delle ultime settimane nelle cartelle solite (Download, Documenti, Video, Desktop, le registrazioni di Teams in OneDrive): niente si legge finché non lo importi.',
        '"Found on the PC" lists the audio and video files of the last weeks in the usual folders (Downloads, Documents, Videos, Desktop, Teams recordings in OneDrive): nothing is read until you import it.'),
      // src/main/appctl/recordings.ts
      b('L’Orchestrator legge l’elenco e le trascrizioni («apri un bug da quello che ci siamo detti») e può chiedere di importare un file trovato. Solo lui: una call è privata.',
        'The Orchestrator reads the list and the transcripts ("open a bug from what we said") and can ask to import a file found. Only it: a call is private.'),
      // src/main/recordings/store.ts
      b('Audio e testo restano solo sul tuo PC, nei dati dell’app, mai nel brain.',
        'Audio and text stay only on your PC, in the app’s data, never in the brain.'),
    ],
    analogy: b('Come il registratore sul tavolo della riunione, con una stenografa che batte il verbale a fine incontro e lo mette nel cassetto giusto.',
      'Like the recorder on the meeting table, with a stenographer who types the minutes when it ends and files them in the right drawer.'),
    tech: [
      tech(FILES, 'userData/recordings/<id>/: meta.json, audio.wav (16 kHz, 16 bit; stereo per una call), transcript.json, trascrizione.md.',
        'userData/recordings/<id>/: meta.json, audio.wav (16 kHz, 16-bit; stereo for a call), transcript.json, trascrizione.md.'),
      tech(TOOLS, 'app_recordings (elenco, trascrizioni, file trovati) e app_recording_import, solo sull’endpoint dell’Orchestrator.',
        'app_recordings (list, transcripts, files found) and app_recording_import, only on the Orchestrator’s endpoint.'),
      tech(WHERE, 'Pagina Registrazioni (barra a sinistra, o G V).',
        'Recordings page (left rail, or G V).'),
    ],
    sources: ['src/renderer/lib/recorder.ts', 'src/main/recordings/service.ts', 'src/main/recordings/store.ts', 'src/main/recordings/find.ts', 'src/main/appctl/recordings.ts', 'src/renderer/components/RecordingsPage.tsx'],
  },
  {
    id: 'chess',
    title: b('Scacchi contro gli agenti',
      'Chess against the agents'),
    summary: b('Giochi a scacchi contro i sei agenti, ognuno con la sua forza e il suo carattere; il motore è Stockfish, sul tuo PC, a zero token.',
      'You play chess against the six agents, each with its own strength and character; the engine is Stockfish, on your PC, at zero tokens.'),
    points: [
      // src/shared/chess.ts CHESS_BOTS
      b('Sei avversari, dal più debole al più forte: Scout ~600, Herald ~900, Artisan 1400, Sentinel 1700, Strategist 2000 e l’Orchestrator, che gioca senza limiti (2200+). I due più deboli ogni tanto giocano una mossa a caso.',
        'Six opponents, weakest first: Scout ~600, Herald ~900, Artisan 1400, Sentinel 1700, Strategist 2000 and the Orchestrator, which plays without a limit (2200+). The two weakest play a random move now and then.'),
      // src/renderer/components/chess/ChessLobby.tsx
      b('Scegli l’avversario e il colore (bianco, nero o a caso), poi «Gioca contro …». Su ogni agente vedi vittorie, sconfitte, patte e la tua vittoria più veloce contro di lui.',
        'Pick the opponent and the colour (white, black or random), then "Play against …". Each agent shows your wins, losses, draws and your fastest win against it.'),
      // src/renderer/components/chess/ChessBoard.tsx
      b('Muovi con un clic sul pezzo e uno sulla casa, trascinando, o con frecce e Invio. La scacchiera segna le case possibili, l’ultima mossa e lo scacco; quando un pedone arriva in fondo scegli tu il pezzo. Mentre l’avversario pensa puoi già fare la tua mossa (premove): parte appena lui ha mosso, se è ancora legale (un pedone che arriva in fondo così diventa donna); Esc o un clic destro la toglie.',
        'Move with a click on the piece and one on the square, by dragging, or with the arrows and Enter. The board marks the possible squares, the last move and a check; when a pawn reaches the last rank you pick the piece. While the opponent thinks you can already make your move (a premove): it is played as soon as it has moved, if it is still legal (a pawn that reaches the last rank this way becomes a queen); Esc or a right click drops it.'),
      // src/renderer/lib/chess-game.ts
      b('Le regole ci sono tutte: arrocco, en passant, promozione, scacco matto, stallo, patta per ripetizione, per le cinquanta mosse e per materiale insufficiente.',
        'All the rules are there: castling, en passant, promotion, checkmate, stalemate, draws by repetition, by the fifty-move rule and by insufficient material.'),
      // src/renderer/lib/chess-lines.ts, src/renderer/components/chess/ChessGame.tsx
      b('L’avversario si vede pensare e commenta quello che succede davvero (un pezzo preso, uno scacco, un arrocco, chi sta vincendo) con il suo carattere. Sono frasi già scritte, scelte dalla posizione: nessun modello viene chiamato.',
        'The opponent is seen thinking and comments on what really happens (a piece taken, a check, a castling, who is winning) in its own character. The lines are written beforehand and chosen by the position: no model is called.'),
      // src/renderer/lib/chess-play.ts
      b('«Annulla mossa» toglie la tua ultima mossa e la risposta; «Abbandona» è una sconfitta. Se cambi pagina la partita resta e il motore si ferma; quando torni riprende.',
        '"Take back" removes your last move and the answer; "Resign" is a loss. If you change page the game stays and the engine stops; when you come back it goes on.'),
      // src/main/chess/store.ts, src/shared/chess.ts chessHistory
      b('Ogni partita finita resta nello storico, solo sul tuo PC: le vittorie più veloci, le ultime partite e, per ogni agente, le vittorie di fila (la serie in corso e il record). Una vittoria con mosse annullate è salvata ma non vale come record di tempo.',
        'Every finished game stays in the history, only on your PC: the fastest wins, the last games and, for each agent, the wins in a row (the current streak and the record). A win with moves taken back is saved but never counts as a speed record.'),
      // src/main/chess/engine.ts
      b('Il motore parte alla prima mossa, come programma a parte e a bassa priorità, e si spegne quando esci dalla pagina o dopo tre minuti senza mosse: fuori dalle partite non usa né memoria né processore.',
        'The engine starts at the first move, as a separate program at low priority, and stops when you leave the page or after three minutes without a move: outside a game it uses no memory and no processor.'),
    ],
    analogy: b('Come il circolo degli scacchi sotto casa: sei soci, dal principiante che si distrae al maestro che non perdona, e ognuno ha la battuta pronta.',
      'Like the chess club down the road: six members, from the beginner who gets distracted to the master who forgives nothing, each with a line ready.'),
    tech: [
      tech(DATA, 'Una partita è l’elenco delle sue mosse UCI dalla posizione iniziale. Una partita finita: avversario, colore, risultato, come è finita, mosse tue, tempo, mosse annullate.',
        'A game is the list of its UCI moves from the start position. A finished game: opponent, colour, result, how it ended, your moves, time, moves taken back.'),
      tech(FILES, 'Storico: tabella chess_games di userData/app.db (al massimo 5000 partite). Motore: out/chess-engine (da vendor/stockfish, Stockfish 19 lite, GPLv3, non modificato). Pezzi: Chessnut di Alexis Luengas (Apache 2.0).',
        'History: table chess_games of userData/app.db (at most 5000 games). Engine: out/chess-engine (from vendor/stockfish, Stockfish 19 lite, GPLv3, unmodified). Pieces: Chessnut by Alexis Luengas (Apache 2.0).'),
      tech(LIMITS, 'Tempo per mossa del motore: da 0,2 s (Scout) a 1,2 s (Orchestrator). Da 1400 a 2000 la forza è l’UCI_Elo di Stockfish; sotto 1320 è una nostra stima. Una mossa senza risposta 15 s oltre il suo tempo ferma il motore e la pagina offre «Riprova».',
        'Engine time per move: from 0.2 s (Scout) to 1.2 s (Orchestrator). From 1400 to 2000 the strength is Stockfish’s UCI_Elo; under 1320 it is our estimate. A move not answered 15 s past its time stops the engine and the page offers "Try again".'),
      tech(WHERE, 'Pagina Scacchi (barra a sinistra, o G K); IPC chess:move, chess:stop, chess:save, chess:history.',
        'Chess page (left rail, or G K); IPC chess:move, chess:stop, chess:save, chess:history.'),
    ],
    sources: ['src/shared/chess.ts', 'src/main/chess/engine.ts', 'src/main/chess/store.ts', 'src/main/ipc-handlers/chess.ts', 'src/renderer/lib/chess-game.ts', 'src/renderer/lib/chess-play.ts', 'src/renderer/lib/chess-lines.ts', 'src/renderer/components/chess/ChessPage.tsx', 'src/renderer/components/chess/ChessLobby.tsx', 'src/renderer/components/chess/ChessGame.tsx', 'src/renderer/components/chess/ChessBoard.tsx', 'vendor/stockfish/README.md', 'docs/adr/0304-chess-against-the-agents.md'],
  },
  {
    id: 'notifications',
    title: b('Avvisi e suoni',
      'Notices and sounds'),
    summary: b('Ogni avviso dell’app è la stessa carta, con un suono suo per tipo; suona solo ciò che arriva da sé, mai la risposta a un tuo clic.',
      'Every notice of the app is the same card, with its own sound per kind; only what arrives by itself rings, never the answer to your click.'),
    points: [
      // src/renderer/components/Notice.tsx (ADR 0151)
      b('Una sola carta per tutti gli avvisi, nell’app e sopra i browser: tipo, titolo, dettaglio, eventuali etichette e un’azione.',
        'One card for every notice, in the app and over the browsers: kind, title, detail, optional chips and an action.'),
      // src/renderer/lib/sounds.ts SoundKind
      b('Sei tipi, sei suoni brevi sintetizzati al momento: riuscito, informazione, attenzione, avviso, errore e festa.',
        'Six kinds, six short sounds synthesized on the spot: success, info, attention, warning, error and celebrate.'),
      // src/renderer/lib/sounds.ts RANK
      b('Più avvisi insieme suonano una volta sola, con il tipo più importante.',
        'Several notices together ring once, with the most important kind.'),
      // src/renderer/lib/notice.ts
      b('Una Manutenzione che ha prodotto qualcosa finisce con la carta «festa»: più grande, con il riepilogo e «Apri Manutenzione».',
        'A Maintenance that produced something ends with the "celebrate" card: bigger, with the summary and "Open Maintenance".'),
      // src/renderer/lib/notice.ts: tasks.sound, mute, do-not-disturb
      b('Il suono segue l’interruttore degli avvisi, il muto del tipo e «Non disturbare»; le notifiche di Windows restano silenziose.',
        'The sound follows the alerts switch, the kind’s mute and "Do not disturb"; Windows notifications stay silent.'),
    ],
    analogy: b('Come i campanelli di un albergo: uno per la reception, uno per la cucina, uno per le emergenze. Dal suono sai già chi chiama.',
      'Like the bells in a hotel: one for reception, one for the kitchen, one for emergencies. From the sound you already know who is calling.'),
    tech: [
      tech(LIMITS, 'Durata: 8 s, la carta festa 20 s; ogni suono sotto 0,9 s, a volume basso, senza file audio.',
        'Duration: 8 s, the celebrate card 20 s; every sound under 0.9 s, at low volume, without audio files.'),
      tech(WHERE, 'notify() in lib/notice.ts per i lavori in background; toast() per la risposta a un tuo clic.',
        'notify() in lib/notice.ts for background jobs; toast() for the answer to your own click.'),
    ],
    sources: ['src/renderer/components/Notice.tsx', 'src/renderer/lib/notice.ts', 'src/renderer/lib/sounds.ts'],
  },
  {
    id: 'settings',
    title: b('Le Impostazioni', 'Settings'),
    summary: b('Una pagina sola per le poche scelte che contano: profilo, aggiornamenti, connettori, account, ruoli, il tuo spazio, voce, aspetto, notifiche e avanzate.',
      'One page for the few choices that matter: profile, updates, connectors, accounts, roles, your workspace, voice, appearance, notifications and advanced.'),
    points: [
      // src/renderer/lib/settings-sections.ts settingsSections; src/renderer/components/SettingsPage.tsx
      b('Si apre con Ctrl+, dal menu in alto o con G P. A sinistra le sezioni in gruppi (Tu, Lavoro, Strumenti, App); a destra ogni riga ha il nome e una riga di spiegazione, il comando a destra; uno scudo segna le scelte protette. Ogni cambio si salva subito e «Salvato» offre «Annulla».',
        'It opens with Ctrl+, from the top menu or with G P. On the left the sections in groups (You, Work, Tools, App); on the right each row has its name and one line of explanation, the control on the right; a shield marks protected choices. Every change saves at once and "Salvato" offers "Annulla".'),
      // src/renderer/lib/settings-page.ts matchesSettingsSearch
      b('La ricerca in cima filtra sezioni e singole righe ed evidenzia le parole trovate; la barra a sinistra porta dritto a una sezione, Ctrl+K ha «Impostazioni › <sezione>» e un link «impostazioni/<sezione>» apre la pagina lì.',
        'The search on top filters sections and single rows and highlights the words found; the left bar jumps to a section, Ctrl+K has "Impostazioni › <section>" and an "impostazioni/<section>" link opens the page there.'),
      // src/renderer/components/ProfileSettings.tsx; src/renderer/components/SettingsPage.tsx; src/renderer/components/AcpCatalogSettings.tsx (ADR 0221)
      b('Il mio profilo è come gli agenti ti conoscono (nome, lingua, lavoro principale, modo di rispondere, in me.md); Account e strumenti mostra l’accesso di ogni motore e quanto può fare da solo e, sotto, «Altri agenti ACP (proposte)»: CLI note che parlano ACP, spente, che l’app non installa e a cui non fa l’accesso; installata la CLI e fatto l’accesso nel terminale, «Attiva» la rende un motore come gli altri.',
        'My profile is how the agents know you (name, language, main work, reply style, in me.md); Accounts and tools shows each engine’s sign-in and how much it may do on its own and, below, "Other ACP agents (proposals)": known CLIs that speak ACP, off, which the app neither installs nor signs in to; once you install the CLI and sign in in a terminal, "Turn on" makes it an engine like the others.'),
      // src/renderer/components/SettingsPage.tsx; src/renderer/components/AppearancePreview.tsx
      b('Il mio spazio tiene la cartella del brain, la condivisione, la cartella dei progetti, la chiusura automatica delle chat ferme e la configurazione guidata da rifare; Aspetto e lingua cambia lingua e densità con un’anteprima; il tema è solo scuro.',
        'My workspace holds the brain folder, sharing, the projects folder, the auto-close of idle chats and the guided setup to run again; Appearance and language changes language and density with a preview; the theme is dark only.'),
      b('Le altre sezioni hanno la loro carta: Aggiornamenti, Connettori e Avanzate (server MCP), Ruoli e deleghe, Voce, Notifiche.',
        'The other sections have their own card: Updates, Connectors and Advanced (MCP servers), Roles and delegation, Voice, Notifications.'),
      // src/main/appctl/config.ts app_config
      b('Puoi chiedere all’Orchestrator di cambiare una scelta per te: lo fa come il tuo clic, con «Annulla»; segreti e chiavi restano solo tuoi.',
        'You can ask the Orchestrator to change a choice for you: it does it like your click, with "Undo"; secrets and keys stay yours alone.'),
      // src/renderer/components/SuggestSettings.tsx; src/renderer/lib/composer-suggest.ts localSuggestion (ADR 0118, 0201)
      b('Scrittura ha un solo interruttore, «Suggerimenti mentre scrivi»: un testo grigio dopo il cursore nel campo della chat, dai tuoi messaggi passati, dai comandi «</>», dai ruoli, dalle chat e dai file, a zero token; Tab lo accetta, Esc lo nasconde.',
        'Writing has one switch, "Suggestions while you type": grey text after the cursor in the chat input, from your past messages, the "</>" commands, the roles, the chats and the files, zero tokens; Tab takes it, Esc hides it.'),
      // src/renderer/components/QueueSettings.tsx QueueSettings; src/renderer/lib/queue-settings.ts (ADR 0222)
      b('Avanzate → «Coda e avvii» regola la coda delle chat nuove aperte dagli agenti: quanti avvii a freddo insieme (automatico = metà dei core del PC, il numero dei core è scritto accanto) e il freno d’emergenza, CPU oltre e RAM libera sotto, che ferma anche la coda. Sono scelte protette: un agente può solo proporle.',
        'Advanced → "Coda e avvii" sets the queue of new chats opened by agents: how many cold starts at once (automatic = half the PC’s cores, the core count is written next to it) and the emergency brake, CPU above and free RAM below, which holds the queue too. They are protected choices: an agent can only propose them.'),
    ],
    analogy: b('Come il quadro elettrico di casa: pochi interruttori con l’etichetta giusta, e per i lavori grossi chiami l’elettricista.',
      'Like the fuse box at home: a few switches with the right label, and for the big jobs you call the electrician.'),
    tech: [
      tech(WHERE, 'Sezioni in lib/settings-sections.ts (SETTINGS_SECTION_IDS, lette anche dalla mappa dell’Orchestrator), pagina components/SettingsPage.tsx, valori in brain-settings.json tramite settings:set.',
        'Sections in lib/settings-sections.ts (SETTINGS_SECTION_IDS, also read by the Orchestrator’s map), page components/SettingsPage.tsx, values in brain-settings.json through settings:set.'),
    ],
    sources: ['src/renderer/components/SettingsPage.tsx', 'src/renderer/components/QueueSettings.tsx', 'src/renderer/components/SuggestSettings.tsx', 'src/renderer/lib/settings-sections.ts', 'src/renderer/lib/settings-page.ts', 'src/renderer/components/ProfileSettings.tsx', 'src/renderer/components/AppearancePreview.tsx', 'src/main/appctl/config.ts'],
  },
  {
    id: 'plans',
    title: b('I Piani', 'Plans'),
    summary: b('Ogni lavoro e ogni idea è un Piano: obiettivo, passi con il loro stato vero, percentuale di avanzamento, dubbi, decisioni, chat e versioni, in una sola pagina.',
      'Every job and idea is a Plan: goal, steps with their true state, percentage done, doubts, decisions, chats and versions, on one page.'),
    points: [
      // src/renderer/components/plans/PlansPage.tsx PlansPage, PlanList; src/renderer/lib/plans.ts arrange, PLAN_GROUPS
      b('La pagina Piani (G B) li raggruppa così: «Aspettano te», «In corso», «Fermi», «Idee» e «Finiti» (chiuso di default). Si cerca per parole e si filtra per progetto. Ogni riga dice titolo, stato, «2 di 6» con la percentuale, il prossimo passo, chi ci lavora e l’ultimo aggiornamento; le azioni sono Apri, Riprendi, Riprogetta, Archivia ed Elimina.',
        'The Plans page (G B) groups them like this: "Waiting for you", "In progress", "Stopped", "Ideas" and "Finished" (closed by default). You search by words and filter by project. Each row shows title, state, "2 of 6" with the percentage, the next step, who works on it and the last update; the actions are Open, Resume, Replan, Archive and Delete.'),
      // src/shared/plan-steps.ts progressOf, turnsOf, readySteps; src/renderer/components/plans/PlanSteps.tsx PlanSteps
      b('Dentro un piano la lista dei passi è pulita: ogni passo ha il suo stato (da fare, in corso, bloccato, fatto in parte, fatto, annullato, da verificare), le sue prove e da cosa dipende. I passi che possono andare insieme stanno nello stesso turno, affiancati e segnati «in parallelo»; la barra mostra la percentuale e, quando ogni passo ha una stima, il tempo di fila e quello in parallelo.',
        'Inside a plan the step list is clean: every step has its state (to do, in progress, blocked, partly done, done, cancelled, to verify), its proofs and what it depends on. Steps that can go together share a turn, side by side and marked "in parallel"; the bar shows the percentage and, when every step has an estimate, the time one after the other and in parallel.'),
      // src/shared/plan-steps.ts proved; src/shared/strategy.ts finishPlan
      b('«Fatto» vuol dire un esito vero con la sua prova (cosa è stato eseguito, letto o visto). Chiudere un piano o perdere una chat non cambia mai lo stato di un passo: un lavoro finito a metà resta a metà. Il «Aspetta te» è un segnale a parte, non uno stato.',
        '"Done" means a real outcome with its proof (what was run, read or seen). Closing a plan or losing a chat never changes the state of a step: a half-finished job stays half-finished. "Waiting for you" is a separate signal, not a state.'),
      // src/shared/strategy.ts PARALLEL_RULE; src/main/agents/strategy-tools.ts strategyTools; src/main/plans/service.ts act
      b('Con Plan lo Strategist propone il piano nella pagina Piani (G B), con i passi che possono andare insieme già affiancati: lì lo leggi e, a dubbi chiusi, lo decidi con «Approva e parti», «Approva, parti dopo» o «Cambia il piano». Divide il lavoro per farlo andare più in fretta, ma solo dove i passi non si pestano i piedi e la qualità non ne risente.',
        'With Plan the Strategist proposes the plan on the Plans page (G B), with the steps that can go together already side by side: you read it there and, once its doubts are closed, decide it with «Approva e parti», «Approva, parti dopo» or «Cambia il piano». It splits the work to go faster, but only where steps do not step on each other and quality does not suffer.'),
      // src/main/plans/service.ts act, ownerChat, begin; src/main/plans/start.ts startPrompt
      b('«Riprendi» mostra lo stato vero, cosa manca e quale chat riparte: va alla chat più nuova o ancora attiva, senza aprire un secondo Stratega, e funziona anche con tutte le chat chiuse o dopo un aggiornamento. Se stato e prove non coincidono lo dice.',
        '"Resume" shows the true state, what is missing and which chat restarts: it goes to the newest or still active chat, never opens a second Strategist, and works with every chat closed or after an update. If state and proofs disagree it says so.'),
      // src/main/plans/tools.ts planAction; src/main/plans/service.ts change, merge, split
      b('Un solo strumento, «plans», serve a tutto: elenca, cerca, legge, crea, modifica, ripianifica, unisce, divide, cambia progetto, archivia, elimina, ripristina, riprende e confronta le versioni. Se lo chiedi, passa il piano da uno Stratega a un altro: il primo si ferma, i passi restano com’erano, il nuovo lo può ampliare e te lo ripropone. L’Orchestrator lo usa su tutti i piani; lo Stratega li legge tutti, modifica il suo e sugli altri propone all’Orchestrator. Ogni salvataggio è una versione e un salvataggio parziale non cancella mai niente.',
        'One tool, "plans", does it all: list, search, read, create, edit, replan, merge, split, change project, archive, delete, restore, resume and compare versions. If you ask, it passes a plan from one Strategist to another: the first stops, the steps stay as they were, the new one may widen it and proposes it again. The Orchestrator uses it on every plan; a Strategist reads them all, edits its own and proposes to the Orchestrator on the others. Every save is a version and a partial save never deletes anything.'),
      // src/main/plans/service.ts (deletedAt)
      b('Eliminare manda il piano nel cestino, da cui si ripristina con un clic; solo tu lo cancelli per sempre. Un solo Stratega attivo per piano.',
        'Deleting sends a plan to the trash, from which one click restores it; only you delete for good. One active Strategist per plan.'),
      // src/main/plans/migrate.ts migratePlans
      b('Le vecchie piani e dei progetti sono diventate piani al primo avvio: con una copia di sicurezza e le impronte dei file, ripetibile e senza doppioni. Se non ci sono prove leggibili, un passo dato per fatto resta «da verificare».',
        'The old work and plans became plans at first start: with a safety copy and file fingerprints, repeatable and with no duplicates. Where no proof can be read, a step called done stays "to verify".'),
    ],
    analogy: b('Come il quaderno di un cantiere: per ogni lavoro i passi, chi li fa, cosa è davvero finito e cosa no, e si può rileggere com’era ieri.',
      'Like a building site logbook: for every job the steps, who does them, what is really finished and what is not, and you can read what it was like yesterday.'),
    tech: [
      tech(DATA, 'Un piano sta in userData/plans/<id>/plan.json con history.jsonl; i passi in shared/plan-steps.ts, le modifiche in shared/plan-edit.ts, lo stato dal vivo in plans/live.ts.',
        'A plan lives in userData/plans/<id>/plan.json with history.jsonl; the steps in shared/plan-steps.ts, the edits in shared/plan-edit.ts, the live state in plans/live.ts.'),
    ],
    sources: ['src/renderer/components/plans/PlansPage.tsx', 'src/renderer/components/plans/PlanView.tsx', 'src/renderer/components/plans/PlanSteps.tsx', 'src/renderer/lib/plans.ts', 'src/shared/plan.ts', 'src/shared/plan-steps.ts', 'src/shared/plan-edit.ts', 'src/shared/strategy.ts', 'src/main/plans/service.ts', 'src/main/plans/tools.ts', 'src/main/plans/migrate.ts', 'src/main/plans/start.ts'],
  },
  {
    id: 'activities',
    title: b('Attività pianificate', 'Scheduled activities'),
    summary: b('L’app guarda DevOps, Outlook, Teams e Gmail a intervalli e ti avvisa solo quando qualcosa conta, senza spendere token finché non serve.',
      'The app watches DevOps, Outlook, Teams and Gmail at intervals and tells you only when something matters, spending no tokens until it must.'),
    points: [
      // src/shared/activities.ts ActivityInput
      b('Un’attività è una cosa da tenere d’occhio: una fonte (DevOps, Outlook, Teams o Gmail), ogni quanto guardare (da 5 minuti a 12 ore, se vuoi solo certi giorni e una fascia oraria), un filtro e una frase tua su cosa proporti.',
        'An activity is one thing to keep an eye on: a source (DevOps, Outlook, Teams or Gmail), how often to look (5 minutes to 12 hours, optionally only some days and a time window), a filter and a sentence of yours on what to propose.'),
      // src/shared/activities.ts selectNew, passesFilter
      b('A ogni giro l’app legge la fonte a zero token, tiene solo ciò che è nuovo dall’ultima volta e passa il filtro (mittenti, parole nel titolo, solo non lette, solo dove ti nominano, niente no-reply). Se non resta niente, il giro finisce lì.',
        'On every run the app reads the source at zero tokens, keeps only what is new since last time and passes the filter (senders, title words, unread only, only where you are named, no no-reply). If nothing is left, the run ends there.'),
      // src/shared/activities.ts clipForTriage
      b('Solo se qualcosa è rimasto parte un solo passaggio del modello più economico, senza strumenti, su al massimo 15 elementi corti. Se propone qualcosa, l’Orchestrator riceve una notizia raggruppata e te lo chiede con Sì/No, uno alla volta.',
        'Only if something is left does one pass of the cheapest model run, with no tools, on at most 15 short items. If it proposes something, the Orchestrator gets one grouped news and asks you Yes/No, one at a time.'),
      // src/shared/activities.ts ACTIVITY_CAP_DEFAULT
      b('Ogni attività ha un tetto di passaggi al giorno (20 di base, al massimo 100): raggiunto, si ferma e lo dice. Ogni giro resta nella cronologia (gli ultimi 20) con cosa ha letto, tenuto, proposto e quanto è costato.',
        'Every activity has a cap of passes per day (20 by default, at most 100): reached, it stops and says so. Every run stays in the history (the last 20) with what it read, kept, proposed and what it cost.'),
      // src/main/appctl/activities.ts activityTools
      b('L’Orchestrator le gestisce per te: le elenca, ne crea di nuove da una frase, le cambia, le accende e le spegne, le cancella, le fa girare subito e legge la cronologia. Non serve la tua conferma: un’attività non invia né cambia nulla, propone soltanto.',
        'The Orchestrator manages them for you: it lists them, creates new ones from a sentence, changes them, turns them on and off, deletes them, runs them at once and reads the history. No confirmation of yours is needed: an activity sends and changes nothing, it only proposes.'),
      // src/shared/activities.ts nextRunAt
      b('I giri partono solo con l’app aperta; una pausa generale ferma tutto il timer (l’esecuzione a mano resta possibile). Gmail si legge dal connettore Gmail collegato all’app; senza, il giro mostra «connettore Gmail non collegato».',
        'Runs happen only while the app is open; a global pause stops the whole timer (a manual run still works). Gmail is read through the Gmail connector linked to the app; without it the run shows "Gmail connector not linked".'),
    ],
    analogy: b('Come un portiere che controlla la posta a orari fissi e ti bussa alla porta solo se arriva qualcosa che ti riguarda.',
      'Like a doorman who checks the post at fixed times and knocks on your door only if something that concerns you arrives.'),
    tech: [
      tech(DATA, 'Attività, filtro, cursore e giri: forme e regole pure in shared/activities.ts; IPC activities:state, activities:save, activities:enable, activities:remove, activities:pause, activities:run, activities:history e l’evento activities:changed.',
        'Activities, filter, cursor and runs: shapes and pure rules in shared/activities.ts; IPC activities:state, activities:save, activities:enable, activities:remove, activities:pause, activities:run, activities:history and the event activities:changed.'),
      tech(LIMITS, 'Al massimo 30 attività, ogni 5-720 minuti, tetto 1-100 al giorno, 15 elementi da 300 caratteri per passaggio, 20 giri di cronologia.',
        'At most 30 activities, every 5-720 minutes, cap 1-100 per day, 15 items of 300 characters per pass, 20 runs of history.'),
      tech(TOOLS, 'app_activity sull’endpoint dell’Orchestrator (list, create, update, enable, disable, delete, run, history, pause).', 'app_activity on the Orchestrator’s endpoint (list, create, update, enable, disable, delete, run, history, pause).'),
    ],
    sources: ['src/shared/activities.ts', 'src/main/appctl/activities.ts', 'docs/adr/0374-scheduled-activities.md'],
  },
  {
    id: 'brain-map',
    title: b('Collegamenti e mappa 3D', 'Links and the 3D map'),
    summary: b('Chi usa cosa nel tuo brain: agenti, skill, regole, memoria e note, anche in 3D.',
      'Who uses what in your brain: agents, skills, rules, memory and notes, also in 3D.'),
    points: [
      // src/renderer/components/brain-model/LinksPage.tsx LinksPage
      b('La pagina Collegamenti (G L) ha due viste: «Agenti e skill» e «Note del brain». I progetti e i lavori non sono più qui: stanno nei Piani.',
        'The Links page (G L) has two views: "Agents and skills" and "Brain notes". Projects and jobs are not here any more: they are in Plans.'),
      // src/renderer/lib/brain-model-view.ts linkGraph; src/renderer/dashboard/BrainNotesMap.tsx BrainNotesMap
      b('«Agenti e skill» disegna ogni agente con le sue skill, le regole che riceve e la sua memoria; un clic apre l’ispettore, che porta alla pagina dell’agente, alla skill o al file.',
        '"Agents and skills" draws every agent with its skills, the rules it receives and its memory; a click opens the inspector, which leads to the agent’s page, the skill or the file.'),
      b('«Note del brain» mostra note, aree, agenti e strumenti del brain con i loro collegamenti, con ricerca, ispettore e i controlli del brain; «Esplora in 3D» le apre nella mappa 3D.',
        '"Brain notes" shows the brain’s notes, areas, agents and tools with their links, with search, an inspector and the brain checks; "Explore in 3D" opens them in the 3D map.'),
      // src/renderer/brain/map/BrainMap.tsx BrainMapView; src/renderer/brain/lib/live.ts liveGraph; src/renderer/brain/map/engine.ts webglAvailable
      b('La mappa 3D ha la sua voce nel menu, tra Log e Scacchi: la fai girare, si accende dove le chat lavorano adesso (una chat attiva, un file del brain letto o scritto, uno strumento, una scheda del browser) e i collegamenti pulsano finché il lavoro è in corso. Contano solo i file dentro la cartella del brain: una chat che legge un repository di codice accende sé stessa, non la mappa. Senza WebGL la mappa 3D dice che non può disegnare.',
        'The 3D map has its own menu entry, between Log and Chess: you spin it, it lights up where the chats are working now (an active chat, a brain file read or written, a tool, a browser tab) and the links pulse while the work is in progress. Only files inside the brain folder count: a chat reading a code repository lights itself, not the map. Without WebGL the 3D map says it cannot draw.'),
    ],
    analogy: b('Come la cartina della metropolitana con i treni in tempo reale: vedi le linee e dove si sta muovendo qualcosa adesso.',
      'Like a metro map with live trains: you see the lines and where something is moving right now.'),
    tech: [
      tech(DATA, 'Grafo agenti → skill → regole → memoria da lib/brain-model-view.ts linkGraph; note da /api/map; livello dal vivo da brain/lib/live.ts liveGraph (chat, strumenti, schede), disegnato da brain/map/engine.ts.',
        'Agents → skills → rules → memory graph from lib/brain-model-view.ts linkGraph; notes from /api/map; live layer from brain/lib/live.ts liveGraph (chats, tools, tabs), drawn by brain/map/engine.ts.'),
    ],
    sources: ['src/renderer/components/brain-model/LinksPage.tsx', 'src/renderer/lib/brain-model-view.ts', 'src/renderer/dashboard/BrainNotesMap.tsx', 'src/renderer/brain/map/BrainMap.tsx', 'src/renderer/brain/map/engine.ts', 'src/renderer/brain/lib/live.ts'],
  },
  {
    id: 'daily-opening',
    title: b('Scheda apertura giornaliera (scadenze)', 'Daily opening card (due items)'),
    summary: b('Una volta al giorno, all’apertura dell’app o dell’Orchestrator, mostra in alto le voci in scadenza da un file del tuo brain, senza chiamare nessun modello.',
      'Once a day, when you open the app or the Orchestrator, it shows due items from a file in your brain at the top of the column, with no model call.'),
    points: [
      // src/main/daily-opening/service.ts readBrainConfig
      b('Si attiva indicando il percorso relativo del file e la finestra in giorni dentro brain.json alla voce dailyOpening.',
        'You turn it on by setting the file’s relative path and the lookahead window in days under dailyOpening in brain.json.'),
      // src/shared/daily-opening.ts parseDailyOpeningLines
      b('Legge solo righe con data ISO (come - AAAA-MM-GG …) scadute, di oggi o entro i giorni scelti; salta le righe senza data, i blocchi di codice e le caselle già spuntate.',
        'It reads only ISO-dated lines (such as - YYYY-MM-DD …) that are overdue, due today, or within the chosen days; it skips undated lines, code blocks and checked boxes.'),
      // src/main/daily-opening/service.ts handle (no watcher, no model)
      b('È una semplice lettura locale del file su richiesta: nessun osservatore in background e nessun consumo di token.',
        'It is a plain local file read on demand: no background watcher and zero token spend.'),
      // src/renderer/components/DailyOpeningCard.tsx
      b('Un clic su una voce apre il file del brain nel visore alla riga esatta; con «Ok» o Esc la scheda resta nascosta fino al giorno dopo.',
        'Clicking an item opens the brain file in the viewer at its exact line; with "Ok" or Esc the card stays hidden until the next day.'),
    ],
    analogy: b('Come un biglietto sul monitor alla prima apertura del mattino: ti ricorda solo ciò che scade adesso e poi si toglie fino a domani.',
      'Like a sticky note on your monitor at the first morning open: it reminds you only of what is due now and steps aside until tomorrow.'),
    tech: [
      tech(DATA, 'brain.json dailyOpening { file, days? } (days 0–365, predefinito 7); canale IPC brain:dailyOpening (open | get | dismiss).',
        'brain.json dailyOpening { file, days? } (days 0–365, default 7); IPC channel brain:dailyOpening (open | get | dismiss).'),
      tech(FILES, 'Il file configurato viene confinato dentro la cartella del brain (niente link simbolici o risalite, max 2 MB); lo stato giornaliero di chiusura vive in userData/daily-opening.json.',
        'The configured file is confined inside the brain folder (no symlinks or traversal, max 2 MB); the daily dismissal state lives in userData/daily-opening.json.'),
      tech(LIMITS, 'Al massimo 12 righe mostrate nella scheda (con conteggio delle altre voci); disattivata nelle suite di test salvo SB_DAILY_OPENING=1.',
        'At most 12 rows shown on the card (with a count of remaining items); disabled in test suites unless SB_DAILY_OPENING=1.'),
    ],
    sources: ['src/shared/daily-opening.ts', 'src/main/daily-opening/service.ts', 'src/renderer/store/daily-opening.ts', 'src/renderer/components/DailyOpeningCard.tsx', 'docs/adr/0386-daily-opening-card.md'],
  },
];

export const textOf = (t: Bi, lang: GuideLang): string => t[lang === 'it' ? 'it' : 'en'];

/** The card as plain text for a chat: title, summary, numbered points, analogy, technical part, target, sources. */
export function cardText(card: ConceptCard, lang: GuideLang): string {
  const L = (t: Bi) => textOf(t, lang);
  const h = (it: string, en: string) => (lang === 'it' ? it : en);
  const lines = [
    `# ${L(card.title)}`,
    L(card.summary),
    '',
    h('Come funziona:', 'How it works:'),
    ...card.points.map((p, i) => `${i + 1}. ${L(p)}`),
    '',
    `${h('Analogia', 'Analogy')}: ${L(card.analogy)}`,
    '',
    h('Dettagli tecnici:', 'Technical details:'),
    ...card.tech.map(x => `- ${L(x.label)}: ${L(x.text)}`),
  ];
  if (card.coming?.length) lines.push('', h('In arrivo (non ancora su main):', 'Coming (not on main yet):'), ...card.coming.map(x => `- PR #${x.pr}: ${L(x.text)}`));
  if (card.target?.length) lines.push('', h('Obiettivo, non ancora così oggi:', 'Target, not today’s behaviour:'), ...card.target.map(x => `- ${L(x)}`));
  lines.push('', `${h('Fonti nel codice', 'Sources in the code')}: ${card.sources.join(', ')}`);
  return lines.join('\n');
}
