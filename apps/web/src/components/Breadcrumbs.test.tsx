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
});
