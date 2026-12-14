import { ImageResponse } from "next/og";
import { createGitHubClient } from "@/lib/github/client";
import { fetchNormalizedGitHubData } from "@/lib/github/fetch-user";
import { UsernameQuerySchema, safeDecodeRouteSegment } from "@/lib/github/validation";
import { buildOgBuildingPreviews, type OgBuildingPreview } from "@/lib/render/og-preview";
import { extractWorldStats, generate } from "@/lib/world-engine/generator";
import type { WorldStats } from "@/lib/world-engine/types";

export const alt = "Commitopia isometric GitHub world preview";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const FALLBACK_BUILDINGS: OgBuildingPreview[] = [
  { id: "f1", cx: 230, cy: 170, widthPx: 34, heightPx: 38, color: "#3178c6", lit: true, depth: 1 },
  { id: "f2", cx: 175, cy: 215, widthPx: 28, heightPx: 28, color: "#f7df1e", lit: true, depth: 2 },
  { id: "f3", cx: 285, cy: 215, widthPx: 32, heightPx: 34, color: "#dea584", lit: false, depth: 3 },
  { id: "f4", cx: 230, cy: 255, widthPx: 42, heightPx: 50, color: "#00add8", lit: true, depth: 4 },
  { id: "f5", cx: 145, cy: 270, widthPx: 24, heightPx: 22, color: "#3572a5", lit: true, depth: 5 },
  { id: "f6", cx: 315, cy: 275, widthPx: 28, heightPx: 30, color: "#f34b7d", lit: false, depth: 6 },
];

async function tryLoadWorldPreview(
  username: string,
): Promise<{ stats: WorldStats; buildings: OgBuildingPreview[] } | null> {
  const parsed = UsernameQuerySchema.safeParse(username);
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!parsed.success || !token) return null;

  try {
    const client = createGitHubClient(token);
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("OG fetch timeout")), 3500),
    );
    const data = await Promise.race([
      fetchNormalizedGitHubData(client, parsed.data),
      timeoutPromise,
    ]);
    const world = generate(data);
    const stats = extractWorldStats(data, false);
    const buildings = buildOgBuildingPreviews(world, 460, 410);
    return { stats, buildings };
  } catch {
    return null;
  }
}

