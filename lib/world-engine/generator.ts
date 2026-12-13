/** Maximum number of repository buildings placed in a single world (see D-004). */
export const MAX_BUILDINGS = 40;
import { createBuildingBlueprints, type BuildingBlueprint } from "./buildings";
import {
  createCommunityStructureBlueprints,
  createLandmarkBlueprints,
  type CommunityStructureBlueprint,
  type LandmarkBlueprint,
} from "./landmarks";
import { placeStructuresJitteredGrid } from "./layout";
import { createRng, createSeed, GENERATOR_VERSION, getReferenceTimestampMs } from "./prng";
import { carveTownPaths, flattenStructurePads, generateTerrain } from "./terrain";
import {
  WorldConfigSchema,
  type BuildingConfig,
  type CommunityStructureConfig,
  type LandmarkConfig,
  type NormalizedGitHubData,
  type WorldConfig,
  type WorldStats,
  WorldStatsSchema,
} from "./types";
import { generateVegetation } from "./vegetation";

export { GENERATOR_VERSION } from "./prng";

type TaggedPlaceable =
  | { kind: "landmark"; id: string; width: number; height: number; blueprint: LandmarkBlueprint }
  | {
      kind: "community";
      id: string;
      width: number;
      height: number;
      blueprint: CommunityStructureBlueprint;
    }
  | { kind: "building"; id: string; width: number; height: number; blueprint: BuildingBlueprint };

/**
 * Deterministically transform normalized GitHub data into a complete `WorldConfig`.
 * Pure function: no network, DOM, PixiJS, or wall-clock dependencies.
 */
export function generate(data: NormalizedGitHubData): WorldConfig {
  const seed = createSeed(data, GENERATOR_VERSION);
  const rng = createRng(seed);
  const referenceTimestampMs = getReferenceTimestampMs(data);

  const terrainGrid = generateTerrain(data, rng);

  const landmarks = createLandmarkBlueprints(data);
  const communityStructures = createCommunityStructureBlueprints(data);
  const buildings = createBuildingBlueprints(
    data.repos.slice(0, MAX_BUILDINGS),
    referenceTimestampMs,
  );

  // Place landmarks and community structures first so key monuments anchor the world.
  const placeables: TaggedPlaceable[] = [
    ...landmarks.map((blueprint) => ({
      kind: "landmark" as const,
      id: blueprint.id,
      width: blueprint.width,
      height: blueprint.height,
      blueprint,
    })),
    ...communityStructures.map((blueprint) => ({
      kind: "community" as const,
      id: blueprint.id,
      width: blueprint.width,
      height: blueprint.height,
      blueprint,
    })),
    ...buildings.map((blueprint) => ({
      kind: "building" as const,
      id: blueprint.id,
      width: blueprint.width,
      height: blueprint.height,
      blueprint,
    })),
  ];

  const placed = placeStructuresJitteredGrid(
    placeables,
    terrainGrid.width,
    terrainGrid.height,
    rng,
    1,
  );

  const placedLandmarks: LandmarkConfig[] = [];
  const placedCommunity: CommunityStructureConfig[] = [];
  const placedBuildings: BuildingConfig[] = [];

  for (const item of placed) {
    if (item.kind === "landmark") {
      placedLandmarks.push({ ...item.blueprint, x: item.x, y: item.y });
    } else if (item.kind === "community") {
      placedCommunity.push({ ...item.blueprint, x: item.x, y: item.y });
    } else {
      placedBuildings.push({ ...item.blueprint, x: item.x, y: item.y });
    }
  }

  const occupiedBoxes = placed.map((item) => ({
    x: item.x,
    y: item.y,
    width: item.width,
    height: item.height,
  }));

  const flattenedTiles = flattenStructurePads(terrainGrid, occupiedBoxes);
  const tiles = carveTownPaths(
    flattenedTiles,
    occupiedBoxes,
    terrainGrid.width,
    terrainGrid.height,
    rng,
  );
  const vegetation = generateVegetation(data, tiles, occupiedBoxes, rng);

  return WorldConfigSchema.parse({
    metadata: {
      username: data.username,
      seed,
      generatorVersion: GENERATOR_VERSION,
      width: terrainGrid.width,
      height: terrainGrid.height,
    },
    tiles,
    buildings: placedBuildings,
    vegetation,
    landmarks: placedLandmarks,
    communityStructures: placedCommunity,
  });
}

/** Extract UI summary statistics from normalized GitHub data. */
export function extractWorldStats(
  data: NormalizedGitHubData,
  isFixture: boolean = false,
): WorldStats {
  const repoCount = Math.min(data.repos.length, MAX_BUILDINGS);

  return WorldStatsSchema.parse({
    username: data.username,
    avatarUrl: data.avatarUrl,
    totalContributions: data.totalContributions,
    activeDays: data.activeDays,
    longestStreak: data.longestStreak,
    currentStreak: data.currentStreak,
    topLanguages: data.topLanguages,
    repoCount,
    repoCap: MAX_BUILDINGS,
    isRepoCapApplied: data.repos.length >= MAX_BUILDINGS,
    isEmpty: data.totalContributions === 0 && repoCount === 0,
    ...(isFixture ? { isFixture: true } : {}),
  });
}
