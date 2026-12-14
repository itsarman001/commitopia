import type { WorldStats } from "@/lib/world-engine/types";

export const SNAPSHOT_FOOTER_HEIGHT = 68;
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
  const repoLabel = stats.repoCount === 1 ? "1 repo" : `${stats.repoCount} repos`;
  return `${stats.totalContributions.toLocaleString()} contributions · ${repoLabel} · ${stats.longestStreak}d best streak`;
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

  // Background + world snapshot
  ctx.fillStyle = "#090f1d";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sourceCanvas, 0, 0, width, worldHeight);

  // Branded footer bar
  const footerY = worldHeight;
  ctx.fillStyle = "#0b1324";
  ctx.fillRect(0, footerY, width, footerHeight);

  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, footerY + 1);
  ctx.lineTo(width, footerY + 1);
  ctx.stroke();

  // Emerald diamond emblem
  const badgeX = 28;
  const badgeY = footerY + footerHeight / 2;
  ctx.fillStyle = "#10b981";
  ctx.beginPath();
  ctx.moveTo(badgeX, badgeY - 10);
  ctx.lineTo(badgeX + 10, badgeY);
  ctx.lineTo(badgeX, badgeY + 10);
  ctx.lineTo(badgeX - 10, badgeY);
  ctx.closePath();
  ctx.fill();

  // Left brand + handle
  ctx.fillStyle = "#f8fafc";
  ctx.font = "600 18px system-ui, -apple-system, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(`Commitopia · @${stats.username}`, 50, footerY + 24);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "400 13px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(sharePath, 50, footerY + 47);

  // Right stats summary
  const summary = formatSnapshotSummary(stats);
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "500 14px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(summary, width - 24, footerY + 35);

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
