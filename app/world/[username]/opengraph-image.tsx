import { ImageResponse } from "next/og";
import { createGitHubClient } from "@/lib/github/client";
import { fetchNormalizedGitHubData } from "@/lib/github/fetch-user";
import { UsernameQuerySchema, safeDecodeRouteSegment } from "@/lib/github/validation";
import { OG_FONTS } from "@/lib/render/og-fonts";
import { buildOgBuildingPreviews, type OgBuildingPreview } from "@/lib/render/og-preview";
import {
  WORLD_BLOOM,
  WORLD_CLAY,
  WORLD_INK,
  WORLD_INK_SOFT,
  WORLD_LINE,
  WORLD_MOSS,
  WORLD_MOSS_DARK,
  WORLD_MUTED,
  WORLD_PAPER,
  WORLD_PAPER_RAISED,
} from "@/lib/render/theme";
import { extractWorldStats, generate } from "@/lib/world-engine/generator";
import type { WorldStats } from "@/lib/world-engine/types";

export const alt = "Commitopia isometric GitHub world preview";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const FALLBACK_BUILDINGS: OgBuildingPreview[] = [
  { id: "f1", cx: 240, cy: 178, widthPx: 34, heightPx: 38, color: "#3178c6", lit: true, depth: 1 },
  { id: "f2", cx: 180, cy: 220, widthPx: 28, heightPx: 28, color: "#f7df1e", lit: true, depth: 2 },
  { id: "f3", cx: 295, cy: 220, widthPx: 32, heightPx: 34, color: "#dea584", lit: false, depth: 3 },
  { id: "f4", cx: 240, cy: 262, widthPx: 42, heightPx: 50, color: "#00add8", lit: true, depth: 4 },
  { id: "f5", cx: 150, cy: 276, widthPx: 24, heightPx: 22, color: "#3572a5", lit: true, depth: 5 },
  { id: "f6", cx: 330, cy: 280, widthPx: 28, heightPx: 30, color: "#f34b7d", lit: false, depth: 6 },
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
    const buildings = buildOgBuildingPreviews(world, 480, 430);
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
        gap: "44px",
        backgroundColor: WORLD_PAPER,
        color: WORLD_INK,
        padding: "52px 58px",
        fontFamily: "Karla, sans-serif",
      }}
    >
      {/* Left: identity, stats, languages */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "560px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                backgroundColor: WORLD_PAPER_RAISED,
                border: `1px solid ${WORLD_LINE}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  width: "12px",
                  height: "12px",
                  backgroundColor: WORLD_MOSS,
                  transform: "rotate(45deg)",
                }}
              />
            </div>
            <span style={{ fontFamily: "Young Serif", fontSize: "27px", color: WORLD_INK }}>
              Commitopia
            </span>
          </div>

          <div
            style={{
              display: "flex",
              fontFamily: "Young Serif",
              fontSize: "64px",
              lineHeight: 1.08,
              marginTop: "28px",
              color: WORLD_INK,
              maxWidth: "560px",
              overflow: "hidden",
            }}
          >
            @{displayName}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "22px",
              lineHeight: 1.4,
              color: WORLD_INK_SOFT,
              marginTop: "12px",
              maxWidth: "480px",
            }}
          >
            A world grown from public GitHub activity.
          </div>
        </div>

        {preview ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            <div
              style={{
                display: "flex",
                gap: "46px",
                borderTop: `1px solid ${WORLD_LINE}`,
                paddingTop: "18px",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "15px", color: WORLD_MUTED }}>Contributions</span>
                <span
                  style={{
                    fontFamily: "Young Serif",
                    fontSize: "34px",
                    color: WORLD_MOSS_DARK,
                    marginTop: "2px",
                  }}
                >
                  {preview.stats.totalContributions.toLocaleString()}
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "15px", color: WORLD_MUTED }}>Repositories</span>
                <span
                  style={{
                    fontFamily: "Young Serif",
                    fontSize: "34px",
                    color: WORLD_INK,
                    marginTop: "2px",
                  }}
                >
                  {preview.stats.repoCount}
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "15px", color: WORLD_MUTED }}>Best streak</span>
                <span
                  style={{
                    fontFamily: "Young Serif",
                    fontSize: "34px",
                    color: WORLD_CLAY,
                    marginTop: "2px",
                  }}
                >
                  {preview.stats.longestStreak}d
                </span>
              </div>
            </div>

            {topLangs.length > 0 && (
              <div style={{ display: "flex", gap: "20px", flexWrap: "wrap" }}>
                {topLangs.map((lang) => (
                  <div
                    key={lang.name}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "7px",
                      fontSize: "16px",
                      color: WORLD_INK_SOFT,
                    }}
                  >
                    <div
                      style={{
                        width: "9px",
                        height: "9px",
                        borderRadius: "999px",
                        backgroundColor: lang.color ?? WORLD_MUTED,
                      }}
                    />
                    <span>{lang.name}</span>
                    <span style={{ color: WORLD_MUTED }}>{lang.percentage}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              borderTop: `1px solid ${WORLD_LINE}`,
              paddingTop: "18px",
              fontSize: "19px",
              color: WORLD_INK_SOFT,
            }}
          >
            Interactive, deterministic, isometric GitHub world.
          </div>
        )}
      </div>

      {/* Right: isometric island preview */}
      <div
        style={{
          display: "flex",
          width: "480px",
          height: "100%",
          backgroundColor: WORLD_PAPER_RAISED,
          borderRadius: "28px",
          border: `1px solid ${WORLD_LINE}`,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
        }}
      >
        <svg width="480" height="430" viewBox="0 0 480 430">
          <polygon
            points="240,78 438,198 240,322 42,198"
            fill="#7d9a6b"
            stroke={WORLD_MOSS}
            strokeWidth="2"
            strokeOpacity="0.35"
          />
          <polygon points="42,198 240,322 240,344 42,220" fill={WORLD_CLAY} />
          <polygon points="240,322 438,198 438,220 240,344" fill="#8a5b3c" />
          {buildings.map((b) => {
            const hw = Math.round(b.widthPx / 2);
            const hh = Math.max(5, Math.round(hw * 0.5));
            const topY = b.cy - b.heightPx;
            return (
              <g key={b.id}>
                <polygon
                  points={`${b.cx - hw},${b.cy} ${b.cx},${b.cy + hh} ${b.cx},${topY + hh} ${b.cx - hw},${topY}`}
                  fill={b.color}
                  fillOpacity="0.9"
                />
                <polygon
                  points={`${b.cx},${b.cy + hh} ${b.cx + hw},${b.cy} ${b.cx + hw},${topY} ${b.cx},${topY + hh}`}
                  fill={b.color}
                  fillOpacity="0.64"
                />
                <polygon
                  points={`${b.cx},${topY - hh} ${b.cx + hw},${topY} ${b.cx},${topY + hh} ${b.cx - hw},${topY}`}
                  fill={b.lit ? WORLD_BLOOM : "#efe9dc"}
                  fillOpacity={b.lit ? "0.8" : "0.9"}
                />
              </g>
            );
          })}
        </svg>
        <span style={{ fontSize: "15px", color: WORLD_MUTED, marginTop: "-6px" }}>
          A sample Commitopia island
        </span>
      </div>
    </div>,
    { ...size, fonts: OG_FONTS },
  );
}
