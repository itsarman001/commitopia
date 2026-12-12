import type {
  CommunityStructureConfig,
  CommunityStructureKind,
  LandmarkConfig,
  LandmarkKind,
  NormalizedGitHubData,
} from "./types";

interface LandmarkTier {
  thresholdStars: number;
  kind: LandmarkKind;
  label: string;
  width: number;
  height: number;
}

interface CommunityTier {
  thresholdForks: number;
  kind: CommunityStructureKind;
  label: string;
  width: number;
  height: number;
}

/** Cumulative repository star thresholds unlocking special world landmarks. */
export const LANDMARK_TIERS: readonly LandmarkTier[] = [
  {
    thresholdStars: 10,
    kind: "starlight-fountain",
    label: "Starlight Fountain",
    width: 2,
    height: 2,
  },
  {
    thresholdStars: 100,
    kind: "stellar-observatory",
    label: "Stellar Observatory",
    width: 3,
    height: 3,
  },
  {
    thresholdStars: 500,
    kind: "monument-spire",
    label: "Monument Spire",
    width: 3,
    height: 3,
  },
  {
    thresholdStars: 2000,
    kind: "grand-citadel",
    label: "Grand Citadel",
    width: 4,
    height: 4,
  },
];

/** Cumulative repository fork thresholds unlocking community structures. */
export const COMMUNITY_TIERS: readonly CommunityTier[] = [
  {
    thresholdForks: 5,
    kind: "town-plaza",
    label: "Town Plaza",
    width: 3,
    height: 2,
  },
  {
    thresholdForks: 25,
    kind: "market-stall",
    label: "Market Stall",
    width: 2,
    height: 2,
  },
  {
    thresholdForks: 100,
    kind: "guild-hall",
    label: "Guild Hall",
    width: 3,
    height: 3,
  },
  {
    thresholdForks: 500,
    kind: "grand-amphitheater",
    label: "Grand Amphitheater",
    width: 4,
    height: 3,
  },
];

/** Unplaced landmark blueprint awaiting coordinates from layout. */
export type LandmarkBlueprint = Omit<LandmarkConfig, "x" | "y">;

/** Unplaced community structure blueprint awaiting coordinates from layout. */
export type CommunityStructureBlueprint = Omit<CommunityStructureConfig, "x" | "y">;

/** Compute unlocked landmark blueprints from cumulative stars across repositories. */
export function createLandmarkBlueprints(data: NormalizedGitHubData): LandmarkBlueprint[] {
  const totalStars = data.repos.reduce((sum, repo) => sum + repo.stars, 0);

  return LANDMARK_TIERS.filter((tier) => totalStars >= tier.thresholdStars).map((tier) => ({
    id: `landmark-${tier.kind}`,
    kind: tier.kind,
    label: tier.label,
    width: tier.width,
    height: tier.height,
    thresholdStars: tier.thresholdStars,
  }));
}

/** Compute unlocked community structure blueprints from cumulative repository forks. */
export function createCommunityStructureBlueprints(
  data: NormalizedGitHubData,
): CommunityStructureBlueprint[] {
  const totalForks = data.repos.reduce((sum, repo) => sum + repo.forks, 0);

  return COMMUNITY_TIERS.filter((tier) => totalForks >= tier.thresholdForks).map((tier) => ({
    id: `community-${tier.kind}`,
    kind: tier.kind,
    label: tier.label,
    width: tier.width,
    height: tier.height,
    thresholdForks: tier.thresholdForks,
  }));
}
