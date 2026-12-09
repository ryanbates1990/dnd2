import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { type CitySpec, rollCitySpec } from '@dnd/shared';
import type { CityJobResponse, GenerationClient } from '../api';
import { makeHex } from '../test/fixtures';
import { CityGenerator } from './CityGenerator';

const hex = makeHex({ id: 12, terrain: 'plains' });
const spec = (): CitySpec => rollCitySpec({}, 9);

function setup(overrides: Partial<GenerationClient> = {}) {
  const s = spec();
  const job: CityJobResponse = {
    job: {
      id: 5,
      kind: 'city_overview',
      title: 'Saltmere',
      status: 'pending',
      hexId: 12,
      parentJobId: null,
      promptVersion: 'city-overview@1',
      attempts: 0,
      lastError: null,
      createdAt: '',
    },
    prompt: 'THE PROMPT',
    width: 14,
    height: 12,
  };
  const client: GenerationClient = {
    rollSpec: vi.fn().mockResolvedValue(s),
    rerollSpec: vi.fn().mockImplementation(async (r) => ({ ...r.spec, relics: ['rerolled'] })),
    createCityJob: vi.fn().mockResolvedValue(job),
    submitResult: vi.fn().mockResolvedValue({ mapId: 77 }),
    ...overrides,
  };
  const onImported = vi.fn();
  const onOpenQueue = vi.fn();
  render(
    <CityGenerator hex={hex} client={client} onOpenQueue={onOpenQueue} onImported={onImported} />,
  );
  return { client, onImported, onOpenQueue, spec: s };
}

describe('CityGenerator', () => {
  it('quick town: rolls from the hex, makes the prompt, and imports the pasted reply', async () => {
    const { client, onImported, spec: s } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Quick town' }));

    expect(client.rollSpec).toHaveBeenCalledWith({ hexId: 12 });
    expect(client.createCityJob).toHaveBeenCalledWith({
      hexId: 12,
      extraHexIds: [],
      spec: s,
      expand: 'none',
    });
    expect(await screen.findByLabelText('Prompt')).toHaveValue('THE PROMPT');

    await userEvent.type(screen.getByLabelText('Model result'), 'reply');
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(client.submitResult).toHaveBeenCalledWith(5, 'reply');
    expect(onImported).toHaveBeenCalledWith(77);
  });

  it('plan city: edit and pin a field, then create the prompt from the edited spec', async () => {
    const { client, spec: s } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Plan city…' }));
    const name = await screen.findByLabelText('Name');
    expect(client.createCityJob).not.toHaveBeenCalled();

    await userEvent.clear(name);
    await userEvent.type(name, 'Saltmere');
    await userEvent.click(screen.getByRole('button', { name: 'Generate' }));

    expect(client.createCityJob).toHaveBeenCalledWith({
      hexId: 12,
      extraHexIds: [],
      expand: 'none',
      spec: expect.objectContaining({ name: 'Saltmere', pinned: ['name'], size: s.size }),
    });
    expect(await screen.findByLabelText('Prompt')).toBeInTheDocument();
  });

  it('queues the districts too when asked, and keeps the choice from quick to plan', async () => {
    const { client } = setup();
    await userEvent.click(screen.getByLabelText(/Queue every district/));
    await userEvent.click(screen.getByRole('button', { name: 'Quick town' }));
    expect(client.createCityJob).toHaveBeenCalledWith(
      expect.objectContaining({ expand: 'next-level' }),
    );
  });

  it('rerolls unpinned fields, sending the pins so the server leaves them alone', async () => {
    const { client } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Plan city…' }));
    await userEvent.type(await screen.findByLabelText('Name'), 'X');
    await userEvent.click(screen.getByRole('button', { name: 'Reroll unpinned' }));

    const req = (client.rerollSpec as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(req.spec.pinned).toEqual(['name']);
    expect(req.keys).not.toContain('name');
    expect(req.keys).not.toContain('storySeedIds');
    expect(req.keys).toEqual(expect.arrayContaining(['hook', 'districts', 'relics']));
    expect(await screen.findByLabelText('Relics')).toHaveValue('rerolled');
  });

  it('rerolls a single field from its button', async () => {
    const { client } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Plan city…' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Reroll Relics' }));
    expect((client.rerollSpec as ReturnType<typeof vi.fn>).mock.calls[0]![0].keys).toEqual([
      'relics',
    ]);
  });

  it('confirms the job is queued, offers the queue and the by-hand prompt, then starts over', async () => {
    const { onOpenQueue } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Plan city…' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Generate' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Queued as job #5');
    await userEvent.click(screen.getByRole('button', { name: 'Open queue' }));
    expect(onOpenQueue).toHaveBeenCalled();
    expect(screen.getByLabelText('Prompt')).toHaveValue('THE PROMPT'); // under "Run by hand instead"

    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('button', { name: 'Quick town' })).toBeInTheDocument();
  });

  it('shows an error and stays put when the server fails', async () => {
    setup({ rollSpec: vi.fn().mockRejectedValue(new Error('boom')) });
    await userEvent.click(screen.getByRole('button', { name: 'Quick town' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
    expect(screen.getByRole('button', { name: 'Quick town' })).toBeEnabled();
  });
});
