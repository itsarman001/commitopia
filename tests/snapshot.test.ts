import { describe, expect, it } from "vitest";
import {
  buildSnapshotFilename,
  computeSnapshotDimensions,
  formatSnapshotStreak,
  formatSnapshotSummary,
  SNAPSHOT_FOOTER_HEIGHT,
  SNAPSHOT_MIN_WIDTH,
} from "@/lib/render/snapshot";
import { WorldStatsSchema } from "@/lib/world-engine/types";

describe("Phase 7 snapshot & watermark helpers", () => {
  it("keeps wide snapshots unchanged and appends the footer", () => {
    const dims = computeSnapshotDimensions(1200, 800);
    expect(dims).toEqual({
      width: 1200,
      height: 800 + SNAPSHOT_FOOTER_HEIGHT,
      footerHeight: SNAPSHOT_FOOTER_HEIGHT,
    });
  });

  it("upscales narrow snapshots to the minimum export width", () => {
    const dims = computeSnapshotDimensions(320, 200);
    expect(dims.width).toBe(SNAPSHOT_MIN_WIDTH);
    expect(dims.height).toBe(Math.round((200 * SNAPSHOT_MIN_WIDTH) / 320) + SNAPSHOT_FOOTER_HEIGHT);
  });

  it("never produces zero-sized canvases", () => {
    const dims = computeSnapshotDimensions(0, 0);
    expect(dims.width).toBeGreaterThan(0);
    expect(dims.height).toBeGreaterThan(0);
  });

  it("formats the footer summary with repo pluralisation", () => {
    const stats = WorldStatsSchema.parse({
      username: "octocat",
      avatarUrl: "",
      totalContributions: 1234,
      activeDays: 90,
      longestStreak: 21,
      currentStreak: 3,
      topLanguages: [],
      repoCount: 1,
      repoCap: 100,
      isRepoCapApplied: false,
      isEmpty: false,
    });
    expect(formatSnapshotSummary(stats)).toBe("1,234 contributions across 1 repository");
    expect(formatSnapshotSummary({ ...stats, repoCount: 5 })).toBe(
      "1,234 contributions across 5 repositories",
    );
    expect(formatSnapshotStreak(stats)).toBe("21-day best streak");
  });

  it("builds filesystem-safe PNG filenames", () => {
    expect(buildSnapshotFilename("octocat")).toBe("commitopia-octocat.png");
    expect(buildSnapshotFilename("weird/../name")).toBe("commitopia-weird----name.png");
    expect(buildSnapshotFilename("")).toBe("commitopia-world.png");
  });
});
