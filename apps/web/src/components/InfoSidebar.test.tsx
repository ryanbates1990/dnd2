import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeDistrict, makeHex, makeMap } from '../test/fixtures';
import { InfoSidebar } from './InfoSidebar';

const hex = makeHex({
  id: 7,
  label: 'Market Square',
  revealed: false,
  childMapId: 4,
  poi: { kind: 'landmark', name: 'Dry Fountain', description: 'Old.', secret: 'Ledger inside.' },
});
const map = makeMap({ name: 'Saltmere', summary: 'A harbour town.' });

function setup(over: Partial<Parameters<typeof InfoSidebar>[0]> = {}) {
  const onPatch = vi.fn();
  const onEnter = vi.fn();
  const onGenerate = vi.fn();
  render(
    <InfoSidebar
      map={map}
      hex={hex}
      district={null}
      playerView={false}
      onPatch={onPatch}
      onEnter={onEnter}
      onGenerate={onGenerate}
      {...over}
    />,
  );
  return { onPatch, onEnter, onGenerate };
}

describe('InfoSidebar', () => {
  it('shows the map when nothing is selected, with a hint', () => {
    setup({ hex: null });
    expect(screen.getByRole('heading', { name: 'Saltmere' })).toBeInTheDocument();
    expect(screen.getByText('A harbour town.')).toBeInTheDocument();
    expect(screen.getByText(/select a hex/i)).toBeInTheDocument();
  });

  it('leads with the map a selected hex opens', () => {
    const city = makeMap({
      id: 77,
      name: 'Coldcrest',
      kind: 'city',
      summary: 'A walled stronghold.',
    });
    setup({ hex: makeHex({ childMapId: 77, revealed: true }), opens: city });
    expect(screen.getByRole('heading', { name: 'Coldcrest' })).toBeInTheDocument();
    expect(screen.getByText('A walled stronghold.')).toBeInTheDocument();
  });

  it('ignores an opened map that does not belong to the selected hex', () => {
    const other = makeMap({ id: 78, name: 'Elsewhere', kind: 'city' });
    setup({ hex: makeHex({ childMapId: 77, revealed: true }), opens: other });
    expect(screen.queryByRole('heading', { name: 'Elsewhere' })).not.toBeInTheDocument();
  });

  it('keeps a map summary from players even when the hex opens it', () => {
    const city = makeMap({
      id: 77,
      name: 'Coldcrest',
      kind: 'city',
      summary: 'A walled stronghold.',
    });
    setup({ hex: makeHex({ childMapId: 77, revealed: true }), opens: city, playerView: true });
    expect(screen.queryByText('A walled stronghold.')).not.toBeInTheDocument();
  });

  it('renders the selected hex as formatted markdown, with the DM secret for the DM', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Dry Fountain' })).toBeInTheDocument();
    expect(screen.getByText(/Ledger inside/)).toBeInTheDocument();
  });

  it('hides secrets, the map summary and every control but Enter in player view', () => {
    setup({ playerView: true, hex: { ...hex, revealed: true } });
    expect(screen.getByRole('heading', { name: 'Dry Fountain' })).toBeInTheDocument();
    expect(screen.queryByText(/Ledger inside/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reveal|hide/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /generate/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /enter/i })).toBeInTheDocument();
  });

  it('shows a player the map, not a hex that is still under fog', () => {
    setup({ playerView: true }); // the fixture hex is unrevealed
    expect(screen.queryByRole('heading', { name: 'Dry Fountain' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Saltmere' })).toBeInTheDocument();
  });

  it('does not render raw HTML from entity text', () => {
    setup({
      hex: makeHex({ notes: '<img src=x onerror=alert(1)> **bold**', revealed: true }),
      playerView: true,
    });
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
  });

  it('patches revealed when toggling fog, and offers Hide for a revealed hex', async () => {
    const { onPatch } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Reveal' }));
    expect(onPatch).toHaveBeenCalledWith(7, { revealed: true });
  });

  it('offers Hide for a revealed hex', async () => {
    const { onPatch } = setup({ hex: { ...hex, revealed: true } });
    await userEvent.click(screen.getByRole('button', { name: /hide/i }));
    expect(onPatch).toHaveBeenCalledWith(7, { revealed: false });
  });

  it('enters the child map', async () => {
    const { onEnter } = setup();
    await userEvent.click(screen.getByRole('button', { name: /enter/i }));
    expect(onEnter).toHaveBeenCalledWith(hex);
  });

  it('shows the district for an anchor hex, plus the point of interest if it has one', () => {
    setup({ district: makeDistrict({ name: 'The Docks', status: 'not_generated' }) });
    expect(screen.getByRole('heading', { name: 'The Docks' })).toBeInTheDocument();
    expect(screen.getByText(/not generated yet/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Dry Fountain' })).toBeInTheDocument();
  });

  it("does not repeat the district summary from the anchor cell's notes", () => {
    setup({
      hex: makeHex({
        id: 1,
        label: 'The Docks',
        notes: 'Nets and noise.',
        poi: { kind: 'guild', name: 'Auction Hall', description: 'Bids.' },
      }),
      district: makeDistrict({ summary: 'Nets and noise.' }),
    });
    expect(screen.getAllByText('Nets and noise.')).toHaveLength(1);
  });

  it('shows only the district for a bare anchor (its label would repeat the district)', () => {
    setup({
      hex: makeHex({ id: 1, label: 'The Docks', notes: 'Nets and noise.' }),
      district: makeDistrict(),
    });
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getAllByText('Nets and noise.')).toHaveLength(1);
  });

  it('offers Generate only when the caller says there is something to generate', async () => {
    const { onGenerate } = setup();
    await userEvent.click(screen.getByRole('button', { name: /generate/i }));
    expect(onGenerate).toHaveBeenCalled();
  });

  it('has no Generate button without a handler', () => {
    setup({ onGenerate: undefined });
    expect(screen.queryByRole('button', { name: /generate/i })).not.toBeInTheDocument();
  });
  it('offers Enter only when the caller says the hex can be entered', () => {
    setup({ hex: makeHex({ id: 2 }), canEnter: () => true });
    expect(screen.getByRole('button', { name: /enter/i })).toBeInTheDocument();
  });

  it('has no Enter button for a hex without a child map by default', () => {
    setup({ hex: makeHex({ id: 2 }) });
    expect(screen.queryByRole('button', { name: /enter/i })).not.toBeInTheDocument();
  });

  describe('expanding', () => {
    it('toggles from its button, which says which way it goes', async () => {
      const onToggleExpanded = vi.fn();
      const { rerender } = render(
        <InfoSidebar
          map={map}
          hex={hex}
          district={null}
          playerView={false}
          onPatch={vi.fn()}
          onEnter={vi.fn()}
          onToggleExpanded={onToggleExpanded}
        />,
      );
      const button = screen.getByRole('button', { name: 'Expand sidebar' });
      expect(button).toHaveAttribute('aria-expanded', 'false');
      await userEvent.click(button);
      // Exactly once: the header must not toggle it back.
      expect(onToggleExpanded).toHaveBeenCalledTimes(1);
      rerender(
        <InfoSidebar
          map={map}
          hex={hex}
          district={null}
          playerView={false}
          onPatch={vi.fn()}
          onEnter={vi.fn()}
          expanded
          onToggleExpanded={onToggleExpanded}
        />,
      );
      expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      expect(screen.getByRole('complementary', { name: 'Information' })).toHaveClass('expanded');
    });

    it('toggles from a click on the header', async () => {
      const onToggleExpanded = vi.fn();
      setup({ onToggleExpanded });
      await userEvent.click(screen.getByText('Details'));
      expect(onToggleExpanded).toHaveBeenCalledTimes(1);
    });

    it('does not toggle from the action buttons or the text', async () => {
      const onToggleExpanded = vi.fn();
      const { onPatch, onEnter, onGenerate } = setup({ onToggleExpanded });
      await userEvent.click(screen.getByRole('button', { name: 'Reveal' }));
      await userEvent.click(screen.getByRole('button', { name: /enter/i }));
      await userEvent.click(screen.getByRole('button', { name: /generate/i }));
      await userEvent.click(screen.getByRole('heading', { name: 'Dry Fountain' }));
      expect(onPatch).toHaveBeenCalled();
      expect(onEnter).toHaveBeenCalled();
      expect(onGenerate).toHaveBeenCalled();
      expect(onToggleExpanded).not.toHaveBeenCalled();
    });

    it('can be expanded in player view too', async () => {
      const onToggleExpanded = vi.fn();
      setup({ playerView: true, onToggleExpanded });
      await userEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
      expect(onToggleExpanded).toHaveBeenCalledTimes(1);
    });
  });
});
