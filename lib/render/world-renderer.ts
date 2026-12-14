import {
  Application,
  Container,
  Graphics,
  Polygon,
  Rectangle,
  Sprite,
  type FederatedPointerEvent,
} from "pixi.js";
import { Viewport, type ClickedEvent } from "pixi-viewport";
import type { BuildingConfig, TileConfig, WorldConfig } from "@/lib/world-engine/types";
import {
  BUILDING_FLOOR_HEIGHT_PX,
  BUILDING_FOOTPRINT_METRICS,
  BUILDING_ROOF_HEADROOM_PX,
  computeBuildingSilhouette,
  getBuildingFrameKeys,
  getSheetTexture,
  getStructureOriginOffset,
  getTerrainFrameKey,
  getVegetationFrameKey,
  loadWorldAssets,
  resolveBuildingTint,
  SMOKESTACK_STYLES,
  type WorldAtlasBundle,
} from "./assets";
import {
  computeCameraFit,
  computeDepthKey,
  DepthLayer,
  getWorldScreenBounds,
  gridToScreen,
  isRectVisible,
  screenToGrid,
  type ScreenRect,
  type WorldScreenBounds,
} from "./iso";
import { WORLD_PAPER } from "./theme";
import {
  drawExtrudedBuilding,
  drawIsoCommunityStructure,
  drawIsoLandmark,
  drawIsoTile,
  drawIsoVegetation,
} from "./iso-shapes";

export interface RendererMetrics {
  fps: number;
  visibleEntities: number;
  totalEntities: number;
  visibleChunks: number;
  totalChunks: number;
}

export interface TileHoverInfo {
  x: number;
  y: number;
  terrain: string;
  label: string | null;
}

export interface WorldRendererEvents {
  select: BuildingConfig | null;
  hover: BuildingConfig | null;
  tileHover: TileHoverInfo | null;
  metrics: RendererMetrics;
}

type EventKey = keyof WorldRendererEvents;
type Listener<K extends EventKey> = (payload: WorldRendererEvents[K]) => void;

interface CullableNode {
  display: Container;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface BuildingHandle {
  config: BuildingConfig;
  outlinePoints: number[];
  hitPolygon: Polygon;
}

interface SwayNode {
  sprite: Sprite;
  node: Container;
  phase: number;
  amplitude: number;
}

interface TwinkleNode {
  sprite: Sprite;
  parentNode: Container;
  phase: number;
  speed: number;
  minAlpha: number;
  maxAlpha: number;
  steadyAlpha: number;
}

interface SmokeNode {
  sprite: Sprite;
  parentNode: Container;
  originX: number;
  originY: number;
  phase: number;
}

const CHUNK_TILES = 20;
const CULL_PADDING_PX = 128;

/**
 * Encapsulated PixiJS v8 + pixi-viewport isometric world renderer.
 * Uses crisp pixel-art sprite atlases with language-based building tinting and ambient animations.
 */
export class WorldRenderer {
  private app: Application | null = null;
  private viewport: Viewport | null = null;
  private host: HTMLElement | null = null;
  private assets: WorldAtlasBundle | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private reducedMotion = false;
  private destroyed = false;
  private initializing = false;

  private terrainRoot = new Container();
  private entitiesRoot = new Container();
  private highlightGraphics = new Graphics();

  private worldConfig: WorldConfig | null = null;
  private worldBounds: WorldScreenBounds | null = null;

  private terrainChunks: CullableNode[] = [];
  private entityNodes: CullableNode[] = [];
  private buildingHandles = new Map<string, BuildingHandle>();
  private sortedBuildingHandles: BuildingHandle[] = [];
  private selectedId: string | null = null;
  private hoveredId: string | null = null;

  private swayingNodes: SwayNode[] = [];
  private twinkleNodes: TwinkleNode[] = [];
  private smokeNodes: SmokeNode[] = [];
  private animStartMs = 0;

  private cullDirty = true;
  private visibleRect = new Rectangle();
  private visibleBounds: ScreenRect = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  private fpsFrames = 0;
  private fpsWindowStartMs = 0;
  private metrics: RendererMetrics = {
    fps: 60,
    visibleEntities: 0,
    totalEntities: 0,
    visibleChunks: 0,
    totalChunks: 0,
  };

  private listeners: { [K in EventKey]: Set<Listener<K>> } = {
    select: new Set(),
    hover: new Set(),
    tileHover: new Set(),
    metrics: new Set(),
  };

  private tileLookup = new Map<string, TileConfig>();
  private labelLookup = new Map<string, string>();
  private lastHoverTileKey = "";
  private tickerHandler: (() => void) | null = null;
  private viewportMovedHandler: (() => void) | null = null;
  private viewportClickedHandler: ((event: ClickedEvent) => void) | null = null;
  private pointerMoveHandler: ((event: FederatedPointerEvent) => void) | null = null;
  private pointerLeaveHandler: (() => void) | null = null;

