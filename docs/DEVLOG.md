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
