# Architecture & Design Decisions

Newest entries are at the bottom. Never edit old entries; if a decision changes, add a new entry and mark the old one `superseded by D-xxx`.

### D-001: Use pnpm with exact dependency pinning

- **Date:** 2026-12-13
- **Phase:** 0
- **Context:** The project needed a deterministic package manager and lockfile policy across local dev and CI/Vercel.
- **Options considered:**
  - `npm` with `package-lock.json`
  - `pnpm` with `pnpm-lock.yaml` and `save-exact=true`
- **Decision:** Use `pnpm` exclusively (`packageManager: "pnpm@12.28.0"`), add `.npmrc` with `save-exact=true`, and commit `pnpm-lock.yaml`.
- **Why:** Prevents accidental `^`/`~` drift across installs, keeps installs fast, and aligns with the project's determinism goals.
- **Consequences:** All contributors and CI scripts must run `pnpm` (never `npm` or `yarn`).
- **Status:** accepted

### D-002: Strict dependency allowlist and pre-install audit

- **Date:** 2026-12-13
- **Phase:** 0
- **Context:** Needed runtime and dev libraries for PixiJS rendering, GitHub GraphQL, deterministic PRNG/noise, schema validation, formatting, and testing without bloating the dependency tree.
- **Options considered:**
  - Install only the curated allowlist (`pixi.js`, `pixi-viewport`, `@octokit/graphql`, `seedrandom`, `simplex-noise`, `zod`, `vitest`, `@types/seedrandom`, `prettier`)
  - Add extra helper libraries (e.g., date libs, Lodash, Poisson sampling up front)
- **Decision:** Install only the allowlist with exact versions (`pixi.js@8.23.0`, `pixi-viewport@7.1.0`, `@octokit/graphql@9.0.6`, `seedrandom@3.0.5`, `simplex-noise@4.0.3`, `zod@4.6.7`, `vitest@5.1.2`, `@types/seedrandom@3.0.8`, `prettier@3.10.2`), and write Commitopia-specific logic by hand.
- **Why:** Keeps supply-chain surface small (`pnpm audit` reports 0 vulnerabilities). Note: `seedrandom@3.0.5` was last released in 2019-09-17 because it is feature-complete (0 deps, ~14.9M weekly downloads); `zod@4.6.7` and `vitest@5.1.2` are current majors.
- **Consequences:** Layout, mapping rules, and streak logic live directly in `lib/` with full type safety and zero hidden library quirks.
- **Status:** accepted

### D-003: Jittered grid as the v1 layout algorithm

- **Date:** 2026-12-13
- **Phase:** 0
- **Context:** `docs/plan.md` listed jittered grid, Poisson-disc sampling, and road networks for placing buildings.
- **Options considered:**
  - Jittered grid with explicit bounding-box collision checks
  - Poisson-disc sampling (`poisson-disk-sampling`)
  - Procedural road network
- **Decision:** Start with a deterministic jittered grid (`lib/world-engine/layout.ts`), adding collision checks and bounds clamping so structures never overlap.
- **Why:** Fast to implement, predictable spacing, and easy to tune during Phase 3's flat debug renderer.
- **Consequences:** If the debug renderer shows overly grid-like neighborhoods, we can introduce `poisson-disk-sampling` later without changing `WorldConfig`.
- **Status:** accepted

### D-004: Cap repositories at top 40

- **Date:** 2026-12-13
- **Phase:** 0
- **Context:** Accounts with hundreds of repositories would create unreadable, cluttered worlds and slow rendering.
- **Options considered:**
  - Render all repositories
  - Cap at 40 sorted by `stars` descending, then `pushedAt` descending
- **Decision:** Cap normalized `repos` at 40, ordered by `stars` descending and then `pushedAt` descending.
- **Why:** Balances visual richness with 60fps rendering performance and fits cleanly within the hard world-size cap.
- **Consequences:** Very large accounts show their 40 most notable/recently active public repositories.
- **Status:** accepted

### D-005: Rolling 12-month contribution window

- **Date:** 2026-12-13
- **Phase:** 0
- **Context:** GitHub's GraphQL `contributionCalendar` query covers at most one year at a time.
- **Options considered:**
  - Rolling 12-month window ending today (single GraphQL query)
  - Multi-year fan-out queries
