import type { NormalizedRepo, TopLanguage } from "@/lib/world-engine/types";

interface LanguageAccumulator {
  name: string;
  color: string | null;
  bytes: number;
  repos: Set<string>;
}

/** Aggregate language byte counts and repository coverage into sorted `TopLanguage` stats. */
export function aggregateLanguages(repos: NormalizedRepo[]): TopLanguage[] {
  const byLanguage = new Map<string, LanguageAccumulator>();

  for (const repo of repos) {
    if (repo.languages.length > 0) {
      for (const lang of repo.languages) {
        const existing = byLanguage.get(lang.name);
        if (existing) {
          existing.bytes += lang.sizeBytes;
          existing.color = existing.color ?? lang.color;
          existing.repos.add(repo.name);
        } else {
          byLanguage.set(lang.name, {
            name: lang.name,
            color: lang.color,
            bytes: lang.sizeBytes,
            repos: new Set([repo.name]),
          });
        }
      }
    } else if (repo.primaryLanguage) {
      const existing = byLanguage.get(repo.primaryLanguage);
      if (existing) {
        existing.repos.add(repo.name);
      } else {
        byLanguage.set(repo.primaryLanguage, {
          name: repo.primaryLanguage,
          color: null,
          bytes: 0,
          repos: new Set([repo.name]),
        });
      }
    }
  }

  let totalBytes = 0;
  for (const acc of byLanguage.values()) {
    totalBytes += acc.bytes;
  }

  const result: TopLanguage[] = Array.from(byLanguage.values()).map((acc) => {
    const percentage = totalBytes > 0 ? Math.round((acc.bytes / totalBytes) * 1000) / 10 : 0;
    return {
      name: acc.name,
      color: acc.color,
      bytes: acc.bytes,
      repoCount: acc.repos.size,
      percentage,
    };
  });

  return result.sort((a, b) => {
    if (b.bytes !== a.bytes) return b.bytes - a.bytes;
    if (b.repoCount !== a.repoCount) return b.repoCount - a.repoCount;
    return a.name.localeCompare(b.name);
  });
}
