import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api';
import { PromptPanel } from './PromptPanel';

describe('PromptPanel', () => {
  it('shows the prompt and copies it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<PromptPanel prompt="Design a city." onImport={vi.fn()} />);
    expect(screen.getByLabelText('Prompt')).toHaveValue('Design a city.');
    await userEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));
    expect(writeText).toHaveBeenCalledWith('Design a city.');
    expect(await screen.findByRole('button', { name: /copied/i })).toBeInTheDocument();
  });

  it('imports pasted text, and needs some first', async () => {
    const onImport = vi.fn().mockResolvedValue(undefined);
    render(<PromptPanel prompt="p" onImport={onImport} />);
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Model result'), 'abc');
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(onImport).toHaveBeenCalledWith('abc');
  });

  it('shows why an import was rejected, with the offending paths', async () => {
    const onImport = vi.fn().mockRejectedValue(
      new ApiError(
        422,
        {
          error: 'Invalid city overview',
          issues: [{ path: ['hexes', 0], message: 'Cell (99,0) is outside the 12x10 map' }],
        },
        '422',
      ),
    );
    render(<PromptPanel prompt="p" onImport={onImport} />);
    await userEvent.type(screen.getByLabelText('Model result'), '{{}');
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid city overview');
    expect(alert).toHaveTextContent('hexes.0: Cell (99,0) is outside the 12x10 map');
    expect(alert).toHaveTextContent('Nothing was imported');
    // Still usable for another attempt.
    expect(screen.getByRole('button', { name: 'Import' })).toBeEnabled();
  });
});
