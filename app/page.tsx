import Image from "next/image";
import Link from "next/link";
import { UsernameForm } from "@/components/landing/UsernameForm";

const IS_DEV = process.env.NODE_ENV !== "production";

const WORLD_MAPPINGS = [
  {
    title: "Repositories become buildings",
    detail:
      "Each public repo raises a building. Activity, stars, and disk usage set its size; recent pushes light the windows.",
  },
  {
    title: "Languages become architecture",
    detail:
      "The primary language chooses the style and palette, from TypeScript glass towers to Rust foundries and Python observatories.",
  },
  {
    title: "Streaks become forests",
    detail:
      "Long contribution streaks grow taller, denser trees. Active days scatter flowers, bushes, and grass across the land.",
  },
  {
    title: "Stars and forks become landmarks",
    detail:
      "Star milestones raise fountains, observatories, and citadels. Forks gather plazas, markets, and guild halls.",
  },
] as const;

/** Commitopia landing page: an editorial cover for the generated world. */
export default function Home() {
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-5 sm:px-10 sm:py-6">
        <Link
          href="/"
          className="inline-flex items-baseline gap-2.5 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-moss"
        >
          <span className="font-serif text-2xl tracking-tight text-ink sm:text-[1.7rem]">
            Commitopia
          </span>
          <span className="hidden text-xs text-muted italic sm:inline">
            a world from your commits
          </span>
        </Link>

        <nav className="flex items-center gap-5 text-sm text-ink-soft sm:gap-7">
          <a
            href="#how-it-works"
            className="rounded-sm transition hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-moss"
          >
            How it works
          </a>
          <a
            href="https://github.com/itsarman001/commitopia"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-sm transition hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-moss"
          >
            GitHub
          </a>
        </nav>
      </header>

      <main>
        <section className="mx-auto flex w-full max-w-4xl flex-col items-center px-6 pt-6 text-center sm:pt-8">
          <h1 className="max-w-2xl font-serif text-4xl leading-[1.08] tracking-[-0.02em] text-balance text-ink sm:text-[3.5rem]">
            Your code builds your world.
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-pretty text-ink-soft">
            Enter a public GitHub username and watch a year of commits become an island you can
            explore, download, and share.
          </p>

          <div className="mt-6 flex w-full justify-center">
            <UsernameForm variant="hero" showExamples />
          </div>

          {IS_DEV && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted">
              <span>Preview with sample data:</span>
              {(["empty", "typical", "huge"] as const).map((fixture) => (
                <Link
                  key={fixture}
                  href={`/world?fixture=${fixture}`}
                  className="rounded-sm underline decoration-line-strong underline-offset-4 transition hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss"
                >
                  {fixture}
                </Link>
              ))}
            </div>
          )}
        </section>

        <section
          aria-label="Sample Commitopia world"
          className="mx-auto w-full max-w-5xl px-4 pt-6 sm:px-8 sm:pt-8"
        >
          <div className="relative mx-auto aspect-[1600/835] w-full">
            <Image
              src="/sample-world-island.png"
              alt="A sample isometric Commitopia island with buildings, paths, trees, and water on a paper background."
              fill
              priority
              sizes="(min-width: 1024px) 1024px, 100vw"
              className="object-contain"
            />
          </div>
          <div className="mt-4 text-center">
            <p className="font-serif text-xl text-ink">@octocat</p>
            <p className="mt-1 text-sm text-muted">640 contributions this year</p>
          </div>
        </section>

        <section
          id="how-it-works"
          aria-labelledby="how-it-works-heading"
          className="mx-auto w-full max-w-4xl px-6 pt-24 pb-20 sm:px-10 sm:pt-32"
        >
          <h2
            id="how-it-works-heading"
            className="max-w-xl font-serif text-3xl leading-tight tracking-tight text-ink sm:text-4xl"
          >
            How a profile becomes a place
          </h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-soft">
            Every world is generated from public GitHub data. Nothing is stored, and the same
            profile always produces the same island.
          </p>

          <dl className="mt-10 border-t border-line">
            {WORLD_MAPPINGS.map((item) => (
              <div
                key={item.title}
                className="grid gap-1 border-b border-line py-6 sm:grid-cols-[16rem_1fr] sm:gap-8"
              >
                <dt className="font-serif text-lg text-ink">{item.title}</dt>
                <dd className="max-w-xl text-sm leading-relaxed text-ink-soft">{item.detail}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-baseline justify-between gap-3 px-6 py-7 text-xs text-muted sm:px-10">
          <span>No accounts. No database. Public GitHub data only.</span>
          <span>
            Inspired by{" "}
            <a
              href="https://gg.sumukh.art/"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-sm underline decoration-line-strong underline-offset-4 transition hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss"
            >
              Git Garden
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
