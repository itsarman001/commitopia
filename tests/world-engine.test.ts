import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generate, GENERATOR_VERSION } from "@/lib/world-engine/generator";
import { MAX_WORLD_SIZE, MIN_WORLD_SIZE } from "@/lib/world-engine/terrain";
import {
  NormalizedGitHubDataSchema,
  WorldConfigSchema,
  type NormalizedGitHubData,
} from "@/lib/world-engine/types";
import emptyUserRaw from "./fixtures/empty-user.json";
import typicalUserRaw from "./fixtures/typical-user.json";
import hugeUserRaw from "./fixtures/huge-user.json";

const emptyUser = NormalizedGitHubDataSchema.parse(emptyUserRaw);
const typicalUser = NormalizedGitHubDataSchema.parse(typicalUserRaw);
const hugeUser = NormalizedGitHubDataSchema.parse(hugeUserRaw);

interface Box {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function assertNoOverlapsAndInBounds(worldWidth: number, worldHeight: number, boxes: Box[]): void {
  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i];
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(a.x + a.width).toBeLessThanOrEqual(worldWidth);
    expect(a.y + a.height).toBeLessThanOrEqual(worldHeight);

    for (let j = i + 1; j < boxes.length; j += 1) {
      const b = boxes[j];
      const overlaps =
        a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
      expect(overlaps, `Overlap between ${a.id} and ${b.id}`).toBe(false);
    }
  }
}

describe("World Engine (Phase 2)", () => {
  it("produces identical WorldConfig (deep equal) for the same input", () => {
    const first = generate(typicalUser);
    const second = generate(typicalUser);

    expect(first).toEqual(second);
    expect(first.metadata.generatorVersion).toBe(GENERATOR_VERSION);
  });

  it("produces different seeds for different usernames", () => {
    const cloned: NormalizedGitHubData = {
      ...typicalUser,
      username: "octocat-clone",
    };

    const worldA = generate(typicalUser);
    const worldB = generate(cloned);

    expect(worldA.metadata.seed).not.toBe(worldB.metadata.seed);
  });

  it("generates a valid, non-empty world for an empty profile", () => {
    const world = generate(emptyUser);

    expect(() => WorldConfigSchema.parse(world)).not.toThrow();
    expect(world.metadata.width).toBeGreaterThanOrEqual(MIN_WORLD_SIZE);
    expect(world.metadata.height).toBeGreaterThanOrEqual(MIN_WORLD_SIZE);
    expect(world.tiles.length).toBe(world.metadata.width * world.metadata.height);
    expect(world.buildings).toHaveLength(0);
    expect(world.landmarks).toHaveLength(0);
    expect(world.communityStructures).toHaveLength(0);
    expect(world.vegetation.length).toBeGreaterThan(0);
  });

  it("keeps huge profiles within size cap with zero overlapping structures", () => {
    const world = generate(hugeUser);

    expect(() => WorldConfigSchema.parse(world)).not.toThrow();
    expect(world.metadata.width).toBeLessThanOrEqual(MAX_WORLD_SIZE);
    expect(world.metadata.height).toBeLessThanOrEqual(MAX_WORLD_SIZE);
    expect(world.buildings).toHaveLength(40);
    expect(world.landmarks.length).toBe(4);
    expect(world.communityStructures.length).toBe(4);

    const allStructures: Box[] = [
      ...world.buildings,
      ...world.landmarks,
      ...world.communityStructures,
    ];
    assertNoOverlapsAndInBounds(world.metadata.width, world.metadata.height, allStructures);

    const tileByCoord = new Map(world.tiles.map((t) => [`${t.x},${t.y}`, t]));
    for (const box of allStructures) {
      for (let dy = 0; dy < box.height; dy += 1) {
        for (let dx = 0; dx < box.width; dx += 1) {
          const tile = tileByCoord.get(`${box.x + dx},${box.y + dy}`);
          expect(tile?.terrain).toBe("grass");
        }
      }
    }
  });

  it("validates every fixture output against WorldConfigSchema and checks lit/style mapping", () => {
    for (const fixture of [emptyUser, typicalUser, hugeUser]) {
      const world = generate(fixture);
      expect(WorldConfigSchema.safeParse(world).success).toBe(true);
    }

    const typicalWorld = generate(typicalUser);
    const byName = new Map(typicalWorld.buildings.map((b) => [b.repoName, b]));

    expect(byName.get("commitopia")?.style).toBe("glass-tower");
    expect(byName.get("commitopia")?.lit).toBe(true);
    expect(byName.get("commitopia")?.pushedAt).toBe("2026-12-12T10:00:00Z");
    expect(byName.get("legacy-scripts")?.lit).toBe(false);
    expect(byName.get("zig-playground")?.style).toBe("cottage");

    const pathTiles = typicalWorld.tiles.filter((t) => t.terrain === "path");
    expect(pathTiles.length).toBeGreaterThan(0);

    const tileByCoord = new Map(typicalWorld.tiles.map((t) => [`${t.x},${t.y}`, t]));
    for (const veg of typicalWorld.vegetation) {
      const tile = tileByCoord.get(`${veg.x},${veg.y}`);
      expect(tile?.terrain === "grass" || tile?.terrain === "hill").toBe(true);
    }
  });

  it("keeps lib/world-engine free of Math.random, Pixi, DOM, and network imports", () => {
    const engineDir = path.resolve(import.meta.dirname, "../lib/world-engine");
    const files = fs.readdirSync(engineDir).filter((file) => file.endsWith(".ts"));

    for (const file of files) {
      const content = fs.readFileSync(path.join(engineDir, file), "utf8");
      expect(content).not.toContain("Math.random");
      expect(content).not.toContain("pixi.js");
      expect(content).not.toContain("@octokit");
      expect(content).not.toContain("window.");
      expect(content).not.toContain("document.");
    }
  });
});
