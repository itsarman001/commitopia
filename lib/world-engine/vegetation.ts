import { clamp, randomInt, type PRNG } from "./prng";
import type { NormalizedGitHubData, TileConfig, VegetationConfig, VegetationKind } from "./types";
import type { GridBox } from "./layout";

/** Generate deterministic trees, bushes, flowers, and grass tufts on free land tiles. */
export function generateVegetation(
  data: NormalizedGitHubData,
  tiles: TileConfig[],
  occupiedBoxes: GridBox[],
  rng: PRNG,
): VegetationConfig[] {
  const occupiedCoords = new Set<string>();
  for (const box of occupiedBoxes) {
    for (let dy = 0; dy < box.height; dy += 1) {
      for (let dx = 0; dx < box.width; dx += 1) {
        occupiedCoords.add(`${box.x + dx},${box.y + dy}`);
      }
    }
  }

  const freeLandTiles = tiles.filter(
    (tile) =>
      (tile.terrain === "grass" || tile.terrain === "hill") &&
      !occupiedCoords.has(`${tile.x},${tile.y}`),
  );

  if (freeLandTiles.length === 0) {
    return [];
  }

  const totalCalendarDays = Math.max(data.contributionDays.length, 365);
  const activeRatio = clamp(data.activeDays / totalCalendarDays, 0, 1);

  // Longest streak drives tree density and height; baseline keeps empty worlds alive.
  const treeRatio = clamp(0.02 + Math.min(data.longestStreak, 120) / 800, 0.02, 0.17);
  const maxTreeHeight = clamp(1 + Math.floor(data.longestStreak / 14), 1, 4);

  // Active-day ratio drives flowers, bushes, and grass tufts.
  const floraRatio = clamp(0.025 + activeRatio * 0.16, 0.025, 0.185);

  const targetTreeCount = Math.max(
    2,
    Math.min(freeLandTiles.length, Math.round(freeLandTiles.length * treeRatio)),
  );
  const targetFloraCount = Math.max(
    3,
    Math.min(freeLandTiles.length - targetTreeCount, Math.round(freeLandTiles.length * floraRatio)),
  );

  // Deterministically shuffle free land tiles via Fisher-Yates.
  const candidates = [...freeLandTiles];
  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = randomInt(rng, 0, i);
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const vegetation: VegetationConfig[] = [];

  for (let i = 0; i < targetTreeCount; i += 1) {
    const tile = candidates[i];
    const height = randomInt(rng, 1, maxTreeHeight);
    vegetation.push({
      id: `veg-tree-${tile.x}-${tile.y}`,
      kind: "tree",
      x: tile.x,
      y: tile.y,
      height,
      variant: randomInt(rng, 0, 3),
    });
  }

  for (let i = 0; i < targetFloraCount; i += 1) {
    const tile = candidates[targetTreeCount + i];
    if (!tile) break;

    const roll = rng();
    let kind: VegetationKind = "grass_tuft";
    if (roll < 0.25 + activeRatio * 0.35) {
      kind = "flower";
    } else if (roll < 0.55 + activeRatio * 0.2) {
      kind = "bush";
    }

    vegetation.push({
      id: `veg-${kind}-${tile.x}-${tile.y}`,
      kind,
      x: tile.x,
      y: tile.y,
      height: 1,
      variant: randomInt(rng, 0, 3),
    });
  }

  return vegetation;
}
