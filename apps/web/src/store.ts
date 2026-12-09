import { create } from 'zustand';

import type { ToolTab } from './components/ToolsPanel';

interface UiState {
  /** Map currently being viewed; null until the root map id is resolved. */
  mapId: number | null;
  selectedHexId: number | null;
  /** Extra hexes shift-picked to make a multi-hex footprint (on top of the selected one). */
  pickedHexIds: number[];
  /** Player view hides unrevealed hexes and DM-only info. */
  playerView: boolean;
  /** DM view shows everything by default; this dims unrevealed hexes the way players see them. */
  showFog: boolean;
  /** Which tab of the right-hand tools is open. */
  toolsTab: ToolTab;
  /** The info sidebar widened for reading. Kept across selections and maps. */
  infoExpanded: boolean;
  setToolsTab: (tab: ToolTab) => void;
  setInfoExpanded: (v: boolean) => void;
  toggleInfoExpanded: () => void;
  setMap: (id: number) => void;
  selectHex: (id: number | null) => void;
  togglePick: (id: number) => void;
  setPlayerView: (v: boolean) => void;
  setShowFog: (v: boolean) => void;
}

export const useUi = create<UiState>((set) => ({
  mapId: null,
  selectedHexId: null,
  pickedHexIds: [],
  playerView: false,
  showFog: false,
  toolsTab: 'generate',
  infoExpanded: false,
  setToolsTab: (toolsTab) => set({ toolsTab }),
  setInfoExpanded: (infoExpanded) => set({ infoExpanded }),
  toggleInfoExpanded: () => set((s) => ({ infoExpanded: !s.infoExpanded })),
  setMap: (mapId) => set({ mapId, selectedHexId: null, pickedHexIds: [] }),
  selectHex: (selectedHexId) => set({ selectedHexId, pickedHexIds: [] }),
  togglePick: (id) =>
    set((s) => ({
      pickedHexIds: s.pickedHexIds.includes(id)
        ? s.pickedHexIds.filter((x) => x !== id)
        : [...s.pickedHexIds, id],
    })),
  setPlayerView: (playerView) => set({ playerView }),
  setShowFog: (showFog) => set({ showFog }),
}));
