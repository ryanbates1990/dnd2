import { useState } from 'react';
import { CITY_SPEC_KEYS, type CitySpec, type CitySpecKey, type HexDto } from '@dnd/shared';
import type { CityJobResponse, GenerationClient } from '../api';
import { PromptPanel } from './PromptPanel';
import { SpecEditor } from './SpecEditor';

interface Props {
  hex: HexDto;
  /** Other hexes of the same map that make up the city's footprint. */
  extraHexIds?: number[];
  client: GenerationClient;
  /** Called with the new city map's id after a successful import. */
  onImported: (mapId: number) => void;
}

type Stage =
  | { name: 'idle' }
  | { name: 'planning'; spec: CitySpec }
  | { name: 'prompt'; spec: CitySpec; job: CityJobResponse };

/** Rollable keys: `storySeedIds` is authored, never rolled. */
const ROLLABLE = CITY_SPEC_KEYS.filter((k) => k !== 'storySeedIds');

/**
 * Generate a city on a hex. "Quick town" rolls everything and goes straight to the prompt;
 * "Plan city…" lets the DM pin and reroll fields first.
 */
export function CityGenerator({ hex, extraHexIds = [], client, onImported }: Props) {
  const [stage, setStage] = useState<Stage>({ name: 'idle' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const makePrompt = (spec: CitySpec) =>
    run(async () => {
      const job = await client.createCityJob({ hexId: hex.id, extraHexIds, spec });
      setStage({ name: 'prompt', spec, job });
    });

  const quick = () =>
    run(async () => {
      const spec = await client.rollSpec({ hexId: hex.id });
      const job = await client.createCityJob({ hexId: hex.id, extraHexIds, spec });
      setStage({ name: 'prompt', spec, job });
    });

  const plan = () =>
    run(async () => setStage({ name: 'planning', spec: await client.rollSpec({ hexId: hex.id }) }));

  const reroll = (spec: CitySpec, keys: CitySpecKey[]) =>
    run(async () => setStage({ name: 'planning', spec: await client.rerollSpec({ spec, keys }) }));

  if (stage.name === 'idle') {
    return (
      <section className="generator">
        <h3>Generate a city here</h3>
        <p className="muted">
          Footprint: {extraHexIds.length + 1} hex{extraHexIds.length > 0 ? 'es' : ''}. Shift-click
          neighbouring hexes to make it bigger.
        </p>
        <div className="row">
          <button onClick={quick} disabled={busy}>
            Quick town
          </button>
          <button onClick={plan} disabled={busy}>
            Plan city…
          </button>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
    );
  }

  if (stage.name === 'planning') {
    const { spec } = stage;
    const unpinned = ROLLABLE.filter((k) => !spec.pinned.includes(k));
    return (
      <section className="generator">
        <h3>Plan city</h3>
        <SpecEditor
          spec={spec}
          busy={busy}
          onChange={(next) => setStage({ name: 'planning', spec: next })}
          onReroll={(keys) => reroll(spec, keys)}
        />
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="row">
          <button onClick={() => reroll(spec, unpinned)} disabled={busy || unpinned.length === 0}>
            Reroll unpinned
          </button>
          <button
            onClick={() => makePrompt(spec)}
            disabled={busy || !spec.name.trim() || !spec.hook.trim()}
          >
            Create prompt
          </button>
          <button className="link" onClick={() => setStage({ name: 'idle' })}>
            Cancel
          </button>
        </div>
      </section>
    );
  }

  const { spec, job } = stage;
  return (
    <section className="generator">
      <h3>{spec.name}</h3>
      <p className="muted">{spec.hook}</p>
      <PromptPanel
        prompt={job.prompt}
        onImport={async (text) => {
          const { mapId } = await client.submitResult(job.job.id, text);
          onImported(mapId);
        }}
      />
      <div className="row">
        <button className="link" onClick={() => setStage({ name: 'planning', spec })}>
          ◂ Back to plan
        </button>
        <button className="link" onClick={() => setStage({ name: 'idle' })}>
          Cancel
        </button>
      </div>
    </section>
  );
}
