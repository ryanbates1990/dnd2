import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HistoryPanel } from './HistoryPanel';

const entries = [
  { seq: 3, label: 'Edit hex 1,1', pinned: false, undoes: null, createdAt: '', changes: 1 },
  { seq: 2, label: 'Before the siege', pinned: true, undoes: null, createdAt: '', changes: 0 },
  {
    seq: 1,
    label: 'Import city: Saltmere',
    pinned: false,
    undoes: null,
    createdAt: '',
    changes: 90,
  },
];

describe('HistoryPanel', () => {
  it('offers undo only for versions that changed rows, and no rollback on the latest', async () => {
    const onUndo = vi.fn();
    const onRollback = vi.fn();
    render(
      <HistoryPanel
        entries={entries}
        onUndo={onUndo}
        onRollback={onRollback}
        onSavePoint={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Roll back to here' })).toHaveLength(2);
    await userEvent.click(screen.getAllByRole('button', { name: 'Undo' })[0]!);
    expect(onUndo).toHaveBeenCalledWith(3);
    await userEvent.click(screen.getAllByRole('button', { name: 'Roll back to here' })[0]!);
    expect(onRollback).toHaveBeenCalledWith(2);
  });

  it('submits a named save point', async () => {
    const onSavePoint = vi.fn();
    render(
      <HistoryPanel entries={[]} onUndo={vi.fn()} onRollback={vi.fn()} onSavePoint={onSavePoint} />,
    );
    expect(screen.getByRole('button', { name: 'Save point' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Save point name'), 'Act 1');
    await userEvent.click(screen.getByRole('button', { name: 'Save point' }));
    expect(onSavePoint).toHaveBeenCalledWith('Act 1');
  });
});
