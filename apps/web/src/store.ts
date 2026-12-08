import { create } from 'zustand';

interface UiState {
  /** Map currently being viewed; null until the root map id is resolved. */
  mapId: number | null;
  selectedHexId: number | null;
  /** Player view hides unrevealed hexes and DM-only info. */
  playerView: boolean;
  setMap: (id: number) => void;
  selectHex: (id: number | null) => void;
  setPlayerView: (v: boolean) => void;
}

export const useUi = create<UiState>((set) => ({
  mapId: null,
  selectedHexId: null,
  playerView: false,
  setMap: (mapId) => set({ mapId, selectedHexId: null }),
  selectHex: (selectedHexId) => set({ selectedHexId }),
  setPlayerView: (playerView) => set({ playerView }),
}));
