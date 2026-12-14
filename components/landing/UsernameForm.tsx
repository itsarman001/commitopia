"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { normalizeUsernameInput, UsernameQuerySchema } from "@/lib/github/validation";

export const EXAMPLE_USERNAMES = ["octocat", "torvalds", "gaearon", "sindresorhus"] as const;

interface UsernameFormProps {
  initialUsername?: string;
  variant?: "hero" | "compact";
  showExamples?: boolean;
  onNavigateStart?: (username: string) => void;
}

/** Accessible GitHub username form with normalization, Zod validation, example chips, and loading state. */
export function UsernameForm({
  initialUsername = "",
  variant = "hero",
  showExamples = variant === "hero",
  onNavigateStart,
}: UsernameFormProps) {
  const router = useRouter();
  const inputId = useId();
  const errorId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [value, setValue] = useState(initialUsername);
  const [error, setError] = useState<string | null>(null);
  const [pendingTarget, setPendingTarget] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isHero = variant === "hero";
  const isLoading = isPending && pendingTarget !== null;

  const navigateToWorld = (username: string) => {
    setError(null);
    setPendingTarget(username);
    onNavigateStart?.(username);
    startTransition(() => {
      router.push(`/world?username=${encodeURIComponent(username)}`);
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = normalizeUsernameInput(value);
    const parsed = UsernameQuerySchema.safeParse(normalized);

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid GitHub username.");
      inputRef.current?.focus();
      return;
    }

    setValue(parsed.data);
    navigateToWorld(parsed.data);
  };

  const handleExampleClick = (example: string) => {
    setValue(example);
    navigateToWorld(example);
  };

  const describedBy = [error ? errorId : null, isHero ? hintId : null].filter(Boolean).join(" ");

  return (
    <div className={isHero ? "w-full max-w-xl" : "w-full sm:w-auto"}>
      <form onSubmit={handleSubmit} noValidate className="w-full">
        <label
          htmlFor={inputId}
          className={
            isHero
              ? "mb-2 block text-left text-xs font-medium tracking-wide text-slate-300 uppercase"
              : "sr-only"
          }
        >
          GitHub username
        </label>

        <div
          className={
            isHero
              ? "flex flex-col gap-2.5 sm:flex-row sm:items-stretch"
              : "flex items-center gap-1.5"
          }
        >
          <div className="relative flex-1">
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 font-mono text-slate-500 ${
                isHero ? "left-3.5 text-sm" : "left-2.5 text-xs"
              }`}
            >
              @
            </span>
            <input
              ref={inputRef}
              id={inputId}
              name="username"
              type="text"
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                if (error) setError(null);
              }}
              placeholder={isHero ? "octocat or github.com/octocat" : "Switch user…"}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy || undefined}
              className={
                isHero
                  ? `w-full rounded-xl border bg-slate-900/90 py-3 pr-4 pl-8 font-mono text-sm text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                      error ? "border-rose-500/80" : "border-slate-700/90 hover:border-slate-600"
                    }`
                  : `w-36 rounded-lg border bg-slate-900 py-1 pr-2.5 pl-6 font-mono text-xs text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 sm:w-44 ${
                      error ? "border-rose-500/80" : "border-slate-700 hover:border-slate-600"
                    }`
              }
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            aria-busy={isLoading}
            className={
              isHero
                ? "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 disabled:cursor-wait disabled:opacity-75"
                : "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 disabled:cursor-wait disabled:opacity-75"
            }
          >
            {isLoading && (
              <span
                aria-hidden="true"
                className={`animate-spin rounded-full border-2 border-slate-950 border-t-transparent motion-reduce:animate-none ${
                  isHero ? "h-4 w-4" : "h-3 w-3"
                }`}
              />
            )}
            <span>
              {isLoading ? (isHero ? "Building world…" : "Go…") : isHero ? "Explore world" : "Go"}
            </span>
          </button>
        </div>

        {error && (
          <p
            id={errorId}
            role="alert"
            className={
              isHero
                ? "mt-2 text-left text-xs text-rose-300"
                : "mt-1 text-left text-[11px] text-rose-300"
            }
          >
            {error}
          </p>
        )}

        {isHero && (
          <p id={hintId} className="mt-2 text-left text-xs text-slate-400">
            1–39 characters · letters, numbers, or single hyphens.
          </p>
        )}
      </form>

      {isLoading && (
        <p role="status" aria-live="polite" className="sr-only">
          Loading Commitopia world for @{pendingTarget}
        </p>
      )}

      {showExamples && (
        <div
          role="group"
          aria-label="Example GitHub usernames"
          className="mt-4 flex flex-wrap items-center gap-2 text-xs"
        >
          <span className="text-slate-400">Try an example:</span>
          {EXAMPLE_USERNAMES.map((example) => {
            const active = isLoading && pendingTarget === example;
            return (
              <button
                key={example}
                type="button"
                disabled={isLoading}
                onClick={() => handleExampleClick(example)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1 font-mono text-xs text-slate-200 transition hover:border-emerald-500/50 hover:bg-slate-800 hover:text-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-wait disabled:opacity-60"
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 animate-spin rounded-full border border-emerald-300 border-t-transparent motion-reduce:animate-none"
                  />
                )}
                @{example}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
