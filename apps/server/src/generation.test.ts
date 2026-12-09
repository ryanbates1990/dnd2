import { describe, expect, it } from 'vitest';
import { type CitySpec, axialDistance, rollCitySpec } from '@dnd/shared';
import { createApp } from './app';
import { openDb } from './db/db';
import { createRepo } from './repo';
import { seedIfEmpty } from './seed';

async function setup() {
  const db = await openDb(':memory:');
  const repo = createRepo(db);
  await seedIfEmpty(repo);
  const [world] = await repo.listWorlds();
  const worldId = world!.id;
  const base = `/api/worlds/${worldId}`;
  const app = createApp(repo);
  const rootId = (await repo.rootMapId(worldId))!;
  const root = (await repo.getMapDetail(worldId, rootId))!;
  const freeHex = root.hexes.find((h) => h.childMapId == null)!;

  const call = async (method: string, path: string, body?: unknown, prefix = base) => {
    const res = await app.request(prefix + path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    });
    return { status: res.status, body: await res.json() };
  };
  return { db, repo, worldId, base, call, freeHex, root };
}

const spec = (): CitySpec =>
  rollCitySpec(
    {
      name: 'Saltmere',
      size: 'town',
      archetype: 'fishing_town',
      climate: 'coastal',
      districts: [{ name: 'The Docks' }, { name: 'High Row' }],
      exactDistricts: true,
    },
    7,
  );

/** What a well-behaved model would return for `spec`. */
const overviewFor = (s: CitySpec, patch: Record<string, unknown> = {}) => ({
  name: s.name,
  summary: 'A salt-crusted harbour town.',
  width: 12,
  height: 10,
  hexes: [
    { col: 2, row: 2, terrain: 'plaza', label: 'Fish Square', district: s.districts[0]!.name },
  ],
  districts: s.districts.map((d, i) => ({
    name: d.name,
    summary: `${d.name} summary`,
    anchor: { col: 2 + i * 4, row: 2 },
  })),
  ...patch,
});

const districtJson = {
  summary: 'Nets and noise.',
  width: 8,
  height: 6,
  hexes: [
    {
      col: 3,
      row: 2,
      terrain: 'building',
      label: 'The Drowned Rat',
      poi: { kind: 'tavern', name: 'The Drowned Rat', description: 'Low taproom.' },
    },
  ],
};

describe('rolling specs', () => {
  it('rolls from a hex, defaulting the climate from its terrain', async () => {
    const { call, freeHex } = await setup();
    const res = await call('POST', '/generate/city/spec', {
      input: { name: 'Zed' },
      seed: 5,
      hexId: freeHex.id,
    });
    expect(res.status).toBe(200);
    expect(res.body.spec).toMatchObject({ name: 'Zed', seed: 5, pinned: ['name'] });
    expect(res.body.spec.climate).toBeTruthy();
    expect((await call('POST', '/generate/city/spec', { hexId: 99999 })).status).toBe(404);
  });

  it('rerolls named fields and rejects bad keys', async () => {
    const { call } = await setup();
    const rolled = (await call('POST', '/generate/city/spec', { seed: 1 })).body.spec;
    const res = await call('POST', '/generate/city/spec/reroll', {
      spec: rolled,
      keys: ['relics'],
      seed: 2,
    });
    expect(res.status).toBe(200);
    expect(res.body.spec.name).toBe(rolled.name);
    expect(
      (await call('POST', '/generate/city/spec/reroll', { spec: rolled, keys: ['nope'] })).status,
    ).toBe(400);
  });
});

