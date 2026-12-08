import {
  type CitySpec,
  type CitySpecInput,
  type CitySpecKey,
  CityOverviewImportSchema,
  CitySpecSchema,
  DistrictImportSchema,
  type CityDistrictsDto,
  type DistrictDto,
  type JobDto,
  parseModelJson,
  rerollCitySpec,
  rollCitySpec,
} from '@dnd/shared';
import { buildCityOverviewPrompt, buildDistrictPrompt } from './prompts';
import type { JobRecord, Repo } from './repo';

/**
 * The offline generation flow: roll a spec, create a job (which carries the prompt for the DM to
 * run elsewhere), then submit the model's JSON, which is validated and imported as one undoable
 * version. Nothing here calls a model.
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

export function createGeneration(repo: Repo) {
  return {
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
      req: { hexId: number; extraHexIds?: number[]; spec: CitySpec },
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
      const job = await repo.createJob(worldId, {
        kind: 'city_overview',
        hexId: hex.id,
        params: { spec: req.spec, extraHexIds },
        prompt: built.prompt,
        promptVersion: built.version,
      });
      return { ok: true, job, prompt: built.prompt, width: built.width, height: built.height };
    },

    /** Pass 2 job: the prompt for one district, once the overview has been imported. */
    async createDistrictJob(
      worldId: number,
      req: { parentJobId: number; districtIndex: number },
    ): Promise<Outcome<{ job: JobDto; prompt: string; width: number; height: number }>> {
      const parent = await repo.getJob(worldId, req.parentJobId);
      if (!parent) return fail(404, `Job ${req.parentJobId} not found`);
      if (parent.kind !== 'city_overview') return fail(422, 'Parent job is not a city overview');
      if (parent.status !== 'imported' || parent.result == null) {
        return fail(409, 'Import the city overview before generating its districts');
      }

      const spec = storedSpec(parent);
      const district = spec.districts[req.districtIndex];
      if (!district) return fail(404, `The city has no district ${req.districtIndex}`);

      const overview = CityOverviewImportSchema.parse(JSON.parse(parent.result));
      const cityMapId = Number(parent.params.mapId);
      const entry = overview.districts.find((d) => d.name === district.name)!;
      const anchor = await repo.findHexByCell(worldId, cityMapId, entry.anchor);
      if (!anchor) return fail(404, `Anchor hex for ${district.name} not found`);
      if (anchor.childMapId != null) return fail(409, `${district.name} already has a map`);

      const built = buildDistrictPrompt(spec, req.districtIndex, {
        seeds: await repo.getSeedTexts(worldId, spec.storySeedIds),
        overviewSummary: entry.summary,
        neighbourSummaries: Object.fromEntries(
          overview.districts.filter((d) => d.summary).map((d) => [d.name, d.summary]),
        ),
      });
      const job = await repo.createJob(worldId, {
        kind: 'district',
        hexId: anchor.id,
        parentJobId: parent.id,
        params: { spec, districtIndex: req.districtIndex, cityMapId },
        prompt: built.prompt,
        promptVersion: built.version,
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
          summary: entry.summary,
          anchorHexId: anchor.id,
          status: anchor.childMapId != null ? 'generated' : pending ? 'pending' : 'not_generated',
          mapId: anchor.childMapId,
          pendingJobId: anchor.childMapId != null ? null : (pending?.id ?? null),
        });
      }
      return { ok: true, overviewJobId: job.id, districts };
    },

    /** Validate and import what the model returned for a job. Safe to retry after a failure. */
    async submitResult(
      worldId: number,
      jobId: number,
      body: { text?: string; result?: unknown },
    ): Promise<Outcome<{ mapId: number }>> {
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
        const extra = Array.isArray(job.params.extraHexIds)
          ? job.params.extraHexIds.map(Number)
          : [];
        const mapId = await repo.importCityOverview(worldId, job.hexId, spec, parsed.data, extra);
        if (typeof mapId === 'object') return fail(422, mapId.error);
        await repo.markJobImported(worldId, job.id, stored, { mapId });
        return { ok: true, mapId };
      }

      if (job.kind === 'district') {
        const parsed = DistrictImportSchema.safeParse(value);
        if (!parsed.success) return fail(422, 'Invalid district', parsed.error.issues);
        const name = spec.districts[Number(job.params.districtIndex)]?.name;
        if (!name) return fail(422, 'Job refers to a district the spec no longer has');
        const mapId = await repo.importDistrict(worldId, job.hexId, name, parsed.data);
        if (typeof mapId === 'object') return fail(422, mapId.error);
        await repo.markJobImported(worldId, job.id, stored, { mapId });
        return { ok: true, mapId };
      }

      return fail(422, `Unsupported job kind ${job.kind}`);
    },
  };
}

export type Generation = ReturnType<typeof createGeneration>;
