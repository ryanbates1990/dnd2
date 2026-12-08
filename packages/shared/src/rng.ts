/** Small seeded PRNG helpers. Same seed in, same numbers out, on any platform. */

export type Rand = () => number;

export function mulberry32(seed: number): Rand {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Derives an independent stream for `label`, so fields don't disturb each other's rolls. */
export function subRand(seed: number, label: string): Rand {
  // FNV-1a over the label, mixed with the seed.
  let h = 0x811c9dc5 ^ seed;
  for (let i = 0; i < label.length; i++) {
    h ^= label.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return mulberry32(h >>> 0);
}

export const randInt = (rand: Rand, min: number, max: number) =>
  min + Math.floor(rand() * (max - min + 1));

export const pick = <T>(rand: Rand, items: readonly T[]): T =>
  items[Math.floor(rand() * items.length)]!;

/** Picks from `[item, weight]` pairs; zero or negative weights are never chosen. */
export function pickWeighted<T>(rand: Rand, entries: readonly (readonly [T, number])[]): T {
  const total = entries.reduce((sum, [, w]) => sum + Math.max(0, w), 0);
  if (total <= 0)
    return pick(
      rand,
      entries.map(([item]) => item),
    );
  let roll = rand() * total;
  for (const [item, w] of entries) {
    roll -= Math.max(0, w);
    if (roll < 0) return item;
  }
  return entries[entries.length - 1]![0];
}

/** `n` distinct items (fewer if the list is shorter), in random order. */
export function sample<T>(rand: Rand, items: readonly T[], n: number): T[] {
  const pool = [...items];
  const out: T[] = [];
  while (out.length < n && pool.length > 0) {
    out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]!);
  }
  return out;
}
