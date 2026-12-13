import {
  Application,
  Container,
  Graphics,
  Polygon,
  Rectangle,
  type FederatedPointerEvent,
} from "pixi.js";
import { Viewport, type ClickedEvent } from "pixi-viewport";
import type { BuildingConfig, TileConfig, WorldConfig } from "@/lib/world-engine/types";
import {
  computeCameraFit,
  computeDepthKey,
  DepthLayer,
  getWorldScreenBounds,
  isRectVisible,
  screenToGrid,
  type ScreenRect,
  type WorldScreenBounds,
} from "./iso";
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

const CHUNK_TILES = 20;
const CULL_PADDING_PX = 128;

/**
 * Encapsulated PixiJS v8 + pixi-viewport isometric world renderer.
 * Keeps all Pixi objects and per-frame work out of React state so future art/export passes plug in cleanly.
 */
export class WorldRenderer {
  private app: Application | null = null;
  private viewport: Viewport | null = null;
  private host: HTMLElement | null = null;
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

  /** Subscribe to renderer events (`select`, `hover`, `metrics`). Returns an unsubscribe function. */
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

  /** Initialize PixiJS v8 application and `pixi-viewport` camera inside `container`. */
  async init(container: HTMLElement, options?: { reducedMotion?: boolean }): Promise<void> {
    if (this.app || this.initializing) return;
    this.initializing = true;
    this.destroyed = false;
    this.host = container;
    this.reducedMotion = Boolean(options?.reducedMotion);

    const app = new Application();
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    await app.init({
      width,
      height,
      background: "#090f1d",
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      powerPreference: "high-performance",
    });

    this.initializing = false;

    if (this.destroyed) {
      app.destroy(true, { children: true, texture: true });
      return;
    }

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

    this.tickerHandler = () => {
      if (this.cullDirty) {
        this.cullDirty = false;
        this.performCulling();
      }

      this.fpsFrames += 1;
      const now = performance.now();
      const elapsed = now - this.fpsWindowStartMs;
      if (elapsed >= 500) {
        this.metrics.fps = Math.round((this.fpsFrames * 1000) / elapsed);
        this.fpsFrames = 0;
        this.fpsWindowStartMs = now;
        this.emit("metrics", { ...this.metrics });
      }
    };
    this.fpsWindowStartMs = performance.now();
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

  private clearScene(): void {
    for (const chunk of this.terrainChunks) {
      chunk.display.cacheAsTexture(false);
    }
    this.terrainChunks = [];
    this.entityNodes = [];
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

    for (let cy = 0; cy < chunkRows; cy += 1) {
      for (let cx = 0; cx < chunkCols; cx += 1) {
        const list = chunkTiles.get(`${cx},${cy}`);
        if (!list || list.length === 0) continue;

        list.sort((a, b) => a.x + a.y - (b.x + b.y));
        const chunkContainer = new Container();
        const g = new Graphics();

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        for (const tile of list) {
          drawIsoTile(g, tile);
          const screenX = (tile.x - tile.y) * 32;
          const screenY = (tile.x + tile.y) * 16 - tile.elevation * 10;
          if (screenX - 32 < minX) minX = screenX - 32;
          if (screenX + 32 > maxX) maxX = screenX + 32;
          if (screenY < minY) minY = screenY;
          if (screenY + 48 > maxY) maxY = screenY + 48;
        }

        chunkContainer.addChild(g);
        this.terrainRoot.addChild(chunkContainer);
        // Cache only after the chunk is attached to the render tree; caching earlier
        // can leave Pixi re-rendering the vector tile batch every frame.
        chunkContainer.cacheAsTexture({ antialias: true });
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
    const sortedEntries: Array<{
      depthKey: number;
      node: CullableNode;
      buildingHandle?: BuildingHandle;
    }> = [];

    for (const veg of world.vegetation) {
      const tile = tileLookup.get(`${veg.x},${veg.y}`);
      const elevation = tile?.elevation ?? 0;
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

    for (const community of world.communityStructures) {
      for (let dy = 0; dy < community.height; dy += 1) {
        for (let dx = 0; dx < community.width; dx += 1) {
          this.labelLookup.set(
            `${community.x + dx},${community.y + dy}`,
            `Community: ${community.label}`,
          );
        }
      }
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

    for (const building of world.buildings) {
      for (let dy = 0; dy < building.height; dy += 1) {
        for (let dx = 0; dx < building.width; dx += 1) {
          this.labelLookup.set(
            `${building.x + dx},${building.y + dy}`,
            `Repo: ${building.repoName} (${building.primaryLanguage ?? "Other"})`,
          );
        }
      }
      const g = new Graphics();
      const metrics = drawExtrudedBuilding(g, building, false);
      g.eventMode = "static";
      g.cursor = "pointer";
      g.hitArea = metrics.hitPolygon;

      const handle: BuildingHandle = {
        config: building,
        outlinePoints: metrics.outlinePoints,
        hitPolygon: metrics.hitPolygon,
      };
      this.buildingHandles.set(building.id, handle);

      g.on("pointerover", () => {
        if (this.hoveredId !== building.id) {
          this.hoveredId = building.id;
          this.redrawHighlight();
          this.emit("hover", building);
        }
      });

      g.on("pointerout", () => {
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
        node: { display: g, ...metrics.bounds },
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

    this.resetView(true);
    this.performCulling();
    this.emit("metrics", { ...this.metrics });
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
    this.listeners.select.clear();
    this.listeners.hover.clear();
    this.listeners.tileHover.clear();
    this.listeners.metrics.clear();
  }
}
