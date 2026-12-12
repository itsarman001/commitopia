import type { NormalizedRepo } from "@/lib/world-engine/types";
import { GitHubUserNotFoundError, type GraphQLRequester } from "./client";

/** Maximum number of repositories retained in normalized world input (see D-004). */
export const MAX_REPOS = 40;

const REPOSITORIES_QUERY = /* GraphQL */ `
  query UserRepositories($username: String!) {
    user(login: $username) {
      repositories(
        first: 100
        ownerAffiliations: OWNER
        privacy: PUBLIC
        orderBy: { field: STARGAZERS, direction: DESC }
      ) {
        nodes {
          name
          description
          url
          stargazerCount
          forkCount
          diskUsage
          pushedAt
          createdAt
          isFork
          isArchived
          primaryLanguage {
            name
          }
          languages(first: 5, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
    }
  }
`;

interface RepositoryNode {
  name: string;
  description: string | null;
  url: string;
  stargazerCount: number;
  forkCount: number;
  diskUsage: number | null;
  pushedAt: string | null;
  createdAt: string;
  isFork: boolean;
  isArchived: boolean;
  primaryLanguage: { name: string } | null;
  languages: {
    edges: Array<{
      size: number;
      node: {
        name: string;
        color: string | null;
      };
    } | null> | null;
  };
}

interface RepositoriesQueryResponse {
  user: {
    repositories: {
      nodes: Array<RepositoryNode | null> | null;
    };
  } | null;
}

/** Sort repositories by stars descending, then most recent push descending, and cap to `limit`. */
export function selectTopRepositories(
  repos: NormalizedRepo[],
  limit: number = MAX_REPOS,
): NormalizedRepo[] {
  return [...repos]
    .sort((a, b) => {
      if (b.stars !== a.stars) return b.stars - a.stars;
      return b.pushedAt.localeCompare(a.pushedAt);
    })
    .slice(0, limit);
}

/** Fetch public owned repositories and their top 5 languages in one GraphQL query. */
export async function fetchRepositories(
  requester: GraphQLRequester,
  username: string,
): Promise<NormalizedRepo[]> {
  const data = await requester<RepositoriesQueryResponse>(REPOSITORIES_QUERY, {
    username,
  });

  if (!data.user) {
    throw new GitHubUserNotFoundError(username);
  }

  const nodes = data.user.repositories.nodes ?? [];
  const normalized: NormalizedRepo[] = [];

  for (const node of nodes) {
    if (!node) continue;
    const edges = node.languages.edges ?? [];
    const languages = edges
      .filter((edge): edge is NonNullable<typeof edge> => edge !== null)
      .map((edge) => ({
        name: edge.node.name,
        color: edge.node.color,
        sizeBytes: Math.max(0, Math.trunc(edge.size)),
      }));

    normalized.push({
      name: node.name,
      description: node.description,
      url: node.url,
      primaryLanguage: node.primaryLanguage?.name ?? languages[0]?.name ?? null,
      languages,
      stars: Math.max(0, Math.trunc(node.stargazerCount)),
      forks: Math.max(0, Math.trunc(node.forkCount)),
      sizeKb: Math.max(0, Math.trunc(node.diskUsage ?? 0)),
      pushedAt: node.pushedAt ?? node.createdAt,
      isFork: node.isFork,
      isArchived: node.isArchived,
    });
  }

  return normalized;
}
