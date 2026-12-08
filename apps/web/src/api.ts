import type { ChangesetDto, HexDto, HexPatch, MapDetailDto, WorldDto } from '@dnd/shared';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${await res.text()}`);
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

export const api = {
  rootMapId: async () => (await request<{ id: number }>(await w('/maps/root'))).id,
  getMap: async (id: number) => request<MapDetailDto>(await w(`/maps/${id}`)),
  patchHex: async (id: number, patch: HexPatch) =>
    request<HexDto>(await w(`/hexes/${id}`), { method: 'PATCH', body: JSON.stringify(patch) }),
  history: async () => request<ChangesetDto[]>(await w('/history')),
  savePoint: (label: string) => post<{ seq: number }>('/history/save-point', { label }),
  undo: (seq: number) => post<{ seq: number }>(`/history/${seq}/undo`),
  rollbackTo: (toSeq: number) => post<{ seq: number }>('/history/rollback', { toSeq }),
};
