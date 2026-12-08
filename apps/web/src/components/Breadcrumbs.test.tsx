import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Breadcrumbs } from './Breadcrumbs';

describe('Breadcrumbs', () => {
  const crumbs = [
    { mapId: 1, name: 'The Known World' },
    { mapId: 5, name: 'Brindlemark' },
  ];

  it('links ancestors and shows the current map as plain text', async () => {
    const onNavigate = vi.fn();
    render(<Breadcrumbs crumbs={crumbs} onNavigate={onNavigate} />);
    expect(screen.queryByRole('button', { name: 'Brindlemark' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'The Known World' }));
    expect(onNavigate).toHaveBeenCalledWith(1);
  });

  it('has no rename control unless a handler is given', () => {
    render(<Breadcrumbs crumbs={crumbs} onNavigate={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Rename map' })).not.toBeInTheDocument();
  });

  it('renames the current map on Enter', async () => {
    const onRename = vi.fn();
    render(<Breadcrumbs crumbs={crumbs} onNavigate={vi.fn()} onRename={onRename} />);
    await userEvent.click(screen.getByRole('button', { name: 'Rename map' }));
    const input = screen.getByLabelText('Map name');
    await userEvent.clear(input);
    await userEvent.type(input, 'New Brindlemark{Enter}');
    expect(onRename).toHaveBeenCalledWith('New Brindlemark');
    expect(screen.queryByLabelText('Map name')).not.toBeInTheDocument();
  });

  it('cancels on Escape and ignores unchanged or blank names', async () => {
    const onRename = vi.fn();
    render(<Breadcrumbs crumbs={crumbs} onNavigate={vi.fn()} onRename={onRename} />);
    await userEvent.click(screen.getByRole('button', { name: 'Rename map' }));
    await userEvent.type(screen.getByLabelText('Map name'), 'xyz{Escape}');
    expect(onRename).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Rename map' }));
    await userEvent.clear(screen.getByLabelText('Map name'));
    await userEvent.type(screen.getByLabelText('Map name'), '   {Enter}');
    expect(onRename).not.toHaveBeenCalled();
  });
});