  /** Subscribe to renderer events (`select`, `hover`, `tileHover`, `metrics`). Returns an unsubscribe function. */
  on<K extends EventKey>(event: K, listener: Listener<K>): () => void {
    this.listeners[event].add(listener);
    return () => {
      this.listeners[event].delete(listener);
    };
  }

  private emit<K extends EventKey>(event: K, payload: WorldRendererEvents[K]): void {
    for (const listener of this.listeners[event]) {
      listener(payload);
    }
  }

  /** Initialize PixiJS v8 application, `pixi-viewport` camera, and sprite atlases inside `container`. */
  async init(container: HTMLElement, options?: { reducedMotion?: boolean }): Promise<void> {
    if (this.app || this.initializing) return;
    this.initializing = true;
    this.destroyed = false;
    this.host = container;
    this.reducedMotion = Boolean(options?.reducedMotion);

    const app = new Application();
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const [, loadedAssets] = await Promise.all([
      app.init({
        width,
        height,
        background: WORLD_PAPER,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
        powerPreference: "high-performance",
      }),
      loadWorldAssets(),
    ]);

    this.initializing = false;

    if (this.destroyed) {
      app.destroy(true, { children: true, texture: true });
      return;
    }

    this.assets = loadedAssets;
    this.app = app;
    container.appendChild(app.canvas);
    app.stage.eventMode = "static";
    app.stage.hitArea = app.renderer.screen;

    const viewport = new Viewport({
      screenWidth: width,
      screenHeight: height,
      worldWidth: 2000,
      worldHeight: 1200,
      events: app.renderer.events,
      passiveWheel: false,
      ticker: app.ticker,
    });

    this.viewport = viewport;
    app.stage.addChild(viewport);

    this.entitiesRoot.sortableChildren = false;
    viewport.addChild(this.terrainRoot);
    viewport.addChild(this.entitiesRoot);
    viewport.addChild(this.highlightGraphics);

    this.configureViewportPlugins();

    this.viewportMovedHandler = () => {
      this.cullDirty = true;
    };
    viewport.on("moved", this.viewportMovedHandler);
    viewport.on("zoomed", this.viewportMovedHandler);

    this.viewportClickedHandler = (clickEvent: ClickedEvent) => {
      const { x, y } = clickEvent.world;
      let hitId: string | null = null;
      for (let i = this.sortedBuildingHandles.length - 1; i >= 0; i -= 1) {
        const handle = this.sortedBuildingHandles[i];
        if (handle.hitPolygon.contains(x, y)) {
          hitId = handle.config.id;
          break;
        }
      }
      this.select(hitId);
    };
    viewport.on("clicked", this.viewportClickedHandler);

    this.pointerMoveHandler = (event: FederatedPointerEvent) => {
      if (!this.viewport || !this.worldConfig) return;
      const worldPt = this.viewport.toWorld(event.global);
      const grid = screenToGrid(worldPt);
      const gx = Math.floor(grid.x);
      const gy = Math.floor(grid.y);
      if (
        gx < 0 ||
        gy < 0 ||
        gx >= this.worldConfig.metadata.width ||
        gy >= this.worldConfig.metadata.height
      ) {
        if (this.lastHoverTileKey !== "") {
          this.lastHoverTileKey = "";
          this.emit("tileHover", null);
        }
        return;
      }
      const key = `${gx},${gy}`;
      if (key === this.lastHoverTileKey) return;
      this.lastHoverTileKey = key;
      const tile = this.tileLookup.get(key);
      this.emit("tileHover", {
        x: gx,
        y: gy,
        terrain: tile?.terrain ?? "unknown",
        label: this.labelLookup.get(key) ?? null,
      });
    };
    app.stage.on("pointermove", this.pointerMoveHandler);

    this.pointerLeaveHandler = () => {
      if (this.lastHoverTileKey !== "") {
        this.lastHoverTileKey = "";
        this.emit("tileHover", null);
      }
    };
    app.canvas.addEventListener("pointerleave", this.pointerLeaveHandler);

    this.animStartMs = performance.now();
    this.fpsWindowStartMs = this.animStartMs;
    this.tickerHandler = () => {
      if (this.cullDirty) {
        this.cullDirty = false;
        this.performCulling();
      }

      const now = performance.now();
      if (!this.reducedMotion) {
        this.updateAmbientAnimations((now - this.animStartMs) / 1000);
      }

      this.fpsFrames += 1;
      const elapsed = now - this.fpsWindowStartMs;
      if (elapsed >= 500) {
        this.metrics.fps = Math.round((this.fpsFrames * 1000) / elapsed);
        this.fpsFrames = 0;
        this.fpsWindowStartMs = now;
        this.emit("metrics", { ...this.metrics });
      }
    };
    app.ticker.add(this.tickerHandler);

    this.resizeObserver = new ResizeObserver(() => {
      if (this.destroyed || !this.app || !this.viewport || !this.host) return;
      const nextW = Math.max(1, this.host.clientWidth);
      const nextH = Math.max(1, this.host.clientHeight);
      this.app.renderer.resize(nextW, nextH);
      this.app.stage.hitArea = this.app.renderer.screen;
      this.viewport.resize(
        nextW,
        nextH,
        this.worldBounds?.width ?? nextW,
        this.worldBounds?.height ?? nextH,
      );
      this.cullDirty = true;
    });
    this.resizeObserver.observe(container);

    if (this.worldConfig) {
      this.buildScene(this.worldConfig);
    }
  }

