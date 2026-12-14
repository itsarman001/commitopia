"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { UsernameForm } from "@/components/landing/UsernameForm";
import { AmbientSoundController } from "@/lib/audio/ambient-sound";
import {
  buildSnapshotFilename,
  composeWatermarkedSnapshot,
  downloadCanvasAsPng,
} from "@/lib/render/snapshot";
import type { RendererMetrics } from "@/lib/render/world-renderer";
import {
  WorldApiResponseSchema,
  type BuildingConfig,
  type WorldApiResponse,
} from "@/lib/world-engine/types";
import { DebugOverlay, type DebugCursorInfo } from "./DebugOverlay";
import type { IsometricWorldCanvasHandle } from "./IsometricWorldCanvas";
import { RepoSidePanel } from "./RepoSidePanel";
import { StatsPanel } from "./StatsPanel";

const FlatDebugCanvas = dynamic(() => import("./FlatDebugCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-slate-950 text-sm text-slate-400">
      Initializing flat debug canvas...
    </div>
  ),
});

const IsometricWorldCanvas = dynamic(() => import("./IsometricWorldCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-slate-950 text-sm text-slate-400">
      Initializing isometric world...
    </div>
  ),
});

type ViewMode = "iso" | "flat";

interface ApiErrorState {
  status: number;
  code: string;
  message: string;
}

const FRIENDLY_ERROR_COPY: Record<number, { title: string; hint: string }> = {
  400: {
    title: "Invalid GitHub username",
    hint: "GitHub usernames use 1–39 letters, numbers, or single hyphens (no leading or trailing hyphens).",
  },
  404: {
    title: "GitHub user not found",
    hint: "Check the spelling or try another public GitHub username.",
  },
  429: {
    title: "GitHub API rate limit reached",
    hint: "Too many requests hit the GitHub API. Wait a minute and try again.",
  },
  502: {
    title: "Unable to reach GitHub",
    hint: "Check your server GITHUB_TOKEN configuration or try again shortly.",
  },
};

interface FetchState {
  queryKey: string;
  data: WorldApiResponse | null;
  error: ApiErrorState | null;
}

interface WorldViewerProps {
  routeUsername?: string;
}

