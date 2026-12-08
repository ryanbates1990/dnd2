import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  HexPatchSchema,
  ImportCityRequestSchema,
  RollbackRequestSchema,
  SavePointRequestSchema,
} from '@dnd/shared';
import type { Repo } from './repo';

const STATUS = { not_found: 404, conflict: 409, pruned: 410 } as const;

export function createApp(repo: Repo) {
  const app = new Hono();
  app.use('/api/*', cors());

  app.get('/api/health', (c) => c.json({ ok: true }));

  app.get('/api/worlds', async (c) => c.json(await repo.listWorlds()));

  // Everything else lives under a world. Auth will later check the caller can access it.
  const world = new Hono();

  world.use('*', async (c, next) => {
    const worldId = Number(c.req.param('worldId'));
    if (!Number.isInteger(worldId)) return c.json({ error: 'Bad world id' }, 400);
    if (!(await repo.worldExists(worldId))) return c.json({ error: 'World not found' }, 404);
    await next();
  });

  const ids = (c: { req: { param: (k: string) => string } }) => ({
    worldId: Number(c.req.param('worldId')),
    id: Number(c.req.param('id')),
  });

  world.get('/maps/root', async (c) => {
    const id = await repo.rootMapId(ids(c).worldId);
    return id == null ? c.json({ error: 'No maps' }, 404) : c.json({ id });
  });

  world.get('/maps/:id', async (c) => {
    const { worldId, id } = ids(c);
    if (!Number.isInteger(id)) return c.json({ error: 'Bad id' }, 400);
    const detail = await repo.getMapDetail(worldId, id);
    return detail ? c.json(detail) : c.json({ error: 'Map not found' }, 404);
  });

  world.patch('/hexes/:id', async (c) => {
    const { worldId, id } = ids(c);
    if (!Number.isInteger(id)) return c.json({ error: 'Bad id' }, 400);
    const parsed = HexPatchSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid body', issues: parsed.error.issues }, 400);
    const result = await repo.patchHex(worldId, id, parsed.data);
    if ('error' in result) {
      return result.error === 'conflict'
        ? c.json({ error: 'Hex was changed by someone else; reload and retry' }, 409)
        : c.json({ error: 'Hex not found' }, 404);
    }
    return c.json(result);
  });

  /** Import a generated city (output of a generation skill) under a hex. */
  world.post('/import/city', async (c) => {
    const parsed = ImportCityRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid city', issues: parsed.error.issues }, 400);
    const result = await repo.importCity(ids(c).worldId, parsed.data.parentHexId, parsed.data.city);
    if (typeof result === 'object') return c.json({ error: result.error }, 422);
    return c.json({ mapId: result }, 201);
  });

  // ---- Version history ----

  world.get('/history', async (c) => c.json(await repo.history.list(ids(c).worldId)));

  world.post('/history/save-point', async (c) => {
    const parsed = SavePointRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid body', issues: parsed.error.issues }, 400);
    return c.json(await repo.history.savePoint(ids(c).worldId, parsed.data.label), 201);
  });

  world.post('/history/rollback', async (c) => {
    const parsed = RollbackRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid body', issues: parsed.error.issues }, 400);
    const res = await repo.history.rollbackTo(ids(c).worldId, parsed.data.toSeq);
    return res.ok ? c.json({ seq: res.seq }) : c.json({ error: res.error }, STATUS[res.kind]);
  });

  world.post('/history/:seq/undo', async (c) => {
    const seq = Number(c.req.param('seq'));
    if (!Number.isInteger(seq)) return c.json({ error: 'Bad version' }, 400);
    const res = await repo.history.undo(ids(c).worldId, seq);
    return res.ok ? c.json({ seq: res.seq }) : c.json({ error: res.error }, STATUS[res.kind]);
  });

  app.route('/api/worlds/:worldId', world);

  return app;
}