  /** Update reduced-motion preference dynamically. */
  setReducedMotion(reducedMotion: boolean): void {
    if (this.reducedMotion === reducedMotion) return;
    this.reducedMotion = reducedMotion;
    if (reducedMotion) {
      this.resetAmbientAnimations();
    }
    if (this.viewport) {
      if (reducedMotion) {
        this.viewport.plugins.remove("decelerate");
      } else {
        this.viewport.decelerate({ friction: 0.92 });
      }
      this.viewport.wheel({
        smooth: reducedMotion ? false : 3,
        trackpadPinch: true,
        trackpadPinchSpeed: 2,
      });
    }
  }

  private configureViewportPlugins(): void {
    if (!this.viewport) return;
    this.viewport
      .drag({ clampWheel: true })
      .pinch()
      .wheel({
        smooth: this.reducedMotion ? false : 3,
        trackpadPinch: true,
        trackpadPinchSpeed: 2,
      });

    if (!this.reducedMotion) {
      this.viewport.decelerate({ friction: 0.92 });
    }
  }

  /** Load a `WorldConfig` into the isometric scene and fit camera to bounds. */
  load(worldConfig: WorldConfig): void {
    this.worldConfig = worldConfig;
    this.selectedId = null;
    this.hoveredId = null;
    if (this.app && this.viewport) {
      this.buildScene(worldConfig);
    }
  }

  /** Programmatically select a building by ID (or `null` to deselect) and emit `select`. */
  select(id: string | null): void {
    const next = id && this.buildingHandles.has(id) ? id : null;
    if (this.selectedId === next) return;
    this.selectedId = next;
    this.redrawHighlight();
    this.emit("select", next ? (this.buildingHandles.get(next)?.config ?? null) : null);
  }

  /** Reset camera to fit the entire world centered on screen. */
  resetView(immediate: boolean = false): void {
    if (!this.viewport || !this.worldBounds) return;
    const fit = computeCameraFit(
      this.worldBounds,
      Math.max(1, this.viewport.screenWidth),
      Math.max(1, this.viewport.screenHeight),
    );

    if (immediate || this.reducedMotion) {
      this.viewport.setZoom(fit.scale, true);
      this.viewport.moveCenter(fit.centerX, fit.centerY);
    } else {
      this.viewport.animate({
        time: 320,
        position: { x: fit.centerX, y: fit.centerY },
        scale: fit.scale,
        ease: "easeOutQuad",
      });
    }
    this.cullDirty = true;
  }

  /** Return latest culling and FPS metrics. */
  getMetrics(): RendererMetrics {
    return { ...this.metrics };
  }

  /** Capture the current framed world view using PixiJS v8's extract API. */
  exportSnapshotCanvas(): HTMLCanvasElement | null {
    if (this.destroyed || !this.app || !this.viewport) return null;

    const prevHighlightVisible = this.highlightGraphics.visible;
    this.highlightGraphics.visible = false;
    try {
      const extracted = this.app.renderer.extract.canvas({
        target: this.app.stage,
        frame: this.app.screen,
        clearColor: WORLD_PAPER,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        antialias: false,
      });
      return extracted instanceof HTMLCanvasElement ? extracted : null;
    } finally {
      this.highlightGraphics.visible = prevHighlightVisible;
    }
  }

  private clearScene(): void {
    for (const chunk of this.terrainChunks) {
      chunk.display.cacheAsTexture(false);
    }
    this.terrainChunks = [];
    this.entityNodes = [];
    this.swayingNodes = [];
    this.twinkleNodes = [];
    this.smokeNodes = [];
    this.buildingHandles.clear();
    this.sortedBuildingHandles = [];
    this.tileLookup.clear();
    this.labelLookup.clear();
    this.lastHoverTileKey = "";
    this.highlightGraphics.clear();

    for (const child of this.terrainRoot.removeChildren()) {
      child.destroy({ children: true });
    }
    for (const child of this.entitiesRoot.removeChildren()) {
      child.destroy({ children: true });
    }
  }

