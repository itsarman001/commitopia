import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/world/route";
import { GitHubRateLimitError, GitHubUserNotFoundError } from "@/lib/github/client";
import { WorldApiResponseSchema } from "@/lib/world-engine/types";
import typicalUserRaw from "./fixtures/typical-user.json";

describe("GET /api/world", () => {
  const originalToken = process.env.GITHUB_TOKEN;

  beforeEach(() => {
    process.env.GITHUB_TOKEN = "test-token";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalToken === undefined) {
      delete process.env.GITHUB_TOKEN;
    } else {
      process.env.GITHUB_TOKEN = originalToken;
    }
  });

  it("returns generated world and stats for dev fixtures", async () => {
    const req = new NextRequest("http://localhost:3000/api/world?fixture=typical");
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = WorldApiResponseSchema.parse(await res.json());
    expect(json.stats.username).toBe("octocat");
    expect(json.stats.isFixture).toBe(true);
    expect(json.world.buildings.length).toBe(4);
  });

  it("returns 400 for an invalid fixture or username", async () => {
    const badFixture = await GET(new NextRequest("http://localhost:3000/api/world?fixture=nope"));
    expect(badFixture.status).toBe(400);

    const badUser = await GET(new NextRequest("http://localhost:3000/api/world?username=-bad"));
    expect(badUser.status).toBe(400);
  });

  it("maps 404, 429, and 502 errors consistently", async () => {
    const fetchModule = await import("@/lib/github/fetch-user");

    vi.spyOn(fetchModule, "fetchNormalizedGitHubData").mockRejectedValueOnce(
      new GitHubUserNotFoundError("missing"),
    );
    const res404 = await GET(new NextRequest("http://localhost:3000/api/world?username=missing"));
    expect(res404.status).toBe(404);

    vi.spyOn(fetchModule, "fetchNormalizedGitHubData").mockRejectedValueOnce(
      new GitHubRateLimitError(),
    );
    const res429 = await GET(new NextRequest("http://localhost:3000/api/world?username=octocat"));
    expect(res429.status).toBe(429);

    delete process.env.GITHUB_TOKEN;
    const res502 = await GET(new NextRequest("http://localhost:3000/api/world?username=octocat"));
    expect(res502.status).toBe(502);
  });

  it("returns 200 with Cache-Control and deterministic WorldConfig + WorldStats", async () => {
    const fetchModule = await import("@/lib/github/fetch-user");
    vi.spyOn(fetchModule, "fetchNormalizedGitHubData").mockResolvedValueOnce(typicalUserRaw);

    const req = new NextRequest("http://localhost:3000/api/world?username=octocat");
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("s-maxage=3600, stale-while-revalidate");
    const body = WorldApiResponseSchema.parse(await res.json());
    expect(body.stats.totalContributions).toBe(640);
    expect(body.stats.isRepoCapApplied).toBe(false);
    expect(body.world.metadata.username).toBe("octocat");
  });
});
