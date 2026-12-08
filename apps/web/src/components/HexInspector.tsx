import type { ReactNode } from 'react';
import type { HexDto, HexPatch } from '@dnd/shared';

interface Props {
  hex: HexDto | null;
  playerView: boolean;
  onPatch: (id: number, patch: HexPatch) => void;
  onEnter: (hex: HexDto) => void;
  /** Extra tools for the selected hex (e.g. the city generator), shown at the bottom. */
  children?: ReactNode;
}

export function HexInspector({ hex, playerView, onPatch, onEnter, children }: Props) {
  if (!hex)
    return (
      <aside className="inspector">
        <p className="muted">Select a hex. Double-click one with a dot to enter it.</p>
        {children}
      </aside>
    );

  return (
    <aside className="inspector">
      <h2>{hex.label ?? `Hex (${hex.q}, ${hex.r})`}</h2>
      <p className="muted">
        {hex.terrain} · {hex.revealed ? 'revealed' : 'hidden'}
      </p>

      {hex.poi && (
        <section>
          <h3>
            {hex.poi.name} <small>({hex.poi.kind})</small>
          </h3>
          <p>{hex.poi.description}</p>
          {!playerView && hex.poi.secret && <p className="secret">🔒 {hex.poi.secret}</p>}
        </section>
      )}

      {hex.notes && <p>{hex.notes}</p>}

      {!playerView && (
        <>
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
          <div className="row">
            <button onClick={() => onPatch(hex.id, { revealed: !hex.revealed })}>
              {hex.revealed ? 'Hide (fog)' : 'Reveal'}
            </button>
            {hex.childMapId != null && <button onClick={() => onEnter(hex)}>Enter ▸</button>}
          </div>
        </>
      )}
      {playerView && hex.childMapId != null && (
        <button onClick={() => onEnter(hex)}>Enter ▸</button>
      )}
      {children}
    </aside>
  );
}