  private buildScene(world: WorldConfig): void {
    if (!this.viewport) return;
    this.clearScene();

    const bounds = getWorldScreenBounds(world.metadata.width, world.metadata.height);
    this.worldBounds = bounds;
    const assets = this.assets;

    // 1. Build 20x20 cached terrain chunks so large 60x60 maps stay under WebGL max texture limits.
    const tileLookup = this.tileLookup;
    const chunkCols = Math.ceil(world.metadata.width / CHUNK_TILES);
    const chunkRows = Math.ceil(world.metadata.height / CHUNK_TILES);
    const chunkTiles = new Map<string, TileConfig[]>();

    for (const tile of world.tiles) {
      tileLookup.set(`${tile.x},${tile.y}`, tile);
      const cx = Math.floor(tile.x / CHUNK_TILES);
      const cy = Math.floor(tile.y / CHUNK_TILES);
      const key = `${cx},${cy}`;
      let list = chunkTiles.get(key);
      if (!list) {
        list = [];
        chunkTiles.set(key, list);
      }
      list.push(tile);
    }

    const sortedEntries: Array<{
      depthKey: number;
      node: CullableNode;
      buildingHandle?: BuildingHandle;
    }> = [];

    for (let cy = 0; cy < chunkRows; cy += 1) {
      for (let cx = 0; cx < chunkCols; cx += 1) {
        const list = chunkTiles.get(`${cx},${cy}`);
        if (!list || list.length === 0) continue;

        list.sort((a, b) => a.x + a.y - (b.x + b.y));
        const chunkContainer = new Container();
        const fallbackGraphics = assets ? null : new Graphics();

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        for (const tile of list) {
          const visualElevation = tile.terrain === "water" ? -0.35 : tile.elevation;
          const top = gridToScreen({ x: tile.x, y: tile.y }, visualElevation);

          if (assets) {
            const tex = getSheetTexture(assets.terrain, getTerrainFrameKey(tile));
            if (tex) {
              const sprite = new Sprite(tex);
              sprite.position.set(Math.round(top.x - 32), Math.round(top.y));
              chunkContainer.addChild(sprite);
            }
          } else if (fallbackGraphics) {
            drawIsoTile(fallbackGraphics, tile);
          }

          if (top.x - 32 < minX) minX = top.x - 32;
          if (top.x + 32 > maxX) maxX = top.x + 32;
          if (top.y < minY) minY = top.y;
          const skirtBottom = top.y + 32 + (tile.terrain === "hill" ? tile.elevation * 10 + 6 : 6);
          if (skirtBottom > maxY) maxY = skirtBottom;

          // Subtle animated shimmer on a subset of water tiles
          if (assets && tile.terrain === "water" && (tile.x * 7 + tile.y * 13) % 5 === 0) {
            const sparkleTex = getSheetTexture(assets.decorations, "sparkle-0");
            if (sparkleTex) {
              const sparkle = new Sprite(sparkleTex);
              sparkle.anchor.set(0.5);
              sparkle.position.set(top.x + ((tile.variant % 3) - 1) * 7, top.y + 16);
              sparkle.alpha = 0.45;
              sortedEntries.push({
                depthKey: computeDepthKey(tile.x, tile.y, DepthLayer.PATH),
                node: {
                  display: sparkle,
                  minX: sparkle.x - 6,
                  minY: sparkle.y - 6,
                  maxX: sparkle.x + 6,
                  maxY: sparkle.y + 6,
                },
              });
              this.twinkleNodes.push({
                sprite: sparkle,
                parentNode: sparkle,
                phase: (tile.x * 0.9 + tile.y * 1.4) % (Math.PI * 2),
                speed: 2.0,
                minAlpha: 0.12,
                maxAlpha: 0.85,
                steadyAlpha: 0.45,
              });
            }
          }
        }

        if (fallbackGraphics) {
          chunkContainer.addChild(fallbackGraphics);
        }

        this.terrainRoot.addChild(chunkContainer);
        // Cache only after the chunk is attached to the render tree; caching earlier
        // can leave Pixi re-rendering the batch every frame.
        chunkContainer.cacheAsTexture({ antialias: !assets });
        this.terrainChunks.push({
          display: chunkContainer,
          minX,
          minY,
          maxX,
          maxY,
        });
      }
    }

    // 2. Build depth-sorted entities once in a flat list (zero per-frame sort needed).
    for (const veg of world.vegetation) {
      const tile = tileLookup.get(`${veg.x},${veg.y}`);
      const elevation = tile?.elevation ?? 0;
      const center = gridToScreen({ x: veg.x + 0.5, y: veg.y + 0.5 }, elevation);

      if (assets) {
        const tex = getSheetTexture(assets.trees, getVegetationFrameKey(veg));
        if (tex) {
          const sprite = new Sprite(tex);
          if (veg.kind === "tree") {
            const scale = 0.75 + veg.height * 0.22;
            sprite.anchor.set(0.5, 48 / 52);
            sprite.scale.set(scale);
            sprite.position.set(center.x, center.y + 2);
            const r = 18 * scale;
            const h = 52 * scale;
            sortedEntries.push({
              depthKey: computeDepthKey(veg.x, veg.y, DepthLayer.VEGETATION),
              node: {
                display: sprite,
                minX: center.x - r,
                minY: center.y - h,
                maxX: center.x + r,
                maxY: center.y + 6,
              },
            });
            this.swayingNodes.push({
              sprite,
              node: sprite,
              phase: (veg.x * 0.7 + veg.y * 1.1) % (Math.PI * 2),
              amplitude: 0.042,
            });
            continue;
          }

          if (veg.kind === "bush") {
            sprite.anchor.set(0.5, 16 / 20);
            sprite.position.set(center.x, center.y + 2);
            sortedEntries.push({
              depthKey: computeDepthKey(veg.x, veg.y, DepthLayer.VEGETATION),
              node: {
                display: sprite,
                minX: center.x - 12,
                minY: center.y - 16,
                maxX: center.x + 12,
                maxY: center.y + 6,
              },
            });
            continue;
          }

          // flower or grass_tuft
          sprite.anchor.set(0.5, veg.kind === "flower" ? 14 / 16 : 12 / 14);
          sprite.position.set(center.x, center.y + 2);
          sortedEntries.push({
            depthKey: computeDepthKey(veg.x, veg.y, DepthLayer.VEGETATION),
            node: {
              display: sprite,
              minX: center.x - 8,
              minY: center.y - 14,
              maxX: center.x + 8,
              maxY: center.y + 4,
            },
          });
          this.swayingNodes.push({
            sprite,
            node: sprite,
            phase: (veg.x * 1.3 + veg.y * 0.8) % (Math.PI * 2),
            amplitude: 0.03,
          });
          continue;
        }
      }

      const g = new Graphics();
      const vegBounds = drawIsoVegetation(g, veg, elevation);
      sortedEntries.push({
        depthKey: computeDepthKey(veg.x, veg.y, DepthLayer.VEGETATION),
        node: { display: g, ...vegBounds },
      });
    }

    for (const landmark of world.landmarks) {
      for (let dy = 0; dy < landmark.height; dy += 1) {
        for (let dx = 0; dx < landmark.width; dx += 1) {
          this.labelLookup.set(
            `${landmark.x + dx},${landmark.y + dy}`,
            `Landmark: ${landmark.label}`,
          );
        }
      }

      const tex = assets ? getSheetTexture(assets.decorations, landmark.kind) : null;
      if (tex) {
        const sprite = new Sprite(tex);
        const top = gridToScreen({ x: landmark.x, y: landmark.y });
        const bottom = gridToScreen({
          x: landmark.x + landmark.width,
          y: landmark.y + landmark.height,
        });
        const left = gridToScreen({ x: landmark.x, y: landmark.y + landmark.height });
        const right = gridToScreen({ x: landmark.x + landmark.width, y: landmark.y });
        const { originX, originY, headroom } = getStructureOriginOffset(
          landmark.kind,
          landmark.height,
        );
        sprite.position.set(top.x - originX, top.y - originY);
        sortedEntries.push({
          depthKey: computeDepthKey(
            landmark.x,
            landmark.y,
            DepthLayer.STRUCTURE,
            landmark.width,
            landmark.height,
          ),
          node: {
            display: sprite,
            minX: left.x - 8,
            minY: top.y - headroom - 4,
            maxX: right.x + 8,
            maxY: bottom.y + 8,
          },
        });
      } else {
        const g = new Graphics();
        const lBounds = drawIsoLandmark(g, landmark);
        sortedEntries.push({
          depthKey: computeDepthKey(
            landmark.x,
            landmark.y,
            DepthLayer.STRUCTURE,
            landmark.width,
            landmark.height,
          ),
          node: { display: g, ...lBounds },
        });
      }
    }

    for (const community of world.communityStructures) {
      for (let dy = 0; dy < community.height; dy += 1) {
        for (let dx = 0; dx < community.width; dx += 1) {
          this.labelLookup.set(
            `${community.x + dx},${community.y + dy}`,
            `Community: ${community.label}`,
          );
        }
      }

      const tex = assets ? getSheetTexture(assets.decorations, community.kind) : null;
      if (tex) {
        const sprite = new Sprite(tex);
        const top = gridToScreen({ x: community.x, y: community.y });
        const bottom = gridToScreen({
          x: community.x + community.width,
          y: community.y + community.height,
        });
        const left = gridToScreen({ x: community.x, y: community.y + community.height });
        const right = gridToScreen({ x: community.x + community.width, y: community.y });
        const { originX, originY, headroom } = getStructureOriginOffset(
          community.kind,
          community.height,
        );
        sprite.position.set(top.x - originX, top.y - originY);
        sortedEntries.push({
          depthKey: computeDepthKey(
            community.x,
            community.y,
            DepthLayer.STRUCTURE,
            community.width,
            community.height,
          ),
          node: {
            display: sprite,
            minX: left.x - 8,
            minY: top.y - headroom - 4,
            maxX: right.x + 8,
            maxY: bottom.y + 8,
          },
        });
      } else {
        const g = new Graphics();
        const cBounds = drawIsoCommunityStructure(g, community);
        sortedEntries.push({
          depthKey: computeDepthKey(
            community.x,
            community.y,
            DepthLayer.STRUCTURE,
            community.width,
            community.height,
          ),
          node: { display: g, ...cBounds },
        });
      }
    }

    for (const building of world.buildings) {
      for (let dy = 0; dy < building.height; dy += 1) {
        for (let dx = 0; dx < building.width; dx += 1) {
          this.labelLookup.set(
            `${building.x + dx},${building.y + dy}`,
            `Repo: ${building.repoName} (${building.primaryLanguage ?? "Other"})`,
          );
        }
      }

      const frameKeys = getBuildingFrameKeys(building);
      const wallTex = assets ? getSheetTexture(assets.buildings, frameKeys.wall) : null;
      const roofTex = assets ? getSheetTexture(assets.buildings, frameKeys.roof) : null;
      const winTex = assets ? getSheetTexture(assets.buildings, frameKeys.windows) : null;

      let display: Container;
      let outlinePoints: number[];
      let hitPolygon: Polygon;
      let nodeBounds: { minX: number; minY: number; maxX: number; maxY: number };

      if (assets && wallTex && roofTex && winTex) {
        const sil = computeBuildingSilhouette(building);
        const fpMetrics = BUILDING_FOOTPRINT_METRICS[building.footprint];
        const tint = resolveBuildingTint(building.color, building.isArchived);
        const container = new Container();

        // Soft ground shadow beneath footprint
        const shadow = new Graphics();
        shadow
          .poly([
            sil.centerX - fpMetrics.halfW + 4,
            sil.centerY + 3,
            sil.centerX + 6,
            sil.centerY + fpMetrics.halfH + 4,
            sil.centerX + fpMetrics.halfW + 6,
            sil.centerY + 2,
            sil.centerX + 4,
            sil.centerY - fpMetrics.halfH + 2,
          ])
          .fill({ color: 0x020617, alpha: 0.28 });
        container.addChild(shadow);

        const spriteX = sil.centerX - fpMetrics.spriteHalfW;
        const winTint = building.lit ? 0xfef08a : 0x1e293b;
        const winAlpha = building.lit ? 0.94 : 0.65;

        for (let floor = 0; floor < building.floors; floor += 1) {
          const floorY =
            sil.centerY - (2 + fpMetrics.halfH) - (floor + 1) * BUILDING_FLOOR_HEIGHT_PX;
          const wallSprite = new Sprite(wallTex);
          wallSprite.tint = tint;
          wallSprite.position.set(spriteX, floorY);
          container.addChild(wallSprite);

          const winSprite = new Sprite(winTex);
          winSprite.tint = winTint;
          winSprite.alpha = winAlpha;
          winSprite.position.set(spriteX, floorY);
          container.addChild(winSprite);
        }

        const roofY =
          sil.centerY -
          fpMetrics.halfH -
          building.floors * BUILDING_FLOOR_HEIGHT_PX -
          BUILDING_ROOF_HEADROOM_PX;
        const roofSprite = new Sprite(roofTex);
        roofSprite.tint = tint;
        roofSprite.position.set(spriteX, roofY);
        container.addChild(roofSprite);

        // Ambient twinkling window glint & chimney smoke for recently active buildings
        if (building.lit) {
          const twinkleTex = getSheetTexture(assets.decorations, "twinkle-0");
          if (twinkleTex) {
            const twinkle = new Sprite(twinkleTex);
            twinkle.anchor.set(0.5);
            twinkle.position.set(
              sil.centerX - fpMetrics.halfW * 0.42,
              sil.centerY - Math.max(8, building.floors * 7),
            );
            twinkle.alpha = 0.65;
            container.addChild(twinkle);
            this.twinkleNodes.push({
              sprite: twinkle,
              parentNode: container,
              phase: (building.x * 1.1 + building.y * 0.7) % (Math.PI * 2),
              speed: 2.3,
              minAlpha: 0.25,
              maxAlpha: 0.95,
              steadyAlpha: 0.6,
            });
          }

          if (SMOKESTACK_STYLES.has(building.style)) {
            const chimneyX = sil.centerX + fpMetrics.halfW * 0.25 + 2;
            const chimneyY =
              sil.centerY - fpMetrics.halfH - building.floors * BUILDING_FLOOR_HEIGHT_PX - 10;
            for (let sIdx = 0; sIdx < 2; sIdx += 1) {
              const smokeTex = getSheetTexture(assets.decorations, `smoke-${sIdx}`);
              if (smokeTex) {
                const smoke = new Sprite(smokeTex);
                smoke.anchor.set(0.5);
                smoke.position.set(chimneyX, chimneyY);
                smoke.visible = !this.reducedMotion;
                container.addChild(smoke);
                this.smokeNodes.push({
                  sprite: smoke,
                  parentNode: container,
                  originX: chimneyX,
                  originY: chimneyY,
                  phase: ((building.x + building.y) * 0.23 + sIdx * 0.5) % 1,
                });
              }
            }
          }
        }

        display = container;
        outlinePoints = sil.outlinePoints;
        hitPolygon = sil.hitPolygon;
        nodeBounds = sil.bounds;
      } else {
        const g = new Graphics();
        const metrics = drawExtrudedBuilding(g, building, false);
        display = g;
        outlinePoints = metrics.outlinePoints;
        hitPolygon = metrics.hitPolygon;
        nodeBounds = metrics.bounds;
      }

      display.eventMode = "static";
      display.cursor = "pointer";
      display.hitArea = hitPolygon;

      const handle: BuildingHandle = {
        config: building,
        outlinePoints,
        hitPolygon,
      };
      this.buildingHandles.set(building.id, handle);

      display.on("pointerover", () => {
        if (this.hoveredId !== building.id) {
          this.hoveredId = building.id;
          this.redrawHighlight();
          this.emit("hover", building);
        }
      });

      display.on("pointerout", () => {
        if (this.hoveredId === building.id) {
          this.hoveredId = null;
          this.redrawHighlight();
          this.emit("hover", null);
        }
      });

      sortedEntries.push({
        depthKey: computeDepthKey(
          building.x,
          building.y,
          DepthLayer.STRUCTURE,
          building.width,
          building.height,
        ),
        node: { display, ...nodeBounds },
        buildingHandle: handle,
      });
    }

    sortedEntries.sort((a, b) => a.depthKey - b.depthKey);

    for (const entry of sortedEntries) {
      this.entitiesRoot.addChild(entry.node.display);
      this.entityNodes.push(entry.node);
      if (entry.buildingHandle) {
        this.sortedBuildingHandles.push(entry.buildingHandle);
      }
    }

    // 3. Configure camera bounds & initial fit-to-world.
    const screenW = Math.max(1, this.viewport.screenWidth);
    const screenH = Math.max(1, this.viewport.screenHeight);
    const fit = computeCameraFit(bounds, screenW, screenH);

    this.viewport.resize(screenW, screenH, bounds.width, bounds.height);
    this.viewport.clamp({
      left: bounds.minX - 120,
      right: bounds.maxX + 120,
      top: bounds.minY - 80,
      bottom: bounds.maxY + 120,
      underflow: "center",
    });
    this.viewport.clampZoom({
      minScale: fit.minScale,
      maxScale: fit.maxScale,
    });

    this.metrics.totalChunks = this.terrainChunks.length;
    this.metrics.totalEntities = this.entityNodes.length;

    if (this.reducedMotion) {
      this.resetAmbientAnimations();
    }

    this.resetView(true);
    this.performCulling();
    this.emit("metrics", { ...this.metrics });
  }

