import type { ContributionDay } from "@/lib/world-engine/types";
import { GitHubUserNotFoundError, type GraphQLRequester } from "./client";

const CONTRIBUTIONS_QUERY = /* GraphQL */ `
  query UserContributions($username: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $username) {
      login
      avatarUrl
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }
`;

interface ContributionsQueryResponse {
  user: {
    login: string;
    avatarUrl: string;
    contributionsCollection: {
      contributionCalendar: {
        totalContributions: number;
        weeks: Array<{
          contributionDays: Array<{
            date: string;
            contributionCount: number;
          }>;
        }>;
      };
    };
  } | null;
}

/** Normalized contribution metrics returned by `fetchContributions`. */
export interface ContributionMetrics {
  username: string;
  avatarUrl: string;
  totalContributions: number;
  activeDays: number;
  longestStreak: number;
  currentStreak: number;
  contributionDays: ContributionDay[];
}

/** Compute active days, longest streak, and current streak from sorted calendar days. */
export function computeContributionMetrics(
  days: ContributionDay[],
): Pick<ContributionMetrics, "activeDays" | "longestStreak" | "currentStreak"> {
  if (days.length === 0) {
    return { activeDays: 0, longestStreak: 0, currentStreak: 0 };
  }

  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));

  let activeDays = 0;
  let longestStreak = 0;
  let runningStreak = 0;

  for (const day of sorted) {
    if (day.count > 0) {
      activeDays += 1;
      runningStreak += 1;
      if (runningStreak > longestStreak) {
        longestStreak = runningStreak;
      }
    } else {
      runningStreak = 0;
    }
  }

  // Current streak allows today (the final day) to still be 0 if yesterday was active.
  let idx = sorted.length - 1;
  if (sorted[idx].count === 0 && idx > 0 && sorted[idx - 1].count > 0) {
    idx -= 1;
  }

  let currentStreak = 0;
  while (idx >= 0 && sorted[idx].count > 0) {
    currentStreak += 1;
    idx -= 1;
  }

  return { activeDays, longestStreak, currentStreak };
}

/** Build the rolling 12-month ISO timestamp range ending at `referenceDate`. */
export function getRollingYearWindow(referenceDate: Date = new Date()): {
  from: string;
  to: string;
} {
  const to = referenceDate.toISOString();
  const fromDate = new Date(referenceDate);
  fromDate.setUTCFullYear(fromDate.getUTCFullYear() - 1);
  return {
    from: fromDate.toISOString(),
    to,
  };
}

/** Fetch a user's rolling 12-month contribution calendar in a single GraphQL query. */
export async function fetchContributions(
  requester: GraphQLRequester,
  username: string,
  referenceDate: Date = new Date(),
): Promise<ContributionMetrics> {
  const { from, to } = getRollingYearWindow(referenceDate);
  const data = await requester<ContributionsQueryResponse>(CONTRIBUTIONS_QUERY, {
    username,
    from,
    to,
  });

  if (!data.user) {
    throw new GitHubUserNotFoundError(username);
  }

  const calendar = data.user.contributionsCollection.contributionCalendar;
  const contributionDays: ContributionDay[] = calendar.weeks
    .flatMap((week) => week.contributionDays)
    .map((day) => ({
      date: day.date,
      count: Math.max(0, Math.trunc(day.contributionCount)),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const { activeDays, longestStreak, currentStreak } = computeContributionMetrics(contributionDays);

  return {
    username: data.user.login,
    avatarUrl: data.user.avatarUrl,
    totalContributions: Math.max(0, Math.trunc(calendar.totalContributions)),
    activeDays,
    longestStreak,
    currentStreak,
    contributionDays,
  };
}
