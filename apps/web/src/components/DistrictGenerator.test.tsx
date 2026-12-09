import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeDistrict } from '../test/fixtures';
import { DistrictGenerator } from './DistrictGenerator';

function setup(over = {}) {
  const client = {
    createDistrictJob: vi.fn().mockResolvedValue({
      job: { id: 31 },
      prompt: 'NEW PROMPT',
      width: 8,
      height: 6,
    }),
    submitResult: vi.fn().mockResolvedValue({ mapId: 55 }),
  };
  const handlers = { onOpenQueue: vi.fn(), onImported: vi.fn(), onQueued: vi.fn() };
  render(
    <DistrictGenerator
      district={makeDistrict({
        index: 2,
        themes: ['smells of brine'],
        landmarks: ['a leaning clock tower'],
        brief: 'Quiet by day.',
        ...over,
      })}
      parentJobId={9}
      client={client}
      {...handlers}
    />,
  );
  return { client, ...handlers };
}

describe('DistrictGenerator', () => {
  it('starts from the district as the city spec describes it', () => {
    setup();
    expect(screen.getByLabelText('Character')).toHaveValue('harbor');
    expect(screen.getByLabelText('Affluence')).toHaveValue('poor');
    expect(screen.getByLabelText('Density')).toHaveValue('dense');
    expect(screen.getByLabelText(/Themes/)).toHaveValue('smells of brine');
    expect(screen.getByLabelText(/Must include/)).toHaveValue('a leaning clock tower');
    expect(screen.getByLabelText(/In your words/)).toHaveValue('Quiet by day.');
  });

  it('queues a job with the edited parameters, splitting lines and trimming', async () => {
    const { client, onQueued } = setup();
    await userEvent.selectOptions(screen.getByLabelText('Character'), 'slum');
    await userEvent.selectOptions(screen.getByLabelText('Density'), 'packed');
    const landmarks = screen.getByLabelText(/Must include/);
    await userEvent.clear(landmarks);
    await userEvent.type(landmarks, ' a smuggler cellar {enter}{enter}  the old well');
    await userEvent.click(screen.getByRole('button', { name: 'Generate' }));

    expect(client.createDistrictJob).toHaveBeenCalledWith({
      parentJobId: 9,
      districtIndex: 2,
      overrides: {
        character: 'slum',
        affluence: 'poor',
        density: 'packed',
        themes: ['smells of brine'],
        landmarks: ['a smuggler cellar', 'the old well'],
        brief: 'Quiet by day.',
      },
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Queued as job #31');
    expect(onQueued).toHaveBeenCalled();
  });

  it('offers the queue, and the by-hand import as a fallback', async () => {
    const { client, onOpenQueue, onImported } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open queue' }));
    expect(onOpenQueue).toHaveBeenCalled();

    expect(screen.getByLabelText('Prompt')).toHaveValue('NEW PROMPT');
    await userEvent.type(screen.getByLabelText('Model result'), 'reply');
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(client.submitResult).toHaveBeenCalledWith(31, 'reply');
    expect(onImported).toHaveBeenCalledWith(55);
  });

  it('warns when a job for the district is already queued', () => {
    setup({ status: 'pending', pendingJobId: 12 });
    expect(screen.getByText(/already queued \(job #12\)/)).toBeInTheDocument();
  });

  it('shows a server error and stays on the form', async () => {
    const { client } = setup();
    client.createDistrictJob.mockRejectedValueOnce(new Error('409 nope'));
    await userEvent.click(screen.getByRole('button', { name: 'Generate' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('409 nope');
    expect(screen.getByRole('button', { name: 'Generate' })).toBeEnabled();
  });
});
