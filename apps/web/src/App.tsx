import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateBlankMapRequest, HexDto, HexPatch, MapDetailDto } from '@dnd/shared';
import { api } from './api';
import { Breadcrumbs } from './components/Breadcrumbs';
import { EditPanel } from './components/EditPanel';
import { GenerateTab } from './components/GenerateTab';
import { HexGrid } from './components/HexGrid';
import { HistoryPanel } from './components/HistoryPanel';
import { InfoSidebar } from './components/InfoSidebar';
import { QueuePanel } from './components/QueuePanel';
import { ToolsPanel } from './components/ToolsPanel';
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
    toolsTab,
    setToolsTab,
    infoExpanded,
    toggleInfoExpanded,
  } = useUi();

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

  // What the selected hex opens, so the sidebar can describe it (shares the cache with entering).
  const selectedChildId = map.data?.hexes.find((h) => h.id === selectedHexId)?.childMapId ?? null;
  const opens = useQuery({
    queryKey: ['map', selectedChildId],
    queryFn: () => api.getMap(selectedChildId!),
    enabled: selectedChildId != null,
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

  // Deleting a map frees its hex for something new; show the map it hung from.
  const deleteMap = useMutation({
    mutationFn: (id: number) => api.deleteMap(id),
    onSuccess: ({ parentMapId }) => {
      setMap(parentMapId);
      void qc.invalidateQueries();
    },
  });

  const blankMap = useMutation({
    mutationFn: ({ hexId, req }: { hexId: number; req: CreateBlankMapRequest }) =>
      api.createBlankMap(hexId, req),
    onSuccess: ({ mapId }) => {
      void qc.invalidateQueries();
      setMap(mapId);
    },
  });

  // The queue is filled from outside (the run-queue skill imports on the server), so poll it,
  // faster while something is waiting.
  const jobs = useQuery({
    queryKey: ['jobs'],
    queryFn: api.listJobs,
    refetchInterval: (q) => (q.state.data?.some((j) => j.status === 'pending') ? 2000 : 5000),
  });
  const waiting = jobs.data?.filter((j) => j.status === 'pending').length ?? 0;
  // A job imported behind our back changes maps: refetch them so the result simply appears.
  const importedCount = useRef<number | null>(null);
  useEffect(() => {
    if (!jobs.data) return;
    const n = jobs.data.filter((j) => j.status === 'imported').length;
    if (importedCount.current != null && n > importedCount.current) {
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'jobs' });
    }
    importedCount.current = n;
  }, [jobs.data, qc]);
  const queueAction = useMutation({
    mutationFn: ({ id, action }: { id: number; action: 'cancel' | 'retry' }) =>
      action === 'cancel' ? api.cancelJob(id) : api.retryJob(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['jobs'] }),
  });

  const history = useQuery({
    queryKey: ['history'],
    queryFn: api.history,
    enabled: toolsTab === 'history',
  });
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
  const cityFootprint =
    selected != null &&
    footprint.every((h) => h.childMapId == null) &&
    !playerView &&
    (info.kind === 'world' || info.kind === 'region')
      ? footprint
      : null;
  // The district whose anchor hex is selected (generated cities only).
  const district = districts.data?.districts.find((d) => d.anchorHexId === selectedHexId) ?? null;
  const canGenerateHere =
    !playerView && (cityFootprint != null || (district != null && district.status !== 'generated'));
  const imported = (newMapId: number) => {
    void qc.invalidateQueries();
    setMap(newMapId);
  };
  const queued = () => void qc.invalidateQueries({ queryKey: ['jobs'] });
  const openQueue = () => setToolsTab('queue');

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
          onDelete={
            playerView || info.parentHexId == null ? undefined : () => deleteMap.mutate(info.id)
          }
          deleteWarning={
            info.kind === 'world' || info.kind === 'region'
              ? 'everything inside it'
              : info.kind === 'city'
                ? 'its districts'
                : 'its contents'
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
      </header>
      <main
        className={[playerView && 'no-tools', infoExpanded && 'info-expanded']
          .filter(Boolean)
          .join(' ')}
      >
        <InfoSidebar
          map={info}
          hex={selected}
          district={district}
          opens={opens.data?.map ?? null}
          playerView={playerView}
          onPatch={(id, p) => patch.mutate({ id, patch: p })}
          onEnter={(h) => void enter(h)}
          // The DM can open any world hex: an unexplored one gets a region on demand.
          canEnter={(h) => h.childMapId != null || (info.kind === 'world' && !playerView)}
          onGenerate={canGenerateHere ? () => setToolsTab('generate') : undefined}
          expanded={infoExpanded}
          onToggleExpanded={toggleInfoExpanded}
        />
        <section className="map">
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
        {!playerView && (
          <ToolsPanel
            tab={toolsTab}
            onTab={setToolsTab}
            waiting={waiting}
            panels={{
              edit: (
                <EditPanel
                  map={info}
                  hex={selected}
                  onPatch={(id, p) => patch.mutate({ id, patch: p })}
                  onEditHex={async (id, p) => void (await patch.mutateAsync({ id, patch: p }))}
                  onEditMap={async (p) => {
                    await api.patchMap(info.id, p);
                    await qc.invalidateQueries();
                  }}
                />
              ),
              generate: (
                <GenerateTab
                  map={info}
                  hex={selected}
                  districts={districts.data ?? null}
                  district={district}
                  cityFootprint={cityFootprint}
                  client={api}
                  onSelectHex={selectHex}
                  onOpenMap={setMap}
                  onOpenQueue={openQueue}
                  onQueued={queued}
                  onImported={imported}
                  onCreateBlank={(hexId, req) => blankMap.mutate({ hexId, req })}
                />
              ),
              queue: (
                <QueuePanel
                  jobs={jobs.data ?? []}
                  onCancel={async (id) =>
                    void (await queueAction.mutateAsync({ id, action: 'cancel' }))
                  }
                  onRetry={async (id) =>
                    void (await queueAction.mutateAsync({ id, action: 'retry' }))
                  }
                  onCopyPrompt={async (id) => {
                    await navigator.clipboard.writeText((await api.getJob(id)).prompt);
                  }}
                />
              ),
              history: (
                <HistoryPanel
                  entries={history.data ?? []}
                  onUndo={(seq) => undo.mutate(seq)}
                  onRollback={(seq) => rollback.mutate(seq)}
                  onSavePoint={(label) => savePoint.mutate(label)}
                />
              ),
            }}
          />
        )}
      </main>
    </div>
  );
}
