"use client";

import { useEffect, useRef } from "react";
import { Application, Container, Graphics, type FederatedPointerEvent } from "pixi.js";
import type { BuildingConfig, TileConfig, WorldConfig } from "@/lib/world-engine/types";
import { WORLD_PAPER } from "@/lib/render/theme";
import type { DebugCursorInfo } from "./DebugOverlay";

interface FlatDebugCanvasProps {
  world: WorldConfig;
  onCursorTileChange?: (info: DebugCursorInfo | null) => void;
  onSelectBuilding?: (building: BuildingConfig | null) => void;
}

function hexToNumber(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}

function getTileColor(tile: TileConfig): number {
  switch (tile.terrain) {
    case "water":
      return tile.variant % 2 === 0 ? 0x6b9ab0 : 0x75a3b9;
    case "hill":
      return tile.elevation >= 2 ? 0x8e9f76 : 0x83946b;
    case "path":
      return tile.variant % 2 === 0 ? 0xcbb28b : 0xbfa67e;
    case "grass":
    default: {
      const greens = [0x6f9463, 0x668a5a, 0x789d6c, 0x5e8053];
      return greens[tile.variant % greens.length];
    }
  }
}

interface FlatLayoutMetrics {
  tileSize: number;
  offsetX: number;
  offsetY: number;
}

function computeLayoutMetrics(
  screenWidth: number,
  screenHeight: number,
  worldWidth: number,
  worldHeight: number,
): FlatLayoutMetrics {
  const padding = 32;
  const usableW = Math.max(100, screenWidth - padding * 2);
  const usableH = Math.max(100, screenHeight - padding * 2);
  const tileSize = Math.max(4, Math.floor(Math.min(usableW / worldWidth, usableH / worldHeight)));
  const mapW = tileSize * worldWidth;
  const mapH = tileSize * worldHeight;
  return {
    tileSize,
    offsetX: Math.floor((screenWidth - mapW) / 2),
    offsetY: Math.floor((screenHeight - mapH) / 2),
  };
}

/**
 * Top-down flat 2D PixiJS debug renderer using pure Graphics primitives.
 * Validates layout, spacing, terrain, and entity counts before isometric rendering.
 */
