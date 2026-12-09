import type { DistrictDto, HexDto, HexPatch, MapDto } from '@dnd/shared';
import { districtMarkdown, hexMarkdown, mapMarkdown } from '../entityMarkdown';
import { Markdown } from './Markdown';

interface Props {
  map: MapDto;
  hex: HexDto | null;
  /** The district this hex opens, when it is the anchor of one on a generated city. */
  district: DistrictDto | null;
  playerView: boolean;
  onPatch: (id: number, patch: HexPatch) => void;
  onEnter: (hex: HexDto) => void;
  /** Offered when what is shown can be generated; switches the tools to the Generate tab. */
  onGenerate?: () => void;
}

/**
 * Read-only information about whatever is selected, as markdown: a hex or point of interest, a
 * district, or the map itself. Quick table actions (enter, fog) sit underneath.
 */
export function InfoSidebar({
  map,
  hex: selected,
  district,
  playerView,
  onPatch,
  onEnter,
  onGenerate,
}: Props) {
  // A player never sees what is still under fog, even if the DM had it selected.
  const hex = playerView && selected && !selected.revealed ? null : selected;
  const view = { playerView };
  const docs: string[] = [];
  if (district && !playerView) {
    docs.push(districtMarkdown(district));
    // The anchor cell's label and notes repeat the district; only a real point of interest adds.
    // Its notes are the district summary again, so leave them out.
    if (hex?.poi) {
      docs.push(hexMarkdown(hex.notes === district.summary ? { ...hex, notes: '' } : hex, view));
    }
  } else if (hex) {
    docs.push(hexMarkdown(hex, view));
  } else {
    docs.push(mapMarkdown(map, view));
  }

  return (
    <aside className="info" aria-label="Information">
      <Markdown>{docs.join('\n\n---\n\n')}</Markdown>
      {!hex && <p className="muted">Select a hex. Double-click one with a dot to enter it.</p>}
      {hex && (
        <div className="row actions">
          {hex.childMapId != null && <button onClick={() => onEnter(hex)}>Enter ▸</button>}
          {!playerView && (
            <button onClick={() => onPatch(hex.id, { revealed: !hex.revealed })}>
              {hex.revealed ? 'Hide (fog)' : 'Reveal'}
            </button>
          )}
          {!playerView && onGenerate && <button onClick={onGenerate}>Generate ▸</button>}
        </div>
      )}
    </aside>
  );
}
