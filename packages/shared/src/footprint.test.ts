import { describe, expect, it } from 'vitest';
import {
  assignDistricts,
  centroid,
  groupBy,
  groupColor,
  groupKey,
  isConnected,
  isLeafKind,
  relativeCentroid,
} from './footprint';
import { rectangleGrid } from './hex';

const hex = (q: number, r: number, childMapId: number | null, district?: string) => ({
  q,
  r,
  childMapId,
  district,
});

describe('footprints', () => {
  it('keys by child map, or by district on city maps', () => {
    expect(groupKey(hex(0, 0, 7), 'region')).toBe('m:7');
    expect(groupKey(hex(0, 0, null), 'region')).toBeNull();
    expect(groupKey(hex(0, 0, null, 'Docks'), 'city')).toBe('d:Docks');
    expect(groupKey(hex(0, 0, 3, undefined), 'city')).toBeNull();
  });

  it('groups hexes sharing a child map', () => {
    const groups = groupBy([hex(0, 0, 1), hex(1, 0, 1), hex(2, 0, 2), hex(3, 0, null)], 'region');
    expect([...groups.keys()].sort()).toEqual(['m:1', 'm:2']);
    expect(groups.get('m:1')).toHaveLength(2);
  });

  it('gives stable, distinct colours', () => {
    expect(groupColor('m:1')).toBe(groupColor('m:1'));
    expect(groupColor('m:1')).not.toBe(groupColor('m:2'));
  });

  it('knows leaf kinds', () => {
    expect(isLeafKind('district')).toBe(true);
    expect(isLeafKind('city')).toBe(false);
  });

  it('detects connectivity', () => {
    expect(
      isConnected([
        { q: 0, r: 0 },
        { q: 1, r: 0 },
        { q: 1, r: 1 },
      ]),
    ).toBe(true);
    expect(
      isConnected([
        { q: 0, r: 0 },
        { q: 3, r: 0 },
      ]),
    ).toBe(false);
    expect(isConnected([])).toBe(true);
  });

  it('computes the centroid', () => {
    expect(
      centroid([
        { q: 0, r: 0 },
        { q: 2, r: 0 },
      ]),
    ).toEqual({ q: 1, r: 0 });
  });

  it('places a centroid relative to the whole map', () => {
    const grid = rectangleGrid(5, 5);
    const mid = relativeCentroid([grid[12]!], grid);
    expect(Math.abs(mid.dx)).toBeLessThan(0.2);
    expect(Math.abs(mid.dy)).toBeLessThan(0.2);
    const corner = relativeCentroid([grid[0]!], grid);
    expect(corner.dx).toBeCloseTo(-1);
    expect(corner.dy).toBeCloseTo(-1);
  });

  it('assigns every cell to the nearest seed and keeps listed cells', () => {
    const grid = rectangleGrid(6, 1);
    const out = assignDistricts(grid, [
      { cell: grid[0]!, district: 'A' },
      { cell: grid[5]!, district: 'B' },
    ]);
    const key = (i: number) => `${grid[i]!.q},${grid[i]!.r}`;
    expect(out.size).toBe(6);
    expect(out.get(key(0))).toBe('A');
    expect(out.get(key(1))).toBe('A');
    expect(out.get(key(4))).toBe('B');
    expect(out.get(key(5))).toBe('B');
  });
});
