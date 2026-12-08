import { type ReactNode, useState } from 'react';
import type { HexDto, HexPatch } from '@dnd/shared';
import { HexEditor } from './HexEditor';

interface Props {
  hex: HexDto | null;
  playerView: boolean;
  /** Quick fire-and-forget patches (fog, DM notes). */
  onPatch: (id: number, patch: HexPatch) => void;
  /** Awaited patch for the edit form; without it the DM gets no Edit button. */
  onEdit?: (id: number, patch: HexPatch) => Promise<void>;
  onEnter: (hex: HexDto) => void;
  /** Extra tools for the selected hex (e.g. the city generator), shown at the bottom. */
  children?: ReactNode;
}

export function HexInspector({ hex, playerView, onPatch, onEdit, onEnter, children }: Props) {
  // Which hex is being edited, so selecting another hex closes the form.
  const [editingId, setEditingId] = useState<number | null>(null);

  if (!hex)
    return (
      <aside className="inspector">
        <p className="muted">Select a hex. Double-click one with a dot to enter it.</p>
        {children}
      </aside>
    );

  const editing = !playerView && onEdit != null && editingId === hex.id;

  return (
    <aside className="inspector">
      <h2>{hex.label ?? `Hex (${hex.q}, ${hex.r})`}</h2>
      <p className="muted">
        {hex.terrain} · {hex.revealed ? 'revealed' : 'hidden'}
      </p>

      {editing ? (
        <HexEditor
          key={hex.id}
          hex={hex}
          onSave={(p) => onEdit(hex.id, p)}
          onCancel={() => setEditingId(null)}
        />
      ) : (
        <>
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
        </>
      )}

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
            {onEdit && !editing && <button onClick={() => setEditingId(hex.id)}>Edit</button>}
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
