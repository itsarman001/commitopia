"use client";

import type { RendererMetrics } from "@/lib/render/world-renderer";
import type { WorldConfig } from "@/lib/world-engine/types";

export interface DebugCursorInfo {
  x: number;
  y: number;
  terrain: string;
  label: string | null;
}

interface DebugOverlayProps {
  world: WorldConfig;
  cursor: DebugCursorInfo | null;
  metrics?: RendererMetrics | null;
  viewMode: "flat" | "iso";
}

/** Toggleable (D key) developer overlay displaying seed, counts, and hovered tile coordinates. */
export function DebugOverlay({ world, cursor, metrics, viewMode }: DebugOverlayProps) {
  let treeCount = 0;
  let floraCount = 0;
  for (const item of world.vegetation) {
    if (item.kind === "tree") {
      treeCount += 1;
    } else {
      floraCount += 1;
    }
  }

  let pathCount = 0;
  let waterCount = 0;
  let hillCount = 0;
  for (const tile of world.tiles) {
    if (tile.terrain === "path") pathCount += 1;
    else if (tile.terrain === "water") waterCount += 1;
    else if (tile.terrain === "hill") hillCount += 1;
  }

  return (
    <aside
      aria-label="World debug overlay"
      className="pointer-events-none absolute bottom-4 left-4 z-30 max-h-[calc(100%-2rem)] w-72 max-w-[calc(100%-2rem)] overflow-y-auto rounded-lg border border-line bg-paper-raised/95 p-4 text-[11px] text-ink shadow-[0_14px_34px_-24px_rgba(32,38,31,0.45)] backdrop-blur-sm"
    >
      <div className="mb-2.5 flex items-center justify-between border-b border-line pb-2">
        <span className="font-semibold text-ink">
          Debug ({viewMode === "iso" ? "island" : "flat"})
        </span>
        <span className="text-muted">Press D to toggle</span>
      </div>

      <dl className="space-y-1">
        <div className="flex justify-between gap-2">
          <dt className="text-muted">Seed</dt>
          <dd className="truncate text-right text-ink-soft" title={world.metadata.seed}>
            {world.metadata.seed}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted">Generator</dt>
          <dd className="text-ink-soft">v{world.metadata.generatorVersion}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted">World size</dt>
          <dd className="text-ink-soft">
            {world.metadata.width} × {world.metadata.height} ({world.tiles.length} tiles)
          </dd>
        </div>
        {metrics && (
          <>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">FPS</dt>
              <dd className="text-moss-dark tabular-nums">{metrics.fps}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Culled / visible</dt>
              <dd className="text-ink-soft tabular-nums">
                {metrics.visibleEntities}/{metrics.totalEntities} entities, {metrics.visibleChunks}/
                {metrics.totalChunks} chunks
              </dd>
            </div>
          </>
        )}
      </dl>

      <div className="mt-3 border-t border-line pt-2.5">
        <div className="mb-1.5 text-muted">Element counts</div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
          <div className="flex justify-between">
            <span className="text-muted">Buildings</span>
            <span>{world.buildings.length}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Landmarks</span>
            <span>{world.landmarks.length}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Community</span>
            <span>{world.communityStructures.length}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Trees</span>
            <span>{treeCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Flora</span>
            <span>{floraCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Paths</span>
            <span>{pathCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Water</span>
            <span>{waterCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Hills</span>
            <span>{hillCount}</span>
          </div>
        </div>
      </div>

      <div className="mt-3 border-t border-line pt-2.5">
        <div className="flex justify-between">
          <span className="text-muted">Cursor tile</span>
          <span className="text-clay">
            {cursor ? `(${cursor.x}, ${cursor.y}), ${cursor.terrain}` : "None"}
          </span>
        </div>
        {cursor?.label && (
          <div className="mt-1 truncate text-right text-ink-soft">{cursor.label}</div>
        )}
      </div>
    </aside>
  );
}
