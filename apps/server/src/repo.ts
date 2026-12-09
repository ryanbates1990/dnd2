import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import {
  type CreateBlankMapRequest,
  type MapPatch,
  CHILD_KIND,
  type CityImport,
  type CityMarkerDto,
  type CityOverviewImport,
  type CitySpec,
  type Crumb,
  type HexChildDto,
  type DistrictImport,
  type GeneratedCell,
  type JobDetailDto,
  type JobDto,
  type JobKind,
  type JobStatus,
  type HexDto,
  type HexPatch,
  type MapDetailDto,
  type MapDto,
  type MapKind,
  type WorldDto,
  type Poi,
  type Terrain,
  CitySpecSchema,
  PoiSchema,
  assignDistricts,
  cellToAxial,
  groupBy,
  isConnected,
  rectangleGrid,
  relativeCentroid,
} from '@dnd/shared';
import type { Db } from './db/db';
import { ConflictError, type Tracker, createHistory } from './history';
import {
  type GenerationJobRow,
  type HexRow,
  type NewHexRow,
  type MapRow,
  entities,
  generationJobs,
  hexes,
  maps,
  storySeeds,
  worlds,
} from './models';

const toMapDto = (m: MapRow): MapDto => ({
  id: m.id,
  rev: m.rev,
  name: m.name,
  kind: m.kind,
  width: m.width,
  height: m.height,
  summary: m.summary,
  parentHexId: m.parentHexId,
});

/** A readable name for a job: from the spec it carries, falling back to its kind. */
function jobTitle(j: GenerationJobRow): string {
  try {
    const params = JSON.parse(j.params) as { spec?: unknown; districtIndex?: unknown };
    const spec = CitySpecSchema.safeParse(params.spec);
    if (spec.success) {
      if (j.kind === 'district') {
        const d = spec.data.districts[Number(params.districtIndex)];
        return d ? `${d.name}, ${spec.data.name}` : spec.data.name;
      }
      return spec.data.name;
    }
  } catch {
    // Unreadable params: fall through to the kind.
  }
  return j.kind.replaceAll('_', ' ');
}

const toJobDto = (j: GenerationJobRow): JobDto => ({
  id: j.id,
  kind: j.kind as JobKind,
  title: jobTitle(j),
  status: j.status as JobStatus,
  hexId: j.hexId,
  parentJobId: j.parentJobId,
  promptVersion: j.promptVersion,
  createdAt: j.createdAt,
  attempts: j.attempts,
  lastError: j.lastError,
});

/** A job with its stored params and raw result, for the generation service. */
export interface JobRecord extends JobDetailDto {
  params: Record<string, unknown>;
  result: string | null;
}

/** Offset cells (what models write) to the axial hexes `createMap` takes. */
const cellsToHexes = (cells: readonly GeneratedCell[]): CityImport['hexes'] =>
  cells.map(({ col, row, ...rest }) => ({ ...rest, ...cellToAxial({ col, row }) }));

function toHexDto(
  h: HexRow,
  entityData: string | null,
  extras: { child?: HexChildDto | null; cities?: CityMarkerDto[] } = {},
): HexDto {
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
    district: h.district,
    child: extras.child ?? null,
    ...(extras.cities && extras.cities.length > 0 ? { cities: extras.cities } : {}),
    poi,
  };
}

