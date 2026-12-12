<!-- Product overview for humans: what the app is, why it matters, how to start it. Operating rules for agents live in AGENTS.md. -->
<p align="center"><img src="build/icon.png" width="96" alt="second-brain"></p>
<h1 align="center">second-brain</h1>

<p align="center">
  <b>One chat commands every coding agent you have. A brain remembers what they learn.</b><br>
  Claude Code, Codex, Cursor, OpenCode and ACP agents on one screen, with your own logins.
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Windows first, macOS and Linux too" src="https://img.shields.io/badge/Windows%20first-macOS%20%C2%B7%20Linux%20too-0078D6.svg">
  <img alt="Lines of code written by the developer: 0" src="https://img.shields.io/badge/lines%20written%20by%20the%20dev-0-brightgreen.svg">
  <a href="CONTRIBUTING.md"><img alt="Pull requests welcome" src="https://img.shields.io/badge/PRs-welcome-8A2BE2.svg"></a>
</p>

![The Grindhouse: a Strategist's work as a tree of one-line rows, the Orchestrator's column on the right](docs/screenshots/grindhouse.webp)

> **Full disclosure:** the developer of this app has never written a single line of its code, and has not *read* one
> either. AI agents wrote all of it, the agents reviewed it, and the agents wrote this sentence too. The developer
> mostly types wishes in Italian and drinks coffee. It works surprisingly well, which is either the point of the app or
> a warning.

## What it is

You talk to **one** chat: the **Orchestrator**. It plans, splits each job and sends the pieces to a four-role crew, each on the engine and model you choose. You watch them work side by side in the **Grindhouse**, answer only what truly needs your decision, and let a local **brain** folder capture what your agents learn along the way.

```text
                  you
                   │
            ┌──────▼───────┐
            │ Orchestrator │   plans, delegates, tracks requests, brings only your decisions
            └──────┬───────┘
       Strategist · Scout · Artisan · Sentinel             the crew, each on its own engine
                   │
   Claude Code · Codex · Cursor · OpenCode · ACP agents    your CLIs, your logins
                   │
            ┌──────▼───────┐
            │    brain     │   memory · skills · scripts · journal · artifacts in Markdown
            └──────────────┘
```

## Features

- **Orchestrator-first cockpit.** A persistent right-hand column tracks your requests automatically (`needs you`, unseen `finished` or `blocked`, `working`, `asked`) with one-click thread jump and a return bar in every open chat, plus `Ctrl+F` search, sticky **Fast** and one-shot **Plan** toggles, and an instant **Stop** button.
- **Every engine, per role.** Run Claude Code on one role, Codex on another, Cursor, OpenCode or Antigravity/ACP on a third. Manage **Agents** with per-role model presets (`Minimo`, `Base`, `Massimo`), model tiers and Code Mode, and pat or whack a role's little person to give quick feedback.
- **Plans you can see.** Complex work becomes a live map on the **Plans** page managed through the Orchestrator: you approve, start, adjust or stop steps with tolerant time estimates and progress bars that turn green as the crew finishes.
- **Only the questions nobody else can answer.** Questions climb one level at a time (worker → Strategist → Orchestrator → you) with inline visuals, slides, before/after comparisons, and 2–4 short choices or a free reply. A `permissions.json` file in your brain decides what waits for your click, while production, databases and cloud writes always ask you first.
- **No collisions, no leftovers.** Writing agents run in isolated git worktrees, lifecycle scans stay `O(N)` with indexed SQLite runs and page-painted SVG sprites compiled to CSS `@keyframes` (paused when off screen), and finished chats clean up what they started.
- **A real browser and voice.** QA agents drive your test environment in a side-by-side tab and bring back screenshots; local dictation, voice conversation, call **Recordings**, and **Remote Mode** over Telegram or `claude.ai/code` keep you connected away from the desk.

<p align="center"><img src="docs/screenshots/plan.webp" alt="A Strategist's plan on the Plans page: its steps in turns with role and preset, Approve and start above them" width="720"></p>

## Your brain

**second-brain** stores everything durable in a plain Markdown folder you own — your **brain** — instead of hiding knowledge inside chat histories or vendor clouds. You point the app at any folder (a clean starter template ships in `brain-template/`), and every agent reads and writes the same structured files.

### What lives inside

- **Memory (`now.md`, `me.md`, `ideas.md`, `ai-errors.md`, `agents/*/memory.md`).** Open-thread trackers so abandoned chats never lose state, personal preferences and safety rules, ideas, logged AI mistakes, and per-role or shared Markdown notes (`brain.json` can also surface a daily opening card on the home page).
- **Skills (`.agents/skills/`, linked to `.claude/skills/`).** Portable `SKILL.md` instruction packages with bundled `scripts/`, `references/` and `assets/` shared across Claude, Codex and Cursor. Edit any file in **Memory → Skills**, inspect per-role usage, and revert any edit from its history.
- **Scripts & Queries (`scripts/`, `queries/`).** Tested, reusable Node scripts and saved SQL/KQL/GraphQL queries that agents invoke directly at zero reasoning tokens instead of rediscovering commands from scratch.
- **Journal (`journal/`).** An append-only daily log where finished runs, decisions, friction and lessons land automatically as structured lines.
- **Artifacts.** Reports, documents and plans you ask an agent to produce are registered with `artifact_save` and indexed with previews and version history under **Memory → Artifacts**.

