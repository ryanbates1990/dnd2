import { describe, expect, it } from 'vitest';
import {
  axialDistance,
  axialNeighbors,
  axialToOffset,
  axialToPixel,
  offsetToAxial,
  pixelToAxial,
  rectangleGrid,
} from './hex';

describe('hex math', () => {
  it('has six neighbors, all at distance 1', () => {
    const n = axialNeighbors({ q: 2, r: -1 });
    expect(n).toHaveLength(6);
    for (const h of n) expect(axialDistance({ q: 2, r: -1 }, h)).toBe(1);
  });

  it('computes distance', () => {
    expect(axialDistance({ q: 0, r: 0 }, { q: 3, r: -3 })).toBe(3);
    expect(axialDistance({ q: 0, r: 0 }, { q: 2, r: 1 })).toBe(3);
  });

  it('round-trips axial -> pixel -> axial', () => {
    for (const h of rectangleGrid(8, 6)) {
      expect(pixelToAxial(axialToPixel(h, 20), 20)).toEqual(h);
    }
  });

  it('round-trips offset <-> axial', () => {
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 7; col++) {
        expect(axialToOffset(offsetToAxial(col, row))).toEqual({ col, row });
      }
    }
  });

  it('builds a rectangle of the right size with unique coords', () => {
    const g = rectangleGrid(12, 8);
    expect(g).toHaveLength(96);
    expect(new Set(g.map((h) => `${h.q},${h.r}`)).size).toBe(96);
  });
});
