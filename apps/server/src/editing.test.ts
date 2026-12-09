import { describe, expect, it } from 'vitest';
import type { HexDto, MapDetailDto, MapDto } from '@dnd/shared';
import { createApp } from './app';
import { openDb } from './db/db';
import { createRepo } from './repo';
import { seedIfEmpty } from './seed';

async function setup() {
  const repo = createRepo(await openDb(':memory:'));
  await seedIfEmpty(repo);
  const [world] = await repo.listWorlds();
  const worldId = world!.id;
  const app = createApp(repo);
  const base = `/api/worlds/${worldId}`;
  const call = (method: string, path: string, body?: unknown) =>
    app.request(`${base}${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    });
  const detail = async (mapId: number) => (await repo.getMapDetail(worldId, mapId))!;
  const rootId = (await repo.rootMapId(worldId))!;
  const world0 = await detail(rootId);
  const regionHex = world0.hexes.find((h) => h.child?.kind === 'region')!;
  const region = await detail(regionHex.childMapId!);
  const cityHex = region.hexes.find((h) => h.child?.kind === 'city')!;
  const city = await detail(cityHex.childMapId!);
  const latestSeq = async () => (await repo.history.list(worldId))[0]!.seq;
  const hexNow = async (mapId: number, id: number) =>
    (await detail(mapId)).hexes.find((h) => h.id === id)!;
  return {
    repo,
    call,
    worldId,
    detail,
    latestSeq,
    hexNow,
    world0,
    regionHex,
    region,
    cityHex,
    city,
  };
}

const poi = { kind: 'shop', name: 'The Gilded Quill', description: 'Stationer', secret: 'Forger' };

describe('editing a hex', () => {
  it('adds, edits and removes a point of interest, and undoes the removal', async () => {
    const { call, region, latestSeq, hexNow, repo, worldId } = await setup();
    const hex = region.hexes.find((h) => h.child == null && !h.poi)!;
    const id = hex.id;

    const added = (await (await call('PATCH', `/hexes/${id}`, { poi })).json()) as HexDto;
    expect(added.poi).toMatchObject({ name: 'The Gilded Quill', secret: 'Forger' });
    expect(added.rev).toBe(hex.rev + 1);

    await call('PATCH', `/hexes/${id}`, { poi: { ...poi, name: 'Quill & Co' } });
    expect((await hexNow(region.map.id, id)).poi?.name).toBe('Quill & Co');

    await call('PATCH', `/hexes/${id}`, { poi: null });
    expect((await hexNow(region.map.id, id)).poi).toBeNull();

    expect(await repo.history.undo(worldId, await latestSeq())).toMatchObject({ ok: true });
    expect((await hexNow(region.map.id, id)).poi?.name).toBe('Quill & Co');
  });

  it('treats a blank label as no label', async () => {
    const { call, region } = await setup();
    const id = region.hexes[0]!.id;
    await call('PATCH', `/hexes/${id}`, { label: 'Old Mill' });
    const cleared = (await (await call('PATCH', `/hexes/${id}`, { label: '  ' })).json()) as HexDto;
    expect(cleared.label).toBeNull();
  });

  it('rejects a stale expectedRev, including for a POI-only edit', async () => {
    const { call, region } = await setup();
    const hex = region.hexes.find((h) => h.child == null && !h.poi)!;
    expect((await call('PATCH', `/hexes/${hex.id}`, { notes: 'a' })).status).toBe(200);
    const res = await call('PATCH', `/hexes/${hex.id}`, { poi, expectedRev: hex.rev });
    expect(res.status).toBe(409);
    const body = (await (await call('GET', `/maps/${region.map.id}`)).json()) as MapDetailDto;
    expect(body.hexes.find((h) => h.id === hex.id)!.poi).toBeNull();
  });

  it('keeps the child link and city dots in the PATCH response', async () => {
    const { call, regionHex, cityHex } = await setup();
    const onWorld = (await (
      await call('PATCH', `/hexes/${regionHex.id}`, { notes: 'edited' })
    ).json()) as HexDto;
    expect(onWorld.child?.kind).toBe('region');
    expect(onWorld.cities?.length).toBeGreaterThan(0);

    const onRegion = (await (
      await call('PATCH', `/hexes/${cityHex.id}`, { notes: 'edited' })
    ).json()) as HexDto;
    expect(onRegion.child?.kind).toBe('city');
  });
});

describe('renaming a map', () => {
  it('renames, updates breadcrumbs and child names, and is undoable', async () => {
    const { call, repo, worldId, city, region, latestSeq, detail } = await setup();
    const res = await call('PATCH', `/maps/${city.map.id}`, { name: 'New Brindlemark' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as MapDto).name).toBe('New Brindlemark');

    const after = await detail(region.map.id);
    expect(after.hexes.find((h) => h.child?.id === city.map.id)!.child!.name).toBe(
      'New Brindlemark',
    );
    expect((await detail(city.map.id)).breadcrumbs.at(-1)!.name).toBe('New Brindlemark');

    expect(await repo.history.undo(worldId, await latestSeq())).toMatchObject({ ok: true });
    expect((await detail(city.map.id)).map.name).toBe(city.map.name);
  });

  it('rejects empty names, stale revisions and unknown maps', async () => {
    const { call, city } = await setup();
    expect((await call('PATCH', `/maps/${city.map.id}`, { name: '   ' })).status).toBe(400);
    expect((await call('PATCH', `/maps/${city.map.id}`, { name: 'A' })).status).toBe(200);
    expect(
      (await call('PATCH', `/maps/${city.map.id}`, { name: 'B', expectedRev: city.map.rev }))
        .status,
    ).toBe(409);
    expect((await call('PATCH', '/maps/99999', { name: 'x' })).status).toBe(404);
  });
});

describe('creating a blank child map', () => {
  it('creates a region under a free world hex, and a district under a city hex', async () => {
    const { call, world0, city, detail } = await setup();
    const freeWorld = world0.hexes.find((h) => h.child == null)!;
    const made = await call('POST', `/hexes/${freeWorld.id}/map`, { width: 5, height: 4 });
    expect(made.status).toBe(201);
    const region = await detail(((await made.json()) as { mapId: number }).mapId);
    expect(region.map).toMatchObject({ kind: 'region', width: 5, height: 4 });
    expect(region.hexes).toHaveLength(20);

    const cityHex = city.hexes.find((h) => h.child == null)!;
    const dres = await call('POST', `/hexes/${cityHex.id}/map`, { name: 'Dock Row' });
    expect(dres.status).toBe(201);
    const district = await detail(((await dres.json()) as { mapId: number }).mapId);
    expect(district.map).toMatchObject({ kind: 'district', name: 'Dock Row' });
    expect(district.hexes.every((h) => h.terrain === 'street')).toBe(true);
  });

  it('refuses a hex that already has a child, and kinds that cannot be blank', async () => {
    const { call, world0, region, regionHex, city, detail } = await setup();
    expect((await call('POST', `/hexes/${regionHex.id}/map`)).status).toBe(409);

    // Region → city: not blank-creatable.
    const free = region.hexes.find((h) => h.child == null)!;
    expect((await call('POST', `/hexes/${free.id}/map`)).status).toBe(422);

    // District maps are leaves.
    const spot = city.hexes.find((h) => h.child == null)!;
    const dmap = (await (await call('POST', `/hexes/${spot.id}/map`)).json()) as { mapId: number };
    const leaf = (await detail(dmap.mapId)).hexes[0]!;
    expect((await call('POST', `/hexes/${leaf.id}/map`)).status).toBe(422);

    expect((await call('POST', '/hexes/99999/map')).status).toBe(404);
    const free2 = world0.hexes.find((h) => h.child == null)!;
    expect((await call('POST', `/hexes/${free2.id}/map`, { width: 0 })).status).toBe(400);
    expect((await call('POST', `/hexes/${free2.id}/map`, { width: 41 })).status).toBe(400);
  });

  it('undoes a blank map creation as one step', async () => {
    const { call, repo, worldId, world0, latestSeq, hexNow } = await setup();
    const free = world0.hexes.find((h) => h.child == null)!;
    await call('POST', `/hexes/${free.id}/map`);
    expect((await hexNow(world0.map.id, free.id)).childMapId).not.toBeNull();
    await repo.history.undo(worldId, await latestSeq());
    expect((await hexNow(world0.map.id, free.id)).childMapId).toBeNull();
  });
});

describe('deleting a map', () => {
  it('removes the map and everything nested in it, and frees the hex', async () => {
    const { call, repo, worldId, world0, regionHex, detail, hexNow } = await setup();
    const res = await call('DELETE', `/maps/${regionHex.childMapId}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ parentMapId: world0.map.id, deleted: 2 });
    expect((await hexNow(world0.map.id, regionHex.id)).childMapId).toBeNull();
    expect(await repo.getMapDetail(worldId, regionHex.childMapId!)).toBeNull();
    expect((await detail(world0.map.id)).hexes).toHaveLength(world0.hexes.length);
    // Freed: a new region can be made there.
    expect((await call('POST', `/hexes/${regionHex.id}/region`)).status).toBe(201);
  });

  it('is one undoable version that restores maps, hexes and links', async () => {
    const { call, repo, worldId, world0, regionHex, city, region, latestSeq, detail, hexNow } =
      await setup();
    await call('DELETE', `/maps/${regionHex.childMapId}`);
    const undone = await repo.history.undo(worldId, await latestSeq());
    expect(undone.ok).toBe(true);
    expect((await hexNow(world0.map.id, regionHex.id)).childMapId).toBe(regionHex.childMapId);
    expect((await detail(region.map.id)).hexes).toHaveLength(region.hexes.length);
    const back = await detail(city.map.id);
    expect(back.hexes).toHaveLength(city.hexes.length);
    expect(back.map.parentHexId).toBe(city.map.parentHexId);
    expect(back.hexes.filter((h) => h.poi).length).toBe(city.hexes.filter((h) => h.poi).length);
  });

  it('refuses the top-level map and unknown maps', async () => {
    const { call, world0 } = await setup();
    expect((await call('DELETE', `/maps/${world0.map.id}`)).status).toBe(422);
    expect((await call('DELETE', '/maps/99999')).status).toBe(404);
  });
});
