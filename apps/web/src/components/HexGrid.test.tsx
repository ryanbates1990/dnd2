import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeHex } from '../test/fixtures';
import { HexGrid } from './HexGrid';

const hexes = [
  makeHex({ id: 1, q: 0, r: 0, label: 'Open Field' }),
  makeHex({ id: 2, q: 1, r: 0, revealed: false, label: 'Hidden Keep' }),
  makeHex({ id: 3, q: 2, r: 0, childMapId: 9, label: 'Town' }),
];

function setup(props: Partial<Parameters<typeof HexGrid>[0]> = {}) {
  const onSelect = vi.fn();
  const onEnter = vi.fn();
  const view = render(
    <HexGrid
      hexes={hexes}
      selectedId={null}
      playerView={false}
      onSelect={onSelect}
      onEnter={onEnter}
      {...props}
    />,
  );
  return { onSelect, onEnter, ...view };
}

describe('HexGrid', () => {
  it('renders one polygon per hex', () => {
    const { container } = setup();
    expect(container.querySelectorAll('polygon')).toHaveLength(3);
  });

  it('shows fogged hex labels to the DM', () => {
    setup();
    expect(screen.getByText('Hidden Keep')).toBeInTheDocument();
  });

  it('hides unrevealed hexes in player view', () => {
    setup({ playerView: true });
    expect(screen.queryByText('Hidden Keep')).not.toBeInTheDocument();
    expect(screen.getByText('Open Field')).toBeInTheDocument();
  });

  it('selects a hex on click', async () => {
    // Labels are click-through (pointer-events: none), so the hex underneath takes the click.
    const { container, onSelect } = setup();
    await userEvent.click(container.querySelectorAll('polygon')[2]!);
    expect(onSelect).toHaveBeenCalledWith(3);
  });

  it('does not select hidden hexes in player view', async () => {
    const { container, onSelect } = setup({ playerView: true });
    const hiddenPolygon = container.querySelectorAll('polygon')[1]!;
    await userEvent.click(hiddenPolygon);
    expect(onSelect).not.toHaveBeenCalled();
  });

  describe('on a region map', () => {
    const child = { id: 9, name: 'Saltmere', kind: 'city' as const, districtCount: 3 };
    const region = [
      makeHex({ id: 1, q: 0, r: 0 }),
      makeHex({ id: 2, q: 1, r: 0, childMapId: 9, child }),
      makeHex({ id: 3, q: 2, r: 0, childMapId: 9, child }),
    ];

    it('colours a footprint as one area with a single label', () => {
      const { container } = setup({ hexes: region, mapKind: 'region' });
      const fills = [...container.querySelectorAll('polygon')].map((p) => p.getAttribute('fill'));
      expect(fills[1]).toBe(fills[2]);
      expect(fills[0]).not.toBe(fills[1]);
      expect(screen.getAllByText('Saltmere')).toHaveLength(1);
    });

    it('highlights every hex of the footprint on hover', async () => {
      const { container } = setup({ hexes: region, mapKind: 'region' });
      await userEvent.hover(container.querySelectorAll('.hex')[1]!);
      expect(container.querySelectorAll('.hex.group-hover')).toHaveLength(2);
    });

    it('selects the whole footprint on a single click of any member, without entering', async () => {
      const { container, onEnter, onSelect } = setup({ hexes: region, mapKind: 'region' });
      await userEvent.click(container.querySelectorAll('polygon')[2]!);
      expect(onSelect).toHaveBeenCalledWith(2);
      expect(onEnter).not.toHaveBeenCalled();
    });

    it('enters the footprint on a double click of any member', async () => {
      const { container, onEnter, onSelect } = setup({ hexes: region, mapKind: 'region' });
      await userEvent.dblClick(container.querySelectorAll('polygon')[2]!);
      expect(onEnter).toHaveBeenCalledTimes(1);
      expect(onEnter).toHaveBeenCalledWith(expect.objectContaining({ childMapId: 9 }));
      // The clicks before the double click only select the same footprint.
      expect(new Set(onSelect.mock.calls.map((c) => c[0]))).toEqual(new Set([2]));
    });

    it('does not enter plain terrain on a double click, or while shift-picking', async () => {
      const onTogglePick = vi.fn();
      const { container, onEnter } = setup({ hexes: region, mapKind: 'region', onTogglePick });
      await userEvent.dblClick(container.querySelectorAll('polygon')[0]!);
      fireEvent.doubleClick(container.querySelectorAll('polygon')[1]!, { shiftKey: true });
      expect(onEnter).not.toHaveBeenCalled();
    });

    it('selects plain terrain, and shift-click picks it for a bigger footprint', async () => {
      const onTogglePick = vi.fn();
      const { container, onSelect } = setup({ hexes: region, mapKind: 'region', onTogglePick });
      const plain = container.querySelectorAll('polygon')[0]!;
      await userEvent.click(plain);
      expect(onSelect).toHaveBeenCalledWith(1);
      fireEvent.click(plain, { shiftKey: true });
      expect(onTogglePick).toHaveBeenCalledWith(1);
    });
  });

  it('groups city hexes by district: click selects via the anchor, double click enters', async () => {
    const city = [
      makeHex({ id: 1, q: 0, r: 0, district: 'Docks' }),
      makeHex({ id: 2, q: 1, r: 0, district: 'Docks', childMapId: 5 }),
      makeHex({ id: 3, q: 2, r: 0, district: 'Market' }),
    ];
    const { container, onEnter, onSelect } = setup({ hexes: city, mapKind: 'city' });
    await userEvent.click(container.querySelectorAll('polygon')[0]!);
    expect(onSelect).toHaveBeenCalledWith(2);
    expect(onEnter).not.toHaveBeenCalled();
    await userEvent.dblClick(container.querySelectorAll('polygon')[0]!);
    expect(onEnter).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
    // An ungenerated district can't be entered yet; it is selected so it can be generated.
    onEnter.mockClear();
    await userEvent.dblClick(container.querySelectorAll('polygon')[2]!);
    expect(onSelect).toHaveBeenLastCalledWith(3);
    expect(onEnter).not.toHaveBeenCalled();
  });

  it('shows city dots on the world map; click selects a world hex, double click enters', async () => {
    const world = [
      makeHex({
        id: 1,
        cities: [{ id: 4, name: 'Brindlemark', dx: 0, dy: 0 }],
        childMapId: 8,
      }),
      makeHex({ id: 2, q: 1, r: 0 }),
    ];
    const { container, onEnter, onSelect } = setup({ hexes: world, mapKind: 'world' });
    expect(screen.getByText('Brindlemark')).toBeInTheDocument();
    await userEvent.click(container.querySelector('polygon')!);
    expect(onSelect).toHaveBeenCalledWith(1);
    expect(onEnter).not.toHaveBeenCalled();
    await userEvent.dblClick(container.querySelector('polygon')!);
    expect(onEnter).toHaveBeenCalledTimes(1);
    // Unexplored world hexes can be entered too (the app makes a region on demand).
    await userEvent.dblClick(container.querySelectorAll('polygon')[1]!);
    expect(onEnter).toHaveBeenLastCalledWith(expect.objectContaining({ id: 2 }));
  });

  it('shift-click on a world hex picks it instead of selecting', () => {
    const onTogglePick = vi.fn();
    const { container, onSelect } = setup({
      hexes: [makeHex({ id: 1 })],
      mapKind: 'world',
      onTogglePick,
    });
    fireEvent.click(container.querySelector('polygon')!, { shiftKey: true });
    expect(onTogglePick).toHaveBeenCalledWith(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('never lets a player enter a hex still under fog', async () => {
    const fogged = [makeHex({ id: 1, revealed: false, childMapId: 9, label: 'Crypt' })];
    const { container, onEnter, onSelect } = setup({ hexes: fogged, playerView: true });
    await userEvent.dblClick(container.querySelector('polygon')!);
    expect(onEnter).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('lets the DM hide fog entirely, but not the players', () => {
    const { container, rerender } = setup({ showFog: false });
    const fill = () => container.querySelectorAll('polygon')[1]!.getAttribute('fill');
    expect(fill()).not.toBe('#3a3a46');
    rerender(
      <HexGrid
        hexes={hexes}
        selectedId={null}
        playerView
        showFog={false}
        onSelect={vi.fn()}
        onEnter={vi.fn()}
      />,
    );
    expect(fill()).toBe('#15151b');
  });

  it('enters a hex with a child map on double-click, and ignores others', async () => {
    const { container, onEnter, onSelect } = setup();
    const polygons = container.querySelectorAll('polygon');
    await userEvent.click(polygons[2]!);
    expect(onEnter).not.toHaveBeenCalled();
    await userEvent.dblClick(polygons[2]!);
    expect(onSelect).toHaveBeenCalledWith(3);
    expect(onEnter).toHaveBeenCalledWith(expect.objectContaining({ id: 3, childMapId: 9 }));
    onEnter.mockClear();
    await userEvent.dblClick(polygons[0]!);
    expect(onEnter).not.toHaveBeenCalled();
  });
});
