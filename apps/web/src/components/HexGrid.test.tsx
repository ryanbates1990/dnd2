import { render, screen } from '@testing-library/react';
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
    const { onSelect } = setup();
    await userEvent.click(screen.getByText('Town'));
    expect(onSelect).toHaveBeenCalledWith(3);
  });

  it('does not select hidden hexes in player view', async () => {
    const { container, onSelect } = setup({ playerView: true });
    const hiddenPolygon = container.querySelectorAll('polygon')[1]!;
    await userEvent.click(hiddenPolygon);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('enters a hex with a child map on double-click, and ignores others', async () => {
    const { onEnter } = setup();
    await userEvent.dblClick(screen.getByText('Town'));
    expect(onEnter).toHaveBeenCalledWith(expect.objectContaining({ id: 3, childMapId: 9 }));
    onEnter.mockClear();
    await userEvent.dblClick(screen.getByText('Open Field'));
    expect(onEnter).not.toHaveBeenCalled();
  });
});
