import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BlankMapForm } from './BlankMapForm';

function setup() {
  const onCreate = vi.fn();
  render(
    <BlankMapForm kind="district" defaultSize={{ width: 12, height: 10 }} onCreate={onCreate} />,
  );
  return { onCreate };
}

describe('BlankMapForm', () => {
  it('creates with the default size and no name', async () => {
    const { onCreate } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Create blank district' }));
    expect(onCreate).toHaveBeenCalledWith({ width: 12, height: 10 });
  });

  it('sends a trimmed name and a custom size', async () => {
    const { onCreate } = setup();
    await userEvent.type(screen.getByLabelText(/Name/), '  Dock Row ');
    const width = screen.getByLabelText('Width');
    await userEvent.clear(width);
    await userEvent.type(width, '8');
    await userEvent.click(screen.getByRole('button', { name: 'Create blank district' }));
    expect(onCreate).toHaveBeenCalledWith({ width: 8, height: 10, name: 'Dock Row' });
  });

  it('blocks sizes outside 1-40', async () => {
    const { onCreate } = setup();
    const height = screen.getByLabelText('Height');
    await userEvent.clear(height);
    await userEvent.type(height, '41');
    expect(screen.getByRole('button', { name: 'Create blank district' })).toBeDisabled();
    expect(onCreate).not.toHaveBeenCalled();
  });
});
