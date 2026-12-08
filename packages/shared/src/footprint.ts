import { type Axial, axialDistance, axialNeighbors, axialToPixel } from './hex';
import type { MapKind } from './schemas';

/**
 * A "footprint" is the set of hexes on one map that stand for a single thing on the next scale
 * down: a city on a region map, a district on a city map. Footprints are not stored; they are
 * derived from the hexes themselves (shared `childMapId`, or a shared `district` on city maps).
 */

/** The kind of map a hex on a map of `kind` drills into. */
export const CHILD_KIND: Partial<Record<MapKind, MapKind>> = {
  world: 'region',
  region: 'city',
  city: 'district',
};

/** District maps are where the party actually explores; every other level is a scale aid. */
export const isLeafKind = (kind: MapKind): boolean => !CHILD_KIND[kind];

export interface FootprintHex extends Axial {
  childMapId: number | null;
  district?: string | null;
}

/** Key of the footprint a hex belongs to, or null for plain terrain. */
export function groupKey(hex: FootprintHex, mapKind: MapKind): string | null {
  if (mapKind === 'city') return hex.district ? `d:${hex.district}` : null;
  if (hex.childMapId != null) return `m:${hex.childMapId}`;
  return null;
}

export function groupBy<T extends FootprintHex>(hexes: readonly T[], mapKind: MapKind) {
  const out = new Map<string, T[]>();
  for (const h of hexes) {
    const key = groupKey(h, mapKind);
    if (key == null) continue;
    const list = out.get(key);
    if (list) list.push(h);
    else out.set(key, [h]);
  }
  return out;
}

/** Stable colour for a footprint key. The same key always gets the same hue. */
export function groupHue(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Golden-ratio spread keeps neighbouring ids visually distinct.
  return (((hash >>> 0) % 360) * 137.508) % 360;
}

export const groupColor = (key: string, lightness = 42): string =>
  `hsl(${Math.round(groupHue(key))} 55% ${lightness}%)`;

/** Mean position of a set of hexes (axial coordinates may be fractional). */
export function centroid(hexes: readonly Axial[]): Axial {
  if (hexes.length === 0) return { q: 0, r: 0 };
  const q = hexes.reduce((s, h) => s + h.q, 0) / hexes.length;
  const r = hexes.reduce((s, h) => s + h.r, 0) / hexes.length;
  return { q, r };
}

/** True when every hex can be reached from the first through edge-adjacent hexes in the set. */
export function isConnected(hexes: readonly Axial[]): boolean {
  if (hexes.length <= 1) return true;
  const key = (h: Axial) => `${h.q},${h.r}`;
  const remaining = new Set(hexes.map(key));
  const stack = [hexes[0]!];
  remaining.delete(key(hexes[0]!));
  while (stack.length > 0) {
    const cur = stack.pop()!;
    for (const n of axialNeighbors(cur)) {
      if (remaining.delete(key(n))) stack.push(n);
    }
  }
  return remaining.size === 0;
}

/**
 * Position of a footprint's centroid inside a parent hex, as offsets in -1..1 of the hex's
 * extent. `bounds` is the full set of hexes of the child map, so the whole region maps onto the
 * hex it sits in.
 */
export function relativeCentroid(
  hexes: readonly Axial[],
  bounds: readonly Axial[],
): { dx: number; dy: number } {
  const pts = bounds.map((h) => axialToPixel(h, 1));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const c = axialToPixel(centroid(hexes), 1);
  const norm = (v: number, lo: number, hi: number) =>
    hi === lo ? 0 : ((v - lo) / (hi - lo)) * 2 - 1;
  return { dx: norm(c.x, minX, maxX), dy: norm(c.y, minY, maxY) };
}

/**
 * Give every cell of a city grid a district. Cells the model listed with a district keep it;
 * anchors count as members of their own district; everything else joins the nearest such cell
 * (ties broken by the order seeds were given), which keeps footprints contiguous.
 */
export function assignDistricts(
  grid: readonly Axial[],
  seeds: readonly { cell: Axial; district: string }[],
): Map<string, string> {
  const key = (h: Axial) => `${h.q},${h.r}`;
  const out = new Map<string, string>();
  if (seeds.length === 0) return out;
  for (const s of seeds) if (!out.has(key(s.cell))) out.set(key(s.cell), s.district);
  for (const cell of grid) {
    if (out.has(key(cell))) continue;
    let best = seeds[0]!;
    let bestDist = Infinity;
    for (const s of seeds) {
      const d = axialDistance(cell, s.cell);
      if (d < bestDist) {
        best = s;
        bestDist = d;
      }
    }
    out.set(key(cell), best.district);
  }
  return out;
}
