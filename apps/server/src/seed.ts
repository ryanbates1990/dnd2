import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CityImportSchema, type Terrain, offsetToAxial } from '@dnd/shared';
import type { Repo } from './repo';

const here = dirname(fileURLToPath(import.meta.url));

/** Tiny deterministic PRNG so the seeded world is the same every time. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
  hexes[idx] = { ...cityHex, terrain: 'plains', label: 'Brindlemark', notes: 'River-port town.' };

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
  const result = await repo.importCity(worldId, parent.id, city);
  if (typeof result === 'object') throw new Error(`Seed city import failed: ${result.error}`);

  // Start with the city hex and its surroundings revealed.
  await repo.patchHex(worldId, parent.id, { revealed: true });
  console.log('[seed] created world map and sample city');
}
