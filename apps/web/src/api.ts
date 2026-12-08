import type { HexDto, HexPatch, MapDetailDto } from '@dnd/shared';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const api = {
  rootMapId: () => request<{ id: number }>('/api/maps/root').then((r) => r.id),
  getMap: (id: number) => request<MapDetailDto>(`/api/maps/${id}`),
  patchHex: (id: number, patch: HexPatch) =>
    request<HexDto>(`/api/hexes/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
};
