import { useState } from 'react';
import type { ChangesetDto } from '@dnd/shared';

/** Version list for the current world: newest first, with undo, rollback and save points. */
export function HistoryPanel({
  entries,
  onUndo,
  onRollback,
  onSavePoint,
}: {
  entries: ChangesetDto[];
  onUndo: (seq: number) => void;
  onRollback: (seq: number) => void;
  onSavePoint: (label: string) => void;
}) {
  const [label, setLabel] = useState('');

  return (
    <aside className="history" aria-label="Version history">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!label.trim()) return;
          onSavePoint(label.trim());
          setLabel('');
        }}
      >
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Name a save point"
          aria-label="Save point name"
        />
        <button type="submit" disabled={!label.trim()}>
          Save point
        </button>
      </form>
      {entries.length === 0 ? (
        <p>No history yet.</p>
      ) : (
        <ol>
          {entries.map((e, i) => (
            <li key={e.seq}>
              <span>
                v{e.seq} {e.pinned && '📌 '}
                {e.label}
              </span>
              {e.changes > 0 && <button onClick={() => onUndo(e.seq)}>Undo</button>}
              {i > 0 && <button onClick={() => onRollback(e.seq)}>Roll back to here</button>}
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
