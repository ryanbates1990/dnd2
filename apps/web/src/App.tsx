import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { HexDto, HexPatch, MapDetailDto } from '@dnd/shared';
import { api } from './api';
import { Breadcrumbs } from './components/Breadcrumbs';
import { HexGrid } from './components/HexGrid';
import { HexInspector } from './components/HexInspector';
import { useUi } from './store';

export function App() {
  const qc = useQueryClient();
  const { mapId, selectedHexId, playerView, setMap, selectHex, setPlayerView } = useUi();

  const root = useQuery({ queryKey: ['root'], queryFn: api.rootMapId });
  const currentId = mapId ?? root.data ?? null;

  const map = useQuery({
    queryKey: ['map', currentId],
    queryFn: () => api.getMap(currentId!),
    enabled: currentId != null,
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
        <HexInspector
          hex={selected}
          playerView={playerView}
          onPatch={(id, p) => patch.mutate({ id, patch: p })}
          onEnter={enter}
        />
      </main>
    </div>
  );
}
