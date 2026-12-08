import { z } from 'zod';

export const MAP_KINDS = ['world', 'region', 'city', 'district', 'building', 'dungeon'] as const;
export const MapKind = z.enum(MAP_KINDS);
export type MapKind = z.infer<typeof MapKind>;

export const TERRAINS = [
  'plains',
  'forest',
  'hills',
  'mountains',
  'water',
  'swamp',
  'desert',
  'road',
  'street',
  'plaza',
  'building',
  'wall',
  'park',
] as const;
export const Terrain = z.enum(TERRAINS);
export type Terrain = z.infer<typeof Terrain>;

export const POI_KINDS = [
  'shop',
  'tavern',
  'temple',
  'guild',
  'landmark',
  'residence',
  'dungeon',
  'other',
] as const;
export const PoiKind = z.enum(POI_KINDS);
export type PoiKind = z.infer<typeof PoiKind>;

/** A point of interest living on a hex. Stored in the `entities` table (type = 'poi'). */
export const PoiSchema = z.object({
  kind: PoiKind,
  name: z.string().min(1),
  description: z.string().default(''),
  /** DM-only information: secrets, hooks, hidden motives. */
  secret: z.string().optional(),
});
export type Poi = z.infer<typeof PoiSchema>;

// ---- Import payloads (what a generation skill must produce) ----

export const GeneratedHexSchema = z.object({
  q: z.number().int(),
  r: z.number().int(),
  terrain: Terrain,
  label: z.string().optional(),
  notes: z.string().optional(),
  dmNotes: z.string().optional(),
  poi: PoiSchema.optional(),
});
export type GeneratedHex = z.infer<typeof GeneratedHexSchema>;

/** Result of a `generate-city` skill: becomes a child map attached to a parent hex. */
export const CityImportSchema = z
  .object({
    name: z.string().min(1),
    summary: z.string().default(''),
    width: z.number().int().min(1).max(40),
    height: z.number().int().min(1).max(40),
    hexes: z.array(GeneratedHexSchema).min(1),
  })
  .superRefine((city, ctx) => {
    const seen = new Set<string>();
    city.hexes.forEach((h, i) => {
      const key = `${h.q},${h.r}`;
      if (seen.has(key)) {
        ctx.addIssue({ code: 'custom', path: ['hexes', i], message: `Duplicate hex ${key}` });
      }
      seen.add(key);
    });
  });
export type CityImport = z.infer<typeof CityImportSchema>;

export const ImportCityRequestSchema = z.object({
  parentHexId: z.number().int(),
  /** Further hexes of the same map that make up a multi-hex footprint. */
  extraHexIds: z.array(z.number().int()).optional(),
  city: CityImportSchema,
});
export type ImportCityRequest = z.infer<typeof ImportCityRequestSchema>;

// ---- API response shapes ----

export const HexPatchSchema = z.object({
  revealed: z.boolean().optional(),
  terrain: Terrain.optional(),
  label: z.string().nullable().optional(),
  notes: z.string().optional(),
  dmNotes: z.string().optional(),
  /** Replaces the hex's point of interest; `null` removes it. */
  poi: PoiSchema.nullable().optional(),
  /** If set, the write is rejected (409) unless the hex is still at this revision. */
  expectedRev: z.number().int().optional(),
});
export type HexPatch = z.infer<typeof HexPatchSchema>;

export const MapPatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  summary: z.string().optional(),
  /** If set, the write is rejected (409) unless the map is still at this revision. */
  expectedRev: z.number().int().optional(),
});
export type MapPatch = z.infer<typeof MapPatchSchema>;

/** Create an empty child map under a hex. The kind follows from the hex's own map. */
export const CreateBlankMapRequestSchema = z.object({
  width: z.number().int().min(1).max(40).optional(),
  height: z.number().int().min(1).max(40).optional(),
  name: z.string().trim().min(1).max(100).optional(),
});
export type CreateBlankMapRequest = z.infer<typeof CreateBlankMapRequestSchema>;

export const SavePointRequestSchema = z.object({ label: z.string().min(1).max(100) });
export const RollbackRequestSchema = z.object({ toSeq: z.number().int().min(0) });

export interface WorldDto {
  id: number;
  name: string;
}

/** One entry in a world's undo history. `seq` is the version number. */
export interface ChangesetDto {
  seq: number;
  label: string;
  /** Named save points are never pruned. */
  pinned: boolean;
  /** seq of the version this one reversed, for undo/rollback entries. */
  undoes: number | null;
  createdAt: string;
  /** Number of rows touched. */
  changes: number;
}

export interface HexDto {
  id: number;
  mapId: number;
  /** Bumped on every write; pass back as `expectedRev` to detect concurrent edits. */
  rev: number;
  q: number;
  r: number;
  terrain: Terrain;
  revealed: boolean;
  label: string | null;
  notes: string;
  dmNotes: string;
  childMapId: number | null;
  /** Which district of a city map this hex belongs to (city maps only). */
  district: string | null;
  /** Summary of the map this hex drills into; hexes of one footprint share the same child. */
  child: HexChildDto | null;
  /** World-map hexes only: cities found in this hex's region, for dots and labels. */
  cities?: CityMarkerDto[];
  poi: Poi | null;
}

export interface HexChildDto {
  id: number;
  name: string;
  kind: MapKind;
  /** Number of districts in a city (from its spec); 1 means "enter straight into the district". */
  districtCount: number | null;
}

export interface CityMarkerDto {
  id: number;
  name: string;
  /** Position inside the hex, -1..1 of its extent. */
  dx: number;
  dy: number;
}

export interface MapDto {
  id: number;
  /** Bumped on every write; pass back as `expectedRev` to detect concurrent edits. */
  rev: number;
  name: string;
  kind: MapKind;
  width: number;
  height: number;
  parentHexId: number | null;
  summary: string;
}

export interface Crumb {
  mapId: number;
  name: string;
}

export interface MapDetailDto {
  map: MapDto;
  hexes: HexDto[];
  /** Root → current, inclusive. */
  breadcrumbs: Crumb[];
}
