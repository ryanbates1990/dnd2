import { z } from 'zod';
import type { Terrain } from './schemas';

/**
 * What a city generation prompt is built from. The author supplies as much or as little as they
 * like (`CitySpecInput`); `rollCitySpec` fills the rest from seeded tables into a complete
 * `CitySpec`, remembering which fields the author pinned.
 */

export const CLIMATES = [
  'temperate',
  'arid',
  'tropical',
  'cold',
  'highland',
  'marsh',
  'coastal',
] as const;
export const Climate = z.enum(CLIMATES);
export type Climate = z.infer<typeof Climate>;

export const SIZES = ['hamlet', 'village', 'town', 'city', 'metropolis'] as const;
export const Size = z.enum(SIZES);
export type Size = z.infer<typeof Size>;

export const DENSITIES = ['sparse', 'moderate', 'dense', 'packed'] as const;
export const Density = z.enum(DENSITIES);
export type Density = z.infer<typeof Density>;

export const AFFLUENCES = [
  'destitute',
  'poor',
  'modest',
  'comfortable',
  'wealthy',
  'opulent',
] as const;
export const Affluence = z.enum(AFFLUENCES);
export type Affluence = z.infer<typeof Affluence>;

export const ARCHETYPES = [
  'fishing_town',
  'mining_town',
  'farming_market',
  'trade_hub',
  'port_city',
  'capital_post_revolution',
  'pilgrimage_site',
  'frontier_outpost',
  'fortress_town',
  'scholarly_seat',
  'oasis_stop',
  'ruin_built',
] as const;
export const Archetype = z.enum(ARCHETYPES);
export type Archetype = z.infer<typeof Archetype>;

export const DISTRICT_CHARACTERS = [
  'market',
  'harbor',
  'residential',
  'noble',
  'temple',
  'craft',
  'slum',
  'military',
  'scholarly',
  'entertainment',
  'gate',
] as const;
export const DistrictCharacter = z.enum(DISTRICT_CHARACTERS);
export type DistrictCharacter = z.infer<typeof DistrictCharacter>;

/** Grid size and content budgets per settlement size. */
export interface SizeConfig {
  width: number;
  height: number;
  districts: readonly [min: number, max: number];
  amenities: readonly [min: number, max: number];
  /** Rough population, for flavour in prompts. */
  population: readonly [min: number, max: number];
}

export const SIZE_CONFIG: Record<Size, SizeConfig> = {
  hamlet: { width: 6, height: 5, districts: [1, 1], amenities: [1, 2], population: [30, 150] },
  village: { width: 10, height: 8, districts: [2, 2], amenities: [2, 3], population: [150, 800] },
  town: { width: 14, height: 12, districts: [3, 4], amenities: [3, 5], population: [800, 5000] },
  city: { width: 22, height: 18, districts: [4, 6], amenities: [5, 7], population: [5000, 25000] },
  metropolis: {
    width: 32,
    height: 26,
    districts: [6, 8],
    amenities: [7, 10],
    population: [25000, 100000],
  },
};

/** Grid for one district's interior map, by the size of the city it belongs to. */
export const DISTRICT_GRID: Record<Size, { width: number; height: number }> = {
  hamlet: { width: 6, height: 5 },
  village: { width: 8, height: 6 },
  town: { width: 10, height: 8 },
  city: { width: 14, height: 12 },
  metropolis: { width: 18, height: 14 },
};

const nonEmpty = z.string().trim().min(1);

/** A resolved district: becomes one `district` child map in the second generation pass. */
export const DistrictSpecSchema = z.object({
  name: nonEmpty,
  character: DistrictCharacter,
  affluence: Affluence,
  density: Density,
  /** Free-form flavour the district prompt should lean on. */
  themes: z.array(nonEmpty).default([]),
  /** Places the DM wants in the district ("a smuggler's cellar under the tannery"). */
  landmarks: z.array(nonEmpty).default([]),
  /** The DM's own words on what this district should be like. */
  brief: z.string().default(''),
});
export type DistrictSpec = z.infer<typeof DistrictSpecSchema>;

export const CitySpecSchema = z.object({
  name: nonEmpty,
  climate: Climate,
  size: Size,
  density: Density,
  affluence: Affluence,
  archetype: Archetype,
  /** The city's identity and reputation: what it is known for, and its recent history. */
  hook: nonEmpty,
  districts: z.array(DistrictSpecSchema).min(1),
  amenities: z.array(nonEmpty),
  relics: z.array(nonEmpty),
  /** DM-authored `story_seeds` the prompt builder should include. Never rolled. */
  storySeedIds: z.array(z.number().int()).default([]),
  /** Seed the rolled fields came from. */
  seed: z.number().int(),
  /** Top-level keys the author set; rerolls and the roller leave these alone. */
  pinned: z.array(z.string()),
});
export type CitySpec = z.infer<typeof CitySpecSchema>;
export type CitySpecKey = Exclude<keyof CitySpec, 'seed' | 'pinned'>;

export const CITY_SPEC_KEYS = [
  'name',
  'climate',
  'size',
  'density',
  'affluence',
  'archetype',
  'hook',
  'districts',
  'amenities',
  'relics',
  'storySeedIds',
] as const satisfies readonly CitySpecKey[];

/** A district the author has partly described. Missing fields are rolled. */
export const DistrictInputSchema = DistrictSpecSchema.partial();
export type DistrictInput = z.infer<typeof DistrictInputSchema>;

/**
 * Everything optional. A key that is present counts as pinned. For `districts`, listed districts
 * are always kept and any missing fields rolled; the roller adds more up to the size's usual
 * count unless `districts` is also in `exactDistricts`.
 */
export const CitySpecInputSchema = z.object({
  name: CitySpecSchema.shape.name.optional(),
  climate: Climate.optional(),
  size: Size.optional(),
  density: Density.optional(),
  affluence: Affluence.optional(),
  archetype: Archetype.optional(),
  hook: CitySpecSchema.shape.hook.optional(),
  districts: z.array(DistrictInputSchema).optional(),
  /** If true, `districts` is the full list: nothing is added. */
  exactDistricts: z.boolean().optional(),
  amenities: z.array(nonEmpty).optional(),
  relics: z.array(nonEmpty).optional(),
  storySeedIds: z.array(z.number().int()).optional(),
});
export type CitySpecInput = z.infer<typeof CitySpecInputSchema>;

/** Default climate for a city placed on a hex of this terrain. */
export function climateFromTerrain(terrain: Terrain): Climate {
  switch (terrain) {
    case 'desert':
      return 'arid';
    case 'mountains':
    case 'hills':
      return 'highland';
    case 'swamp':
      return 'marsh';
    case 'water':
      return 'coastal';
    default:
      return 'temperate';
  }
}