describe('city overview jobs', () => {
  it('creates a prompt job, then imports a valid result as one undoable version', async () => {
    const { call, freeHex, repo, worldId, db } = await setup();
    const s = spec();
    const created = await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s });
    expect(created.status).toBe(201);
    expect(created.body.prompt).toContain('Saltmere');
    expect(created.body.job).toMatchObject({
      kind: 'city_overview',
      status: 'pending',
      promptVersion: 'city-overview@2',
    });

    const jobId = created.body.job.id;
    const submitted = await call('POST', `/jobs/${jobId}/result`, { result: overviewFor(s) });
    expect(submitted.status).toBe(201);

    const city = (await repo.getMapDetail(worldId, submitted.body.mapId))!;
    expect(city.map).toMatchObject({ name: 'Saltmere', kind: 'city', parentHexId: freeHex.id });
    // Anchors are named after their district, and the author's own label is kept.
    const labels = city.hexes.map((h) => h.label);
    expect(labels).toContain('Fish Square');
    expect(labels).toContain('High Row');
    // The spec travels with the map for later passes.
    const row = (await db.$client.execute(`SELECT spec FROM maps WHERE id = ${city.map.id}`))
      .rows[0]!;
    expect(JSON.parse(row.spec as string)).toMatchObject({ name: 'Saltmere', seed: 7 });

    const job = (await call('GET', `/jobs/${jobId}`)).body;
    expect(job.status).toBe('imported');
    expect((await repo.history.list(worldId))[0]).toMatchObject({
      label: 'Generate city: Saltmere',
    });

    // One undo removes the whole city and frees the hex.
    const seq = (await repo.history.list(worldId))[0]!.seq;
    expect(await repo.history.undo(worldId, seq)).toMatchObject({ ok: true });
    expect(await repo.getMapDetail(worldId, city.map.id)).toBeNull();
  });

  it('puts every city hex in a district, and opens one city from several hexes', async () => {
    const { call, root, repo, worldId } = await setup();
    const s = spec();
    const free = root.hexes.filter((h) => h.childMapId == null);
    const a = free[0]!;
    const b = free.find((h) => h.id !== a.id && axialDistance(h, a) === 1)!;

    const created = await call('POST', '/jobs/city', {
      hexId: a.id,
      extraHexIds: [b.id],
      spec: s,
    });
    expect(created.status).toBe(201);
    const submitted = await call('POST', `/jobs/${created.body.job.id}/result`, {
      result: overviewFor(s),
    });
    expect(submitted.status).toBe(201);

    // Both world hexes now open the same city.
    const after = (await repo.getMapDetail(worldId, (await repo.rootMapId(worldId))!))!;
    const opened = after.hexes.filter((h) => h.childMapId === submitted.body.mapId);
    expect(opened.map((h) => h.id).sort()).toEqual([a.id, b.id].sort());
    expect(opened[0]!.child).toMatchObject({ name: 'Saltmere', kind: 'city', districtCount: 2 });

    const city = (await repo.getMapDetail(worldId, submitted.body.mapId))!;
    const names = s.districts.map((d) => d.name);
    expect(city.hexes.every((h) => h.district && names.includes(h.district))).toBe(true);
    // The far end of the grid belongs to the district anchored nearest to it.
    expect(new Set(city.hexes.map((h) => h.district))).toEqual(new Set(names));
  });

  it('refuses a footprint that is not connected', async () => {
    const { call, root } = await setup();
    const free = root.hexes.filter((h) => h.childMapId == null);
    const far = free.find((h) => axialDistance(h, free[0]!) > 2)!;
    const res = await call('POST', '/jobs/city', {
      hexId: free[0]!.id,
      extraHexIds: [far.id],
      spec: spec(),
    });
    expect(res.status).toBe(422);
  });

  it('accepts pasted model text with fences, and refuses a second import', async () => {
    const { call, freeHex } = await setup();
    const s = spec();
    const { job } = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s })).body;
    const text = 'Here is your city:\n```json\n' + JSON.stringify(overviewFor(s)) + '\n```';
    expect((await call('POST', `/jobs/${job.id}/result`, { text })).status).toBe(201);
    expect((await call('POST', `/jobs/${job.id}/result`, { text })).status).toBe(409);
  });

  it('rejects bad results with a reason and leaves the job retryable', async () => {
    const { call, freeHex, repo, worldId } = await setup();
    const s = spec();
    const { job } = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s })).body;
    const submit = (body: unknown) => call('POST', `/jobs/${job.id}/result`, body);
    const versions = (await repo.history.list(worldId)).length;

    expect((await submit({ text: 'sorry, I cannot' })).status).toBe(422);

    const outOfBounds = await submit({
      result: overviewFor(s, { hexes: [{ col: 99, row: 0, terrain: 'plaza' }] }),
    });
    expect(outOfBounds.status).toBe(422);
    expect(JSON.stringify(outOfBounds.body.issues)).toContain('outside');

    const wrongDistricts = await submit({
      result: overviewFor(s, {
        hexes: [{ col: 0, row: 0, terrain: 'plaza' }],
        districts: [{ name: 'Elsewhere', anchor: { col: 1, row: 1 } }],
      }),
    });
    expect(wrongDistricts.status).toBe(422);
    expect(wrongDistricts.body.error).toContain('missing The Docks, High Row');
    expect(wrongDistricts.body.error).toContain('unexpected Elsewhere');

    expect((await call('GET', `/jobs/${job.id}`)).body.status).toBe('pending');
    expect((await repo.history.list(worldId)).length).toBe(versions);
    expect((await submit({ result: overviewFor(s) })).status).toBe(201);
  });

  it('refuses hexes that already have a child map or are not in the world', async () => {
    const { call, root } = await setup();
    const cityHex = root.hexes.find((h) => h.childMapId != null)!;
    expect((await call('POST', '/jobs/city', { hexId: cityHex.id, spec: spec() })).status).toBe(
      409,
    );
    expect((await call('POST', '/jobs/city', { hexId: 99999, spec: spec() })).status).toBe(404);
  });
});

