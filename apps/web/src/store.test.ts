import { beforeEach, describe, expect, it } from 'vitest';
import { useUi } from './store';

describe('ui store', () => {
  beforeEach(() => useUi.setState({ mapId: null, selectedHexId: null, playerView: false }));

  it('clears the selected hex when changing maps', () => {
    useUi.getState().selectHex(12);
    useUi.getState().setMap(3);
    expect(useUi.getState()).toMatchObject({ mapId: 3, selectedHexId: null });
  });

  it('toggles player view', () => {
    useUi.getState().setPlayerView(true);
    expect(useUi.getState().playerView).toBe(true);
  });

  it('remembers the open tools tab, and keeps it when changing maps', () => {
    useUi.getState().setToolsTab('queue');
    useUi.getState().setMap(2);
    expect(useUi.getState().toolsTab).toBe('queue');
  });
});
