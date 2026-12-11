// Every MCP tool the app exposes, by who gets it, with one plain line each (ADR 0208). The Orchestrator's app_guide
// lists the tools of its own mount from their live definitions, but not the ones only the work chats, the browser or the
// brain's hooks get (agent_delegate, navigate, recall…): this table is how app_guide answers about those too, so the
// Orchestrator always knows the whole app. Kept in step with the code by test/unit/tool-catalog.test.ts, which builds
// the real app-control tool list, scans src/main for every other tool definition and fails on a tool missing here, a
// row for a tool that is gone, a wrong mount, or a tool not listed in docs/agents/commands.md («MCP tools»). Used by
// appctl/guide.ts (entries, index) and the test.

/** Where a tool is mounted: `app` = /mcp/app and the Orchestrator's own endpoint; `orchestrator` = only the
 *  Orchestrator's own endpoint (/mcp/app/o/<id>/<token>); `chat` = every work chat's own endpoint
 *  (/mcp/chat/<id>/<token>); `browser` = the browser tools (/mcp for external clients and every chat that may browse);
 *  `hook` = the brain hooks' endpoint (/mcp/recall/<token>); `script` = the brain scripts' endpoint (/mcp/text/<token>). */
export type ToolMount = 'app' | 'orchestrator' | 'chat' | 'browser' | 'hook' | 'script';
export interface ToolInfo { readonly where: readonly ToolMount[]; readonly line: string }

const t = (where: ToolMount | ToolMount[], line: string): ToolInfo => ({ where: Array.isArray(where) ? where : [where], line });

