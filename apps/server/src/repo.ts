import { and, asc, eq, isNull } from 'drizzle-orm';
import {
  type CityImport,
  type Crumb,
  type HexDto,
  type HexPatch,
  type MapDetailDto,
  type MapDto,
  type MapKind,
  type WorldDto,
  type Poi,
  type Terrain,
  PoiSchema,
  rectangleGrid,
} from '@dnd/shared';
import type { Db } from './db/db';
import { type Tracker, createHistory } from './history';
import { type HexRow, type NewHexRow, type MapRow, entities, hexes, maps, worlds } from './models';

const toMapDto = (m: MapRow): MapDto => ({
  id: m.id,
  name: m.name,
  kind: m.kind,
  width: m.width,
  height: m.height,
  summary: m.summary,
  parentHexId: m.parentHexId,
});

function toHexDto(h: HexRow, entityData: string | null): HexDto {
  let poi: Poi | null = null;
  if (entityData) {
    const parsed = PoiSchema.safeParse(JSON.parse(entityData));
    if (parsed.success) poi = parsed.data;
  }
  return {
    id: h.id,
    mapId: h.mapId,
    rev: h.rev,
    q: h.q,
    r: h.r,
    terrain: h.terrain,
    revealed: h.revealed,
    label: h.label,
    notes: h.notes,
    dmNotes: h.dmNotes,
    childMapId: h.childMapId,
    poi,
  };
}

export interface RepoOptions {
  /** How many unpinned versions of each world to keep. */
  maxChangesets?: number;
}

