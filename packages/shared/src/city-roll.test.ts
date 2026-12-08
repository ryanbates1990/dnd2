import { describe, expect, it } from 'vitest';
import {
  CITY_SPEC_KEYS,
  CitySpecInputSchema,
  CitySpecSchema,
  type CitySpec,
  type CitySpecInput,
  SIZE_CONFIG,
  SIZES,
  climateFromTerrain,
} from './city-spec';
import { rerollCitySpec, rollCitySpec } from './city-roll';
import { mulberry32, pickWeighted, sample, subRand } from './rng';

const without = (spec: CitySpec, ...keys: string[]) =>
  Object.fromEntries(Object.entries(spec).filter(([k]) => !keys.includes(k)));

describe('rng', () => {
  it('is deterministic and independent per label', () => {
    expect(mulberry32(7)()).toBe(mulberry32(7)());
    expect(subRand(7, 'a')()).toBe(subRand(7, 'a')());
    expect(subRand(7, 'a')()).not.toBe(subRand(7, 'b')());
  });

  it('never picks zero-weight items and samples without repeats', () => {
    const rand = mulberry32(1);
    for (let i = 0; i < 50; i++)
      expect(
        pickWeighted(rand, [
          ['a', 0],
          ['b', 1],
        ]),
      ).toBe('b');
    const s = sample(rand, [1, 2, 3, 4], 10);
    expect(new Set(s).size).toBe(4);
  });
});

describe('rollCitySpec', () => {
  it('rolls a complete, valid spec from an empty input', () => {
    const spec = rollCitySpec({}, 42);
    expect(CitySpecSchema.safeParse(spec).success).toBe(true);
    expect(spec.pinned).toEqual([]);
    expect(spec.seed).toBe(42);
  });

  it('is deterministic for the same seed and varies across seeds', () => {
    expect(rollCitySpec({}, 5)).toEqual(rollCitySpec({}, 5));
    const names = new Set(Array.from({ length: 30 }, (_, i) => rollCitySpec({}, i).name));
    expect(names.size).toBeGreaterThan(10);
  });

  it('keeps pinned fields and records them', () => {
    const spec = rollCitySpec(
      { name: 'Saltmere', affluence: 'opulent', relics: [], amenities: ['a lighthouse'] },
      9,
    );
    expect(spec).toMatchObject({ name: 'Saltmere', affluence: 'opulent', relics: [] });
    expect(spec.amenities).toEqual(['a lighthouse']);
    expect(spec.pinned).toEqual(['name', 'affluence', 'amenities', 'relics']);
  });

  it('does not reshuffle other fields when one is pinned', () => {
    const base = rollCitySpec({ size: 'town', archetype: 'trade_hub', climate: 'temperate' }, 11);
    const pinnedName = rollCitySpec(
      { size: 'town', archetype: 'trade_hub', climate: 'temperate', name: 'Custom' },
      11,
    );
    expect(without(pinnedName, 'name', 'hook', 'pinned')).toEqual(
      without(base, 'name', 'hook', 'pinned'),
    );
  });

  it('uses the hex terrain as the default climate without pinning it', () => {
    const spec = rollCitySpec({}, 3, { terrain: 'desert' });
    expect(spec.climate).toBe('arid');
    expect(spec.pinned).not.toContain('climate');
    expect(rollCitySpec({ climate: 'cold' }, 3, { terrain: 'desert' }).climate).toBe('cold');
    expect(climateFromTerrain('swamp')).toBe('marsh');
    expect(climateFromTerrain('forest')).toBe('temperate');
  });

  it('puts the city name in a rolled hook, but never rewrites an authored one', () => {
    const rolled = rollCitySpec({ name: 'Zed' }, 4);
    expect(rolled.hook).toContain('Zed');
    expect(rolled.hook).not.toContain('{name}');
    expect(rollCitySpec({ hook: 'Known for cheese.' }, 4).hook).toBe('Known for cheese.');
  });

  it('lets a pinned archetype steer the climate it rolls', () => {
    const arid = Array.from(
      { length: 100 },
      (_, seed) => rollCitySpec({ archetype: 'oasis_stop' }, seed).climate,
    ).filter((c) => c === 'arid');
    expect(arid.length).toBeGreaterThan(65);
  });

  it('sizes the district list to the settlement, with unique names and characters', () => {
    for (const size of SIZES) {
      for (let seed = 0; seed < 25; seed++) {
        const { districts } = rollCitySpec({ size }, seed);
        const [min, max] = SIZE_CONFIG[size].districts;
        expect(districts.length).toBeGreaterThanOrEqual(min);
        expect(districts.length).toBeLessThanOrEqual(max);
        expect(new Set(districts.map((d) => d.name)).size).toBe(districts.length);
        expect(new Set(districts.map((d) => d.character)).size).toBe(districts.length);
      }
    }
  });

  it('keeps authored districts, fills their gaps, and tops up unless exact', () => {
    const input: CitySpecInput = {
      size: 'city',
      districts: [{ name: 'The Spire', character: 'noble' }, { affluence: 'poor' }],
    };
    const topped = rollCitySpec(input, 8);
    expect(topped.districts[0]).toMatchObject({ name: 'The Spire', character: 'noble' });
    expect(topped.districts[1]).toMatchObject({ affluence: 'poor' });
    expect(topped.districts[1]!.name).toBeTruthy();
    expect(topped.districts.length).toBeGreaterThanOrEqual(SIZE_CONFIG.city.districts[0]);
    expect(topped.districts.filter((d) => d.character === 'noble')).toHaveLength(1);

    const exact = rollCitySpec({ ...input, exactDistricts: true }, 8);
    expect(exact.districts).toHaveLength(2);
    expect(exact.pinned).toContain('districts');
  });

  it('only offers a harbor district where water makes sense', () => {
    for (let seed = 0; seed < 40; seed++) {
      const spec = rollCitySpec({ climate: 'arid', archetype: 'mining_town', size: 'city' }, seed);
      expect(spec.districts.some((d) => d.character === 'harbor')).toBe(false);
    }
  });

  it('always yields a valid spec across many seeds and partial inputs', () => {
    const inputs: CitySpecInput[] = [
      {},
      { size: 'hamlet' },
      { size: 'metropolis', affluence: 'destitute' },
      { archetype: 'capital_post_revolution' },
      { districts: [{}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}] },
    ];
    for (const input of inputs) {
      expect(CitySpecInputSchema.safeParse(input).success).toBe(true);
      for (let seed = 0; seed < 60; seed++) {
        const result = CitySpecSchema.safeParse(rollCitySpec(input, seed));
        expect(result.success, JSON.stringify(result)).toBe(true);
      }
    }
  });

  it('guarantees a relic for pilgrimage sites', () => {
    for (let seed = 0; seed < 30; seed++) {
      expect(rollCitySpec({ archetype: 'pilgrimage_site' }, seed).relics.length).toBeGreaterThan(0);
    }
  });
});

