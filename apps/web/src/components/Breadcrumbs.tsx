import { useState } from 'react';
import type { Crumb } from '@dnd/shared';

export function Breadcrumbs({
  crumbs,
  onNavigate,
  onRename,
  onDelete,
  deleteWarning = 'its contents',
}: {
  crumbs: Crumb[];
  onNavigate: (id: number) => void;
  /** When given, the current map's name gets a rename control. */
  onRename?: (name: string) => void;
  /** When given, the current map gets a delete control (after a confirmation). */
  onDelete?: () => void;
  /** What the confirmation says goes with the map. */
  deleteWarning?: string;
}) {
  const [editing, setEditing] = useState(false);

  const current = crumbs[crumbs.length - 1];
  const finish = (value: string, commit: boolean) => {
    setEditing(false);
    const name = value.trim();
    if (commit && name && current && name !== current.name) onRename?.(name);
  };

  return (
    <nav className="breadcrumbs" aria-label="Map hierarchy">
      {crumbs.map((c, i) => (
        <span key={c.mapId}>
          {i > 0 && <span className="sep"> › </span>}
          {i === crumbs.length - 1 ? (
            editing ? (
              <input
                aria-label="Map name"
                autoFocus
                defaultValue={c.name}
                onBlur={(e) => finish(e.target.value, true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') finish(e.currentTarget.value, true);
                  if (e.key === 'Escape') finish('', false);
                }}
              />
            ) : (
              <>
                <strong>{c.name}</strong>
                {onRename && (
                  <button className="link" aria-label="Rename map" onClick={() => setEditing(true)}>
                    ✎
                  </button>
                )}
                {onDelete && (
                  <button
                    className="link"
                    aria-label="Delete map"
                    title="Delete this map so it can be created again"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Delete "${c.name}" and ${deleteWarning}? You can undo this from History.`,
                        )
                      )
                        onDelete();
                    }}
                  >
                    🗑
                  </button>
                )}
              </>
            )
          ) : (
            <button className="link" onClick={() => onNavigate(c.mapId)}>
              {c.name}
            </button>
          )}
        </span>
      ))}
    </nav>
  );
}
