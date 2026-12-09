import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CityDistrictsDto, DistrictDto } from '@dnd/shared';
import { makeDistrict as district } from '../test/fixtures';
import { DistrictPanel } from './DistrictPanel';

const data = (districts: DistrictDto[]): CityDistrictsDto => ({ overviewJobId: 9, districts });

function setup(d: CityDistrictsDto, selectedHexId: number | null = null) {
  const client = { createDistrictJob: vi.fn().mockResolvedValue({ job: { id: 31 } }) };
  const handlers = { onSelectHex: vi.fn(), onOpen: vi.fn(), onQueued: vi.fn() };
  render(<DistrictPanel data={d} client={client} selectedHexId={selectedHexId} {...handlers} />);
  return { client, ...handlers };
}

const all = data([
  district({ index: 0, name: 'The Docks', status: 'generated', mapId: 7, anchorHexId: 100 }),
  district({ index: 1, name: 'High Row', status: 'pending', pendingJobId: 22, anchorHexId: 101 }),
  district({ index: 2, name: 'Old Gate', status: 'not_generated', anchorHexId: 102 }),
  district({ index: 3, name: 'Mill Lane', status: 'not_generated', anchorHexId: 103 }),
]);

describe('DistrictPanel', () => {
  it('shows each district with its status and the right action', () => {
    setup(all);
    expect(screen.getByText('generated')).toBeInTheDocument();
    expect(screen.getByText('queued')).toBeInTheDocument();
    expect(screen.getAllByText('not generated')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Open The Docks' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set up Old Gate' })).toBeInTheDocument();
  });

  it('opens a generated district, and selects the anchor to set one up', async () => {
    const { onOpen, onSelectHex } = setup(all);
    await userEvent.click(screen.getByRole('button', { name: 'Open The Docks' }));
    expect(onOpen).toHaveBeenCalledWith(7);
    await userEvent.click(screen.getByRole('button', { name: 'Set up Old Gate' }));
    expect(onSelectHex).toHaveBeenCalledWith(102);
    await userEvent.click(screen.getByRole('button', { name: 'Old Gate' }));
    expect(onSelectHex).toHaveBeenCalledTimes(2);
  });

  it('queues every district that has no job yet, and none that already do', async () => {
    const { client, onQueued } = setup(all);
    await userEvent.click(screen.getByRole('button', { name: 'Queue all remaining (2)' }));
    expect(client.createDistrictJob).toHaveBeenCalledTimes(2);
    expect(client.createDistrictJob).toHaveBeenCalledWith({ parentJobId: 9, districtIndex: 2 });
    expect(client.createDistrictJob).toHaveBeenCalledWith({ parentJobId: 9, districtIndex: 3 });
    expect(onQueued).toHaveBeenCalled();
  });

  it('says so when everything is generated or queued', () => {
    setup(data([district({ status: 'generated', mapId: 7 })]));
    expect(screen.getByText(/all districts generated/i)).toBeInTheDocument();
  });

  it('says every remaining district is queued, with no queue-all button', () => {
    setup(data([district({ status: 'pending', pendingJobId: 3 })]));
    expect(
      screen.getByText(/already queued|every remaining district is queued/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /queue all/i })).not.toBeInTheDocument();
  });

  it('shows server errors', async () => {
    const { client } = setup(all);
    client.createDistrictJob.mockRejectedValueOnce(new Error('409 nope'));
    await userEvent.click(screen.getByRole('button', { name: /queue all remaining/i }));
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
