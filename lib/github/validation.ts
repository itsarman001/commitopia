import { z } from "zod";

const GITHUB_USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;

/** Zod validator enforcing GitHub's account login rules (1–39 chars, no leading/trailing/double hyphens). */
export const UsernameQuerySchema = z
  .string()
  .trim()
  .min(1, "Username is required")
  .max(39, "Username must be at most 39 characters")
  .regex(GITHUB_USERNAME_REGEX, "Invalid GitHub username format");

/** Allowed dev fixture identifiers for `?fixture=`. */
export const FixtureNameSchema = z.enum(["empty", "typical", "huge"]);
export type FixtureName = z.infer<typeof FixtureNameSchema>;
