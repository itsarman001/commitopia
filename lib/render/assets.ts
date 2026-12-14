import { Assets, Polygon, type Spritesheet, type Texture } from "pixi.js";
import type {
  BuildingConfig,
  BuildingFootprint,
  CommunityStructureKind,
  LandmarkKind,
  TileConfig,
  VegetationConfig,
} from "@/lib/world-engine/types";
import { gridToScreen, parseHexColor, shadeColor, TILE_HALF_HEIGHT, TILE_HALF_WIDTH } from "./iso";

/** Bundle of loaded PixiJS spritesheet atlases for the Commitopia isometric world. */
export interface WorldAtlasBundle {
  terrain: Spritesheet;
  trees: Spritesheet;
  buildings: Spritesheet;
  decorations: Spritesheet;
}

const ATLAS_URLS = {
  terrain: "/assets/terrain/terrain.json",
  trees: "/assets/trees/trees.json",
  buildings: "/assets/buildings/buildings.json",
  decorations: "/assets/decorations/decorations.json",
} as const;

let cachedBundlePromise: Promise<WorldAtlasBundle | null> | null = null;

function applyNearestScaleMode(sheet: Spritesheet): void {
  if (sheet.textureSource) {
    sheet.textureSource.scaleMode = "nearest";
  }
  for (const texture of Object.values(sheet.textures)) {
    if (texture?.source) {
      texture.source.scaleMode = "nearest";
    }
  }
}

/** Load and cache all 4 pixel-art spritesheet atlases with crisp nearest-neighbor scaling. */
export async function loadWorldAssets(): Promise<WorldAtlasBundle | null> {
  if (cachedBundlePromise) {
    return cachedBundlePromise;
  }

  cachedBundlePromise = (async () => {
    try {
      const [terrain, trees, buildings, decorations] = await Promise.all([
        Assets.load<Spritesheet>(ATLAS_URLS.terrain),
        Assets.load<Spritesheet>(ATLAS_URLS.trees),
        Assets.load<Spritesheet>(ATLAS_URLS.buildings),
        Assets.load<Spritesheet>(ATLAS_URLS.decorations),
      ]);
      applyNearestScaleMode(terrain);
      applyNearestScaleMode(trees);
      applyNearestScaleMode(buildings);
      applyNearestScaleMode(decorations);
      return { terrain, trees, buildings, decorations };
    } catch (error) {
      cachedBundlePromise = null;
      console.warn(
        "Falling back to procedural vector shapes; failed to load sprite atlases.",
        error,
      );
      return null;
    }
  })();

  return cachedBundlePromise;
}

/** Resolve the terrain sprite frame key for a tile. */
export function getTerrainFrameKey(tile: TileConfig): string {
  const variant = tile.variant % 4;
  switch (tile.terrain) {
    case "water":
      return `water-${variant}`;
    case "path":
      return `path-${variant}`;
    case "hill": {
      const elev = Math.max(1, Math.min(3, tile.elevation || 1));
      return `hill-${elev}`;
    }
    case "grass":
    default:
      return `grass-${variant}`;
  }
}

/** Resolve the vegetation sprite frame key for a flora item. */
export function getVegetationFrameKey(veg: VegetationConfig): string {
  switch (veg.kind) {
    case "tree":
      return `tree-${veg.variant % 4}`;
    case "bush":
      return `bush-${veg.variant % 2}`;
    case "flower":
      return `flower-${veg.variant % 4}`;
    case "grass_tuft":
    default:
      return "grass-tuft-0";
  }
}

/** Compute the building wall, roof, and window sprite frame keys for a building config. */
export function getBuildingFrameKeys(building: BuildingConfig): {
  wall: string;
  roof: string;
  windows: string;
} {
  return {
    wall: `wall-${building.style}-${building.footprint}`,
    roof: `roof-${building.style}-${building.footprint}`,
    windows: `win-${building.footprint}`,
  };
}

