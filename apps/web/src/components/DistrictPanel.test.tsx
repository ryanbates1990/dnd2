import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CityDistrictsDto, DistrictDto } from '@dnd/shared';
import type { DistrictClient } from '../api';
import { DistrictPanel } from './DistrictPanel';

const district = (over: Partial<DistrictDto>): DistrictDto => ({
  index: 0,
  name: 'The Docks',
  character: 'harbor',
  affluence: 'poor',
  density: 'dense',
  summary: 'Nets and noise.',
  anchorHexId: 100,
  status: 'not_generated',
  mapId: null,
  pendingJobId: null,
  ...over,
});

const data = (districts: DistrictDto[]): CityDistrictsDto => ({ overviewJobId: 9, districts });

function setup(d: CityDistrictsDto, selectedHexId: number | null = null) {
  const client: DistrictClient = {
    createDistrictJob: vi.fn().mockResolvedValue({
      job: { id: 31 },
      prompt: 'NEW PROMPT',
      width: 10,
      height: 8,
    }),
    getJob: vi.fn().mockResolvedValue({ id: 22, prompt: 'RESUMED PROMPT' }),
    submitResult: vi.fn().mockResolvedValue({ mapId: 55 }),
  };
  const handlers = { onSelectHex: vi.fn(), onOpen: vi.fn(), onImported: vi.fn() };
  render(<DistrictPanel data={d} client={client} selectedHexId={selectedHexId} {...handlers} />);
  return { client, ...handlers };
}

const all = data([
  district({ index: 0, name: 'The Docks', status: 'generated', mapId: 7, anchorHexId: 100 }),
  district({ index: 1, name: 'High Row', status: 'pending', pendingJobId: 22, anchorHexId: 101 }),
  district({ index: 2, name: 'Old Gate', status: 'not_generated', anchorHexId: 102 }),
]);

describe('DistrictPanel', () => {
  it('shows each district with its status and the right action', () => {
    setup(all);
    expect(screen.getByText('generated')).toBeInTheDocument();
    expect(screen.getByText('prompt ready')).toBeInTheDocument();
    expect(screen.getByText('not generated')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open The Docks' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resume High Row' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate Old Gate' })).toBeInTheDocument();
  });

  it('opens a generated district and selects an anchor hex from its name', async () => {
    const { onOpen, onSelectHex } = setup(all);
    await userEvent.click(screen.getByRole('button', { name: 'Open The Docks' }));
    expect(onOpen).toHaveBeenCalledWith(7);
    await userEvent.click(screen.getByRole('button', { name: 'Old Gate' }));
    expect(onSelectHex).toHaveBeenCalledWith(102);
  });

  it('creates a prompt for a new district and imports the reply', async () => {
    const { client, onImported } = setup(all);
    await userEvent.click(screen.getByRole('button', { name: 'Generate Old Gate' }));
    expect(client.createDistrictJob).toHaveBeenCalledWith({ parentJobId: 9, districtIndex: 2 });
    expect(await screen.findByLabelText('Prompt')).toHaveValue('NEW PROMPT');

    await userEvent.type(screen.getByLabelText('Model result'), 'reply');
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(client.submitResult).toHaveBeenCalledWith(31, 'reply');
    expect(onImported).toHaveBeenCalledWith(55);
  });

  it('resumes a pending prompt instead of creating a new job', async () => {
    const { client } = setup(all);
    await userEvent.click(screen.getByRole('button', { name: 'Resume High Row' }));
    expect(client.getJob).toHaveBeenCalledWith(22);
    expect(client.createDistrictJob).not.toHaveBeenCalled();
    expect(await screen.findByLabelText('Prompt')).toHaveValue('RESUMED PROMPT');
  });

  it('"Generate next" picks the first unfinished district and counts what is left', async () => {
    const { client } = setup(all);
    const next = screen.getByRole('button', { name: /generate next/i });
    expect(next).toHaveTextContent('High Row (2 left)');
    await userEvent.click(next);
    expect(client.getJob).toHaveBeenCalledWith(22); // High Row is pending, so it resumes
  });

  it('says so when everything is generated', () => {
    setup(data([district({ status: 'generated', mapId: 7 })]));
    expect(screen.getByText(/all districts generated/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /generate next/i })).not.toBeInTheDocument();
  });

  it('returns to the list from a prompt, and shows server errors', async () => {
    const { client } = setup(all);
    await userEvent.click(screen.getByRole('button', { name: 'Generate Old Gate' }));
    await userEvent.click(await screen.findByRole('button', { name: /back to districts/i }));
    expect(screen.getByRole('button', { name: 'Open The Docks' })).toBeInTheDocument();

    (client.createDistrictJob as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('409 nope'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Generate Old Gate' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('409 nope');
  });

  it('highlights the district whose anchor is selected', () => {
    setup(all, 102);
    expect(screen.getByRole('button', { name: 'Old Gate' }).closest('li')).toHaveClass('selected');
    expect(screen.getByRole('button', { name: 'High Row' }).closest('li')).not.toHaveClass(
      'selected',
    );
  });
});
