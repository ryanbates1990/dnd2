/**
 * Hex math using axial coordinates (q, r), pointy-top orientation.
 * Reference: https://www.redblobgames.com/grids/hexagons/
 */
export interface Axial {
  q: number;
  r: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Neighbor offsets, clockwise starting east. */
export const AXIAL_DIRECTIONS: readonly Axial[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

export function axialNeighbors(h: Axial): Axial[] {
  return AXIAL_DIRECTIONS.map((d) => ({ q: h.q + d.q, r: h.r + d.r }));
}

export function axialDistance(a: Axial, b: Axial): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
}

/** Hex center in pixels for a hex of the given circumradius `size`. */
export function axialToPixel(h: Axial, size: number): Point {
  return {
    x: size * Math.sqrt(3) * (h.q + h.r / 2),
    y: size * 1.5 * h.r,
  };
}

export function pixelToAxial(p: Point, size: number): Axial {
  const q = ((Math.sqrt(3) / 3) * p.x - (1 / 3) * p.y) / size;
  const r = ((2 / 3) * p.y) / size;
  return axialRound({ q, r });
}

export function axialRound(h: Axial): Axial {
  const x = h.q;
  const z = h.r;
  const y = -x - z;
  let rx = Math.round(x);
  let ry = Math.round(y);
  let rz = Math.round(z);
  const dx = Math.abs(rx - x);
  const dy = Math.abs(ry - y);
  const dz = Math.abs(rz - z);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  // Normalize -0 to 0.
  return { q: rx + 0, r: rz + 0 };
}

/** The six corner points of a pointy-top hex centered at `center`. */
export function hexCorners(center: Point, size: number): Point[] {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 180) * (60 * i - 30);
    return { x: center.x + size * Math.cos(angle), y: center.y + size * Math.sin(angle) };
  });
}

/** Convert rectangular "odd-r" offset coordinates (col,row) to axial. */
export function offsetToAxial(col: number, row: number): Axial {
  return { q: col - (row - (row & 1)) / 2, r: row };
}

export function axialToOffset(h: Axial): { col: number; row: number } {
  return { col: h.q + (h.r - (h.r & 1)) / 2, row: h.r };
}

/** All axial coords of a width x height rectangular map, row by row. */
export function rectangleGrid(width: number, height: number): Axial[] {
  const out: Axial[] = [];
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) out.push(offsetToAxial(col, row));
  }
  return out;
}