  private updateAmbientAnimations(timeSec: number): void {
    for (let i = 0; i < this.swayingNodes.length; i += 1) {
      const sway = this.swayingNodes[i];
      if (!sway.node.visible) continue;
      sway.sprite.skew.x = Math.sin(timeSec * 1.4 + sway.phase) * sway.amplitude;
    }

    for (let i = 0; i < this.twinkleNodes.length; i += 1) {
      const tw = this.twinkleNodes[i];
      if (!tw.parentNode.visible) continue;
      const wave = 0.5 + 0.5 * Math.sin(timeSec * tw.speed + tw.phase);
      tw.sprite.alpha = tw.minAlpha + (tw.maxAlpha - tw.minAlpha) * wave;
    }

    for (let i = 0; i < this.smokeNodes.length; i += 1) {
      const sm = this.smokeNodes[i];
      if (!sm.parentNode.visible) continue;
      const t = (timeSec * 0.34 + sm.phase) % 1;
      sm.sprite.visible = true;
      sm.sprite.x = sm.originX + Math.sin(t * Math.PI * 2 + sm.phase * 6) * 3.5 + t * 5;
      sm.sprite.y = sm.originY - t * 24;
      sm.sprite.scale.set(0.5 + t * 0.65);
      sm.sprite.alpha = (1 - t) * 0.72;
    }
  }

