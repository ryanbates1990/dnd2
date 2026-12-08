import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HexPatchSchema, ImportCityRequestSchema } from '@dnd/shared';
import type { Repo } from './repo';

export function createApp(repo: Repo) {
  const app = new Hono();
  app.use('/api/*', cors());

  app.get('/api/health', (c) => c.json({ ok: true }));

  app.get('/api/maps/root', async (c) => {
    const id = await repo.rootMapId();
    return id == null ? c.json({ error: 'No maps' }, 404) : c.json({ id });
  });

  app.get('/api/maps/:id', async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) return c.json({ error: 'Bad id' }, 400);
    const detail = await repo.getMapDetail(id);
    return detail ? c.json(detail) : c.json({ error: 'Map not found' }, 404);
  });

  app.patch('/api/hexes/:id', async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) return c.json({ error: 'Bad id' }, 400);
    const parsed = HexPatchSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid body', issues: parsed.error.issues }, 400);
    const hex = await repo.patchHex(id, parsed.data);
    return hex ? c.json(hex) : c.json({ error: 'Hex not found' }, 404);
  });

  /** Import a generated city (output of a generation skill) under a hex. */
  app.post('/api/import/city', async (c) => {
    const parsed = ImportCityRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid city', issues: parsed.error.issues }, 400);
    const result = await repo.importCity(parsed.data.parentHexId, parsed.data.city);
    if (typeof result === 'object') return c.json({ error: result.error }, 422);
    return c.json({ mapId: result }, 201);
  });

  return app;
}
