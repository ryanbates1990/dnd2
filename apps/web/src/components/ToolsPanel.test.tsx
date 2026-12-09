import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ToolsPanel } from './ToolsPanel';

const panels = {
  edit: <p>edit body</p>,
  generate: <p>generate body</p>,
  queue: <p>queue body</p>,
  history: <p>history body</p>,
};

describe('ToolsPanel', () => {
  it('shows only the active tab and marks it selected', () => {
    render(<ToolsPanel tab="queue" onTab={vi.fn()} panels={panels} />);
    expect(screen.getByText('queue body')).toBeInTheDocument();
    expect(screen.queryByText('edit body')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Queue' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Edit' })).toHaveAttribute('aria-selected', 'false');
  });

  it('asks to switch tabs', async () => {
    const onTab = vi.fn();
    render(<ToolsPanel tab="edit" onTab={onTab} panels={panels} />);
    await userEvent.click(screen.getByRole('tab', { name: 'History' }));
    expect(onTab).toHaveBeenCalledWith('history');
  });

  it('shows how many jobs are waiting on the Queue tab only when some are', () => {
    const { rerender } = render(<ToolsPanel tab="edit" onTab={vi.fn()} panels={panels} />);
    expect(screen.getByRole('tab', { name: 'Queue' })).toHaveTextContent(/^Queue$/);
    rerender(<ToolsPanel tab="edit" onTab={vi.fn()} waiting={3} panels={panels} />);
    expect(screen.getByRole('tab', { name: /Queue/ })).toHaveTextContent('Queue3');
  });
});