- **Decision:** Query the rolling 12-month contribution calendar (`from` = 1 year before `to`) in a single GraphQL call.
- **Why:** Avoids extra GitHub API rate-limit consumption and keeps `/api/github` single-shot and fast.
- **Consequences:** Metrics (`totalContributions`, `activeDays`, `longestStreak`, `currentStreak`) reflect the past 12 months.
- **Status:** accepted

### D-006: Zod schemas as the single source of truth for data and world types

- **Date:** 2026-12-13
- **Phase:** 1
- **Context:** Both `NormalizedGitHubData` and `WorldConfig` need TypeScript types and runtime validation without drift between the two.
- **Options considered:**
  - Separate hand-written TS interfaces and Zod schemas
  - Define Zod schemas in `lib/world-engine/types.ts` and derive TypeScript types via `z.infer`
- **Decision:** Define `NormalizedGitHubDataSchema` and `WorldConfigSchema` (and sub-schemas) in `lib/world-engine/types.ts` and export `z.infer` types. Keep `languages[]` and `topLanguages[]` structured (`name`, `color`, `bytes`/`sizeBytes`, `repoCount`, `percentage`).
- **Why:** Prevents schema/type drift and gives both `/api/github` and the Phase 2 engine guaranteed JSON-serializable, runtime-validated payloads.
- **Consequences:** All additions or adjustments to world structures require updating one schema definition.
- **Status:** accepted

### D-007: Single-query GraphQL strategy, streak grace-day rule, and language aggregation scope

- **Date:** 2026-12-13
- **Phase:** 1
- **Context:** Needed to fetch contribution calendar and up to 100 public owned repositories without N+1 calls, while handling streaks and language summaries consistently.
- **Options considered:**
  - Paginate through all repositories vs. one GraphQL query (`first: 100` ordered by `STARGAZERS DESC`)
  - Strict `currentStreak` ending strictly on today vs. allowing today = 0 if yesterday > 0
  - Aggregate `topLanguages` from top-40 capped repos vs. all fetched public repos
- **Decision:**
  1. Execute exactly two parallel single-shot GraphQL queries (`contributions.ts` and `repositories.ts`, `first: 100` ordered by stars).
  2. In `computeContributionMetrics`, allow the final calendar day (`today`) to have count `0` without breaking `currentStreak` if the preceding day is `> 0`.
  3. Aggregate `topLanguages` across all fetched public repos (`<= 100`) before slicing `repos` to `MAX_REPOS = 40`.
- **Why:** Eliminates N+1 and pagination latency, matches GitHub's own streak UX early in the day, and reflects the user's broader language footprint even when repos are capped at 40.
- **Consequences:** Accounts with >100 public repos only consider their top 100 starred repos in the single query.
- **Status:** accepted

### D-008: `/api/github` validation, HTTP error mapping, and edge caching

- **Date:** 2026-12-13
- **Phase:** 1
- **Context:** `docs/plan.md` noted 500 for upstream errors while the Phase 1 spec specifies 400, 404, 429, and 502. Also needed explicit validation for GitHub username rules.
- **Options considered:**
  - Return 500 for upstream failures vs. 502 Bad Gateway
- **Decision:** Validate `?username=` with `UsernameQuerySchema` (`^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$`), map missing user to `404`, rate limits (`429`, `403` rate-limit, `RATE_LIMITED` GraphQL errors) to `429`, missing token or upstream errors to `502`, and return `Cache-Control: s-maxage=3600, stale-while-revalidate` on `200`.
- **Why:** `502` accurately distinguishes upstream GitHub/configuration failures from unhandled route crashes and matches Phase 1 acceptance criteria.
- **Consequences:** Client UI in Phase 5 can branch cleanly on `code` (`INVALID_USERNAME`, `USER_NOT_FOUND`, `RATE_LIMITED`, `UPSTREAM_ERROR`).
- **Status:** accepted

### D-009: Pure-TypeScript dual FNV-1a seed derivation

- **Date:** 2026-12-13
- **Phase:** 2
- **Context:** `createSeed` must deterministically hash username, key metrics, and `GENERATOR_VERSION` without importing Node-only `node:crypto` or relying on `Math.random`.
- **Options considered:**
  - `node:crypto` SHA-256 (Node-only)
  - Pure-TS dual 32-bit FNV-1a digest passed into `seedrandom`
