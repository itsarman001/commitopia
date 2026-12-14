# Development Log

## 2026-12-13 — Phase 0: Setup & Documentation Foundation

- **What was done:**
  - Configured `.npmrc` with `save-exact=true` and updated `package.json` with `engines` (`>=20`) and scripts (`typecheck`, `test`, `test:watch`, `format`, `format:check`).
  - Added `.env.example` (`GITHUB_TOKEN=`) and updated `.gitignore` (`!.env.example`) so `.env.example` is tracked while `.env.local` stays ignored.
  - Checked npm registry stats (weekly downloads, last release date, dependencies) for all 9 allowed packages and installed exact versions via `pnpm`.
  - Created folder structure: `components/{landing,world,ui}`, `lib/{github,world-engine}`, `public/assets/{buildings,terrain,trees,decorations}`.
  - Added Prettier config (`.prettierrc`, `.prettierignore`) and Vitest config (`vitest.config.ts` with `@/` alias).
  - Created `docs/DECISIONS.md` (`D-001`–`D-005`), `docs/DEVLOG.md`, `docs/WORLD_MAPPING.md`, and updated `README.md` + `docs/plan.md` to use `pnpm`.
- **Files created/changed:** `.npmrc`, `.env.example`, `.gitignore`, `.prettierrc`, `.prettierignore`, `vitest.config.ts`, `package.json`, `pnpm-lock.yaml`, `README.md`, `docs/plan.md`, `docs/DECISIONS.md`, `docs/DEVLOG.md`, `docs/WORLD_MAPPING.md`, and `.gitkeep` placeholders.
- **Commands run:** npm registry metadata check script, `pnpm add`, `pnpm add -D`, `pnpm audit` (0 vulnerabilities), `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- **Problems hit & fixed:** `.gitignore`'s `.env*` wildcard would have ignored `.env.example`; fixed by adding `!.env.example`.
- **Tests added:** None yet (Vitest configured; tests begin in Phase 1).
- **What's next:** Phase 1 — implement `lib/world-engine/types.ts`, `lib/github/*`, `app/api/github/route.ts`, and Phase 1 tests.

## 2026-12-13 — Phase 1: Data Layer & `/api/github`

- **What was done:**
  - Defined `NormalizedGitHubData`, `WorldConfig`, and matching Zod schemas in `lib/world-engine/types.ts`.
  - Implemented `@octokit/graphql` client and error classifier (`lib/github/client.ts`), rolling 12-month contribution calendar + streak calculator (`lib/github/contributions.ts`), single-query public repo fetcher + top-40 selector (`lib/github/repositories.ts`), language aggregator (`lib/github/languages.ts`), and orchestrator (`lib/github/fetch-user.ts`).
  - Implemented `GET /api/github?username=...` in `app/api/github/route.ts` with Zod username validation, server-only `GITHUB_TOKEN`, error mapping (400/404/429/502), and `Cache-Control: s-maxage=3600, stale-while-revalidate`.
  - Added 15 unit tests in `tests/github-layer.test.ts` covering validation, streaks, language aggregation, repo capping, empty/missing profiles, rate-limit classification, and route responses.
  - Logged decisions `D-006`–`D-008` in `docs/DECISIONS.md` and ticked Phase 1 items in `docs/plan.md`.
- **Files created/changed:** `lib/world-engine/types.ts`, `lib/github/{client,contributions,repositories,languages,fetch-user}.ts`, `app/api/github/route.ts`, `tests/github-layer.test.ts`, `docs/{DECISIONS,DEVLOG,plan}.md`.
- **Commands run:** `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (15 passed).
- **Problems hit & fixed:** Initial Vitest mock for `GraphqlResponseError` missed `method: "POST"` and a non-empty `locations` tuple; fixed mock types without `any`.
- **Tests added:** `tests/github-layer.test.ts` (15 tests).
- **What's next:** Phase 2 — implement the pure deterministic world engine (`lib/world-engine/*`), fixture JSONs, and engine tests.

## 2026-12-13 — Phase 2: Pure Deterministic World Engine & Fixtures

- **What was done:**
  - Implemented pure PRNG and dual FNV-1a seed derivation (`lib/world-engine/prng.ts`) with `GENERATOR_VERSION = "1.0.0"` and zero `Math.random` or wall-clock usage.
  - Implemented bounded terrain generation with `simplex-noise` and structure pad flattening (`lib/world-engine/terrain.ts`), building blueprint mapping + 12-language style table (`lib/world-engine/buildings.ts`), star/fork milestone structures (`lib/world-engine/landmarks.ts`), jittered-grid non-overlapping layout (`lib/world-engine/layout.ts`), streak/active-day vegetation (`lib/world-engine/vegetation.ts`), and `generate()` orchestrator (`lib/world-engine/generator.ts`).
  - Added fixture JSONs (`tests/fixtures/{empty-user,typical-user,huge-user}.json`) and 6 world-engine tests (`tests/world-engine.test.ts`) verifying determinism, username seed uniqueness, empty/huge bounds, non-overlap, schema validation, and engine purity.
  - Updated `docs/WORLD_MAPPING.md` with exact formulas/tables, logged `D-009`–`D-012` in `docs/DECISIONS.md`, and ticked Phase 2 items in `docs/plan.md`.
- **Files created/changed:** `lib/world-engine/{prng,terrain,buildings,landmarks,layout,vegetation,generator}.ts`, `tests/fixtures/{empty-user,typical-user,huge-user}.json`, `tests/world-engine.test.ts`, `docs/{WORLD_MAPPING,DECISIONS,DEVLOG,plan}.md`.
- **Commands run:** `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (21 passed), `pnpm build` (passed with network access for `next/font/google`), `pnpm audit` (0 vulnerabilities), and live curl checks against `localhost:3000/api/github` (`400` on invalid username; `502` until `GITHUB_TOKEN` is set in `.env.local`).
- **Problems hit & fixed:** Replaced an initial constant import from `lib/github/repositories` in `generator.ts` with a local `MAX_BUILDINGS = 40` constant so `lib/world-engine/` stays completely decoupled from `lib/github/`.
- **Tests added:** `tests/world-engine.test.ts` (6 tests across 3 JSON fixtures).
- **What's next:** Phase 3 — build the flat 2D debug renderer to inspect generated layouts visually before isometric PixiJS rendering.

## 2026-12-13 — Phase 3: Flat Debug Renderer & Layout Iteration

- **What was done:**
  - Added `GET /api/world` (`app/api/world/route.ts`) returning `{ world, stats }` (`WorldApiResponseSchema`) for `?username=` and dev-only `?fixture=empty|typical|huge`, keeping `/api/github` intact (`D-013`).
  - Added `app/world/page.tsx` with `<Suspense>` and `components/world/WorldViewer.tsx` handling loading, `400`/`404`/`429`/`502` friendly errors, dev fixture picker, and `d`-key `DebugOverlay` (`components/world/DebugOverlay.tsx`).
  - Implemented `components/world/FlatDebugCanvas.tsx` using `next/dynamic(..., { ssr: false })`, PixiJS v8 async init with StrictMode unmount cancellation, and pure `Graphics` rendering for tiles, buildings, trees, flora, landmarks, and community structures.
  - Inspected generated ASCII maps for all 3 fixtures and iterated on `lib/world-engine/` (`D-014`): switched `layout.ts` to center-outward radial anchors, added `carveTownPaths` in `terrain.ts`, excluded `"path"` tiles from vegetation, added `BuildingConfig.pushedAt`, and bumped `GENERATOR_VERSION` to `"1.1.0"`.
- **Files created/changed:** `app/api/world/route.ts`, `app/api/github/route.ts`, `app/world/page.tsx`, `components/world/{WorldViewer,FlatDebugCanvas,DebugOverlay}.tsx`, `lib/github/validation.ts`, `lib/fixtures/load-fixture.ts`, `lib/world-engine/{types,buildings,prng,terrain,layout,vegetation,generator}.ts`, `tests/{world-engine,world-route}.test.ts`, `docs/{WORLD_MAPPING,DECISIONS,DEVLOG,plan}.md`.
- **Commands run:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (25 passed), `pnpm build`.
- **Problems hit & fixed:** React 19 ESLint rule `react-hooks/set-state-in-effect` flagged synchronous `setState` in `WorldViewer`; resolved by deriving loading state from `fetchState.queryKey !== activeQuery`.
- **Tests added:** `tests/world-route.test.ts` (4 tests) and path/vegetation/`pushedAt` assertions in `tests/world-engine.test.ts`.
- **What's next:** Phase 4 — implement `lib/render/` projection helpers, `WorldRenderer`, `pixi-viewport` camera, isometric renderer, repo side panel, stats panel, and performance pass.

## 2026-12-13 — Phase 4: Isometric PixiJS Renderer & Interactive World

- **What was done:**
  - Added pure projection helpers in `lib/render/iso.ts` (`gridToScreen`/`screenToGrid`, 64x32 tile constants, painter's-order depth keys, world screen bounds, camera fit, rectangle culling, hex shading) with 6 unit tests in `tests/iso-projection.test.ts`.
  - Implemented `WorldRenderer` (`lib/render/world-renderer.ts`) on PixiJS v8 + `pixi-viewport` v7: chunked cached terrain, extruded buildings, depth-sorted vegetation/landmarks/community structures, hover and click selection, camera pan/zoom/reset, viewport culling, FPS/culling metrics, and a typed event emitter (`select`, `hover`, `tileHover`, `metrics`).
  - Added procedural placeholder art in `lib/render/iso-shapes.ts` (tile diamonds with skirts, building facades/windows, monuments, plazas, trees, bushes, flowers).
  - Added `components/world/IsometricWorldCanvas.tsx` (client-only dynamic wrapper, StrictMode-safe init/teardown, `matchMedia` reduced-motion tracking) and rewired `WorldViewer` with isometric default, flat debug toggle, reset view, keyboard-accessible repo picker, debug overlay, and friendly loading/error states.
  - Added `StatsPanel` (contributions, active days, best streak, top languages, repo-cap notice, empty-state copy) and `RepoSidePanel` (repo details, language/style/floors, star/fork/pushed date, GitHub link, Escape close, focus restore, `aria-live`).
  - Logged `D-015`–`D-017`, ticked Phase 4 in `docs/plan.md`, and updated README MVP checkboxes.
- **Files created/changed:** `lib/render/{iso,iso-shapes,world-renderer}.ts`, `components/world/{IsometricWorldCanvas,RepoSidePanel,StatsPanel,WorldViewer,FlatDebugCanvas,DebugOverlay}.tsx`, `tests/iso-projection.test.ts`, `README.md`, `docs/{DECISIONS,DEVLOG,plan}.md`.
- **Commands run:** `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (31 passed), `pnpm build`, `pnpm audit` (0 vulnerabilities), plus a headless Chrome/CDP screenshot + interaction harness and a GPU profile run.
- **Problems hit & fixed:**
  - Switching views before the flat canvas finished `app.init()` destroyed a partially initialized Pixi app; added an `initialized` guard and guarded teardown in `FlatDebugCanvas`.
  - Pixi's `ticker.FPS` reported a stale `60` while ticker callbacks actually ran at the compositor rate; replaced it with an explicit 500 ms frame-count window in `WorldRenderer` metrics.
  - `cacheAsTexture()` ran before terrain chunks were attached to the render tree, leaving the vector batches re-rendered each frame; moved caching after `addChild`.
  - Headless SwiftShader initially measured ~2 fps; relaunched Chrome with hardware ANGLE. This environment still caps `requestAnimationFrame` well below 60 (a blank Pixi stage idles around 28 fps and a raw WebGL clear around 50 fps), so absolute FPS is environment-limited: huge fixture measured ~25 fps idle, ~23 fps while dragging, and ~24 fps while zooming; typical fixture ~30 fps. Culling metrics and the absence of console errors were used as the meaningful renderer checks.
- **Tests added:** `tests/iso-projection.test.ts` (6 tests for tile projection, inverse projection, depth ordering, bounds/shading, camera fit clamping, and padded culling).
- **What's next:** Phase 5 — landing page, `/world?username=...` polish, responsive layout, and friendly empty/error states.

## 2026-12-14 — Phase 5: Landing Page, Responsive World UI & Friendly States

- **What was done:**
  - Updated `app/layout.tsx` metadata (`title` template and Commitopia description) and `app/globals.css` dark theme variables + Geist Sans/Mono font styling.
  - Added `normalizeUsernameInput` in `lib/github/validation.ts` (handles whitespace, leading `@`, and `github.com/` profile URL prefixes) with unit tests in `tests/github-layer.test.ts`.
  - Built `components/landing/UsernameForm.tsx` (hero & compact variants, client-side Zod validation, inline `role="alert"` error feedback, example username chips, `useTransition` loading state, keyboard accessibility) and replaced the boilerplate `app/page.tsx` with the Commitopia landing page (tagline, username form, example usernames, mapping cards, dev fixture links in non-production, and private contributions note).
  - Updated `app/world/page.tsx` with static metadata and enhanced `components/world/WorldViewer.tsx`, `StatsPanel.tsx`, `RepoSidePanel.tsx`, and `DebugOverlay.tsx`: added header compact username switcher, dynamic `document.title`, friendly recovery actions (`UsernameForm` on 400/404, `Try again` retry on 429/502, `Back to home`), explicit zero-contribution and private-data notes, collapsible `StatsPanel`, and `<main>`-scoped responsive positioning to prevent mobile overlap.
  - Logged `D-018` in `docs/DECISIONS.md`, ticked Phase 5 in `docs/plan.md`, and checked off the landing page item in `README.md`.
- **Files created/changed:** `components/landing/UsernameForm.tsx`, `app/{page,layout,globals.css,world/page}.tsx`, `components/world/{WorldViewer,StatsPanel,RepoSidePanel,DebugOverlay}.tsx`, `lib/github/validation.ts`, `tests/github-layer.test.ts`, `README.md`, `docs/{DECISIONS,DEVLOG,plan}.md`.
- **Commands run:** `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (32 passed), `pnpm build`, plus headless Chrome CDP verification covering landing validation, `/world?fixture=typical` & `empty`, repo panel Escape close, stats collapse, 375x667 mobile layout (`noOverlap: true`, `overflowX: false`), and `/world?username=-bad` 400 recovery.
- **Problems hit & fixed:** Initial headless test script checked enumerable `Object.keys` for React 19 fiber attachment (React 19 stores `__reactFiber$` as non-enumerable); switched check to `Object.getOwnPropertyNames`. Also cleaned up `fixed top-16` overlays into `<main>`-relative `absolute` positioning so wrapped mobile headers never overlap `StatsPanel`.
- **Tests added:** `normalizeUsernameInput` unit tests in `tests/github-layer.test.ts` (16 total in file, 32 across suite).
- **What's next:** Phase 6 — art and polish (assets in `public/assets/`, per-language building tinting, ambient animation, optional sound toggle).

## 2026-12-14 — Phase 6: Pixel-Art Sprite Atlases, Tinting, Ambient Animation & Sound

- **What was done:**
  - Created `scripts/generate-assets.mjs` (pure Node PNG + JSON atlas packer) and generated 4 nearest-neighbor isometric pixel-art atlases in `public/assets/{terrain,trees,buildings,decorations}/`: 15 terrain tiles (`grass`, `path`, `water`, `hill-1..3`), 11 flora sprites (`tree-0..3`, `bush-0..1`, `flower-0..3`, `grass-tuft-0`), 75 modular building sprites (12 styles × 3 footprints for wall/roof + 3 window overlays), and 12 decoration/particle sprites (4 landmarks, 4 community structures, smoke/sparkle/twinkle).
  - Added `lib/render/assets.ts` (`loadWorldAssets` with `scaleMode: "nearest"`, frame key resolvers, `resolveBuildingTint`, `computeBuildingSilhouette`, and `getStructureOriginOffset`).
  - Upgraded `lib/render/world-renderer.ts` to render sprite atlases with PixiJS batching, per-language building tinting, lit/unlit window sprites, and culled ambient animations (swaying trees/flora, chimney smoke on smokestack styles, twinkling lit windows, water sparkles) gated by `prefers-reduced-motion`.
  - Added `lib/audio/ambient-sound.ts` (`AmbientSoundController`) and a `Sound: Off / On` toggle (off by default) in `components/world/WorldViewer.tsx`.
  - Added 5 atlas coverage & silhouette tests in `tests/render-assets.test.ts` and logged `D-019` in `docs/DECISIONS.md`.
- **Files created/changed:** `scripts/generate-assets.mjs`, `public/assets/{buildings,decorations,terrain,trees}/*`, `lib/render/{assets,world-renderer}.ts`, `lib/audio/ambient-sound.ts`, `components/world/WorldViewer.tsx`, `tests/render-assets.test.ts`, `docs/{DECISIONS,DEVLOG,plan}.md`.
- **Commands run:** `node scripts/generate-assets.mjs`, `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (37 passed), `pnpm build`, plus headless Chrome CDP verification (`typical` ~56 fps, `huge` ~44 fps, zero failed asset requests, zero warnings/exceptions, `Sound: On` toggle confirmed).
- **Problems hit & fixed:** Initial `AmbientSoundController.start()` awaited `ctx.resume()`, which could stall toggling when no audio sink is available (e.g., headless Chrome); switched to non-blocking `void ctx.resume().catch(() => {})`.
- **Tests added:** `tests/render-assets.test.ts` (5 tests validating every atlas frame key, tint shading, and building silhouette hit polygon).
- **What's next:** Phase 7 — share and download (`Download as PNG`, branded watermark, `/world/[username]` route, dynamic OG images, share controls).

## 2026-12-14 — Phase 7: Share & Download

- **What was done:**
  - Added `WorldRenderer.exportSnapshotCanvas()` using PixiJS v8 `renderer.extract.canvas({ target: stage, frame: screen, clearColor: "#090f1d", resolution: min(DPR, 2) })`, temporarily hiding the hover highlight.
  - Added `lib/render/snapshot.ts`: pure `computeSnapshotDimensions`, `formatSnapshotSummary`, and `buildSnapshotFilename` helpers plus browser-only `composeWatermarkedSnapshot` (640px minimum width, 68px footer with diamond emblem, `Commitopia · @username`, share path, contribution/repo/best-streak summary) and `downloadCanvasAsPng`.
  - Made `/world/[username]` the canonical share route via `app/world/[username]/page.tsx` and switched `UsernameForm` navigation to it; `WorldViewer` accepts `routeUsername` while keeping `?username=` and dev `?fixture=` support.
  - Added `app/world/[username]/opengraph-image.tsx` (dynamic, token-gated 3.5s GitHub fetch with deterministic fallback island), `lib/render/og-preview.ts` (`buildOgBuildingPreviews` projection helper), and `app/opengraph-image.tsx` for the landing page.
  - Added header controls to `WorldViewer`: `Download PNG` (isometric only) with exporting/saved states, `Copy link` with clipboard fallback and status, and `Share` using `navigator.share` with a Twitter/X intent fallback. Added `metadataBase` resolution in `app/layout.tsx`.
  - Logged `D-020`, ticked Phase 7 in `docs/plan.md`, and updated `README.md` MVP/project structure.
- **Files created/changed:** `app/{layout,opengraph-image}.tsx`, `app/world/[username]/{page,opengraph-image}.tsx`, `components/landing/UsernameForm.tsx`, `components/world/{IsometricWorldCanvas,WorldViewer}.tsx`, `lib/render/{world-renderer,snapshot,og-preview}.ts`, `lib/github/validation.ts`, `tests/{snapshot,og-preview,github-layer}.test.ts`, `README.md`, `docs/{DECISIONS,DEVLOG,plan}.md`.
- **Commands run:** `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (44 passed), `pnpm build`, `pnpm audit`, plus headless Chrome CDP verification against `pnpm dev` with `?fixture=typical`: loaded `@octocat`, copy link returned `http://localhost:3001/world?fixture=typical` and showed `Copied!`, Download PNG produced `commitopia-octocat.png` (780x384 = 780x316 stage + 68px footer) with visible watermark, and zero console errors. Verified `/`, `/world`, `/world/octocat`, `/opengraph-image`, and `/world/octocat/opengraph-image` all return 200 in production; inspected both 1200x630 OG PNGs.
- **Problems hit & fixed:** Satori attempted to download a dynamic font for the `◆` glyph, logging `Failed to download dynamic font`; replaced it with a CSS-rotated square in both OG images. `pnpm build` warned that `metadataBase` was unset; added the env-driven `resolveSiteUrl()` helper. Prettier initially failed on both OG files; reformatted. Route params were also passed through `decodeURIComponent` unconditionally, which could throw on malformed `%` segments and crash metadata/preview rendering; added `safeDecodeRouteSegment`.
- **Tests added:** `tests/share-download.test.ts` (6 tests) covering footer dimensions, upscaling, zero-size guards, summary pluralisation, filename sanitisation, and OG preview projection/sorting.
- **What's next:** Phase 8 — hardening and launch (cache/rate-limit bursts, `generatorVersion` changelog, top-N explanation, monitoring, Lighthouse/mobile, README screenshot/LICENSE, launch post).

## 2026-12-15 — Visual Pass: Paper-and-Ink Field Atlas

- **What was done:**
  - Replaced the dark slate/emerald dashboard styling with a warm paper-and-ink design system (`D-021`). Added shared color tokens in `app/globals.css` and `lib/render/theme.ts`, used by Tailwind, the PNG export footer, OG images, and renderer fallbacks.
  - Loaded Young Serif (display) and Karla (UI) through `next/font`, set natural 400-weight serif headings, and bundled static OFL fonts in `assets/fonts/` for `next/og`.
  - Rebuilt `app/page.tsx` as an editorial cover: wordmark header, headline, single username row, a wide `public/sample-world-island.png` sample strip with an `@octocat` / contribution caption, a field-guide definition list for the GitHub-to-world mappings, and a one-line footer. Removed the card grid, badge pills, eyebrow labels, and arrow links.
  - Restyled `UsernameForm`, `WorldViewer`, `StatsPanel`, `RepoSidePanel`, `DebugOverlay`, and `FlatDebugCanvas` as paper slips with small radii and quiet text actions. Kept Download PNG as the single solid primary button.
  - Simplified viewer states: renderer toggle, Reset view, Share, Sound, and Debug only appear when a world exists; secondary controls collapse on small screens and stats start collapsed on mobile.
  - Muted the generated sprite palette toward moss, sage, clay and water in `scripts/generate-assets.mjs` and regenerated all four atlases; updated flat-map debug colors and renderer fallbacks to match.
  - Rewrote the exported PNG watermark as a paper footer (86px) with ink wordmark, muted handle/share path, `contributions across N repositories`, and a separate best-streak line.
  - Restyled both OG routes with the shared palette and bundled fonts.
- **Files created/changed:** `app/{page,layout,globals.css,opengraph-image}.tsx`, `app/world/[username]/opengraph-image.tsx`, `components/landing/UsernameForm.tsx`, `components/world/{WorldViewer,StatsPanel,RepoSidePanel,DebugOverlay,FlatDebugCanvas}.tsx`, `lib/render/{theme,og-fonts,snapshot,iso-shapes,world-renderer}.ts`, `scripts/generate-assets.mjs`, `public/assets/*`, `public/sample-world-island.png`, `assets/fonts/*`, `tests/snapshot.test.ts`, `README.md`, `docs/{DECISIONS,DEVLOG,plan}.md`.
- **Commands run:** `node scripts/generate-assets.mjs`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (44 passed), `pnpm build`, `pnpm audit`, plus headless Chrome captures of landing, world viewer, repo panel, debug overlay, flat map, error state, and 390px mobile layouts; both OG routes verified as 1200×630 PNGs.
- **Problems hit & fixed:**
  - The Next image optimizer kept serving the old bright-blue sample from its disk cache even after the PNG changed and the cache directory was cleared. Renaming the asset to `sample-world-island.png` produced a new optimized URL and fixed it.
  - Satori threw `TypeError: Cannot read properties of undefined (reading '256')` for the variable Karla TTF and for multi-weight font arrays mixing variable/static files. Replaced it with static `Karla-Regular.ttf` and `Karla-SemiBold.ttf` and registered both weights explicitly.
  - Generated atlas JSON lacked a trailing newline and failed `format:check`; the generator now writes one.
  - Mobile header controls crowded the wordmark and covered the world; hid nonessential actions below `sm`/`md` and defaulted the stats panel to collapsed on mobile.
- **Tests added:** Updated `tests/snapshot.test.ts` expectations for the new summary copy and the extracted `formatSnapshotStreak`; the suite remains 44 tests across 7 files.
- **What's next:** Phase 8 — hardening and launch (load/rate-limit checks, generator changelog, top-N explanation, monitoring, Lighthouse/mobile, LICENSE, launch post).
