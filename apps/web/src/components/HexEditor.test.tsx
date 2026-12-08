import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api';
import { makeHex } from '../test/fixtures';
import { HexEditor } from './HexEditor';
import { HexInspector } from './HexInspector';

const hex = makeHex({
  id: 7,
  rev: 3,
  label: 'Market Square',
  terrain: 'plaza',
  notes: 'Busy.',
  poi: { kind: 'shop', name: 'Quill', description: 'Stationer', secret: 'Forger' },
});

function setup(onSave = vi.fn().mockResolvedValue(undefined), h = hex) {
  const onCancel = vi.fn();
  render(<HexEditor hex={h} onSave={onSave} onCancel={onCancel} />);
  return { onSave, onCancel };
}

describe('HexEditor', () => {
  it('sends only the changed fields, pinned to the edited revision', async () => {
    const { onSave, onCancel } = setup();
    const label = screen.getByLabelText('Label');
    await userEvent.clear(label);
    await userEvent.type(label, 'Old Market');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({ expectedRev: 3, label: 'Old Market' });
    expect(onCancel).toHaveBeenCalled();
  });

  it('closes without saving when nothing changed', async () => {
    const { onSave, onCancel } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();
  });

  it('sends null to clear a label, and changes terrain', async () => {
    const { onSave } = setup();
    await userEvent.clear(screen.getByLabelText('Label'));
    await userEvent.selectOptions(screen.getByLabelText('Terrain'), 'park');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({ expectedRev: 3, label: null, terrain: 'park' });
  });

  it('edits the point of interest as a whole', async () => {
    const { onSave } = setup();
    const name = screen.getByLabelText('POI name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Quill & Co');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({
      expectedRev: 3,
      poi: { kind: 'shop', name: 'Quill & Co', description: 'Stationer', secret: 'Forger' },
    });
  });

  it('removes the point of interest', async () => {
    const { onSave } = setup();
    await userEvent.click(screen.getByLabelText('Point of interest'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({ expectedRev: 3, poi: null });
  });

  it('adds a point of interest to a bare hex, and insists on a name', async () => {
    const { onSave } = setup(undefined, makeHex({ id: 2, rev: 1 }));
    await userEvent.click(screen.getByLabelText('Point of interest'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/needs a name/i);
    expect(onSave).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('POI name'), 'Old Well');
    await userEvent.selectOptions(screen.getByLabelText('POI kind'), 'landmark');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith({
      expectedRev: 1,
      poi: { kind: 'landmark', name: 'Old Well', description: '' },
    });
  });

  it('explains a conflict and stays open', async () => {
    const onSave = vi.fn().mockRejectedValue(new ApiError(409, {}, 'conflict'));
    const { onCancel } = setup(onSave);
    await userEvent.type(screen.getByLabelText('Notes'), ' More.');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/changed elsewhere/i);
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe('HexInspector editing', () => {
  const inspector = (playerView: boolean, onEdit?: () => Promise<void>) =>
    render(
      <HexInspector
        hex={hex}
        playerView={playerView}
        onPatch={vi.fn()}
        onEdit={onEdit}
        onEnter={vi.fn()}
      />,
    );

  it('opens the editor from the Edit button and closes it on cancel', async () => {
    inspector(false, vi.fn().mockResolvedValue(undefined));
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Terrain')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Terrain')).not.toBeInTheDocument();
  });

  it('offers no editing in player view, or without an edit handler', () => {
    inspector(true, vi.fn());
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('has no Edit button when no handler is given', () => {
    inspector(false);
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });
});
