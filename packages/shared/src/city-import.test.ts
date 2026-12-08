import { describe, expect, it } from 'vitest';
import { CityOverviewImportSchema, DistrictImportSchema, cellToAxial } from './city-import';
import { rectangleGrid } from './hex';

const overview = (patch: Record<string, unknown> = {}) => ({
  name: 'Hollowford',
  width: 6,
  height: 4,
  hexes: [{ col: 1, row: 1, terrain: 'plaza', district: 'Landing' }],
  districts: [{ name: 'Landing', anchor: { col: 1, row: 1 } }],
  ...patch,
});

const issues = (input: unknown) => {
  const r = CityOverviewImportSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('CityOverviewImportSchema', () => {
  it('accepts a minimal valid overview', () => {
    expect(CityOverviewImportSchema.safeParse(overview()).success).toBe(true);
  });

  it('rejects cells outside the map, duplicates and unknown districts', () => {
    expect(issues(overview({ hexes: [{ col: 6, row: 0, terrain: 'street' }] }))).toEqual([
      'Cell (6,0) is outside the 6x4 map',
    ]);
    const dup = { col: 1, row: 1, terrain: 'street' };
    expect(issues(overview({ hexes: [dup, dup] }))).toEqual(['Duplicate cell 1,1']);
    expect(
      issues(overview({ hexes: [{ col: 0, row: 0, terrain: 'street', district: 'Nope' }] })),
    ).toEqual(['Unknown district Nope']);
  });

  it('rejects duplicate district names and shared or out-of-map anchors', () => {
    const d = { name: 'Landing', anchor: { col: 1, row: 1 } };
    expect(issues(overview({ districts: [d, { ...d, anchor: { col: 2, row: 2 } }] }))).toEqual([
      'Duplicate district Landing',
    ]);
    expect(
      issues(overview({ districts: [d, { name: 'Hill', anchor: { col: 1, row: 1 } }] })),
    ).toEqual(['Two districts share anchor 1,1']);
    expect(
      issues(
        overview({
          hexes: [{ col: 0, row: 0, terrain: 'street' }],
          districts: [{ name: 'Far', anchor: { col: 9, row: 9 } }],
        }),
      ),
    ).toEqual(['Anchor (9,9) is outside the map']);
  });
});

describe('DistrictImportSchema', () => {
  it('checks bounds and duplicates against its own grid', () => {
    const ok = { width: 3, height: 3, hexes: [{ col: 2, row: 2, terrain: 'building' }] };
    expect(DistrictImportSchema.safeParse(ok).success).toBe(true);
    expect(
      DistrictImportSchema.safeParse({ ...ok, hexes: [{ col: 3, row: 0, terrain: 'building' }] })
        .success,
    ).toBe(false);
  });
});

describe('cellToAxial', () => {
  it('maps every in-bounds cell onto the axial rectangle importers use', () => {
    const axial = new Set(rectangleGrid(5, 4).map((h) => `${h.q},${h.r}`));
    const mapped = new Set<string>();
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const { q, r } = cellToAxial({ col, row });
        mapped.add(`${q},${r}`);
      }
    }
    expect(mapped).toEqual(axial);
  });
});
