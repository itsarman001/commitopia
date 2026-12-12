import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  createGitHubClient,
  GitHubRateLimitError,
  GitHubUserNotFoundError,
} from "@/lib/github/client";
import { fetchNormalizedGitHubData } from "@/lib/github/fetch-user";

const GITHUB_USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

/** Zod validator enforcing GitHub's account login rules (1–39 chars, no leading/trailing/double hyphens). */
export const UsernameQuerySchema = z
  .string()
  .trim()
  .min(1, "Username is required")
  .max(39, "Username must be at most 39 characters")
  .regex(GITHUB_USERNAME_REGEX, "Invalid GitHub username format");

const CACHE_CONTROL_HEADER = "s-maxage=3600, stale-while-revalidate";

/** Fetch normalized GitHub activity for `?username=` without persisting any user state. */
export async function GET(request: NextRequest): Promise<NextResponse> {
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

    return NextResponse.json(data, {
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
