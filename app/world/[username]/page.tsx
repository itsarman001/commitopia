import type { Metadata } from "next";
import { Suspense } from "react";
import { WorldViewer } from "@/components/world/WorldViewer";
import { UsernameQuerySchema, safeDecodeRouteSegment } from "@/lib/github/validation";

type RouteProps = {
  params: Promise<{ username: string }>;
};

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { username } = await params;
  const decoded = safeDecodeRouteSegment(username).trim();
  const parsed = UsernameQuerySchema.safeParse(decoded);
  const label = parsed.success ? `@${parsed.data}` : `@${decoded || "developer"}`;

  return {
    title: label,
    description: `Explore ${label}'s deterministic isometric Commitopia world built from GitHub activity.`,
    openGraph: {
      title: `${label} — Commitopia`,
      description: `Explore ${label}'s deterministic isometric Commitopia world built from GitHub activity.`,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${label} — Commitopia`,
      description: `Explore ${label}'s deterministic isometric Commitopia world built from GitHub activity.`,
    },
  };
}

function WorldPageFallback() {
  return (
    <div className="flex h-dvh w-full items-center justify-center bg-slate-950 text-sm text-slate-400">
      Loading Commitopia world viewer...
    </div>
  );
}

async function ResolvedWorldViewer({ params }: RouteProps) {
  const { username } = await params;
  return <WorldViewer routeUsername={safeDecodeRouteSegment(username)} />;
}

/** Shareable world route `/world/[username]` wrapped in Suspense for Cache Components compatibility. */
export default function UserWorldPage({ params }: RouteProps) {
  return (
    <Suspense fallback={<WorldPageFallback />}>
      <ResolvedWorldViewer params={params} />
    </Suspense>
  );
}
