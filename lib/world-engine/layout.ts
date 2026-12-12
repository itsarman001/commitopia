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
 * Place structures onto a deterministic jittered grid inside the world border.
 * Guarantees non-overlapping footprints and strict bounds compliance.
 */
export function placeStructuresJitteredGrid<T extends PlaceableItem>(
  items: T[],
  worldWidth: number,
  worldHeight: number,
  rng: PRNG,
  borderMargin: number = 1,
): Array<T & { x: number; y: number }> {
  if (items.length === 0) return [];

  const interiorWidth = worldWidth - borderMargin * 2;
  const interiorHeight = worldHeight - borderMargin * 2;

  const cols = Math.max(1, Math.ceil(Math.sqrt(items.length)));
  const rows = Math.max(1, Math.ceil(items.length / cols));
  const cellW = Math.max(1, Math.floor(interiorWidth / cols));
  const cellH = Math.max(1, Math.floor(interiorHeight / rows));

  // Build jittered grid slot indices and order them near the center outward for larger landmarks.
  const slots: Array<{ col: number; row: number; centerDist: number }> = [];
  const midCol = (cols - 1) / 2;
  const midRow = (rows - 1) / 2;

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const dx = col - midCol;
      const dy = row - midRow;
      slots.push({ col, row, centerDist: dx * dx + dy * dy });
    }
  }

  // Deterministic shuffle within distance bands so worlds look organic while landmarks stay central.
  slots.sort((a, b) => a.centerDist - b.centerDist);
  for (let i = slots.length - 1; i > 0; i -= 1) {
    const windowStart = Math.max(0, i - 2);
    const j = randomInt(rng, windowStart, i);
    const tmp = slots[i];
    slots[i] = slots[j];
    slots[j] = tmp;
  }

  const placedBoxes: GridBox[] = [];
  const results: Array<T & { x: number; y: number }> = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const slot = slots[i % slots.length];

    const slotX = borderMargin + slot.col * cellW;
    const slotY = borderMargin + slot.row * cellH;
    const maxJitterX = Math.max(0, cellW - item.width);
    const maxJitterY = Math.max(0, cellH - item.height);

    const preferredX = clamp(
      slotX + randomInt(rng, 0, maxJitterX),
      borderMargin,
      worldWidth - borderMargin - item.width,
    );
    const preferredY = clamp(
      slotY + randomInt(rng, 0, maxJitterY),
      borderMargin,
      worldHeight - borderMargin - item.height,
    );

    let chosen: GridBox | null = null;

    // 1) Try preferred jittered spot with 1-tile breathing space.
    const preferredCandidate: GridBox = {
      x: preferredX,
      y: preferredY,
      width: item.width,
      height: item.height,
    };
    if (canPlace(preferredCandidate, placedBoxes, worldWidth, worldHeight, borderMargin, 1)) {
      chosen = preferredCandidate;
    }

    // 2) Try random jittered probes with 1-tile spacing, then 0-tile spacing.
    for (const padding of [1, 0]) {
      if (chosen) break;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const candidate: GridBox = {
          x: randomInt(rng, borderMargin, worldWidth - borderMargin - item.width),
          y: randomInt(rng, borderMargin, worldHeight - borderMargin - item.height),
          width: item.width,
          height: item.height,
        };
        if (canPlace(candidate, placedBoxes, worldWidth, worldHeight, borderMargin, padding)) {
          chosen = candidate;
          break;
        }
      }
    }

    // 3) Deterministic exhaustive fallback scan if probes were crowded.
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
