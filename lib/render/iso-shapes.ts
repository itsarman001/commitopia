import { Graphics, Polygon } from "pixi.js";
import type {
  BuildingConfig,
  CommunityStructureConfig,
  LandmarkConfig,
  TileConfig,
  VegetationConfig,
} from "@/lib/world-engine/types";
import {
  ELEVATION_STEP,
  gridToScreen,
  parseHexColor,
  shadeColor,
  TILE_HALF_HEIGHT,
  TILE_HALF_WIDTH,
} from "./iso";

const GRASS_COLORS = [0x6f9463, 0x668a5a, 0x789d6c, 0x5e8053];
const PATH_COLORS = [0xcbb28b, 0xc1a67e, 0xd4bc97, 0xb89e76];
const WATER_COLORS = [0x709fb5, 0x78a7bd, 0x6796ac, 0x73a2b8];
const FLOWER_COLORS = [0xe0a0aa, 0xe3c56f, 0x8fb8cf, 0xd69a70];

/** Draw one isometric terrain tile diamond (plus skirt/cliff faces on hills and shoreline). */
export function drawIsoTile(g: Graphics, tile: TileConfig): void {
  const isWater = tile.terrain === "water";
  const visualElevation = isWater ? -0.35 : tile.elevation;
  const top = gridToScreen({ x: tile.x, y: tile.y }, visualElevation);
  const rightX = top.x + TILE_HALF_WIDTH;
  const rightY = top.y + TILE_HALF_HEIGHT;
  const bottomX = top.x;
  const bottomY = top.y + TILE_HALF_HEIGHT * 2;
  const leftX = top.x - TILE_HALF_WIDTH;
  const leftY = top.y + TILE_HALF_HEIGHT;

  let topColor = GRASS_COLORS[tile.variant % GRASS_COLORS.length];
  if (isWater) {
    topColor = WATER_COLORS[tile.variant % WATER_COLORS.length];
  } else if (tile.terrain === "path") {
    topColor = PATH_COLORS[tile.variant % PATH_COLORS.length];
  } else if (tile.terrain === "hill") {
    topColor = tile.elevation >= 2 ? 0x8e9f76 : 0x83946b;
  }

  // Draw extruded side skirts for elevated hills or subtle thickness on grass/path.
  const skirtDepth =
    tile.terrain === "hill" ? tile.elevation * ELEVATION_STEP + 6 : isWater ? 4 : 5;
  const leftSkirt = isWater ? 0x4d7486 : tile.terrain === "hill" ? 0x756b5a : 0x4b6a41;
  const rightSkirt = isWater ? 0x405f70 : tile.terrain === "hill" ? 0x60584a : 0x3e5a35;

  g.poly([
    leftX,
    leftY,
    bottomX,
    bottomY,
    bottomX,
    bottomY + skirtDepth,
    leftX,
    leftY + skirtDepth,
  ]).fill(leftSkirt);
  g.poly([
    bottomX,
    bottomY,
    rightX,
    rightY,
    rightX,
    rightY + skirtDepth,
    bottomX,
    bottomY + skirtDepth,
  ]).fill(rightSkirt);

  // Top diamond surface
  g.poly([top.x, top.y, rightX, rightY, bottomX, bottomY, leftX, leftY]).fill(topColor);

  // Subtle top bevel / path cobblestones / water shimmer
  g.poly([top.x, top.y, rightX, rightY, bottomX, bottomY, leftX, leftY]).stroke({
    color: isWater ? 0xa9cbd8 : 0xffffff,
    alpha: isWater ? 0.2 : 0.08,
    width: 1,
  });

  if (tile.terrain === "path") {
    g.circle(top.x - 4, top.y + TILE_HALF_HEIGHT - 1, 2).fill({ color: 0x9c8256, alpha: 0.45 });
    g.circle(top.x + 6, top.y + TILE_HALF_HEIGHT + 2, 1.5).fill({ color: 0xe6d3ad, alpha: 0.5 });
  } else if (isWater && tile.variant % 2 === 0) {
    g.moveTo(top.x - 10, top.y + TILE_HALF_HEIGHT)
      .lineTo(top.x + 8, top.y + TILE_HALF_HEIGHT)
      .stroke({ color: 0x93c5fd, alpha: 0.35, width: 1.2 });
  }
}

