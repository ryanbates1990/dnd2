import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CityImportSchema, type Terrain, mulberry32, offsetToAxial } from '@dnd/shared';
import type { Repo } from './repo';

const here = dirname(fileURLToPath(import.meta.url));

const WORLD_TERRAINS: Terrain[] = [
  'plains',
  'plains',
  'forest',
  'forest',
  'hills',
  'mountains',
  'swamp',
  'water',
];

/** Seeds a 12x8 world map with one city hex (via the same import path skills will use). */
export async function seedIfEmpty(repo: Repo) {
  if (await repo.hasAnyWorld()) return;

  const { id: worldId } = await repo.createWorld('The Known World');

  const width = 12;
  const height = 8;
  const rand = mulberry32(1337);
  const hexes: { q: number; r: number; terrain: Terrain; label?: string; notes?: string }[] = [];
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const { q, r } = offsetToAxial(col, row);
      const terrain = WORLD_TERRAINS[Math.floor(rand() * WORLD_TERRAINS.length)]!;
      hexes.push({ q, r, terrain });
    }
  }
  const cityHex = offsetToAxial(5, 3);
  const idx = hexes.findIndex((h) => h.q === cityHex.q && h.r === cityHex.r);
  hexes[idx] = { ...cityHex, terrain: 'plains', label: 'Brindle Vale', notes: 'River valley.' };

  const mapId = await repo.createMap(worldId, {
    name: 'The Known World',
    kind: 'world',
    width,
    height,
    summary: 'Starter world map. Replace me!',
    fillTerrain: 'plains',
    hexes,
  });

  const detail = (await repo.getMapDetail(worldId, mapId))!;
  const parent = detail.hexes.find((h) => h.q === cityHex.q && h.r === cityHex.r)!;
  const city = CityImportSchema.parse(
    JSON.parse(readFileSync(resolve(here, '../fixtures/sample-city.json'), 'utf8')),
  );
  const regionId = await repo.createRegion(worldId, parent.id);
  if (typeof regionId === 'object') throw new Error(`Seed region failed: ${regionId.error}`);

  // The sample town sprawls over two neighbouring hexes of the region.
  const region = (await repo.getMapDetail(worldId, regionId))!;
  const at = (col: number, row: number) => {
    const { q, r } = offsetToAxial(col, row);
    return region.hexes.find((h) => h.q === q && h.r === r)!;
  };
  const footprint = [at(7, 5), at(8, 5)];
  const result = await repo.importCity(
    worldId,
    footprint[0]!.id,
    city,
    footprint.slice(1).map((h) => h.id),
  );
  if (typeof result === 'object') throw new Error(`Seed city import failed: ${result.error}`);

  // Players start knowing the home region and the town.
  for (const h of [parent, ...footprint]) await repo.patchHex(worldId, h.id, { revealed: true });
  console.log('[seed] created world map, region and sample city');
}
