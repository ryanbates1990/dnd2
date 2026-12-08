import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createApp } from './app';
import { openDb } from './db/db';
import { createRepo } from './repo';
import { seedIfEmpty } from './seed';

async function setup() {
  const repo = createRepo(await openDb(':memory:'));
  await seedIfEmpty(repo);
  const [world] = await repo.listWorlds();
  const base = `/api/worlds/${world!.id}`;
  return { repo, app: createApp(repo), base };
}

describe('api', () => {
  it('seeds world > region > city, with the city spanning two hexes', async () => {
    const { app, base } = await setup();
    const get = async (path: string) => (await app.request(`${base}${path}`)).json();
    const { id } = await get('/maps/root');
    const world = await get(`/maps/${id}`);
    expect(world.hexes).toHaveLength(96);

    const regionHex = world.hexes.find((h: { childMapId: number | null }) => h.childMapId);
    expect(regionHex.child.kind).toBe('region');
    // The world hex shows a dot for the city inside its region.
    expect(regionHex.cities).toHaveLength(1);
    expect(regionHex.cities[0].name).toBe('Brindlemark');

    const region = await get(`/maps/${regionHex.childMapId}`);
    const cityHexes = region.hexes.filter((h: { childMapId: number | null }) => h.childMapId);
    expect(cityHexes).toHaveLength(2);
    expect(new Set(cityHexes.map((h: { childMapId: number }) => h.childMapId)).size).toBe(1);

    const city = await get(`/maps/${cityHexes[0].childMapId}`);
    expect(city.map.name).toBe('Brindlemark');
    expect(city.breadcrumbs.map((c: { name: string }) => c.name)).toEqual([
      'The Known World',
      'Brindle Vale',
      'Brindlemark',
    ]);
    expect(city.hexes.some((h: { poi: unknown }) => h.poi)).toBe(true);
  });

  it('creates a region on demand, idempotently', async () => {
    const { app, base } = await setup();
    const { id } = await (await app.request(`${base}/maps/root`)).json();
    const world = await (await app.request(`${base}/maps/${id}`)).json();
    const free = world.hexes.find((h: { childMapId: number | null }) => !h.childMapId);
    const make = async () =>
      (await app.request(`${base}/hexes/${free.id}/region`, { method: 'POST' })).json();
    const first = await make();
    const region = await (await app.request(`${base}/maps/${first.mapId}`)).json();
    expect(region.map.kind).toBe('region');
    expect(region.hexes).toHaveLength(16 * 12);
    expect((await make()).mapId).toBe(first.mapId);
  });

  it('rejects a disconnected multi-hex footprint', async () => {
    const { app, base } = await setup();
    const { id } = await (await app.request(`${base}/maps/root`)).json();
    const world = await (await app.request(`${base}/maps/${id}`)).json();
    const [a, , , far] = world.hexes.filter((h: { childMapId: number | null }) => !h.childMapId);
    const city = JSON.parse(
      readFileSync(new URL('../fixtures/sample-city.json', import.meta.url), 'utf8'),
    );
    const res = await app.request(`${base}/import/city`, {
      method: 'POST',
      body: JSON.stringify({ parentHexId: a.id, extraHexIds: [far.id], city }),
      headers: { 'content-type': 'application/json' },
    });
    expect(res.status).toBe(422);
  });

  it('toggles fog via PATCH', async () => {
    const { app, base } = await setup();
    const { id } = await (await app.request(`${base}/maps/root`)).json();
    const world = await (await app.request(`${base}/maps/${id}`)).json();
    const hex = world.hexes[0];
    const res = await app.request(`${base}/hexes/${hex.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ revealed: true }),
      headers: { 'content-type': 'application/json' },
    });
    expect((await res.json()).revealed).toBe(true);
  });

  it('rejects malformed city imports and accepts valid ones', async () => {
    const { app, base } = await setup();
    const { id } = await (await app.request(`${base}/maps/root`)).json();
    const world = await (await app.request(`${base}/maps/${id}`)).json();
    const free = world.hexes.find((h: { childMapId: number | null }) => !h.childMapId);
    const post = (body: unknown) =>
      app.request(`${base}/import/city`, {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
      });

    expect((await post({ parentHexId: free.id, city: { name: '' } })).status).toBe(400);

    const city = JSON.parse(
      readFileSync(new URL('../fixtures/sample-city.json', import.meta.url), 'utf8'),
    );
    const ok = await post({ parentHexId: free.id, city });
    expect(ok.status).toBe(201);
    expect((await post({ parentHexId: free.id, city })).status).toBe(422); // already has a child
  });
});
