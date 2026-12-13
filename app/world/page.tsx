import { Suspense } from "react";
import { WorldViewer } from "@/components/world/WorldViewer";

function WorldPageFallback() {
  return (
    <div className="flex h-dvh w-full items-center justify-center bg-slate-950 text-sm text-slate-400">
      Loading Commitopia world viewer...
    </div>
  );
}

/** World viewer route reading `?username=` (and `?fixture=` in development). */
export default function WorldPage() {
  return (
    <Suspense fallback={<WorldPageFallback />}>
      <WorldViewer />
    </Suspense>
  );
}
