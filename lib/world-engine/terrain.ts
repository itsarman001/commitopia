import { createNoise2D } from "simplex-noise";
import { clamp, type PRNG } from "./prng";
import type { NormalizedGitHubData, TerrainType, TileConfig } from "./types";

/** Hard minimum and maximum world grid dimensions (tiles per side). */
export const MIN_WORLD_SIZE = 20;
export const MAX_WORLD_SIZE = 60;

/** Output of terrain generation before building footprints flatten their bases. */
export interface TerrainGrid {
  width: number;
  height: number;
  tiles: TileConfig[];
}

/** Compute deterministic world grid dimensions bounded between `MIN_WORLD_SIZE` and `MAX_WORLD_SIZE`. */
export function computeWorldDimensions(data: NormalizedGitHubData): {
  width: number;
  height: number;
} {
  const fromContributions = MIN_WORLD_SIZE + Math.floor(Math.sqrt(data.totalContributions) * 0.55);
  const fromRepos = MIN_WORLD_SIZE + Math.ceil(Math.sqrt(data.repos.length) * 4.5);

  const side = clamp(Math.max(fromContributions, fromRepos), MIN_WORLD_SIZE, MAX_WORLD_SIZE);

  return { width: side, height: side };
}

/** Generate seeded grass, hill, and water terrain tiles using `simplex-noise`. */
export function generateTerrain(data: NormalizedGitHubData, rng: PRNG): TerrainGrid {
  const { width, height } = computeWorldDimensions(data);
  const noise2D = createNoise2D(rng);
  const detailNoise2D = createNoise2D(rng);

  const tiles: TileConfig[] = [];
  const centerX = (width - 1) / 2;
  const centerY = (height - 1) / 2;
  const maxRadius = Math.max(centerX, centerY, 1);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = (x - centerX) / maxRadius;
      const dy = (y - centerY) / maxRadius;
      const edgeDistance = Math.max(Math.abs(dx), Math.abs(dy));

      const baseNoise = noise2D(x * 0.12, y * 0.12);
      const fineNoise = detailNoise2D(x * 0.28 + 19.3, y * 0.28 - 7.1);
      const combined = baseNoise * 0.72 + fineNoise * 0.28;

      const isOuterBorder = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      let terrain: TerrainType = "grass";
      let elevation = 0;

      if (isOuterBorder) {
        terrain = combined < 0.15 ? "water" : "grass";
      } else if (edgeDistance > 0.72 && combined < -0.34) {
        terrain = "water";
      } else if (edgeDistance > 0.25 && combined > 0.42) {
        terrain = "hill";
        elevation = combined > 0.68 ? 2 : 1;
      }

      const variant = Math.abs(Math.floor((fineNoise + 1) * 2)) % 4;

      tiles.push({
        id: `tile-${x}-${y}`,
        x,
        y,
        terrain,
        elevation,
        variant,
      });
    }
  }

  return { width, height, tiles };
}

/** Ensure tiles beneath placed structures are level grass rather than water or hills. */
export function flattenStructurePads(
  grid: TerrainGrid,
  footprints: Array<{ x: number; y: number; width: number; height: number }>,
): TileConfig[] {
  const tileMap = new Map<string, TileConfig>();
  for (const tile of grid.tiles) {
    tileMap.set(`${tile.x},${tile.y}`, tile);
  }

  for (const box of footprints) {
    for (let dy = 0; dy < box.height; dy += 1) {
      for (let dx = 0; dx < box.width; dx += 1) {
        const key = `${box.x + dx},${box.y + dy}`;
        const existing = tileMap.get(key);
        if (existing) {
          tileMap.set(key, {
            ...existing,
            terrain: "grass",
            elevation: 0,
          });
        }
      }
    }
  }

  return grid.tiles.map((tile) => tileMap.get(`${tile.x},${tile.y}`) ?? tile);
}
