"use client";

import { useId, useState } from "react";
import type { WorldStats } from "@/lib/world-engine/types";

interface StatsPanelProps {
  stats: WorldStats;
  hideOnMobile?: boolean;
}

/** Compact developer contribution statistics overlay showing metrics, top languages, and friendly data notes. */
export function StatsPanel({ stats, hideOnMobile = false }: StatsPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const detailsId = useId();
  const topLangs = stats.topLanguages.slice(0, 5);

  return (
    <aside
      role="region"
      aria-label={`GitHub statistics for ${stats.username}`}
      className={`absolute top-3 left-3 z-20 w-72 max-w-[calc(100%-1.5rem)] rounded-2xl border border-slate-700/80 bg-slate-950/90 p-3.5 text-xs text-slate-100 shadow-2xl backdrop-blur-md ${
        hideOnMobile ? "hidden md:block" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-white">@{stats.username}</h2>
          <p className="text-[11px] text-slate-400">
            {expanded
              ? "Rolling 12-month activity"
              : `${stats.totalContributions.toLocaleString()} contribs · ${stats.repoCount} repos`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="rounded-lg bg-slate-900 px-2 py-1 font-mono text-[11px] text-emerald-300">
            {stats.repoCount} {stats.repoCount === 1 ? "repo" : "repos"}
          </span>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-controls={detailsId}
            aria-label={expanded ? "Collapse statistics panel" : "Expand statistics panel"}
            className="rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 transition hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            {expanded ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      {expanded && (
        <div id={detailsId}>
          <dl className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-2 text-center">
            <div>
              <dt className="text-[10px] text-slate-400 uppercase">Contribs</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-emerald-300">
                {stats.totalContributions.toLocaleString()}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] text-slate-400 uppercase">Active days</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-100">
                {stats.activeDays}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] text-slate-400 uppercase">Best streak</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-amber-300">
                {stats.longestStreak}d
              </dd>
            </div>
          </dl>

          {stats.currentStreak > 0 && (
            <p className="mt-2 flex items-center justify-between px-0.5 text-[11px] text-slate-400">
              <span>Current streak</span>
              <span className="font-mono font-medium text-emerald-300">{stats.currentStreak}d</span>
            </p>
          )}

          {topLangs.length > 0 && (
            <div className="mt-3">
              <div className="mb-1.5 text-[10px] tracking-wider text-slate-400 uppercase">
                Top languages
              </div>
              <ul className="space-y-1.5">
                {topLangs.map((lang) => (
                  <li key={lang.name} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5 text-slate-200">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: lang.color ?? "#6e7681" }}
                          aria-hidden="true"
                        />
                        {lang.name}
                      </span>
                      <span className="font-mono text-slate-400">{lang.percentage}%</span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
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
            <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
              Showing top {stats.repoCap} repositories (by stars and recent activity).
            </p>
          )}

          {stats.isEmpty ? (
            <p className="mt-3 rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 py-1.5 text-[11px] text-slate-300">
              No public repositories or recent contributions yet — explore the starter island!
            </p>
          ) : (
            stats.totalContributions === 0 && (
              <p className="mt-3 rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 py-1.5 text-[11px] text-slate-300">
                No public contributions recorded in the last 12 months.
              </p>
            )
          )}

          <p className="mt-2.5 border-t border-slate-800/80 pt-2 text-[10px] leading-relaxed text-slate-400">
            Public data only · Private contributions appear only if enabled in GitHub profile
            settings.
          </p>
        </div>
      )}
    </aside>
  );
}