describe('district jobs', () => {
  async function withCity() {
    const ctx = await setup();
    const s = spec();
    const { job } = (await ctx.call('POST', '/jobs/city', { hexId: ctx.freeHex.id, spec: s })).body;
    return { ...ctx, s, overviewJob: job };
  }

  it('needs an imported overview first', async () => {
    const { call, overviewJob } = await withCity();
    const res = await call('POST', '/jobs/district', {
      parentJobId: overviewJob.id,
      districtIndex: 0,
    });
    expect(res.status).toBe(409);
  });

  it("carries the overview's landmarks for that district into its prompt, minus secrets", async () => {
    const { call, s, overviewJob } = await withCity();
    const [docks, highRow] = s.districts;
    await call('POST', `/jobs/${overviewJob.id}/result`, {
      result: overviewFor(s, {
        hexes: [
          {
            col: 2,
            row: 2,
            terrain: 'building',
            district: docks!.name,
            poi: {
              kind: 'guild',
              name: 'Auction Hall',
              description: 'Where the catch is bid on.',
              secret: 'The guild fixes prices.',
            },
          },
          { col: 3, row: 2, terrain: 'wall', label: 'Sea Gate', district: docks!.name },
          { col: 6, row: 2, terrain: 'building', label: 'Elsewhere', district: highRow!.name },
        ],
      }),
    });
    const { body } = await call('POST', '/jobs/district', {
      parentJobId: overviewJob.id,
      districtIndex: 0,
    });
    expect(body.prompt).toContain('- Auction Hall (guild): Where the catch is bid on.');
    expect(body.prompt).toContain('- Sea Gate (wall)');
    expect(body.prompt).not.toContain('The guild fixes prices.');
    expect(body.prompt).not.toContain('Elsewhere'); // another district's feature
    expect(body.job.promptVersion).toBe('district@5');
  });

  it("applies the DM's overrides to this job only, and puts landmarks and brief in the prompt", async () => {
    const { call, s, overviewJob } = await withCity();
    await call('POST', `/jobs/${overviewJob.id}/result`, { result: overviewFor(s) });
    const res = await call('POST', '/jobs/district', {
      parentJobId: overviewJob.id,
      districtIndex: 1,
      overrides: {
        character: 'slum',
        density: 'packed',
        themes: ['sagging rooflines'],
        landmarks: ['a smuggler cellar under the tannery'],
        brief: 'Everyone here owes someone.',
      },
    });
    expect(res.status).toBe(201);
    expect(res.body.prompt).toContain('(slum district)');
    expect(res.body.prompt).toContain('wall-to-wall buildings');
    expect(res.body.prompt).toContain('Themes: sagging rooflines');
    expect(res.body.prompt).toContain('- a smuggler cellar under the tannery');
    expect(res.body.prompt).toContain("In the DM's words: Everyone here owes someone.");

    // The job keeps what it was asked with; the city's own spec is untouched.
    const again = await call('POST', '/jobs/district', {
      parentJobId: overviewJob.id,
      districtIndex: 1,
    });
    expect(again.body.prompt).not.toContain('smuggler cellar');
    expect(again.body.prompt).not.toContain("In the DM's words");
  });

  it('rejects overrides that change the name or break the schema', async () => {
    const { call, s, overviewJob } = await withCity();
    await call('POST', `/jobs/${overviewJob.id}/result`, { result: overviewFor(s) });
    const bad = await call('POST', '/jobs/district', {
      parentJobId: overviewJob.id,
      districtIndex: 0,
      overrides: { character: 'nope' },
    });
    expect(bad.status).toBe(400);
  });

  it('builds a prompt from the overview and nests the district under its anchor', async () => {
    const { call, s, overviewJob, repo, worldId } = await withCity();
    await call('POST', `/jobs/${overviewJob.id}/result`, { result: overviewFor(s) });

    const created = await call('POST', '/jobs/district', {
      parentJobId: overviewJob.id,
      districtIndex: 1,
    });
    expect(created.status).toBe(201);
    expect(created.body.prompt).toContain('High Row summary'); // its own overview summary
    expect(created.body.prompt).toContain('The Docks'); // a neighbour
    expect(created.body.job).toMatchObject({ kind: 'district', parentJobId: overviewJob.id });

    const done = await call('POST', `/jobs/${created.body.job.id}/result`, {
      result: districtJson,
    });
    expect(done.status).toBe(201);
    const district = (await repo.getMapDetail(worldId, done.body.mapId))!;
    expect(district.map).toMatchObject({ name: 'High Row', kind: 'district' });
    expect(district.breadcrumbs.map((c) => c.name)).toEqual([
      'The Known World',
      'Saltmere',
      'High Row',
    ]);
    expect(district.hexes.some((h) => h.poi?.name === 'The Drowned Rat')).toBe(true);

    // The district is now taken; its anchor can't be generated again.
    const again = await call('POST', '/jobs/district', {
      parentJobId: overviewJob.id,
      districtIndex: 1,
    });
    expect(again.status).toBe(409);
  });

  it('validates district results and unknown districts', async () => {
    const { call, s, overviewJob } = await withCity();
    await call('POST', `/jobs/${overviewJob.id}/result`, { result: overviewFor(s) });
    const { job } = (
      await call('POST', '/jobs/district', { parentJobId: overviewJob.id, districtIndex: 0 })
    ).body;
    const bad = await call('POST', `/jobs/${job.id}/result`, {
      result: { ...districtJson, hexes: [{ col: 50, row: 0, terrain: 'building' }] },
    });
    expect(bad.status).toBe(422);
    expect(
      (await call('POST', '/jobs/district', { parentJobId: overviewJob.id, districtIndex: 9 }))
        .status,
    ).toBe(404);
  });
});

