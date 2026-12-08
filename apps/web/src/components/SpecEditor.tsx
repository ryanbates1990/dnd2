import type { ReactNode } from 'react';
import {
  AFFLUENCES,
  ARCHETYPES,
  CLIMATES,
  type CitySpec,
  type CitySpecKey,
  DENSITIES,
  SIZES,
} from '@dnd/shared';

interface Props {
  spec: CitySpec;
  onChange: (spec: CitySpec) => void;
  /** Ask the server to reroll these fields. Pinned fields are never changed. */
  onReroll: (keys: CitySpecKey[]) => void;
  busy?: boolean;
}

const words = (id: string) => id.replaceAll('_', ' ');

/**
 * Edits a rolled city spec. Changing a field pins it, so rerolls leave it alone; unpin it to let
 * the roller have it back.
 */
export function SpecEditor({ spec, onChange, onReroll, busy }: Props) {
  const isPinned = (key: CitySpecKey) => spec.pinned.includes(key);
  const pin = (key: CitySpecKey, on: boolean): string[] =>
    on
      ? spec.pinned.includes(key)
        ? spec.pinned
        : [...spec.pinned, key]
      : spec.pinned.filter((k) => k !== key);

  /** Sets a field and pins it. */
  const set = <K extends CitySpecKey>(key: K, value: CitySpec[K]) =>
    onChange({ ...spec, [key]: value, pinned: pin(key, true) });

  const field = (key: CitySpecKey, label: string, control: ReactNode) => (
    <div className="spec-field" key={key}>
      <div className="spec-head">
        <span>{label}</span>
        <label className="spec-pin">
          <input
            type="checkbox"
            checked={isPinned(key)}
            onChange={(e) => onChange({ ...spec, pinned: pin(key, e.target.checked) })}
            aria-label={`Pin ${label}`}
          />
          pin
        </label>
        <button
          type="button"
          className="link"
          disabled={busy || isPinned(key)}
          onClick={() => onReroll([key])}
          aria-label={`Reroll ${label}`}
          title={isPinned(key) ? 'Unpin to reroll' : 'Reroll'}
        >
          ↻
        </button>
      </div>
      {control}
    </div>
  );

  const select = <K extends 'climate' | 'size' | 'density' | 'affluence' | 'archetype'>(
    key: K,
    label: string,
    options: readonly string[],
  ) =>
    field(
      key,
      label,
      <select
        aria-label={label}
        value={spec[key]}
        onChange={(e) => set(key, e.target.value as CitySpec[K])}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {words(o)}
          </option>
        ))}
      </select>,
    );

  const lines = (key: 'amenities' | 'relics', label: string) =>
    field(
      key,
      label,
      <LinesField
        label={label}
        value={spec[key]}
        onCommit={(v) => set(key, v)}
        // Remount when a reroll replaces the value.
        key={spec[key].join('\n')}
      />,
    );

  return (
    <div className="spec-editor">
      {field(
        'name',
        'Name',
        <input aria-label="Name" value={spec.name} onChange={(e) => set('name', e.target.value)} />,
      )}
      {select('archetype', 'Type of place', ARCHETYPES)}
      {select('climate', 'Climate', CLIMATES)}
      {select('size', 'Size', SIZES)}
      {select('density', 'Density', DENSITIES)}
      {select('affluence', 'Affluence', AFFLUENCES)}
      {field(
        'hook',
        'Known for',
        <textarea
          aria-label="Known for"
          rows={4}
          value={spec.hook}
          onChange={(e) => set('hook', e.target.value)}
        />,
      )}
      {field(
        'districts',
        'Districts',
        <ul className="spec-districts">
          {spec.districts.map((d, i) => (
            <li key={i}>
              <input
                aria-label={`District ${i + 1} name`}
                value={d.name}
                onChange={(e) =>
                  set(
                    'districts',
                    spec.districts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                  )
                }
              />
              <small className="muted">
                {d.character} · {d.affluence} · {d.density}
              </small>
            </li>
          ))}
        </ul>,
      )}
      {lines('amenities', 'Amenities')}
      {lines('relics', 'Relics')}
    </div>
  );
}

/** A textarea of one item per line, committed on blur so Enter can add a new line while typing. */
function LinesField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string[];
  onCommit: (value: string[]) => void;
}) {
  return (
    <textarea
      aria-label={label}
      placeholder="One per line"
      rows={4}
      defaultValue={value.join('\n')}
      onBlur={(e) => {
        const next = e.target.value
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        if (next.join('\n') !== value.join('\n')) onCommit(next);
      }}
    />
  );
}
