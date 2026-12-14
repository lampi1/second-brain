# ADR 0391 · Matte-black surfaces, bundled Inter and JetBrains Mono fonts, and automatic meteorological seasonal accents

Date: 2026-12-14 · Status: accepted (owner, issue #516: matte neutral black surfaces, offline Inter Variable + JetBrains Mono Variable fonts, automatic meteorological 4-season accents with no manual selector, zero purple/violet, calm preset and animations preserved) · Amends: ADR 0366 (surfaces, accent, typography)

Closes #516

## Context

- The dark theme carried blue-slate surfaces (`#101114`–`#30333c`), a periwinkle/indigo primary accent (`#8fa3ff`), a separate purple Orchestrator identity (`--violet: #b892ff`), and purple/indigo accents in the opening splash, brand marks, code viewer, charts, and demo artifacts.
- Typography relied on system Segoe UI Variable and Cascadia Mono, with several components overriding `font-family` directly.

## Decision

1. **Matte-black neutral surfaces (`src/renderer/styles/tokens.css`, `src/main/window.ts`)**:
   - Neutral matte-black palette: `--bg: #09090b`, `--bg-2: #0e0e10`, `--surface: #131315`, `--surface-2: #19191c`, `--surface-3: #222226`, `--surface-4: #2b2b30`, borders `#1e1e21` / `#29292d` / `#38383d` / `#6c6c73`, text `#f4f4f5` / `#b4b4bc` / `#8c8c96` / `#dfdfe5`, Orchestrator `#0c0c0e` / `#141417` / `#161619` / `#212125` / `#323238`.
   - `src/main/window.ts` sets `backgroundColor: '#09090b'` to prevent a blue-slate flash before first paint.
2. **Offline bundled fonts (`package.json`, `src/renderer/main.tsx`, `NOTICE`, `scripts/build.mjs`)**:
   - Runtime dependencies pinned to exact versions published ≥ 14 days before install: `@fontsource-variable/inter` `5.3.0` (OFL-1.1, published 2026-07-19) and `@fontsource-variable/jetbrains-mono` `5.3.0` (OFL-1.1, published 2026-07-19).
   - Both packages are imported in `src/renderer/main.tsx` so Vite bundles the `.woff2` assets locally under `default-src 'self'` CSP, with their OFL-1.1 entries in `NOTICE` and license files copied to `out/licenses/` in `scripts/build.mjs`.
   - Font stacks include both exact `@font-face` names (`"Inter Variable"`, `"JetBrains Mono Variable"`) and non-variable + system fallbacks, with OpenType features (`"cv02"`, `"cv03"`, `"cv04"`, `"cv11"`) and tracking tokens (`--track: -0.008em`, `--head-track: -0.02em`).
3. **Automatic meteorological 4-season accents (`src/renderer/lib/season.ts`, `src/renderer/App.tsx`, `src/renderer/components/OverlayApp.tsx`)**:
   - `seasonOf(ms)` / `useSeason()` maps local meteorological months via `lib/clock.ts` (`useDayStart`, respecting `freezeClock`):
     - `winter` (Dec–Feb): `#56bdf4` / `#82d1fa` / `--on-accent: #06131c` (also `:root` default).
     - `spring` (Mar–May): `#47ccb9` / `#72e0d0` / `--on-accent: #051614`.
     - `summer` (Jun–Aug): `#f48860` / `#f8a789` / `--on-accent: #1c0b04`.
     - `autumn` (Sep–Nov): `#eba93b` / `#f5c264` / `--on-accent: #181002`, shifting `--amber` to `#ff8642` (`--on-amber: #1f0c02`) to keep status amber distinct from the amber accent.
   - `data-season` is set on `document.documentElement`; all `--accent*` tokens stay exclusively in `styles/tokens.css` and `styles/appearance.css` (`test/unit/accent-scope.test.ts`). No manual season selector is added. `VisualBlock.tsx` observes `data-season` and `data-appearance` alongside `data-theme`.
4. **Zero purple/violet cleanup and calm preservation**:
   - `--violet` and `--violet-bg` alias `var(--accent)` and `var(--accent-bg)`; remaining purple/indigo hexes and non-token font overrides across `src/` are replaced with token references or neutral/palette-aligned colors.
   - The `calm` appearance preset in `styles/appearance.css` keeps its surfaces and teal accent while inheriting the Inter Variable font stack.

## Consequences

- Every seasonal palette, the `calm` appearance, and all renderer CSS rules with explicit foreground and background pass WCAG 2.2 AA contrast in `test/unit/tokens-contrast.test.ts`.
- `npm run check:quick` and `npm run check:branch` require refreshed README screenshots when global style tokens change (`test/shots/readme.spec.ts`), which run after UI approval.
