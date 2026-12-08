import type { Db } from './db/db';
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

interface MapRow {
  id: number;
  name: string;
  kind: MapKind;
  width: number;
  height: number;
  summary: string;
  parent_hex_id: number | null;
}

interface HexRow {
  id: number;
  map_id: number;
  q: number;
  r: number;
  terrain: Terrain;
  revealed: number;
  label: string | null;
  notes: string;
  dm_notes: string;
  child_map_id: number | null;
  entity_data: string | null;
}

const toMapDto = (m: MapRow): MapDto => ({
  id: m.id,
  name: m.name,
  kind: m.kind,
  width: m.width,
  height: m.height,
  summary: m.summary,
  parentHexId: m.parent_hex_id,
});

function toHexDto(h: HexRow): HexDto {
  let poi: Poi | null = null;
  if (h.entity_data) {
    const parsed = PoiSchema.safeParse(JSON.parse(h.entity_data));
    if (parsed.success) poi = parsed.data;
  }
  return {
    id: h.id,
    mapId: h.map_id,
    q: h.q,
    r: h.r,
    terrain: h.terrain,
    revealed: h.revealed === 1,
    label: h.label,
    notes: h.notes,
    dmNotes: h.dm_notes,
    childMapId: h.child_map_id,
    poi,
  };
}

export function createRepo(db: Db) {
  const getMapRow = db.prepare('SELECT * FROM maps WHERE id = ?');
  const getHexRows = db.prepare(
    `SELECT h.*, e.data AS entity_data
       FROM hexes h LEFT JOIN entities e ON e.id = h.entity_id
      WHERE h.map_id = ? ORDER BY h.r, h.q`,
  );
  const getHexRow = db.prepare(
    `SELECT h.*, e.data AS entity_data
       FROM hexes h LEFT JOIN entities e ON e.id = h.entity_id WHERE h.id = ?`,
  );

  function rootMapId(): number | null {
    const row = db
      .prepare('SELECT id FROM maps WHERE parent_hex_id IS NULL ORDER BY id LIMIT 1')
      .get() as { id: number } | undefined;
    return row?.id ?? null;
  }

  function breadcrumbs(mapId: number): Crumb[] {
    const crumbs: Crumb[] = [];
    let current = getMapRow.get(mapId) as MapRow | undefined;
    while (current) {
      crumbs.unshift({ mapId: current.id, name: current.name });
      if (current.parent_hex_id == null) break;
      const parentHex = getHexRow.get(current.parent_hex_id) as HexRow | undefined;
      current = parentHex ? (getMapRow.get(parentHex.map_id) as MapRow | undefined) : undefined;
    }
    return crumbs;
  }

  function getMapDetail(mapId: number): MapDetailDto | null {
    const map = getMapRow.get(mapId) as MapRow | undefined;
    if (!map) return null;
    return {
      map: toMapDto(map),
      hexes: (getHexRows.all(mapId) as unknown as HexRow[]).map(toHexDto),
      breadcrumbs: breadcrumbs(mapId),
    };
  }

  function createMap(args: {
    name: string;
    kind: MapKind;
    width: number;
    height: number;
    summary?: string;
    parentHexId?: number | null;
    /** Terrain/overrides per "q,r"; unspecified hexes default to `fillTerrain`. */
    fillTerrain: Terrain;
    hexes?: CityImport['hexes'];
  }): number {
    const insertMap = db.prepare(
      `INSERT INTO maps (name, kind, width, height, summary, parent_hex_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const insertEntity = db.prepare(`INSERT INTO entities (type, name, data) VALUES ('poi', ?, ?)`);
    const insertHex = db.prepare(
      `INSERT INTO hexes (map_id, q, r, terrain, label, notes, dm_notes, entity_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const attachChild = db.prepare('UPDATE hexes SET child_map_id = ? WHERE id = ?');

    const run = () => {
      db.exec('BEGIN');
      try {
        const mapId = Number(
          insertMap.run(
            args.name,
            args.kind,
            args.width,
            args.height,
            args.summary ?? '',
            args.parentHexId ?? null,
          ).lastInsertRowid,
        );
        const overrides = new Map((args.hexes ?? []).map((h) => [`${h.q},${h.r}`, h]));
        for (const { q, r } of rectangleGrid(args.width, args.height)) {
          const o = overrides.get(`${q},${r}`);
          let entityId: number | null = null;
          if (o?.poi) {
            entityId = Number(insertEntity.run(o.poi.name, JSON.stringify(o.poi)).lastInsertRowid);
          }
          insertHex.run(
            mapId,
            q,
            r,
            o?.terrain ?? args.fillTerrain,
            o?.label ?? null,
            o?.notes ?? '',
            o?.dmNotes ?? '',
            entityId,
          );
        }
        if (args.parentHexId != null) attachChild.run(mapId, args.parentHexId);
        db.exec('COMMIT');
        return mapId;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    };
    return run();
  }

  /** Attach a generated city (validated upstream) as the child map of `parentHexId`. */
  function importCity(parentHexId: number, city: CityImport): number | { error: string } {
    const parent = getHexRow.get(parentHexId) as HexRow | undefined;
    if (!parent) return { error: `Hex ${parentHexId} not found` };
    if (parent.child_map_id != null) return { error: 'Hex already has a child map' };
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

  function patchHex(id: number, patch: HexPatch): HexDto | null {
    const cols: Record<string, string | number | null | undefined> = {
      revealed: patch.revealed === undefined ? undefined : patch.revealed ? 1 : 0,
      terrain: patch.terrain,
      label: patch.label,
      notes: patch.notes,
      dm_notes: patch.dmNotes,
    };
    const sets: string[] = [];
    const values: (string | number | null)[] = [];
    for (const [col, value] of Object.entries(cols)) {
      if (value === undefined) continue;
      sets.push(`${col} = ?`);
      values.push(value);
    }
    if (sets.length > 0) {
      db.prepare(`UPDATE hexes SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
    }
    const row = getHexRow.get(id) as HexRow | undefined;
    return row ? toHexDto(row) : null;
  }

  return {
    rootMapId,
    getMapDetail,
    createMap,
    importCity,
    patchHex,
    hasAnyMap: () => rootMapId() !== null,
  };
}

export type Repo = ReturnType<typeof createRepo>;
