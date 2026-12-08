import { useState } from 'react';
import { type HexDto, type HexPatch, type Poi, POI_KINDS, TERRAINS } from '@dnd/shared';
import { ApiError } from '../api';

interface Props {
  hex: HexDto;
  /** Resolves when the server accepted the edit; rejects with an `ApiError` otherwise. */
  onSave: (patch: HexPatch) => Promise<void>;
  onCancel: () => void;
}

/** Edit form for a hex: one Save is one undoable version on the server. */
export function HexEditor({ hex, onSave, onCancel }: Props) {
  const [label, setLabel] = useState(hex.label ?? '');
  const [terrain, setTerrain] = useState(hex.terrain);
  const [notes, setNotes] = useState(hex.notes);
  const [hasPoi, setHasPoi] = useState(hex.poi != null);
  const [poiKind, setPoiKind] = useState<Poi['kind']>(hex.poi?.kind ?? 'landmark');
  const [poiName, setPoiName] = useState(hex.poi?.name ?? '');
  const [poiDescription, setPoiDescription] = useState(hex.poi?.description ?? '');
  const [poiSecret, setPoiSecret] = useState(hex.poi?.secret ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (hasPoi && !poiName.trim()) return setError('A point of interest needs a name.');
    // Send only what changed, pinned to the revision we edited.
    const patch: HexPatch = { expectedRev: hex.rev };
    if (label.trim() !== (hex.label ?? '')) patch.label = label.trim() === '' ? null : label.trim();
    if (terrain !== hex.terrain) patch.terrain = terrain;
    if (notes !== hex.notes) patch.notes = notes;
    if (!hasPoi) {
      if (hex.poi) patch.poi = null;
    } else {
      const next: Poi = {
        kind: poiKind,
        name: poiName.trim(),
        description: poiDescription,
        ...(poiSecret ? { secret: poiSecret } : {}),
      };
      const prev = hex.poi;
      const same =
        prev &&
        prev.kind === next.kind &&
        prev.name === next.name &&
        prev.description === next.description &&
        (prev.secret ?? '') === (next.secret ?? '');
      if (!same) patch.poi = next;
    }
    if (Object.keys(patch).length === 1) return onCancel();

    setSaving(true);
    setError(null);
    try {
      await onSave(patch);
      onCancel();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? 'This hex was changed elsewhere. Cancel and reopen it to see the latest, then retry.'
          : 'Could not save. Try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label>
        Label
        <input value={label} onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label>
        Terrain
        <select value={terrain} onChange={(e) => setTerrain(e.target.value as HexDto['terrain'])}>
          {TERRAINS.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label>
        Notes
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <label className="toggle">
        <input type="checkbox" checked={hasPoi} onChange={(e) => setHasPoi(e.target.checked)} />
        Point of interest
      </label>
      {hasPoi && (
        <fieldset>
          <label>
            POI name
            <input value={poiName} onChange={(e) => setPoiName(e.target.value)} />
          </label>
          <label>
            POI kind
            <select value={poiKind} onChange={(e) => setPoiKind(e.target.value as Poi['kind'])}>
              {POI_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            POI description
            <textarea
              rows={2}
              value={poiDescription}
              onChange={(e) => setPoiDescription(e.target.value)}
            />
          </label>
          <label>
            POI secret (DM only)
            <textarea rows={2} value={poiSecret} onChange={(e) => setPoiSecret(e.target.value)} />
          </label>
        </fieldset>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" disabled={saving}>
          Save
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
