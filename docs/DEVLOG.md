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