export interface ExtrudedBuildingMetrics {
  hitPolygon: Polygon;
  outlinePoints: number[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

/** Draw an extruded isometric building box and return its silhouette hit polygon and bounds. */
export function drawExtrudedBuilding(
  g: Graphics,
  building: BuildingConfig,
  selected: boolean = false,
): ExtrudedBuildingMetrics {
  const top = gridToScreen({ x: building.x, y: building.y });
  const right = gridToScreen({ x: building.x + building.width, y: building.y });
  const bottom = gridToScreen({
    x: building.x + building.width,
    y: building.y + building.height,
  });
  const left = gridToScreen({ x: building.x, y: building.y + building.height });

  // Inset building footprint slightly from tile edges so streets/margins stay visible.
  const cx = (top.x + bottom.x) / 2;
  const cy = (top.y + bottom.y) / 2;
  const inset = 0.86;
  const shrink = (p: { x: number; y: number }) => ({
    x: cx + (p.x - cx) * inset,
    y: cy + (p.y - cy) * inset,
  });

  const bTop = shrink(top);
  const bRight = shrink(right);
  const bBottom = shrink(bottom);
  const bLeft = shrink(left);

  const heightPx = 18 + building.floors * 14;

  const rTop = { x: bTop.x, y: bTop.y - heightPx };
  const rRight = { x: bRight.x, y: bRight.y - heightPx };
  const rBottom = { x: bBottom.x, y: bBottom.y - heightPx };
  const rLeft = { x: bLeft.x, y: bLeft.y - heightPx };

  const roofColor = parseHexColor(building.color);
  const leftFaceColor = shadeColor(roofColor, -0.22);
  const rightFaceColor = shadeColor(roofColor, -0.44);

  // Ground shadow
  g.poly([
    bLeft.x + 4,
    bLeft.y + 3,
    bBottom.x + 6,
    bBottom.y + 4,
    bRight.x + 6,
    bRight.y + 2,
    bTop.x + 4,
    bTop.y + 2,
  ]).fill({ color: 0x020617, alpha: 0.28 });

  // Left wall
  g.poly([bLeft.x, bLeft.y, bBottom.x, bBottom.y, rBottom.x, rBottom.y, rLeft.x, rLeft.y])
    .fill(leftFaceColor)
    .stroke({ color: 0x0f172a, alpha: 0.35, width: 1 });

  // Right wall
  g.poly([bBottom.x, bBottom.y, bRight.x, bRight.y, rRight.x, rRight.y, rBottom.x, rBottom.y])
    .fill(rightFaceColor)
    .stroke({ color: 0x0f172a, alpha: 0.4, width: 1 });

  // Roof
  g.poly([rTop.x, rTop.y, rRight.x, rRight.y, rBottom.x, rBottom.y, rLeft.x, rLeft.y])
    .fill(roofColor)
    .stroke({ color: 0xffffff, alpha: 0.32, width: 1.2 });

  // Windows on left & right facades
  const windowColor = building.lit ? 0xfef08a : 0x1e293b;
  const windowAlpha = building.lit ? 0.92 : 0.65;
  const cols = Math.max(2, building.width);
  const rows = building.floors;

  const drawWallWindows = (
    aBottom: { x: number; y: number },
    bBottomPt: { x: number; y: number },
  ) => {
    for (let row = 0; row < rows; row += 1) {
      const v0 = (row + 0.28) / (rows + 0.35);
      const v1 = (row + 0.72) / (rows + 0.35);
      for (let col = 0; col < cols; col += 1) {
        const u0 = (col + 0.26) / cols;
        const u1 = (col + 0.74) / cols;
        const p0x = aBottom.x + (bBottomPt.x - aBottom.x) * u0;
        const p0y = aBottom.y + (bBottomPt.y - aBottom.y) * u0;
        const p1x = aBottom.x + (bBottomPt.x - aBottom.x) * u1;
        const p1y = aBottom.y + (bBottomPt.y - aBottom.y) * u1;
        g.poly([
          p0x,
          p0y - heightPx * v0,
          p1x,
          p1y - heightPx * v0,
          p1x,
          p1y - heightPx * v1,
          p0x,
          p0y - heightPx * v1,
        ]).fill({ color: windowColor, alpha: windowAlpha });
      }
    }
  };

  drawWallWindows(bLeft, bBottom);
  drawWallWindows(bBottom, bRight);

  // Roof accent detail for archived or high-tier buildings
  if (building.isArchived) {
    g.poly([rTop.x, rTop.y, rRight.x, rRight.y, rBottom.x, rBottom.y, rLeft.x, rLeft.y]).fill({
      color: 0x0f172a,
      alpha: 0.25,
    });
  }

  const silhouette = [
    rTop.x,
    rTop.y,
    rRight.x,
    rRight.y,
    bRight.x,
    bRight.y,
    bBottom.x,
    bBottom.y,
    bLeft.x,
    bLeft.y,
    rLeft.x,
    rLeft.y,
  ];

  if (selected) {
    g.poly(silhouette).stroke({ color: 0xfef08a, width: 2.5, alpha: 0.95 });
  }

  return {
    hitPolygon: new Polygon(silhouette),
    outlinePoints: silhouette,
    bounds: {
      minX: Math.min(bLeft.x, rLeft.x) - 6,
      minY: rTop.y - 6,
      maxX: Math.max(bRight.x, rRight.x) + 6,
      maxY: bBottom.y + 6,
    },
  };
}

/** Draw procedural isometric landmark monument (fountain, observatory, spire, or citadel). */
export function drawIsoLandmark(
  g: Graphics,
  landmark: LandmarkConfig,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const top = gridToScreen({ x: landmark.x, y: landmark.y });
  const right = gridToScreen({ x: landmark.x + landmark.width, y: landmark.y });
  const bottom = gridToScreen({ x: landmark.x + landmark.width, y: landmark.y + landmark.height });
  const left = gridToScreen({ x: landmark.x, y: landmark.y + landmark.height });
  const cx = (top.x + bottom.x) / 2;
  const cy = (top.y + bottom.y) / 2;

  // Stone courtyard plinth
  g.poly([top.x, top.y, right.x, right.y, bottom.x, bottom.y, left.x, left.y])
    .fill(0xcbd5e1)
    .stroke({ color: 0x64748b, width: 1.5 });

  const spireHeight =
    landmark.kind === "grand-citadel"
      ? 92
      : landmark.kind === "monument-spire"
        ? 84
        : landmark.kind === "stellar-observatory"
          ? 56
          : 36;

  if (landmark.kind === "starlight-fountain") {
    g.ellipse(cx, cy, 24, 12).fill(0x94a3b8).stroke({ color: 0x475569, width: 1.5 });
    g.ellipse(cx, cy - 2, 18, 9).fill(0x38bdf8);
    g.poly([cx, cy - spireHeight, cx + 6, cy - 6, cx, cy - 2, cx - 6, cy - 6]).fill(0xfef08a);
  } else if (landmark.kind === "stellar-observatory") {
    g.poly([
      cx - 26,
      cy,
      cx,
      cy + 13,
      cx + 26,
      cy,
      cx + 26,
      cy - 22,
      cx,
      cy - 9,
      cx - 26,
      cy - 22,
    ]).fill(0x475569);
    g.circle(cx, cy - 24, 22).fill(0x1e3a8a);
    g.ellipse(cx, cy - 24, 22, 11).fill(0x3b82f6);
    g.moveTo(cx + 6, cy - 30)
      .lineTo(cx + 22, cy - 46)
      .stroke({ color: 0xfbbf24, width: 4 });
  } else {
    // Monument spire / grand citadel golden obelisk + base
    const baseW = landmark.kind === "grand-citadel" ? 34 : 22;
    g.poly([cx - baseW, cy, cx, cy + baseW * 0.5, cx + baseW, cy, cx, cy - baseW * 0.5]).fill(
      0x94a3b8,
    );
    g.poly([cx, cy - spireHeight, cx + baseW * 0.55, cy, cx, cy + baseW * 0.28]).fill(0xd97706);
    g.poly([cx, cy - spireHeight, cx, cy + baseW * 0.28, cx - baseW * 0.55, cy]).fill(0xfbbf24);
    g.circle(cx, cy - spireHeight, 4).fill(0xfef9c3);
  }

  return {
    minX: left.x - 8,
    minY: cy - spireHeight - 10,
    maxX: right.x + 8,
    maxY: bottom.y + 8,
  };
}

/** Draw procedural community structure (plaza, stall, guild hall, or amphitheater). */
export function drawIsoCommunityStructure(
  g: Graphics,
  structure: CommunityStructureConfig,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const top = gridToScreen({ x: structure.x, y: structure.y });
  const right = gridToScreen({ x: structure.x + structure.width, y: structure.y });
  const bottom = gridToScreen({
    x: structure.x + structure.width,
    y: structure.y + structure.height,
  });
  const left = gridToScreen({ x: structure.x, y: structure.y + structure.height });
  const cx = (top.x + bottom.x) / 2;
  const cy = (top.y + bottom.y) / 2;

  // Paved plaza base
  g.poly([top.x, top.y, right.x, right.y, bottom.x, bottom.y, left.x, left.y])
    .fill(0xe2c799)
    .stroke({ color: 0x9a7b4f, width: 1.5 });

  let heightPx = 28;
  if (structure.kind === "town-plaza") {
    heightPx = 24;
    g.ellipse(cx, cy, 20, 10).fill(0xf43f5e);
    g.ellipse(cx, cy - 3, 14, 7).fill(0xfda4af);
    g.rect(cx - 2, cy - 22, 4, 18).fill(0x334155);
    g.circle(cx, cy - 24, 4).fill(0xfef08a);
  } else if (structure.kind === "market-stall") {
    heightPx = 26;
    g.poly([cx - 18, cy, cx, cy + 9, cx + 18, cy, cx, cy - 9]).fill(0x78350f);
    g.poly([cx - 20, cy - 16, cx, cy - 26, cx + 20, cy - 16, cx, cy - 6])
      .fill(0xfb7185)
      .stroke({ color: 0xfff1f2, width: 1.5 });
  } else {
    // Guild hall / Grand amphitheater
    heightPx = structure.kind === "grand-amphitheater" ? 44 : 38;
    g.poly([cx - 28, cy, cx, cy + 14, cx, cy + 14 - 22, cx - 28, cy - 22]).fill(0xbe123c);
    g.poly([cx, cy + 14, cx + 28, cy, cx + 28, cy - 22, cx, cy + 14 - 22]).fill(0x9f1239);
    g.poly([cx - 30, cy - 22, cx, cy - heightPx, cx + 30, cy - 22, cx, cy - 8])
      .fill(0xf43f5e)
      .stroke({ color: 0xffe4e6, width: 1 });
  }

  return {
    minX: left.x - 8,
    minY: cy - heightPx - 8,
    maxX: right.x + 8,
    maxY: bottom.y + 8,
  };
}

/** Draw procedural isometric vegetation (tree, bush, flower, or grass tuft). */
export function drawIsoVegetation(
  g: Graphics,
  veg: VegetationConfig,
  elevation: number,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const center = gridToScreen({ x: veg.x + 0.5, y: veg.y + 0.5 }, elevation);
  const cx = center.x;
  const cy = center.y;

  if (veg.kind === "tree") {
    const scale = 0.75 + veg.height * 0.22;
    const trunkH = 10 * scale;
    const canopyH = 22 * scale;
    const radius = 10 * scale;

    // Shadow
    g.ellipse(cx + 3, cy + 2, radius * 0.9, radius * 0.45).fill({ color: 0x020617, alpha: 0.25 });
    // Trunk
    g.rect(cx - 2.5, cy - trunkH, 5, trunkH).fill(0x78350f);
    // Two-tier layered canopy
    const baseGreen = veg.variant % 2 === 0 ? 0x15803d : 0x166534;
    const topGreen = veg.variant % 2 === 0 ? 0x22c55e : 0x4ade80;
    g.poly([
      cx,
      cy - trunkH - canopyH,
      cx + radius,
      cy - trunkH + 2,
      cx,
      cy - trunkH + 7,
      cx - radius,
      cy - trunkH + 2,
    ]).fill(baseGreen);
    g.poly([
      cx,
      cy - trunkH - canopyH - 5,
      cx + radius * 0.72,
      cy - trunkH - canopyH * 0.35,
      cx,
      cy - trunkH - canopyH * 0.2,
      cx - radius * 0.72,
      cy - trunkH - canopyH * 0.35,
    ]).fill(topGreen);

    return {
      minX: cx - radius - 4,
      minY: cy - trunkH - canopyH - 8,
      maxX: cx + radius + 4,
      maxY: cy + 6,
    };
  }

  if (veg.kind === "bush") {
    g.ellipse(cx, cy + 1, 9, 4.5).fill({ color: 0x020617, alpha: 0.2 });
    g.circle(cx - 4, cy - 3, 5.5).fill(0x166534);
    g.circle(cx + 4, cy - 3, 5).fill(0x15803d);
    g.circle(cx, cy - 6, 6).fill(0x22c55e);
    return { minX: cx - 10, minY: cy - 13, maxX: cx + 10, maxY: cy + 6 };
  }

  if (veg.kind === "flower") {
    const petal = FLOWER_COLORS[veg.variant % FLOWER_COLORS.length];
    g.moveTo(cx, cy)
      .lineTo(cx, cy - 6)
      .stroke({ color: 0x16a34a, width: 1.5 });
    g.circle(cx, cy - 7, 3).fill(petal);
    g.circle(cx + 3, cy - 5, 2.2).fill(petal);
    g.circle(cx - 3, cy - 5, 2.2).fill(petal);
    return { minX: cx - 6, minY: cy - 11, maxX: cx + 6, maxY: cy + 3 };
  }

  // grass_tuft
  g.moveTo(cx - 3, cy)
    .lineTo(cx - 5, cy - 6)
    .moveTo(cx, cy)
    .lineTo(cx, cy - 7)
    .moveTo(cx + 3, cy)
    .lineTo(cx + 5, cy - 6)
    .stroke({ color: 0x86efac, width: 1.4 });
  return { minX: cx - 7, minY: cy - 9, maxX: cx + 7, maxY: cy + 3 };
}
