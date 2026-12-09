import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeHex, makeMap } from '../test/fixtures';
import { EditPanel } from './EditPanel';

const hex = makeHex({ id: 7, rev: 2, label: 'Market Square', dmNotes: '' });
const map = makeMap({ id: 3, rev: 5, name: 'Saltmere', summary: 'A harbour town.' });

function setup(h: typeof hex | null = hex) {
  const handlers = {
    onPatch: vi.fn(),
    onEditHex: vi.fn().mockResolvedValue(undefined),
    onEditMap: vi.fn().mockResolvedValue(undefined),
  };
  render(<EditPanel map={map} hex={h} {...handlers} />);
  return handlers;
}

describe('EditPanel', () => {
  it('edits the selected hex through the hex form', async () => {
    const { onEditHex } = setup();
    const label = screen.getByLabelText('Label');
    await userEvent.clear(label);
    await userEvent.type(label, 'Old Market');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onEditHex).toHaveBeenCalledWith(7, { expectedRev: 2, label: 'Old Market' });
  });

  it('saves DM notes on blur only when changed', async () => {
    const { onPatch } = setup();
    const box = screen.getByLabelText(/DM notes/i);
    await userEvent.click(box);
    await userEvent.tab();
    expect(onPatch).not.toHaveBeenCalled();
    await userEvent.type(box, 'Remember the ledger');
    await userEvent.tab();
    expect(onPatch).toHaveBeenCalledWith(7, { dmNotes: 'Remember the ledger' });
  });

  it('still lets the DM edit the map when no hex is selected', () => {
    setup(null);
    expect(screen.getByText(/select a hex to edit/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Map name')).toHaveValue('Saltmere');
  });

  it('saves the map name and summary, pinned to its revision, and only when changed', async () => {
    const { onEditMap } = setup(null);
    expect(screen.getByRole('button', { name: 'Save map' })).toBeDisabled();
    const summary = screen.getByLabelText('Map summary');
    await userEvent.clear(summary);
    await userEvent.type(summary, 'Fishing, mostly.');
    await userEvent.click(screen.getByRole('button', { name: 'Save map' }));
    expect(onEditMap).toHaveBeenCalledWith({ expectedRev: 5, summary: 'Fishing, mostly.' });
  });
});