/** Compute language tint color applied to neutral grayscale building sprites. */
export function resolveBuildingTint(hexColor: string, isArchived: boolean): number {
  const base = parseHexColor(hexColor);
  // Brighten slightly so dark language colors (e.g. Ruby, C#) preserve crisp shading,
  // while archived repos look muted/weathered.
  return shadeColor(base, isArchived ? -0.18 : 0.22);
}

export const BUILDING_FLOOR_HEIGHT_PX = 14;
export const BUILDING_ROOF_HEADROOM_PX = 34;

export const BUILDING_FOOTPRINT_METRICS: Record<
  BuildingFootprint,
  { halfW: number; halfH: number; spriteHalfW: number }
> = {
  small: { halfW: 55, halfH: 27, spriteHalfW: 57 },
  medium: { halfW: 83, halfH: 41, spriteHalfW: 85 },
  large: { halfW: 110, halfH: 55, spriteHalfW: 112 },
};

/** Compute building center, silhouette polygon, and screen bounds for hit-testing & culling. */
export function computeBuildingSilhouette(building: BuildingConfig): {
  centerX: number;
  centerY: number;
  heightPx: number;
  outlinePoints: number[];
  hitPolygon: Polygon;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
} {
  const top = gridToScreen({ x: building.x, y: building.y });
  const right = gridToScreen({ x: building.x + building.width, y: building.y });
  const bottom = gridToScreen({
    x: building.x + building.width,
    y: building.y + building.height,
  });
  const left = gridToScreen({ x: building.x, y: building.y + building.height });

  const centerX = (top.x + bottom.x) / 2;
  const centerY = (top.y + bottom.y) / 2;
  const { halfW, halfH } = BUILDING_FOOTPRINT_METRICS[building.footprint];

  const bRight = { x: centerX + halfW, y: centerY };
  const bBottom = { x: centerX, y: centerY + halfH };
  const bLeft = { x: centerX - halfW, y: centerY };

  const heightPx = building.floors * BUILDING_FLOOR_HEIGHT_PX;
  const rTop = { x: centerX, y: centerY - halfH - heightPx };
  const rRight = { x: centerX + halfW, y: centerY - heightPx };
  const rLeft = { x: centerX - halfW, y: centerY - heightPx };

  const outlinePoints = [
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

  // Keep unused `right`/`left` clarity
  void right;
  void left;

  return {
    centerX,
    centerY,
    heightPx,
    outlinePoints,
    hitPolygon: new Polygon(outlinePoints),
    bounds: {
      minX: bLeft.x - 6,
      minY: rTop.y - 28,
      maxX: bRight.x + 6,
      maxY: bBottom.y + 6,
    },
  };
}

/** Local origin offset (matching `scripts/generate-assets.mjs`) for landmark & community sprites. */
export function getStructureOriginOffset(
  kind: LandmarkKind | CommunityStructureKind,
  heightTiles: number,
): { originX: number; originY: number; headroom: number } {
  const headroomMap: Record<LandmarkKind | CommunityStructureKind, number> = {
    "starlight-fountain": 40,
    "stellar-observatory": 60,
    "monument-spire": 88,
    "grand-citadel": 96,
    "town-plaza": 30,
    "market-stall": 30,
    "guild-hall": 42,
    "grand-amphitheater": 48,
  };
  const headroom = headroomMap[kind];
  return {
    originX: heightTiles * TILE_HALF_WIDTH + 4,
    originY: headroom + 2,
    headroom,
  };
}

/** Look up a texture safely from a spritesheet. */
export function getSheetTexture(sheet: Spritesheet, key: string): Texture | null {
  return sheet.textures[key] ?? null;
}

/** Styles that feature rooftop chimneys or smokestacks for subtle ambient smoke puffs. */
export const SMOKESTACK_STYLES = new Set([
  "iron-foundry",
  "brick-workshop",
  "cottage",
  "timber-lodge",
  "artisan-villa",
]);

/** Re-export tile half dimensions so asset placement stays coupled to canonical projection. */
export { TILE_HALF_HEIGHT, TILE_HALF_WIDTH };
