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

/** Accessible GitHub username form with normalization, Zod validation, example usernames, and loading state. */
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
      router.push(`/world/${encodeURIComponent(username)}`);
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
        <label htmlFor={inputId} className="sr-only">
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
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted ${
                isHero ? "left-4 text-sm" : "left-3 text-xs"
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
                  ? `w-full rounded-full border bg-paper-raised py-3 pr-5 pl-9 text-sm text-ink placeholder:text-muted focus-visible:border-moss focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss/40 ${
                      error ? "border-danger" : "border-line hover:border-line-strong"
                    }`
                  : `w-36 rounded-full border bg-paper-raised py-1 pr-3 pl-6 text-xs text-ink placeholder:text-muted focus-visible:border-moss focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss/40 sm:w-44 ${
                      error ? "border-danger" : "border-line hover:border-line-strong"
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
                ? "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-semibold text-paper transition hover:bg-moss-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss disabled:cursor-wait disabled:opacity-70"
                : "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper transition hover:bg-moss-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss disabled:cursor-wait disabled:opacity-70"
            }
          >
            {isLoading && (
              <span
                aria-hidden="true"
                className={`animate-spin rounded-full border-2 border-paper border-t-transparent motion-reduce:animate-none ${
                  isHero ? "h-4 w-4" : "h-3 w-3"
                }`}
              />
            )}
            <span>
              {isLoading ? (isHero ? "Building world…" : "Go…") : isHero ? "Build world" : "Go"}
            </span>
          </button>
        </div>

        {error && (
          <p
            id={errorId}
            role="alert"
            className={
              isHero
                ? "mt-2 text-left text-xs text-danger"
                : "mt-1 text-left text-[11px] text-danger"
            }
          >
            {error}
          </p>
        )}

        {isHero && (
          <p id={hintId} className="mt-2.5 text-left text-xs text-muted">
            Letters, numbers, and single hyphens. Up to 39 characters.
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
          className="mt-4 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-left text-xs text-muted"
        >
          <span>Try</span>
          {EXAMPLE_USERNAMES.map((example, index) => {
            const active = isLoading && pendingTarget === example;
            const isLast = index === EXAMPLE_USERNAMES.length - 1;
            const isPenultimate = index === EXAMPLE_USERNAMES.length - 2;
            return (
              <span key={example} className="inline-flex items-baseline">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleExampleClick(example)}
                  className="rounded-sm p-0 underline decoration-line-strong underline-offset-4 transition hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss disabled:cursor-wait disabled:opacity-60"
                >
                  {active ? `@${example}…` : `@${example}`}
                </button>
                <span aria-hidden="true">{isLast ? "" : isPenultimate ? " or" : ","}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