  private resetAmbientAnimations(): void {
    for (let i = 0; i < this.swayingNodes.length; i += 1) {
      this.swayingNodes[i].sprite.skew.x = 0;
    }
    for (let i = 0; i < this.twinkleNodes.length; i += 1) {
      const tw = this.twinkleNodes[i];
      tw.sprite.alpha = tw.steadyAlpha;
    }
    for (let i = 0; i < this.smokeNodes.length; i += 1) {
      this.smokeNodes[i].sprite.visible = false;
    }
  }

  private redrawHighlight(): void {
    this.highlightGraphics.clear();

    if (this.hoveredId && this.hoveredId !== this.selectedId) {
      const hovered = this.buildingHandles.get(this.hoveredId);
      if (hovered) {
        this.highlightGraphics
          .poly(hovered.outlinePoints)
          .fill({ color: 0xffffff, alpha: 0.12 })
          .stroke({ color: 0x38bdf8, width: 2.5, alpha: 0.95 });
      }
    }

    if (this.selectedId) {
      const selected = this.buildingHandles.get(this.selectedId);
      if (selected) {
        this.highlightGraphics
          .poly(selected.outlinePoints)
          .fill({ color: 0xfef08a, alpha: 0.14 })
          .stroke({ color: 0xfef08a, width: 3, alpha: 1 });
      }
    }
  }