- **Decision:** Compute two independent 32-bit FNV-1a digests (`hi` and `lo`) over the canonical pipe-delimited string and format as `cmtp-<version>-<16hex>`, passed to `seedrandom`.
- **Why:** Zero Node or browser API dependencies, 64-bit collision resistance across user metrics, and portable across Edge/Node/Vitest/browser.
- **Consequences:** Changing the canonical fields or hash requires bumping `GENERATOR_VERSION`.
- **Status:** accepted

### D-010: World grid sizing bounds and structure pad flattening

- **Date:** 2026-12-13
- **Phase:** 2
- **Context:** Worlds need to grow with `totalContributions` up to a hard cap while still guaranteeing space for up to 40 `4x4` buildings plus 8 landmarks/community structures even when a user has many forked/imported repos and few contributions.
- **Options considered:**
  - Size strictly from `totalContributions` alone (risks placement failure when `repos.length = 40` and `totalContributions` is low)
  - Size from `max(contributionCurve, repoCurve)` clamped to `[20, 60]` and flatten terrain under placed pads
- **Decision:** Compute `side = clamp(max(20 + floor(sqrt(totalContributions)*0.55), 20 + ceil(sqrt(repos.length)*4.5)), 20, 60)` and flatten any tile beneath a placed building/landmark/community structure to `grass` (`elevation: 0`).
- **Why:** Guarantees zero placement failures and keeps buildings on dry land while keeping max tile count at `3,600` (`60x60`) for fast JSON & rendering.
- **Consequences:** Very sparse accounts with 40 large repos still get an appropriately sized `49x49`+ town.
- **Status:** accepted

### D-011: Deterministic `lit` reference timestamp and fixed language palette

- **Date:** 2026-12-13
- **Phase:** 2
- **Context:** Using `Date.now()` to check 90-day `pushedAt` recency would break `generate(data)` determinism across days. Also needed a fixed language-to-style mapping table.
- **Options considered:**
  - Pass `now` explicitly or call `Date.now()`
  - Derive `referenceTimestampMs` from the latest date in `contributionDays` / `repos[].pushedAt`
- **Decision:** Derive `referenceTimestampMs` purely from the snapshot's own latest timestamp (`getReferenceTimestampMs`), use a 90-day window (`!isArchived`), and map 12 core languages + `Other` via `LANGUAGE_STYLE_TABLE`.
- **Why:** Guarantees `generate(data)` is a pure function whose output never drifts over time for the same `NormalizedGitHubData` input.
- **Consequences:** In live usage, the latest `contributionDays` entry is today's date, so `lit` matches real-world 90-day activity automatically.
- **Status:** accepted

### D-012: Landmark, community structure, and vegetation thresholds

- **Date:** 2026-12-13
- **Phase:** 2
- **Context:** `docs/plan.md` specified threshold-based landmarks (stars), community structures (forks), and streak/active-day vegetation without exact numbers.
- **Options considered:**
  - Single landmark/structure at a high threshold vs. progressive multi-tier unlocks
- **Decision:** Use 4 cumulative star tiers (`10`, `100`, `500`, `2000`), 4 cumulative fork tiers (`5`, `25`, `100`, `500`), streak-driven tree density (`2%–17%`, heights `1–4`), and active-day-driven flora (`2.5%–18.5%`) with a small baseline for empty profiles.
- **Why:** Lets modest accounts unlock early milestones (`10` stars, `5` forks) while rewarding major open-source maintainers with citadels and amphitheaters, and prevents empty profiles from looking barren.
- **Consequences:** Thresholds are centralized in `landmarks.ts` and `vegetation.ts` and easy to tune after Phase 3 visual inspection (with a `GENERATOR_VERSION` bump).
- **Status:** accepted

### D-013: Server-side generation via `/api/world` returning `WorldConfig` and `WorldStats`

- **Date:** 2026-12-13
- **Phase:** 3
- **Context:** Phase 3 needed to decide whether `generate(data)` runs on the client from `/api/github` or on the server in a single endpoint returning both `WorldConfig` and UI summary stats.
- **Options considered:**
  - Fetch `NormalizedGitHubData` from `/api/github` and run `generate()` in the browser
  - Modify `/api/github` in-place to return `{ world, stats }` (breaking Phase 1 contract and tests)
  - Add `GET /api/world` running `fetchNormalizedGitHubData` + `generate` + `extractWorldStats` on the server while keeping `/api/github` intact
