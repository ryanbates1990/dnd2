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
      status: 'pending',
      hexId: 12,
      parentJobId: null,
      promptVersion: 'city-overview@1',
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
  render(<CityGenerator hex={hex} client={client} onImported={onImported} />);
  return { client, onImported, spec: s };
}

describe('CityGenerator', () => {
  it('quick town: rolls from the hex, makes the prompt, and imports the pasted reply', async () => {
    const { client, onImported, spec: s } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Quick town' }));

    expect(client.rollSpec).toHaveBeenCalledWith({ hexId: 12 });
    expect(client.createCityJob).toHaveBeenCalledWith({ hexId: 12, extraHexIds: [], spec: s });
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
    await userEvent.click(screen.getByRole('button', { name: 'Create prompt' }));

    expect(client.createCityJob).toHaveBeenCalledWith({
      hexId: 12,
      extraHexIds: [],
      spec: expect.objectContaining({ name: 'Saltmere', pinned: ['name'], size: s.size }),
    });
    expect(await screen.findByLabelText('Prompt')).toBeInTheDocument();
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

  it('goes back from the prompt to the plan, and cancels to the start', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Plan city…' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Create prompt' }));
    await userEvent.click(await screen.findByRole('button', { name: /back to plan/i }));
    expect(await screen.findByLabelText('Name')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Quick town' })).toBeInTheDocument();
  });

  it('shows an error and stays put when the server fails', async () => {
    setup({ rollSpec: vi.fn().mockRejectedValue(new Error('boom')) });
    await userEvent.click(screen.getByRole('button', { name: 'Quick town' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
    expect(screen.getByRole('button', { name: 'Quick town' })).toBeEnabled();
  });
});
