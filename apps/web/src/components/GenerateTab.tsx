import type {
  CityDistrictsDto,
  CreateBlankMapRequest,
  DistrictDto,
  HexDto,
  MapDto,
} from '@dnd/shared';
import type { DistrictClient, GenerationClient } from '../api';
import { BlankMapForm } from './BlankMapForm';
import { CityGenerator } from './CityGenerator';
import { DistrictGenerator } from './DistrictGenerator';
import { DistrictPanel } from './DistrictPanel';

interface Props {
  map: MapDto;
  hex: HexDto | null;
  /** The districts of this map when it is a generated city. */
  districts: CityDistrictsDto | null;
  /** The district the selected hex is the anchor of. */
  district: DistrictDto | null;
  /** The hexes (selected plus shift-picked) a new city would cover, when one can go here. */
  cityFootprint: HexDto[] | null;
  client: GenerationClient & DistrictClient;
  onSelectHex: (hexId: number) => void;
  onOpenMap: (mapId: number) => void;
  onOpenQueue: () => void;
  onQueued: () => void;
  onImported: (mapId: number) => void;
  onCreateBlank: (hexId: number, req: CreateBlankMapRequest) => void;
}

/**
 * The Generate tab. Whatever can be generated for the selection shows its parameters and a
 * Generate button that queues a job.
 */
export function GenerateTab({
  map,
  hex,
  districts,
  district,
  cityFootprint,
  client,
  onSelectHex,
  onOpenMap,
  onOpenQueue,
  onQueued,
  onImported,
  onCreateBlank,
}: Props) {
  const canCreateBlank = hex != null && hex.childMapId == null && map.kind === 'city';
  const canSetUpDistrict = district != null && district.status !== 'generated' && districts != null;
  const nothing = !canSetUpDistrict && !districts && !cityFootprint && !canCreateBlank;

  return (
    <div className="generate-tab">
      {canSetUpDistrict && (
        <DistrictGenerator
          // A new form for each district, so one's parameters never leak into another.
          key={district.index}
          district={district}
          parentJobId={districts.overviewJobId}
          client={client}
          onOpenQueue={onOpenQueue}
          onQueued={onQueued}
          onImported={onImported}
        />
      )}
      {districts && (
        <DistrictPanel
          data={districts}
          client={client}
          selectedHexId={hex?.id ?? null}
          onSelectHex={onSelectHex}
          onOpen={onOpenMap}
          onQueued={onQueued}
        />
      )}
      {cityFootprint && hex && (
        <CityGenerator
          key={cityFootprint.map((h) => h.id).join(',')}
          hex={hex}
          extraHexIds={cityFootprint.filter((h) => h.id !== hex.id).map((h) => h.id)}
          client={client}
          onOpenQueue={onOpenQueue}
          onQueued={onQueued}
          onImported={onImported}
        />
      )}
      {canCreateBlank && (
        <BlankMapForm
          key={hex.id}
          kind="district"
          defaultSize={{ width: 12, height: 12 }}
          onCreate={(req) => onCreateBlank(hex.id, req)}
        />
      )}
      {nothing && (
        <p className="muted">
          Nothing to generate for this selection. Select an empty hex on a region map to place a
          city, or a district that hasn't been generated on a city map.
        </p>
      )}
    </div>
  );
}
