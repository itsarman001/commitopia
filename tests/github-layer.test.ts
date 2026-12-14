import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GraphqlResponseError } from "@octokit/graphql";
import { GET, UsernameQuerySchema } from "@/app/api/github/route";
import {
  classifyGitHubError,
  GitHubRateLimitError,
  GitHubUpstreamError,
  GitHubUserNotFoundError,
  type GraphQLRequester,
} from "@/lib/github/client";
import { computeContributionMetrics } from "@/lib/github/contributions";
import { fetchNormalizedGitHubData } from "@/lib/github/fetch-user";
import { aggregateLanguages } from "@/lib/github/languages";
import { MAX_REPOS, selectTopRepositories } from "@/lib/github/repositories";
import { normalizeUsernameInput, safeDecodeRouteSegment } from "@/lib/github/validation";
import { NormalizedGitHubDataSchema, type NormalizedRepo } from "@/lib/world-engine/types";

function makeRepo(overrides: Partial<NormalizedRepo> = {}): NormalizedRepo {
  return {
    name: "sample-repo",
    description: "A sample repository",
    url: "https://github.com/octocat/sample-repo",
    primaryLanguage: "TypeScript",
    languages: [{ name: "TypeScript", color: "#3178c6", sizeBytes: 1000 }],
    stars: 5,
    forks: 1,
    sizeKb: 120,
    pushedAt: "2026-12-01T00:00:00Z",
    isFork: false,
    isArchived: false,
    ...overrides,
  };
}

describe("UsernameQuerySchema", () => {
  it("accepts valid GitHub usernames", () => {
    for (const valid of ["octocat", "a", "its-arman-001", "A1-b2", "a".repeat(39)]) {
      expect(UsernameQuerySchema.safeParse(valid).success).toBe(true);
    }
  });

  it("rejects invalid GitHub usernames", () => {
    for (const invalid of [
      "",
      "   ",
      "-leading",
      "trailing-",
      "double--hyphen",
      "has_underscore",
      "has space",
      "a".repeat(40),
    ]) {
      expect(UsernameQuerySchema.safeParse(invalid).success).toBe(false);
    }
  });
});

describe("normalizeUsernameInput", () => {
  it("strips whitespace, leading @, and GitHub profile URL prefixes", () => {
    expect(normalizeUsernameInput("  @octocat  ")).toBe("octocat");
    expect(normalizeUsernameInput("https://github.com/octocat/")).toBe("octocat");
    expect(normalizeUsernameInput("http://www.github.com/torvalds")).toBe("torvalds");
    expect(normalizeUsernameInput("github.com/gaearon")).toBe("gaearon");
    expect(normalizeUsernameInput("https://github.com/octocat/Spoon-Knife")).toBe(
      "octocat/Spoon-Knife",
    );
  });
});

describe("safeDecodeRouteSegment", () => {
  it("decodes valid escapes and leaves malformed segments unchanged", () => {
    expect(safeDecodeRouteSegment("octocat")).toBe("octocat");
    expect(safeDecodeRouteSegment("hello%20world")).toBe("hello world");
    expect(safeDecodeRouteSegment("100%")).toBe("100%");
    expect(safeDecodeRouteSegment("%E0%A4%A")).toBe("%E0%A4%A");
  });
});

describe("computeContributionMetrics", () => {
  it("returns zeros for empty days", () => {
    expect(computeContributionMetrics([])).toEqual({
      activeDays: 0,
      longestStreak: 0,
      currentStreak: 0,
    });
  });

  it("computes activeDays, longestStreak, and currentStreak allowing today to be 0", () => {
    const metrics = computeContributionMetrics([
      { date: "2026-12-01", count: 3 },
      { date: "2026-12-02", count: 1 },
      { date: "2026-12-03", count: 4 },
      { date: "2026-12-04", count: 0 },
      { date: "2026-12-05", count: 2 },
      { date: "2026-12-06", count: 5 },
      { date: "2026-12-07", count: 0 },
    ]);

    expect(metrics).toEqual({
      activeDays: 5,
      longestStreak: 3,
      currentStreak: 2,
    });
  });

  it("resets currentStreak to 0 when the last two days are inactive", () => {
    const metrics = computeContributionMetrics([
      { date: "2026-12-01", count: 2 },
      { date: "2026-12-02", count: 2 },
      { date: "2026-12-03", count: 0 },
      { date: "2026-12-04", count: 0 },
    ]);

    expect(metrics).toEqual({
      activeDays: 2,
      longestStreak: 2,
      currentStreak: 0,
    });
  });
});