const districtCountOf = (spec: string | null): number | null => {
  if (!spec) return null;
  try {
    const parsed = CitySpecSchema.safeParse(JSON.parse(spec));
    return parsed.success ? parsed.data.districts.length : null;
  } catch {
    return null;
  }
};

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

  const childDto = (m: MapRow): HexChildDto => ({
    id: m.id,
    name: m.name,
    kind: m.kind,
    districtCount: m.kind === 'city' ? districtCountOf(m.spec) : null,
  });

  const getHexDto = async (worldId: number, id: number): Promise<HexDto | null> => {
    const row = (
      await db
        .select({ hex: hexes, data: entities.data, mapKind: maps.kind })
        .from(hexes)
        .innerJoin(maps, eq(maps.id, hexes.mapId))
        .leftJoin(entities, eq(entities.id, hexes.entityId))
        .where(and(eq(hexes.id, id), eq(maps.worldId, worldId)))
        .limit(1)
    )[0];
    if (!row) return null;
    // Same extras as `getMapDetail`, so a patched hex doesn't lose its child link or city dots.
    const childRow =
      row.hex.childMapId == null ? undefined : await getMapRow(worldId, row.hex.childMapId);
    const child = childRow ? childDto(childRow) : undefined;
    const cities = row.mapKind === 'world' ? await markersFor(worldId, child) : undefined;
    return toHexDto(row.hex, row.data, { child, cities });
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

    const childIds = [...new Set(rows.map((r) => r.hex.childMapId).filter((v) => v != null))];
    const childRows =
      childIds.length > 0
        ? await db
            .select()
            .from(maps)
            .where(and(eq(maps.worldId, worldId), inArray(maps.id, childIds)))
        : [];
    const children = new Map<number, HexChildDto>(childRows.map((m) => [m.id, childDto(m)]));

    // World map: for each region hex, mark the cities inside it (centred on their footprint).
    const markers = new Map<number, CityMarkerDto[]>();
    if (map.kind === 'world') {
      for (const { hex } of rows) {
        const child = hex.childMapId == null ? undefined : children.get(hex.childMapId);
        const found = await markersFor(worldId, child);
        if (found) markers.set(hex.id, found);
      }
    }

    return {
      map: toMapDto(map),
      hexes: rows.map((r) =>
        toHexDto(r.hex, r.data, {
          child: r.hex.childMapId == null ? null : (children.get(r.hex.childMapId) ?? null),
          cities: markers.get(r.hex.id),
        }),
      ),
      breadcrumbs: await breadcrumbs(worldId, mapId),
    };
  }

  /** City dots for a world hex: the city itself, or every city placed on its region map. */
  async function markersFor(
    worldId: number,
    child: HexChildDto | undefined,
  ): Promise<CityMarkerDto[] | undefined> {
    if (!child) return undefined;
    if (child.kind === 'city') return [{ id: child.id, name: child.name, dx: 0, dy: 0 }];
    if (child.kind === 'region') return cityMarkers(worldId, child.id);
    return undefined;
  }

  /** Cities placed on a region map, positioned by the centre of their footprint. */
  async function cityMarkers(worldId: number, regionMapId: number): Promise<CityMarkerDto[]> {
    const regionHexes = await db
      .select({ q: hexes.q, r: hexes.r, childMapId: hexes.childMapId, district: hexes.district })
      .from(hexes)
      .where(eq(hexes.mapId, regionMapId));
    const groups = groupBy(regionHexes, 'region');
    const ids = [...groups.keys()].map((k) => Number(k.slice(2)));
    if (ids.length === 0) return [];
    const cityMaps = await db
      .select({ id: maps.id, name: maps.name })
      .from(maps)
      .where(and(eq(maps.worldId, worldId), eq(maps.kind, 'city'), inArray(maps.id, ids)));
    return cityMaps.map((m) => ({
      id: m.id,
      name: m.name,
      ...relativeCentroid(groups.get(`m:${m.id}`)!, regionHexes),
    }));
  }

  /**
   * Validates a set of hexes meant to form one footprint: all on the same map, none already
   * entered, and edge-connected. The first id is the canonical (parent) hex.
   */
  async function resolveFootprint(
    worldId: number,
    hexIds: number[],
  ): Promise<HexRow[] | { error: string }> {
    const unique = [...new Set(hexIds)];
    const rows: HexRow[] = [];
    for (const id of unique) {
      const row = await getHexRow(worldId, id);
      if (!row) return { error: `Hex ${id} not found` };
      if (row.childMapId != null) return { error: 'Hex already has a child map' };
      rows.push(row);
    }
    if (rows.some((r) => r.mapId !== rows[0]!.mapId)) {
      return { error: 'All footprint hexes must be on the same map' };
    }
    if (!isConnected(rows)) return { error: 'Footprint hexes must be connected' };
    return rows;
  }

  /** Creates the empty region map under a world hex, or returns the one it already has. */
  async function createRegion(worldId: number, hexId: number): Promise<number | { error: string }> {
    const hex = await getHexRow(worldId, hexId);
    if (!hex) return { error: `Hex ${hexId} not found` };
    if (hex.childMapId != null) return hex.childMapId;
    const made = await createBlankChild(worldId, hexId, {});
    return typeof made === 'number' ? made : { error: made.error };
  }

  /**
   * Creates an empty child map under a hex. The kind is the next one down from the hex's own map
   * (world → region, city → district). Blank cities are refused: a city's footprints come from
   * `district` names that only generation assigns, so an empty one couldn't be entered.
   */
  async function createBlankChild(
    worldId: number,
    hexId: number,
    args: CreateBlankMapRequest,
  ): Promise<number | { error: string; kind: 'not_found' | 'conflict' | 'invalid' }> {
    const hex = await getHexRow(worldId, hexId);
    if (!hex) return { error: `Hex ${hexId} not found`, kind: 'not_found' };
    if (hex.childMapId != null) return { error: 'Hex already has a child map', kind: 'conflict' };
    const parent = await getMapRow(worldId, hex.mapId);
    const childKind = parent && CHILD_KIND[parent.kind];
    if (!childKind) return { error: 'Maps of this kind have no child maps', kind: 'invalid' };
    if (childKind !== 'region' && childKind !== 'district') {
      return { error: 'Blank city maps are not supported; generate one instead', kind: 'invalid' };
    }
    const isRegion = childKind === 'region';
    return createMap(worldId, {
      name: args.name ?? hex.label ?? `${isRegion ? 'Region' : 'District'} ${hex.q},${hex.r}`,
      kind: childKind,
      width: args.width ?? (isRegion ? 16 : 12),
      height: args.height ?? 12,
      parentHexId: hexId,
      fillTerrain: isRegion ? (hex.terrain === 'water' ? 'water' : 'plains') : 'street',
    });
  }

  interface CreateMapArgs {
    name: string;
    kind: MapKind;
    width: number;
    height: number;
    summary?: string;
    parentHexId?: number | null;
    /** Further parent hexes that open this same map (a multi-hex footprint). */
    extraParentHexIds?: number[];
    /** City maps: district of each cell, keyed `q,r`. */
    districtOf?: Map<string, string>;
    /** Only these cells exist (a non-rectangular map). Default: the full width x height grid. */
    cells?: { q: number; r: number }[];
    /** Terrain for hexes not listed in `hexes`. */
    fillTerrain: Terrain;
    hexes?: CityImport['hexes'];
    /** JSON `CitySpec`, stored on city maps so later passes can reuse it. */
    spec?: string;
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
      spec: args.spec ?? null,
    });

    const overrides = new Map((args.hexes ?? []).map((h) => [`${h.q},${h.r}`, h]));
    const rows: NewHexRow[] = [];
    for (const { q, r } of args.cells ?? rectangleGrid(args.width, args.height)) {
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
        district: args.districtOf?.get(`${q},${r}`) ?? null,
        entityId,
      });
    }
    await t.insertMany('hexes', rows);
    for (const id of [args.parentHexId, ...(args.extraParentHexIds ?? [])]) {
      if (id != null) await t.update('hexes', id, { childMapId: map.id });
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
    extraHexIds: number[] = [],
  ): Promise<number | { error: string }> {
    const footprint = await resolveFootprint(worldId, [parentHexId, ...extraHexIds]);
    if ('error' in footprint) return footprint;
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
        extraParentHexIds: extraHexIds,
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
    // An empty label means "no label".
    if (patch.label !== undefined) set.label = patch.label?.trim() ? patch.label : null;
    if (patch.notes !== undefined) set.notes = patch.notes;
    if (patch.dmNotes !== undefined) set.dmNotes = patch.dmNotes;

    const keys = Object.keys(set);
    const poiChange = patch.poi !== undefined;
    if (keys.length === 1 && keys[0] === 'revealed' && !poiChange) {
      // Play-time state: plain write, no history entry, so a session of fog-of-war toggles
      // can't push real edits out of the retained window.
      await db
        .update(hexes)
        .set({ revealed: set.revealed!, rev: row.rev + 1 })
        .where(eq(hexes.id, id));
    } else if (keys.length > 0 || poiChange) {
      const where = row.label ?? `${row.q},${row.r}`;
      try {
        await history.mutate(worldId, `Edit hex ${where}`, async (t) => {
          const poi = patch.poi;
          if (poi === null) {
            set.entityId = null;
          } else if (poi) {
            const data = JSON.stringify(poi);
            if (row.entityId != null) {
              await t.update('entities', row.entityId, { name: poi.name, data });
            } else {
              const e = await t.insert('entities', { worldId, type: 'poi', name: poi.name, data });
              set.entityId = e.id;
            }
          }
          // Always touch the hex (even for a POI-only edit) so its `rev` moves and the
          // expectedRev check runs against the row as read inside this transaction.
          await t.update('hexes', id, set, { expectedRev: patch.expectedRev });
        });
      } catch (e) {
        if (e instanceof ConflictError) return { error: 'conflict' };
        throw e;
      }
    }
    return (await getHexDto(worldId, id))!;
  }

  async function patchMap(
    worldId: number,
    id: number,
    patch: MapPatch,
  ): Promise<MapDto | { error: 'not_found' | 'conflict' }> {
    const row = await getMapRow(worldId, id);
    if (!row) return { error: 'not_found' };
    const set: Partial<MapRow> = {};
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.summary !== undefined) set.summary = patch.summary;
    if (set.name !== undefined && row.spec) {
      // A city's stored spec carries its name too (prompts and district counts read it).
      try {
        set.spec = JSON.stringify({ ...JSON.parse(row.spec), name: set.name });
      } catch {
        // Unparseable spec: leave it as is.
      }
    }
    if (Object.keys(set).length === 0) {
      if (patch.expectedRev !== undefined && patch.expectedRev !== row.rev) {
        return { error: 'conflict' };
      }
      return toMapDto(row);
    }
    try {
      const { result } = await history.mutate(worldId, `Edit map: ${row.name}`, (t) =>
        t.update('maps', id, set, { expectedRev: patch.expectedRev }),
      );
      return toMapDto(result!);
    } catch (e) {
      if (e instanceof ConflictError) return { error: 'conflict' };
      throw e;
    }
  }

  // ---- Generation jobs (infrastructure: not part of the undo history) ----

  async function createJob(
    worldId: number,
    args: {
      kind: JobKind;
      hexId: number | null;
      parentJobId?: number | null;
      params: unknown;
      prompt: string;
      promptVersion: string;
    },
  ): Promise<JobDto> {
    const [row] = await db
      .insert(generationJobs)
      .values({
        worldId,
        kind: args.kind,
        hexId: args.hexId,
        parentJobId: args.parentJobId ?? null,
        params: JSON.stringify(args.params),
        prompt: args.prompt,
        promptVersion: args.promptVersion,
      })
      .returning();
    return toJobDto(row!);
  }

  const toJobRecord = (row: GenerationJobRow): JobRecord => ({
    ...toJobDto(row),
    prompt: row.prompt,
    params: JSON.parse(row.params) as Record<string, unknown>,
    result: row.result,
  });

  async function getJob(worldId: number, id: number): Promise<JobRecord | null> {
    const row = (
      await db
        .select()
        .from(generationJobs)
        .where(and(eq(generationJobs.id, id), eq(generationJobs.worldId, worldId)))
        .limit(1)
    )[0];
    return row ? toJobRecord(row) : null;
  }

  /** The imported overview job that produced a city map, if it was generated. */
  async function findOverviewJob(worldId: number, mapId: number): Promise<JobRecord | null> {
    const rows = await db
      .select()
      .from(generationJobs)
      .where(
        and(
          eq(generationJobs.worldId, worldId),
          eq(generationJobs.kind, 'city_overview'),
          eq(generationJobs.status, 'imported'),
        ),
      )
      .orderBy(desc(generationJobs.id));
    return rows.map(toJobRecord).find((j) => j.params.mapId === mapId) ?? null;
  }

  async function listJobsByParent(worldId: number, parentJobId: number): Promise<JobDto[]> {
    const rows = await db
      .select()
      .from(generationJobs)
      .where(and(eq(generationJobs.worldId, worldId), eq(generationJobs.parentJobId, parentJobId)))
      .orderBy(asc(generationJobs.id));
    return rows.map(toJobDto);
  }

  async function listJobs(worldId: number, limit = 50): Promise<JobDto[]> {
    const rows = await db
      .select()
      .from(generationJobs)
      .where(eq(generationJobs.worldId, worldId))
      .orderBy(desc(generationJobs.id))
      .limit(limit);
    return rows.map(toJobDto);
  }

  async function markJobImported(
    worldId: number,
    id: number,
    resultText: string,
    paramsPatch: Record<string, unknown>,
  ) {
    const job = await getJob(worldId, id);
    if (!job) return;
    await db
      .update(generationJobs)
      .set({
        status: 'imported',
        lastError: null,
        result: resultText,
        params: JSON.stringify({ ...job.params, ...paramsPatch }),
      })
      .where(eq(generationJobs.id, id));
  }

  /** Drops a pending job from the queue. Imported jobs are history and stay. */
  async function cancelJob(worldId: number, id: number): Promise<boolean> {
    const job = await getJob(worldId, id);
    if (!job || job.status !== 'pending') return false;
    await db.update(generationJobs).set({ status: 'cancelled' }).where(eq(generationJobs.id, id));
    return true;
  }

  /** Forgets earlier rejections so the job starts its attempts again. */
  async function resetJobFailure(worldId: number, id: number) {
    await db
      .update(generationJobs)
      .set({ attempts: 0, lastError: null })
      .where(and(eq(generationJobs.id, id), eq(generationJobs.worldId, worldId)));
  }

  /** Notes a rejected result. The job stays pending so a corrected result can be submitted. */
  async function recordJobFailure(worldId: number, id: number, error: string) {
    const job = await getJob(worldId, id);
    if (!job) return;
    await db
      .update(generationJobs)
      .set({ attempts: job.attempts + 1, lastError: error })
      .where(eq(generationJobs.id, id));
  }

  async function getSeedTexts(worldId: number, ids: number[]) {
    if (ids.length === 0) return [];
    return db
      .select({ title: storySeeds.title, text: storySeeds.text })
      .from(storySeeds)
      .where(and(eq(storySeeds.worldId, worldId), inArray(storySeeds.id, ids)));
  }

  /** The hex at an offset cell of a map, if any. */
  async function findHexByCell(
    worldId: number,
    mapId: number,
    cell: { col: number; row: number },
  ): Promise<HexRow | undefined> {
    const { q, r } = cellToAxial(cell);
    return (
      await db
        .select({ hex: hexes })
        .from(hexes)
        .innerJoin(maps, eq(maps.id, hexes.mapId))
        .where(
          and(eq(hexes.mapId, mapId), eq(hexes.q, q), eq(hexes.r, r), eq(maps.worldId, worldId)),
        )
        .limit(1)
    )[0]?.hex;
  }

  /** Pass 1: attach a generated city overview to `hexId`, storing the spec on the new map. */
  async function importCityOverview(
    worldId: number,
    hexId: number,
    spec: CitySpec,
    overview: CityOverviewImport,
    extraHexIds: number[] = [],
  ): Promise<number | { error: string }> {
    const footprint = await resolveFootprint(worldId, [hexId, ...extraHexIds]);
    if ('error' in footprint) return footprint;

    const wanted = spec.districts.map((d) => d.name);
    const got = overview.districts.map((d) => d.name);
    const missing = wanted.filter((n) => !got.includes(n));
    const extra = got.filter((n) => !wanted.includes(n));
    if (missing.length > 0 || extra.length > 0) {
      const parts = [
        missing.length > 0 ? `missing ${missing.join(', ')}` : '',
        extra.length > 0 ? `unexpected ${extra.join(', ')}` : '',
      ].filter(Boolean);
      return { error: `Districts don't match the spec: ${parts.join('; ')}` };
    }

    // Anchors are what the DM taps to enter a district, so make sure they're visible and named.
    const cells = [...overview.hexes];
    for (const d of overview.districts) {
      const at = cells.findIndex((c) => c.col === d.anchor.col && c.row === d.anchor.row);
      if (at === -1) {
        cells.push({ ...d.anchor, terrain: 'street', label: d.name, notes: d.summary });
      } else {
        const cell = cells[at]!;
        cells[at] = { ...cell, label: cell.label ?? d.name, notes: cell.notes ?? d.summary };
      }
    }

    // Every cell joins a district (listed cells and anchors first, the rest by proximity), so
    // districts can be drawn and entered as areas.
    const districtOf = assignDistricts(rectangleGrid(overview.width, overview.height), [
      ...overview.districts.map((d) => ({ cell: cellToAxial(d.anchor), district: d.name })),
      ...overview.hexes.flatMap((h) =>
        h.district ? [{ cell: cellToAxial(h), district: h.district }] : [],
      ),
    ]);

    const { result } = await history.mutate(worldId, `Generate city: ${spec.name}`, (t) =>
      createMapIn(t, worldId, {
        name: spec.name,
        kind: 'city',
        width: overview.width,
        height: overview.height,
        summary: overview.summary,
        parentHexId: hexId,
        extraParentHexIds: extraHexIds,
        districtOf,
        fillTerrain: 'street',
        hexes: cellsToHexes(cells),
        spec: JSON.stringify(spec),
      }),
    );
    return result;
  }

  /** Pass 2: attach a generated district interior to its anchor hex on the city map. */
  async function importDistrict(
    worldId: number,
    anchorHexId: number,
    name: string,
    district: DistrictImport,
    /** The district's outline (normalised offset cells); without it the map is a full rectangle. */
    shape?: { col: number; row: number }[],
  ): Promise<number | { error: string }> {
    const anchor = await getHexRow(worldId, anchorHexId);
    if (!anchor) return { error: `Hex ${anchorHexId} not found` };
    if (anchor.childMapId != null) return { error: 'Hex already has a child map' };
    const cells = shape && shape.length > 0 ? shape.map(cellToAxial) : undefined;
    if (cells) {
      const inside = new Set(cells.map((c) => `${c.q},${c.r}`));
      const outside = district.hexes.find((h) => {
        const { q, r } = cellToAxial(h);
        return !inside.has(`${q},${r}`);
      });
      if (outside) {
        return {
          error: `Cell (col ${outside.col}, row ${outside.row}) is outside the district's outline`,
        };
      }
    }
    const bounds =
      shape && shape.length > 0
        ? {
            width: Math.max(...shape.map((c) => c.col)) + 1,
            height: Math.max(...shape.map((c) => c.row)) + 1,
          }
        : null;
    const { result } = await history.mutate(worldId, `Generate district: ${name}`, (t) =>
      createMapIn(t, worldId, {
        name,
        kind: 'district',
        width: bounds?.width ?? district.width,
        height: bounds?.height ?? district.height,
        cells,
        summary: district.summary,
        parentHexId: anchorHexId,
        fillTerrain: 'street',
        hexes: cellsToHexes(district.hexes),
      }),
    );
    return result;
  }

  /**
   * Deletes a generated map with everything nested inside it (a city takes its districts), and
   * frees the hex it hung from so something new can be created there. One undoable version.
   * Returns the map to show next: the one the deleted map hung from.
   */
  async function deleteMap(
    worldId: number,
    mapId: number,
  ): Promise<{ parentMapId: number; deleted: number } | { error: 'not_found' | 'invalid' }> {
    const map = await getMapRow(worldId, mapId);
    if (!map) return { error: 'not_found' };
    if (map.parentHexId == null) return { error: 'invalid' }; // The root map can't be deleted.

    // The map and every map below it, found through the hexes that open child maps.
    const mapIds = new Set<number>([mapId]);
    const queue = [mapId];
    while (queue.length > 0) {
      const kids = await db
        .select({ id: hexes.childMapId })
        .from(hexes)
        .where(inArray(hexes.mapId, queue.splice(0)));
      for (const { id } of kids) {
        if (id != null && !mapIds.has(id)) {
          mapIds.add(id);
          queue.push(id);
        }
      }
    }
    const ids = [...mapIds];
    const doomed = await db.select().from(hexes).where(inArray(hexes.mapId, ids));
    const doomedIds = new Set(doomed.map((h) => h.id));
    // Hexes elsewhere that open one of these maps (the parent hex, and any footprint siblings).
    const openers = (await db.select().from(hexes).where(inArray(hexes.childMapId, ids))).filter(
      (h) => !doomedIds.has(h.id),
    );
    const parentMapId = openers[0]?.mapId ?? (await getHexRow(worldId, map.parentHexId))?.mapId;
    if (parentMapId == null) return { error: 'invalid' };

    // POIs go too, unless a hex that survives still uses the entity.
    const entityIds = [...new Set(doomed.flatMap((h) => (h.entityId == null ? [] : [h.entityId])))];
    const sharedWithSurvivors = new Set<number>(
      entityIds.length === 0
        ? []
        : (await db.select().from(hexes).where(inArray(hexes.entityId, entityIds)))
            .filter((h) => !doomedIds.has(h.id))
            .map((h) => h.entityId!),
    );

    await history.mutate(worldId, `Delete ${map.kind}: ${map.name}`, async (t) => {
      // Break the circular links first, so undo can re-insert maps and hexes in any order.
      for (const h of openers) await t.update('hexes', h.id, { childMapId: null });
      for (const h of doomed)
        if (h.childMapId != null) await t.update('hexes', h.id, { childMapId: null });
      for (const id of ids) await t.update('maps', id, { parentHexId: null });
      // Undo re-inserts in reverse: entities, then maps, then the hexes on them.
      await t.deleteMany('hexes', [...doomedIds]);
      await t.deleteMany('maps', ids);
      await t.deleteMany(
        'entities',
        entityIds.filter((id) => !sharedWithSurvivors.has(id)),
      );
    });

    // Jobs that built these maps are history now; untracked, so undo does not bring them back.
    const stale = (
      await db.select().from(generationJobs).where(eq(generationJobs.worldId, worldId))
    )
      .filter((j) => {
        try {
          const made = (JSON.parse(j.params) as { mapId?: unknown }).mapId;
          return typeof made === 'number' && mapIds.has(made);
        } catch {
          return false;
        }
      })
      .map((j) => j.id);
    if (stale.length > 0) await db.delete(generationJobs).where(inArray(generationJobs.id, stale));

    return { parentMapId, deleted: ids.length };
  }

  return {
    deleteMap,
    listWorlds,
    createWorld,
    worldExists,
    rootMapId,
    getMapDetail,
    resolveFootprint,
    createRegion,
    createBlankChild,
    patchMap,
    createMap,
    importCity,
    importCityOverview,
    importDistrict,
    createJob,
    getJob,
    findOverviewJob,
    listJobsByParent,
    listJobs,
    markJobImported,
    recordJobFailure,
    cancelJob,
    resetJobFailure,
    getSeedTexts,
    findHexByCell,
    getHexDto,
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
