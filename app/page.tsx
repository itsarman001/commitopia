import Link from "next/link";
import { UsernameForm } from "@/components/landing/UsernameForm";

const IS_DEV = process.env.NODE_ENV !== "production";

const WORLD_MAPPINGS = [
  {
    title: "Repositories → Buildings",
    detail: "Your top public repos become houses and towers sized by disk usage and activity.",
    accent: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    badge: "Repos",
  },
  {
    title: "Languages → Architecture",
    detail: "TypeScript, Python, Rust, Go, and more shape each building's palette and style.",
    accent: "border-sky-500/30 bg-sky-500/10 text-sky-300",
    badge: "Styles",
  },
  {
    title: "Streaks → Forests & Flora",
    detail:
      "Longer contribution streaks grow denser trees; active days bloom flowers across the land.",
    accent: "border-lime-500/30 bg-lime-500/10 text-lime-300",
    badge: "Nature",
  },
  {
    title: "Stars & Forks → Landmarks",
    detail: "Star milestones unlock monuments and citadels; forks gather plazas and guild halls.",
    accent: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    badge: "Milestones",
  },
] as const;

/** Commitopia landing page with username input, example worlds, and mapping overview. */
export default function Home() {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-slate-950 text-slate-100">
      {/* Subtle atmospheric isometric glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.14),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(56,189,248,0.1),transparent_50%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20 [background-image:linear-gradient(to_right,rgba(148,163,184,0.15)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.15)_1px,transparent_1px)] [background-size:48px_48px]"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-base font-semibold tracking-tight text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-sm text-emerald-300"
          >
            ◆
          </span>
          <span>Commitopia</span>
        </Link>

        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span className="hidden rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1 sm:inline-block">
            Stateless · No login
          </span>
          <a
            href="https://github.com/itsarman001/commitopia"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-slate-200 transition hover:border-slate-700 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            GitHub ↗
          </a>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-5 py-10 sm:px-8 sm:py-14">
        <section className="max-w-2xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            Deterministic Isometric GitHub Worlds
          </p>

          <h1 className="mt-5 text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Your code builds your world.
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
            Enter any public GitHub username to generate an interactive isometric town—same
            developer, same world, every time.
          </p>

          <div className="mt-8 rounded-2xl border border-slate-800/90 bg-slate-900/65 p-5 shadow-2xl backdrop-blur-md sm:p-6">
            <UsernameForm variant="hero" showExamples />

            {IS_DEV && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                <span>Dev fixtures:</span>
                {(["empty", "typical", "huge"] as const).map((fixture) => (
                  <Link
                    key={fixture}
                    href={`/world?fixture=${fixture}`}
                    className="rounded-md border border-slate-800 bg-slate-950/70 px-2 py-0.5 font-mono text-[11px] text-slate-300 transition hover:border-slate-700 hover:text-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
                  >
                    {fixture}
                  </Link>
                ))}
              </div>
            )}

            <p className="mt-4 text-xs leading-relaxed text-slate-400">
              Uses public GitHub profile data only. Private contributions appear only if{" "}
              <span className="text-slate-300">Include private contributions on my profile</span> is
              enabled in your GitHub settings.
            </p>
          </div>
        </section>

        <section aria-labelledby="mapping-heading" className="mt-12 sm:mt-14">
          <h2
            id="mapping-heading"
            className="text-xs font-semibold tracking-wider text-slate-400 uppercase"
          >
            How your GitHub shapes the island
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {WORLD_MAPPINGS.map((item) => (
              <article
                key={item.title}
                className="rounded-2xl border border-slate-800/80 bg-slate-900/55 p-4 backdrop-blur-sm"
              >
                <span
                  className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${item.accent}`}
                >
                  {item.badge}
                </span>
                <h3 className="mt-2.5 text-sm font-semibold text-white">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{item.detail}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="relative z-10 mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 border-t border-slate-900 px-5 py-4 text-xs text-slate-500 sm:px-8">
        <span>No database · No accounts · Deterministic seed per profile</span>
        <span>
          Inspired by{" "}
          <a
            href="https://gg.sumukh.art/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-400 underline decoration-slate-700 underline-offset-2 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            Git Garden
          </a>
        </span>
      </footer>
    </div>
  );
}
