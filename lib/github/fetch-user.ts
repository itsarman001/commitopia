import { NormalizedGitHubDataSchema, type NormalizedGitHubData } from "@/lib/world-engine/types";
import { classifyGitHubError, type GraphQLRequester } from "./client";
import { fetchContributions } from "./contributions";
import { aggregateLanguages } from "./languages";
import { fetchRepositories, MAX_REPOS, selectTopRepositories } from "./repositories";

/** Fetch, normalize, and validate a GitHub user's profile snapshot for Commitopia. */
export async function fetchNormalizedGitHubData(
  requester: GraphQLRequester,
  username: string,
  referenceDate: Date = new Date(),
): Promise<NormalizedGitHubData> {
  try {
    const [contributions, allRepos] = await Promise.all([
      fetchContributions(requester, username, referenceDate),
      fetchRepositories(requester, username),
    ]);

    const topLanguages = aggregateLanguages(allRepos);
    const repos = selectTopRepositories(allRepos, MAX_REPOS);

    return NormalizedGitHubDataSchema.parse({
      username: contributions.username,
      avatarUrl: contributions.avatarUrl,
      totalContributions: contributions.totalContributions,
      activeDays: contributions.activeDays,
      longestStreak: contributions.longestStreak,
      currentStreak: contributions.currentStreak,
      contributionDays: contributions.contributionDays,
      repos,
      topLanguages,
    });
  } catch (error) {
    throw classifyGitHubError(error, username);
  }
}