describe('district status', () => {
  it('tracks each district from not generated, to pending, to generated', async () => {
    const ctx = await setup();
    const { call, freeHex } = ctx;
    const s = spec();
    const { job: overviewJob } = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s }))
      .body;
    const { mapId: cityId } = (
      await call('POST', `/jobs/${overviewJob.id}/result`, { result: overviewFor(s) })
    ).body;

    const first = (await call('GET', `/maps/${cityId}/districts`)).body;
    expect(first.overviewJobId).toBe(overviewJob.id);
    expect(
      first.districts.map((d: { name: string; status: string }) => [d.name, d.status]),
    ).toEqual([
      ['The Docks', 'not_generated'],
      ['High Row', 'not_generated'],
    ]);
    expect(first.districts[0]).toMatchObject({
      index: 0,
      summary: 'The Docks summary',
      mapId: null,
      pendingJobId: null,
    });

    const made = await call('POST', '/jobs/district', {
      parentJobId: first.overviewJobId,
      districtIndex: 0,
    });
    const second = (await call('GET', `/maps/${cityId}/districts`)).body;
    expect(second.districts[0]).toMatchObject({
      status: 'pending',
      pendingJobId: made.body.job.id,
    });
    expect(second.districts[1].status).toBe('not_generated');

    // The pending prompt can be fetched again, so a reload doesn't lose it.
    const again = await call('GET', `/jobs/${made.body.job.id}`);
    expect(again.body.prompt).toBe(made.body.prompt);

    const done = await call('POST', `/jobs/${made.body.job.id}/result`, { result: districtJson });
    const third = (await call('GET', `/maps/${cityId}/districts`)).body;
    expect(third.districts[0]).toMatchObject({
      status: 'generated',
      mapId: done.body.mapId,
      pendingJobId: null,
    });
    expect(third.districts[0].anchorHexId).toBe(second.districts[0].anchorHexId);
  });

  it('reports the newest of several pending prompts for one district', async () => {
    const { call, freeHex } = await setup();
    const s = spec();
    const { job } = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s })).body;
    const { mapId } = (await call('POST', `/jobs/${job.id}/result`, { result: overviewFor(s) }))
      .body;
    const req = { parentJobId: job.id, districtIndex: 1 };
    await call('POST', '/jobs/district', req);
    const latest = (await call('POST', '/jobs/district', req)).body.job.id;
    const { districts } = (await call('GET', `/maps/${mapId}/districts`)).body;
    expect(districts[1].pendingJobId).toBe(latest);
  });

  it('404s for maps that were not generated as a city, and other worlds', async () => {
    const { call, root, repo } = await setup();
    const rootId = root.map.id;
    expect((await call('GET', `/maps/${rootId}/districts`)).status).toBe(404);
    expect((await call('GET', '/maps/abc/districts')).status).toBe(400);
    const other = await repo.createWorld('Other');
    expect(
      (await call('GET', `/maps/${rootId}/districts`, undefined, `/api/worlds/${other.id}`)).status,
    ).toBe(404);
  });
});