- **Decision:** Add `GET /api/world` (accepting `?username=` and dev-only `?fixture=empty|typical|huge`) returning `{ world: WorldConfig, stats: WorldStats }` validated by `WorldApiResponseSchema`, with `Cache-Control: s-maxage=3600, stale-while-revalidate` and identical 400/404/429/502 error codes.
- **Why:** Keeps `seedrandom`, `simplex-noise`, and full 365-day `contributionDays` payloads off the client critical path, serves a single cached response to `/world`, and preserves `/api/github` backwards compatibility.
- **Consequences:** `WorldViewer` makes one request to `/api/world`; `BuildingConfig` includes `pushedAt` so repo details render without shipping `NormalizedGitHubData.repos`.
- **Status:** accepted

### D-014: Center-outward radial layout, town path network, and `GENERATOR_VERSION` 1.1.0

- **Date:** 2026-12-13
- **Phase:** 3
- **Context:** Visual inspection of the Phase 2 `1.0.0` flat maps on `typical-user` and `huge-user` showed structures scattered evenly into corners with no connecting `"path"` tiles and occasional buildings touching water pockets.
- **Options considered:**
  - Keep `1.0.0` uniform grid cells and add roads later
  - Refine `layout.ts` to center-outward radial anchors, add `carveTownPaths` in `terrain.ts`, exclude `"path"` from vegetation, and bump `GENERATOR_VERSION` to `1.1.0`
- **Decision:** Update `layout.ts` to anchor landmarks/community structures centrally with buildings radiating outward (`2`-tile margin for worlds `>= 28`), add deterministic `carveTownPaths` linking structure entrances with `"path"` tiles, add `pushedAt` to `BuildingConfig`, and bump `GENERATOR_VERSION` to `"1.1.0"`.
- **Why:** Produces cohesive towns with central plazas, readable neighborhoods, and walkable streets before starting the isometric pass.
- **Consequences:** All `1.0.0` world seeds shift to `cmtp-1.1.0-...` and `docs/WORLD_MAPPING.md` reflects the updated rules.
- **Status:** accepted

### D-015: `pixi-viewport` v7 + PixiJS v8 compatibility and the `WorldRenderer` boundary

- **Date:** 2026-12-13
- **Phase:** 4
- **Context:** Phase 4 needed camera pan/zoom on top of PixiJS while keeping React state thin and leaving room for the Phase 6 art pass and Phase 7 PNG export. The installed `pixi-viewport@7.1.0` declares a peer range of `pixi.js >= 8`, and the project pins `pixi.js@8.23.0`.
- **Options considered:**
  - Use `pixi-viewport@7.1.0` with the installed PixiJS v8
  - Hand-roll drag/wheel/pinch camera logic
  - Expose Pixi objects directly to React components
- **Decision:** Keep `pixi-viewport@7.1.0` (peer range satisfied, no new packages) and encapsulate the application, viewport, scene graph, input handlers, and camera in `WorldRenderer` (`lib/render/world-renderer.ts`). The class exposes `init()`, `load()`, `select()`, `resetView()`, `getMetrics()`, `destroy()`, and a typed `on("select" | "hover" | "tileHover" | "metrics", listener)` subscription API. React only passes `WorldConfig`, selected IDs, and callbacks through `IsometricWorldCanvas`.
- **Why:** Confirms the renderer dependency is compatible without a fork or patch; keeps Pixi/viewport imports out of server code and React state; gives future art/export work one stable surface to extend. A dev-only `window.__commitopiaRenderer` handle is exposed for console profiling.
- **Consequences:** The renderer never mutates `WorldConfig` and has no DOM/network responsibilities beyond its host element; `pixi.js`/`pixi-viewport` stay client-only via `next/dynamic(..., { ssr: false })`.
- **Status:** accepted

### D-016: 64x32 projection, painter's-order depth keys, chunked cached terrain, and viewport culling

- **Date:** 2026-12-13
- **Phase:** 4
- **Context:** A 60x60 world contains 3,600 tiles, 788 entities, and up to 40 buildings. The renderer needed deterministic overlap, bounded texture memory, and cheap movement handling on integrated GPUs.
- **Options considered:**
  - Per-frame `sortChildren` on every entity
  - Tinted sprites at arbitrary sizes
  - A single cached texture for the entire terrain
