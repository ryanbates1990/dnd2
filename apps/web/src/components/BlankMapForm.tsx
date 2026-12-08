import { useState } from 'react';
import type { CreateBlankMapRequest } from '@dnd/shared';

interface Props {
  /** What will be created, e.g. "district". */
  kind: string;
  defaultSize: { width: number; height: number };
  onCreate: (req: CreateBlankMapRequest) => void;
}

/** Create an empty child map under the selected hex. */
export function BlankMapForm({ kind, defaultSize, onCreate }: Props) {
  const [name, setName] = useState('');
  const [width, setWidth] = useState(defaultSize.width);
  const [height, setHeight] = useState(defaultSize.height);
  const valid = [width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= 40);

  return (
    <form
      className="generator"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onCreate({ width, height, ...(name.trim() ? { name: name.trim() } : {}) });
      }}
    >
      <h3>Blank {kind} map</h3>
      <label>
        Name (optional)
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="row">
        <label>
          Width
          <input
            type="number"
            min={1}
            max={40}
            value={width}
            onChange={(e) => setWidth(Number(e.target.value))}
          />
        </label>
        <label>
          Height
          <input
            type="number"
            min={1}
            max={40}
            value={height}
            onChange={(e) => setHeight(Number(e.target.value))}
          />
        </label>
      </div>
      <button type="submit" disabled={!valid}>
        Create blank {kind}
      </button>
    </form>
  );
}
