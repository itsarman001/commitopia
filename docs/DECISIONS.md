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
