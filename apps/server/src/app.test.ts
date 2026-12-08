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
  it('seeds a world with a nested city', async () => {
    const { app, base } = await setup();
    const { id } = await (await app.request(`${base}/maps/root`)).json();
    const world = await (await app.request(`${base}/maps/${id}`)).json();
    expect(world.hexes).toHaveLength(96);
    const cityHex = world.hexes.find((h: { childMapId: number | null }) => h.childMapId);
    const city = await (await app.request(`${base}/maps/${cityHex.childMapId}`)).json();
    expect(city.map.name).toBe('Brindlemark');
    expect(city.breadcrumbs.map((c: { name: string }) => c.name)).toEqual([
      'The Known World',
      'Brindlemark',
    ]);
    expect(city.hexes.some((h: { poi: unknown }) => h.poi)).toBe(true);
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