describe("selectTopRepositories & aggregateLanguages", () => {
  it("sorts by stars descending then pushedAt descending and caps at 40", () => {
    const manyRepos: NormalizedRepo[] = Array.from({ length: 55 }, (_, i) =>
      makeRepo({
        name: `repo-${i}`,
        stars: i < 10 ? 10 : i,
        pushedAt: `2026-11-${String((i % 28) + 1).padStart(2, "0")}T00:00:00Z`,
      }),
    );

    const top = selectTopRepositories(manyRepos);
    expect(top).toHaveLength(MAX_REPOS);
    expect(top[0].name).toBe("repo-54");
    expect(top[0].stars).toBe(54);
  });

  it("aggregates language bytes and percentages across repos", () => {
    const repos = [
      makeRepo({
        name: "r1",
        languages: [
          { name: "TypeScript", color: "#3178c6", sizeBytes: 750 },
          { name: "CSS", color: "#563d7c", sizeBytes: 250 },
        ],
      }),
      makeRepo({
        name: "r2",
        primaryLanguage: "Rust",
        languages: [],
      }),
    ];

    const top = aggregateLanguages(repos);
    expect(top).toEqual([
      { name: "TypeScript", color: "#3178c6", bytes: 750, repoCount: 1, percentage: 75 },
      { name: "CSS", color: "#563d7c", bytes: 250, repoCount: 1, percentage: 25 },
      { name: "Rust", color: null, bytes: 0, repoCount: 1, percentage: 0 },
    ]);
  });
});

describe("fetchNormalizedGitHubData", () => {
  it("handles an empty profile with no contributions and no repos", async () => {
    const requester: GraphQLRequester = async <T>(query: string): Promise<T> => {
      if (query.includes("UserContributions")) {
        return {
          user: {
            login: "ghost-dev",
            avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
            contributionsCollection: {
              contributionCalendar: {
                totalContributions: 0,
                weeks: [],
              },
            },
          },
        } as T;
      }
      return {
        user: {
          repositories: {
            nodes: [],
          },
        },
      } as T;
    };

    const result = await fetchNormalizedGitHubData(
      requester,
      "ghost-dev",
      new Date("2026-12-12T00:00:00Z"),
    );

    expect(NormalizedGitHubDataSchema.parse(result)).toEqual({
      username: "ghost-dev",
      avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
      totalContributions: 0,
      activeDays: 0,
      longestStreak: 0,
      currentStreak: 0,
      contributionDays: [],
      repos: [],
      topLanguages: [],
    });
  });

  it("throws GitHubUserNotFoundError when GraphQL user is null", async () => {
    const requester: GraphQLRequester = async <T>(): Promise<T> => ({ user: null }) as T;

    await expect(fetchNormalizedGitHubData(requester, "missing-user")).rejects.toBeInstanceOf(
      GitHubUserNotFoundError,
    );
  });

  it("classifies GraphqlResponseError rate limits and upstream failures", () => {
    const rateLimitErr = new GraphqlResponseError(
      { method: "POST", url: "https://api.github.com/graphql", query: "" },
      { "x-ratelimit-remaining": "0" },
      {
        data: null,
        errors: [
          {
            type: "RATE_LIMITED",
            message: "API rate limit exceeded",
            path: ["user"],
            extensions: {},
            locations: [{ line: 1, column: 1 }],
          },
        ],
      },
    );

    expect(classifyGitHubError(rateLimitErr, "octocat")).toBeInstanceOf(GitHubRateLimitError);
    expect(classifyGitHubError(new Error("ECONNRESET"), "octocat")).toBeInstanceOf(
      GitHubUpstreamError,
    );
  });
});

describe("GET /api/github", () => {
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

  it("returns 400 for an invalid username", async () => {
    const req = new NextRequest("http://localhost:3000/api/github?username=-bad");
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it("returns 502 when GITHUB_TOKEN is missing", async () => {
    delete process.env.GITHUB_TOKEN;
    const req = new NextRequest("http://localhost:3000/api/github?username=octocat");
    const res = await GET(req);
    expect(res.status).toBe(502);
  });

  it("returns 404 when GitHub user is not found", async () => {
    const fetchModule = await import("@/lib/github/fetch-user");
    vi.spyOn(fetchModule, "fetchNormalizedGitHubData").mockRejectedValueOnce(
      new GitHubUserNotFoundError("no-such-user"),
    );

    const req = new NextRequest("http://localhost:3000/api/github?username=no-such-user");
    const res = await GET(req);
    expect(res.status).toBe(404);
  });

  it("returns 429 when rate limited", async () => {
    const fetchModule = await import("@/lib/github/fetch-user");
    vi.spyOn(fetchModule, "fetchNormalizedGitHubData").mockRejectedValueOnce(
      new GitHubRateLimitError(),
    );

    const req = new NextRequest("http://localhost:3000/api/github?username=octocat");
    const res = await GET(req);
    expect(res.status).toBe(429);
  });

  it("returns 200 with Cache-Control header and normalized data", async () => {
    const payload = {
      username: "octocat",
      avatarUrl: "https://avatars.githubusercontent.com/u/583231?v=4",
      totalContributions: 120,
      activeDays: 45,
      longestStreak: 12,
      currentStreak: 3,
      contributionDays: [{ date: "2026-12-12", count: 4 }],
      repos: [makeRepo()],
      topLanguages: [
        { name: "TypeScript", color: "#3178c6", bytes: 1000, repoCount: 1, percentage: 100 },
      ],
    };

    const fetchModule = await import("@/lib/github/fetch-user");
    vi.spyOn(fetchModule, "fetchNormalizedGitHubData").mockResolvedValueOnce(payload);

    const req = new NextRequest("http://localhost:3000/api/github?username=octocat");
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("s-maxage=3600, stale-while-revalidate");
    expect(await res.json()).toEqual(payload);
  });
});
