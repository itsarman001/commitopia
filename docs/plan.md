# Commitopia: Build Plan

Repo: https://github.com/itsarman001/commitopia
Inspiration: [Git Garden](https://gg.sumukh.art/) · [source](https://github.com/sumukhj1219/gg) (Next.js + Tailwind + Canvas 2D)

**Goal:** Ship a stateless Next.js app that turns a GitHub username into a unique, deterministic, interactive isometric world.

**Guiding rule:** Get the world generation experience right first. Everything else can wait.

---

## Phase overview

| Phase | Focus                | Outcome                               |
| ----- | -------------------- | ------------------------------------- |
| 0     | Setup                | Repo, tooling, env, deploy skeleton   |
| 1     | Data layer           | `/api/github` returns normalized JSON |
| 2     | World engine         | Deterministic generator with tests    |
| 3     | Debug renderer       | Flat 2D grid to validate layout       |
| 4     | Isometric renderer   | PixiJS world with pan/zoom/click      |
| 5     | UI and stats         | Landing page, info panel, stats       |
| 6     | Art and polish       | Real assets, palettes, animation      |
| 7     | Share and download   | Image export, shareable URLs          |
| 7.5   | Visual system        | Paper-and-ink field atlas UI          |
| 8     | Hardening and launch | Caching, edge cases, deploy, docs     |

---

## Phase 0: Setup

- [x] Scaffold Next.js (App Router) with TypeScript and Tailwind
- [x] Add ESLint, Prettier and a basic `tsconfig` strict mode
- [x] Add PixiJS, `seedrandom` (or a small `mulberry32` helper), Vitest
- [x] Create folder structure from the README
- [x] Add `.env.example` with `GITHUB_TOKEN=` (`.env.local` remains gitignored for local secrets)
- [ ] Connect repo to Vercel and add the env var
- [ ] Add a CI workflow (lint, typecheck, test)

**Done when:** `pnpm dev` shows a placeholder landing page and Vercel preview deploys.

---

## Phase 1: Data layer

**Files:** `lib/github/*`, `app/api/github/route.ts`

- [x] Define `NormalizedGitHubData` type in `lib/world-engine/types.ts`
- [x] GraphQL query for the contribution calendar (last 12 months to start)
- [x] GraphQL query for repositories with `languages(first: 5)`, `stargazerCount`, `forkCount`, `diskUsage`, `pushedAt`, `isFork`, `isArchived`
- [x] Use REST only for anything GraphQL cannot give cheaply (avoid per-repo N+1 calls)
- [x] Compute derived metrics: total contributions, active days, longest streak, current streak, top languages
- [x] Cap repos to the top N (start with 40) by stars then recent activity
- [x] Validate the username input and return clear error codes (404 user not found, 429 rate limited, 502 upstream error)
- [x] Add `Cache-Control: s-maxage=3600, stale-while-revalidate` to the route

**Test profiles:** an empty account, a very active account, an account with 500+ repos, an account with private contributions enabled, a non-existent user.

**Done when:** `/api/github?username=octocat` returns clean normalized JSON for all test profiles.

---

## Phase 2: World engine (pure functions)

**Files:** `lib/world-engine/*`

- [x] Seeded PRNG wrapper; seed = hash(username + metrics + `generatorVersion`)
- [x] Define `WorldConfig` JSON schema (tiles, buildings, vegetation, landmarks, metadata)
- [x] **Terrain:** world size from total contributions, with a hard maximum for performance
- [x] **Layout:** pick one algorithm (grid with jitter is the quickest to ship; Poisson-disc is the next step up)
- [x] **Buildings:** one per repo; footprint from size/activity, "lit" state from `pushedAt` recency
- [x] **Language styles:** fixed palette and style table for the top ~10 languages plus an "Other" bucket
- [x] **Vegetation:** longest streak drives tree density and height; active-day ratio drives flowers and grass
- [x] **Landmarks:** star thresholds spawn special structures
- [x] **Community structures:** fork thresholds spawn plazas, stalls or bridges
- [x] Unit tests: same input gives identical output; empty input gives a valid world; large input stays under size limits

**Done when:** `generate(data)` returns valid, stable `WorldConfig` JSON, with tests passing.

---

## Phase 3: Flat debug renderer

- [x] Simple canvas or Pixi view drawing colored squares per tile and building
- [x] Debug overlay: seed, counts, bounding box
- [x] Iterate on layout until it feels like a "world", not a scatter plot

**Why first:** this solves the hardest unknown (a good layout) before any art exists.

---

## Phase 4: Isometric renderer (PixiJS)

- [x] Load Pixi dynamically in a client component (`next/dynamic`, `ssr: false`)
- [x] Choose a single tile size (e.g. 64×32) and isometric projection helpers
- [x] Depth sorting so buildings and trees overlap correctly
- [x] Camera: drag to pan, wheel/pinch to zoom, clamped bounds
- [x] Hover highlight and click-to-select on buildings
- [x] Use placeholder shapes or tinted sprites for now
- [x] Performance pass: sprite batching, culling off-screen objects, target 60fps on mid-range laptops and phones

> Performance pass implemented with 20×20 cached terrain chunks, painter's-order depth keys, viewport AABB culling, DPR capped at 2, and reduced-motion support. Headless verification measured ~25fps on the huge fixture and ~30fps on the typical fixture in a compositor-capped environment; real-device 60fps validation remains part of Phase 8's Lighthouse/mobile checks.

**Done when:** a generated world is explorable with smooth pan/zoom and clickable buildings.

---

## Phase 5: UI and stats

- [x] Landing page: tagline, username input, example usernames, loading state
- [x] World page: `/world?username=...` (later `/world/[username]`)
- [x] Repo info panel: name, description, language, stars, forks, last pushed, link to GitHub
- [x] Stats panel: total contributions, active days, longest streak, top languages
- [x] Friendly states: user not found, rate limited, no contributions, private data note
- [x] Responsive layout and keyboard accessibility for the input and panels

---

## Phase 6: Art and polish

- [x] Decide on the art approach: commissioned, generated, or a hand-built pixel set with consistent angle and palette
- [x] Assets in `public/assets/` (`buildings`, `terrain`, `trees`, `decorations`)
- [x] Tint buildings per language rather than drawing a unique sprite for each
- [x] Ambient animation: swaying trees, smoke, twinkling windows
- [x] Optional: sound toggle (off by default)

---

## Phase 7: Share and download

- [x] "Download as PNG" using the Pixi renderer's extract/snapshot API
- [x] Add a branded watermark/footer to exported images
- [x] Shareable route `/world/[username]`
- [x] Dynamic OG images via `next/og` so shared links show a preview
- [x] Copy-link and share buttons

> PNG export uses `renderer.extract.canvas()` on the live stage, then composites a 2D watermark footer with the username, contribution summary, and canonical share path (`D-020`). `/world/[username]` is now canonical while `?username=` remains supported; the unauthenticated dynamic OG route falls back to a deterministic placeholder island when no `GITHUB_TOKEN` is configured or the GitHub fetch exceeds 3.5s. The footer palette and typography were retuned in `D-021`.

---

## Phase 7.5: Visual system (D-021)

- [x] Replace the dark dashboard palette with paper, ink, moss, clay, water, and bloom tokens
- [x] Load Young Serif and Karla; bundle static OFL fonts for OG images
- [x] Rebuild the landing page around the world: single input row, baked sample-island strip, field-guide mappings
- [x] Restyle viewer chrome, panels, errors, and debug overlay as paper slips with quiet secondary actions
- [x] Mute the sprite atlas palette and regenerate all four atlases
- [x] Restyle PNG export footer and both OG routes

---

## Phase 8: Hardening and launch

- [ ] Verify caching and rate-limit behavior under load (simulate bursts)
- [ ] Add `generatorVersion` handling and a changelog note for generator changes
- [ ] Cap and explain "showing top N repositories" in the UI
- [ ] Error monitoring (e.g. Vercel logs or Sentry free tier)
- [ ] Lighthouse and mobile checks
- [ ] Finalize README with screenshot/GIF, and add `LICENSE`
- [ ] Launch post (GitHub profile README, Twitter/X, LinkedIn, dev communities)

---

## Key decisions to lock early

| Decision            | Options                                     | Recommendation                 |
| ------------------- | ------------------------------------------- | ------------------------------ |
| Layout algorithm    | Jittered grid · Poisson-disc · road network | Start with jittered grid       |
| Contribution window | Last year · multi-year                      | Last year for v1               |
| World size          | Fixed · grows with contributions            | Grows, with a hard cap         |
| Renderer            | PixiJS · Canvas 2D (as Git Garden does)     | PixiJS, for sprites and camera |
| Share URL           | Query param · `/world/[username]`           | `/world/[username]`            |
| Caching             | None · edge cache                           | Edge cache, ~1 hour            |

---

## Risks and mitigations

| Risk                                       | Mitigation                                                 |
| ------------------------------------------ | ---------------------------------------------------------- |
| GitHub rate limits on a single token       | Edge caching, single GraphQL query, friendly 429 UI        |
| Isometric art consistency                  | One tile size, one palette, tint instead of unique sprites |
| Unreadable worlds for huge accounts        | Cap repos, scale world size with a max                     |
| Generator changes altering existing worlds | `generatorVersion` in the seed and config                  |
| Scope creep                                | MVP list is frozen until Phase 7 is done                   |

---

## Definition of done (v1)

A user can enter any public GitHub username and, within a few seconds, explore a stable, good-looking isometric world, click buildings to see repo details, view their stats, and download or share the result, all with no database and no login.

---

## Later ideas (not v1)

- Time-window selector (this year, last 6 months)
- Compare two worlds side by side
- Day/night cycle and seasons tied to the calendar
- Weather from recent activity
- Org/team worlds
- Optional caching layer if traffic demands it
