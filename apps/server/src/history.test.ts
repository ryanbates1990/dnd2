import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CityImportSchema } from '@dnd/shared';
import { createApp } from './app';
import { openDb } from './db/db';
import { createRepo } from './repo';
import { seedIfEmpty } from './seed';

const city = () =>
  CityImportSchema.parse(
    JSON.parse(readFileSync(new URL('../fixtures/sample-city.json', import.meta.url), 'utf8')),
  );

async function setup(maxChangesets?: number) {
  const repo = createRepo(await openDb(':memory:'), { maxChangesets });
  await seedIfEmpty(repo);
  const [world] = await repo.listWorlds();
  const worldId = world!.id;
  const rootId = (await repo.rootMapId(worldId))!;
  const root = (await repo.getMapDetail(worldId, rootId))!;
  const freeHex = root.hexes.find((h) => h.childMapId == null)!;
  return { repo, app: createApp(repo), worldId, rootId, root, freeHex };
}

const latestSeq = async (repo: Awaited<ReturnType<typeof setup>>['repo'], worldId: number) =>
  (await repo.history.list(worldId))[0]!.seq;

describe('history', () => {
  it('records the seed as versions', async () => {
    const { repo, worldId } = await setup();
    const labels = (await repo.history.list(worldId)).map((c) => c.label);
    expect(labels).toEqual([
      'Import city: Brindlemark',
      'Create map: Brindle Vale',
      'Create map: The Known World',
    ]);
  });

  it('undoes and redoes a city import as one step', async () => {
    const { repo, worldId, rootId, freeHex } = await setup();
    const mapId = (await repo.importCity(worldId, freeHex.id, city())) as number;
    const seq = await latestSeq(repo, worldId);

    expect(await repo.history.undo(worldId, seq)).toMatchObject({ ok: true });
    expect(await repo.getMapDetail(worldId, mapId)).toBeNull();
    const afterUndo = (await repo.getMapDetail(worldId, rootId))!;
    expect(afterUndo.hexes.find((h) => h.id === freeHex.id)!.childMapId).toBeNull();

    // Undoing the undo is redo.
    const undoSeq = await latestSeq(repo, worldId);
    expect(await repo.history.undo(worldId, undoSeq)).toMatchObject({ ok: true });
    const redone = (await repo.getMapDetail(worldId, mapId))!;
    expect(redone.hexes.length).toBeGreaterThan(0);
    expect(redone.hexes.some((h) => h.poi)).toBe(true);
  });

  it('undoes an edit and refuses to undo one that was edited again', async () => {
    const { repo, worldId, freeHex } = await setup();
    await repo.patchHex(worldId, freeHex.id, { notes: 'one' });
    const first = await latestSeq(repo, worldId);
    await repo.patchHex(worldId, freeHex.id, { notes: 'two' });
    const second = await latestSeq(repo, worldId);

    // Undoing the older edit would clobber the newer one.
    expect(await repo.history.undo(worldId, first)).toMatchObject({ ok: false, kind: 'conflict' });

    expect(await repo.history.undo(worldId, second)).toMatchObject({ ok: true });
    expect(await repo.history.undo(worldId, first)).toMatchObject({ ok: true });
    const hex = (await repo.getMapDetail(worldId, freeHex.mapId))!.hexes.find(
      (h) => h.id === freeHex.id,
    )!;
    expect(hex.notes).toBe('');
  });

  it('does not record fog-of-war toggles, and undo leaves fog alone', async () => {
    const { repo, worldId, freeHex } = await setup();
    const before = await latestSeq(repo, worldId);
    await repo.patchHex(worldId, freeHex.id, { revealed: true });
    expect(await latestSeq(repo, worldId)).toBe(before);

    await repo.patchHex(worldId, freeHex.id, { notes: 'x' });
    await repo.patchHex(worldId, freeHex.id, { revealed: false });
    // The reveal change happened after the edit, but it's untracked so undo still works...
    expect(await repo.history.undo(worldId, await latestSeq(repo, worldId))).toMatchObject({
      ok: true,
    });
    const hex = (await repo.getMapDetail(worldId, freeHex.mapId))!.hexes.find(
      (h) => h.id === freeHex.id,
    )!;
    // ...and restores content without touching fog.
    expect(hex.notes).toBe('');
    expect(hex.revealed).toBe(false);
  });

  it('rolls several versions back as one new version', async () => {
    const { repo, worldId, freeHex } = await setup();
    const target = await latestSeq(repo, worldId);
    await repo.patchHex(worldId, freeHex.id, { notes: 'a' });
    await repo.patchHex(worldId, freeHex.id, { label: 'Lost' });
    await repo.patchHex(worldId, freeHex.id, { notes: 'b' });
    const n = (await repo.history.list(worldId)).length;

    expect(await repo.history.rollbackTo(worldId, target)).toMatchObject({ ok: true });
    expect((await repo.history.list(worldId)).length).toBe(n + 1);
    const hex = (await repo.getMapDetail(worldId, freeHex.mapId))!.hexes.find(
      (h) => h.id === freeHex.id,
    )!;
    expect(hex).toMatchObject({ notes: '', label: null });
  });

  it('keeps only the newest N versions, but never prunes save points', async () => {
    const { repo, worldId, freeHex } = await setup(5);
    const { seq: saved } = await repo.history.savePoint(worldId, 'Keep me');
    for (let i = 0; i < 10; i++) {
      await repo.patchHex(worldId, freeHex.id, { notes: `n${i}` });
    }
    const list = await repo.history.list(worldId);
    expect(list.filter((c) => !c.pinned)).toHaveLength(5);
    expect(list.find((c) => c.seq === saved)).toMatchObject({ pinned: true, changes: 0 });

    // Versions before the retained window can't be rolled back to.
    expect(await repo.history.rollbackTo(worldId, 1)).toMatchObject({
      ok: false,
      kind: 'pruned',
    });
  });

  it('reports unknown versions', async () => {
    const { repo, worldId } = await setup();
    expect(await repo.history.undo(worldId, 9999)).toMatchObject({ ok: false, kind: 'not_found' });
  });
});

