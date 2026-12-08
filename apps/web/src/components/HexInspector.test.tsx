import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeHex } from '../test/fixtures';
import { HexInspector } from './HexInspector';

const hex = makeHex({
  id: 7,
  label: 'Market Square',
  revealed: false,
  childMapId: 4,
  poi: { kind: 'landmark', name: 'Dry Fountain', description: 'Old.', secret: 'Ledger inside.' },
});

function setup(playerView: boolean, h = hex) {
  const onPatch = vi.fn();
  const onEnter = vi.fn();
  render(<HexInspector hex={h} playerView={playerView} onPatch={onPatch} onEnter={onEnter} />);
  return { onPatch, onEnter };
}

describe('HexInspector', () => {
  it('prompts to select a hex when none is selected', () => {
    render(<HexInspector hex={null} playerView={false} onPatch={vi.fn()} onEnter={vi.fn()} />);
    expect(screen.getByText(/select a hex/i)).toBeInTheDocument();
  });

  it('still shows extra tools when no hex is selected', () => {
    render(
      <HexInspector hex={null} playerView={false} onPatch={vi.fn()} onEnter={vi.fn()}>
        <button>District tool</button>
      </HexInspector>,
    );
    expect(screen.getByRole('button', { name: 'District tool' })).toBeInTheDocument();
  });

  it('shows DM-only secrets and controls to the DM', () => {
    setup(false);
    expect(screen.getByText(/Ledger inside/)).toBeInTheDocument();
    expect(screen.getByLabelText(/DM notes/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reveal' })).toBeInTheDocument();
  });

  it('hides secrets, DM notes and fog controls in player view', () => {
    setup(true);
    expect(screen.queryByText(/Ledger inside/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/DM notes/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reveal|hide/i })).not.toBeInTheDocument();
    expect(screen.getByText('Dry Fountain', { exact: false })).toBeInTheDocument();
  });

  it('patches revealed when toggling fog', async () => {
    const { onPatch } = setup(false);
    await userEvent.click(screen.getByRole('button', { name: 'Reveal' }));
    expect(onPatch).toHaveBeenCalledWith(7, { revealed: true });
  });

  it('offers Hide for a revealed hex', async () => {
    const { onPatch } = setup(false, { ...hex, revealed: true });
    await userEvent.click(screen.getByRole('button', { name: /hide/i }));
    expect(onPatch).toHaveBeenCalledWith(7, { revealed: false });
  });

  it('saves DM notes on blur only when changed', async () => {
    const { onPatch } = setup(false);
    const box = screen.getByLabelText(/DM notes/i);
    await userEvent.click(box);
    await userEvent.tab();
    expect(onPatch).not.toHaveBeenCalled();
    await userEvent.type(box, 'Remember the ledger');
    await userEvent.tab();
    expect(onPatch).toHaveBeenCalledWith(7, { dmNotes: 'Remember the ledger' });
  });

  it('renders extra tools passed as children for the selected hex', () => {
    render(
      <HexInspector hex={hex} playerView={false} onPatch={vi.fn()} onEnter={vi.fn()}>
        <button>Extra tool</button>
      </HexInspector>,
    );
    expect(screen.getByRole('button', { name: 'Extra tool' })).toBeInTheDocument();
  });

  it('enters the child map', async () => {
    const { onEnter } = setup(true);
    await userEvent.click(screen.getByRole('button', { name: /enter/i }));
    expect(onEnter).toHaveBeenCalledWith(hex);
  });
});
