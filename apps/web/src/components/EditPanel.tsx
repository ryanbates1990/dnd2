import { useState } from 'react';
import type { HexDto, HexPatch, MapDto, MapPatch } from '@dnd/shared';
import { HexEditor } from './HexEditor';
import { MapEditor } from './MapEditor';

interface Props {
  map: MapDto;
  hex: HexDto | null;
  /** Quick patch for DM notes. */
  onPatch: (id: number, patch: HexPatch) => void;
  onEditHex: (id: number, patch: HexPatch) => Promise<void>;
  onEditMap: (patch: MapPatch) => Promise<void>;
}

/** The Edit tab: the selected hex (fields, point of interest, DM notes), then the map itself. */
export function EditPanel({ map, hex, onPatch, onEditHex, onEditMap }: Props) {
  // Bumped after a save or cancel so the form starts again from the saved values.
  const [version, setVersion] = useState(0);

  return (
    <div className="edit-panel">
      {hex ? (
        <section>
          <h3>{hex.label ?? `Hex (${hex.q}, ${hex.r})`}</h3>
          <HexEditor
            key={`${hex.id}:${hex.rev}:${version}`}
            hex={hex}
            onSave={(p) => onEditHex(hex.id, p)}
            onCancel={() => setVersion((v) => v + 1)}
          />
          <label>
            DM notes
            <textarea
              key={hex.id}
              defaultValue={hex.dmNotes}
              rows={4}
              onBlur={(e) =>
                e.target.value !== hex.dmNotes && onPatch(hex.id, { dmNotes: e.target.value })
              }
            />
          </label>
        </section>
      ) : (
        <p className="muted">Select a hex to edit it.</p>
      )}
      <section>
        <h3>This map</h3>
        <MapEditor key={`${map.id}:${map.rev}`} map={map} onSave={onEditMap} />
      </section>
    </div>
  );
}
