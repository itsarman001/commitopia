import { createNoise2D } from "simplex-noise";
import { clamp, type PRNG } from "./prng";
import type { GridBox } from "./layout";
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

      const baseNoise = noise2D(x * 0.09, y * 0.09);
      const fineNoise = detailNoise2D(x * 0.22 + 19.3, y * 0.22 - 7.1);
      const combined = baseNoise * 0.76 + fineNoise * 0.24;

      const isOuterBorder = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      let terrain: TerrainType = "grass";
      let elevation = 0;

      if (isOuterBorder) {
        terrain = combined < 0.28 ? "water" : "grass";
      } else if (edgeDistance > 0.8 && combined < -0.22) {
        terrain = "water";
      } else if (edgeDistance > 0.34 && combined > 0.45) {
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
export function flattenStructurePads(grid: TerrainGrid, footprints: GridBox[]): TileConfig[] {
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

/** Connect placed structures into a cohesive town network using deterministic `"path"` tiles. */
export function carveTownPaths(
  tiles: TileConfig[],
  footprints: GridBox[],
  worldWidth: number,
  worldHeight: number,
  rng: PRNG,
): TileConfig[] {
  if (footprints.length === 0) return tiles;

  const occupied = new Set<string>();
  for (const box of footprints) {
    for (let dy = 0; dy < box.height; dy += 1) {
      for (let dx = 0; dx < box.width; dx += 1) {
        occupied.add(`${box.x + dx},${box.y + dy}`);
      }
    }
  }

  const tileMap = new Map<string, TileConfig>();
  for (const tile of tiles) {
    tileMap.set(`${tile.x},${tile.y}`, tile);
  }

  const canPave = (x: number, y: number): boolean => {
    if (x <= 0 || y <= 0 || x >= worldWidth - 1 || y >= worldHeight - 1) return false;
    const key = `${x},${y}`;
    if (occupied.has(key)) return false;
    const tile = tileMap.get(key);
    return Boolean(tile && tile.terrain !== "water");
  };

  const paveTile = (x: number, y: number): void => {
    if (!canPave(x, y)) return;
    const key = `${x},${y}`;
    const existing = tileMap.get(key);
    if (!existing) return;
    tileMap.set(key, {
      ...existing,
      terrain: "path",
      elevation: 0,
    });
  };

  // Pick a front entrance tile adjacent to each structure.
  const entrances: Array<{ x: number; y: number }> = [];
  for (const box of footprints) {
    const candidates = [
      { x: box.x + Math.floor(box.width / 2), y: box.y + box.height },
      { x: box.x + box.width, y: box.y + Math.floor(box.height / 2) },
      { x: box.x + Math.floor(box.width / 2), y: box.y - 1 },
      { x: box.x - 1, y: box.y + Math.floor(box.height / 2) },
    ];
    const picked = candidates.find((c) => canPave(c.x, c.y));
    if (picked) {
      entrances.push(picked);
    }
  }

  if (entrances.length === 0) return tiles;

  // Seed connected network from the central anchor entrance.
  const anchor = entrances[0];
  paveTile(anchor.x, anchor.y);
  const connected: Array<{ x: number; y: number }> = [anchor];

  for (let i = 1; i < entrances.length; i += 1) {
    const start = entrances[i];

    // Connect to the closest already-connected road node for organic branching streets.
    let target = connected[0];
    let bestDist = Infinity;
    for (const node of connected) {
      const dist = Math.abs(node.x - start.x) + Math.abs(node.y - start.y);
      if (dist < bestDist) {
        bestDist = dist;
        target = node;
      }
    }

    let cx = start.x;
    let cy = start.y;
    const horizontalFirst = rng() < 0.5;
    paveTile(cx, cy);
    connected.push({ x: cx, y: cy });

    const maxSteps = worldWidth + worldHeight;
    let steps = 0;

    while ((cx !== target.x || cy !== target.y) && steps < maxSteps) {
      steps += 1;
      const moveX = cx !== target.x;
      const moveY = cy !== target.y;

      let nextX = cx;
      let nextY = cy;

      if (horizontalFirst) {
        if (moveX) nextX += Math.sign(target.x - cx);
        else if (moveY) nextY += Math.sign(target.y - cy);
      } else {
        if (moveY) nextY += Math.sign(target.y - cy);
        else if (moveX) nextX += Math.sign(target.x - cx);
      }

      // If direct step hits an occupied pad, try the orthogonal axis around it.
      if (!canPave(nextX, nextY)) {
        const altX = cx + (moveX ? Math.sign(target.x - cx) : 0);
        const altY = cy + (moveY ? Math.sign(target.y - cy) : 0);
        if (nextX !== cx && moveY && canPave(cx, altY)) {
          nextX = cx;
          nextY = altY;
        } else if (nextY !== cy && moveX && canPave(altX, cy)) {
          nextX = altX;
          nextY = cy;
        } else {
          // Step cleanly around a structure corner if possible.
          const sidestep = [
            { x: cx + 1, y: cy },
            { x: cx - 1, y: cy },
            { x: cx, y: cy + 1 },
            { x: cx, y: cy - 1 },
          ].find((c) => canPave(c.x, c.y));
          if (!sidestep) break;
          nextX = sidestep.x;
          nextY = sidestep.y;
        }
      }

      cx = nextX;
      cy = nextY;
      paveTile(cx, cy);
      connected.push({ x: cx, y: cy });
    }
  }

  return tiles.map((tile) => tileMap.get(`${tile.x},${tile.y}`) ?? tile);
}