describe('rerollCitySpec', () => {
  const base = rollCitySpec({ name: 'Saltmere' }, 100);

  it('changes only the requested fields', () => {
    const next = rerollCitySpec(base, ['affluence', 'relics'], 200);
    for (const key of CITY_SPEC_KEYS) {
      if (key === 'affluence' || key === 'relics') continue;
      expect(next[key]).toEqual(base[key]);
    }
    expect(next.seed).toBe(200);
  });

  it('can change a field and never touches pinned ones', () => {
    const changed = Array.from(
      { length: 20 },
      (_, i) => rerollCitySpec(base, ['affluence'], 1000 + i).affluence,
    );
    expect(new Set(changed).size).toBeGreaterThan(1);
    expect(rerollCitySpec(base, ['name'], 5).name).toBe('Saltmere');
    expect(rerollCitySpec(base, ['name'], 5).pinned).toEqual(['name']);
  });

  it('keeps a rolled hook pointing at a rerolled name', () => {
    const rolled = rollCitySpec({}, 77);
    const next = rerollCitySpec(rolled, ['name'], 78);
    expect(next.name).not.toBe(rolled.name);
    expect(next.hook).toContain(next.name);
    expect(next.hook).not.toContain(rolled.name);
  });

  it('rerolls districts independently of size', () => {
    const rolled = rollCitySpec({}, 31);
    const same = rerollCitySpec(rolled, ['hook'], 32);
    expect(same.districts).toEqual(rolled.districts);
    expect(CitySpecSchema.safeParse(rerollCitySpec(rolled, ['districts'], 33)).success).toBe(true);
  });
});