- **Decision:**
  1. Use a fixed 64x32 (2:1) diamond projection (`TILE_HALF_WIDTH = 32`, `TILE_HALF_HEIGHT = 16`, `ELEVATION_STEP = 10`).
  2. Sort entities once at build time by `(x + width / 2 + y + height / 2) * 100 + DepthLayer` (`TERRAIN`, `PATH`, `VEGETATION`, `STRUCTURE`, `HIGHLIGHT`), then insert in painter's order with `sortableChildren = false`.
  3. Split terrain into 20x20-tile chunks (max 3x3 chunks at 60x60) and `cacheAsTexture()` each chunk after it is attached to the render tree.
  4. Cull chunk/entity screen AABBs against `viewport.getVisibleBounds()` with 128 px padding, recomputed only on `moved`/`zoomed` and resizes.
  5. Fit the camera with padded `computeCameraFit`, then clamp pan/zoom to world bounds.
  6. Cap renderer resolution at `min(devicePixelRatio, 2)`.
- **Why:** Painter's order avoids a per-frame O(n log n) sort; chunked textures stay well under the 8192 px WebGL texture ceiling at DPR 2; culling only runs when the camera changes; the DPR cap bounds fill-rate cost on retina displays.
- **Consequences:** Depth ties resolve by layer, not by object identity; tall structures use padded screen bounds; the debug overlay reports visible/total entities and chunks so regressions are visible during development.
- **Status:** accepted

### D-017: React/renderer event contract, keyboard-accessible selection, and reduced motion

- **Date:** 2026-12-13
- **Phase:** 4
- **Context:** The isometric scene is a canvas, but selection, hover inspection, stats, and the repo panel need to remain usable with a keyboard and a screen reader, and camera motion must respect `prefers-reduced-motion`.
- **Options considered:**
  - Keep selection pointer-only and document it as a limitation
  - Mirror every Pixi object in React state
  - Emit coarse events from the renderer and expose a native repository picker
- **Decision:** Emit four coarse events from `WorldRenderer`: `select` (building or `null`), `hover` (building or `null`), `tileHover` (grid coordinate, terrain, label), and `metrics` (FPS/culling). `WorldViewer` renders `RepoSidePanel` and `StatsPanel` from those events. The repo panel closes on Escape, focuses its close button on open, restores prior focus on close, and uses `aria-live="polite"`. The toolbar includes a native labeled `Inspect repo...` `<select>` so keyboard users can select any building without pointer input. The `D` debug shortcut ignores inputs, textareas, selects, and content-editable elements. The canvas host has `role="application"` and a descriptive `aria-label`. When reduced motion is set, deceleration and smooth wheel zoom are disabled and reset is immediate; the setting is watched via `matchMedia`.
- **Why:** Keeps React updated only at interaction boundaries, gives keyboard and screen-reader users a complete selection path, and avoids hijacking keys while someone is typing or navigating form controls.
- **Consequences:** Hover highlighting remains pointer-oriented, but selection is available by click, by the repo picker, and by the panel's close control; stats and debug overlays are read-only regions.
- **Status:** accepted

### D-018: Static `/world` shell under `cacheComponents`, `normalizeUsernameInput`, and `<main>`-relative overlays

- **Date:** 2026-12-14
- **Phase:** 5
- **Context:** Phase 5 added the landing page (`app/page.tsx`), reusable `UsernameForm`, `/world` metadata, friendly error/empty states, and mobile responsiveness. `next.config.ts` has `cacheComponents: true`, and mobile viewports wrap the `/world` header onto multiple lines.
- **Options considered:**
  - Use dynamic `generateMetadata({ searchParams })` on `/world` vs. keeping static metadata and updating `document.title` inside `WorldViewer`
  - Strip `@` / `github.com/` prefixes inside `UsernameQuerySchema` vs. a dedicated UI helper `normalizeUsernameInput`
  - Keep `fixed top-16` overlays vs. `absolute` overlays scoped inside `<main>` with responsive panel collapsing
- **Decision:** Keep `app/world/page.tsx` statically prerenderable (`metadata` + `<Suspense>`) and update `document.title` in `WorldViewer` once loaded; add `normalizeUsernameInput` in `lib/github/validation.ts` for form inputs while keeping `UsernameQuerySchema` strict for API routes; position `StatsPanel`, `RepoSidePanel`, and `DebugOverlay` `absolute` inside `<main>` with a collapsible `StatsPanel` toggle and `hideOnMobile` when `RepoSidePanel` is open.
- **Why:** Avoids uncached `searchParams` blocking static prerendering under `cacheComponents: true`, accepts pasted profile URLs or `@handle` cleanly without loosening API validation, and prevents overlays from overlapping a wrapped mobile header or each other on narrow viewports.
- **Consequences:** Both `/` and `/world` build as static shells; mobile users can collapse/expand stats or inspect repos without header overlap or horizontal overflow.
- **Status:** accepted

