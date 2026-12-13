import { clamp } from "./prng";
import type { BuildingConfig, BuildingFootprint, BuildingStyle, NormalizedRepo } from "./types";

/** Visual style and accent color mapped from a repository's primary language. */
export interface LanguageStyleSpec {
  style: BuildingStyle;
  color: string;
}

/** Fixed language-to-style lookup table for the core languages plus an `"Other"` bucket. */
export const LANGUAGE_STYLE_TABLE: Record<string, LanguageStyleSpec> = {
  TypeScript: { style: "glass-tower", color: "#3178c6" },
  JavaScript: { style: "neon-studio", color: "#f7df1e" },
  Python: { style: "observatory-lab", color: "#3572a5" },
  Rust: { style: "iron-foundry", color: "#dea584" },
  Go: { style: "brick-workshop", color: "#00add8" },
  Java: { style: "stone-keep", color: "#b07219" },
  "C++": { style: "steel-monolith", color: "#f34b7d" },
  "C#": { style: "timber-lodge", color: "#178600" },
  Ruby: { style: "timber-spire", color: "#701516" },
  Swift: { style: "artisan-villa", color: "#f05138" },
  HTML: { style: "coastal-pavilion", color: "#e34c26" },
  CSS: { style: "coastal-pavilion", color: "#563d7c" },
  Other: { style: "cottage", color: "#6e7681" },
};

/** Duration (90 days in ms) within which a repo push marks its building as lit. */
export const LIT_RECENCY_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

/** Look up the fixed architectural style and hex color for a programming language. */
export function resolveLanguageStyle(primaryLanguage: string | null): LanguageStyleSpec {
  if (!primaryLanguage) {
    return LANGUAGE_STYLE_TABLE.Other;
  }
  return LANGUAGE_STYLE_TABLE[primaryLanguage] ?? LANGUAGE_STYLE_TABLE.Other;
}

/** Compute building footprint dimensions and floor count from repo size and activity. */
export function computeBuildingMetrics(repo: NormalizedRepo): {
  footprint: BuildingFootprint;
  width: number;
  height: number;
  floors: number;
} {
  const activityScore =
    Math.log10(repo.sizeKb + 1) * 1.5 +
    Math.log10(repo.stars + 1) * 2.0 +
    Math.log10(repo.forks + 1) * 1.0;

  let footprint: BuildingFootprint = "small";
  let side = 2;

  if (activityScore >= 6.5 || repo.stars >= 500 || repo.sizeKb >= 50_000) {
    footprint = "large";
    side = 4;
  } else if (activityScore >= 3.2 || repo.stars >= 20 || repo.sizeKb >= 2_000) {
    footprint = "medium";
    side = 3;
  }

  const rawFloors = Math.round(1 + activityScore * 0.6);
  const floors = repo.isArchived ? clamp(rawFloors, 1, 2) : clamp(rawFloors, 1, 6);

  return { footprint, width: side, height: side, floors };
}

/** Determine whether a repository building should be lit from its push recency. */
export function isBuildingLit(repo: NormalizedRepo, referenceTimestampMs: number): boolean {
  if (repo.isArchived || referenceTimestampMs <= 0) {
    return false;
  }
  const pushedMs = Date.parse(repo.pushedAt);
  if (!Number.isFinite(pushedMs)) {
    return false;
  }
  return referenceTimestampMs - pushedMs <= LIT_RECENCY_WINDOW_MS;
}

/** Build an unplaced building blueprint (coordinates filled during layout). */
export type BuildingBlueprint = Omit<BuildingConfig, "x" | "y">;

/** Convert normalized repositories into building blueprints ready for grid placement. */
export function createBuildingBlueprints(
  repos: NormalizedRepo[],
  referenceTimestampMs: number,
): BuildingBlueprint[] {
  return repos.map((repo, index) => {
    const { style, color } = resolveLanguageStyle(repo.primaryLanguage);
    const { footprint, width, height, floors } = computeBuildingMetrics(repo);

    return {
      id: `bldg-${index}-${repo.name}`,
      repoName: repo.name,
      url: repo.url,
      description: repo.description,
      width,
      height,
      footprint,
      floors,
      style,
      color,
      primaryLanguage: repo.primaryLanguage,
      lit: isBuildingLit(repo, referenceTimestampMs),
      stars: repo.stars,
      forks: repo.forks,
      pushedAt: repo.pushedAt,
      isArchived: repo.isArchived,
      isFork: repo.isFork,
    };
  });
}
