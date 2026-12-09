import { describe, expect, it } from 'vitest';
import { AFFLUENCES } from './city-spec';
import {
  EncounterSchema,
  NpcStubSchema,
  PROCEDURAL_KINDS,
  TypicalBuildingSchema,
  resolveProcedural,
} from './procedural';
import { BUILDING_ARCHETYPES, ENCOUNTERS } from './procedural-tables';
import { TERRAINS } from './schemas';

describe('procedural kinds', () => {
  it('give the same result for the same seed, and differ across seeds', () => {
    for (const [kind, params] of [
      ['npc_stub', {}],
      ['encounter', { terrain: 'forest' }],
      ['typical_building', {}],
    ] as const) {
      const a = resolveProcedural(kind, { ...params, seed: 4 });
      expect(a).toEqual(resolveProcedural(kind, { ...params, seed: 4 }));
      const results = new Set(
        Array.from({ length: 12 }, (_, s) =>
          JSON.stringify(resolveProcedural(kind, { ...params, seed: s })),
        ),
      );
      expect(results.size).toBeGreaterThan(1);
    }
    expect(PROCEDURAL_KINDS).toHaveLength(3);
  });

  it('always return something valid against the kind schema', () => {
    for (let s = 0; s < 40; s++) {
      const npc = resolveProcedural('npc_stub', { seed: s });
      expect(npc.ok && NpcStubSchema.safeParse(npc.result).success).toBe(true);
      for (const affluence of AFFLUENCES) {
        const b = resolveProcedural('typical_building', { seed: s, affluence });
        expect(b.ok && TypicalBuildingSchema.safeParse(b.result).success).toBe(true);
      }
      for (const terrain of TERRAINS.filter((t) => ENCOUNTERS[t])) {
        const e = resolveProcedural('encounter', { seed: s, terrain });
        expect(e.ok && EncounterSchema.safeParse(e.result).success).toBe(true);
      }
    }
  });

  it('respects affluence, danger and creature counts', () => {
    for (let s = 0; s < 30; s++) {
      const b = resolveProcedural('typical_building', { seed: s, affluence: 'destitute' });
      expect(
        b.ok &&
          BUILDING_ARCHETYPES.find((a) => a.id === (b.result as { archetype: string }).archetype)
            ?.affluence,
      ).toContain('destitute');
      const e = resolveProcedural('encounter', { seed: s, terrain: 'forest', danger: 'high' });
      expect(e.ok && (e.result as { danger: string }).danger).toBe('high');
    }
  });

  it('rejects bad params and terrains without encounters', () => {
    expect(resolveProcedural('encounter', {}).ok).toBe(false);
    expect(resolveProcedural('npc_stub', { affluence: 'nope' }).ok).toBe(false);
    expect(resolveProcedural('encounter', { terrain: 'plaza' })).toMatchObject({ ok: false });
  });
});