export default function FlatDebugCanvas({
  world,
  onCursorTileChange,
  onSelectBuilding,
}: FlatDebugCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const callbacksRef = useRef({ onCursorTileChange, onSelectBuilding });

  useEffect(() => {
    callbacksRef.current = { onCursorTileChange, onSelectBuilding };
  }, [onCursorTileChange, onSelectBuilding]);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    let disposed = false;
    let initialized = false;
    let resizeObserver: ResizeObserver | null = null;
    let pointerMoveHandler: ((event: FederatedPointerEvent) => void) | null = null;
    let pointerDownHandler: ((event: FederatedPointerEvent) => void) | null = null;
    let pointerLeaveHandler: (() => void) | null = null;

    const app = new Application();
    const mapRoot = new Container();

    const tileLookup = new Map<string, TileConfig>();
    for (const tile of world.tiles) {
      tileLookup.set(`${tile.x},${tile.y}`, tile);
    }

    const buildingLookup = new Map<string, BuildingConfig>();
    for (const building of world.buildings) {
      for (let dy = 0; dy < building.height; dy += 1) {
        for (let dx = 0; dx < building.width; dx += 1) {
          buildingLookup.set(`${building.x + dx},${building.y + dy}`, building);
        }
      }
    }

    const labelLookup = new Map<string, string>();
    for (const landmark of world.landmarks) {
      for (let dy = 0; dy < landmark.height; dy += 1) {
        for (let dx = 0; dx < landmark.width; dx += 1) {
          labelLookup.set(`${landmark.x + dx},${landmark.y + dy}`, `Landmark: ${landmark.label}`);
        }
      }
    }
    for (const community of world.communityStructures) {
      for (let dy = 0; dy < community.height; dy += 1) {
        for (let dx = 0; dx < community.width; dx += 1) {
          labelLookup.set(
            `${community.x + dx},${community.y + dy}`,
            `Community: ${community.label}`,
          );
        }
      }
    }
    for (const building of world.buildings) {
      for (let dy = 0; dy < building.height; dy += 1) {
        for (let dx = 0; dx < building.width; dx += 1) {
          labelLookup.set(
            `${building.x + dx},${building.y + dy}`,
            `Repo: ${building.repoName} (${building.primaryLanguage ?? "Other"})`,
          );
        }
      }
    }

    let currentMetrics: FlatLayoutMetrics = { tileSize: 12, offsetX: 0, offsetY: 0 };
    let lastCoordKey = "";

    const redraw = () => {
      if (disposed) return;
      mapRoot.removeChildren().forEach((child) => child.destroy());

      const width = host.clientWidth || 800;
      const height = host.clientHeight || 600;
      currentMetrics = computeLayoutMetrics(
        width,
        height,
        world.metadata.width,
        world.metadata.height,
      );
      const { tileSize, offsetX, offsetY } = currentMetrics;

      const terrainGraphics = new Graphics();
      for (const tile of world.tiles) {
        const px = offsetX + tile.x * tileSize;
        const py = offsetY + tile.y * tileSize;
        terrainGraphics.rect(px, py, tileSize, tileSize).fill(getTileColor(tile));
        terrainGraphics.rect(px, py, tileSize, tileSize).stroke({
          color: 0x0f172a,
          alpha: 0.16,
          width: 0.75,
        });
      }
      mapRoot.addChild(terrainGraphics);

      const vegGraphics = new Graphics();
      for (const veg of world.vegetation) {
        const cx = offsetX + (veg.x + 0.5) * tileSize;
        const cy = offsetY + (veg.y + 0.5) * tileSize;
        if (veg.kind === "tree") {
          const radius = Math.max(2, tileSize * (0.24 + veg.height * 0.05));
          vegGraphics.circle(cx, cy, radius).fill(0x14532d);
          vegGraphics.circle(cx - radius * 0.15, cy - radius * 0.15, radius * 0.75).fill(0x22c55e);
        } else if (veg.kind === "flower") {
          const flowerColors = [0xf472b6, 0xfacc15, 0x38bdf8, 0xfb923c];
          vegGraphics
            .circle(cx, cy, Math.max(1.5, tileSize * 0.14))
            .fill(flowerColors[veg.variant % flowerColors.length]);
        } else if (veg.kind === "bush") {
          vegGraphics.circle(cx, cy, Math.max(2, tileSize * 0.22)).fill(0x15803d);
        } else {
          vegGraphics.circle(cx, cy, Math.max(1.2, tileSize * 0.11)).fill(0x86efac);
        }
      }
      mapRoot.addChild(vegGraphics);

      const structureGraphics = new Graphics();

      for (const community of world.communityStructures) {
        const px = offsetX + community.x * tileSize;
        const py = offsetY + community.y * tileSize;
        const w = community.width * tileSize;
        const h = community.height * tileSize;
        const cx = px + w / 2;
        const cy = py + h / 2;
        const rx = w * 0.42;
        const ry = h * 0.42;
        const hexPoints: number[] = [];
        for (let i = 0; i < 6; i += 1) {
          const angle = (Math.PI / 3) * i - Math.PI / 6;
          hexPoints.push(cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry);
        }
        structureGraphics.poly(hexPoints).fill({ color: 0xf43f5e, alpha: 0.9 }).stroke({
          color: 0xfff1f2,
          width: 1.5,
        });
      }

      for (const landmark of world.landmarks) {
        const px = offsetX + landmark.x * tileSize;
        const py = offsetY + landmark.y * tileSize;
        const w = landmark.width * tileSize;
        const h = landmark.height * tileSize;
        const cx = px + w / 2;
        const cy = py + h / 2;
        const outerR = Math.min(w, h) * 0.44;
        const innerR = outerR * 0.46;
        const starPoints: number[] = [];
        for (let i = 0; i < 8; i += 1) {
          const r = i % 2 === 0 ? outerR : innerR;
          const angle = (Math.PI / 4) * i - Math.PI / 2;
          starPoints.push(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
        }
        structureGraphics.poly(starPoints).fill({ color: 0xfbbf24, alpha: 0.95 }).stroke({
          color: 0x78350f,
          width: 1.5,
        });
      }

      for (const building of world.buildings) {
        const pad = Math.max(1, tileSize * 0.08);
        const px = offsetX + building.x * tileSize + pad;
        const py = offsetY + building.y * tileSize + pad;
        const w = building.width * tileSize - pad * 2;
        const h = building.height * tileSize - pad * 2;
        const fillColor = hexToNumber(building.color);

        structureGraphics
          .rect(px, py, w, h)
          .fill(fillColor)
          .stroke({
            color: building.lit ? 0xfef08a : 0x0f172a,
            width: building.lit ? 2 : 1,
          });

        if (building.lit && w > 8 && h > 8) {
          structureGraphics
            .rect(px + w * 0.28, py + h * 0.28, w * 0.44, h * 0.44)
            .fill({ color: 0xfef9c3, alpha: 0.7 });
        }
      }

      mapRoot.addChild(structureGraphics);
    };

    const resolveTileAtPoint = (clientX: number, clientY: number) => {
      const gx = Math.floor((clientX - currentMetrics.offsetX) / currentMetrics.tileSize);
      const gy = Math.floor((clientY - currentMetrics.offsetY) / currentMetrics.tileSize);
      if (gx < 0 || gy < 0 || gx >= world.metadata.width || gy >= world.metadata.height) {
        return null;
      }
      return { gx, gy };
    };

    void (async () => {
      await app.init({
        resizeTo: host,
        background: WORLD_PAPER,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      });

      if (disposed) {
        try {
          app.destroy(true, { children: true, texture: true });
        } catch {
          // The app may already have been torn down by the effect cleanup.
        }
        return;
      }

      initialized = true;
      host.appendChild(app.canvas);
      app.stage.eventMode = "static";
      app.stage.hitArea = app.screen;
      app.stage.addChild(mapRoot);

      redraw();

      pointerMoveHandler = (event: FederatedPointerEvent) => {
        const coord = resolveTileAtPoint(event.global.x, event.global.y);
        if (!coord) {
          if (lastCoordKey !== "") {
            lastCoordKey = "";
            callbacksRef.current.onCursorTileChange?.(null);
          }
          return;
        }
        const key = `${coord.gx},${coord.gy}`;
        if (key === lastCoordKey) return;
        lastCoordKey = key;
        const tile = tileLookup.get(key);
        callbacksRef.current.onCursorTileChange?.({
          x: coord.gx,
          y: coord.gy,
          terrain: tile?.terrain ?? "unknown",
          label: labelLookup.get(key) ?? null,
        });
      };

      pointerDownHandler = (event: FederatedPointerEvent) => {
        const coord = resolveTileAtPoint(event.global.x, event.global.y);
        if (!coord) {
          callbacksRef.current.onSelectBuilding?.(null);
          return;
        }
        const building = buildingLookup.get(`${coord.gx},${coord.gy}`) ?? null;
        callbacksRef.current.onSelectBuilding?.(building);
      };

      pointerLeaveHandler = () => {
        lastCoordKey = "";
        callbacksRef.current.onCursorTileChange?.(null);
      };

      app.stage.on("pointermove", pointerMoveHandler);
      app.stage.on("pointerdown", pointerDownHandler);
      app.canvas.addEventListener("pointerleave", pointerLeaveHandler);

      resizeObserver = new ResizeObserver(() => {
        if (disposed) return;
        app.resize();
        app.stage.hitArea = app.screen;
        redraw();
      });
      resizeObserver.observe(host);
    })().catch((error: unknown) => {
      if (disposed) return;
      console.error("Failed to initialize the flat debug canvas", error);
    });

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      if (initialized) {
        if (pointerMoveHandler) {
          app.stage.off("pointermove", pointerMoveHandler);
        }
        if (pointerDownHandler) {
          app.stage.off("pointerdown", pointerDownHandler);
        }
        if (pointerLeaveHandler) {
          app.canvas.removeEventListener("pointerleave", pointerLeaveHandler);
        }
        if (app.canvas.parentNode === host) {
          host.removeChild(app.canvas);
        }
      }
      try {
        app.destroy(true, { children: true, texture: true });
      } catch {
        // App may not have finished init if unmounted mid-async setup.
      }
    };
  }, [world]);

  return <div ref={containerRef} className="h-full w-full select-none" />;
}
