import { useState } from 'react';
import type { CityDistrictsDto } from '@dnd/shared';
import type { DistrictClient } from '../api';

interface Props {
  data: CityDistrictsDto;
  client: Pick<DistrictClient, 'createDistrictJob'>;
  selectedHexId: number | null;
  /** Select a district's anchor hex on the city map (its generate form opens from there). */
  onSelectHex: (hexId: number) => void;
  /** Open a district that has been generated. */
  onOpen: (mapId: number) => void;
  /** Called after jobs were queued, so lists can refresh. */
  onQueued: () => void;
}

const STATUS_LABEL = {
  not_generated: 'not generated',
  pending: 'queued',
  generated: 'generated',
} as const;

/** The districts of a generated city: where each stands, and a way to queue the rest. */
export function DistrictPanel({
  data,
  client,
  selectedHexId,
  onSelectHex,
  onOpen,
  onQueued,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const todo = data.districts.filter((d) => d.status === 'not_generated');

  /** Queue every district that has no job yet, with the city's own parameters. */
  const queueAll = async () => {
    setBusy(true);
    setError(null);
    try {
      for (const d of todo) {
        await client.createDistrictJob({ parentJobId: data.overviewJobId, districtIndex: d.index });
      }
      onQueued();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="generator districts">
      <h3>Districts</h3>
      {todo.length > 0 ? (
        <button onClick={queueAll} disabled={busy}>
          {busy ? 'Queueing…' : `Queue all remaining (${todo.length})`}
        </button>
      ) : (
        <p className="muted">
          {data.districts.every((d) => d.status === 'generated')
            ? 'All districts generated.'
            : 'Every remaining district is queued.'}
        </p>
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
              <button onClick={() => onSelectHex(d.anchorHexId)} aria-label={`Set up ${d.name}`}>
                Set up…
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