export function createRepo(db: Db, options: RepoOptions = {}) {
  const history = createHistory(db, options);

  /** All lookups take the world so a row id from another world is simply "not found". */
  const getMapRow = async (worldId: number, id: number): Promise<MapRow | undefined> =>
    (
      await db
        .select()
        .from(maps)
        .where(and(eq(maps.id, id), eq(maps.worldId, worldId)))
        .limit(1)
    )[0];

  const getHexRow = async (worldId: number, id: number): Promise<HexRow | undefined> =>
    (
      await db
        .select({ hex: hexes })
        .from(hexes)
        .innerJoin(maps, eq(maps.id, hexes.mapId))
        .where(and(eq(hexes.id, id), eq(maps.worldId, worldId)))
        .limit(1)
    )[0]?.hex;

  const getHexDto = async (worldId: number, id: number): Promise<HexDto | null> => {
    const row = (
      await db
        .select({ hex: hexes, data: entities.data })
        .from(hexes)
        .innerJoin(maps, eq(maps.id, hexes.mapId))
        .leftJoin(entities, eq(entities.id, hexes.entityId))
        .where(and(eq(hexes.id, id), eq(maps.worldId, worldId)))
        .limit(1)
    )[0];
    return row ? toHexDto(row.hex, row.data) : null;
  };

  async function listWorlds(): Promise<WorldDto[]> {
    return db.select({ id: worlds.id, name: worlds.name }).from(worlds).orderBy(asc(worlds.id));
  }

  async function createWorld(name: string): Promise<WorldDto> {
    const [w] = await db
      .insert(worlds)
      .values({ name })
      .returning({ id: worlds.id, name: worlds.name });
    return w!;
  }

  async function worldExists(worldId: number): Promise<boolean> {
    return (
      (await db.select({ id: worlds.id }).from(worlds).where(eq(worlds.id, worldId))).length > 0
    );
  }

  async function rootMapId(worldId: number): Promise<number | null> {
    const row = (
      await db
        .select({ id: maps.id })
        .from(maps)
        .where(and(eq(maps.worldId, worldId), isNull(maps.parentHexId)))
        .orderBy(asc(maps.id))
        .limit(1)
    )[0];
    return row?.id ?? null;
  }

  /** Walks up through parent hexes; every map on the path is in the same world. */
  async function breadcrumbs(worldId: number, mapId: number): Promise<Crumb[]> {
    const crumbs: Crumb[] = [];
    let current = await getMapRow(worldId, mapId);
    while (current) {
      crumbs.unshift({ mapId: current.id, name: current.name });
      if (current.parentHexId == null) break;
      const parentHex = await getHexRow(worldId, current.parentHexId);
      current = parentHex ? await getMapRow(worldId, parentHex.mapId) : undefined;
    }
    return crumbs;
  }

  async function getMapDetail(worldId: number, mapId: number): Promise<MapDetailDto | null> {
    const map = await getMapRow(worldId, mapId);
    if (!map) return null;
    const rows = await db
      .select({ hex: hexes, data: entities.data })
      .from(hexes)
      .leftJoin(entities, eq(entities.id, hexes.entityId))
      .where(eq(hexes.mapId, mapId))
      .orderBy(asc(hexes.r), asc(hexes.q));
    return {
      map: toMapDto(map),
      hexes: rows.map((r) => toHexDto(r.hex, r.data)),
      breadcrumbs: await breadcrumbs(worldId, mapId),
    };
  }

  interface CreateMapArgs {
    name: string;
    kind: MapKind;
    width: number;
    height: number;
    summary?: string;
    parentHexId?: number | null;
    /** Terrain for hexes not listed in `hexes`. */
    fillTerrain: Terrain;
    hexes?: CityImport['hexes'];
  }

  /** Writes a map, its hexes and POI entities, and links the parent hex, all via `t`. */
  async function createMapIn(t: Tracker, worldId: number, args: CreateMapArgs): Promise<number> {
    const map = await t.insert('maps', {
      worldId,
      name: args.name,
      kind: args.kind,
      width: args.width,
      height: args.height,
      summary: args.summary ?? '',
      parentHexId: args.parentHexId ?? null,
    });

    const overrides = new Map((args.hexes ?? []).map((h) => [`${h.q},${h.r}`, h]));
    const rows: NewHexRow[] = [];
    for (const { q, r } of rectangleGrid(args.width, args.height)) {
      const o = overrides.get(`${q},${r}`);
      let entityId: number | null = null;
      if (o?.poi) {
        const e = await t.insert('entities', {
          worldId,
          type: 'poi',
          name: o.poi.name,
          data: JSON.stringify(o.poi),
        });
        entityId = e.id;
      }
      rows.push({
        mapId: map.id,
        q,
        r,
        terrain: o?.terrain ?? args.fillTerrain,
        label: o?.label ?? null,
        notes: o?.notes ?? '',
        dmNotes: o?.dmNotes ?? '',
        entityId,
      });
    }
    await t.insertMany('hexes', rows);
    if (args.parentHexId != null) {
      await t.update('hexes', args.parentHexId, { childMapId: map.id });
    }
    return map.id;
  }

  async function createMap(worldId: number, args: CreateMapArgs): Promise<number> {
    const { result } = await history.mutate(worldId, `Create map: ${args.name}`, (t) =>
      createMapIn(t, worldId, args),
    );
    return result;
  }

  /** Attach a generated city (validated upstream) as the child map of `parentHexId`. */
  async function importCity(
    worldId: number,
    parentHexId: number,
    city: CityImport,
  ): Promise<number | { error: string }> {
    const parent = await getHexRow(worldId, parentHexId);
    if (!parent) return { error: `Hex ${parentHexId} not found` };
    if (parent.childMapId != null) return { error: 'Hex already has a child map' };
    const bounds = new Set(rectangleGrid(city.width, city.height).map((h) => `${h.q},${h.r}`));
    const outside = city.hexes.find((h) => !bounds.has(`${h.q},${h.r}`));
    if (outside) {
      return {
        error: `Hex (${outside.q},${outside.r}) is outside the ${city.width}x${city.height} map`,
      };
    }
    const { result } = await history.mutate(worldId, `Import city: ${city.name}`, (t) =>
      createMapIn(t, worldId, {
        name: city.name,
        kind: 'city',
        width: city.width,
        height: city.height,
        summary: city.summary,
        parentHexId,
        fillTerrain: 'street',
        hexes: city.hexes,
      }),
    );
    return result;
  }

  async function patchHex(
    worldId: number,
    id: number,
    patch: HexPatch,
  ): Promise<HexDto | { error: 'not_found' | 'conflict' }> {
    const row = await getHexRow(worldId, id);
    if (!row) return { error: 'not_found' };
    if (patch.expectedRev !== undefined && patch.expectedRev !== row.rev) {
      return { error: 'conflict' };
    }
    const set: Partial<NewHexRow> = {};
    if (patch.revealed !== undefined) set.revealed = patch.revealed;
    if (patch.terrain !== undefined) set.terrain = patch.terrain;
    if (patch.label !== undefined) set.label = patch.label;
    if (patch.notes !== undefined) set.notes = patch.notes;
    if (patch.dmNotes !== undefined) set.dmNotes = patch.dmNotes;

    const keys = Object.keys(set);
    if (keys.length > 0) {
      if (keys.length === 1 && keys[0] === 'revealed') {
        // Play-time state: plain write, no history entry, so a session of fog-of-war toggles
        // can't push real edits out of the retained window.
        await db
          .update(hexes)
          .set({ revealed: set.revealed!, rev: row.rev + 1 })
          .where(eq(hexes.id, id));
      } else {
        const where = row.label ?? `${row.q},${row.r}`;
        await history.mutate(worldId, `Edit hex ${where}`, (t) => t.update('hexes', id, set));
      }
    }
    return (await getHexDto(worldId, id))!;
  }

  return {
    listWorlds,
    createWorld,
    worldExists,
    rootMapId,
    getMapDetail,
    createMap,
    importCity,
    patchHex,
    hasAnyWorld: async () => (await listWorlds()).length > 0,
    history: {
      list: history.list,
      undo: history.undo,
      rollbackTo: history.rollbackTo,
      savePoint: history.savePoint,
    },
  };
}

export type Repo = ReturnType<typeof createRepo>;