const IS_DEV = process.env.NODE_ENV !== "production";

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/** Interactive world viewer shell reading `/world/[username]` or `?username=` (and `?fixture=` in development). */
export function WorldViewer({ routeUsername }: WorldViewerProps = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const username = routeUsername?.trim() || searchParams.get("username")?.trim() || "";
  const fixture = IS_DEV ? (searchParams.get("fixture")?.trim().toLowerCase() ?? "") : "";

  const activeQuery = fixture
    ? `/api/world?fixture=${encodeURIComponent(fixture)}`
    : username
      ? `/api/world?username=${encodeURIComponent(username)}`
      : "";

  const [retryNonce, setRetryNonce] = useState(0);
  const requestKey = activeQuery ? `${activeQuery}#${retryNonce}` : "";

  const [fetchState, setFetchState] = useState<FetchState>({
    queryKey: "",
    data: null,
    error: null,
  });
  const [viewMode, setViewMode] = useState<ViewMode>("iso");
  const [debugOpen, setDebugOpen] = useState(false);
  const [resetTrigger, setResetTrigger] = useState(0);
  const [metrics, setMetrics] = useState<RendererMetrics | null>(null);
  const [cursorInfo, setCursorInfo] = useState<DebugCursorInfo | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<BuildingConfig | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [downloadStatus, setDownloadStatus] = useState<"idle" | "saving" | "saved">("idle");

  const canvasRef = useRef<IsometricWorldCanvasHandle | null>(null);
  const soundRef = useRef<AmbientSoundController | null>(null);

  useEffect(() => {
    const controller = new AmbientSoundController();
    soundRef.current = controller;
    return () => {
      controller.destroy();
      soundRef.current = null;
    };
  }, []);

  const loading = Boolean(requestKey) && fetchState.queryKey !== requestKey;
  const data = requestKey && fetchState.queryKey === requestKey ? fetchState.data : null;
  const error = requestKey && fetchState.queryKey === requestKey ? fetchState.error : null;

  useEffect(() => {
    if (data) {
      document.title = `@${data.stats.username} — Commitopia`;
    } else if (fixture) {
      document.title = `Fixture: ${fixture} — Commitopia`;
    } else if (username) {
      document.title = `@${username} — Commitopia`;
    } else {
      document.title = "World Explorer — Commitopia";
    }
  }, [data, fixture, username]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "d" || event.key === "D") {
        setDebugOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!activeQuery) {
      return;
    }

    const controller = new AbortController();

    fetch(activeQuery, { signal: controller.signal })
      .then(async (res) => {
        const json: unknown = await res.json().catch(() => null);
        if (!res.ok) {
          const errObj =
            json && typeof json === "object" ? (json as Record<string, unknown>) : null;
          setFetchState({
            queryKey: requestKey,
            data: null,
            error: {
              status: res.status,
              code: typeof errObj?.code === "string" ? errObj.code : "ERROR",
              message:
                typeof errObj?.error === "string"
                  ? errObj.error
                  : (FRIENDLY_ERROR_COPY[res.status]?.title ?? "Unexpected error"),
            },
          });
          return;
        }
        const parsed = WorldApiResponseSchema.safeParse(json);
        if (!parsed.success) {
          setFetchState({
            queryKey: requestKey,
            data: null,
            error: {
              status: 502,
              code: "INVALID_RESPONSE",
              message: "World generator returned an unexpected payload.",
            },
          });
          return;
        }
        setSelectedBuilding(null);
        setCursorInfo(null);
        setMetrics(null);
        setFetchState({
          queryKey: requestKey,
          data: parsed.data,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setFetchState({
          queryKey: requestKey,
          data: null,
          error: {
            status: 502,
            code: "NETWORK_ERROR",
            message: "Network request failed while loading the world.",
          },
        });
      });

    return () => controller.abort();
  }, [activeQuery, requestKey]);

  const handleSelectFixture = useCallback(
    (name: "empty" | "typical" | "huge") => {
      setSelectedBuilding(null);
      setCursorInfo(null);
      setMetrics(null);
      router.push(`/world?fixture=${name}`);
    },
    [router],
  );

  const handleClosePanel = useCallback(() => setSelectedBuilding(null), []);
  const handleResetView = useCallback(() => setResetTrigger((prev) => prev + 1), []);
  const handleRetry = useCallback(() => setRetryNonce((prev) => prev + 1), []);
  const handleToggleSound = useCallback(async () => {
    const controller = soundRef.current;
    if (!controller) return;
    const next = await controller.setEnabled(!controller.isEnabled());
    setSoundEnabled(next);
  }, []);
  const handleSelectBuilding = useCallback((building: BuildingConfig | null) => {
    setSelectedBuilding(building);
    if (building) {
      soundRef.current?.playSelectCue();
    }
  }, []);
  const handlePickBuilding = useCallback(
    (event: ChangeEvent<HTMLSelectElement>) => {
      const id = event.target.value;
      const picked = data?.world.buildings.find((building) => building.id === id) ?? null;
      handleSelectBuilding(picked);
    },
    [data, handleSelectBuilding],
  );

  const getSharePath = useCallback(() => {
    if (!data) return "/world";
    if (data.stats.isFixture && fixture) {
      return `/world?fixture=${encodeURIComponent(fixture)}`;
    }
    return `/world/${encodeURIComponent(data.stats.username)}`;
  }, [data, fixture]);

  const handleDownloadPng = useCallback(async () => {
    if (!data || viewMode !== "iso" || downloadStatus === "saving") return;
    const source = canvasRef.current?.exportSnapshot();
    if (!source) return;

    setDownloadStatus("saving");
    try {
      const sharePath = getSharePath();
      const watermarked = composeWatermarkedSnapshot(
        source,
        data.stats,
        `${window.location.host}${sharePath}`,
      );
      await downloadCanvasAsPng(watermarked, buildSnapshotFilename(data.stats.username));
      setDownloadStatus("saved");
      setTimeout(() => setDownloadStatus("idle"), 2000);
    } catch {
      setDownloadStatus("idle");
    }
  }, [data, downloadStatus, getSharePath, viewMode]);

  const handleCopyLink = useCallback(async () => {
    const url = `${window.location.origin}${getSharePath()}`;
    const ok = await copyTextToClipboard(url);
    setCopyStatus(ok ? "copied" : "failed");
    setTimeout(() => setCopyStatus("idle"), 2000);
  }, [getSharePath]);

  const handleShare = useCallback(async () => {
    if (!data) return;
    const url = `${window.location.origin}${getSharePath()}`;
    const title = `@${data.stats.username}'s Commitopia World`;
    const text = `Explore @${data.stats.username}'s isometric GitHub world on Commitopia!`;

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }

    const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
    window.open(intentUrl, "_blank", "noopener,noreferrer");
  }, [data, getSharePath]);

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-slate-950 text-slate-100">
      <header className="z-20 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800/80 bg-slate-950/90 px-3 py-2.5 backdrop-blur-md sm:px-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold tracking-tight text-emerald-400 hover:text-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            <span aria-hidden="true">◆</span>
            <span>Commitopia</span>
          </Link>

          {data && (
            <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs text-slate-300">
              @{data.stats.username}
              {data.stats.isFixture ? " (fixture)" : ""}
            </span>
          )}

          <div className="hidden sm:block">
            <UsernameForm key={username} initialUsername={username} variant="compact" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div
            role="group"
            aria-label="Renderer mode"
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-1"
          >
            <button
              type="button"
              onClick={() => setViewMode("iso")}
              aria-pressed={viewMode === "iso"}
              className={`rounded px-2 py-0.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                viewMode === "iso"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              Isometric
            </button>
            <button
              type="button"
              onClick={() => setViewMode("flat")}
              aria-pressed={viewMode === "flat"}
              className={`rounded px-2 py-0.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                viewMode === "flat"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              Flat debug
            </button>
          </div>

          {viewMode === "iso" && data && (
            <button
              type="button"
              onClick={handleResetView}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              Reset view
            </button>
          )}

          {viewMode === "iso" && data && (
            <label className="flex items-center gap-1.5">
              <span className="sr-only">Inspect repository</span>
              <select
                value={selectedBuilding?.id ?? ""}
                onChange={handlePickBuilding}
                className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 sm:w-40"
              >
                <option value="">Inspect repo…</option>
                {data.world.buildings.map((building) => (
                  <option key={building.id} value={building.id}>
                    {building.repoName}
                  </option>
                ))}
              </select>
            </label>
          )}

          {data && (
            <>
              {viewMode === "iso" && (
                <button
                  type="button"
                  onClick={() => void handleDownloadPng()}
                  disabled={downloadStatus === "saving"}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-60"
                >
                  {downloadStatus === "saving"
                    ? "Exporting…"
                    : downloadStatus === "saved"
                      ? "Saved PNG!"
                      : "Download PNG"}
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
              >
                {copyStatus === "copied"
                  ? "Copied!"
                  : copyStatus === "failed"
                    ? "Copy failed"
                    : "Copy link"}
              </button>

              <button
                type="button"
                onClick={() => void handleShare()}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
              >
                Share
              </button>
            </>
          )}

          {IS_DEV && (
            <div className="hidden items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-1 xl:flex">
              <span className="px-1.5 text-[11px] text-slate-400">Fixtures:</span>
              {(["empty", "typical", "huge"] as const).map((name) => {
                const active = fixture === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleSelectFixture(name)}
                    className={`rounded px-2 py-0.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                      active
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleToggleSound()}
            aria-pressed={soundEnabled}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
              soundEnabled
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
            }`}
          >
            Sound: {soundEnabled ? "On" : "Off"}
          </button>

          <button
            type="button"
            onClick={() => setDebugOpen((prev) => !prev)}
            aria-pressed={debugOpen}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            Debug (D): {debugOpen ? "On" : "Off"}
          </button>
        </div>

        <span role="status" aria-live="polite" className="sr-only">
          {copyStatus === "copied" ? "Share link copied to clipboard." : ""}
          {downloadStatus === "saved" ? "World PNG exported." : ""}
        </span>
      </header>

      <main className="relative flex-1 overflow-hidden">
        {!username && !fixture && (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-2xl backdrop-blur-md">
              <h1 className="text-xl font-semibold text-white">Explore a GitHub world</h1>
              <p className="mt-2 text-sm text-slate-400">
                Enter any public GitHub username{IS_DEV ? " or pick a dev fixture" : ""} to build
                their isometric island.
              </p>
              <div className="mt-5 flex justify-center">
                <UsernameForm variant="hero" showExamples />
              </div>
              {IS_DEV && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border-t border-slate-800 pt-3 text-xs text-slate-400">
                  <span>Dev fixtures:</span>
                  {(["empty", "typical", "huge"] as const).map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => handleSelectFixture(name)}
                      className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-0.5 font-mono text-xs text-slate-300 hover:border-slate-600 hover:text-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {loading && (
          <div
            role="status"
            aria-live="polite"
            className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"
          >
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent motion-reduce:animate-none" />
            <div>
              <p className="text-sm font-medium text-slate-200">
                Building world for {fixture ? `fixture "${fixture}"` : `@${username}`}...
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Fetching public activity and laying out terrain, buildings, and landmarks.
              </p>
            </div>
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="flex h-full flex-col items-center justify-center p-6 text-center"
          >
            <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/75 p-6 shadow-2xl backdrop-blur-md">
              <span className="inline-block rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-1 font-mono text-xs text-rose-300">
                HTTP {error.status} · {error.code}
              </span>
              <h1 className="mt-3 text-xl font-semibold text-white">
                {FRIENDLY_ERROR_COPY[error.status]?.title ?? error.message}
              </h1>
              <p className="mt-2 text-sm text-slate-300">
                {FRIENDLY_ERROR_COPY[error.status]?.hint ?? error.message}
              </p>
              <p className="mt-1.5 font-mono text-xs text-slate-500">{error.message}</p>

              {(error.status === 400 || error.status === 404) && (
                <div className="mt-5 flex justify-center border-t border-slate-800 pt-5">
                  <UsernameForm
                    key={username}
                    initialUsername={username}
                    variant="hero"
                    showExamples
                  />
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {(error.status === 429 || error.status === 502) && (
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
                  >
                    Try again
                  </button>
                )}
                <Link
                  href="/"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
                >
                  Back to home
                </Link>
              </div>
            </div>
          </div>
        )}

        {!loading && !error && data && (
          <>
            {viewMode === "iso" ? (
              <IsometricWorldCanvas
                ref={canvasRef}
                key={data.world.metadata.seed}
                world={data.world}
                selectedBuildingId={selectedBuilding?.id ?? null}
                resetTrigger={resetTrigger}
                onSelectBuilding={handleSelectBuilding}
                onCursorTileChange={setCursorInfo}
                onMetricsChange={setMetrics}
              />
            ) : (
              <FlatDebugCanvas
                world={data.world}
                onCursorTileChange={setCursorInfo}
                onSelectBuilding={handleSelectBuilding}
              />
            )}

            <StatsPanel stats={data.stats} hideOnMobile={selectedBuilding !== null} />

            {debugOpen && (
              <DebugOverlay
                world={data.world}
                cursor={cursorInfo}
                metrics={viewMode === "iso" ? metrics : null}
                viewMode={viewMode}
              />
            )}

            {selectedBuilding && (
              <RepoSidePanel building={selectedBuilding} onClose={handleClosePanel} />
            )}

            <p className="pointer-events-none absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 rounded-full border border-slate-800/80 bg-slate-950/80 px-3 py-1 text-[11px] text-slate-400 backdrop-blur-md md:block">
              {viewMode === "iso"
                ? "Drag to pan · Scroll or pinch to zoom · Click a building for details"
                : "Top-down debug view · Hover a tile to inspect it · Press D for overlay"}
            </p>
          </>
        )}
      </main>
    </div>
  );
}
