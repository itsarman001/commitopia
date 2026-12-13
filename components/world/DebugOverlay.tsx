"use client";

import type { WorldConfig } from "@/lib/world-engine/types";

interface RendererMetrics {
  fps: number;
  visibleEntities: number;
  totalEntities: number;
  visibleChunks: number;
  totalChunks: number;
}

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
      className="pointer-events-none fixed bottom-4 left-4 z-30 w-72 rounded-xl border border-slate-700/80 bg-slate-950/90 p-3.5 font-mono text-xs text-slate-200 shadow-2xl backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
        <span className="font-semibold text-emerald-400">DEBUG ({viewMode})</span>
        <span className="text-[11px] text-slate-400">Press D to toggle</span>
      </div>

      <dl className="space-y-1 text-[11px]">
        <div className="flex justify-between gap-2">
          <dt className="text-slate-400">Seed</dt>
          <dd className="truncate text-right text-slate-100" title={world.metadata.seed}>
            {world.metadata.seed}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-slate-400">Generator</dt>
          <dd className="text-slate-100">v{world.metadata.generatorVersion}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-slate-400">World Size</dt>
          <dd className="text-slate-100">
            {world.metadata.width} × {world.metadata.height} ({world.tiles.length} tiles)
          </dd>
        </div>
        {metrics && (
          <>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">FPS</dt>
              <dd className="text-emerald-300">{metrics.fps}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-400">Culled / Visible</dt>
              <dd className="text-slate-100">
                {metrics.visibleEntities}/{metrics.totalEntities} ent · {metrics.visibleChunks}/
                {metrics.totalChunks} chk
              </dd>
            </div>
          </>
        )}
      </dl>

      <div className="my-2 border-t border-slate-800 pt-2">
        <div className="mb-1 text-[10px] tracking-wider text-slate-400 uppercase">
          Element Counts
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
          <div className="flex justify-between">
            <span className="text-slate-400">Buildings</span>
            <span>{world.buildings.length}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Landmarks</span>
            <span>{world.landmarks.length}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Community</span>
            <span>{world.communityStructures.length}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Trees</span>
            <span>{treeCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Flora</span>
            <span>{floraCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Paths</span>
            <span>{pathCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Water</span>
            <span>{waterCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Hills</span>
            <span>{hillCount}</span>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-800 pt-2 text-[11px]">
        <div className="flex justify-between">
          <span className="text-slate-400">Cursor Tile</span>
          <span className="text-amber-300">
            {cursor ? `(${cursor.x}, ${cursor.y}) · ${cursor.terrain}` : "—"}
          </span>
        </div>
        {cursor?.label && (
          <div className="mt-0.5 truncate text-right text-sky-300">{cursor.label}</div>
        )}
      </div>
    </aside>
  );
}