### D-019: Procedural pixel-art sprite atlases, neutral-base language tinting, and Web Audio ambient toggle

- **Date:** 2026-12-14
- **Phase:** 6
- **Context:** Phase 6 needed a consistent 2:1 (64x32) isometric sprite set in `public/assets/`, language-based tinting without creating unique sprites per language, ambient animations, and an optional muted-by-default sound toggle.
- **Options considered:**
  - Individual per-entity PNG files vs. 4 packed spritesheet atlases (`terrain`, `trees`, `buildings`, `decorations`) generated reproducibly by `scripts/generate-assets.mjs`
  - Unique pre-colored building sprites per language vs. bright neutral-grayscale modular wall/roof slices tinted by `resolveBuildingTint` plus separate un-tinted window panes
  - Bundled audio MP3/OGG files vs. zero-dependency Web Audio procedural breeze & pentatonic chimes
- **Decision:** Generate 4 crisp nearest-neighbor PNG/JSON sprite atlases (`public/assets/{terrain,trees,buildings,decorations}/`) via `scripts/generate-assets.mjs` (~70 KB PNG total). Render modular per-floor wall/roof sprites tinted by `resolveBuildingTint(building.color, building.isArchived)` and separate `win-*` sprites tinted warm gold (`0xfef08a`) when `lit` or dark slate (`0x1e293b`) when unlit. Animate visible trees/flora (`skew.x`), lit-building window twinkles, chimney smoke puffs, and water sparkles in `WorldRenderer` (disabled automatically when `prefers-reduced-motion: reduce` is active). Add `AmbientSoundController` (`lib/audio/ambient-sound.ts`) off by default with non-blocking `AudioContext.resume()`.
- **Why:** Packed atlases minimize HTTP requests and maximize PixiJS WebGL sprite batching; separate neutral walls and window sprites keep lit windows bright and crisp even on dark language colors (`Ruby`, `CSS`); procedural Web Audio adds zero external asset weight.
- **Consequences:** All `iso-shapes.ts` vector drawing remains intact as a fallback if atlases fail to load; regenerating or refining pixel art only requires rerunning `node scripts/generate-assets.mjs`.
- **Status:** accepted

### D-020: Pixi stage extraction + 2D watermark compositor, canonical `/world/[username]`, and token-gated dynamic OG previews

- **Date:** 2026-12-14
- **Phase:** 7
- **Context:** Phase 7 needed a reliable "Download as PNG", a branded export, a canonical share URL, dynamic social previews, and copy/native-share controls. The world viewer previously lived only at `/world?username=`, the extracted canvas is viewport-sized, and `next/og` renders in a separate Satori/Resvg runtime with no browser or PixiJS.
- **Options considered:**
  - Export with `canvas.toDataURL()` on the visible WebGL canvas vs. `renderer.extract.canvas({ target: stage, frame: screen })` from PixiJS v8
  - Draw the watermark inside the Pixi scene vs. composite the extract with a plain 2D canvas `CanvasRenderingContext2D`
  - Keep `?username=` as the share URL vs. add `/world/[username]` and preserve the query form for fixtures and backwards compatibility
  - Generate the OG preview from a live Pixi render (impossible server-side) vs. project `WorldConfig` into SVG shapes that `ImageResponse` can draw
