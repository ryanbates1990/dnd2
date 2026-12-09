import type { DistrictDto, HexDto, HexPatch, MapDto } from '@dnd/shared';
import { districtMarkdown, hexMarkdown, mapMarkdown } from '../entityMarkdown';
import { Markdown } from './Markdown';

interface Props {
  map: MapDto;
  hex: HexDto | null;
  /** The district this hex opens, when it is the anchor of one on a generated city. */
  district: DistrictDto | null;
  /** The map this hex opens (a city on a region hex, a region on a world hex), once loaded. */
  opens?: MapDto | null;
  playerView: boolean;
  onPatch: (id: number, patch: HexPatch) => void;
  onEnter: (hex: HexDto) => void;
  /**
   * Whether the hex can be entered. Defaults to "it has a child map"; the caller widens it for
   * world hexes, which get a region on demand.
   */
  canEnter?: (hex: HexDto) => boolean;
  /** Offered when what is shown can be generated; switches the tools to the Generate tab. */
  onGenerate?: () => void;
  /** Widened for reading long descriptions. */
  expanded?: boolean;
  onToggleExpanded?: () => void;
}

const hasChild = (h: HexDto) => h.childMapId != null;

/**
 * Read-only information about whatever is selected, as markdown: a hex or point of interest, a
 * district, or the map itself. Quick table actions (enter, fog) sit underneath. The header (or
 * its button) widens the sidebar for reading.
 */
export function InfoSidebar({
  map,
  hex: selected,
  district,
  opens = null,
  playerView,
  onPatch,
  onEnter,
  canEnter = hasChild,
  onGenerate,
  expanded = false,
  onToggleExpanded,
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
    // A hex that opens a map is mostly a doorway: lead with what is behind it.
    if (opens && hex.childMapId === opens.id) docs.push(mapMarkdown(opens, view));
    docs.push(hexMarkdown(hex, view));
  } else {
    docs.push(mapMarkdown(map, view));
  }

  return (
    <aside className={`info${expanded ? ' expanded' : ''}`} aria-label="Information">
      {onToggleExpanded && (
        <div
          className="info-head"
          onClick={onToggleExpanded}
          title={expanded ? 'Narrow the sidebar' : 'Widen the sidebar for reading'}
        >
          <span className="info-title">Details</span>
          <button
            type="button"
            className="info-toggle"
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            onClick={(e) => {
              // The header toggles too; don't let the click reach it and toggle back.
              e.stopPropagation();
              onToggleExpanded();
            }}
          >
            {expanded ? '« Narrow' : 'Widen »'}
          </button>
        </div>
      )}
      <div className="info-body">
        <Markdown>{docs.join('\n\n---\n\n')}</Markdown>
        {!hex && <p className="muted">Select a hex with a click; double-click to enter it.</p>}
        {hex && (
          <div className="row actions">
            {canEnter(hex) && <button onClick={() => onEnter(hex)}>Enter ▸</button>}
            {!playerView && (
              <button onClick={() => onPatch(hex.id, { revealed: !hex.revealed })}>
                {hex.revealed ? 'Hide (fog)' : 'Reveal'}
              </button>
            )}
            {!playerView && onGenerate && <button onClick={onGenerate}>Generate ▸</button>}
          </div>
        )}
      </div>
    </aside>
  );
}
