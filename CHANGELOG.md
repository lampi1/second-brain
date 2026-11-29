# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com)
and the project uses [Semantic Versioning](https://semver.org) once it reaches 1.0.

## [Unreleased]

### Added
- A plan passes from one Strategist to another when the user asks the Orchestrator (`plans` handoff, ADR 0372): the old
  chat stops and moves nothing, every step keeps its state and proof, the new one may widen it and proposes again. Changes
  made to a live plan reach its Strategist with its next message; a finished plan given new steps opens again.
- `node scripts/bench-ui.mjs` (issue #491): with 20 chats working on the Grindhouse it measures the renderer's frames
  (p50, p95, max, missed 60 Hz frames, long tasks) and how long a chat takes to open from a click on its strip. In the
  Linux container: frames p50 16.7 ms, max 16.8 ms, 0 missed, 0 long tasks; chat open p50 14 ms, max 20 ms.
- The app gives each message to the Orchestrator its topic (ADR 0369): rules first (his tag, «Rispondi», a named chat,
  plan or folder, key words, the open question a short reply answers), the lightest model only when unsure and never
  holding the turn; chats, results and replies carry their topic; the topic chip moves a message to another topic. On ACP
  engines the Orchestrator starts a fresh session with a zero-token brief of the topic when its context grows past
  60k (30k on a sure topic switch): about half the input tokens of an Antigravity day in the fixture.
- Agent communication after the 26 Nov update (ADR 0371, #492): his own message counts as the ask for a role card even
  when it landed late or mail came after it, never for a change that widens what agents may do; each chat's required
  app tools are always in its prompt, their descriptions list required fields and limits, and near-copies of a
  criterion, long evidence and hand-written JSON no longer fail a call; no `agent_report` while a plan waits for
  approval; what he asked the Orchestrator about is told in one line when it is done; a chat compacted 3 times goes on
  in a fresh one; reports over 4000 and contracts over 5000 characters are sent back with «put the detail in a file»;
  «Aggiorna» waits for the chats at work (up to 20 minutes, then asks, and still goes by itself when they end); night
  mode no longer parks a command his rules let through (a slow read finishes off the main thread).
- `brain_edit` (ADR 0370): the Orchestrator makes a small edit to a `.md`/`.txt` file of the brain (at most 3 files, 40
  lines) in one step, with one compact line in the chat and «Annulla» for 24 h; settings, permissions, hooks and agent
  definitions stay out of it.
- Plans (page «Piani», ADR 0363): one concept replaces the project maps and the work maps. A plan has its goal, why, project,
  steps with their true state and proof, the percentage done, the steps that run together side by side, doubts and decisions,
  chats and versions; closing a plan or losing a chat never changes a step; every save is a version and changes only what it
  names; delete goes to the trash with a one-click restore; «Riprendi» never opens a second Strategist. One tool, `plans`,
  for the Orchestrator and the Strategists. The old maps become plans at the first start, with a backup and fingerprints.
  The 3D brain map keeps its own menu entry; «Collegamenti» holds the links and notes.
- One order of the engines for every role (Settings → Engines), a threshold per engine, an explicit exception per role, the
  engine in error passed over, a clear warning when every plan is spent, the reason on every chat. A configuration change
  the app does not apply stays «da applicare» on its own panel; a yes that names the change counts whatever news lands
  after it (ADR 0361).
- Whoever opens a chat chooses its folder and works in it: a copy (isolated worktree) only when asked, uncommitted changes
  and another writer told and never touched, reuse and «Riprendi» in another folder in a linked chat (ADR 0362).
- Engine limits follow the real data: a chat starts on the first model of the card that really has credit, read from
  the usage of each engine, provider and account. A limit error opens a 5-minute pause, not a day; a clean turn or a
  fresh reading under 98% ends it. A skipped model is said in the chat and in the answers («saltato: 5h al 100%, torna
  alle 22:40»); the limits panel shows why an engine is stopped, until when, and «Riprova ora». A chat stopped by the
  limit goes on by itself on the first model with room of the same level, on any engine, from where it was (ADR 0354).
- Any engine reaches any engine: the Orchestrator and the Strategist assign, write to and reopen a chat on any engine
  that is on and allowed, active, stopped or closed by itself. A changed role card never stops the work: the chat takes
  the card's tools (never more than its parent's), and when its engine cannot run the app moves the work to a new
  linked chat by itself. Chats you closed with ✕ stay closed (ADR 0352).
- A role chat whose model runs out of credits waits instead of failing: its step stays under way, the chat and the map
  say «crediti finiti: cambia il modello nella scheda del ruolo», and it goes on by itself from where it was when you
  change that card (on another engine, in a new chat of the same role). The app never moves to another model or preset
  by itself (#462, ADR 0346).
- A Strategist opens its children in any folder, also of another repository: a plan that spans several projects stays
  one tree, each child reports to it and a writing child gets its worktree in the repository of its folder. Permissions
  still only go down (#460, ADR 0345).
- A map for every job: each Strategist job, or idea, has its own, created by the app and kept through restarts. The plan
  is that map: a box per step with role and preset (never a model: the card's model is read when the step starts,
  ADR 0346), parallel steps side by side, «Approva e parti» and «Approva,
  parti dopo» on it; the stacked lists of steps on the strip, the questions' card and the project map are gone. Started
  steps of a plan being changed go on, new ones wait for the yes (ADR 0342, 0343).
- Mappa opens on «Lavori»: every job by status, what waits for you on top, the finished apart; search, project filter,
  order, a link to the chat that owns it. A job can stay planned and start later (ADR 0343).
- A work map says its live status on its row and its boxes: who works, who waits for whom, what failed or was lost, since
  when nobody confirms it, why it stopped; a job whose chat died by itself is told to the Orchestrator (ADR 0342).
- A worker's question goes up one level at a time: its Strategist, the Orchestrator, then the user; a level that does not
  answer in 10 minutes is skipped. Permissions, commands and plans are never held. The worker's chat and the job's map
  say who answered and why; a held question reads as waiting for its holder, never for the user (ADR 0344).
- A plan lists its doubts and what closed each (the user's answer, the code, the brain, a declared choice). One open doubt
  blocks the approval on every path; the minimum of three questions is gone (ADR 0344).
- Project maps follow their chats: a chat linked to a piece (the Orchestrator links it when it starts it, or the chat
  says what it works on) turns it "in lavorazione" when it starts, "bloccato" with "Tu" while it waits for the user's
  answer, and "fatto" when it reports it has finished, with zero tokens. A box with pieces inside says what they say
  (all done = done, one under way = under way, one blocked = blocked), and a finished phase or step reads "fatto",
  not "funziona" (ADR 0330, #456).
- Project maps tell how far the project is: the header shows a percentage, and the side panel opens with the progress:
  steps done, the phase under way, what is being done and by whom, what waits for you, what is blocked, what comes
  next, and a bar for every phase; each phase wears its count on its box. A plan drawn on a map is a card in the side
  panel, with its percentage and one row per step (a click tells the step in full). Reading a map as text ends with
  the same count (ADR 0326).
- Routines: a package can run a work item again. `trigger.retriggerTags` lists tags a person adds: `routine watch`
  starts an item it already handled again, once per tag, when its last run is over; the new run takes the tag off the
  work item and logs it. `routine.entries` name where a run starts by the work item's tags (`startStep`), for `watch`
  and `run` (`--entry`); the steps get the entry's name and the folder of the previous run. Packages without the two
  options run as before (ADR 0324).
- Routines: a browser step can see the login page. `relogin: false` on `navigate`, `history`, `click`, `press` or
  `click_at` makes that call never sign in: a page that lands on a login page is left there and the reply says so
  (a sign-out in one tab, a reload in another). The next navigation or action without it signs in again (ADR 0321,
  #434).
- The routine runtime of the branch `feat/routine-park` is on main: parked runs that resume on an @AI answer, test
  deployment leases, DevOps field, state and tag writes, the browser's 23 tools (history, tabs, eval, console,
  network…).
- Project maps told as a sequence: a project can be drawn as phases, one after the other, with the steps inside each
  phase one after the other, in the order they were saved; every box wears its number, a plain arrow leads to the next
  (never «da capire»), and two steps sit side by side only when the map says they go together. A box's panel also
  tells its proofs and links and lists its steps, each opened by a click; sections with nothing to say are gone. The
  panel is wider, is dragged by its left edge and remembers its width. Maps drawn before look as before (ADR 0322,
  #443).
- The maintenance can fix one line of a file every job loads (AGENTS.md, me.md…): the card shows the exact line before
  and after, it goes into the candidate brain with the other brain changes and one «Annulla» puts the old line back.
  Never a line about safety, permissions, settings, hooks, production or secrets, and never past the budget of the
  always-loaded files (ADR 0320, #435).
- Memoria › Artifact: every report, analysis, document, picture, table, recording or other file the chats produce,
  indexed where it is (a chat's link, the brain's reviews/tmp/evidence, a chat's evidence folder, once the past chats).
  Search, filters, cards with a picture, versions of the same report as one artifact, a gone file kept as missing; a
  click opens it in the viewer with its source chat, versions and related ones, or with the system's app (ADR 0319).
- A sign-in page on a new host of a test environment: `fill_credential` asks the user on the tab «Collegare <host>
  all'account <user>?» (account and hosts, never the password); his Sì adds the site to the entry's `loginUrl` and the
  agent signs in by itself, his No is the old refusal. Only his click on the tab answers it (ADR 0317, #429).
- The project maps go deeper: a part can hold parts of its own, down to four levels, entered like a system. A box's
  panel tells the rules it applies, what it keeps and where, how big it is (files and lines, counted without tokens),
  why it is made this way and its key files, each opening in the viewer. «Percorsi» tell a question about the project
  stop by stop on the boxes; «Chiedi un percorso» has a Scout answer a new one (ADR 0316).
- The file viewer finds a relative path from a chat in the other folders the app knows (the chats it started, the
  projects, the other chats), so a file of an agent's project opens from the Orchestrator's message. Code reads as in
  an editor: a coding font, its own colours for functions, types, parameters and properties, and indent guides
  (ADR 0316).
- A bench shows every helper, the ones at work first, in a row that scrolls sideways; the name tag never gets cut
  at an edge. The limit on the foot reads «Max 5 insieme» while it matters and says under the pointer what it means
  (ADR 0353, first numbered 0314).
- Every pull request and every push to `main` is checked on Windows, Linux and macOS: typecheck, lint, every unit
  test, the publish guard, the built app started once in its frozen demo (`scripts/boot-smoke.mjs`) and the stable
  copy started with a new profile (`npm run test:stable`). The e2e suite is started by hand. `npm run check --
  --no-e2e` runs the checks without a display locally (ADR 0314).
- The benches and the role cards stand in a workshop: one picture of planks, barrels, crates and a window on the
  sunset, never tiled, so no brick is cut at the edges. Every person stays fully visible, at rest too; the role cards'
  stages line up. The README shows plan approval on the project map and a chess game with the opponent talking
  (ADR 0313).
- The Grindhouse benches are all one height: what grew a bench (a plan, its children's rows, a queue, an error, the
  engine's sub-agents) is one line at its foot. Every chat under a bench stands at it, grandchildren too, and under the
  pointer a helper shows a name tag that opens its chat (a click on the person stays a pat). A torch on the bench's
  stone wall burns while the chat works; a resting person is fainter; a stop shorter than 0.7 s no longer flashes
  «Ti aspetta». The people speak only in chess and on the role cards; the blinking spark is gone. The role cards show
  the person and the name, and the vice comes back at once. The Agents page no longer re-measures the whole page at
  every frame of the people. The README shows the six vices (ADR 0312).
- The Grindhouse is a workshop: one square bench per chat with its person at work, stop and ✕ always in sight; the
  chats a chat delegated stand at its bench as helpers with one row each, and an open chat shows its team as tabs.
  The scenes have no computers (an hourglass, a carrier pigeon, a brass balance; the Artisan hammers), and at rest
  each role now and then has its vice, also on the front of its card. Three radii (4/6/8 px) across the app, the
  plan's progress as dots, a plain permission answered on its row (ADR 0311).
- Sign-in by name in the app's browser: an agent names a test account of the brain's credentials file
  (`fill_credential`) and the app types user name and password into the sign-in form itself; the agent never reads
  the password. Only on the entry's own site (`url`, or `loginUrl` for a sign-in page on another host), only into a
  password field, never an entry that looks like production (#386, ADR 0310).
- Project maps: they open full screen when the user opens them; a click on a box or on an arrow's label tells it in
  full at the side («Come funziona», what goes in and out); the step of a plan under way says when it starts, who does
  it and how far it is; «Aggiorna» asks the Orchestrator for a redraw with the details (`details` on elements and
  links, `element` on `project_map_read`) (ADR 0307).
- Project maps: the box somebody works on right now pulses quietly, a plan shows its steps in order with the
  parallel ones together (`par` on a step of `plan_propose`), entering a system zooms into it, and the projects are a
  list at the side in place of the menu (ADR 0302).
- «Scacchi»: chess against the six agents, each with its own strength (Scout ~600 to the Orchestrator at 2200+,
  full-strength Stockfish), its little person thinking and its lines about what happens on the board (fixed text, zero
  tokens); the history of wins, the fastest ones and the win streak against each agent; premoves. Stockfish runs as
  a separate program only during a game (ADR 0304).
- Quote what is on screen: select a text anywhere in the app and right-click on it; it goes, as quote lines, in the
  prompt field of its chat, or in the Orchestrator's, not sent (ADR 0300).
- «Fast» beside «Plan» in the Orchestrator's input: it answers itself, at once and in a few lines, never delegates (the
  app refuses a new chat or a task in that turn) and says in one line when the question needs real work (ADR 0296).
- One task on the model the user names: `app_create_chat` takes `userModel` {engine?, model, effort?} for that chat
  only, the role's card stays as it is; `agent_catalog` with `models: true` lists each engine's models (ADR 0296).
- The «Giornale» goes by editions: any subject with its own sources, sections and key words, a front page of a few
  stories (7 by default), «Meno così», a source tried before it is added; the Orchestrator creates editions and adds
  or removes sources by itself (`app_news`, `app_news_edition`, `app_news_source`, `app_news_refresh`; ADR 0280).
- Impara «News»: an AI newspaper from 28 chosen sources (merged, ranked, one AI summary pass with its token cost), in
  three columns beside a «Pull Request» tab with the same layout; sources editable in the app (ADR 0265).
- Episodic memory: a role starts with up to 2 short examples of its own verified past successes on similar tasks in
  the same repository, listed in the run's Contesto (ADR 0236).
- Memoria → Statistiche «Quanto ritrova la memoria»: how often the right fact is among those a role gets at launch,
  by words only (today) and by words + meaning (local e5); zero tokens, read-only (ADR 0235).
- A freeze of the window records a CPU profile of the main process by itself (`<logs>/profiles`, at most 3 per run;
  `node scripts/profile-top.mjs` lists what ran; `SB_PROFILE_ON_STALL=0` turns it off).
- OpenCode as an engine (`opencode acp`, off until turned on in Settings → Motori): any provider set up in
  OpenCode, OpenRouter included; the chat's model and plan mode go through OpenCode's session options (ADR 0216).

### Changed
- Memory › Artifacts holds only what you asked to have (a report, an analysis, a document, a plan): the agent that
  writes it declares it with the new `artifact_save` tool, and nothing is collected from folders or chats any more
  (no screenshots, logs or working files). It is one list, newest first, without type chips, filters or the star; ✕
  takes a card off the list, never off the disk. Every artifact opens in the app: Word, Excel and PowerPoint as text
  and tables, GIFs as pictures. From the old list stay what you starred and the HTML, PDF and Office documents a chat
  had reported. The viewer's «Schermo intero» (F11) now takes the whole screen: the window goes full screen and the
  file fills it; Esc leaves it (ADR 0328).
- Questions: one question, one row, one answer. An answer you type is your answer and the chat is told so: if you
  ask something («in che senso?», «perché?»), it replies in plain words first and only then may the same question
  come back; a re-ask without that reply never becomes a row. The Orchestrator explains a work chat's question itself
  and never asks it again as its own. The open card says
  each thing once, in reading order (question, why, the two roads, then the details), scrolls as one page, and a
  brief no longer needs «Cosa ho fatto» (ADR 0327).
- Memory › Artifacts is lighter: it shows the newest twenty and «Mostra altri» loads twenty more, the card pictures
  are smaller, and a daily cleanup takes out pictures older than 30 days that were not kept with the card's star (the
  app's own screenshots in `<userData>/evidence` are deleted; pictures in the brain or a project stay on disk and are
  only no longer shown). Opening the tab no longer freezes the app with months of screenshots (ADR 0323).
- One review chat per piece of work: once a Sentinel or a Judge reported on a work, a second review chat for it is
  refused and names the first; after a fix that same chat reviews only what changed (`app_assign_task`,
  `agent_assign_task`). `freshReview` opens a fresh one when the user asks or a part is not covered (#387, ADR 0309).
- The people of the roles are adults: taller bodies with a build of their own, real faces (a jaw, brows, a nose,
  beards) and adult characters. The Orchestrator is an old wizard with a long white beard and a wand, the Strategist
  a cold chess master, the Scout a weathered tracker, the Artisan a bare-chested blacksmith with a cigar, the
  Sentinel a guard in dark plate and a closed helm with red eyes, the Herald a stout town crier; a chat without a role
  is a tired senior developer. The role icons change with them, and every line they say (Grindhouse and chess) is
  rewritten in these characters in Italian, English and German (ADR 0306).
- No permission question outside your brain's rules, on every engine: the app's own guard on settings and hooks is
  gone (it asked for ordinary commands such as `mkdir "$(pwd)/out"`, `gh pr create --body "$(cat …)"`, and for any
  file under `.claude`, `.cursor`, `.vscode` or `.git`). What still reaches you: what a rule of your
  `permissions.json` holds, what a role you limited asks, a plan to approve, and a change of `permissions.json`
  itself. Codex, Cursor and OpenCode now send the app the whole request too, so a long one is no longer yours to
  answer only because it was shortened for the screen (ADR 0294).
- Grindhouse: every strip and every delegated row says the model and the effort the chat runs with, before its time
  and cost («Opus 5.5 · high»).
- Grindhouse: a working chat says «In attività» on its strip and on a delegated row, as the rows of its commands and
  sub-agents already did. The «ripresa dopo il riavvio» chip is gone from the strips.
- The little people show the work at hand: besides the role's own trade, six new scenes for every role, picked by
  the tool the chat is really using: it reads a book, slams the enter key of a terminal, tries the tests with a test
  tube and a checklist, searches the pages with a lens, spins the world on a finger for the web, throws a paper plane
  when it hands the work to another agent. While its chat works a person now speaks nearly all the time, each line
  staying six seconds, about that same kind of work; up to three people speak at once, and not the line another one is saying when there
  is another. After a
  whack the bubble comes once the stick is gone, and stands further right (ADR 0305).
- New lines every day: once a day the lightest model of an engine you turned on writes new lines for every role and
  moment, with a theme of the day of its own (three small calls, no tools). Each one is checked before it is said
  (a few plain words, no markup or link), they stay a week beside the fixed ones, and the setting `quipsDaily` turns
  them off (ADR 0305).
- The little people speak: two words of nonsense in a small bubble that goes away by itself, each role in its own
  character (a pompous conductor, a paranoid guard, a gruff craftsman…), at every click and now and then by
  themselves on the Grindhouse strips, where the line is about what the chat is really doing: the file it reads or
  edits, the command it runs, the tests, the wait for you, the error. No tokens: fixed lines picked by the state and
  the tool. One set for the whole app, in Italian, English and German (ADR 0303).
- The little people react to a click: an open-handed pat on the head with the left button, a whack of the stick with
  the right one; they are a little bigger on the Grindhouse strips. On a strip the click is also a tiny nudge on that job in the role's performance: a twentieth of a verdict of
  yours, once per job, all of a role's together half a verdict at most, never XP (ADR 0297).
- Grindhouse: each role is a little animated person, free on the strip, who plays its own scene while the chat
  works (the Artisan gives three hammer blows, the Scout walks and brings its lens to the eye) and changes with the
  state; it replaces the portrait and the state dot, and the spark on the Orchestrator's «thinking» line;
  root strips are a little taller; the front of a role card shows it at work too (ADR 0295).
- Grindhouse: a delegated chat is one row like its parent (its steps and result open with a click); the role's
  character is back on every strip, with the state dot on its corner (ADR 0293).
- Grindhouse strips: a state dot in front, time and cost so far next to the estimate always on the row, rows edge
  to edge with a hairline; the open window's details (model, full estimate, links) open from the ⓘ (ADR 0292).
- A Claude chat with no mode of its own starts in «default», so the app answers its permission requests (they pass
  unless a rule of your brain or a role's limit holds them) instead of Claude Code's
  own default mode: with «auto» as that default, its classifier refused the agents before the app was asked. A mode
  you pick on the chat still wins, and «Solo piano» as your Claude Code default stays. For Claude the app decides on
  the whole request, not on the copy shortened for the screen, and your rules read up to 100,000 characters of it
  (20,000 before: under a rule on all tools a 10 KB file asked for your yes); a request your rules would take too
  long to read asks you within about half a second instead of holding the app (ADR 0290).
- Maintenance: app-bug cards follow your own answers (turn down the last five issue cards, or approve only one, and
  the maintenance makes none for three months); an agent's report notes one lesson, not three, and a lesson tied to
  one case is left out instead of refusing the report (ADR 0288).
- `agent_report`: an output over 12,000 characters is cut with «…» and a warning, no longer refused (ADR 0289).
- The first-run setup is three moments in one window instead of six steps: language and name, your AI (found on the
  computer by itself, OpenCode included), then the first real request to the Orchestrator typed inside the setup.
  Tools, folders and goals are no longer asked: the Orchestrator proposes them when needed (ADR 0279).
- Grindhouse: a strip is one line (agent, what it is doing, state); an agent's chat and browser are one window with
  three views (Chat, Affiancati, Browser) and a line to drag between them; full screen (F11 or Ctrl+Shift+F) covers the
  whole app for chats and browsers, with the Orchestrator beside it on Ctrl+R. The top bar keeps the controls of every
  minute and moves the rest under the gear; the Orchestrator's questions and the role cards lost their boxes and
  marks (ADR 0287).
- README rewritten around the two things the app is (multi-harness orchestration, a brain of skills and memory), with
  a plain quick start; `SECURITY.md` added; the ADR index lists the decisions in force first and every replaced or
  amended record names the record that changed it.
- A fresh brain's safety text names the same three things the app holds for your yes (database writes, production
  releases, cloud writes; a message to a person waits too). It no longer forbids reading production or using a
  credential, which contradicted a brain's own rules (ADR 0275).
- The agent runs kept whole more than double (16 MB in app.db): about two weeks at a hundred runs a day, a month at
  fifty. Saving them while agents work takes a tenth of the time: only the runs at work are looked at, the others
  every 15 s (ADR 0283).
- A run's stored goal no longer begins with the app's label line («[Messaggio di un agente…»): recap, estimates and
  examples read the request itself. A run closed before it finished says why (closed by you, closed by an agent,
  archived, replaced by a new task, closed with its parent, no report); a parent reads it in `agent_children` for a child still among its closed chats. The tool `agent_child_feedback`, never used, is removed (ADR 0286).
- An estimate rests on the past jobs of the same role on the same model, then the same role, then the same kind of
  work (on real data the kind added nothing to the role). A job that reports only tokens counts at list price, so
  a role on Codex or OpenCode has a cost estimate too (ADR 0285).
- A change of model, effort or tier no longer makes a new role version: only the role's text and its skills do. The
  role's page shows a «Per modello» table (runs, performance, cost of one verified success, working time); a run that
  reports only tokens is priced at list price and marked «stima» (ADR 0284).
- A delegation from the brain folder is no longer refused for pending edits to now.md, ai-errors.md or ai-wins.md,
  the notes the app and the brain rules keep writing (#324).
- The model-list probe's expected refusal is logged as info, not as an engine error (#328); a role set to a model the
  engine does not know is refused with the known ids, so an agent picks one instead of retrying (#327).
- Recordings transcribe faster: close sentences of the same speaker go to Whisper as one piece of up to 19 s,
  instead of each sentence padded with 10 s of silence (ADR 0215).
- Voice: Parakeet TDT v3 as a faster transcription choice beside Whisper, a voice speed setting, a two-voice podcast
  that downloads its second voice on request and keeps playing when its view closes, more English words read right
  (ADR 0214).
- Impara has «Esercitati» (exercises to solve, each corrected) and «Interrogazione a voce» (five questions read
  aloud, answered by speaking, then a mark out of 10) at the top of the Studio (ADR 0213).
- The personal Browser page is gone (owner: «inutile»; ADR 0212). Its password vault stays for the agents' sign-ins.
- Agent cards pick model, effort and context window on their back; efforts use the model's real names (low, medium,
  high, xhigh, max) and a run gets the level the model really takes (ADR 0211). Script cards no longer spill text;
  Andamento sits under Brain; the review switch says when it really runs; no Battito in the Log; a result row has
  summarize and open-agent icons; an Esegui request takes free text instead of running it.
- Impara v3 and a leaner app (ADR 0201-0210): Battito, Confronto modelli, cloud agents, the judge audit, AI typing
  suggestions, the Orchestrator's «Veloce» lane and the model-routing classifier are gone (every agent uses its card's
  model); Costi, Qualità, Apprendimento and Classificatori (removed since, ADR 0291) are tabs of one «Andamento» page with a local usage counter;
  agent reviews are sampled and run as one hidden nightly batch; Impara has one multiline field with files, new quiz
  kinds, an honest score, a Studio, sequence/state/timeline/mind-map/code/formula/chart visuals, a quality gate and
  file-driven web research through filtered public queries; Settings redesigned with search and instant save; MCP
  servers from one paste, those the Orchestrator adds wait for the user's «Attiva»; README, Guide and app_guide are
  checked against the code; the Strategist asks at least three questions; reactions fit the message; Flash's «Fanne un
  lavoro» writes a real brief; the file viewer copies any file; one focus ring everywhere.
- Solid app and effective maintenance (ADR 0192-0200): logs carry a run and step id, interface errors are logged and a
  page that fails shows «Ricarica la pagina» instead of emptying the app, a 90-day daily digest feeds Manutenzione;
  Proposte apply by themselves in a group after 11 yes in a row (never production, permissions, settings, hooks, scripts,
  external texts, issues, removals or reverts), with «Applicate da sole» and Annulla; maintenance changes go line by
  line, a zero-token brain lint, «riuscito se…» checked a week later, one candidate brain card with a diff per file, a
  role text proposed as a trial; the Guida marks stale cards, answers questions and draws diagrams from the code;
  Qualità counts the corrections you actually made; kind of work by examples (removed since, ADR 0291) and estimates with every judgment; agent
  runs in SQLite (userData/app.db); TypeScript 7 typecheck (~4 s); e2e read against known reds; AGENTS.md as a map;
  the four shared files split by area.
- Impara tutor and entry points (ADR 0190): «Domanda» opens a tutor beside the lesson that answers word by word in
  seconds from the verified facts (typed, spoken or by clicking the diagram), lets you try first unless you say «Dimmelo
  e basta», and turns what it explains into review cards; «Capiscila» on Task PRs and work items, «Spiegamelo» in
  Memoria, «Imparalo» in the Guide, and the Orchestrator's app_learn start a lesson from where you are.
- Impara review (ADR 0189): every lesson has a subject and leaves review cards (its checks, and cards written only
  from its verified facts: recall, choice, click on the diagram); «Ripassa ora» and each subject's «Quiz» bring them
  back with FSRS spacing, lessons mixed; each subject shows the estimated recall today.
- Impara researches before it teaches (ADR 0188): a web run that sees only the ask and a files run over the material,
  the brain and the app; a second model verifies each fact; at most two questions first; pieces cite the facts and
  «Fonti» lists every web page and PC file found. «Chi spiega» picks engine, model and effort. The board is animated
  sentence by sentence and the lesson opens full screen.
- Smooth at the end of the day (ADR 0187): closing, auto-closing or pruning a chat now ends the tools and connector
  processes it started; connectors and background brain tools run at below-normal priority; closed chats' transcripts
  leave the window's memory; long transcripts show their tail with «Mostra precedenti»; an «app health» line in the
  perf log every 10 minutes.
- Honest classifiers and statistics (ADR 0186): one taxonomy of work kinds, one success definition on the agent card,
  estimates only for new requests, no skill suggester or exploration, role versions only for text, skills, model or
  tier, Apprendimento counts the agents' lessons; dead metrics and orphan files removed.
- README back to a short, playful tour with 14 screenshots (`npm run shots` fixed and extended); the Guide gains
  cards for Flash, the Orchestrator's app knowledge, voice, call recordings, the personal Browser, notices and
  terminal routines.

### Removed
- Agent levels and the nightly review (ADR 0380): no level, XP or «Lv N» on the agent cards, no «Abilita controllo
  livello e performance» switch and no daily cap (settings `judging`, `judgingSince`, `judgingCapUsd` dropped from
  config.json), no hidden Sentinel run at night and no `npm run levels`. A run's verdict comes from the user, a
  review, a verified parent or its receipts (zero tokens, recorded again on every tick); the role page keeps the
  performance per model. The «Personalizzato» label on the cards is gone too.
- The user's job profile (ADR 0378): the «Il mio profilo di lavoro» picker (Dev, QA, PO, CTO) in Settings → Il mio
  spazio, the role in me.md (a new brain writes «Name. Language: …»; Settings → Il mio profilo, app_config and
  `install.mjs --role` have no role) and the old wizard's job questions kept in the setup draft.
- The project maps and the work maps, with app_project_map and project_map_* (the plans replace them).
- Project maps: the strip of a plan's steps over the drawing («insieme», the step cards, «Chiudi i passi»). The plan is
  told in the side panel; one line over the drawing stays only while a plan waits for «Approva e parti» (ADR 0326).
- Routines left the app: no Routine page, no `app_routine_*` tools for the Orchestrator, no scheduled requests
  (`app_schedule`). Nothing on disk is deleted: saved packages, run folders, `schedules.json` and the old routine
  chats in `chats.json` stay as they are, unread by the app. The terminal engine `packages/routine-runtime` stays for
  now (ADR 0325).
- The helpers at a bench no longer carry a coloured dot over their heads: their scene says what they do, the name
  tag says it in words (ADR 0315).
- «Flash», the read-only tab beside the Orchestrator, with its card, level, MCP role and brief: the Orchestrator's «Fast»
  mode does its job. Old Flash chats, its card, its MCP access and its log are dropped from the saved files (ADR 0296).
- The Classificatori section of Andamento → Qualità and the kind of work by examples: they decided nothing and, on
  real runs, the kind of work did not make the estimates better. The old «classificatori» link opens Qualità; the G K
  key is gone (ADR 0291).

### Fixed
- Faster app (ADR 0368): permissions allowed by auto-permit no longer fill the coordination journal (old rows are
  cleaned in the background), the work driver reads only open requests (42.7 ms → 0.3 ms per tick in the bench), a pre-turn
  checkpoint on a clean tree is one `git status` instead of seven git processes, each timer has its own stall label, Stop
  ends within 1 s on every engine and shows at once, and a message to the Orchestrator interrupts a turn started by app news.
- A connector that keeps failing (refused login, program that won't start, timeouts) is held back with a growing wait
  instead of being retried at every chat, and one feed card says what to do, with «Accedi» when it needs a login (ADR 0370).
- Strategist chats on Cursor with Gemini delegate again: that engine sends nested objects and lists as null, so a
  nested argument may come as its JSON text and a tool's error names what arrived as null and how to send it (ADR 0365).
- An answer written in the Orchestrator's field closes its question. With a question or a plan open in the
  Orchestrator's column, what you write in the field under it goes straight to who asks and the row leaves at once (a
  line over the field says to whom); before, the row closed only if the Orchestrator then chose to pass the words on.
  A request to explain still goes to the Orchestrator, and so does everything written with no card open (ADR 0329).
- An open question in the Orchestrator's column is as tall as what it says: a short one no longer takes the whole
  column with an empty panel under «Ci penso dopo» while the chat above is squeezed to a strip with its last card cut.
  A long one still takes everything but that strip, with the input in sight. The colour rule on the question's left
  runs whole down the open card (the answers' bar used to cover it).
- Memoria no longer hangs on a note with a very long line: the check that hides a web address with a user and a
  password in it read a 200 KB line of letters again from every letter (tens of seconds); it now reads it once and
  hides the same lines as before.
- Routines: a password written by `fill_secret` can no longer be read back (a Backspace in the field and the
  accessibility snapshot, or a "show password" toggle and a screenshot): the field stays a password field for every
  browser tool. And none is written beside code an `eval` may have left: after an `eval`, `fill_secret` asks for a
  reload of the only open tab first, and a login closes the other tabs and loads its page anew.
- A question sent back for its missing card now says what the card needs: title and summary, the allowed check
  statuses and one complete call to copy, so the agent's first card passes. A status written by habit («pass»,
  «failed», «warning»…) is read as the one it means (#440).
- Expected answers of a tool to an agent no longer show up as app warnings in Manutenzione: a chat that is busy
  (`app_assign_task`), a card without title or summary (`show_ui`), a report «done» with a criterion not met
  (`agent_report`) are refusals the agent corrects by itself (#436, #438, #439).
- A connector's server that refuses the access (a login that ended, a wrong token) is told on its card in
  Impostazioni → Connettori, once, and the agent is told only the user can fix it: no more one warning per chat (#437).
- A chat stops showing work as soon as its reply is complete: the working line («sta pensando…»), the person at
  work and «al lavoro» no longer stay for the seconds the engine takes to close the turn (the brain's Stop hooks run
  before Claude Code writes the result). The «Turno finito» line still comes with the real cost, and sooner: at a
  turn's end the app no longer starts a process for its rules hook, nor the inbox hook (the app delivers the chats'
  mail itself), nor a second copy of a template hook the chat's own brain folder already runs. The log's
  `timing: turn` line now says how long each turn's end and its Stop hooks took (ADR 0318).
- The phone (Remote Control): a work chat's Sì/No question and a command waiting for Esegui, the Orchestrator's own
  ones too, reach the user in the Orchestrator's own question panel with Sì and No buttons (a command written whole
  first); his tap there answers the chat or runs the command, as his «sì» typed did (#425).
- Esegui: «Non serve» on a card whose identical command runs, or ran within the hour, tells the chat it was a duplicate,
  not a refusal (the chat that dismissed it while it runs gets that run's result); a message the user writes to a chat
  while one of its commands still runs carries «[In corso] …» (#428).
- `agent_assign_task` takes `cwd` as optional (the child's folder, its worktree or the parent's), and a mismatch names
  the child's folder instead of a bare «Project mismatch» (#427).
- The app no longer stops for seconds at start on a big `app.db`: its page check runs in a worker thread, and pages it
  finds damaged move the file aside at the next start (#426).
- macOS and Linux: Cursor's chats are found (its database was looked for under `%APPDATA%` only); the brain's tools
  and `setup-pc.mjs` find the app's data folder; the brain's path values keep a POSIX path as it is; agents are told
  the real login shell (zsh, bash) instead of PowerShell, in the rules and in the outcome of Esegui; «Trovate sul PC»
  also looks in `Movies` (ADR 0314).
- Linux: the stable copy starts (its Electron binary lost the permission to run when the release was staged). macOS:
  a release can be staged (cookie encryption is switched on in the app's Electron Framework, where macOS keeps that
  switch, and the app is signed again); a staging that fails says why (ADR 0314).
- The checks on GitHub were red on every push to `main` for reasons unrelated to the code (an e2e run cancelled after
  an hour, a guard that read every branch of the repository, one unit test red on Windows only, one on macOS only,
  a stable-copy test that still expected the app to find a brain by itself, a Windows installer test whose longest
  path fitted or not with the length of the user name): each is fixed at its cause (ADR 0314).
- A user's MCP server whose program does not start is no longer started again for every chat: each chat gets the
  error at once for 10 minutes, its card in Connettori shows it, «Prova» tries it again at once, and the log warns
  once until it works again (#417).
- «ResizeObserver loop completed with undelivered notifications» is no longer logged as an interface error: the
  browser raises it with no exception behind it, nothing breaks (#418).
- `project_map_save` and `project_map_update` say their limits in their descriptions (evidence only inside the root,
  note at most 200 characters, `planned` for work not started, update changes only status, note and actor), so no
  agent learns them from a refusal (#420).
- A chat held by a step of the user's (a report's `userAction`: the VPN, a login, a try) no longer shows «Aspetta te:
  domanda» without any question: it shows «Aspetta te: passo», or «Aspetta Esegui» when the step is a command, and the
  wait is written once per row (#411).
- `relay_question` no longer asks from Telegram a command whose «sì» it would then drop: Telegram hides commands, so
  the relay is refused up front and the Orchestrator says where to approve it; a «sì» typed in Remote Control, where
  the command is read whole, runs it (#390).
- «Scacchi»: the piece in hand no longer has a dark line above it (a style of the Orchestrator's held questions
  reached it by its class name), and the board is lighter: a dragged piece moves without the board being drawn again,
  a long game no longer replays itself at every move, the marks of the squares appear at once (ADR 0304).
- The project maps button is back on the Orchestrator's head, beside the top bar's one (ADR 0301).
- A question asked before any Orchestrator exists has its row in the Orchestrator's column (it had no place to be
  answered); `agent_delegate` no longer refuses a part that names `balanced`; the app-owned tools name their own commands in the app's copy, not in the brain folder («Cannot find
  module …/ops/tools/mem.mjs»), and the maintenance's app ideas reach «Idee» on a fresh brain (ADR 0289).
- A chat's first turn records the files it changed: before, six runs in ten ended as «files unknown» and could not
  count for the role's level, and «Annulla l'ultimo turno» had nothing to undo there. A message queued mid-turn gets
  its own files too (ADR 0282).
- A role may use any installed skill (the engine's own, yours, a plugin's) without asking: «Skill … non assegnata al
  ruolo …: rifiutata» is gone (ADR 0278).
- Brain tools find the memory map, the brain's rules and its behaviour tests at the root or inside the `brain-rules`
  skill, so a brain can keep a root like a fresh install; a new chat is no longer told to read a missing file (ADR 0277).
- An agent writing in the brain no longer freezes the window every ~2 s: the undoable-changes list rereads a file
  only once it changed, reads the memory store once per list, and the Proposte recount runs at most every 5 s.
- A main-process hang of 5 s or more logs its JS stack from a worker thread (`perf` «main process hung»).
- The "/" list of a chat no longer reads every skill folder synchronously (up to 650 ms frozen per chat switch).
- The two-voice podcast no longer reloads a voice model on every line (+165 MB RAM per line).
- Routines compose existing browser, pinned script/query and registered MCP connector capabilities, with preflight
  before activation and on-demand grants independent of scheduling. Durable receipts prevent duplicate unknown
  effects; analysis mentions are opt-in and limited to one comment per run (ADR 0166).
- Routine branch publication now uses native incremental Git push from an isolated host repository, so existing large
  history does not trip a full-bundle limit. Partial restarts keep their host-owned branch; proven pre-dispatch and
  HTTP 401/403/412 refusals remain retryable, while uncertain or partial effects still require reconciliation.
  Workers reuse approved write grants without duplicate questions (ADR 0164).

### Added
- Voice conversation: «Premi per parlare» in Settings → Voce. Hold Ctrl+Space (or «Parla» in the voice bar) to talk;
  letting go sends at once, Esc while holding cancels (ADR 0152).
- Impara: a page that teaches one of your PRs, a technical topic or a pasted text piece by piece on a growing
  diagram, with the app's voice, spoken or typed answers, checks between pieces, «Spiegalo tu» at the end and every
  lesson saved where you left it (ADR 0185).
- **Routine browser writes** (ADR 0165): exact approved site origins, isolated Claude workers, visible effect outcomes
  and bounded retries. Credenziali now manages encrypted site logins; the host fills compatible forms without exposing
  passwords to agents, with user handoff for missing credentials or complex login. Production rules stay unchanged.
- **Voice replies made to be heard** (ADR 0152): in the voice conversation the Orchestrator answers in short spoken
  Italian sentences without English words or formatting; English terms and acronyms that remain are respelled for the
  Italian voice; Ctrl+Shift+Space turns the conversation on and off.
- **Routine package** (ADR 0156): «Esporta pacchetto» on an open routine saves one zip with everything it needs for the
  same results elsewhere: the brain files its steps cite, the brain rules, its roles as Claude Code/Cursor/Codex
  subagents with their skills, pinned scripts and queries, and the roles' memory (on by default, one switch). A cloud
  agent opens it and reads AGENTS.md; another app imports it from «Importa routine», sees what it would write, ticks
  what it wants (a file that differs stays yours unless ticked), and every write lands in the Log with «Annulla».
- **Voice: dictation and conversation split, faster, interruptible** (ADR 0152): the mic button in the inputs
  only dictates into the field; «Conversazione a voce» in Settings → Voce talks with the Orchestrator, reads its reply
  sentence by sentence while it writes, and stops as soon as you talk over it. Turns end sooner, models load when the
  mic opens.
- **Microphone choice in Settings → Voce** (ADR 0152): the PC's microphones, updated when one is plugged in or out; a
  USB microphone plugged in is used at once (with «Annulla»), an unplugged one falls back to the default. Voice mode and
  call recording both use it.
- **The Orchestrator handles routine triggers** (ADR 0149): on your ask it resumes or pauses a trigger, changes its
  filters (tags, ids, iteration, max per hour), empties its queue after telling you the count, pauses a run, and knows how
  each pause behaves.
- **Routines run by the app** (ADR 0155): the app starts, advances, retries and finishes routines with no Orchestrator
  open; a failed check sends the work back to the step it names and only the last failure calls you. Routine page with
  Adesso / Routine / Storico, trigger filters (tags in/out, ids, iteration, max per hour), «Avvia su un work item» with
  preview, params and attachments, dry run, engine/model per agent step, scripts and queries pinned by hash with a
  receipt per run. A prod step runs only on your «Esegui». Export carries models and script text for cloud agents.
- **Voice mode in the Orchestrator and Flash** (ADR 0152): Ctrl+M or the mic (in place of the «Invio» hint) turns it on
  or off; a red dot shows it listens, what you say goes as your message and the reply is read aloud in Italian (Piper,
  voice Paola by default); question cards can be answered by voice. Local and free (sherpa-onnx: Silero VAD, Whisper,
  Piper), models downloaded once and checked by hash. Settings → Voce.
- **Call recordings** (ADR 0154): «Registra call» (Registrazioni page, the palette, a REC pill in the top bar) records
  the PC's audio and the microphone (Teams, Meet…), the local Whisper transcribes it at zero tokens and tells «Tu» from
  «Altri»; import an audio/video file or one «Trovate sul PC». Everything stays on the PC. The Orchestrator reads them
  (app_recordings) when you mention a call. The decision card is now read aloud in voice mode and answered by voice.

### Changed
- **One decision card for every question** (ADR 0150): agents' yes/no questions, the Strategist's plan, durable work,
  lessons and routines all use the same card: who asks, the question, what was done with its evidence (the `brief`
  generative-UI component: ✓ lines, screenshot, checks, files), what Sì and No do, then Sì / No / «Scrivi una
  risposta…» / «Non voglio rispondere», Esc «Ci penso dopo». A yes/no question without its brief is sent back once.
- **Memory facts need no approval** (ADR 0150): no fact cards in Proposte; maintenance saves them, keeps at most 40 per
  role, one Log change per role with Annulla.
- **The Orchestrator knows the app and changes its configuration** (ADR 0149): `app_guide` reads the app map live
  (rail, pages, Memoria tabs, Settings sections, shortcuts, help, every setting with its value, active routines),
  `app_ui` «outline» says what is on screen and where, and `app_config` changes settings (protected ones too), the
  view, role cards, connectors and «Rispondi dopo» when the user asks, logged with Annulla; a named routine starts at once.
- **Maintenance with research** (ADR 0132): the «Manutenzione» button in the top bar opens a dialog; besides the free
  cleanup, «Ricerca e miglioramento» runs one chat on the engine, model and effort chosen, with a spending cap and the
  prompt shown and editable. Its findings are big cards with what is added and removed (what to forget included);
  ideas and bugs about the app go to Memoria → «Idee dell'app» with the issue already written, opened on GitHub by the
  Orchestrator from «Apri issue» / «Apri tutte». The working-line jokes are rewritten once a day by the lightest model.
- **Leaner and more honest self-improvement** (ADR 0128–0131): run receipts (commands with exit codes, changed files)
  decide clear runs without a Sentinel review, one in ten still audited; memory keeps only general, reusable knowledge
  (a zero-token gate refuses case-specific facts, near-duplicates are one card, at most 3 cards per role a day, the
  maintenance rewrites or drops one-off facts with Annulla); recurring errors of ai-errors.md become rules by themselves;
  levels earn XP by job size up to Lv 100, Flash and the Orchestrator level too, performance is a Bayesian estimate with
  a ± margin, and `npm run levels` explains a stuck role.
- **Viewer, questions and modals**: the file viewer is an overlay with full screen, Ctrl+F, contents, side-by-side diff
  and before/after screenshots; the questions window is always on (no switch), context always open, every command with a
  two-word summary; one shared Modal. Diagrams (mermaid) and charts (chart.js) in replies, loaded on demand, and an
  opening splash with the day's sentence.
- **Lighter and cleaner**: only the active language and the Guide load at start, 375 dead texts removed, runs and chats
  saved with one compact write; Script shows only working scripts; no «Orchestrator» line in the sidebar or above
  chats; a smooth working spark with workshop phrases by kind of task.
- **Faster first replies** (ADR 0127): a chat with no engine (after a restart) starts it while you type, a chat the
  Orchestrator opens for your request no longer waits for the CPU queue, the per-turn checkpoint reads git in
  parallel, a delegated chat takes an engine started ahead like a new chat does, and the logs time every step
  between Enter and the engine (`timing: before send`).
- **Memoria is the brain's one hub** (ADR 0122, 0123): tabs Proposte, Approvate, Skill, Regole, Script & Query, Idee,
  File, Apprendimento, Statistiche, with live counters and the day's sentence on top; the Dashboard is gone, its parts
  merged once into Memoria, Costi and Qualità; the sidebar's Memoria badge counts the open proposals. Every proposal the
  app makes is one card of the Proposte deck (swipe or ✓/✕, keys ←/→, Z undoes), with who proposed it, where and when;
  Approvate lists what is in the brain with a one-click delete and Annulla.
- **Saved queries and ideas** (ADR 0124): queries/ next to scripts/, and the maintenance moves queries and scattered
  ideas from old notes into their place, logged with Annulla. The brain upgrade follows the app's layout by itself for
  every future change (#166, ADR 0116).
- **Every role levels up from outcomes** (ADR 0125): delegated children earn through their verified parent, the
  Sentinel is judged by what happens next; the judging switch on the Agenti page (ADR 0114) is on by default. Agent
  import/export and the page-top «Copia link» are gone.
- **German (de-AT)** and a language switch in the top bar that also sets the AI's reply language (#162, #163, ADR 0117,
  0120); a simpler first-run setup, language first, with tool tiles (#164, #165, ADR 0119); a Tab suggestion in the
  composer (#167, ADR 0118); the Strategist asks at least one question and its plan opens in the questions window
  (ADR 0121); the app's shortcut always carries its icon; a README tour with English screenshots.
- **Tests**: the e2e specs red on main follow the current app (PR #135 merged in).

- **One Manutenzione for the brain and the app** (#150, ADR 0112): the button is also on the Orchestrator's head; the
  pass you start also groups the app's log warnings and errors (each with «Noto, ignora») and sends the result to the
  Orchestrator, which has a Herald comment on or open the issues, with your permission.
- **A delegated chat that ends without its report no longer blocks its parent** (#152, ADR 0113): it is reminded once,
  then closed as «finita senza report» with its last answer; the tree's counters agree and stopped children count as
  «fermi». The Orchestrator card shows today's chats by state and its cost apart from theirs (#153).
- **Agents**: agent_report named with its full MCP name and its limits in the schema (#144, #147); the Herald asks you
  in its chat when a send is denied (#145); roles load the app's skills whatever appRules says (#146); the Orchestrator
  reads a chat before saying how it stands (#151). MCP confirmations in Claude chats show as a panel (#148); the Task
  page logs the real error of a failed news read (#149).
- **One Log page instead of the Changelog** (owner, 2026-10-21; ADR 0111): under App → Log (G N) every task reads as a
  chain (who chose which agent and why, its work with cost, tools and errors, the result, the verification), next to a
  live stream of everything else: classifiers, estimates, errors and memory written to the brain, Battito, the brain's
  changes, the app's warnings. A click shows input, result and errors; automatic flags mark a duplicate reply, a
  permission closed without your answer and a review without a verdict. Reading it costs no tokens; it keeps 7 days and
  20 MB at most.
- **A delegation tree closes as one** (ADR 0111): the chats that finished wait for the others and close 2 minutes after
  the last one finished. A chat also closes from the sidebar (✕ on its row).
- **The Orchestrator's result notice**: a tab unfolds the result in place, «Agente →» opens the chat that has it, and
  «Sintetizza con l'Orchestrator» is a proper button.
- **The answer you wait for shows in the Orchestrator's chat** (#123, ADR 0099): when a role chat it opened for your
  question finishes, the app's notice gives its summary with Apri, with no extra Orchestrator turn; a held news row you
  open is read and leaves «novità in attesa».
- **A cleaner Orchestrator column** (#124): no «Veloce» chip (quick questions go to Lampo) and no «Piano
  dell'Orchestrator» panel (the estimates are on the strips).
- **One costs page** (#125): Andamento → Costi, with the curious facts and the Cursor export coverage it lacked; the
  Dashboard's Costi tab and the per-agent blocks are gone. Each agent's costs (median per run, per verified success,
  with their counts) are on the back of its card.
- **«Modifica il ruolo» on the card back** (#126): it opens the role's page with the editor open and the focus in the
  instructions; Esc or «Chiudi senza salvare» goes back to the cards, nothing kept.

### Added
- **Fewer permission popups, destructive commands refused** (owner, 2026-10-21; ADR 0103): the app answers a chat's
  permission requests itself. Reads inside the chat's folder pass; edits and local commands pass while the turn can be
  undone («Annulla l'ultimo turno»); force pushes, `git reset --hard`, recursive deletes of the folder, the home or a
  drive, piping a download into a shell and similar are refused with their reason in the chat; pushes, `gh`/`az`, SSH,
  databases, network calls, settings and hooks still ask you. A role set to «Chiede conferma» or «Solo piano» always asks.
- **Apprendimento: what the brain's changes really proved** (owner, 2026-10-21, issue #127; ADR 0109): every change
  maintenance makes to skills, rules, memory or roles carries an evidence claim (hypothesis, the roles it is measured
  on, the user's corrections per run before and after, a 90% interval, a verdict only at 20/40/80/160 runs). A new page
  under Andamento (G J) counts «beneficio provato · senza effetto · in raccolta · peggiora · annullati», lists the
  changes that made things worse with their Annulla, draws each role's corrections per run with the changes as marks,
  and shows every claim; the Skill, Regole and Memoria panels show the claim under each change.
- **The Strategist plans with you** (owner, 2026-10-21; ADR 0108): a message sent with «Strategist» ticked opens a
  Strategist that first asks what you really want, one question at a time, then proposes a short plan of plain steps
  to approve («Approva e parti» / «Cambia qualcosa») and only then delegates; its strip shows the steps as a Claude
  Code-style checklist. With "Popup" on, its questions open in the questions window.
- **Five work roles, judged by facts, levelled honestly** (owner, 2026-10-20; ADR 0100): Strategist, Scout, Artisan,
  Sentinel, Herald beside the Orchestrator (Router, Judge and Scribe retired, their data mapped to a successor). A run
  is a verified success from the facts (every done criterion met, no correction, not redone in 7 days); a level counts
  only verified successes («Lv 6 Maestro · 38 riusciti verificati»).
- **«Lampo», the quick lane** (owner, 2026-10-20; ADR 0105): a tab beside the Orchestrator that answers in seconds with
  read-only tools; «Fanne un lavoro» hands the last exchange to the Orchestrator. Like a "btw" (owner, 2026-10-21;
  ADR 0106) it sees the Orchestrator's conversation, so it answers about the work in progress too. Renamed «Flash»
  (owner, 2026-10-21; ADR 0107): an agent with its own card and model, still read only; the Orchestrator and Flash show
  their model in the header and change it with a click.
- **The app says what it does** (ADR 0102): strips show the current step, a morning block lists what happened while
  you were away (zero tokens), maintenance changes have Annulla in the feed, a taskbar badge counts requests.
- **«Annulla l'ultimo turno»** (ADR 0103): git checkpoints before each turn of a work chat; the undo puts back only that
  turn's changes, with a backup ref.
- **Faster and cheaper orchestration** (ADR 0099): estimates computed by the app, warm engines per role, clean results
  batched, a lighter tool prefix, rules hooks in process, browser reads as deltas, a review pack for the Sentinel.
- **Evidence before a change is kept** (ADR 0104): trials and tier proposals on Wilson / Newcombe intervals at fixed
  checkpoints; honest statistics, one money format, Guide links on every "?" (ADR 0101).
- **Your own picture for a role** (owner, 2026-10-20; ADR 0184): "Cambia immagine" under the badge on a role's page
  takes a PNG, JPG or WebP; its centre square replaces the character everywhere. "Immagine predefinita" brings the
  character back.
- **The brain without the app** (owner, 2026-10-20; ADR 0088): Settings → Il mio spazio → "Condividi il brain" saves a
  zip colleagues open in Claude Code, Cursor or Codex (AGENTS.md, rules, skills, roles as subagents, scripts; never
  memory; guard-scanned). `node brain-template/install.mjs` now gives a brain that works in those tools on its own.
- **Agent cards with a level and a performance %** (owner, 2026-10-19): the front shows the character large and centred,
  a level from the runs it ended (Lv 2 at 5, Lv 3 at 15, Lv 4 at 30: each level asks 5 more; titles from Recluta to
  Leggenda) with the way to the next one, and a performance gauge (verdicts weighted by who gave them, you or the
  Judge × 1, the Orchestrator × 0.6, the agent itself × 0.3, and by age, half weight every 30 days; "In rodaggio" below 5
  judged runs). Each has a "?" with the exact formula and the agent's own numbers (`main/agents/standing.ts`, exposed as
  `standing` on `agents:metrics`). The demo has a made-up run history so every state shows.
- **"?" explanations across the app**: the Orchestrator's head (what it is, its states, its collaborators), every
  strip's facts (cost, work time, context meter, version), the run verdict (how it feeds the performance), the Agenti
  summary, Settings (system notifications, Judge reviews, model tiers) and the Skill page.
- **"Ferma dopo" works**: `delegation.stallMin` was declared but never read; now `agent_children` reports a working
  child silent for that many minutes as `stalled` (with `quietMin`), so its parent can nudge or close it; with a "?" in
  Impostazioni → Ruoli e deleghe.
- **MCP servers managed by the app** (ADR 0086, #91): add a server once in Settings → Connettori (a local command or an
  https address), test it ("Prova": works or not, its tools split read/write, a clear error and fix), or import the ones
  already in Claude Code, Claude desktop, Cursor and Codex (read only, no token copied). Every Claude, Codex and Cursor
  chat gets the servers its role may use through the app's MCP gateway, which adds the token (encrypted, write-only)
  and checks the role's access at every call; by default every role has every server, narrowed per server on the agent
  card's new "Server MCP" section (all tools, read only, picked, none); a child never more than its parent.
- **Settings → Connettori redesigned**: accounts and MCP servers as cards in a grid with totals, what each is for, its
  state, one "Prova" and "?" explanations, in dark and light.

### Changed
- **Every role may do everything by default** (ADR 0085, owner 2026-10-19): all tool classes and no permission limit
  below your own mode, so a fresh install has no refused calls and no flood of popups; each role keeps its job
  (instructions, skills, tier, the roles it launches). The planners launch Artisan, Sentinel, Herald and Scribe again.
  Roles you never edited move to the new defaults once (a version "Permessi completi predefiniti"); edited ones stay.
  A role's **Permessi** card (Brain → Agenti → the role, or "Modifica permessi" on the card's back) narrows it: a
  switch per tool class, four limits, a "?" on each, saved as a version, "Ripristina predefiniti". A chat from the
  unauthenticated `/mcp/app` mount still reads only, in plan mode.
- **Memoria with its numbers** (owner, 2026-10-19): key figures, "Lo sapevi?" (curious facts from the data: the
  recurring error, the most recalled memory, the forgotten skill, the day with most errors…), weekly growth by kind,
  lines per agent, the most recalled lines (runs that started with them), stale files, recurring errors grouped by
  type and area or shared words (count, 12-week trend, agents, the rule each produced) and the skills useful, to
  review or never used (runs, success, last use); every number has a "?" that says how it is computed. Memory cards
  show their latest lines as rendered Markdown with date chips and open the real file in the viewer. A clean brain
  shows what will appear. Zero tokens: files and recorded runs only.
- **"Manutenzione" button** atop Skill, Regole and Memoria: runs every maintenance job now, then says job by job what
  it did and lists the changes of that pass, each with "Annulla". Fixes the sideways overflow of those pages.
- **Statistics you can read**: Brain → Classificatori is a grid of cards, one per classifier, with what it decides
  and why, runs, verified success, cost, weekly trend, learning progress (20 cases) and a curious fact; a click opens
  its history. The task estimator (ADR 0087) has its card too, with its weekly backtest. The Dashboard's Errori tab groups recurring errors by cause with count, trend, last seen, where and
  what to do; Costi gains per-day and per-model charts and facts; every number has a "?" saying how it is computed.
- **Quick chats and readable estimates** (ADR 0087): the Orchestrator estimates each request from similar past tasks
  (`task_estimate`: median work time, cost, the middle-half range, how many tasks, confidence, the parts) and takes the
  fast path: a short question it answers itself, a quick single-part job to ONE agent with no sub-chats, a delegation
  tree only for work in several parts (`app_create_chat` and `agent_delegate` say so; `app_create_chat` answers with the
  estimate). The Grindhouse strips show "stima ~4 min · ~0,12 $ · su 12 task simili" with a "?" on how it is computed,
  and estimate → actual with ✓/✗ once done; under the Orchestrator's head, its plan (the agents it started today, a
  "via rapida" mark, the sum) and the estimates' weekly accuracy. It replaces the strip's old estimate (the agent's
  median of all its runs).
- **First setup, clearer and working** (owner, 2026-10-19): every text field of the setup takes typing again (a modal
  re-ran its focus handling on each keystroke, so only the first letter landed; fixed for every dialog and popover).
  The first step no longer asks you to choose between memory options: a new memory by default, or an existing brain
  through the folder picker; instead it shows your projects folder, found by the app by itself (folders Claude Code
  and Cursor already worked in, usual places; names and `.git` only) and asked only when it cannot tell, saved as the
  setting `projectsRoot` (shown in Settings → Il mio spazio, with «Cambia…», «Rileva di nuovo» and a «?») and used as a new memory's repositories folder. After "Collega", an AI and each tool end in a
  real check shown on the card: "Collegata"/"Connesso come …" with the account and when it was checked (re-checked by
  itself every few seconds while the sign-in window is open), or "Non connesso" with the reason and what to do. The
  "Crea una nuova memoria personale" form and the list of found brains are gone from the setup, and with them the
  app's other way of creating a brain (the installer-based creator and its found-brains search): the setup's new
  memory is the only one the app makes.
- **Nine fixed roles and direct delegation** (ADR 0083, #89): Orchestrator, Strategist, Scout, Artisan, Sentinel,
  Herald, Router, Judge and Scribe replace the agent catalog, its Italian presets and the routed profiles; each role's
  tools, permission ceiling, model tier and model are edited in Brain → Agenti, and a role uses only the skills its
  launch gave it. A role delegates to the roles it may launch, only those that fit within its own tools (the
  planners Strategist and Router launch Scout and Judge; changes go back to the Orchestrator), with `agent_delegate`: visible child chats with a
  self-contained contract, never more permissions than the parent, inside its folder, within your limits (Impostazioni
  → Ruoli e deleghe: depth, children at once); each reports once with `agent_report`. No hidden sub-agents: an
  engine's own sub-agent only for a quick read-only search. A child's permission above its parent's is refused and said
  in its chat. Old catalogs are not carried over: export custom agents as packs from the previous stable first.
- **Work starts only from the Orchestrator**: "Nuovo agente" and the role page's launch are gone; Ctrl+N and the
  palette put the cursor in the Orchestrator's input ("Cosa vuoi fare?"), which plans and delegates (cloud agents too).
- **The delegation tree** (the owner's design): in the Grindhouse each delegated chat is a thread card under its parent
  on a curved line tinted by its state (task, character, role, skills, model, time, its steps, a state pill, what it
  needs: a permission to answer, an error, a limit, a nudge); a click expands it in place into the whole chat, "Vai alla
  chat" opens focus mode; the parent's bar counts its children and folds them. The sidebar shows the same tree in two
  lines per chat under the Orchestrator; a click brings the card on screen, expanded. The fold is kept across
  restarts. The steps cost no token: the engine's own plan (Claude TodoWrite, Codex plan, Cursor plan and todos), else
  the contract's criteria, plus the recent tool calls in readable lines ("Letti 42 file in src/payments/").
- **Questions go to the parent first** (`agent_ask_parent` / `agent_answer_child`); only a permission, an irreversible
  or external action, a choice that changes the goal, or what the parent cannot answer reaches you, once: in the chat
  you look at (the child's pause panel in its parent's chat, tagged with who asks) or in the questions window, never a
  second panel in the Orchestrator.
- **The Orchestrator sees state only**, plus your own words: what you write in any work chat reaches it as quiet news
  (no extra turn) and the chat's parent as a note, so nothing conflicts; a child that followed you to a new goal says
  so in its report and its card shows the new goal.
- One "Discuti" button (EN "Discuss") replaces every "Apri chat" / "Apri una chat" entry point: Task records (work
  items, pull requests, test plans and test cases), Idee, Qualità, Costi, Confronto, the charts, Script, Changelog and
  the Dashboard. It puts a ready draft (title, source, link, numbers, folder hint) in the Orchestrator's input, never
  sent by itself, and never creates a work chat: the Orchestrator decides and delegates. A discussed Task record shows
  "Discusso", which leads back to the Orchestrator. The command card's "Apri chat" (an existing chat) is now "Vai alla
  chat".
### Fixed
- **Taskbar icon still Electron on Windows**: a taskbar pin, or a Start-menu/desktop link written before the app had its
  own icon, kept Electron's; the app now repairs those links (pins matched by its AppUserModelId) and gives its window
  the icon and the launcher as relaunch command (`setAppDetails`), so a new pin shows second-brain and starts it.
- **Fewer wasted agent calls and quiet warnings** (#172, #183-#187): `app_create_chat` / `app_assign_task` show their
  prompt and title limits in the schema and name the refused length; `agent_report` shows `verdict` / `verified` only to
  an independent reviewer (sent by another chat they are dropped, not refused); `agent_delegate` says in its schema and
  error that a child stays in the parent's repository and what to do instead; the skill suggestion snapshot works for
  goals over 2000 characters; a slow `cost.mjs` gets 300 s and is logged as a timeout once an hour; a chat titled like
  another open chat gets « · 2», so their mail is never held.
- **Messages reach a chat's engine in the order shown** (#127): deliveries to one chat go one at a time on every
  engine, so the user's message and a child's mail arriving together are never swapped by a checkpoint still running.
- **Pulse's Apply works and says why when it cannot** (#128): a role keeps the model it already runs with when only
  its text changes (Pulse's preset 'sonnet' was refused as unknown, so every learned rule failed); a refused proposal
  now shows and logs its real reason instead of «Proposta non applicata».
- **Read-only roles and the brain's node tools** (#93): a role limited to read-only commands runs the node scripts
  listed in `read-only-tools.md` in the brain (exact path, links resolved; any other script stays refused; only you
  edit the list). `agent_report` works in a chat the Orchestrator opened with `app_create_chat` (it reports to the
  Orchestrator). `app_create_chat`, `agent_delegate` and `agent_catalog` warn when a skill needs tools the role lacks.
- The Scribe can write on Claude again: its brain-write class gives Edit and Write, and each edit is refused unless
  the file's real path is inside the brain folder (no "..", no link or hard link out of it).
- **Read-only commands are checked strictly** (#89 review): a role that may only read commands no longer runs
  `sort -o`, `uniq a out`, `git grep -O`, PowerShell `( … )`/`@( … )`/`{ … }` or abbreviated `--output`; a command
  beyond a delegating chat that may only read is refused, one beyond the role but within its parent asks you.
- Security review fixes: a work chat's lessons (agent_learn_propose) apply only to its own agent, never as a rule for
  every agent, and wait until the Orchestrator accepts them with you; agent changes check the Orchestrator inside the
  authoring service; a sub-agent never gets more tools, MCP servers or permissions than its parent and runs in its
  folder or worktrees; an HTML report's CSS can no longer lift the viewer's containment or load anything through an
  unclosed url(; "Aggiorna" refuses to promote local commits GitHub's main does not have; a name, look or category
  change waits for you even when bundled with a behaviour change.
- Brain map (2D, now Mappa → Note del brain): the nodes no longer clump off centre. The layout spreads with the node
  count and is fitted to the panel's own size and aspect (centred, filling it, re-fitted on resize); labels are placed
  at their real size and a minor label with no free spot is hidden instead of overlapping; "Adatta" re-fits the whole
  map (issue #77).
- Local stores retry the rename on a transient Windows lock (EPERM/EACCES/EBUSY) and log a warning instead of an
  error when a retry worked (#71).
### Added
- The Judge reviews a few finished role runs a day on another model (Impostazioni → Ruoli e deleghe, only in the stable
  app); its verdict is the run's reviewed evidence for the improvement loop.
- "N novità in attesa" on the Orchestrator (#88): the news and mail the delivery rule holds back for it (a worker that
  finished while it waits for your answer, a quiet question/permission/command, mail grouped or held) are counted above
  its input; a click lists chat, kind, since when and why it waits; it clears on delivery. No rule changed, no extra
  Orchestrator turn. It replaces the Orchestrator's "Novità" feed (the live feed stays in the bell). A request from a
  chat with no update since the app started is no longer missed by the news to the Orchestrator.
- Cloud agents in the Grindhouse (ADR 0080, #79): Cursor Cloud Agents (REST API: start, list, live messages,
  follow-up, stop, spend in the Cursor budget), Codex cloud tasks (start, list, `codex apply`) and Claude Code cloud
  sessions (start, follow-up, link) as strips with a "cloud" badge, grouped by repository; "Nuovo agente" gets
  "Dove: Locale / Cloud" gated by each engine's readiness; `app_create_chat` takes `where: 'cloud'`; "Porta in locale"
  into a new worktree; the Cursor Cloud Agents key in Settings → Motori → Cursor; fake cloud agents in the demo.
  GitHub repos only; the app never pushes.
- Role characters (#89): every role (Orchestrator, Strategist, Scout, Artisan, Sentinel, Herald, Router, Judge, Scribe)
  and Pulse is drawn as its own cartoon character, hand-written SVG in the app: a badge colour and a silhouette that
  read at 16 px in the tree, a face and a prop from 24 px, in dark and light. Approval sheets:
  `node scripts/agent-avatar-sheets.mjs` → `docs/screenshots/agent-avatars/`.

### Changed
- The brain template ships no hidden sub-agents (issue #89): brain-editor, flow-optimizer, code-investigator and
  reviewer are now the skills `brain-edit` (loaded by Scribe), `flow-review`, `code-investigation` (Scout) and
  `code-review` (Sentinel), with their references and texts updated; an old notebook of a removed specialist is named
  by `playbook.mjs list`, never deleted.
- **The Orchestrator changes agents by itself** (ADR 0082, #84 point 6): `agent_update`, `agent_propose`,
  `agent_rollback`, `agent_archive`, `agent_restore` and a "Contesto massimo" from `agent_learn_propose` apply at once
  (a behavioural change as a trial version), each logged on the Skill page with "Annulla" and in the feed with "Annulla
  modifica". Only an agent's tools, permissions, engine, or a name/look-only change, and new agents, still wait in
  Agenti → Da approvare; a lifecycle suggestion needs one yes instead of two.
- **Regole imparate** is no longer a page of its own: it is the last section of **Regole**, shown only when the brain
  has learned policies; old `miglioramento` links and G R open Regole (ADR 0082, #84).
- Texts describe today's model everywhere (#76): "Regia" is the Orchestrator in the UI, tool descriptions, chat
  instructions, the brain template (the Claude output style is named Orchestrator; the hooks recognise both titles)
  and the docs; routing texts say the table is the default for chats without an agent; the chat menu says an agent's
  lasting model and effort live in its profile; README screenshots renamed `grindhouse.webp` and `orchestrator.webp`;
  the guide's search card describes the hybrid brain search, the runs card the run links.
- **Agents and skills only** (ADR 0077, #84): procedures are gone (page, IPC, API, MCP, docs); every former runbook and
  routine becomes a skill once, linked to the right agents, with a report. A new **Brain** menu section: Agenti,
  Skill (cards with who uses each skill, link toggles), Regole, Memoria (knowledge, what happened, one memory per
  agent, the logged errors), Classificatori (read-only routing table with runs, success and cost per row, history,
  agent suggested vs used, quality by week) and Mappa (agent → skills → rules → memory, plus the brain notes map).
  Maintenance jobs (repeated task → skill, duplicate skills, corrections, duplicate memories) apply changes without
  approval, each logged with "Annulla". Export adds TOOLS.md and the brain's rules, never memory. The Dashboard keeps
  statistics only.
- Agent cards (#81): no "Avvia" or "Dettagli"; a click flips the card in 3D to its details and skills (a fade with
  reduced motion); Esc or a second click turns it back.
- DevOps is now **Task** everywhere (menu, page, settings, IPC, MCP views, alerts): it still imports from Azure
  DevOps automatically when the read is on; saved settings, mutes, role pages and old links move to the new name by
  themselves. The page has the look of Agenti and Guida. **Fatto** is a log: newest first, grouped by day, each entry
  with what, who, when and its link; "Mostra altri giorni" goes further back (ADR 0079).
- Grindhouse strips: a click expands an agent every time again (text selected elsewhere, such as an Orchestrator
  answer, swallowed every strip click, #78); the globe shows the chat's browser from a collapsed strip too (#74).
- Sub-agent strips name the app agent they run as, or "nessun agente"; a parent whose turn ended reads "in attesa"
  while a sub-agent still works, "finito" only once none does (#69).
- Agent cards and the Orchestrator's head no longer show a per-chat effort ("Attivo: …", "Prossimo turno: …"): the
  agent's profile decides it and shows it (#75).
- Question panels: the question and its context use the app's type scale (the questions window's question 16 px
  instead of 22 px, the context 14 px; the tile's lead and context 13 px).
- Agent first (ADR 0078, #70): the chosen agent's profile decides engine, model and effort; the routing table only
  fills a missing model (no more "override senza motivo"); without an agent the classifier picks one above its
  threshold, else Generale; workers start catalog sub-agents with `agent_start_subagent`; legacy imported profiles get
  a real "quando usarlo" and short instructions.
- Routing learns from the app (#72): an agent run's verdict is a known outcome in the ledger, and a row's reason shows
  today's counts ("16 chat, 10 con esito, 70% riuscite").
- The Orchestrator can create a missing agent after the user approves it in a panel; a refused `agent_create` no
  longer uses up the approval, and its description lists the valid category, avatar and preset values (#73).
- Agent editor: "Contesto massimo" per agent, versioned, applied on Claude engines, proposable with `agent_update` /
  `agent_learn_propose` (#80).

- Classifiers: a bilingual (IT/EN) work lexicon for agent matching and the routing kind (a fresh brain no longer
  routes everything as "altro"); per-channel agent thresholds; a threshold calibrated on confirmed runs is proposed
  in "Da approvare" and applies only on the user's click (ADR 0174). The Guida card explains each classifier.
- CLI login readiness selects available engines for new chats and untouched starter agents. Codex is available on
  fresh installs without extra engine switches; explicit disabled settings remain disabled.
- App-area chats support every enabled engine. Codex and Cursor pre-approve the same app-control and mail tools as
  Claude, without extending approval to browser actions or unrelated MCP servers.
- The Grindhouse (home, Ctrl+1) is the one place for the agents: a strip each, in the Orchestrator's order, the
  browser it drives right under it; the Chat page and its Mosaico and Corsie views are retired, old links still work
  (ADR 0068). One Orchestrator column stays open beside every page.
- Top bar: the full-screen popups switch and the connectors (GitHub, Jira) with their status are one click away; the
  "Nuova chat" button is gone (Nuovo agente in the Grindhouse, Ctrl+N or Ctrl+K start one).
- Pages fade in on every change and progress bars move smoothly, both off under reduced motion.

### Removed
- The "Nascondi browser" switch (top bar "…", Ctrl+Shift+B): it hid the browser a strip's globe had just opened
  (#82, the cause of #74). A saved "on" is dropped at start; a strip's globe folds and shows its own browsers.
- "Migliora l'app" ("Personalizza l'app"): its page, menu entry, chat preset, `/mcp/improve` and texts are gone.
  Updating stays in Settings → Aggiornamenti («Aggiorna», ADR 0075) and through the Orchestrator (ADR 0074);
  `npm run promote` and `npm run rollback` are unchanged (ADR 0079).

### Added
- Grindhouse: a worker that sent its final report to the Orchestrator (send_to_chat or a run-report block) and is
  idle gets its assignment completed and its agent run ended "completed", then closes by itself after the delay set in
  Settings (now also 2 minutes), with closedBy "auto". One waiting for the user, a permission, colleagues or background
  tasks stays open with an "In attesa di…" label; an open browser tab alone no longer holds it (ADR 0084).
- Agent screenshots everywhere (issue #83, ADR 0081): the file viewer renders HTML reports (sanitized, in their own
  shadow root, no scripts or external loads) and Markdown reports with their images (base64 or local files under the
  allowed folders), a click opens one large; chat messages show bare image paths, links to images and path-only code
  spans as thumbnails; the chat MCP instructions, show_ui and the browser's screenshot tool say how to attach one (a
  path). HTML and Markdown reports come whole up to 32 MB, so embedded screenshots are never cut.
- Settings → Aggiornamenti: what is new on GitHub, and an "Aggiorna" button that downloads it, rebuilds and restarts
  the app on it at once, without the test suite (ADR 0075).
- "Aggiornati": ask the Orchestrator and it brings a developer's clone to the latest `main` from GitHub
  (fast-forward only, dependencies reinstalled only when the lockfile changed, then a build); `npm run pull` does the
  same from a terminal (ADR 0074).
- `npm run release:draft -- v<version>` makes the verified draft release from the maintainer's Windows PC, with
  GitHub Actions off (ADR 0074). The README lists every version with its installer and source downloads.
- Texts for colleagues (blocks tagged md, mail, teams, comment) show formatted in the chat, and Copia copies them
  formatted: bold, lists and links survive a paste into Outlook, Teams or DevOps (ADR 0043).

## [0.1.0] - 2026-10-13

First public version.

### Known limitations
- Codex cost and budget reporting is unavailable; Cursor agent-run costs and budget coverage remain incomplete.
- Codex receives brain instructions and skills, but the brain's lifecycle hooks are not installed for Codex.

### Added
- Developer experience: `npm run demo` (the whole UI on fictional data with a sample brain),
  `npm run shots` (README screenshots from the frozen demo), README, CONTRIBUTING, issue and pull request templates.
- Claude Code (stream-json) and Cursor (ACP) chats as tiles, with streaming text, tool calls, diffs, cost and context
  size; Mosaico and Corsie views.
- Questions and permissions as panels with their context, in the tile or in a floating layer; one or more Regie
  (coordinating chats) in a widget docked bottom-right; mail between chats.
- Internal browser tabs driven by agents over a local MCP server, with trusted input, environments, persistent logins
  and hand-offs to the user.
- The brain: pages (today, to-do, ideas, explore), a live 3D map, costs, budgets, estimates and the Qualità metrics.
- DevOps page: pull requests, reviews, work items, QA status of each pull request, alerts.
- "Esegui" for shell blocks, long-chat hand-offs, model routing, full-text search (Ctrl+K).
- "Migliora l'app": the app's own Regia works on branches; promotion to a stable release and rollback.
- App-control MCP server for agents (state, screenshots, driving the UI).
