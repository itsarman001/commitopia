import type { WorldConfig } from "@/lib/world-engine/types";

export interface OgBuildingPreview {
  id: string;
  cx: number;
  cy: number;
  widthPx: number;
  heightPx: number;
  color: string;
  lit: boolean;
  depth: number;
}

/**
 * Project `WorldConfig` buildings into normalized isometric preview shapes for `next/og` SVG rendering.
 * Keeps Satori JSX free of complex math and makes OG preview geometry unit-testable.
 */
export function buildOgBuildingPreviews(
  world: WorldConfig,
  boxWidth: number,
  boxHeight: number,
): OgBuildingPreview[] {
  const mapW = Math.max(1, world.metadata.width);
  const mapH = Math.max(1, world.metadata.height);
  const span = mapW + mapH;
  const halfW = (boxWidth * 0.44) / Math.max(1, span / 2);
  const halfH = halfW * 0.5;
  const originX = boxWidth / 2;
  const originY = boxHeight * 0.24;

  const items: OgBuildingPreview[] = world.buildings.map((b) => {
    const gx = b.x + b.width / 2;
    const gy = b.y + b.height / 2;
    const cx = originX + (gx - gy) * halfW;
    const cy = originY + (gx + gy) * halfH;
    return {
      id: b.id,
      cx: Math.round(cx),
      cy: Math.round(cy),
      widthPx: Math.max(14, Math.round(b.width * halfW * 1.4)),
      heightPx: Math.max(14, Math.round(12 + b.floors * 7)),
      color: b.color,
      lit: b.lit,
      depth: gx + gy,
    };
  });

  items.sort((a, b) => a.depth - b.depth);
  return items;
}