### How agents read and write it

- **Read on demand, never dumped wholesale.** At launch, a role reads its scoped memory (`memory_recall`) as quoted data and loads only the skills relevant to the task; during work, agents search the brain by meaning and keywords (`brain_search`) or list available tools (`brain_scripts`, `brain_queries`).
- **Safe, bounded writes with Undo.** Small direct updates (`brain_edit`, up to 3 files and 40 lines) commit straight into the brain's local git repository with a 24-hour **Undo**. Larger or cross-cutting lessons are queued via `memory_propose` so you review them as swipeable cards in **Memory** before they stick.
- **Strict boundaries.** Permissions, hooks, **Settings**, production commands and messages for external people never change automatically without your explicit approval.

### How maintenance keeps it healthy

**Maintenance** runs only when you trigger it (one click in the top bar or on **Memory**). It tidies stale memories and skill files in the background, then uses your strongest model to review chats, work threads and logged friction since the last run. Instead of silently rewriting your prompts, it surfaces concrete proposals in **Memory → Proposals** — each with a clear **reason**, supporting evidence, and a one-click **Undo** (every applied change stays inspectable in **Trends**).

<p align="center"><img src="docs/screenshots/memory.webp" alt="Memory page with proposals deck, skills and files in the brain" width="720"></p>

<p align="center"><img src="docs/screenshots/maintenance.webp" alt="Maintenance completion notice over the Memory page" width="720"></p>

<p align="center"><img src="docs/screenshots/artifacts.webp" alt="Artifacts gallery in Memory showing saved reports, previews and versions" width="720"></p>

## Meet the crew

The Orchestrator delegates work to four fixed specialist roles — no custom role sprawl; new know-how becomes a skill instead:

| Character | Role | Does |
|---|---|---|
| <img src="docs/screenshots/crew-orchestrator.webp" width="88" height="74" alt="Orchestrator animated character"> | **Orchestrator** | Your single entry. Routes work, tracks requests, manages plans, answers crew questions, and brings only your decisions. |
| <img src="docs/screenshots/crew-strategist.webp" width="88" height="74" alt="Strategist animated character"> | **Strategist** | Turns a multi-part goal into a step-by-step plan, waits for your approval, and launches the crew and its reviews. |
| <img src="docs/screenshots/crew-scout.webp" width="88" height="74" alt="Scout animated character"> | **Scout** | Finds and verifies facts across code, logs, docs and the browser. Reads only; never modifies anything. |
| <img src="docs/screenshots/crew-artisan.webp" width="88" height="74" alt="Artisan animated character"> | **Artisan** | Builds changes, writes docs, brain notes and external message drafts (sent only with your approval), and proves they work. |
| <img src="docs/screenshots/crew-sentinel.webp" width="88" height="74" alt="Sentinel animated character"> | **Sentinel** | Reviews diffs and runs checks in a fresh session with independent eyes. Trusts nothing. |

## Also on board

- **Trends & Log.** Token costs, quality metrics, repeated requests, maintenance history with undo, and a live structured event log.
- **Brain Map.** Interactive 3D and 2D **Map** linking your brain's notes, skills and scripts.
- **Leisure & Settings.** Searchable **Settings** (engines, connectors, worktrees, voice, shortcuts), a curated multi-edition **News** reader, and **Chess** against the animated crew.

## Quick start

No installer yet: it runs from source. The easy way: open the AI agent you already trust (Claude Code, Codex, Cursor…) in an empty folder and give it this:

```text
Clone https://github.com/lampi1/second-brain.git and set it up for me to use on this computer, following its README.md
(AGENTS.md is only for agents that change the app's code). Check that git and Node.js 22 or newer are installed and
install what is missing the right way for my operating system (ask me before anything that needs admin rights). Then
run `npm run setup` and `npm run build`, and `npm run doctor -- --dev`: tell me in plain words what is still missing,
such as a login to `claude`, `codex` or Cursor's `agent`. Finally start the app with a visible window (`npm start`,
not hidden), in the background so it keeps running after you are done, or tell me to run `npm start` myself.
```

Or by hand, with git and Node.js 22 or newer, after logging in to at least one of `claude`, `codex` or Cursor's `agent`:

```sh
git clone https://github.com/lampi1/second-brain.git
cd second-brain
npm run setup             # pinned dependencies, the Electron binary, the git hooks
npm run build
npm run doctor -- --dev   # says in plain words what is still missing
npm start
```

Lost? Ask the Orchestrator. It knows the app inside out and changes any setting for you, with an Undo.

## Docs

- [AGENTS.md](AGENTS.md) — guide for AI agents working on this repo
- [Vision](docs/VISION.md) — north star and design principles
- [Architecture](docs/architecture.md) — process layout, IPC, and subsystems
- [Decisions (ADRs)](docs/adr/README.md) — architecture decision records
- [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and checks, and [AGENTS.md](AGENTS.md) if an AI agent is writing the patch.

Agents run commands on your machine with the permissions you give them: read what they propose before you approve it, and check your vendors' terms before using a subscription.

## License

[MIT](LICENSE). Third-party notices in [NOTICE](NOTICE): the chess engine, Stockfish, is a separate GPLv3 program shipped unmodified in `vendor/stockfish/`.
