# World Mapping Rules

This document specifies how `NormalizedGitHubData` is deterministically transformed into `WorldConfig` by `lib/world-engine/`.

> **Current `GENERATOR_VERSION`:** `1.1.0` (bump whenever formulas, tables, or layout rules change)

---

## 1. Seed & PRNG (`lib/world-engine/prng.ts`)

- **Canonical seed string:** `cmtp-<GENERATOR_VERSION>-<hi><lo>` where `hi` and `lo` are two 32-bit FNV-1a hashes over:
  - `username.toLowerCase()`
  - `totalContributions`, `activeDays`, `longestStreak`, `currentStreak`
  - `repos.length`, cumulative `stars`, cumulative `forks`, `topLanguages[0]?.name ?? "none"`
  - `GENERATOR_VERSION`
- **PRNG:** `seedrandom(seed)`. `Math.random` is never used.
- **Deterministic reference timestamp (`getReferenceTimestampMs`):** max timestamp across `contributionDays` (`date + T23:59:59Z`) and `repos[].pushedAt` (0 if empty).

---

## 2. World Size & Terrain (`lib/world-engine/terrain.ts`)

- **Grid bounds:** `MIN_WORLD_SIZE = 20`, `MAX_WORLD_SIZE = 60` (tiles per side).
- **Dimension formula (`width = height = side`):**
  - `fromContributions = 20 + floor(sqrt(totalContributions) * 0.55)`
  - `fromRepos = 20 + ceil(sqrt(repos.length) * 4.5)`
  - `side = clamp(max(fromContributions, fromRepos), 20, 60)`
- **Noise:** Two seeded `simplex-noise` 2D layers (`0.76 * base + 0.24 * fine` at `0.09` and `0.22` scales).
  - Outer 1-tile ring: `water` when combined noise `< 0.28`, else `grass`.
  - Outer-band pockets (`edgeDistance > 0.80`): `water` when noise `< -0.22`.
  - Mid/outer hills (`edgeDistance > 0.34`): `hill` when noise `> 0.45` (`elevation = 2` if `> 0.68`, else `1`).
  - Structure pads: every tile under a placed building, landmark, or community structure is flattened to `grass` (`elevation = 0`).
  - Town paths (`carveTownPaths`): connects structure front entrances to the nearest connected road node via 1-tile Manhattan L-paths (`terrain: "path"`, `elevation: 0`), avoiding water and structure footprints.

---

## 3. Buildings & Language Styles (`lib/world-engine/buildings.ts`)

- **Cap:** At most `40` repositories (`MAX_BUILDINGS = 40`).
- **Activity score:** `log10(sizeKb + 1) * 1.5 + log10(stars + 1) * 2.0 + log10(forks + 1) * 1.0`.
- **Footprint:**
  - `large` (`4x4`): `activityScore >= 6.5` OR `stars >= 500` OR `sizeKb >= 50_000`
  - `medium` (`3x3`): `activityScore >= 3.2` OR `stars >= 20` OR `sizeKb >= 2_000`
  - `small` (`2x2`): otherwise
- **Floors:** `clamp(round(1 + activityScore * 0.6), 1, 6)` (capped at `2` if `isArchived`).
- **Lit state:** `true` if `!isArchived` and `referenceTimestampMs - Date.parse(pushedAt) <= 90 days` (`LIT_RECENCY_WINDOW_MS`).

| Primary Language | Style              | Accent Hex |
| ---------------- | ------------------ | ---------- |
| TypeScript       | `glass-tower`      | `#3178c6`  |
| JavaScript       | `neon-studio`      | `#f7df1e`  |
| Python           | `observatory-lab`  | `#3572a5`  |
| Rust             | `iron-foundry`     | `#dea584`  |
| Go               | `brick-workshop`   | `#00add8`  |
| Java             | `stone-keep`       | `#b07219`  |
| C++              | `steel-monolith`   | `#f34b7d`  |
| C#               | `timber-lodge`     | `#178600`  |
| Ruby             | `timber-spire`     | `#701516`  |
| Swift            | `artisan-villa`    | `#f05138`  |
| HTML             | `coastal-pavilion` | `#e34c26`  |
| CSS              | `coastal-pavilion` | `#563d7c`  |
| Other / null     | `cottage`          | `#6e7681`  |

---

## 4. Landmarks & Community Structures (`lib/world-engine/landmarks.ts`)

### Landmarks (cumulative `stars` across `repos`)

| Threshold | Kind                  | Label               | Size  |
| --------- | --------------------- | ------------------- | ----- |
| `10`      | `starlight-fountain`  | Starlight Fountain  | `2x2` |
| `100`     | `stellar-observatory` | Stellar Observatory | `3x3` |
| `500`     | `monument-spire`      | Monument Spire      | `3x3` |
| `2000`    | `grand-citadel`       | Grand Citadel       | `4x4` |

### Community Structures (cumulative `forks` across `repos`)

| Threshold | Kind                 | Label              | Size  |
| --------- | -------------------- | ------------------ | ----- |
| `5`       | `town-plaza`         | Town Plaza         | `3x2` |
| `25`      | `market-stall`       | Market Stall       | `2x2` |
| `100`     | `guild-hall`         | Guild Hall         | `3x3` |
| `500`     | `grand-amphitheater` | Grand Amphitheater | `4x3` |

---

## 5. Layout (`lib/world-engine/layout.ts`)

1. Structures are placed in priority order: landmarks -> community structures -> repository buildings.
2. Interior bounds keep a `1`-tile border margin (`2` tiles when `width >= 28` so coastal water never abuts structures).
3. Candidate anchors are built on a jittered center-outward radial lattice with light local shuffling; landmarks and community structures anchor the town center while buildings radiate outward with `1`–`2` tile spacing (falling back to random probes and an exhaustive scan at `0`-tile separation so overlaps never occur).

---

## 6. Vegetation (`lib/world-engine/vegetation.ts`)

- Placed only on unoccupied tiles where `terrain` is `"grass"` or `"hill"` (never `"water"` or `"path"`).
- **Active-day ratio:** `activeRatio = clamp(activeDays / max(contributionDays.length, 365), 0, 1)`.
- **Trees (`longestStreak`):**
  - Density ratio: `clamp(0.02 + min(longestStreak, 120) / 800, 0.02, 0.17)` (minimum `2` trees).
  - Height range: `1 .. clamp(1 + floor(longestStreak / 14), 1, 4)`.
- **Flowers, bushes, grass tufts (`activeRatio`):**
  - Density ratio: `clamp(0.025 + activeRatio * 0.16, 0.025, 0.185)` (minimum `3` props).
  - Kind mix shifts toward `flower` (`0.25 + activeRatio * 0.35`) and `bush` as `activeRatio` rises.
