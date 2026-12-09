import { z } from 'zod';
import { AFFLUENCES, Affluence } from './city-spec';
import {
  BUILDING_ARCHETYPES,
  ENCOUNTERS,
  ENCOUNTER_TWISTS,
  FAMILY_NAMES,
  GIVEN_NAMES,
  QUIRKS,
  SECRETS,
  TRADES,
  WANTS,
} from './procedural-tables';
import { pick, randInt, subRand } from './rng';
import { Terrain } from './schemas';

/**
 * Generation kinds that need no model: they roll on the tables in `procedural-tables.ts` with a
 * seed. Same seed and params, same result, so a roll can be rerolled and reproduced. A kind that
 * later wants model polish becomes a hybrid: this result is the base and a skill job dresses it.
 */

const seed = z.number().int().min(0).max(0x7fffffff).default(0);

// ---- NPC stub ----

export const NpcStubParamsSchema = z.object({
  seed,
  affluence: Affluence.optional(),
});
export const NpcStubSchema = z.object({
  name: z.string(),
  trade: z.string(),
  quirk: z.string(),
  want: z.string(),
  /** DM-only: hidden in player view. */
  secret: z.string(),
});
export type NpcStub = z.infer<typeof NpcStubSchema>;

function rollNpcStub(p: z.infer<typeof NpcStubParamsSchema>): NpcStub {
  const trades = p.affluence ? TRADES.filter((t) => t.affluence.includes(p.affluence!)) : TRADES;
  const rand = subRand(p.seed, 'npc');
  return {
    name: `${pick(rand, GIVEN_NAMES)} ${pick(rand, FAMILY_NAMES)}`,
    trade: pick(rand, trades.length > 0 ? trades : TRADES).trade,
    quirk: pick(rand, QUIRKS),
    want: pick(rand, WANTS),
    secret: pick(rand, SECRETS),
  };
}

// ---- Wilderness encounter ----

export const EncounterParamsSchema = z.object({
  seed,
  terrain: Terrain,
  danger: z.enum(['low', 'medium', 'high']).optional(),
});
export const EncounterSchema = z.object({
  terrain: Terrain,
  danger: z.enum(['low', 'medium', 'high']),
  name: z.string(),
  count: z.number().int().min(1),
  summary: z.string(),
  /** DM-only. */
  twist: z.string(),
});
export type Encounter = z.infer<typeof EncounterSchema>;

function rollEncounter(p: z.infer<typeof EncounterParamsSchema>): Encounter | { error: string } {
  const all = ENCOUNTERS[p.terrain];
  if (!all || all.length === 0) return { error: `No wilderness encounters for ${p.terrain}` };
  const pool = p.danger ? all.filter((e) => e.danger === p.danger) : all;
  const rand = subRand(p.seed, 'encounter');
  const def = pick(rand, pool.length > 0 ? pool : all);
  return {
    terrain: p.terrain,
    danger: def.danger,
    name: def.name,
    count: randInt(rand, def.count[0], def.count[1]),
    summary: def.summary,
    twist: pick(rand, ENCOUNTER_TWISTS),
  };
}

// ---- Typical building ----

export const TypicalBuildingParamsSchema = z.object({
  seed,
  affluence: Affluence.default('modest'),
});
export const TypicalBuildingSchema = z.object({
  archetype: z.string(),
  name: z.string(),
  description: z.string(),
  footprint: z.tuple([z.number().int(), z.number().int()]),
  rooms: z.array(z.object({ name: z.string(), description: z.string() })).min(1),
  /** A resident, so the building is never empty when the party knocks. */
  resident: NpcStubSchema,
});
export type TypicalBuilding = z.infer<typeof TypicalBuildingSchema>;

function rollTypicalBuilding(p: z.infer<typeof TypicalBuildingParamsSchema>): TypicalBuilding {
  const fits = BUILDING_ARCHETYPES.filter((a) => a.affluence.includes(p.affluence));
  const def = pick(subRand(p.seed, 'building'), fits.length > 0 ? fits : BUILDING_ARCHETYPES);
  return {
    archetype: def.id,
    name: def.name,
    description: def.description,
    footprint: [def.footprint[0], def.footprint[1]],
    rooms: def.rooms.map((r) => ({ ...r })),
    resident: rollNpcStub({ seed: p.seed, affluence: p.affluence }),
  };
}

// ---- Registry ----

export const PROCEDURAL_KINDS = ['npc_stub', 'encounter', 'typical_building'] as const;
export type ProceduralKind = (typeof PROCEDURAL_KINDS)[number];

const REGISTRY = {
  npc_stub: { params: NpcStubParamsSchema, roll: rollNpcStub, result: NpcStubSchema },
  encounter: { params: EncounterParamsSchema, roll: rollEncounter, result: EncounterSchema },
  typical_building: {
    params: TypicalBuildingParamsSchema,
    roll: rollTypicalBuilding,
    result: TypicalBuildingSchema,
  },
} as const;

export const ProceduralRequestSchema = z.object({
  kind: z.enum(PROCEDURAL_KINDS),
  params: z.record(z.unknown()).default({}),
});

export type ProceduralOutcome =
  | { ok: true; kind: ProceduralKind; result: unknown }
  | { ok: false; error: string; issues?: unknown };

/** Rolls a kind from untrusted params; the result is always valid against the kind's schema. */
export function resolveProcedural(kind: ProceduralKind, params: unknown): ProceduralOutcome {
  const def = REGISTRY[kind];
  const parsed = def.params.safeParse(params ?? {});
  if (!parsed.success) return { ok: false, error: 'Invalid params', issues: parsed.error.issues };
  // The three rollers take different param shapes; the registry pairs each with its own schema.
  const rolled = (def.roll as (p: unknown) => unknown)(parsed.data);
  if (rolled && typeof rolled === 'object' && 'error' in rolled) {
    return { ok: false, error: String((rolled as { error: string }).error) };
  }
  return { ok: true, kind, result: def.result.parse(rolled) };
}

export { AFFLUENCES };
