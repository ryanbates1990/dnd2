import { useState } from 'react';
import type { CityDistrictsDto, DistrictDto } from '@dnd/shared';
import type { DistrictClient } from '../api';
import { PromptPanel } from './PromptPanel';

interface Props {
  data: CityDistrictsDto;
  client: DistrictClient;
  selectedHexId: number | null;
  /** Select a district's anchor hex on the city map. */
  onSelectHex: (hexId: number) => void;
  /** Open a district that has been generated. */
  onOpen: (mapId: number) => void;
  /** Called with the district map's id after a successful import. */
  onImported: (mapId: number) => void;
}

interface Active {
  district: DistrictDto;
  jobId: number;
  prompt: string;
}

const STATUS_LABEL = {
  not_generated: 'not generated',
  pending: 'prompt ready',
  generated: 'generated',
} as const;

/** The districts of a generated city: where each stands, and the prompt flow for the rest. */
export function DistrictPanel({
  data,
  client,
  selectedHexId,
  onSelectHex,
  onOpen,
  onImported,
}: Props) {
  const [active, setActive] = useState<Active | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remaining = data.districts.filter((d) => d.status !== 'generated');
  const next = remaining[0];

  /** Open the prompt for a district: resume its pending one, or make a new one. */
  const start = async (district: DistrictDto) => {
    setBusy(true);
    setError(null);
    try {
      if (district.status === 'pending' && district.pendingJobId != null) {
        const job = await client.getJob(district.pendingJobId);
        setActive({ district, jobId: job.id, prompt: job.prompt });
      } else {
        const made = await client.createDistrictJob({
          parentJobId: data.overviewJobId,
          districtIndex: district.index,
        });
        setActive({ district, jobId: made.job.id, prompt: made.prompt });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (active) {
    return (
      <section className="generator">
        <h3>{active.district.name}</h3>
        {active.district.summary && <p className="muted">{active.district.summary}</p>}
        <PromptPanel
          prompt={active.prompt}
          onImport={async (text) => {
            const { mapId } = await client.submitResult(active.jobId, text);
            setActive(null);
            onImported(mapId);
          }}
        />
        <div className="row">
          <button className="link" onClick={() => setActive(null)}>
            ◂ Back to districts
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="generator districts">
      <h3>Districts</h3>
      {next ? (
        <button onClick={() => start(next)} disabled={busy}>
          Generate next: {next.name} ({remaining.length} left)
        </button>
      ) : (
        <p className="muted">All districts generated.</p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <ul className="district-list">
        {data.districts.map((d) => (
          <li key={d.index} className={d.anchorHexId === selectedHexId ? 'selected' : ''}>
            <div className="district-head">
              <button className="link" onClick={() => onSelectHex(d.anchorHexId)}>
                {d.name}
              </button>
              <span className={`status ${d.status}`}>{STATUS_LABEL[d.status]}</span>
            </div>
            <small className="muted">
              {d.character} · {d.affluence} · {d.density}
            </small>
            {d.status === 'generated' && d.mapId != null ? (
              <button onClick={() => onOpen(d.mapId!)} aria-label={`Open ${d.name}`}>
                Open ▸
              </button>
            ) : (
              <button
                onClick={() => start(d)}
                disabled={busy}
                aria-label={`${d.status === 'pending' ? 'Resume' : 'Generate'} ${d.name}`}
              >
                {d.status === 'pending' ? 'Resume prompt' : 'Generate'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
