import type { DistrictDto, HexDto, MapDto } from '@dnd/shared';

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

export function makeDistrict(overrides: Partial<DistrictDto> = {}): DistrictDto {
  return {
    index: 0,
    name: 'The Docks',
    character: 'harbor',
    affluence: 'poor',
    density: 'dense',
    themes: [],
    landmarks: [],
    brief: '',
    summary: 'Nets and noise.',
    anchorHexId: 100,
    status: 'not_generated',
    mapId: null,
    pendingJobId: null,
    ...overrides,
  };
}

export function makeMap(overrides: Partial<MapDto> = {}): MapDto {
  return {
    id: 1,
    rev: 0,
    name: 'Saltmere',
    kind: 'city',
    width: 10,
    height: 8,
    parentHexId: null,
    summary: '',
    ...overrides,
  };
}
