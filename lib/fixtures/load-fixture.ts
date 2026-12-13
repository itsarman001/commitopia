import emptyUserRaw from "@/tests/fixtures/empty-user.json";
import typicalUserRaw from "@/tests/fixtures/typical-user.json";
import hugeUserRaw from "@/tests/fixtures/huge-user.json";
import type { FixtureName } from "@/lib/github/validation";
import { NormalizedGitHubDataSchema, type NormalizedGitHubData } from "@/lib/world-engine/types";

const FIXTURE_MAP: Record<FixtureName, unknown> = {
  empty: emptyUserRaw,
  typical: typicalUserRaw,
  huge: hugeUserRaw,
};

/** Load and validate a deterministic test fixture for dev-only world previews. */
export function loadFixtureData(name: FixtureName): NormalizedGitHubData {
  return NormalizedGitHubDataSchema.parse(FIXTURE_MAP[name]);
}
