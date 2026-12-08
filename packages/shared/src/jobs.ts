import { z } from 'zod';
import { CITY_SPEC_KEYS, CitySpecInputSchema, CitySpecSchema } from './city-spec';

// ---- Generation jobs: request and response shapes ----

export const JOB_KINDS = ['city_overview', 'district'] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export const JOB_STATUSES = ['pending', 'imported', 'failed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

const seed = z.number().int().min(0).max(0x7fffffff).optional();

export const RollSpecRequestSchema = z.object({
  input: CitySpecInputSchema.default({}),
  seed,
  /** The hex the city will go on; its terrain sets the default climate. */
  hexId: z.number().int().optional(),
});

export const RerollSpecRequestSchema = z.object({
  spec: CitySpecSchema,
  keys: z.array(z.enum(CITY_SPEC_KEYS)).min(1),
  seed,
});

export const CreateCityJobRequestSchema = z.object({
  hexId: z.number().int(),
  /** Further hexes of the same parent map that make up the city's footprint. */
  extraHexIds: z.array(z.number().int()).optional(),
  spec: CitySpecSchema,
});

export const CreateDistrictJobRequestSchema = z.object({
  /** The imported city overview job this district belongs to. */
  parentJobId: z.number().int(),
  districtIndex: z.number().int().min(0),
});

/** What the DM pastes back: raw model text, or JSON that was already parsed. */
export const SubmitResultRequestSchema = z
  .object({
    text: z.string().min(1).optional(),
    result: z.unknown().optional(),
  })
  .refine((b) => b.text !== undefined || b.result !== undefined, {
    message: 'Provide `text` or `result`',
  });

export interface JobDto {
  id: number;
  kind: JobKind;
  status: JobStatus;
  /** City job: the hex the city goes on. District job: the anchor hex it opens from. */
  hexId: number | null;
  parentJobId: number | null;
  promptVersion: string | null;
  createdAt: string;
}

export interface JobDetailDto extends JobDto {
  prompt: string;
}

// ---- Districts of a generated city ----

export type DistrictStatus = 'not_generated' | 'pending' | 'generated';

export interface DistrictDto {
  /** Index into the city spec's districts; what `CreateDistrictJobRequest` takes. */
  index: number;
  name: string;
  character: string;
  affluence: string;
  density: string;
  /** What the city overview said about it. */
  summary: string;
  /** The hex on the city map that opens this district. */
  anchorHexId: number;
  status: DistrictStatus;
  /** The district's map, once generated. */
  mapId: number | null;
  /** Latest unfinished prompt for it, so the DM can pick up where they left off. */
  pendingJobId: number | null;
}

export interface CityDistrictsDto {
  /** The imported overview job: the `parentJobId` for new district jobs. */
  overviewJobId: number;
  districts: DistrictDto[];
}

// ---- Model output parsing ----

/**
 * Pulls the JSON object out of pasted model output. Tolerates a code fence and chatty text
 * around the object, since models add them even when told not to.
 */
export function parseModelJson(
  text: string,
): { ok: true; value: unknown } | { ok: false; error: string } {
  let body = text.trim();
  const fenced = body.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) body = fenced[1]!.trim();
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start === -1 || end <= start) return { ok: false, error: 'No JSON object found in the text' };
  try {
    return { ok: true, value: JSON.parse(body.slice(start, end + 1)) };
  } catch (e) {
    return { ok: false, error: `Invalid JSON: ${(e as Error).message}` };
  }
}