describe('world scoping', () => {
  it('hides other worlds rows and history', async () => {
    const { repo, worldId, rootId, freeHex } = await setup();
    const other = await repo.createWorld('Other');

    expect(await repo.getMapDetail(other.id, rootId)).toBeNull();
    expect(await repo.rootMapId(other.id)).toBeNull();
    expect(await repo.patchHex(other.id, freeHex.id, { notes: 'nope' })).toEqual({
      error: 'not_found',
    });
    expect(await repo.importCity(other.id, freeHex.id, city())).toEqual({
      error: `Hex ${freeHex.id} not found`,
    });

    await repo.patchHex(worldId, freeHex.id, { notes: 'mine' });
    expect(await repo.history.list(other.id)).toEqual([]);
    const seq = await latestSeq(repo, worldId);
    expect(await repo.history.undo(other.id, seq)).toMatchObject({ ok: false, kind: 'not_found' });
  });

  it('serves worlds over the API and 404s unknown ones', async () => {
    const { app, worldId } = await setup();
    expect(await (await app.request('/api/worlds')).json()).toEqual([
      { id: worldId, name: 'The Known World' },
    ]);
    expect((await app.request('/api/worlds/999/maps/root')).status).toBe(404);
    expect((await app.request(`/api/worlds/${worldId}/maps/root`)).status).toBe(200);
  });
});

describe('optimistic concurrency', () => {
  it('rejects a write made against a stale revision', async () => {
    const { app, worldId, freeHex } = await setup();
    const patch = (body: unknown) =>
      app.request(`/api/worlds/${worldId}/hexes/${freeHex.id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
      });

    const first = await (await patch({ notes: 'a', expectedRev: freeHex.rev })).json();
    expect(first.rev).toBe(freeHex.rev + 1);
    expect((await patch({ notes: 'b', expectedRev: freeHex.rev })).status).toBe(409);
    expect((await patch({ notes: 'b', expectedRev: first.rev })).status).toBe(200);
  });

  it('exposes undo and rollback over the API', async () => {
    const { app, worldId, freeHex } = await setup();
    const url = (p: string) => `/api/worlds/${worldId}/history${p}`;
    const post = (p: string, body?: unknown) =>
      app.request(url(p), {
        method: 'POST',
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
      });

    await app.request(`/api/worlds/${worldId}/hexes/${freeHex.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ notes: 'x' }),
      headers: { 'content-type': 'application/json' },
    });
    const list = (await (await app.request(url(''))).json()) as { seq: number }[];
    expect((await post(`/${list[0]!.seq}/undo`)).status).toBe(200);
    expect((await post('/9999/undo')).status).toBe(404);
    expect((await post('/save-point', { label: '' })).status).toBe(400);
    expect((await post('/save-point', { label: 'Act 1' })).status).toBe(201);
    expect((await post('/rollback', { toSeq: 0 })).status).toBe(200);
  });
});
