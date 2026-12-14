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

function formatStyle(style: string): string {
  return style.replace(/-/g, " ");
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
      className="absolute inset-x-4 bottom-4 z-30 max-h-[calc(100%-2rem)] overflow-y-auto rounded-lg border border-line bg-paper-raised/97 p-5 text-sm text-ink shadow-[0_18px_44px_-26px_rgba(32,38,31,0.5)] backdrop-blur-sm sm:inset-x-auto sm:top-4 sm:right-4 sm:bottom-auto sm:w-80"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-sm border border-ink/15"
              style={{ backgroundColor: building.color }}
              aria-hidden="true"
            />
            <h2 className="truncate font-serif text-xl leading-tight text-ink">
              {building.repoName}
            </h2>
          </div>
          <p className="mt-1 text-xs text-muted">
            {building.primaryLanguage ?? "Other"}, {formatStyle(building.style)}, {building.floors}{" "}
            {building.floors === 1 ? "floor" : "floors"}
          </p>
        </div>

        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Close repository details"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-ink-soft transition hover:border-line-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
            <path
              d="M3.5 3.5l9 9M12.5 3.5l-9 9"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-ink-soft">
        {building.description ?? "No repository description provided."}
      </p>

      {(building.isArchived || building.isFork || building.lit) && (
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-ink-soft">
          {building.lit && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-bloom" aria-hidden="true" />
              Recently active
            </span>
          )}
          {building.isFork && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-water" aria-hidden="true" />
              Fork
            </span>
          )}
          {building.isArchived && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-muted" aria-hidden="true" />
              Archived
            </span>
          )}
        </div>
      )}

      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-b border-line py-3.5 text-xs">
        <div>
          <dt className="text-[11px] text-muted">Stars</dt>
          <dd className="mt-0.5 font-semibold text-clay tabular-nums">
            {building.stars.toLocaleString()}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Forks</dt>
          <dd className="mt-0.5 font-semibold text-ink tabular-nums">
            {building.forks.toLocaleString()}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Last pushed</dt>
          <dd className="mt-0.5 font-medium text-ink-soft">
            {formatPushedDate(building.pushedAt)}
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        <a
          href={building.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-center rounded-full bg-ink px-4 py-2 text-xs font-semibold text-paper transition hover:bg-moss-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss"
        >
          View repository on GitHub
        </a>
      </div>
    </aside>
  );
}
