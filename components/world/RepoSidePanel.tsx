"use client";

import { useEffect, useRef } from "react";
import type { BuildingConfig } from "@/lib/world-engine/types";

interface RepoSidePanelProps {
  building: BuildingConfig;
  onClose: () => void;
}

function formatPushedDate(isoString: string): string {
  const ms = Date.parse(isoString);
  if (!Number.isFinite(ms)) return isoString;
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(ms));
}

/** Keyboard-accessible repository inspector side panel opened when a building is clicked. */
export function RepoSidePanel({ building, onClose }: RepoSidePanelProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    return () => {
      previousFocusRef.current?.focus?.();
    };
    // Focus management should only run when the panel mounts/closes, not when the
    // inspected repository changes (which would steal focus from the repo picker).
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <aside
      role="region"
      aria-live="polite"
      aria-label={`Repository details for ${building.repoName}`}
      className="absolute inset-x-3 bottom-3 z-30 max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-950/92 p-4 text-sm text-slate-100 shadow-2xl backdrop-blur-md sm:inset-x-auto sm:top-3 sm:right-3 sm:bottom-auto sm:w-80"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-sm border border-white/20"
              style={{ backgroundColor: building.color }}
              aria-hidden="true"
            />
            <h2 className="truncate text-base font-semibold text-white">{building.repoName}</h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            {building.primaryLanguage ?? "Other"} · {building.style} ({building.floors} floors)
          </p>
        </div>

        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Close repository details"
          className="rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1 text-xs text-slate-300 transition hover:bg-slate-800 hover:text-white focus:outline-2 focus:outline-offset-2 focus:outline-emerald-400"
        >
          ✕
        </button>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-300">
        {building.description ?? "No repository description provided."}
      </p>

      {(building.isArchived || building.isFork || building.lit) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {building.lit && (
            <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
              Recently active
            </span>
          )}
          {building.isFork && (
            <span className="rounded-full bg-sky-400/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
              Fork
            </span>
          )}
          {building.isArchived && (
            <span className="rounded-full bg-slate-700/60 px-2 py-0.5 text-[11px] font-medium text-slate-300">
              Archived
            </span>
          )}
        </div>
      )}

      <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-center">
        <div>
          <dt className="text-[10px] tracking-wide text-slate-400 uppercase">Stars</dt>
          <dd className="mt-0.5 font-mono text-xs font-semibold text-amber-300">
            {building.stars.toLocaleString()}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] tracking-wide text-slate-400 uppercase">Forks</dt>
          <dd className="mt-0.5 font-mono text-xs font-semibold text-sky-300">
            {building.forks.toLocaleString()}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] tracking-wide text-slate-400 uppercase">Last pushed</dt>
          <dd className="mt-0.5 text-[11px] font-medium text-slate-200">
            {formatPushedDate(building.pushedAt)}
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex items-center justify-between gap-2">
        <a
          href={building.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 focus:outline-2 focus:outline-offset-2 focus:outline-emerald-300"
        >
          View on GitHub
          <span aria-hidden="true">↗</span>
        </a>
      </div>
    </aside>
  );
}
