import type {
  ChangesetDto,
  ExpandMode,
  CityDistrictsDto,
  CitySpec,
  CitySpecInput,
  CitySpecKey,
  CreateBlankMapRequest,
  DistrictOverrides,
  HexDto,
  HexPatch,
  JobDetailDto,
  JobDto,
  MapDetailDto,
  MapDto,
  MapPatch,
  WorldDto,
} from '@dnd/shared';

/** A non-2xx response. `body` is the server's JSON error (`error`, and Zod `issues` if any). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: { error?: string; issues?: { path: (string | number)[]; message: string }[] },
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    const text = await res.text();
    let body: ApiError['body'] = {};
    try {
      body = JSON.parse(text);
    } catch {
      // Not JSON; the message below still carries the raw text.
    }
    throw new ApiError(res.status, body, `${res.status} ${res.statusText}: ${text}`);
  }
  return res.json() as Promise<T>;
}

// Single-user for now: use the first world. A world picker replaces this once there are several.
let worldIdPromise: Promise<number> | null = null;
const worldId = () =>
  (worldIdPromise ??= request<WorldDto[]>('/api/worlds').then((ws) => {
    if (!ws[0]) throw new Error('No worlds');
    return ws[0].id;
  }));
const w = async (path: string) => `/api/worlds/${await worldId()}${path}`;
const post = async <T>(path: string, body?: unknown) =>
  request<T>(await w(path), {
    method: 'POST',
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export interface CityJobResponse {
  job: JobDto;
  prompt: string;
  width: number;
  height: number;
}

export const api = {
  rootMapId: async () => (await request<{ id: number }>(await w('/maps/root'))).id,
  getMap: async (id: number) => request<MapDetailDto>(await w(`/maps/${id}`)),
  patchHex: async (id: number, patch: HexPatch) =>
    request<HexDto>(await w(`/hexes/${id}`), { method: 'PATCH', body: JSON.stringify(patch) }),
  history: async () => request<ChangesetDto[]>(await w('/history')),
  savePoint: (label: string) => post<{ seq: number }>('/history/save-point', { label }),
  undo: (seq: number) => post<{ seq: number }>(`/history/${seq}/undo`),
  rollbackTo: (toSeq: number) => post<{ seq: number }>('/history/rollback', { toSeq }),

  // City generation (offline: roll a spec, get a prompt, paste the model's JSON back).
  rollSpec: async (req: { input?: CitySpecInput; seed?: number; hexId?: number }) =>
    (await post<{ spec: CitySpec }>('/generate/city/spec', req)).spec,
  rerollSpec: async (req: { spec: CitySpec; keys: CitySpecKey[]; seed?: number }) =>
    (await post<{ spec: CitySpec }>('/generate/city/spec/reroll', req)).spec,
  patchMap: async (id: number, patch: MapPatch) =>
    request<MapDto>(await w(`/maps/${id}`), { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteMap: async (id: number) =>
    request<{ parentMapId: number; deleted: number }>(await w(`/maps/${id}`), {
      method: 'DELETE',
    }),
  createBlankMap: (hexId: number, req: CreateBlankMapRequest) =>
    post<{ mapId: number }>(`/hexes/${hexId}/map`, req),
  createRegion: (hexId: number) => post<{ mapId: number }>(`/hexes/${hexId}/region`),
  createCityJob: (req: {
    hexId: number;
    extraHexIds?: number[];
    spec: CitySpec;
    expand?: ExpandMode;
  }) => post<CityJobResponse>('/jobs/city', req),
  submitResult: (jobId: number, text: string) =>
    post<{ mapId: number }>(`/jobs/${jobId}/result`, { text }),

  // Districts of a generated city.
  getDistricts: async (mapId: number) =>
    request<CityDistrictsDto>(await w(`/maps/${mapId}/districts`)),
  createDistrictJob: (req: {
    parentJobId: number;
    districtIndex: number;
    overrides?: DistrictOverrides;
  }) => post<CityJobResponse>('/jobs/district', req),

  // The queue.
  listJobs: async () => request<JobDto[]>(await w('/jobs')),
  cancelJob: (id: number) => post<{ id: number; status: string }>(`/jobs/${id}/cancel`),
  retryJob: (id: number) => post<{ id: number; status: string }>(`/jobs/${id}/retry`),
  getJob: async (id: number) => request<JobDetailDto>(await w(`/jobs/${id}`)),
};

export type GenerationClient = Pick<
  typeof api,
  'rollSpec' | 'rerollSpec' | 'createCityJob' | 'submitResult'
>;

export type DistrictClient = Pick<typeof api, 'createDistrictJob' | 'getJob' | 'submitResult'>;
