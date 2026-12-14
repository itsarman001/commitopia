import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeBuildingSilhouette,
  getBuildingFrameKeys,
  getStructureOriginOffset,
  getTerrainFrameKey,
  getVegetationFrameKey,
  resolveBuildingTint,
} from "@/lib/render/assets";
import { COMMUNITY_TIERS, LANDMARK_TIERS } from "@/lib/world-engine/landmarks";
import {
  BuildingStyleSchema,
  type BuildingConfig,
  type TileConfig,
  type VegetationConfig,
} from "@/lib/world-engine/types";

function loadAtlasFrames(folder: string, name: string): Record<string, unknown> {
  const raw = readFileSync(join(process.cwd(), "public", "assets", folder, `${name}.json`), "utf8");
  const parsed = JSON.parse(raw) as { frames: Record<string, unknown> };
  return parsed.frames;
}

describe("Phase 6 sprite atlases & asset helpers", () => {
  it("maps every terrain type & elevation to a valid frame in terrain.json", () => {
    const frames = loadAtlasFrames("terrain", "terrain");
    const samples: TileConfig[] = [
      { id: "g", x: 0, y: 0, terrain: "grass", elevation: 0, variant: 3 },
      { id: "p", x: 1, y: 0, terrain: "path", elevation: 0, variant: 2 },
      { id: "w", x: 2, y: 0, terrain: "water", elevation: 0, variant: 1 },
      { id: "h1", x: 3, y: 0, terrain: "hill", elevation: 1, variant: 0 },
      { id: "h2", x: 4, y: 0, terrain: "hill", elevation: 2, variant: 0 },
      { id: "h3", x: 5, y: 0, terrain: "hill", elevation: 3, variant: 0 },
    ];
    for (const tile of samples) {
      expect(frames).toHaveProperty(getTerrainFrameKey(tile));
    }
  });

  it("maps every vegetation kind & variant to a valid frame in trees.json", () => {
    const frames = loadAtlasFrames("trees", "trees");
    const samples: VegetationConfig[] = [
      { id: "t0", kind: "tree", x: 0, y: 0, height: 2, variant: 0 },
      { id: "t3", kind: "tree", x: 1, y: 0, height: 4, variant: 3 },
      { id: "b1", kind: "bush", x: 2, y: 0, height: 1, variant: 1 },
      { id: "f2", kind: "flower", x: 3, y: 0, height: 1, variant: 2 },
      { id: "gt", kind: "grass_tuft", x: 4, y: 0, height: 1, variant: 0 },
    ];
    for (const veg of samples) {
      expect(frames).toHaveProperty(getVegetationFrameKey(veg));
    }
  });

  it("covers all 12 building styles across small, medium, and large footprints in buildings.json", () => {
    const frames = loadAtlasFrames("buildings", "buildings");
    const footprints = [
      { footprint: "small" as const, size: 2 },
      { footprint: "medium" as const, size: 3 },
      { footprint: "large" as const, size: 4 },
    ];

    for (const style of BuildingStyleSchema.options) {
      for (const fp of footprints) {
        const keys = getBuildingFrameKeys({
          id: "b1",
          repoName: "demo",
          url: "https://github.com/octocat/demo",
          description: null,
          x: 0,
          y: 0,
          width: fp.size,
          height: fp.size,
          footprint: fp.footprint,
          floors: 3,
          style,
          color: "#3178c6",
          primaryLanguage: "TypeScript",
          lit: true,
          stars: 10,
          forks: 2,
          pushedAt: "2026-12-01T00:00:00Z",
          isArchived: false,
          isFork: false,
        });
        expect(frames).toHaveProperty(keys.wall);
        expect(frames).toHaveProperty(keys.roof);
        expect(frames).toHaveProperty(keys.windows);
      }
    }
  });

  it("includes every landmark, community structure, and ambient particle in decorations.json", () => {
    const frames = loadAtlasFrames("decorations", "decorations");
    for (const tier of LANDMARK_TIERS) {
      expect(frames).toHaveProperty(tier.kind);
      const offset = getStructureOriginOffset(tier.kind, tier.height);
      expect(offset.originX).toBeGreaterThan(0);
      expect(offset.originY).toBeGreaterThan(0);
    }
    for (const tier of COMMUNITY_TIERS) {
      expect(frames).toHaveProperty(tier.kind);
      const offset = getStructureOriginOffset(tier.kind, tier.height);
      expect(offset.originX).toBeGreaterThan(0);
      expect(offset.originY).toBeGreaterThan(0);
    }
    for (const particle of ["smoke-0", "smoke-1", "sparkle-0", "twinkle-0"]) {
      expect(frames).toHaveProperty(particle);
    }
  });

  it("computes brighter active tints than archived tints and valid building hit polygons", () => {
    const activeTint = resolveBuildingTint("#3178c6", false);
    const archivedTint = resolveBuildingTint("#3178c6", true);
    expect(activeTint).toBeGreaterThan(archivedTint);

    const building: BuildingConfig = {
      id: "b-test",
      repoName: "commitopia",
      url: "https://github.com/octocat/commitopia",
      description: null,
      x: 4,
      y: 6,
      width: 3,
      height: 3,
      footprint: "medium",
      floors: 4,
      style: "glass-tower",
      color: "#3178c6",
      primaryLanguage: "TypeScript",
      lit: true,
      stars: 100,
      forks: 20,
      pushedAt: "2026-12-01T00:00:00Z",
      isArchived: false,
      isFork: false,
    };

    const sil = computeBuildingSilhouette(building);
    expect(sil.outlinePoints).toHaveLength(12);
    expect(sil.hitPolygon.contains(sil.centerX, sil.centerY - 10)).toBe(true);
    expect(sil.bounds.minY).toBeLessThan(sil.centerY - sil.heightPx);
  });
});
