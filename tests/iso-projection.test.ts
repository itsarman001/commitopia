import { describe, expect, it } from "vitest";
import {
  computeCameraFit,
  computeDepthKey,
  DepthLayer,
  getWorldScreenBounds,
  gridToScreen,
  isRectVisible,
  MAX_CAMERA_SCALE,
  MIN_CAMERA_SCALE,
  parseHexColor,
  screenToGrid,
  shadeColor,
  TILE_HEIGHT,
  TILE_WIDTH,
} from "@/lib/render/iso";

describe("Isometric Projection Helpers (Phase 4)", () => {
  it("uses canonical 64x32 tile dimensions", () => {
    expect(TILE_WIDTH).toBe(64);
    expect(TILE_HEIGHT).toBe(32);
    expect(gridToScreen({ x: 1, y: 0 })).toEqual({ x: 32, y: 16 });
    expect(gridToScreen({ x: 0, y: 1 })).toEqual({ x: -32, y: 16 });
    expect(gridToScreen({ x: 1, y: 1 })).toEqual({ x: 0, y: 32 });
  });

  it("round-trips screenToGrid(gridToScreen(p)) back to p", () => {
    const samples = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: 12, y: 27 },
      { x: 59, y: 59 },
      { x: 14.5, y: 8.25 },
      { x: -3, y: 7 },
    ];

    for (const point of samples) {
      const roundTripped = screenToGrid(gridToScreen(point));
      expect(roundTripped.x).toBeCloseTo(point.x, 10);
      expect(roundTripped.y).toBeCloseTo(point.y, 10);

      const elevatedTripped = screenToGrid(gridToScreen(point, 2), 2);
      expect(elevatedTripped.x).toBeCloseTo(point.x, 10);
      expect(elevatedTripped.y).toBeCloseTo(point.y, 10);
    }
  });

  it("orders depth keys by grid x + y center then by layer", () => {
    const terrain = computeDepthKey(5, 5, DepthLayer.TERRAIN);
    const path = computeDepthKey(5, 5, DepthLayer.PATH);
    const tree = computeDepthKey(5, 5, DepthLayer.VEGETATION);
    const structure = computeDepthKey(5, 5, DepthLayer.STRUCTURE);
    expect(terrain).toBeLessThan(path);
    expect(path).toBeLessThan(tree);
    expect(tree).toBeLessThan(structure);

    // 4x4 building at (10, 10) vs surrounding 1x1 trees
    const building = computeDepthKey(10, 10, DepthLayer.STRUCTURE, 4, 4);
    const treeBehindLeft = computeDepthKey(9, 13, DepthLayer.VEGETATION);
    const treeBehindTop = computeDepthKey(13, 9, DepthLayer.VEGETATION);
    const treeFrontLeft = computeDepthKey(10, 14, DepthLayer.VEGETATION);
    const treeFrontRight = computeDepthKey(14, 10, DepthLayer.VEGETATION);

    expect(treeBehindLeft).toBeLessThan(building);
    expect(treeBehindTop).toBeLessThan(building);
    expect(building).toBeLessThan(treeFrontLeft);
    expect(building).toBeLessThan(treeFrontRight);
  });

  it("computes symmetric world screen bounds and shades hex colors deterministically", () => {
    const bounds = getWorldScreenBounds(20, 20, 100);
    expect(bounds.width).toBeGreaterThan(20 * TILE_WIDTH);
    expect(bounds.height).toBeGreaterThan(20 * TILE_HEIGHT);
    expect(bounds.centerX).toBeCloseTo(0, 5);

    const base = parseHexColor("#3178c6");
    expect(shadeColor(base, -0.3)).toBeLessThan(base);
    expect(shadeColor(base, 0.3)).toBeGreaterThan(base);
  });

  it("fits the camera inside min/max zoom and centers on world bounds", () => {
    const smallWorld = getWorldScreenBounds(20, 20, 100);
    const smallFit = computeCameraFit(smallWorld, 1280, 800);
    expect(smallFit.scale).toBeGreaterThanOrEqual(MIN_CAMERA_SCALE);
    expect(smallFit.scale).toBeLessThanOrEqual(MAX_CAMERA_SCALE);
    expect(smallFit.minScale).toBeLessThanOrEqual(smallFit.scale);
    expect(smallFit.maxScale).toBe(MAX_CAMERA_SCALE);
    expect(smallFit.centerX).toBe(smallWorld.centerX);
    expect(smallFit.centerY).toBe(smallWorld.centerY);

    const hugeWorld = getWorldScreenBounds(60, 60, 140);
    const hugeFit = computeCameraFit(hugeWorld, 1280, 800);
    expect(hugeFit.scale).toBeLessThan(smallFit.scale);
    expect(hugeFit.scale / hugeWorld.width).toBeLessThanOrEqual(1);
    expect(hugeFit.minScale).toBeGreaterThanOrEqual(MIN_CAMERA_SCALE);
  });

  it("culls rectangles outside the viewport and keeps padded neighbors visible", () => {
    const view = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    const inside = { minX: 10, minY: 10, maxX: 20, maxY: 20 };
    const touching = { minX: 100, minY: 40, maxX: 120, maxY: 60 };
    const far = { minX: 140, minY: 140, maxX: 180, maxY: 180 };

    expect(isRectVisible(inside, view)).toBe(true);
    expect(isRectVisible(touching, view)).toBe(true);
    expect(isRectVisible(far, view)).toBe(false);
    expect(isRectVisible(far, view, 50)).toBe(true);
  });
});
