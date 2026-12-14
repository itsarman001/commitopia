import {
  WORLD_INK,
  WORLD_INK_SOFT,
  WORLD_LINE,
  WORLD_MOSS,
  WORLD_MUTED,
  WORLD_PAPER,
  WORLD_PAPER_RAISED,
} from "@/lib/render/theme";
import type { WorldStats } from "@/lib/world-engine/types";

export const SNAPSHOT_FOOTER_HEIGHT = 86;
export const SNAPSHOT_MIN_WIDTH = 640;

/** Pure dimensions calculation for the watermarked export canvas. */
export function computeSnapshotDimensions(
  sourceWidth: number,
  sourceHeight: number,
): { width: number; height: number; footerHeight: number } {
  const safeW = Math.max(1, Math.round(sourceWidth));
  const safeH = Math.max(1, Math.round(sourceHeight));
  const scale = safeW < SNAPSHOT_MIN_WIDTH ? SNAPSHOT_MIN_WIDTH / safeW : 1;
  const width = Math.round(safeW * scale);
  const worldHeight = Math.round(safeH * scale);
  return {
    width,
    height: worldHeight + SNAPSHOT_FOOTER_HEIGHT,
    footerHeight: SNAPSHOT_FOOTER_HEIGHT,
  };
}

/** Pure summary text formatter for the snapshot footer watermark. */
export function formatSnapshotSummary(stats: WorldStats): string {
  const repoLabel = stats.repoCount === 1 ? "1 repository" : `${stats.repoCount} repositories`;
  return `${stats.totalContributions.toLocaleString()} contributions across ${repoLabel}`;
}

/** Pure streak text formatter for the snapshot footer watermark. */
export function formatSnapshotStreak(stats: WorldStats): string {
  return `${stats.longestStreak}-day best streak`;
}

/** Sanitize a username into a safe PNG download filename. */
export function buildSnapshotFilename(username: string): string {
  const safe = username.replace(/[^a-zA-Z0-9_-]/g, "-");
  return `commitopia-${safe || "world"}.png`;
}

/** Composite the extracted Pixi canvas with a branded Commitopia watermark footer. */
export function composeWatermarkedSnapshot(
  sourceCanvas: HTMLCanvasElement,
  stats: WorldStats,
  sharePath: string,
): HTMLCanvasElement {
  const { width, height, footerHeight } = computeSnapshotDimensions(
    sourceCanvas.width,
    sourceCanvas.height,
  );
  const worldHeight = height - footerHeight;

  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;

  const ctx = output.getContext("2d");
  if (!ctx) return sourceCanvas;

  // Paper background + world capture
  ctx.fillStyle = WORLD_PAPER;
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sourceCanvas, 0, 0, width, worldHeight);

  // Specimen-label footer
  const footerY = worldHeight;
  ctx.fillStyle = WORLD_PAPER_RAISED;
  ctx.fillRect(0, footerY, width, footerHeight);

  ctx.strokeStyle = WORLD_LINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, footerY + 0.5);
  ctx.lineTo(width, footerY + 0.5);
  ctx.stroke();

  // Moss diamond emblem
  const badgeX = 30;
  const badgeY = footerY + 38;
  ctx.fillStyle = WORLD_MOSS;
  ctx.beginPath();
  ctx.moveTo(badgeX, badgeY - 8);
  ctx.lineTo(badgeX + 8, badgeY);
  ctx.lineTo(badgeX, badgeY + 8);
  ctx.lineTo(badgeX - 8, badgeY);
  ctx.closePath();
  ctx.fill();

  // Left: wordmark, handle, share path
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = WORLD_INK;
  ctx.font = "600 20px Georgia, 'Times New Roman', serif";
  ctx.fillText("Commitopia", 52, footerY + 29);

  ctx.fillStyle = WORLD_MUTED;
  ctx.font = "400 13px system-ui, -apple-system, sans-serif";
  ctx.fillText(`@${stats.username}`, 52, footerY + 50);

  ctx.font = "400 11px system-ui, -apple-system, sans-serif";
  ctx.fillText(sharePath, 52, footerY + 69);

  // Right: contribution summary and streak
  const summary = formatSnapshotSummary(stats);
  const streak = formatSnapshotStreak(stats);
  ctx.textAlign = "right";
  ctx.fillStyle = WORLD_INK_SOFT;
  ctx.font = "500 13px system-ui, -apple-system, sans-serif";
  ctx.fillText(summary, width - 26, footerY + 36);

  ctx.fillStyle = WORLD_MUTED;
  ctx.font = "400 12px system-ui, -apple-system, sans-serif";
  ctx.fillText(streak, width - 26, footerY + 57);

  return output;
}

/** Encode a canvas to PNG and trigger a browser download. */
export async function downloadCanvasAsPng(
  canvas: HTMLCanvasElement,
  filename: string,
): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((result) => resolve(result), "image/png"),
  );
  if (blob) {
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return;
  }

  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