export const TOOL_CATALOG: Readonly<Record<string, ToolInfo>> = {
  // the app's control (appctl/tools.ts and the modules it mounts)
  app_guide: t('app', 'How the app works and where everything is, read live (pages, settings, actions, concepts, every tool).'),
  app_state: t('app', 'Overview: version, brain folder, chats by state, open requests, browser tabs, today usage.'),
  app_chats: t('app', 'The chats with their state, open questions, model, cost and last line; closed ones to reopen.'),
  app_digest: t('app', 'The status in one call, zero tokens: what every open chat waits for, errors, news since last time.'),
  app_chat_items: t('app', 'The last items of one chat (messages, tool rows, results), truncated; never a delegated chat.'),
  app_agent_context: t('app', 'The frozen launch context of one work chat: memories chosen, omissions, skill hashes.'),
  app_command_runs: t('app', 'The commands the user ran from a chat code block with «Esegui», read only.'),
  app_pending: t('app', 'The worker questions the Orchestrator holds, and the questions, permissions and commands waiting for the user, read only.'),
  app_resolve_question: t('app', 'A worker\'s question the Orchestrator holds: its answer, or one level up to the user (ADR 0344); else it answers a work chat\'s Sì/No question for the user (ADR 0269); what is his alone (production, secrets, permissions, publishing, messages to people) stays in his row. With words, his own message to it answers a question or a proposed plan (ADR 0274).'),
  app_feed: t('app', 'Recent live feed events (ideas, errors, chats done or waiting).'),
  app_logs: t('app', 'Recent structured log entries (redacted), filtered by level, scope, chat or text.'),
  app_screenshot: t('app', 'A screenshot of the app window and of each browser tab on screen.'),
  app_ui: t('app', 'Steer the UI without taking focus: open a page, maximize a chat, or read the screen outline.'),
  app_create_chat: t('app', 'Open a role chat with a self-contained prompt. For a Strategist plan, intakeQuestion carries one verified answer. With reviewOf, excludes the author\'s model family and fails closed if unknown (ADR 0381).'),
  app_assign_task: t('app', 'Assign work to a compatible chat. A new Strategist task can inherit one verified intake answer.'),
  app_task_events: t('app', 'The ordered user decisions of a root task (optional: app_assign_task returns the unread ones).'),
  app_send_to_chat: t('app', 'Send a message to an active app chat; from the Orchestrator it reads as the user\'s own (ADR 0269), never for production, database, cloud, permissions or messages to people; now = true interrupts its current step first.'),
  app_close_chat: t('app', 'Close a chat for the user, like ✕: its engine and the tools it started end.'),
  app_reopen_chat: t('app', 'Reopen a closed chat with its whole history.'),
  app_handoff_chat: t('app', 'Have a chat write its hand-off note now.'),
  app_continue_chat: t('app', '«Riprendi»: a new chat on the same engine and folder from the old chat\'s hand-off.'),
  app_set_chat_effort: t('app', 'Pick the reasoning effort of one running chat for this conversation only.'),
  app_set_routing: t('orchestrator', 'Record the user\'s engine/model per role and excluded engines for a whole work tree (ADR 0359).'),
  app_set_chat_work: t('app', 'Declare, wait on or complete a chat\'s explicit assignment (holds the auto-close).'),
  agent_catalog: t(['app', 'chat'], 'The roles with purpose, tools and skills, and the skills that fit a request.'),
  agent_learn_propose: t(['app', 'chat'], 'Propose a lesson for a role (its text or a skill), queued for the user.'),
  app_unblock: t('orchestrator', 'Open the questions window with everything waiting for the user, after a recap he asked for.'),
  app_update_code: t('orchestrator', 'Update the app\'s code from GitHub, only when the user asked in his own words.'),
  app_voice_diagnostics: t('orchestrator', 'Content-free voice timing diagnostics (recognition, synthesis, failures).'),
  app_config: t('orchestrator', 'Read and change any configuration as the user\'s own click would, with Undo: settings, view, role cards, MCP connectors (add, edit, test, remove, per role; never a token), profile.'),
  app_skills: t('orchestrator', 'Every skill (brain, the user\'s folders, the app\'s) with files, roles and usage; one skill\'s files, file text or history.'),
  app_skill_write: t('orchestrator', 'Create, change or delete a skill or one of its files (SKILL.md, scripts/, references/, assets/), logged with Undo; an app skill becomes a brain copy.'),
  app_skill_roles: t('orchestrator', 'Give a skill to roles or take it away (a role\'s default skills stay on its own page).'),
  app_skill_undo: t('orchestrator', 'Undo one change from a skill\'s history.'),
  app_work_list: t('orchestrator', 'The persistent feature threads with stage, proposals and evidence.'),
  app_work_create: t('orchestrator', 'Create one persistent thread for a feature, bugfix or investigation.'),
  app_work_report: t('orchestrator', 'Update a thread\'s stage with concrete evidence.'),
  agent_lessons_waiting: t('orchestrator', 'The lessons waiting for review and the ones the user rejected.'),
  brain_edit: t('orchestrator', 'A small brain edit applied at once (a rule, now.md, me.md, a skill\'s text; at most 3 files and 40 lines, never settings, hooks or permissions), committed in the brain repo, «Annulla» for 24 h.'),
  brain_script_save: t('orchestrator', 'Add, edit or fix a tested script in the brain\'s scripts/ folder.'),
  brain_script_delete: t('orchestrator', 'Move a brain script to scripts/.deleted/ (restorable).'),
  brain_changelog_add: t('orchestrator', 'Log a brain change made outside the script tools in the brain\'s changelog.'),
  app_recordings: t('orchestrator', 'The call recordings and their local transcripts, or the audio files found on the PC.'),
  app_recording_import: t('orchestrator', 'Import an audio or video file from the PC to be transcribed locally.'),
  app_news: t('orchestrator', 'The user\'s newspaper by editions: the editions, or one edition\'s front page, sections and sources with their last reading.'),
  app_news_edition: t('orchestrator', 'Create, change or delete an edition of the newspaper: name, what the user wants from it, sections, key words.'),
  app_news_source: t('orchestrator', 'Try a link at zero tokens, then add, remove, pause or resume a source of an edition.'),
  app_activity: t('orchestrator', 'The user\'s scheduled activities (DevOps, Outlook, Teams, Gmail watched on a timer at zero tokens): list, create, update, enable, disable, delete, run now, history, pause (global); rules, last runs and costs, never a mail\'s text.'),
  app_news_refresh: t('orchestrator', 'Refresh one edition or all now: reads the sources, one AI pass per edition, returns what it brought and its cost.'),
  plans: t(['orchestrator', 'chat'], 'The user\'s plans, one per job or idea: list, search, read as text with the percentage done, create, edit (fields, steps, constraints, links: only what is named changes), replan, hand over to another Strategist at the user\'s request (ADR 0372), merge, split, change project, approve, keep, start, stop, resume, archive, delete (to the trash), restore and compare versions (ADR 0361). The Orchestrator acts on every plan; a Strategist reads them all, edits its own and says to the Orchestrator what it would change on the others.'),
  app_agents_recap: t('orchestrator', 'The recap: one short line per agent that works, waits or finished; with detail, one block per agent with its last steps.'),
  app_requests: t('orchestrator', 'The user\'s tracked Orchestrator requests in exact screen order (needs_you, unseen finished/blocked, working, asked; opt-in seen): title, state, unseen flag, age and linked threads (ADR 0384).'),
  app_show_credentials: t('orchestrator', 'A card only the user sees with URL, user and password of a test account of his credentials file (Copia each, «Mostra»; closes in 10 min). The model never gets the values.'),
  app_child_output: t('orchestrator', 'The latest report of a chat in its tree, delegates included: summary and criteria; full: the output, max 4,000 chars.'),
  agent_metrics: t('orchestrator', 'Success rate, cost, time and corrections per role and version (numbers only).'),
  task_estimate: t('orchestrator', 'Estimate a request: kind of work, size, role, time and cost.'),

  // every work chat's own endpoint (wiring.ts addChatTools)
  agent_delegate: t('chat', 'Delegate independent parts of the task to other roles as visible child chats (Orchestrator and Strategist only; a parallel group starts in one call; a Sentinel takes reviewOf, excluding the author\'s model family; optional per-task routing { engine?, model?, effort? } validated against catalog models and tree exclude, ADR 0381).'),
  agent_children: t('chat', 'The chats you delegated: role, state, goal, result, open requests, cost, and why a task was closed early (endCause).'),
  agent_ask_parent: t('chat', 'Ask up the ladder (the chat that delegated you, the Orchestrator, the user) and go on with the rest.'),
  run_code: t('chat', 'Code Mode (the role card\'s switch, ADR 0331): run a JavaScript script in a sandbox that calls many tools in one go; each call meets the same permission rules.'),
  agent_answer_child: t('chat', 'Answer a delegated chat\'s question that waits for you, or pass it one level up (askUser).'),
  agent_report: t('chat', 'Your one final result for the chat that started you.'),
  agent_close_child: t('chat', 'Close one of your delegated chats and its tree, never while it waits for the user.'),
  agent_wake_later: t('chat', 'Schedule your own next turn in 1-1440 minutes (CI, a deploy, a slow job), kept across restarts; minutes 0 cancels.'),
  relay_question: t('chat', 'Orchestrator only: bring a work chat\'s Sì/No question to the user in its own conversation (Remote Control, phone, PC); the user\'s «sì» / «no» there answers it.'),
  agent_assign_task: t('chat', 'Continue your direct child with a separate task run; the user\'s entries there you have not seen come back to you.'),
  agent_task_events: t('chat', 'The ordered user instructions for your direct child (optional before reassigning it).'),
  agent_integrate_child: t('chat', 'Stage one finished child\'s commits in a fresh detached worktree.'),
  agent_integrate_children: t('chat', 'Combine several finished children\'s commits in one staging worktree.'),
  agent_work_decisions: t('chat', 'The user\'s recorded decisions for your current assignment.'),
  ask_user: t('chat', 'Ask the user one Sì/No or 2-4 option question as a panel (engines whose question tool may not reach the model: OpenCode, Cursor).'),
  plan_propose: t('chat', 'Show the plan for approval with every doubt listed and closed (Strategist); revise re-proposes a saved plan to today’s standards.'),
  plan_update: t('chat', 'Move a step of your approved plan (now, done, blocked or todo), or add one found on the way.'),
  list_chats: t('chat', 'The user\'s chats you can write to with send_to_chat.'),
  send_to_chat: t('chat', 'Send a message to another chat of the user, never as his approval.'),
  show_ui: t('chat', 'Show the user a visual from the app\'s component catalog instead of a wall of text.'),
  artifact_save: t('chat', 'Declare the report, document or plan you wrote because the user asked for one: it shows in Memoria → Artifact.'),
  memory_recall: t('chat', 'Read the scoped memory of your role and project as quoted data.'),
  memory_propose: t('chat', 'Propose a scoped memory record for the user to review.'),
  brain_search: t('chat', 'Search the user\'s brain by meaning and words.'),
  brain_scripts: t('chat', 'The brain\'s tested reusable scripts with usage.'),
  brain_script_add: t('chat', 'Save a new script in the brain right after it ran and worked.'),
  brain_queries: t('chat', 'The brain\'s saved queries (SQL, KQL, GraphQL…).'),
  brain_query_add: t('chat', 'Save a new query in the brain right after it gave the right answer.'),
  maintenance_pack: t('chat', 'The data pack of a «Manutenzione» research, one section at a time.'),
  maintenance_propose: t('chat', 'Turn one maintenance finding into a card for the user.'),

  // the browser tools (browser/tools.ts): /mcp and every chat allowed to browse
  environments: t('browser', 'The browser environments with their sign-in status.'),
  tabs_list: t('browser', 'Your tabs with url, environment and the active one.'),
  tabs_create: t('browser', 'Open a new tab, optionally loading a url.'),
  tabs_select: t('browser', 'Make one of your tabs the active one.'),
  tabs_close: t('browser', 'Close one of your tabs.'),
  navigate: t('browser', 'Load a url in the active tab, or back, forward, reload.'),
  read_page: t('browser', 'The page as an accessibility tree with refs.'),
  find: t('browser', 'Elements whose role, name, text or test id contains a query.'),
  get_page_text: t('browser', 'The visible text of the page and its iframes.'),
  screenshot: t('browser', 'See the tab as an image when text is not enough.'),
  click: t('browser', 'A trusted mouse click on a ref or a coordinate.'),
  hover: t('browser', 'Move the mouse over a ref or coordinate.'),
  drag: t('browser', 'Drag from one ref or coordinate to another.'),
  type: t('browser', 'Type text as real key presses.'),
  key: t('browser', 'Press keys or key combinations.'),
  scroll: t('browser', 'Mouse-wheel scroll at a ref, coordinate or the page center.'),
  fill_form: t('browser', 'Fill several fields in one call.'),
  fill_credential: t('browser', 'Sign in with a test account of the credentials file: the app types the password, the agent never reads it.'),
  select_option: t('browser', 'Choose options of a native select.'),
  wait_for: t('browser', 'Wait for text, a selector, a url or the network to settle.'),
  handle_dialog: t('browser', 'Answer a JavaScript dialog that blocks the page.'),
  console_messages: t('browser', 'The console messages and uncaught errors of the tab.'),
  network_requests: t('browser', 'The network requests of the tab, filtered.'),
  javascript: t('browser', 'Run JavaScript only in a verified local stack\'s top page.'),
  handoff_to_user: t('browser', 'Ask the user to act in your tab (login, MFA, CAPTCHA).'),

  // the brain's own endpoints
  recall: t('hook', 'The past errors (ai-errors.md) most similar to a prompt, from the local search model.'),
  detect_correction: t('hook', 'Tell by meaning whether a message corrects the agent.'),
  text_complete: t('script', 'One prompt, one text answer on the user\'s Anthropic API key, for brain scripts.'),
};

/** Who a mount is, in words (app_guide). */
export const MOUNT_LABEL: Readonly<Record<ToolMount, string>> = {
  app: 'the Orchestrator and /mcp/app',
  orchestrator: 'the Orchestrator only',
  chat: 'every work chat (its own endpoint)',
  browser: 'chats that may browse, and external MCP clients',
  hook: 'the brain hooks',
  script: 'the brain scripts',
};
