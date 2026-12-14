import { z } from "zod";

const GITHUB_USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;
const GITHUB_PROFILE_URL_PREFIX_REGEX = /^(?:https?:\/\/)?(?:www\.)?github\.com\//i;

/**
 * Normalize user-typed GitHub handles or profile URLs before validation.
 * Strips surrounding whitespace, a leading `@`, and an optional `github.com/` prefix.
 */
export function normalizeUsernameInput(raw: string): string {
  let value = raw.trim();
  if (value.startsWith("@")) {
    value = value.slice(1).trim();
  }
  if (GITHUB_PROFILE_URL_PREFIX_REGEX.test(value)) {
    value = value.replace(GITHUB_PROFILE_URL_PREFIX_REGEX, "").replace(/\/+$/, "");
  }
  return value.trim();
}

/** Zod validator enforcing GitHub's account login rules (1–39 chars, no leading/trailing/double hyphens). */
export const UsernameQuerySchema = z
  .string()
  .trim()
  .min(1, "Username is required")
  .max(39, "Username must be at most 39 characters")
  .regex(GITHUB_USERNAME_REGEX, "Invalid GitHub username format");

/** Decode a route segment without throwing on malformed percent escapes. */
export function safeDecodeRouteSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Allowed dev fixture identifiers for `?fixture=`. */
export const FixtureNameSchema = z.enum(["empty", "typical", "huge"]);
export type FixtureName = z.infer<typeof FixtureNameSchema>;
