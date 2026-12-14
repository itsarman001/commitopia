"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { WorldRenderer, type RendererMetrics } from "@/lib/render/world-renderer";
import type { BuildingConfig, WorldConfig } from "@/lib/world-engine/types";
import type { DebugCursorInfo } from "./DebugOverlay";

export interface IsometricWorldCanvasHandle {
  exportSnapshot: () => HTMLCanvasElement | null;
}

interface IsometricWorldCanvasProps {
  ref?: Ref<IsometricWorldCanvasHandle>;
  world: WorldConfig;
  selectedBuildingId: string | null;
  resetTrigger: number;
  onSelectBuilding?: (building: BuildingConfig | null) => void;
  onCursorTileChange?: (info: DebugCursorInfo | null) => void;
  onMetricsChange?: (metrics: RendererMetrics) => void;
}

/**
 * Client-only PixiJS v8 isometric canvas wrapper around `WorldRenderer`.
 * Loaded via `next/dynamic(..., { ssr: false })` and safe under React StrictMode double-mounts.
 */
export default function IsometricWorldCanvas({
  ref,
  world,
  selectedBuildingId,
  resetTrigger,
  onSelectBuilding,
  onCursorTileChange,
  onMetricsChange,
}: IsometricWorldCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<WorldRenderer | null>(null);
  const callbacksRef = useRef({
    onSelectBuilding,
    onCursorTileChange,
    onMetricsChange,
  });

  useImperativeHandle(
    ref,
    () => ({
      exportSnapshot: () => rendererRef.current?.exportSnapshotCanvas() ?? null,
    }),
    [],
  );

  useEffect(() => {
    callbacksRef.current = {
      onSelectBuilding,
      onCursorTileChange,
      onMetricsChange,
    };
  }, [onSelectBuilding, onCursorTileChange, onMetricsChange]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const renderer = new WorldRenderer();
    rendererRef.current = renderer;
    // Dev-only handle for profiling culling/FPS from the console without extra UI.
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __commitopiaRenderer?: WorldRenderer }).__commitopiaRenderer =
        renderer;
    }

    const unsubSelect = renderer.on("select", (building) => {
      callbacksRef.current.onSelectBuilding?.(building);
    });
    const unsubTile = renderer.on("tileHover", (info) => {
      callbacksRef.current.onCursorTileChange?.(info);
    });
    const unsubMetrics = renderer.on("metrics", (metrics) => {
      callbacksRef.current.onMetricsChange?.(metrics);
    });

    const handleMotionChange = (event: MediaQueryListEvent) => {
      renderer.setReducedMotion(event.matches);
    };
    motionQuery.addEventListener("change", handleMotionChange);

    void renderer
      .init(host, { reducedMotion: motionQuery.matches })
      .then(() => {
        if (disposed) {
          renderer.destroy();
          return;
        }
        renderer.load(world);
      })
      .catch((error: unknown) => {
        if (disposed) return;
        console.error("Failed to initialize the Commitopia world renderer", error);
        renderer.destroy();
      });

    return () => {
      disposed = true;
      motionQuery.removeEventListener("change", handleMotionChange);
      unsubSelect();
      unsubTile();
      unsubMetrics();
      renderer.destroy();
      if (rendererRef.current === renderer) {
        rendererRef.current = null;
      }
    };
  }, [world]);

  useEffect(() => {
    rendererRef.current?.select(selectedBuildingId);
  }, [selectedBuildingId]);

  useEffect(() => {
    if (resetTrigger > 0) {
      rendererRef.current?.resetView();
    }
  }, [resetTrigger]);

  return (
    <div
      ref={hostRef}
      role="application"
      aria-label={`Interactive isometric world for ${world.metadata.username}`}
      className="h-full w-full touch-none select-none"
    />
  );
}
