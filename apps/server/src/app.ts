import { type Context, Hono } from 'hono';
import { cors } from 'hono/cors';
import type { z } from 'zod';
import {
  CreateBlankMapRequestSchema,
  MapPatchSchema,
  CreateCityJobRequestSchema,
  CreateDistrictJobRequestSchema,
  HexPatchSchema,
  ImportCityRequestSchema,
  RerollSpecRequestSchema,
  RollSpecRequestSchema,
  RollbackRequestSchema,
  SavePointRequestSchema,
  SubmitResultRequestSchema,
} from '@dnd/shared';
import { type Failure, createGeneration } from './generation';
import type { Repo } from './repo';

const STATUS = { not_found: 404, conflict: 409, pruned: 410 } as const;

export function createApp(repo: Repo) {
  const gen = createGeneration(repo);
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

  /** Status of each district of a generated city. */
  world.get('/maps/:id/districts', async (c) => {
    const { worldId, id } = ids(c);
    if (!Number.isInteger(id)) return c.json({ error: 'Bad id' }, 400);
    const res = await gen.listDistricts(worldId, id);
    return res.ok
      ? c.json({ overviewJobId: res.overviewJobId, districts: res.districts })
      : failure(c, res);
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

  /** Entering an unexplored world hex creates its (empty) region map; idempotent. */
  world.post('/hexes/:id/region', async (c) => {
    const { worldId, id } = ids(c);
    if (!Number.isInteger(id)) return c.json({ error: 'Bad id' }, 400);
    const result = await repo.createRegion(worldId, id);
    if (typeof result === 'object') return c.json({ error: result.error }, 404);
    return c.json({ mapId: result }, 201);
  });

  /** Create an empty child map (region under a world hex, district under a city hex). */
  world.post('/hexes/:id/map', async (c) => {
    const { worldId, id } = ids(c);
    if (!Number.isInteger(id)) return c.json({ error: 'Bad id' }, 400);
    const text = await c.req.text();
    let json: unknown = {};
    if (text.trim()) {
      try {
        json = JSON.parse(text);
      } catch {
        return c.json({ error: 'Invalid JSON' }, 400);
      }
    }
    const parsed = CreateBlankMapRequestSchema.safeParse(json);
    if (!parsed.success) return c.json({ error: 'Invalid body', issues: parsed.error.issues }, 400);
    const result = await repo.createBlankChild(worldId, id, parsed.data);
    if (typeof result === 'object') {
      const status = { not_found: 404, conflict: 409, invalid: 422 } as const;
      return c.json({ error: result.error }, status[result.kind]);
    }
    return c.json({ mapId: result }, 201);
  });

  world.patch('/maps/:id', async (c) => {
    const { worldId, id } = ids(c);
    if (!Number.isInteger(id)) return c.json({ error: 'Bad id' }, 400);
    const parsed = MapPatchSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid body', issues: parsed.error.issues }, 400);
    const result = await repo.patchMap(worldId, id, parsed.data);
    if ('error' in result) {
      return result.error === 'conflict'
        ? c.json({ error: 'Map was changed by someone else; reload and retry' }, 409)
        : c.json({ error: 'Map not found' }, 404);
    }
    return c.json(result);
  });

  /** Import a generated city (output of a generation skill) under a hex. */
  world.post('/import/city', async (c) => {
    const parsed = ImportCityRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid city', issues: parsed.error.issues }, 400);
    const result = await repo.importCity(
      ids(c).worldId,
      parsed.data.parentHexId,
      parsed.data.city,
      parsed.data.extraHexIds,
    );
    if (typeof result === 'object') return c.json({ error: result.error }, 422);
    return c.json({ mapId: result }, 201);
  });

  // ---- Offline generation: roll a spec, get a prompt job, submit the model's JSON ----

  /** Parses a JSON body, or returns the 400 response to send. */
  const readBody = async <S extends z.ZodTypeAny>(
    c: Context,
    schema: S,
  ): Promise<{ data: z.infer<S> } | { response: Response }> => {
    const parsed = schema.safeParse(await c.req.json().catch(() => null));
    return parsed.success
      ? { data: parsed.data }
      : { response: c.json({ error: 'Invalid body', issues: parsed.error.issues }, 400) };
  };
  const failure = (c: Context, f: Failure) =>
    c.json({ error: f.error, ...(f.issues ? { issues: f.issues } : {}) }, f.status);

  world.post('/generate/city/spec', async (c) => {
    const body = await readBody(c, RollSpecRequestSchema);
    if ('response' in body) return body.response;
    const res = await gen.rollSpec(ids(c).worldId, body.data);
    return res.ok ? c.json({ spec: res.spec }) : failure(c, res);
  });

  world.post('/generate/city/spec/reroll', async (c) => {
    const body = await readBody(c, RerollSpecRequestSchema);
    if ('response' in body) return body.response;
    return c.json({ spec: gen.rerollSpec(body.data).spec });
  });

  world.post('/jobs/city', async (c) => {
    const body = await readBody(c, CreateCityJobRequestSchema);
    if ('response' in body) return body.response;
    const res = await gen.createCityJob(ids(c).worldId, body.data);
    return res.ok ? c.json(res, 201) : failure(c, res);
  });

  world.post('/jobs/district', async (c) => {
    const body = await readBody(c, CreateDistrictJobRequestSchema);
    if ('response' in body) return body.response;
    const res = await gen.createDistrictJob(ids(c).worldId, body.data);
    return res.ok ? c.json(res, 201) : failure(c, res);
  });

  world.get('/jobs', async (c) => c.json(await repo.listJobs(ids(c).worldId)));

  world.get('/jobs/:id', async (c) => {
    const { worldId, id } = ids(c);
    if (!Number.isInteger(id)) return c.json({ error: 'Bad id' }, 400);
    const job = await repo.getJob(worldId, id);
    if (!job) return c.json({ error: 'Job not found' }, 404);
    const { params: _params, result: _result, ...dto } = job;
    return c.json(dto);
  });

  world.post('/jobs/:id/result', async (c) => {
    const { worldId, id } = ids(c);
    if (!Number.isInteger(id)) return c.json({ error: 'Bad id' }, 400);
    const body = await readBody(c, SubmitResultRequestSchema);
    if ('response' in body) return body.response;
    const res = await gen.submitResult(worldId, id, body.data);
    return res.ok ? c.json({ mapId: res.mapId }, 201) : failure(c, res);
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
