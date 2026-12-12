import seedrandom from "seedrandom";
import type { NormalizedGitHubData } from "./types";

/** Bump whenever deterministic generation formulas or layouts change. */
export const GENERATOR_VERSION = "1.0.0";

/** Seeded PRNG function returning a float in `[0, 1)`. */
export type PRNG = () => number;

function fnv1a32(input: string, initialBasis: number): number {
  let hash = initialBasis >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Derive a stable, reproducible seed string from user metrics and `GENERATOR_VERSION`. */
export function createSeed(
  data: NormalizedGitHubData,
  generatorVersion: string = GENERATOR_VERSION,
): string {
  const totalStars = data.repos.reduce((sum, repo) => sum + repo.stars, 0);
  const totalForks = data.repos.reduce((sum, repo) => sum + repo.forks, 0);
  const topLanguage = data.topLanguages[0]?.name ?? "none";

  const canonical = [
    data.username.toLowerCase(),
    data.totalContributions,
    data.activeDays,
    data.longestStreak,
    data.currentStreak,
    data.repos.length,
    totalStars,
    totalForks,
    topLanguage,
    generatorVersion,
  ].join("|");

  const hi = fnv1a32(canonical, 0x811c9dc5).toString(16).padStart(8, "0");
  const lo = fnv1a32(`v2:${canonical}`, 0x9e3779b9).toString(16).padStart(8, "0");

  return `cmtp-${generatorVersion}-${hi}${lo}`;
}

/** Create a deterministic PRNG instance from a seed string using `seedrandom`. */
export function createRng(seed: string): PRNG {
  return seedrandom(seed);
}

/** Return a deterministic integer in `[min, max]` inclusive. */
export function randomInt(rng: PRNG, min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

/** Return a deterministic float in `[min, max)`. */
export function randomFloat(rng: PRNG, min: number, max: number): number {
  return min + rng() * (max - min);
}

/** Clamp a numeric value to `[min, max]`. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Derive a deterministic reference timestamp (ms) from snapshot dates without `Date.now()`. */
export function getReferenceTimestampMs(data: NormalizedGitHubData): number {
  let latestMs = 0;

  for (const day of data.contributionDays) {
    const ms = Date.parse(`${day.date}T23:59:59Z`);
    if (Number.isFinite(ms) && ms > latestMs) {
      latestMs = ms;
    }
  }

  for (const repo of data.repos) {
    const ms = Date.parse(repo.pushedAt);
    if (Number.isFinite(ms) && ms > latestMs) {
      latestMs = ms;
    }
  }

  return latestMs;
}
