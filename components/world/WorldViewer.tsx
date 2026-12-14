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
    <div className="flex h-full w-full items-center justify-center bg-paper text-sm text-muted">
      Preparing the flat map…
    </div>
  ),
});

const IsometricWorldCanvas = dynamic(() => import("./IsometricWorldCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-paper text-sm text-muted">
      Growing the island…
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
    title: "That username doesn't look right",
    hint: "GitHub usernames use 1–39 letters, numbers, or single hyphens, with no leading or trailing hyphen.",
  },
  404: {
    title: "No GitHub user with that name",
    hint: "Check the spelling, or try another public GitHub username.",
  },
  429: {
    title: "GitHub is asking us to slow down",
    hint: "The API rate limit was reached. Wait a minute, then try again.",
  },
  502: {
    title: "GitHub didn't answer",
    hint: "The server may be missing its GitHub token, or GitHub may be unavailable. Try again shortly.",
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

const quietButton =
  "rounded-sm px-1.5 py-1 text-xs font-medium text-ink-soft transition hover:text-ink hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss disabled:opacity-60";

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
      document.title = `Sample world: ${fixture} — Commitopia`;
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
    const title = `@${data.stats.username}'s Commitopia world`;
    const text = `Explore @${data.stats.username}'s isometric GitHub world on Commitopia.`;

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
    <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-paper text-ink">
      <header className="z-20 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-moss"
          >
            <span className="font-serif text-xl tracking-tight text-ink">Commitopia</span>
          </Link>

          {data && (
            <span className="text-sm text-ink-soft">
              @{data.stats.username}
              {data.stats.isFixture ? (
                <span className="ml-1.5 text-xs text-muted">sample</span>
              ) : null}
            </span>
          )}

          <div className="hidden sm:block">
            <UsernameForm key={username} initialUsername={username} variant="compact" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {data && (
            <div
              role="group"
              aria-label="Renderer mode"
              className="flex items-center gap-0.5 rounded-full border border-line bg-paper-raised p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode("iso")}
                aria-pressed={viewMode === "iso"}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss ${
                  viewMode === "iso" ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
                }`}
              >
                Island
              </button>
              <button
                type="button"
                onClick={() => setViewMode("flat")}
                aria-pressed={viewMode === "flat"}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss ${
                  viewMode === "flat" ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
                }`}
              >
                Flat map
              </button>
            </div>
          )}

          {viewMode === "iso" && data && (
            <button
              type="button"
              onClick={handleResetView}
              className={`${quietButton} hidden md:inline-flex`}
            >
              Reset view
            </button>
          )}

          {viewMode === "iso" && data && (
            <label className="hidden items-center gap-1.5 md:flex">
              <span className="sr-only">Inspect repository</span>
              <select
                value={selectedBuilding?.id ?? ""}
                onChange={handlePickBuilding}
                className="w-36 rounded-md border border-line bg-paper-raised px-2.5 py-1 text-xs text-ink-soft transition hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss sm:w-44"
              >
                <option value="">Inspect a repository…</option>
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
                  className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper transition hover:bg-moss-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss disabled:opacity-60"
                >
                  {downloadStatus === "saving" ? (
                    "Exporting…"
                  ) : downloadStatus === "saved" ? (
                    "Saved"
                  ) : (
                    <>
                      <span className="sm:hidden">Download</span>
                      <span className="hidden sm:inline">Download PNG</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className={`${quietButton} hidden sm:inline-flex`}
              >
                {copyStatus === "copied"
                  ? "Link copied"
                  : copyStatus === "failed"
                    ? "Copy failed"
                    : "Copy link"}
              </button>

              <button type="button" onClick={() => void handleShare()} className={quietButton}>
                Share
              </button>
            </>
          )}

          {IS_DEV && (
            <div className="hidden items-center gap-2 rounded-full border border-line bg-paper-raised px-3 py-1 text-xs xl:flex">
              <span className="text-muted">Samples</span>
              {(["empty", "typical", "huge"] as const).map((name) => {
                const active = fixture === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleSelectFixture(name)}
                    className={`rounded-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss ${
                      active
                        ? "font-semibold text-ink underline decoration-moss decoration-2 underline-offset-4"
                        : "text-ink-soft hover:text-ink"
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          )}

          {data && (
            <>
              <button
                type="button"
                onClick={() => void handleToggleSound()}
                aria-pressed={soundEnabled}
                className={`hidden rounded-sm px-1.5 py-1 text-xs font-medium transition hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss md:inline-flex ${
                  soundEnabled ? "text-moss-dark" : "text-ink-soft hover:text-ink"
                }`}
              >
                Sound {soundEnabled ? "on" : "off"}
              </button>

              <button
                type="button"
                onClick={() => setDebugOpen((prev) => !prev)}
                aria-pressed={debugOpen}
                className={`${quietButton} hidden md:inline-flex`}
              >
                Debug
              </button>
            </>
          )}
        </div>

        <span role="status" aria-live="polite" className="sr-only">
          {copyStatus === "copied" ? "Share link copied to clipboard." : ""}
          {downloadStatus === "saved" ? "World PNG exported." : ""}
        </span>
      </header>

      <main className="relative flex-1 overflow-hidden bg-paper">
        {!username && !fixture && (
          <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
            <div className="w-full max-w-xl">
              <h1 className="font-serif text-4xl leading-tight tracking-tight text-ink sm:text-5xl">
                Start with a GitHub name
              </h1>
              <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-ink-soft">
                Enter any public profile to grow their island
                {IS_DEV ? ", or open one of the sample worlds below" : ""}.
              </p>
              <div className="mt-7 flex justify-center">
                <UsernameForm variant="hero" showExamples />
              </div>
              {IS_DEV && (
                <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-line pt-4 text-xs text-muted">
                  <span>Sample worlds:</span>
                  {(["empty", "typical", "huge"] as const).map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => handleSelectFixture(name)}
                      className="rounded-sm underline decoration-line-strong underline-offset-4 transition hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss"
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
            className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center"
          >
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-moss border-t-transparent motion-reduce:animate-none" />
            <div>
              <p className="font-serif text-xl text-ink">
                {fixture ? `Preparing the ${fixture} island…` : `Growing @${username}…`}
              </p>
              <p className="mt-1.5 text-sm text-muted">
                Reading public activity, then laying out terrain, buildings, and landmarks.
              </p>
            </div>
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="flex h-full flex-col items-center justify-center px-6 text-center"
          >
            <div className="w-full max-w-lg">
              <h1 className="font-serif text-3xl leading-tight text-ink">
                {FRIENDLY_ERROR_COPY[error.status]?.title ?? "Couldn't build this world"}
              </h1>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft">
                {FRIENDLY_ERROR_COPY[error.status]?.hint ?? error.message}
              </p>
              {(!FRIENDLY_ERROR_COPY[error.status] || error.status >= 500) && (
                <p className="mt-2 text-xs text-muted">{error.message}</p>
              )}

              {(error.status === 400 || error.status === 404) && (
                <div className="mt-7 flex justify-center border-t border-line pt-7">
                  <UsernameForm
                    key={username}
                    initialUsername={username}
                    variant="hero"
                    showExamples
                  />
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                {(error.status === 429 || error.status === 502) && (
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="rounded-full bg-ink px-5 py-2 text-xs font-semibold text-paper transition hover:bg-moss-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss"
                  >
                    Try again
                  </button>
                )}
                <Link
                  href="/"
                  className="rounded-full border border-line bg-paper-raised px-5 py-2 text-xs font-medium text-ink-soft transition hover:border-line-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss"
                >
                  Back home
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

            <p className="pointer-events-none absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 text-xs text-muted md:block">
              {viewMode === "iso"
                ? "Drag to pan, scroll or pinch to zoom, and select a building for details."
                : "Hover a tile to inspect it, or press D for the debug overlay."}
            </p>
          </>
        )}
      </main>
    </div>
  );
}
