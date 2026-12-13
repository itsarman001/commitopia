import { z } from "zod";

/** Daily contribution count entry from the GitHub contribution calendar. */
export const ContributionDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  count: z.number().int().nonnegative(),
});

export type ContributionDay = z.infer<typeof ContributionDaySchema>;

/** Language breakdown entry on a single repository. */
export const RepoLanguageSchema = z.object({
  name: z.string().min(1),
  color: z.string().nullable(),
  sizeBytes: z.number().int().nonnegative(),
});

export type RepoLanguage = z.infer<typeof RepoLanguageSchema>;

/** Normalized public repository summary used by the world engine and UI. */
export const NormalizedRepoSchema = z.object({
  name: z.string().min(1),
  description: z.string().nullable(),
  url: z.url(),
  primaryLanguage: z.string().nullable(),
  languages: z.array(RepoLanguageSchema),
  stars: z.number().int().nonnegative(),
  forks: z.number().int().nonnegative(),
  sizeKb: z.number().int().nonnegative(),
  pushedAt: z.string(),
  isFork: z.boolean(),
  isArchived: z.boolean(),
});

export type NormalizedRepo = z.infer<typeof NormalizedRepoSchema>;

/** Aggregated language usage across a developer's repositories. */
export const TopLanguageSchema = z.object({
  name: z.string().min(1),
  color: z.string().nullable(),
  bytes: z.number().int().nonnegative(),
  repoCount: z.number().int().nonnegative(),
  percentage: z.number().min(0).max(100),
});

export type TopLanguage = z.infer<typeof TopLanguageSchema>;

/** Canonical GitHub profile snapshot consumed by the deterministic world engine. */
export const NormalizedGitHubDataSchema = z.object({
  username: z.string().min(1),
  avatarUrl: z.string(),
  totalContributions: z.number().int().nonnegative(),
  activeDays: z.number().int().nonnegative(),
  longestStreak: z.number().int().nonnegative(),
  currentStreak: z.number().int().nonnegative(),
  contributionDays: z.array(ContributionDaySchema),
  repos: z.array(NormalizedRepoSchema),
  topLanguages: z.array(TopLanguageSchema),
});

export type NormalizedGitHubData = z.infer<typeof NormalizedGitHubDataSchema>;

/** Ground surface types available for isometric terrain tiles. */
export const TerrainTypeSchema = z.enum(["grass", "water", "hill", "path"]);
export type TerrainType = z.infer<typeof TerrainTypeSchema>;

/** Single grid tile in the generated Commitopia world. */
export const TileConfigSchema = z.object({
  id: z.string().min(1),
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  terrain: TerrainTypeSchema,
  elevation: z.number().int().min(0).max(3),
  variant: z.number().int().min(0).max(3),
});

export type TileConfig = z.infer<typeof TileConfigSchema>;

/** Architectural styles mapped from repository programming languages. */
export const BuildingStyleSchema = z.enum([
  "glass-tower",
  "neon-studio",
  "observatory-lab",
  "iron-foundry",
  "brick-workshop",
  "stone-keep",
  "steel-monolith",
  "timber-lodge",
  "timber-spire",
  "artisan-villa",
  "coastal-pavilion",
  "cottage",
]);

export type BuildingStyle = z.infer<typeof BuildingStyleSchema>;

/** Footprint size tiers derived from repository size and activity. */
export const BuildingFootprintSchema = z.enum(["small", "medium", "large"]);
export type BuildingFootprint = z.infer<typeof BuildingFootprintSchema>;

/** Placed building representing one GitHub repository. */
export const BuildingConfigSchema = z.object({
  id: z.string().min(1),
  repoName: z.string().min(1),
  url: z.url(),
  description: z.string().nullable(),
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  footprint: BuildingFootprintSchema,
  floors: z.number().int().min(1).max(6),
  style: BuildingStyleSchema,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  primaryLanguage: z.string().nullable(),
  lit: z.boolean(),
  stars: z.number().int().nonnegative(),
  forks: z.number().int().nonnegative(),
  pushedAt: z.string(),
  isArchived: z.boolean(),
  isFork: z.boolean(),
});

