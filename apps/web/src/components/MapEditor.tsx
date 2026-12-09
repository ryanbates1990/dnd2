import { useState } from 'react';
import type { MapDto, MapPatch } from '@dnd/shared';
import { ApiError } from '../api';

interface Props {
  map: MapDto;
  /** Resolves when the server accepted the edit; rejects with an `ApiError` otherwise. */
  onSave: (patch: MapPatch) => Promise<void>;
}

/** Name and summary of the map being viewed. The summary is what the sidebar shows when no hex is selected. */
export function MapEditor({ map, onSave }: Props) {
  const [name, setName] = useState(map.name);
  const [summary, setSummary] = useState(map.summary);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty = name.trim() !== map.name || summary !== map.summary;

  const save = async () => {
    if (!name.trim()) return setError('A map needs a name.');
    const patch: MapPatch = { expectedRev: map.rev };
    if (name.trim() !== map.name) patch.name = name.trim();
    if (summary !== map.summary) patch.summary = summary;
    setSaving(true);
    setError(null);
    try {
      await onSave(patch);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? 'This map was changed elsewhere. Reload to see the latest, then retry.'
          : 'Could not save. Try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="editor"
      aria-label="Edit map"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label>
        Map name
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Map summary
        <textarea rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" disabled={saving || !dirty}>
          Save map
        </button>
      </div>
    </form>
  );
}
