import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { HexDto, HexPatch, MapDetailDto } from '@dnd/shared';
import { api } from './api';
import { Breadcrumbs } from './components/Breadcrumbs';
import { CityGenerator } from './components/CityGenerator';
import { DistrictPanel } from './components/DistrictPanel';
import { HexGrid } from './components/HexGrid';
import { HexInspector } from './components/HexInspector';
import { HistoryPanel } from './components/HistoryPanel';
import { useUi } from './store';

export function App() {
  const qc = useQueryClient();
  const { mapId, selectedHexId, playerView, setMap, selectHex, setPlayerView } = useUi();

  const [showHistory, setShowHistory] = useState(false);

  const root = useQuery({ queryKey: ['root'], queryFn: api.rootMapId });
  const currentId = mapId ?? root.data ?? null;

  const map = useQuery({
    queryKey: ['map', currentId],
    queryFn: () => api.getMap(currentId!),
    enabled: currentId != null,
  });

  // Only maps generated as a city have districts; anything else 404s, which just means "none".
  const districts = useQuery({
    queryKey: ['districts', currentId],
    queryFn: () => api.getDistricts(currentId!),
    enabled: currentId != null && map.data?.map.kind === 'city',
    retry: false,
  });

  const patch = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: HexPatch }) => api.patchHex(id, patch),
    onSuccess: (updated) => {
      qc.setQueryData<MapDetailDto>(
        ['map', currentId],
        (old) =>
          old && { ...old, hexes: old.hexes.map((h) => (h.id === updated.id ? updated : h)) },
      );
    },
  });

  const history = useQuery({ queryKey: ['history'], queryFn: api.history, enabled: showHistory });
  // After a revert the current map may no longer exist, so go back to the root and refetch all.
  const reverted = () => {
    useUi.setState({ mapId: null, selectedHexId: null });
    void qc.invalidateQueries();
  };
  const undo = useMutation({ mutationFn: api.undo, onSuccess: reverted });
  const rollback = useMutation({ mutationFn: api.rollbackTo, onSuccess: reverted });
  const savePoint = useMutation({
    mutationFn: api.savePoint,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['history'] }),
  });

  if (root.isError || map.isError) {
    return (
      <div className="center">
        Can't reach the server. Is <code>npm run dev</code> running?
      </div>
    );
  }
  if (!map.data) return <div className="center">Loading…</div>;

  const { hexes, breadcrumbs, map: info } = map.data;
  const selected: HexDto | null = hexes.find((h) => h.id === selectedHexId) ?? null;
  const enter = (h: HexDto) => h.childMapId != null && setMap(h.childMapId);
  // Cities go on hexes of the world or a region, and only the DM generates.
  const canGenerate =
    selected != null &&
    selected.childMapId == null &&
    !playerView &&
    (info.kind === 'world' || info.kind === 'region');
  const imported = (newMapId: number) => {
    void qc.invalidateQueries();
    setMap(newMapId);
  };

  return (
    <div className="app">
      <header>
        <Breadcrumbs crumbs={breadcrumbs} onNavigate={setMap} />
        <label className="toggle">
          <input
            type="checkbox"
            checked={playerView}
            onChange={(e) => setPlayerView(e.target.checked)}
          />
          Player view
        </label>
        <button onClick={() => setShowHistory((v) => !v)}>History</button>
      </header>
      <main>
        <section className="map">
          {info.summary && !playerView && <p className="summary">{info.summary}</p>}
          <HexGrid
            hexes={hexes}
            selectedId={selectedHexId}
            playerView={playerView}
            onSelect={selectHex}
            onEnter={enter}
          />
        </section>
        {showHistory ? (
          <HistoryPanel
            entries={history.data ?? []}
            onUndo={(seq) => undo.mutate(seq)}
            onRollback={(seq) => rollback.mutate(seq)}
            onSavePoint={(label) => savePoint.mutate(label)}
          />
        ) : (
          <HexInspector
            hex={selected}
            playerView={playerView}
            onPatch={(id, p) => patch.mutate({ id, patch: p })}
            onEnter={enter}
          >
            {districts.data && (
              <DistrictPanel
                data={districts.data}
                client={api}
                selectedHexId={selectedHexId}
                onSelectHex={selectHex}
                onOpen={setMap}
                onImported={imported}
              />
            )}
            {canGenerate && (
              <CityGenerator key={selected.id} hex={selected} client={api} onImported={imported} />
            )}
          </HexInspector>
        )}
      </main>
    </div>
  );
}
