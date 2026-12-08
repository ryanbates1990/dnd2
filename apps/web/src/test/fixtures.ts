import type { HexDto } from '@dnd/shared';

export function makeHex(overrides: Partial<HexDto> = {}): HexDto {
  return {
    id: 1,
    mapId: 1,
    rev: 0,
    q: 0,
    r: 0,
    terrain: 'plains',
    revealed: true,
    label: null,
    notes: '',
    dmNotes: '',
    childMapId: null,
    district: null,
    child: null,
    poi: null,
    ...overrides,
  };
}
