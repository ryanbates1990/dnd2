import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { type CitySpec, rollCitySpec } from '@dnd/shared';
import { createApp } from './app';
import { openDb } from './db/db';
import { createQueue } from './queue';
import { createRepo } from './repo';
import { seedIfEmpty } from './seed';
import { createGeneration } from './generation';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'dnd-queue-'));
  dirs.push(dir);
  const queue = createQueue(dir);
  const db = await openDb(':memory:');
  const repo = createRepo(db);
  await seedIfEmpty(repo);
  const worldId = (await repo.listWorlds())[0]!.id;
  const app = createApp(repo, { queue });
  const gen = createGeneration(repo, queue);
  const rootId = (await repo.rootMapId(worldId))!;
  const freeHex = (await repo.getMapDetail(worldId, rootId))!.hexes.find(
    (h) => h.childMapId == null,
  )!;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(`/api/worlds/${worldId}${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    });
    return { status: res.status, body: await res.json() };
  };
  /** Drops a result file the way the runner does, aged past the settle window. */
  const dropResult = (jobId: number, contents: unknown) => {
    const path = join(dir, String(worldId), 'results', `${jobId}.json`);
    writeFileSync(path, typeof contents === 'string' ? contents : JSON.stringify(contents));
    const old = new Date(Date.now() - 5000);
    utimesSync(path, old, old);
  };
  return { dir, queue, repo, worldId, gen, call, freeHex, dropResult };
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

const overviewFor = (s: CitySpec) => ({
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
});

const districtJson = {
  summary: 'Nets and noise.',
  width: 8,
  height: 6,
  hexes: [{ col: 3, row: 2, terrain: 'building', label: 'The Drowned Rat' }],
};

describe('job files', () => {
  it('writes a job file with frontmatter and the full prompt', async () => {
    const { call, freeHex, queue, worldId, dir } = await setup();
    const res = await call('POST', '/jobs/city', { hexId: freeHex.id, spec: spec() });
    const id = res.body.job.id;
    expect(queue.queued(worldId)).toEqual([`${id}.city_overview.md`]);
    const text = readFileSync(
      join(dir, String(worldId), 'queue', `${id}.city_overview.md`),
      'utf8',
    );
    expect(text).toMatch(
      new RegExp(`^---\\nid: ${id}\\nworld: ${worldId}\\nkind: city_overview\\n`),
    );
    expect(text).toContain('skill: gen-city-overview');
    expect(text).toMatch(new RegExp(`\nresult: .*${worldId}/results/${id}\.json\n`));
    expect(text).toContain(res.body.prompt);
  });
});

describe('ingesting result files', () => {
  it('imports a result, archives it and removes the job file', async () => {
    const { call, freeHex, queue, worldId, gen, dropResult, dir } = await setup();
    const s = spec();
    const id = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s })).body.job.id;
    // Fenced and chatty is fine: the same parser as the paste flow.
    dropResult(id, 'Here you go:\n```json\n' + JSON.stringify(overviewFor(s)) + '\n```');

    expect(await gen.ingestResults(worldId)).toEqual([{ jobId: id, ok: true }]);
    expect(queue.queued(worldId)).toEqual([]);
    expect(existsSync(join(dir, String(worldId), 'done', `${id}.json`))).toBe(true);
    expect((await call('GET', `/jobs/${id}`)).body.status).toBe('imported');
    expect(await gen.ingestResults(worldId)).toEqual([]);
  });

  it('rejects a bad result with an error file, counts the attempt, then accepts a fix', async () => {
    const { call, freeHex, worldId, gen, dropResult, dir, queue } = await setup();
    const s = spec();
    const id = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s })).body.job.id;

    dropResult(id, '{"name": "Saltmere"}');
    const [report] = await gen.ingestResults(worldId);
    expect(report).toMatchObject({ jobId: id, ok: false, error: 'Invalid city overview' });
    const errorFile = join(dir, String(worldId), 'failed', `${id}.error.md`);
    expect(readFileSync(errorFile, 'utf8')).toContain('Invalid city overview');
    expect(existsSync(join(dir, String(worldId), 'results', `${id}.json`))).toBe(false);
    const job = (await call('GET', `/jobs/${id}`)).body;
    expect(job).toMatchObject({ status: 'pending', attempts: 1 });
    expect(job.lastError).toContain('Invalid city overview');
    expect(queue.queued(worldId)).toHaveLength(1); // still waiting for a good result

    dropResult(id, overviewFor(s));
    expect(await gen.ingestResults(worldId)).toEqual([{ jobId: id, ok: true }]);
    expect(existsSync(errorFile)).toBe(false);
    expect((await call('GET', `/jobs/${id}`)).body).toMatchObject({
      status: 'imported',
      lastError: null,
    });
  });

  it('leaves a file alone until it has settled', async () => {
    const { call, freeHex, worldId, queue } = await setup();
    const id = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: spec() })).body.job.id;
    writeFileSync(join(queue.dir, String(worldId), 'results', `${id}.json`), '{');
    expect(queue.pendingResults(worldId)).toEqual([]);
    expect(queue.pendingResults(worldId, Date.now() + 5000)).toHaveLength(1);
  });

  it('is triggered by the ingest endpoint', async () => {
    const { call, freeHex, dropResult } = await setup();
    const s = spec();
    const id = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s })).body.job.id;
    dropResult(id, overviewFor(s));
    const res = await call('POST', '/queue/ingest');
    expect(res.body.results).toEqual([{ jobId: id, ok: true }]);
  });
});

describe('cascade', () => {
  it('queues one district job per district when the city asks to expand', async () => {
    const { call, freeHex, worldId, gen, dropResult, queue } = await setup();
    const s = spec();
    const created = await call('POST', '/jobs/city', {
      hexId: freeHex.id,
      spec: s,
      expand: 'next-level',
    });
    const id = created.body.job.id;
    const submitted = await call('POST', `/jobs/${id}/result`, { result: overviewFor(s) });
    expect(submitted.status).toBe(201);
    expect(submitted.body.children.map((j: { kind: string }) => j.kind)).toEqual([
      'district',
      'district',
    ]);
    expect(submitted.body.children[0]).toMatchObject({ parentJobId: id, status: 'pending' });
    expect(queue.queued(worldId).filter((f) => f.endsWith('.district.md'))).toHaveLength(2);

    // The runner picks the children up in order, and importing them completes the city.
    const [d1, d2] = submitted.body.children;
    dropResult(d1.id, districtJson);
    dropResult(d2.id, districtJson);
    expect(await gen.ingestResults(worldId)).toEqual([
      { jobId: d1.id, ok: true },
      { jobId: d2.id, ok: true },
    ]);
    expect(queue.queued(worldId)).toEqual([]);
  });

  it('does not cascade by default', async () => {
    const { call, freeHex } = await setup();
    const s = spec();
    const id = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s })).body.job.id;
    const submitted = await call('POST', `/jobs/${id}/result`, { result: overviewFor(s) });
    expect(submitted.body.children).toEqual([]);
  });
});

describe('cancel and retry', () => {
  it('titles jobs after what they generate', async () => {
    const { call, freeHex } = await setup();
    const id = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: spec() })).body.job.id;
    const listed = (await call('GET', '/jobs')).body;
    expect(listed.find((j: { id: number }) => j.id === id)).toMatchObject({ title: 'Saltmere' });
  });

  it('cancels a pending job and removes its job file', async () => {
    const { call, freeHex, queue, worldId } = await setup();
    const id = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: spec() })).body.job.id;
    expect((await call('POST', `/jobs/${id}/cancel`)).body).toEqual({ id, status: 'cancelled' });
    expect(queue.queued(worldId)).toEqual([]);
    expect((await call('POST', `/jobs/${id}/cancel`)).status).toBe(409);
    expect((await call('POST', `/jobs/${id}/retry`)).status).toBe(409);
    expect((await call('POST', '/jobs/999/cancel')).status).toBe(404);
  });

  it('does not cancel an imported job', async () => {
    const { call, freeHex } = await setup();
    const s = spec();
    const id = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: s })).body.job.id;
    await call('POST', `/jobs/${id}/result`, { result: overviewFor(s) });
    expect((await call('POST', `/jobs/${id}/cancel`)).status).toBe(409);
  });

  it('retries from scratch: clears the error, rewrites a deleted job file', async () => {
    const { call, freeHex, queue, worldId, gen, dropResult, dir } = await setup();
    const id = (await call('POST', '/jobs/city', { hexId: freeHex.id, spec: spec() })).body.job.id;
    dropResult(id, '{"name": "x"}');
    await gen.ingestResults(worldId);
    expect((await call('GET', `/jobs/${id}`)).body.attempts).toBe(1);
    rmSync(join(dir, String(worldId), 'queue'), { recursive: true });
    expect(queue.queued(worldId)).toEqual([]);

    expect((await call('POST', `/jobs/${id}/retry`)).body).toEqual({ id, status: 'pending' });
    expect((await call('GET', `/jobs/${id}`)).body).toMatchObject({ attempts: 0, lastError: null });
    expect(queue.queued(worldId)).toEqual([`${id}.city_overview.md`]);
    expect(existsSync(join(dir, String(worldId), 'failed', `${id}.error.md`))).toBe(false);
  });
});
