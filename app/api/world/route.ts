import { NextResponse, type NextRequest } from "next/server";
import { loadFixtureData } from "@/lib/fixtures/load-fixture";
import {
  createGitHubClient,
  GitHubRateLimitError,
  GitHubUserNotFoundError,
} from "@/lib/github/client";
import { fetchNormalizedGitHubData } from "@/lib/github/fetch-user";
import { FixtureNameSchema, UsernameQuerySchema } from "@/lib/github/validation";
import { extractWorldStats, generate } from "@/lib/world-engine/generator";
import { WorldApiResponseSchema } from "@/lib/world-engine/types";

const CACHE_CONTROL_HEADER = "s-maxage=3600, stale-while-revalidate";

/** Generate both `WorldConfig` and `WorldStats` for `?username=` (or `?fixture=` in non-production). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const rawFixture = request.nextUrl.searchParams.get("fixture");

  if (rawFixture !== null) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { error: "Fixtures are disabled in production", code: "FIXTURES_DISABLED" },
        { status: 400 },
      );
    }

    const parsedFixture = FixtureNameSchema.safeParse(rawFixture.trim().toLowerCase());
    if (!parsedFixture.success) {
      return NextResponse.json(
        {
          error: "Invalid fixture name. Use empty, typical, or huge.",
          code: "INVALID_FIXTURE",
        },
        { status: 400 },
      );
    }

    const data = loadFixtureData(parsedFixture.data);
    const payload = WorldApiResponseSchema.parse({
      world: generate(data),
      stats: extractWorldStats(data, true),
    });

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  }

  const rawUsername = request.nextUrl.searchParams.get("username") ?? "";
  const parsed = UsernameQuerySchema.safeParse(rawUsername);

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid GitHub username",
        code: "INVALID_USERNAME",
      },
      { status: 400 },
    );
  }

  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    return NextResponse.json(
      {
        error: "Server is missing GITHUB_TOKEN configuration",
        code: "UPSTREAM_ERROR",
      },
      { status: 502 },
    );
  }

  try {
    const client = createGitHubClient(token);
    const data = await fetchNormalizedGitHubData(client, parsed.data);
    const payload = WorldApiResponseSchema.parse({
      world: generate(data),
      stats: extractWorldStats(data, false),
    });

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": CACHE_CONTROL_HEADER,
      },
    });
  } catch (error) {
    if (error instanceof GitHubUserNotFoundError) {
      return NextResponse.json({ error: error.message, code: "USER_NOT_FOUND" }, { status: 404 });
    }

    if (error instanceof GitHubRateLimitError) {
      return NextResponse.json({ error: error.message, code: "RATE_LIMITED" }, { status: 429 });
    }

    return NextResponse.json(
      { error: "Failed to fetch GitHub profile data", code: "UPSTREAM_ERROR" },
      { status: 502 },
    );
  }
}
