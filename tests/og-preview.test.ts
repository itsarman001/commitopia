import { describe, expect, it } from "vitest";
import { buildOgBuildingPreviews } from "@/lib/render/og-preview";
import { generate } from "@/lib/world-engine/generator";
import { NormalizedGitHubDataSchema } from "@/lib/world-engine/types";
import typicalUserRaw from "./fixtures/typical-user.json";

describe("Phase 7 OG preview projection", () => {
  it("projects every building into sorted, bounded SVG shapes", () => {
    const world = generate(NormalizedGitHubDataSchema.parse(typicalUserRaw));
    const previews = buildOgBuildingPreviews(world, 460, 410);

    expect(previews).toHaveLength(world.buildings.length);
    for (const preview of previews) {
      expect(Number.isFinite(preview.cx)).toBe(true);
      expect(Number.isFinite(preview.cy)).toBe(true);
      expect(preview.widthPx).toBeGreaterThan(0);
      expect(preview.heightPx).toBeGreaterThan(0);
    }
    const depths = previews.map((preview) => preview.depth);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
  });
});