  private performCulling(): void {
    if (!this.viewport) return;

    this.viewport.getVisibleBounds(this.visibleRect);
    this.visibleBounds.minX = this.visibleRect.x;
    this.visibleBounds.minY = this.visibleRect.y;
    this.visibleBounds.maxX = this.visibleRect.x + this.visibleRect.width;
    this.visibleBounds.maxY = this.visibleRect.y + this.visibleRect.height;

    let visibleChunks = 0;
    for (let i = 0; i < this.terrainChunks.length; i += 1) {
      const chunk = this.terrainChunks[i];
      const isVisible = isRectVisible(chunk, this.visibleBounds, CULL_PADDING_PX);
      chunk.display.visible = isVisible;
      if (isVisible) visibleChunks += 1;
    }

    let visibleEntities = 0;
    for (let i = 0; i < this.entityNodes.length; i += 1) {
      const node = this.entityNodes[i];
      const isVisible = isRectVisible(node, this.visibleBounds, CULL_PADDING_PX);
      node.display.visible = isVisible;
      if (isVisible) visibleEntities += 1;
    }

    this.metrics.visibleChunks = visibleChunks;
    this.metrics.visibleEntities = visibleEntities;
  }

  /** Clean up all PixiJS resources, listeners, observers, and textures. */
  destroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.viewport) {
      if (this.viewportMovedHandler) {
        this.viewport.off("moved", this.viewportMovedHandler);
        this.viewport.off("zoomed", this.viewportMovedHandler);
      }
      if (this.viewportClickedHandler) {
        this.viewport.off("clicked", this.viewportClickedHandler);
      }
    }

    if (this.app) {
      if (this.pointerMoveHandler) {
        this.app.stage.off("pointermove", this.pointerMoveHandler);
      }
      if (this.pointerLeaveHandler && this.app.canvas) {
        this.app.canvas.removeEventListener("pointerleave", this.pointerLeaveHandler);
      }
      if (this.tickerHandler) {
        this.app.ticker.remove(this.tickerHandler);
      }
      this.clearScene();
      if (this.app.canvas && this.app.canvas.parentNode === this.host) {
        this.host?.removeChild(this.app.canvas);
      }
      try {
        this.app.destroy(true, { children: true, texture: true });
      } catch {
        // Ignore if destroyed before async init completed.
      }
    }

    this.app = null;
    this.viewport = null;
    this.host = null;
    this.assets = null;
    this.listeners.select.clear();
    this.listeners.hover.clear();
    this.listeners.tileHover.clear();
    this.listeners.metrics.clear();
  }
}