- **Decision:** `WorldRenderer.exportSnapshotCanvas()` temporarily hides the hover highlight and extracts the stage at `min(devicePixelRatio, 2)` with a `#090f1d` clear color. `lib/render/snapshot.ts` then upscales narrow captures to 640px and appends a 68px branded footer (diamond, `Commitopia · @username`, canonical share path, contribution/repo/best-streak summary) before `downloadCanvasAsPng()` triggers the download with a sanitized `commitopia-<username>.png` filename. `/world/[username]` is the canonical route; `/world?username=` and `?fixture=` remain supported for dev fixtures and old links. `app/world/[username]/opengraph-image.tsx` calls the same generator when `GITHUB_TOKEN` is present (3.5s timeout), otherwise renders a fixed sample-island fallback; `buildOgBuildingPreviews()` projects buildings to normalized SVG shapes so the preview math is unit-testable.
- **Why:** Pixi's extract API captures exactly what the user sees (viewport framing, camera state) without WebGL readback issues; the 2D compositor keeps branding outside the renderer and works even with `preserveDrawingBuffer: false`. Server-side SVG projection avoids running Pixi/WebGL in the OG runtime and keeps previews fast and deterministic.
- **Consequences:** OG previews for arbitrary usernames require `GITHUB_TOKEN`; without it (or on timeout) the route still returns a valid branded image rather than failing. `metadataBase` now resolves from `NEXT_PUBLIC_SITE_URL`, then `VERCEL_PROJECT_PRODUCTION_URL`, then `http://localhost:3000`, so deployed OG URLs are absolute when the environment is configured. PNG export is isometric-only because the flat canvas is a debug view.
- **Status:** accepted (visual palette, export clear color, footer height and typography superseded by D-021)

### D-021: Paper-and-ink field atlas UI, bundled editorial fonts, and a baked landing hero

- **Date:** 2026-12-15
- **Phase:** 8 (visual pass)
- **Context:** The Phase 5–7 shell used the default "AI dashboard" vocabulary: dark slate/emerald glass panels, glow and grid backgrounds, badge pills, all-caps eyebrows, mono metadata strings, and a three-card feature grid. It worked, but it read as a generic generated app and buried the world instead of presenting it. Git Garden's restraint — warm paper, dark serif wordmark, one wide garden strip, a single centered caption — was the reference for tone, while Commitopia keeps its isometric GitHub-world concept.
- **Options considered:**
  - Keep the dark theme and only swap colors
  - Adopt a neutral shadcn-style redesign
  - Build an editorial "field atlas" system: warm paper, ink, moss/clay/water/bloom accents, serif display, humanist sans UI, sparse chrome, world as hero
  - Use live rendered worlds in the landing hero vs. a pre-rendered sample image
- **Decision:**
  1. Replace the dark palette with a light paper (`#f6f3ea`) and ink (`#20261f`) system plus muted moss, clay, water, bloom and danger accents. Tokens live in `app/globals.css` for Tailwind and in `lib/render/theme.ts` for canvas exports, OG images, and Pixi fallbacks so every surface stays in one palette.
  2. Set Young Serif for display type and Karla for UI/body type, loaded through `next/font`; headings use natural 400 weight to avoid synthetic bold. Bundle static `YoungSerif-Regular.ttf` and `Karla-Regular/SemiBold.ttf` under `assets/fonts` (with OFL licenses) for the Satori-based OG runtime.
  3. Present the world as the hero: the landing page leads with the headline, a single input row, and a wide sample-island strip with one `@username` and contribution caption. Remove the feature card grid and replace it with a field-guide definition list. Chrome is limited to a wordmark, two text links, and a one-line footer.
  4. Use paper slips with small radii for viewer overlays instead of dark glass. Secondary actions become quiet text buttons with underlines on hover; the primary Download action stays a solid ink button. Panels and error copy lose badge pills, all-caps eyebrows, middle-dot metadata strings, and arrow-link decoration.
  5. Mute the generated pixel-art palette toward moss, sage, clay and water. Buildings keep language-derived tints so repositories remain the visual focus. Flat debug colors follow the same palette.
  6. Serve the landing hero from `public/sample-world-island.png`, a 1600×835 headless-Chrome capture of the typical fixture, rather than embedding a live Pixi renderer on the landing page.
  7. Retune the exported PNG footer to paper: 86px tall, ink wordmark, muted handle and share path, right-aligned contribution summary and best-streak line, moss diamond emblem. `formatSnapshotSummary` now reports `contributions across N repositories`, with the streak split into `formatSnapshotStreak`.
- **Why:** A light editorial system gives the pixel world contrast and a frame, makes the sample island the first thing a visitor sees, and removes the visual tells of templated AI design. Bundled static fonts keep OG rendering deterministic and offline-safe; a baked hero keeps the landing page fast and avoids shipping the renderer before it is needed.
- **Consequences:** There is no dark mode in v1; `color-scheme: light` is declared. Landing copy and imagery must be regenerated when the renderer palette changes. Canvas exports fall back to system serif/sans rather than waiting on webfonts, while OG images use the bundled TTFs. The sample hero is a committed fixture, not a live render, so it must be updated deliberately when the art direction changes.
- **Status:** accepted
