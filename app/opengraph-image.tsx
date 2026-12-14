import { ImageResponse } from "next/og";
import { OG_FONTS } from "@/lib/render/og-fonts";
import {
  WORLD_INK,
  WORLD_INK_SOFT,
  WORLD_LINE,
  WORLD_MOSS,
  WORLD_MUTED,
  WORLD_PAPER,
  WORLD_PAPER_RAISED,
} from "@/lib/render/theme";

export const alt = "Commitopia — Your code builds your world";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

/** Static Open Graph image for the Commitopia landing page. */
export default function HomeOpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: WORLD_PAPER,
        color: WORLD_INK,
        padding: "58px 68px",
        fontFamily: "Karla, sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "42px",
              height: "42px",
              borderRadius: "12px",
              backgroundColor: WORLD_PAPER_RAISED,
              border: `1px solid ${WORLD_LINE}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: "14px",
                height: "14px",
                backgroundColor: WORLD_MOSS,
                transform: "rotate(45deg)",
              }}
            />
          </div>
          <span style={{ fontFamily: "Young Serif", fontSize: "30px", color: WORLD_INK }}>
            Commitopia
          </span>
        </div>
        <span style={{ fontSize: "18px", color: WORLD_MUTED }}>
          No login. No database. Public GitHub data.
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
        <div
          style={{
            fontFamily: "Young Serif",
            fontSize: "76px",
            lineHeight: 1.06,
            letterSpacing: "-0.02em",
            color: WORLD_INK,
            maxWidth: "900px",
          }}
        >
          Your code builds your world.
        </div>
        <div
          style={{
            fontSize: "26px",
            lineHeight: 1.45,
            color: WORLD_INK_SOFT,
            maxWidth: "780px",
          }}
        >
          Turn any public GitHub username into a unique, deterministic, interactive isometric
          island.
        </div>
      </div>

      <div
        style={{
          display: "flex",
          gap: "36px",
          borderTop: `1px solid ${WORLD_LINE}`,
          paddingTop: "24px",
          fontSize: "19px",
          color: WORLD_INK_SOFT,
        }}
      >
        <span>Repositories become buildings</span>
        <span>Streaks become forests</span>
        <span>Stars become landmarks</span>
      </div>
    </div>,
    { ...size, fonts: OG_FONTS },
  );
}
