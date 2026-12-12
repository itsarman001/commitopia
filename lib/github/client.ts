import { graphql, GraphqlResponseError } from "@octokit/graphql";

/** Minimal GraphQL query executor signature to allow dependency injection in tests. */
export type GraphQLRequester = <T>(
  query: string,
  variables?: Record<string, unknown>,
) => Promise<T>;

/** Thrown when the requested GitHub user login does not exist. */
export class GitHubUserNotFoundError extends Error {
  constructor(username: string) {
    super(`GitHub user "${username}" not found`);
    this.name = "GitHubUserNotFoundError";
  }
}

/** Thrown when GitHub rejects requests due to primary or secondary rate limits. */
export class GitHubRateLimitError extends Error {
  constructor(message = "GitHub API rate limit exceeded") {
    super(message);
    this.name = "GitHubRateLimitError";
  }
}

/** Thrown when GitHub returns an unexpected upstream or network failure. */
export class GitHubUpstreamError extends Error {
  constructor(message = "Upstream GitHub API request failed") {
    super(message);
    this.name = "GitHubUpstreamError";
  }
}

/** Create an authenticated `@octokit/graphql` requester bound to a server token. */
export function createGitHubClient(token: string): GraphQLRequester {
  const client = graphql.defaults({
    headers: {
      authorization: `bearer ${token}`,
    },
  });

  return <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
    client<T>(query, variables);
}

function getNumericStatus(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  if ("status" in err && typeof err.status === "number") {
    return err.status;
  }
  return undefined;
}

function getHeader(
  headers: Record<string, string | number | undefined> | undefined,
  key: string,
): string | undefined {
  if (!headers) return undefined;
  const val = headers[key] ?? headers[key.toLowerCase()];
  return val === undefined ? undefined : String(val);
}

/** Map `@octokit/graphql` and HTTP transport errors to typed domain errors. */
export function classifyGitHubError(error: unknown, username: string): Error {
  if (
    error instanceof GitHubUserNotFoundError ||
    error instanceof GitHubRateLimitError ||
    error instanceof GitHubUpstreamError
  ) {
    return error;
  }

  if (error instanceof GraphqlResponseError) {
    const errors = error.errors ?? [];
    const hasNotFound = errors.some((entry) => entry.type === "NOT_FOUND");
    if (hasNotFound) {
      return new GitHubUserNotFoundError(username);
    }

    const hasRateLimit =
      errors.some(
        (entry) =>
          entry.type === "RATE_LIMITED" || entry.message.toLowerCase().includes("rate limit"),
      ) || getHeader(error.headers, "x-ratelimit-remaining") === "0";

    if (hasRateLimit) {
      return new GitHubRateLimitError();
    }

    return new GitHubUpstreamError(errors[0]?.message ?? "GitHub GraphQL query returned an error");
  }

  const status = getNumericStatus(error);
  const message = error instanceof Error ? error.message : String(error);

  if (status === 429) {
    return new GitHubRateLimitError();
  }

  if (status === 403 && message.toLowerCase().includes("rate limit")) {
    return new GitHubRateLimitError();
  }

  if (status === 404) {
    return new GitHubUserNotFoundError(username);
  }

  return new GitHubUpstreamError(message || "Upstream GitHub API request failed");
}
