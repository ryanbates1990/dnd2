import type { MapDetailDto } from '@dnd/shared';
import { describe, expect, it, vi } from 'vitest';
import { resolveEnterTarget } from './navigation';
import { makeHex } from './test/fixtures';

const city = (hexes: ReturnType<typeof makeHex>[]): MapDetailDto => ({
  map: {
    id: 5,
    rev: 1,
    name: 'Hamlet',
    kind: 'city',
    width: 2,
    height: 1,
    parentHexId: 1,
    summary: '',
  },
  hexes,
  breadcrumbs: [],
});

const hamletHex = makeHex({
  childMapId: 5,
  child: { id: 5, name: 'Hamlet', kind: 'city', districtCount: 1 },
});

describe('resolveEnterTarget', () => {
  it('returns null when there is nothing to enter', async () => {
    expect(await resolveEnterTarget(makeHex(), vi.fn())).toBeNull();
  });

  it('opens a normal child map directly, without fetching', async () => {
    const fetchMap = vi.fn();
    const hex = makeHex({
      childMapId: 5,
      child: { id: 5, name: 'Town', kind: 'city', districtCount: 4 },
    });
    expect(await resolveEnterTarget(hex, fetchMap)).toBe(5);
    expect(fetchMap).not.toHaveBeenCalled();
  });

  it('skips the district screen for a single-district city', async () => {
    const fetchMap = vi
      .fn()
      .mockResolvedValue(city([makeHex({ id: 10 }), makeHex({ id: 11, q: 1, childMapId: 77 })]));
    expect(await resolveEnterTarget(hamletHex, fetchMap)).toBe(77);
  });

  it('falls back to the city while its district is not generated', async () => {
    const fetchMap = vi.fn().mockResolvedValue(city([makeHex({ id: 10 })]));
    expect(await resolveEnterTarget(hamletHex, fetchMap)).toBe(5);
  });
});
