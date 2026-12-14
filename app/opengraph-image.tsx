import { ImageResponse } from "next/og";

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
        backgroundColor: "#020617",
        color: "#f8fafc",
        padding: "56px 64px",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
        <div
          style={{
            width: "40px",
            height: "40px",
            borderRadius: "10px",
            backgroundColor: "rgba(16,185,129,0.2)",
            border: "2px solid #34d399",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: "13px",
              height: "13px",
              backgroundColor: "#34d399",
              transform: "rotate(45deg)",
            }}
          />
        </div>
        <span style={{ fontSize: "28px", fontWeight: 700, color: "#34d399" }}>Commitopia</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <div style={{ fontSize: "64px", fontWeight: 800, lineHeight: 1.08, color: "#ffffff" }}>
          Your code builds your world.
        </div>
        <div style={{ fontSize: "28px", color: "#94a3b8", maxWidth: "880px" }}>
          Turn any public GitHub username into a unique, deterministic, interactive isometric world.
        </div>
      </div>

      <div style={{ display: "flex", gap: "16px", fontSize: "18px", color: "#cbd5e1" }}>
        <div
          style={{
            display: "flex",
            backgroundColor: "#0f172a",
            border: "1px solid #1e293b",
            borderRadius: "999px",
            padding: "10px 20px",
          }}
        >
          Repositories → Buildings
        </div>
        <div
          style={{
            display: "flex",
            backgroundColor: "#0f172a",
            border: "1px solid #1e293b",
            borderRadius: "999px",
            padding: "10px 20px",
          }}
        >
          Streaks → Forests
        </div>
        <div
          style={{
            display: "flex",
            backgroundColor: "#0f172a",
            border: "1px solid #1e293b",
            borderRadius: "999px",
            padding: "10px 20px",
          }}
        >
          Stars → Landmarks
        </div>
      </div>
    </div>,
    { ...size },
  );
}
