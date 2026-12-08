import { asc, eq, isNull } from 'drizzle-orm';
import {
  type CityImport,
  type Crumb,
  type HexDto,
  type HexPatch,
  type MapDetailDto,
  type MapDto,
  type MapKind,
  type Poi,
  type Terrain,
  PoiSchema,
  rectangleGrid,
} from '@dnd/shared';
import type { Db } from './db/db';
import { entities, hexes, maps } from './db/schema';

type MapRow = typeof maps.$inferSelect;
type HexRow = typeof hexes.$inferSelect;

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

export function createRepo(db: Db) {
  const getMapRow = async (id: number): Promise<MapRow | undefined> =>
    (await db.select().from(maps).where(eq(maps.id, id)).limit(1))[0];

  const getHexRow = async (id: number): Promise<HexRow | undefined> =>
    (await db.select().from(hexes).where(eq(hexes.id, id)).limit(1))[0];

  const getHexDto = async (id: number): Promise<HexDto | null> => {
    const row = (
      await db
        .select({ hex: hexes, data: entities.data })
        .from(hexes)
        .leftJoin(entities, eq(entities.id, hexes.entityId))
        .where(eq(hexes.id, id))
        .limit(1)
    )[0];
    return row ? toHexDto(row.hex, row.data) : null;
  };

  async function rootMapId(): Promise<number | null> {
    const row = (
      await db
        .select({ id: maps.id })
        .from(maps)
        .where(isNull(maps.parentHexId))
        .orderBy(asc(maps.id))
        .limit(1)
    )[0];
    return row?.id ?? null;
  }

  async function breadcrumbs(mapId: number): Promise<Crumb[]> {
    const crumbs: Crumb[] = [];
    let current = await getMapRow(mapId);
    while (current) {
      crumbs.unshift({ mapId: current.id, name: current.name });
      if (current.parentHexId == null) break;
      const parentHex = await getHexRow(current.parentHexId);
      current = parentHex ? await getMapRow(parentHex.mapId) : undefined;
    }
    return crumbs;
  }

  async function getMapDetail(mapId: number): Promise<MapDetailDto | null> {
    const map = await getMapRow(mapId);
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
      breadcrumbs: await breadcrumbs(mapId),
    };
  }

  async function createMap(args: {
    name: string;
    kind: MapKind;
    width: number;
    height: number;
    summary?: string;
    parentHexId?: number | null;
    /** Terrain for hexes not listed in `hexes`. */
    fillTerrain: Terrain;
    hexes?: CityImport['hexes'];
  }): Promise<number> {
    return db.transaction(async (tx) => {
      const [map] = await tx
        .insert(maps)
        .values({
          name: args.name,
          kind: args.kind,
          width: args.width,
          height: args.height,
          summary: args.summary ?? '',
          parentHexId: args.parentHexId ?? null,
        })
        .returning({ id: maps.id });
      const mapId = map!.id;

      const overrides = new Map((args.hexes ?? []).map((h) => [`${h.q},${h.r}`, h]));
      const rows: (typeof hexes.$inferInsert)[] = [];
      for (const { q, r } of rectangleGrid(args.width, args.height)) {
        const o = overrides.get(`${q},${r}`);
        let entityId: number | null = null;
        if (o?.poi) {
          const [e] = await tx
            .insert(entities)
            .values({ type: 'poi', name: o.poi.name, data: JSON.stringify(o.poi) })
            .returning({ id: entities.id });
          entityId = e!.id;
        }
        rows.push({
          mapId,
          q,
          r,
          terrain: o?.terrain ?? args.fillTerrain,
          label: o?.label ?? null,
          notes: o?.notes ?? '',
          dmNotes: o?.dmNotes ?? '',
          entityId,
        });
      }
      // Chunked to stay under SQLite's bound-parameter limit.
      for (let i = 0; i < rows.length; i += 50) {
        await tx.insert(hexes).values(rows.slice(i, i + 50));
      }
      if (args.parentHexId != null) {
        await tx.update(hexes).set({ childMapId: mapId }).where(eq(hexes.id, args.parentHexId));
      }
      return mapId;
    });
  }

  /** Attach a generated city (validated upstream) as the child map of `parentHexId`. */
  async function importCity(
    parentHexId: number,
    city: CityImport,
  ): Promise<number | { error: string }> {
    const parent = await getHexRow(parentHexId);
    if (!parent) return { error: `Hex ${parentHexId} not found` };
    if (parent.childMapId != null) return { error: 'Hex already has a child map' };
    const bounds = new Set(rectangleGrid(city.width, city.height).map((h) => `${h.q},${h.r}`));
    const outside = city.hexes.find((h) => !bounds.has(`${h.q},${h.r}`));
    if (outside) {
      return {
        error: `Hex (${outside.q},${outside.r}) is outside the ${city.width}x${city.height} map`,
      };
    }
    return createMap({
      name: city.name,
      kind: 'city',
      width: city.width,
      height: city.height,
      summary: city.summary,
      parentHexId,
      fillTerrain: 'street',
      hexes: city.hexes,
    });
  }

  async function patchHex(id: number, patch: HexPatch): Promise<HexDto | null> {
    const set: Partial<typeof hexes.$inferInsert> = {};
    if (patch.revealed !== undefined) set.revealed = patch.revealed;
    if (patch.terrain !== undefined) set.terrain = patch.terrain;
    if (patch.label !== undefined) set.label = patch.label;
    if (patch.notes !== undefined) set.notes = patch.notes;
    if (patch.dmNotes !== undefined) set.dmNotes = patch.dmNotes;
    if (Object.keys(set).length > 0) {
      await db.update(hexes).set(set).where(eq(hexes.id, id));
    }
    return getHexDto(id);
  }

  return {
    rootMapId,
    getMapDetail,
    createMap,
    importCity,
    patchHex,
    hasAnyMap: async () => (await rootMapId()) !== null,
  };
}

export type Repo = ReturnType<typeof createRepo>;
