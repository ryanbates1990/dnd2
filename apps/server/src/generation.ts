import {
  type CitySpec,
  type CitySpecInput,
  type CitySpecKey,
  CityOverviewImportSchema,
  CitySpecSchema,
  DistrictImportSchema,
  type CityDistrictsDto,
  type DistrictDto,
  type DistrictOverrides,
  type ExpandMode,
  type JobDto,
  type SubmitResultDto,
  axialToOffset,
  parseModelJson,
  rerollCitySpec,
  rollCitySpec,
} from '@dnd/shared';
import { PROMPTS, type BuiltPrompt, buildCityOverviewPrompt, buildDistrictPrompt } from './prompts';
import type { Queue } from './queue';
import type { JobRecord, Repo } from './repo';

/**
 * The offline generation flow: roll a spec, create a job (which carries the prompt for the DM to
 * run elsewhere, and a job file in the queue when one is configured), then submit the model's JSON,
 * by paste or as a result file, which is validated and imported as one undoable version. An import
 * can queue child jobs. Nothing here calls a model.
 */

export type Failure = {
  ok: false;
  status: 400 | 404 | 409 | 422;
  error: string;
  issues?: unknown;
};
export type Outcome<T> = ({ ok: true } & T) | Failure;

const fail = (status: Failure['status'], error: string, issues?: unknown): Failure => ({
  ok: false,
  status,
  error,
  issues,
});

const newSeed = () => Math.floor(Math.random() * 0x7fffffff);

/** Specs we stored ourselves, so a parse failure means a bug or manual DB edit, not user input. */
const storedSpec = (job: JobRecord): CitySpec => CitySpecSchema.parse(job.params.spec);

export interface IngestReport {
  jobId: number;
  ok: boolean;
  /** Why the result was rejected. */
  error?: string;
}