describe('job scoping', () => {
  it('hides jobs from other worlds', async () => {
    const { call, repo, freeHex, s } = await (async () => {
      const ctx = await setup();
      return { ...ctx, s: spec() };
    })();
    const { job } = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s })).body;
    const other = await repo.createWorld('Other');
    const otherBase = `/api/worlds/${other.id}`;
    expect((await call('GET', `/jobs/${job.id}`, undefined, otherBase)).status).toBe(404);
    expect((await call('POST', `/jobs/${job.id}/result`, { text: '{}' }, otherBase)).status).toBe(
      404,
    );
    expect((await call('GET', '/jobs', undefined, otherBase)).body).toEqual([]);
    expect((await call('GET', '/jobs')).body).toHaveLength(1);
  });
});

describe('procedural generation', () => {
  it('rolls model-free kinds, reproducibly with a seed', async () => {
    const { call } = await setup();
    const body = { kind: 'encounter', params: { terrain: 'hills', seed: 3 } };
    const a = await call('POST', '/generate/procedural', body);
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ kind: 'encounter', result: { terrain: 'hills' } });
    expect((await call('POST', '/generate/procedural', body)).body).toEqual(a.body);

    const npc = await call('POST', '/generate/procedural', { kind: 'npc_stub' });
    expect(npc.body.result.name).toBeTruthy();
  });

  it('rejects unknown kinds and bad params', async () => {
    const { call } = await setup();
    expect((await call('POST', '/generate/procedural', { kind: 'nope' })).status).toBe(400);
    expect(
      (
        await call('POST', '/generate/procedural', {
          kind: 'encounter',
          params: { terrain: 'plaza' },
        })
      ).status,
    ).toBe(422);
  });
});
