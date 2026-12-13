import { clamp, randomInt, type PRNG } from "./prng";

/** Axis-aligned rectangle on the integer world tile grid. */
export interface GridBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Size requirement for an unplaced world structure. */
export interface PlaceableItem {
  id: string;
  width: number;
  height: number;
}

function boxesOverlap(a: GridBox, b: GridBox, padding: number = 0): boolean {
  return (
    a.x < b.x + b.width + padding &&
    a.x + a.width + padding > b.x &&
    a.y < b.y + b.height + padding &&
    a.y + a.height + padding > b.y
  );
}

function isWithinInterior(
  box: GridBox,
  worldWidth: number,
  worldHeight: number,
  borderMargin: number,
): boolean {
  return (
    box.x >= borderMargin &&
    box.y >= borderMargin &&
    box.x + box.width <= worldWidth - borderMargin &&
    box.y + box.height <= worldHeight - borderMargin
  );
}

function canPlace(
  candidate: GridBox,
  placed: GridBox[],
  worldWidth: number,
  worldHeight: number,
  borderMargin: number,
  padding: number,
): boolean {
  if (!isWithinInterior(candidate, worldWidth, worldHeight, borderMargin)) {
    return false;
  }
  for (const existing of placed) {
    if (boxesOverlap(candidate, existing, padding)) {
      return false;
    }
  }
  return true;
}

/**
 * Place structures onto a deterministic center-outward jittered layout inside the world border.
 * Anchors landmarks near the town center, clusters neighborhoods around them with breathing room,
 * and guarantees non-overlapping footprints within bounds.
 */
export function placeStructuresJitteredGrid<T extends PlaceableItem>(
  items: T[],
  worldWidth: number,
  worldHeight: number,
  rng: PRNG,
  borderMargin: number = 1,
): Array<T & { x: number; y: number }> {
  if (items.length === 0) return [];

  const effectiveMargin = worldWidth >= 28 ? Math.max(borderMargin, 2) : borderMargin;
  const centerX = worldWidth / 2;
  const centerY = worldHeight / 2;

  // Build candidate anchor points on a fine jittered lattice sorted center-outward.
  const step = items.length > 16 ? 3 : 4;
  const anchors: Array<{ x: number; y: number; distSq: number }> = [];

  for (let y = effectiveMargin; y <= worldHeight - effectiveMargin - 2; y += step) {
    for (let x = effectiveMargin; x <= worldWidth - effectiveMargin - 2; x += step) {
      const jitterX = clamp(
        x + randomInt(rng, -1, 1),
        effectiveMargin,
        worldWidth - effectiveMargin - 2,
      );
      const jitterY = clamp(
        y + randomInt(rng, -1, 1),
        effectiveMargin,
        worldHeight - effectiveMargin - 2,
      );
      const dx = jitterX + 1.5 - centerX;
      const dy = jitterY + 1.5 - centerY;
      anchors.push({ x: jitterX, y: jitterY, distSq: dx * dx + dy * dy });
    }
  }

  anchors.sort((a, b) => a.distSq - b.distSq);

  // Light local shuffle within small radial rings so towns feel organic without scattering into corners.
  for (let i = 0; i < anchors.length - 1; i += 1) {
    const swapIdx = Math.min(anchors.length - 1, i + randomInt(rng, 0, 2));
    const tmp = anchors[i];
    anchors[i] = anchors[swapIdx];
    anchors[swapIdx] = tmp;
  }

  const placedBoxes: GridBox[] = [];
  const results: Array<T & { x: number; y: number }> = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    let chosen: GridBox | null = null;

    // 1) Try center-outward radial anchors with 2-tile avenue spacing, then 1-tile spacing.
    const preferredPaddings = items.length <= 16 ? [2, 1] : [1];
    for (const padding of preferredPaddings) {
      if (chosen) break;
      for (const anchor of anchors) {
        const candidate: GridBox = {
          x: clamp(anchor.x, effectiveMargin, worldWidth - effectiveMargin - item.width),
          y: clamp(anchor.y, effectiveMargin, worldHeight - effectiveMargin - item.height),
          width: item.width,
          height: item.height,
        };
        if (canPlace(candidate, placedBoxes, worldWidth, worldHeight, effectiveMargin, padding)) {
          chosen = candidate;
          break;
        }
      }
    }

    // 2) Try random probes clustered around the interior with 1-tile, then 0-tile spacing.
    for (const padding of [1, 0]) {
      if (chosen) break;
      for (let attempt = 0; attempt < 60; attempt += 1) {
        const candidate: GridBox = {
          x: randomInt(rng, effectiveMargin, worldWidth - effectiveMargin - item.width),
          y: randomInt(rng, effectiveMargin, worldHeight - effectiveMargin - item.height),
          width: item.width,
          height: item.height,
        };
        if (canPlace(candidate, placedBoxes, worldWidth, worldHeight, effectiveMargin, padding)) {
          chosen = candidate;
          break;
        }
      }
    }

    // 3) Deterministic exhaustive fallback scan inside borderMargin.
    for (const padding of [1, 0]) {
      if (chosen) break;
      for (let y = borderMargin; y <= worldHeight - borderMargin - item.height; y += 1) {
        if (chosen) break;
        for (let x = borderMargin; x <= worldWidth - borderMargin - item.width; x += 1) {
          const candidate: GridBox = {
            x,
            y,
            width: item.width,
            height: item.height,
          };
          if (canPlace(candidate, placedBoxes, worldWidth, worldHeight, borderMargin, padding)) {
            chosen = candidate;
            break;
          }
        }
      }
    }

    if (!chosen) {
      throw new Error(
        `Unable to place structure "${item.id}" (${item.width}x${item.height}) inside ${worldWidth}x${worldHeight} world`,
      );
    }

    placedBoxes.push(chosen);
    results.push({
      ...item,
      x: chosen.x,
      y: chosen.y,
    });
  }

  return results;
}