export function createGeneration(repo: Repo, queue?: Queue) {
  /** Stores a job and, when a queue is configured, writes its job file for the runner. */
  async function enqueue(
    worldId: number,
    args: {
      kind: keyof typeof PROMPTS;
      hexId: number;
      parentJobId?: number;
      params: unknown;
      built: BuiltPrompt;
    },
  ): Promise<JobDto> {
    const job = await repo.createJob(worldId, {
      kind: args.kind,
      hexId: args.hexId,
      parentJobId: args.parentJobId,
      params: args.params,
      prompt: args.built.prompt,
      promptVersion: args.built.version,
    });
    queue?.writeJob(worldId, {
      id: job.id,
      kind: args.kind,
      skill: PROMPTS[args.kind].skill,
      version: args.built.version,
      parentJobId: job.parentJobId,
      prompt: args.built.prompt,
    });
    return job;
  }

  /** The importers, one per job kind: land a validated result and say what to queue next. */
  async function importResult(
    worldId: number,
    jobId: number,
    body: { text?: string; result?: unknown },
  ): Promise<Outcome<SubmitResultDto>> {
    const job = await repo.getJob(worldId, jobId);
    if (!job) return fail(404, `Job ${jobId} not found`);
    if (job.status === 'imported') return fail(409, 'This job has already been imported');

    let value: unknown = body.result;
    if (body.text !== undefined) {
      const parsed = parseModelJson(body.text);
      if (!parsed.ok) return fail(422, parsed.error);
      value = parsed.value;
    }
    const stored = JSON.stringify(value);
    if (job.hexId == null) return fail(422, 'Job has no target hex');
    const spec = storedSpec(job);

    if (job.kind === 'city_overview') {
      const parsed = CityOverviewImportSchema.safeParse(value);
      if (!parsed.success) return fail(422, 'Invalid city overview', parsed.error.issues);
      const extra = Array.isArray(job.params.extraHexIds) ? job.params.extraHexIds.map(Number) : [];
      const mapId = await repo.importCityOverview(worldId, job.hexId, spec, parsed.data, extra);
      if (typeof mapId === 'object') return fail(422, mapId.error);
      await repo.markJobImported(worldId, job.id, stored, { mapId });
      const children =
        job.params.expand === 'next-level' ? await queueDistricts(worldId, job.id, spec) : [];
      return { ok: true, mapId, children };
    }

    if (job.kind === 'district') {
      const parsed = DistrictImportSchema.safeParse(value);
      if (!parsed.success) return fail(422, 'Invalid district', parsed.error.issues);
      const name = spec.districts[Number(job.params.districtIndex)]?.name;
      if (!name) return fail(422, 'Job refers to a district the spec no longer has');
      const shape = Array.isArray(job.params.shape)
        ? (job.params.shape as { col: number; row: number }[])
        : undefined;
      const mapId = await repo.importDistrict(worldId, job.hexId, name, parsed.data, shape);
      if (typeof mapId === 'object') return fail(422, mapId.error);
      await repo.markJobImported(worldId, job.id, stored, { mapId });
      return { ok: true, mapId, children: [] };
    }

    return fail(422, `Unsupported job kind ${job.kind}`);
  }

  /** The cascade: one district job per district of a freshly imported overview. */
  async function queueDistricts(worldId: number, overviewJobId: number, spec: CitySpec) {
    const children: JobDto[] = [];
    for (const index of spec.districts.keys()) {
      const res = await service.createDistrictJob(worldId, {
        parentJobId: overviewJobId,
        districtIndex: index,
      });
      if (res.ok) children.push(res.job); // A district that can't be queued stays openable by hand.
    }
    return children;
  }

  const service = {
    async rollSpec(
      worldId: number,
      req: { input: CitySpecInput; seed?: number; hexId?: number },
    ): Promise<Outcome<{ spec: CitySpec }>> {
      let terrain;
      if (req.hexId !== undefined) {
        const hex = await repo.getHexDto(worldId, req.hexId);
        if (!hex) return fail(404, `Hex ${req.hexId} not found`);
        terrain = hex.terrain;
      }
      return { ok: true, spec: rollCitySpec(req.input, req.seed ?? newSeed(), { terrain }) };
    },

    rerollSpec(req: { spec: CitySpec; keys: CitySpecKey[]; seed?: number }) {
      return { ok: true as const, spec: rerollCitySpec(req.spec, req.keys, req.seed ?? newSeed()) };
    },

    /** Pass 1 job: the prompt for the city overview. */
    async createCityJob(
      worldId: number,
      req: { hexId: number; extraHexIds?: number[]; spec: CitySpec; expand?: ExpandMode },
    ): Promise<Outcome<{ job: JobDto; prompt: string; width: number; height: number }>> {
      const hex = await repo.getHexDto(worldId, req.hexId);
      if (!hex) return fail(404, `Hex ${req.hexId} not found`);
      if (hex.childMapId != null) return fail(409, 'Hex already has a child map');
      const extraHexIds = req.extraHexIds ?? [];
      if (extraHexIds.length > 0) {
        const footprint = await repo.resolveFootprint(worldId, [req.hexId, ...extraHexIds]);
        if ('error' in footprint) return fail(422, footprint.error);
      }

      const built = buildCityOverviewPrompt(req.spec, {
        seeds: await repo.getSeedTexts(worldId, req.spec.storySeedIds),
        parent: { terrain: hex.terrain, label: hex.label, notes: hex.notes },
      });
      const job = await enqueue(worldId, {
        kind: 'city_overview',
        hexId: hex.id,
        params: { spec: req.spec, extraHexIds, expand: req.expand ?? 'none' },
        built,
      });
      return { ok: true, job, prompt: built.prompt, width: built.width, height: built.height };
    },

    /** Pass 2 job: the prompt for one district, once the overview has been imported. */
    async createDistrictJob(
      worldId: number,
      req: { parentJobId: number; districtIndex: number; overrides?: DistrictOverrides },
    ): Promise<Outcome<{ job: JobDto; prompt: string; width: number; height: number }>> {
      const parent = await repo.getJob(worldId, req.parentJobId);
      if (!parent) return fail(404, `Job ${req.parentJobId} not found`);
      if (parent.kind !== 'city_overview') return fail(422, 'Parent job is not a city overview');
      if (parent.status !== 'imported' || parent.result == null) {
        return fail(409, 'Import the city overview before generating its districts');
      }

      const citySpec = storedSpec(parent);
      if (!citySpec.districts[req.districtIndex]) {
        return fail(404, `The city has no district ${req.districtIndex}`);
      }
      // The DM's changes apply to this job's copy of the spec only; the city's own spec is kept.
      const spec: CitySpec = {
        ...citySpec,
        districts: citySpec.districts.map((d, i) =>
          i === req.districtIndex ? { ...d, ...req.overrides } : d,
        ),
      };
      const district = spec.districts[req.districtIndex]!;

      const overview = CityOverviewImportSchema.parse(JSON.parse(parent.result));
      const cityMapId = Number(parent.params.mapId);
      const entry = overview.districts.find((d) => d.name === district.name)!;
      const anchor = await repo.findHexByCell(worldId, cityMapId, entry.anchor);
      if (!anchor) return fail(404, `Anchor hex for ${district.name} not found`);
      if (anchor.childMapId != null) return fail(409, `${district.name} already has a map`);

      // The district map takes the outline the district has on the city map.
      const city = await repo.getMapDetail(worldId, cityMapId);
      const cityCells = (city?.hexes ?? [])
        .filter((h) => h.district === district.name)
        .map((h) => axialToOffset(h));
      let shape: { col: number; row: number }[] | undefined;
      if (cityCells.length > 0) {
        const minCol = Math.min(...cityCells.map((c) => c.col));
        // Shift rows by an even amount so odd rows stay odd (they sit half a cell right).
        const minRow = Math.min(...cityCells.map((c) => c.row));
        const rowShift = minRow - (minRow & 1);
        shape = cityCells.map((c) => ({ col: c.col - minCol, row: c.row - rowShift }));
      }

      const built = buildDistrictPrompt(spec, req.districtIndex, {
        shape,
        seeds: await repo.getSeedTexts(worldId, spec.storySeedIds),
        overviewSummary: entry.summary,
        established: overview.hexes
          .filter((h) => h.district === district.name && (h.poi || h.label))
          .map((h) => ({
            name: h.poi?.name ?? h.label!,
            kind: h.poi?.kind ?? h.terrain,
            description: h.poi?.description ?? h.notes,
          })),
        neighbourSummaries: Object.fromEntries(
          overview.districts.filter((d) => d.summary).map((d) => [d.name, d.summary]),
        ),
      });
      const job = await enqueue(worldId, {
        kind: 'district',
        hexId: anchor.id,
        parentJobId: parent.id,
        params: { spec, districtIndex: req.districtIndex, cityMapId, shape },
        built,
      });
      return { ok: true, job, prompt: built.prompt, width: built.width, height: built.height };
    },

    /** Where each district of a generated city stands, for the district panel. */
    async listDistricts(worldId: number, mapId: number): Promise<Outcome<CityDistrictsDto>> {
      const job = await repo.findOverviewJob(worldId, mapId);
      if (!job || job.result == null) return fail(404, 'This map was not generated as a city');

      const spec = storedSpec(job);
      const overview = CityOverviewImportSchema.parse(JSON.parse(job.result));
      const children = await repo.listJobsByParent(worldId, job.id);

      const districts: DistrictDto[] = [];
      for (const [index, d] of spec.districts.entries()) {
        const entry = overview.districts.find((o) => o.name === d.name);
        const anchor = entry && (await repo.findHexByCell(worldId, mapId, entry.anchor));
        if (!entry || !anchor) continue; // Can't happen for an imported overview; skip defensively.

        const pending = children
          .filter((c) => c.kind === 'district' && c.hexId === anchor.id && c.status === 'pending')
          .at(-1);
        districts.push({
          index,
          name: d.name,
          character: d.character,
          affluence: d.affluence,
          density: d.density,
          themes: d.themes,
          landmarks: d.landmarks,
          brief: d.brief,
          summary: entry.summary,
          anchorHexId: anchor.id,
          status: anchor.childMapId != null ? 'generated' : pending ? 'pending' : 'not_generated',
          mapId: anchor.childMapId,
          pendingJobId: anchor.childMapId != null ? null : (pending?.id ?? null),
        });
      }
      return { ok: true, overviewJobId: job.id, districts };
    },

    /** Cancels a pending job and takes it out of the runner's queue. */
    async cancelJob(worldId: number, jobId: number): Promise<Outcome<{ job: JobDto }>> {
      const job = await repo.getJob(worldId, jobId);
      if (!job) return fail(404, `Job ${jobId} not found`);
      if (!(await repo.cancelJob(worldId, jobId))) {
        return fail(409, `A ${job.status} job can't be cancelled`);
      }
      queue?.clearJob(worldId, jobId);
      queue?.clearFailure(worldId, jobId);
      return { ok: true, job: (await repo.getJob(worldId, jobId))! };
    },

    /**
     * Puts a pending job back in the runner's queue as new: attempts and the last error are
     * cleared and the job file is rewritten from the stored prompt (it may have been deleted).
     */
    async retryJob(worldId: number, jobId: number): Promise<Outcome<{ job: JobDto }>> {
      const job = await repo.getJob(worldId, jobId);
      if (!job) return fail(404, `Job ${jobId} not found`);
      if (job.status !== 'pending') return fail(409, `A ${job.status} job can't be retried`);
      await repo.resetJobFailure(worldId, jobId);
      queue?.clearFailure(worldId, jobId);
      const def = PROMPTS[job.kind as keyof typeof PROMPTS];
      if (queue && def) {
        queue.writeJob(worldId, {
          id: job.id,
          kind: job.kind,
          skill: def.skill,
          version: job.promptVersion ?? def.version,
          parentJobId: job.parentJobId,
          prompt: job.prompt,
        });
      }
      return { ok: true, job: (await repo.getJob(worldId, jobId))! };
    },

    /** Validate and import what the model returned for a job. Safe to retry after a failure. */
    async submitResult(
      worldId: number,
      jobId: number,
      body: { text?: string; result?: unknown },
    ): Promise<Outcome<SubmitResultDto>> {
      const res = await importResult(worldId, jobId, body);
      if (res.ok) queue?.clearJob(worldId, jobId); // Pasted or filed, the job is done either way.
      // Remember why it was rejected, so whoever retries (the runner skill, or the DM) can see.
      if (!res.ok && res.status === 422) {
        const detail = res.issues
          ? `${res.error}\n${JSON.stringify(res.issues, null, 2)}`
          : res.error;
        await repo.recordJobFailure(worldId, jobId, detail.slice(0, 4000));
      }
      return res;
    },

    /**
     * Imports every result file the runner has dropped in `results/`, oldest job first. Imported
     * results are archived; rejected ones are moved to `failed/` with the reason beside them. Run
     * by the server on a timer, by `POST /queue/ingest`, and by `npm run gen:import`.
     */
    async ingestResults(worldId: number): Promise<IngestReport[]> {
      if (!queue) return [];
      const reports: IngestReport[] = [];
      for (const file of queue.pendingResults(worldId)) {
        const res = await service.submitResult(worldId, file.jobId, {
          text: queue.readResult(file),
        });
        if (res.ok) {
          queue.markDone(worldId, file);
          reports.push({ jobId: file.jobId, ok: true });
        } else {
          const detail = res.issues
            ? `${res.error}\n${JSON.stringify(res.issues, null, 2)}`
            : res.error;
          queue.markFailed(worldId, file, detail);
          reports.push({ jobId: file.jobId, ok: false, error: res.error });
        }
      }
      return reports;
    },
  };
  return service;
}

export type Generation = ReturnType<typeof createGeneration>;
