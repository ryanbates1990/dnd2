import { useState } from 'react';
import {
  AFFLUENCES,
  DENSITIES,
  DISTRICT_CHARACTERS,
  type DistrictDto,
  type DistrictOverrides,
} from '@dnd/shared';
import type { CityJobResponse, DistrictClient } from '../api';
import { QueuedJob } from './QueuedJob';

interface Props {
  district: DistrictDto;
  /** The imported city overview job the district belongs to. */
  parentJobId: number;
  client: Pick<DistrictClient, 'createDistrictJob' | 'submitResult'>;
  onOpenQueue: () => void;
  /** Called with the district map's id after a result pasted by hand is imported. */
  onImported: (mapId: number) => void;
  /** Called once a job is queued, so lists can refresh. */
  onQueued?: () => void;
}

const words = (id: string) => id.replaceAll('_', ' ');
const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/**
 * The parameters for one district that hasn't been generated, starting from what the city spec
 * says about it. Generate queues a job with these; the city's own spec is left alone.
 */
export function DistrictGenerator({
  district,
  parentJobId,
  client,
  onOpenQueue,
  onImported,
  onQueued,
}: Props) {
  const [character, setCharacter] = useState(district.character);
  const [affluence, setAffluence] = useState(district.affluence);
  const [density, setDensity] = useState(district.density);
  const [themes, setThemes] = useState(district.themes.join('\n'));
  const [landmarks, setLandmarks] = useState(district.landmarks.join('\n'));
  const [brief, setBrief] = useState(district.brief);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState<CityJobResponse | null>(null);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const overrides: DistrictOverrides = {
        character: character as DistrictOverrides['character'],
        affluence: affluence as DistrictOverrides['affluence'],
        density: density as DistrictOverrides['density'],
        themes: lines(themes),
        landmarks: lines(landmarks),
        brief: brief.trim(),
      };
      const made = await client.createDistrictJob({
        parentJobId,
        districtIndex: district.index,
        overrides,
      });
      setQueued(made);
      onQueued?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="generator" aria-label={`Generate ${district.name}`}>
      <h3>Generate {district.name}</h3>
      {district.summary && <p className="muted">{district.summary}</p>}
      {district.status === 'pending' && !queued && (
        <p className="muted">
          A job for this district is already queued (job #{district.pendingJobId}). Generating again
          queues a new one; import only one of them.
        </p>
      )}
      <div className="spec-fields">
        <label>
          Character
          <select value={character} onChange={(e) => setCharacter(e.target.value)}>
            {DISTRICT_CHARACTERS.map((c) => (
              <option key={c} value={c}>
                {words(c)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Affluence
          <select value={affluence} onChange={(e) => setAffluence(e.target.value)}>
            {AFFLUENCES.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <label>
          Density
          <select value={density} onChange={(e) => setDensity(e.target.value)}>
            {DENSITIES.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label>
          Themes (one per line)
          <textarea rows={2} value={themes} onChange={(e) => setThemes(e.target.value)} />
        </label>
        <label>
          Must include (one place per line)
          <textarea
            rows={3}
            placeholder="a smuggler's cellar under the tannery"
            value={landmarks}
            onChange={(e) => setLandmarks(e.target.value)}
          />
        </label>
        <label>
          In your words
          <textarea
            rows={3}
            placeholder="What should this district feel like? Any tensions or people?"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="row">
        <button onClick={generate} disabled={busy}>
          {busy ? 'Queueing…' : 'Generate'}
        </button>
      </div>
      {queued && (
        <QueuedJob
          jobId={queued.job.id}
          prompt={queued.prompt}
          onOpenQueue={onOpenQueue}
          onImport={async (text) => {
            const { mapId } = await client.submitResult(queued.job.id, text);
            onImported(mapId);
          }}
        />
      )}
    </section>
  );
}
