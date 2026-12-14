"use client";

import { useId, useState } from "react";
import type { WorldStats } from "@/lib/world-engine/types";

interface StatsPanelProps {
  stats: WorldStats;
  hideOnMobile?: boolean;
}

/** Compact developer contribution statistics overlay styled as a paper specimen label. */
export function StatsPanel({ stats, hideOnMobile = false }: StatsPanelProps) {
  const [expanded, setExpanded] = useState<boolean>(() =>
    typeof window === "undefined" ? true : window.matchMedia("(min-width: 768px)").matches,
  );
  const detailsId = useId();
  const topLangs = stats.topLanguages.slice(0, 5);

  return (
    <aside
      role="region"
      aria-label={`GitHub statistics for ${stats.username}`}
      className={`absolute top-4 left-4 z-20 w-72 max-w-[calc(100%-2rem)] rounded-lg border border-line bg-paper-raised/95 p-4 text-xs text-ink shadow-[0_14px_34px_-24px_rgba(32,38,31,0.45)] backdrop-blur-sm ${
        hideOnMobile ? "hidden md:block" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-serif text-lg leading-tight text-ink">@{stats.username}</h2>
          <p className="mt-0.5 text-[11px] text-muted">
            {expanded
              ? "Public activity, last 12 months"
              : `${stats.totalContributions.toLocaleString()} contributions, ${stats.repoCount} ${stats.repoCount === 1 ? "repository" : "repositories"}`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-controls={detailsId}
          aria-label={expanded ? "Collapse statistics panel" : "Expand statistics panel"}
          className="shrink-0 rounded-sm text-[11px] text-muted underline decoration-line-strong underline-offset-2 transition hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss"
        >
          {expanded ? "Hide" : "Show"}
        </button>
      </div>

      {expanded && (
        <div id={detailsId}>
          <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3.5">
            <div>
              <dt className="text-[11px] text-muted">Contributions</dt>
              <dd className="mt-0.5 text-lg font-semibold text-ink tabular-nums">
                {stats.totalContributions.toLocaleString()}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">Active days</dt>
              <dd className="mt-0.5 text-lg font-semibold text-ink tabular-nums">
                {stats.activeDays}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">Best streak</dt>
              <dd className="mt-0.5 text-lg font-semibold text-clay tabular-nums">
                {stats.longestStreak}d
              </dd>
            </div>
          </dl>

          {stats.currentStreak > 0 && (
            <p className="mt-2.5 flex items-center justify-between border-t border-line pt-2.5 text-[11px] text-muted">
              <span>Current streak</span>
              <span className="font-medium text-moss-dark tabular-nums">
                {stats.currentStreak} days
              </span>
            </p>
          )}

          {topLangs.length > 0 && (
            <div className="mt-3.5 border-t border-line pt-3">
              <div className="mb-2 text-[11px] text-muted">Top languages</div>
              <ul className="space-y-2">
                {topLangs.map((lang) => (
                  <li key={lang.name} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5 text-ink-soft">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: lang.color ?? "#6e7681" }}
                          aria-hidden="true"
                        />
                        {lang.name}
                      </span>
                      <span className="text-muted tabular-nums">{lang.percentage}%</span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(4, Math.min(100, lang.percentage))}%`,
                          backgroundColor: lang.color ?? "#6e7681",
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {stats.isRepoCapApplied && (
            <p className="mt-3.5 border-l-2 border-bloom pl-2.5 text-[11px] leading-relaxed text-ink-soft">
              Showing the top {stats.repoCap} repositories, ranked by stars and recent activity.
            </p>
          )}

          {stats.isEmpty ? (
            <p className="mt-3.5 border-l-2 border-moss pl-2.5 text-[11px] leading-relaxed text-ink-soft">
              No public repositories or recent contributions yet. This starter island is ready to
              explore.
            </p>
          ) : (
            stats.totalContributions === 0 && (
              <p className="mt-3.5 border-l-2 border-moss pl-2.5 text-[11px] leading-relaxed text-ink-soft">
                No public contributions recorded in the last 12 months.
              </p>
            )
          )}

          <p className="mt-3.5 border-t border-line pt-2.5 text-[10px] leading-relaxed text-muted">
            Public data only. Private contributions appear only if enabled in GitHub profile
            settings.
          </p>
        </div>
      )}
    </aside>
  );
}