/** Dynamic Open Graph preview image for `/world/[username]`. */
export default async function UserOpenGraphImage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const decoded = safeDecodeRouteSegment(username).trim() || "developer";
  const preview = await tryLoadWorldPreview(decoded);
  const displayName = preview?.stats.username ?? decoded;
  const buildings =
    preview && preview.buildings.length > 0 ? preview.buildings : FALLBACK_BUILDINGS;
  const topLangs = preview?.stats.topLanguages.slice(0, 4) ?? [];

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "stretch",
        backgroundColor: "#020617",
        color: "#f8fafc",
        padding: "48px 56px",
        fontFamily: "sans-serif",
      }}
    >
      {/* Left column: branding + user stats */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "580px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "34px",
                height: "34px",
                borderRadius: "8px",
                backgroundColor: "rgba(16,185,129,0.2)",
                border: "2px solid #34d399",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  width: "11px",
                  height: "11px",
                  backgroundColor: "#34d399",
                  transform: "rotate(45deg)",
                }}
              />
            </div>
            <span style={{ fontSize: "24px", fontWeight: 700, color: "#34d399" }}>Commitopia</span>
          </div>

          <div
            style={{
              display: "flex",
              fontSize: "52px",
              fontWeight: 800,
              marginTop: "26px",
              lineHeight: 1.1,
              color: "#ffffff",
            }}
          >
            @{displayName}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "24px",
              color: "#94a3b8",
              marginTop: "12px",
            }}
          >
            Your code builds your world.
          </div>
        </div>

        {preview ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <div style={{ display: "flex", gap: "14px" }}>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  backgroundColor: "#0f172a",
                  border: "1px solid #1e293b",
                  borderRadius: "14px",
                  padding: "14px 18px",
                  minWidth: "155px",
                }}
              >
                <span style={{ fontSize: "14px", color: "#94a3b8" }}>CONTRIBUTIONS</span>
                <span
                  style={{ fontSize: "28px", fontWeight: 700, color: "#34d399", marginTop: "4px" }}
                >
                  {preview.stats.totalContributions.toLocaleString()}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  backgroundColor: "#0f172a",
                  border: "1px solid #1e293b",
                  borderRadius: "14px",
                  padding: "14px 18px",
                  minWidth: "140px",
                }}
              >
                <span style={{ fontSize: "14px", color: "#94a3b8" }}>REPOS</span>
                <span
                  style={{ fontSize: "28px", fontWeight: 700, color: "#f8fafc", marginTop: "4px" }}
                >
                  {preview.stats.repoCount}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  backgroundColor: "#0f172a",
                  border: "1px solid #1e293b",
                  borderRadius: "14px",
                  padding: "14px 18px",
                  minWidth: "150px",
                }}
              >
                <span style={{ fontSize: "14px", color: "#94a3b8" }}>BEST STREAK</span>
                <span
                  style={{ fontSize: "28px", fontWeight: 700, color: "#fbbf24", marginTop: "4px" }}
                >
                  {preview.stats.longestStreak}d
                </span>
              </div>
            </div>

            {topLangs.length > 0 && (
              <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                {topLangs.map((lang) => (
                  <div
                    key={lang.name}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      backgroundColor: "#0f172a",
                      border: "1px solid #1e293b",
                      borderRadius: "999px",
                      padding: "6px 14px",
                      fontSize: "16px",
                      color: "#e2e8f0",
                    }}
                  >
                    <div
                      style={{
                        width: "10px",
                        height: "10px",
                        borderRadius: "999px",
                        backgroundColor: lang.color ?? "#6e7681",
                      }}
                    />
                    <span>{lang.name}</span>
                    <span style={{ color: "#94a3b8" }}>{lang.percentage}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              backgroundColor: "#0f172a",
              border: "1px solid #1e293b",
              borderRadius: "14px",
              padding: "18px 22px",
              fontSize: "20px",
              color: "#cbd5e1",
            }}
          >
            Interactive deterministic isometric GitHub world
          </div>
        )}
      </div>

      {/* Right column: isometric island SVG preview */}
      <div
        style={{
          display: "flex",
          width: "460px",
          height: "100%",
          backgroundColor: "#090f1d",
          borderRadius: "24px",
          border: "2px solid #1e293b",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width="460" height="410" viewBox="0 0 460 410">
          {/* Isometric island base */}
          <polygon
            points="230,70 420,185 230,305 40,185"
            fill="#2f7d4d"
            stroke="#4ade80"
            strokeWidth="2"
            strokeOpacity="0.35"
          />
          <polygon points="40,185 230,305 230,325 40,205" fill="#1e472d" />
          <polygon points="230,305 420,185 420,205 230,325" fill="#143320" />
          {buildings.map((b) => {
            const hw = Math.round(b.widthPx / 2);
            const hh = Math.max(5, Math.round(hw * 0.5));
            const topY = b.cy - b.heightPx;
            return (
              <g key={b.id}>
                <polygon
                  points={`${b.cx - hw},${b.cy} ${b.cx},${b.cy + hh} ${b.cx},${topY + hh} ${b.cx - hw},${topY}`}
                  fill={b.color}
                  fillOpacity="0.88"
                />
                <polygon
                  points={`${b.cx},${b.cy + hh} ${b.cx + hw},${b.cy} ${b.cx + hw},${topY} ${b.cx},${topY + hh}`}
                  fill={b.color}
                  fillOpacity="0.62"
                />
                <polygon
                  points={`${b.cx},${topY - hh} ${b.cx + hw},${topY} ${b.cx},${topY + hh} ${b.cx - hw},${topY}`}
                  fill={b.lit ? "#fef08a" : "#e2e8f0"}
                  fillOpacity={b.lit ? "0.75" : "0.45"}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>,
    { ...size },
  );
}