export type BuildingConfig = z.infer<typeof BuildingConfigSchema>;

/** Natural flora elements driven by contribution streaks and active days. */
export const VegetationKindSchema = z.enum(["tree", "flower", "bush", "grass_tuft"]);
export type VegetationKind = z.infer<typeof VegetationKindSchema>;

/** Single vegetation prop placed on an unoccupied land tile. */
export const VegetationConfigSchema = z.object({
  id: z.string().min(1),
  kind: VegetationKindSchema,
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  height: z.number().int().min(1).max(4),
  variant: z.number().int().min(0).max(3),
});

export type VegetationConfig = z.infer<typeof VegetationConfigSchema>;

/** Special landmark types unlocked by cumulative repository stars. */
export const LandmarkKindSchema = z.enum([
  "starlight-fountain",
  "stellar-observatory",
  "monument-spire",
  "grand-citadel",
]);

export type LandmarkKind = z.infer<typeof LandmarkKindSchema>;

/** Special monument spawned when star thresholds are reached. */
export const LandmarkConfigSchema = z.object({
  id: z.string().min(1),
  kind: LandmarkKindSchema,
  label: z.string().min(1),
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  thresholdStars: z.number().int().nonnegative(),
});

export type LandmarkConfig = z.infer<typeof LandmarkConfigSchema>;

/** Community structure types unlocked by cumulative repository forks. */
export const CommunityStructureKindSchema = z.enum([
  "town-plaza",
  "market-stall",
  "guild-hall",
  "grand-amphitheater",
]);

export type CommunityStructureKind = z.infer<typeof CommunityStructureKindSchema>;

/** Shared community structure spawned when fork thresholds are reached. */
export const CommunityStructureConfigSchema = z.object({
  id: z.string().min(1),
  kind: CommunityStructureKindSchema,
  label: z.string().min(1),
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  thresholdForks: z.number().int().nonnegative(),
});

export type CommunityStructureConfig = z.infer<typeof CommunityStructureConfigSchema>;

/** Reproducibility and bounding metadata for a generated world. */
export const WorldMetadataSchema = z.object({
  username: z.string().min(1),
  seed: z.string().min(1),
  generatorVersion: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export type WorldMetadata = z.infer<typeof WorldMetadataSchema>;

/** Complete, JSON-serializable world specification consumed by renderers. */
export const WorldConfigSchema = z.object({
  metadata: WorldMetadataSchema,
  tiles: z.array(TileConfigSchema),
  buildings: z.array(BuildingConfigSchema),
  vegetation: z.array(VegetationConfigSchema),
  landmarks: z.array(LandmarkConfigSchema),
  communityStructures: z.array(CommunityStructureConfigSchema),
});

export type WorldConfig = z.infer<typeof WorldConfigSchema>;

/** Summary statistics returned alongside `WorldConfig` for the viewer UI. */
export const WorldStatsSchema = z.object({
  username: z.string().min(1),
  avatarUrl: z.string(),
  totalContributions: z.number().int().nonnegative(),
  activeDays: z.number().int().nonnegative(),
  longestStreak: z.number().int().nonnegative(),
  currentStreak: z.number().int().nonnegative(),
  topLanguages: z.array(TopLanguageSchema),
  repoCount: z.number().int().nonnegative(),
  repoCap: z.number().int().positive(),
  isRepoCapApplied: z.boolean(),
  isEmpty: z.boolean(),
  isFixture: z.boolean().optional(),
});

export type WorldStats = z.infer<typeof WorldStatsSchema>;

/** Combined payload returned by `GET /api/world`. */
export const WorldApiResponseSchema = z.object({
  world: WorldConfigSchema,
  stats: WorldStatsSchema,
});

export type WorldApiResponse = z.infer<typeof WorldApiResponseSchema>;
