/** Canonical isometric tile dimensions (2:1 diamond projection). */
export const TILE_WIDTH = 64;
export const TILE_HEIGHT = 32;
export const TILE_HALF_WIDTH = TILE_WIDTH / 2;
export const TILE_HALF_HEIGHT = TILE_HEIGHT / 2;

/** Vertical screen offset in pixels per integer terrain elevation unit. */
export const ELEVATION_STEP = 10;

/** 2D integer or fractional grid point. */
export interface GridPoint {
  x: number;
  y: number;
}

/** 2D screen-space point in pixels. */
export interface ScreenPoint {
  x: number;
  y: number;
}

/** Depth sorting layer tie-breakers at identical `x + y`. */
export const DepthLayer = {
  TERRAIN: 0,
  PATH: 1,
  VEGETATION: 2,
  STRUCTURE: 3,
  HIGHLIGHT: 4,
} as const;

export type DepthLayerValue = (typeof DepthLayer)[keyof typeof DepthLayer];

/** Screen-space bounding box of an isometric world. */
export interface WorldScreenBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

/** Axis-aligned screen-space rectangle used for viewport culling tests. */
export interface ScreenRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Camera zoom/center values derived from a world's screen bounds. */
export interface CameraFit {
  scale: number;
  minScale: number;
  maxScale: number;
  centerX: number;
  centerY: number;
}

/** Absolute zoom floor; prevents worlds from shrinking into an unreadable speck. */
export const MIN_CAMERA_SCALE = 0.2;
/** Absolute zoom ceiling for the placeholder isometric pass. */
export const MAX_CAMERA_SCALE = 2.6;

/**
 * Compute a fit-to-world camera state. Keeps a small screen-space pad so edge tiles
 * and tall structures are not clipped, then clamps zoom to sensible limits.
 */
export function computeCameraFit(
  bounds: WorldScreenBounds,
  screenWidth: number,
  screenHeight: number,
): CameraFit {
  const padX = Math.min(80, Math.max(1, screenWidth) * 0.08);
  const padY = Math.min(96, Math.max(1, screenHeight) * 0.12);
  const usableWidth = Math.max(1, screenWidth - padX);
  const usableHeight = Math.max(1, screenHeight - padY);

  const rawFit = Math.min(
    usableWidth / Math.max(1, bounds.width),
    usableHeight / Math.max(1, bounds.height),
  );

  const scale = Math.min(2.2, Math.max(0.25, rawFit));
  const minScale = Math.max(MIN_CAMERA_SCALE, Math.min(scale, rawFit * 0.55));

  return {
    scale,
    minScale,
    maxScale: MAX_CAMERA_SCALE,
    centerX: bounds.centerX,
    centerY: bounds.centerY,
  };
}

/** Test whether `rect` intersects `view` after expanding the view by `padding` pixels. */
export function isRectVisible(rect: ScreenRect, view: ScreenRect, padding: number = 0): boolean {
  return !(
    rect.maxX < view.minX - padding ||
    rect.minX > view.maxX + padding ||
    rect.maxY < view.minY - padding ||
    rect.minY > view.maxY + padding
  );
}

/**
 * Project grid coordinates `(x, y)` onto 2:1 isometric screen coordinates.
 * Origin `(0, 0)` maps to the top vertex `(0, 0)` of the first tile.
 */
export function gridToScreen(point: GridPoint, elevation: number = 0): ScreenPoint {
  return {
    x: (point.x - point.y) * TILE_HALF_WIDTH,
    y: (point.x + point.y) * TILE_HALF_HEIGHT - elevation * ELEVATION_STEP,
  };
}

/**
 * Inverse projection from isometric screen coordinates back onto the grid plane.
 * Exact inverse of `gridToScreen(p, elevation)`.
 */
export function screenToGrid(screen: ScreenPoint, elevation: number = 0): GridPoint {
  const adjustedY = screen.y + elevation * ELEVATION_STEP;
  const xRatio = screen.x / TILE_HALF_WIDTH;
  const yRatio = adjustedY / TILE_HALF_HEIGHT;
  return {
    x: (xRatio + yRatio) / 2,
    y: (yRatio - xRatio) / 2,
  };
}

/**
 * Compute deterministic painter's-order depth key.
 * Sorts primary by grid `x + y` center (so front neighbors always overlap rear structures),
 * then by `DepthLayer` for items sharing the same depth sum.
 */
export function computeDepthKey(
  x: number,
  y: number,
  layer: DepthLayerValue,
  width: number = 1,
  height: number = 1,
): number {
  const centerDepthSum = x + width / 2 + (y + height / 2);
  return centerDepthSum * 100 + layer;
}

/** Compute screen-space bounding box enclosing an entire `worldWidth x worldHeight` isometric map. */
export function getWorldScreenBounds(
  worldWidth: number,
  worldHeight: number,
  verticalHeadroomPx: number = 140,
): WorldScreenBounds {
  const top = gridToScreen({ x: 0, y: 0 });
  const right = gridToScreen({ x: worldWidth, y: 0 });
  const bottom = gridToScreen({ x: worldWidth, y: worldHeight });
  const left = gridToScreen({ x: 0, y: worldHeight });

  const minX = Math.min(top.x, right.x, bottom.x, left.x) - TILE_HALF_WIDTH;
  const maxX = Math.max(top.x, right.x, bottom.x, left.x) + TILE_HALF_WIDTH;
  const minY = Math.min(top.y, right.y, bottom.y, left.y) - verticalHeadroomPx;
  const maxY = Math.max(top.y, right.y, bottom.y, left.y) + TILE_HEIGHT;

  const width = maxX - minX;
  const height = maxY - minY;

  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    centerX: minX + width / 2,
    centerY: minY + height / 2,
  };
}

/** Parse `#rrggbb` hex string to numeric `0xRRGGBB`. */
export function parseHexColor(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}

/** Darken (`factor < 0`) or lighten (`factor > 0`) a `0xRRGGBB` color by blending toward black or white. */
export function shadeColor(color: number, factor: number): number {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;

  const adjust = (channel: number): number => {
    if (factor < 0) {
      return Math.max(0, Math.min(255, Math.round(channel * (1 + factor))));
    }
    return Math.max(0, Math.min(255, Math.round(channel + (255 - channel) * factor)));
  };

  return (adjust(r) << 16) | (adjust(g) << 8) | adjust(b);
}
