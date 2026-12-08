import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateBlankMapRequest, HexDto, HexPatch, MapDetailDto } from '@dnd/shared';
import { api } from './api';
import { BlankMapForm } from './components/BlankMapForm';
import { Breadcrumbs } from './components/Breadcrumbs';
import { CityGenerator } from './components/CityGenerator';
import { DistrictPanel } from './components/DistrictPanel';
import { HexGrid } from './components/HexGrid';
import { HexInspector } from './components/HexInspector';
import { HistoryPanel } from './components/HistoryPanel';
import { resolveEnterTarget } from './navigation';
import { useUi } from './store';

export function App() {
  const qc = useQueryClient();
  const {
    mapId,
    selectedHexId,
    pickedHexIds,
    playerView,
    showFog,
    setMap,
    selectHex,
    togglePick,
    setPlayerView,
    setShowFog,
  } = useUi();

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
      void qc.invalidateQueries({ queryKey: ['history'] });
    },
  });

  // Renaming changes names shown on ancestors and descendants too, so refetch everything.
  const rename = useMutation({
    mutationFn: (args: { id: number; name: string; expectedRev: number }) =>
      api.patchMap(args.id, { name: args.name, expectedRev: args.expectedRev }),
    onSuccess: () => qc.invalidateQueries(),
  });

  const blankMap = useMutation({
    mutationFn: ({ hexId, req }: { hexId: number; req: CreateBlankMapRequest }) =>
      api.createBlankMap(hexId, req),
    onSuccess: ({ mapId }) => {
      void qc.invalidateQueries();
      setMap(mapId);
    },
  });

  const history = useQuery({ queryKey: ['history'], queryFn: api.history, enabled: showHistory });
  // After a revert the current map may no longer exist, so go back to the root and refetch all.
  const reverted = () => {
    useUi.setState({ mapId: null, selectedHexId: null, pickedHexIds: [] });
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
  const enter = async (h: HexDto) => {
    if (h.childMapId == null) {
      // An unexplored world hex gets an empty region on demand (DM only).
      if (info.kind !== 'world' || playerView) return;
      const { mapId: regionId } = await api.createRegion(h.id);
      void qc.invalidateQueries();
      return setMap(regionId);
    }
    const target = await resolveEnterTarget(h, (id) =>
      qc.fetchQuery({ queryKey: ['map', id], queryFn: () => api.getMap(id) }),
    );
    if (target != null) setMap(target);
  };
  // Cities go on hexes of a region (one or several), and only the DM generates.
  const footprintIds = [...new Set([selectedHexId, ...pickedHexIds])].filter(
    (id): id is number => id != null,
  );
  const footprint = footprintIds
    .map((id) => hexes.find((h) => h.id === id))
    .filter((h): h is HexDto => h != null);
  const canGenerate =
    selected != null &&
    footprint.every((h) => h.childMapId == null) &&
    !playerView &&
    (info.kind === 'world' || info.kind === 'region');
  // A hex of a city map can open a blank district map (cities themselves are generated).
  const canCreateBlank =
    selected != null && selected.childMapId == null && !playerView && info.kind === 'city';
  const imported = (newMapId: number) => {
    void qc.invalidateQueries();
    setMap(newMapId);
  };

  return (
    <div className="app">
      <header>
        <Breadcrumbs
          crumbs={breadcrumbs}
          onNavigate={setMap}
          onRename={
            playerView
              ? undefined
              : (name) => rename.mutate({ id: info.id, name, expectedRev: info.rev })
          }
        />
        <label className="toggle">
          <input
            type="checkbox"
            checked={playerView}
            onChange={(e) => setPlayerView(e.target.checked)}
          />
          Player view
        </label>
        {!playerView && (
          <label className="toggle">
            <input
              type="checkbox"
              checked={showFog}
              onChange={(e) => setShowFog(e.target.checked)}
            />
            Show fog
          </label>
        )}
        <button onClick={() => setShowHistory((v) => !v)}>History</button>
      </header>
      <main>
        <section className="map">
          {info.summary && !playerView && <p className="summary">{info.summary}</p>}
          <HexGrid
            hexes={hexes}
            selectedId={selectedHexId}
            playerView={playerView}
            mapKind={info.kind}
            showFog={showFog}
            pickedIds={pickedHexIds}
            onTogglePick={playerView ? undefined : togglePick}
            onSelect={selectHex}
            onEnter={(h) => void enter(h)}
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
            onEdit={async (id, p) => void (await patch.mutateAsync({ id, patch: p }))}
            onEnter={(h) => void enter(h)}
          >
            {canCreateBlank && (
              <BlankMapForm
                key={selected.id}
                kind="district"
                defaultSize={{ width: 12, height: 12 }}
                onCreate={(req) => blankMap.mutate({ hexId: selected.id, req })}
              />
            )}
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
              <CityGenerator
                key={footprintIds.join(',')}
                hex={selected}
                extraHexIds={footprintIds.filter((id) => id !== selected.id)}
                client={api}
                onImported={imported}
              />
            )}
          </HexInspector>
        )}
      </main>
    </div>
  );
}
