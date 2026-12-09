import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { JobDto } from '@dnd/shared';
import { QueuePanel, buildJobTree, jobState } from './QueuePanel';

const job = (over: Partial<JobDto> & { id: number }): JobDto => ({
  kind: 'district',
  title: `Job ${over.id}`,
  status: 'pending',
  hexId: 1,
  parentJobId: null,
  promptVersion: 'district@2',
  createdAt: '',
  attempts: 0,
  lastError: null,
  ...over,
});

const jobs = [
  job({ id: 1, kind: 'city_overview', title: 'Saltmere', status: 'imported' }),
  job({ id: 2, title: 'The Docks, Saltmere', parentJobId: 1 }),
  job({
    id: 3,
    title: 'High Row, Saltmere',
    parentJobId: 1,
    attempts: 2,
    lastError: 'Invalid district\n[{"path":["hexes",0]}]',
  }),
  job({ id: 4, kind: 'city_overview', title: 'Oldport', status: 'cancelled' }),
  job({ id: 9, title: 'Orphan', parentJobId: 500 }),
];

const handlers = () => ({
  onCancel: vi.fn(),
  onRetry: vi.fn(),
  onCopyPrompt: vi.fn(async () => {}),
});

describe('buildJobTree', () => {
  it('nests children under parents, roots newest first, children in queue order', () => {
    const tree = buildJobTree(jobs);
    expect(tree.map((n) => n.job.id)).toEqual([9, 4, 1]);
    expect(tree[2]!.children.map((n) => n.job.id)).toEqual([2, 3]);
  });
});

describe('jobState', () => {
  it('says waiting, rejected with a count, imported or cancelled', () => {
    expect(jobState(jobs[1]!).label).toBe('waiting');
    expect(jobState(jobs[2]!).label).toBe('rejected ×2');
    expect(jobState(jobs[0]!).label).toBe('imported');
    expect(jobState(jobs[3]!).label).toBe('cancelled');
  });
});

describe('QueuePanel', () => {
  it('counts what is waiting and lists the cascade', () => {
    render(<QueuePanel jobs={jobs} {...handlers()} />);
    expect(screen.getByText(/3 waiting/)).toBeInTheDocument();
    expect(screen.getByText('rejected ×2')).toBeInTheDocument();
    expect(screen.getByText('The Docks, Saltmere')).toBeInTheDocument();
  });

  it('offers actions only on pending jobs, and retry only after a rejection', () => {
    render(<QueuePanel jobs={jobs} {...handlers()} />);
    expect(screen.queryByRole('button', { name: 'Cancel Saltmere' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel Oldport' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel The Docks, Saltmere' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry The Docks, Saltmere' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry High Row, Saltmere' })).toBeInTheDocument();
  });

  it('shows why a result was rejected', async () => {
    render(<QueuePanel jobs={jobs} {...handlers()} />);
    const details = screen.getByText('Why it was rejected').closest('details')!;
    expect(within(details).getByText(/Invalid district/)).toBeInTheDocument();
  });

  it('cancels, retries and copies by job id', async () => {
    const h = handlers();
    render(<QueuePanel jobs={jobs} {...h} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel The Docks, Saltmere' }));
    expect(h.onCancel).toHaveBeenCalledWith(2);
    await userEvent.click(screen.getByRole('button', { name: 'Retry High Row, Saltmere' }));
    expect(h.onRetry).toHaveBeenCalledWith(3);
    await userEvent.click(
      screen.getByRole('button', { name: 'Copy prompt for High Row, Saltmere' }),
    );
    expect(h.onCopyPrompt).toHaveBeenCalledWith(3);
    expect(await screen.findByText('Copied ✓')).toBeInTheDocument();
  });

  it('says so when empty', () => {
    render(<QueuePanel jobs={[]} {...handlers()} />);
    expect(screen.getByText('Nothing waiting.')).toBeInTheDocument();
    expect(screen.getByText(/No jobs yet/)).toBeInTheDocument();
  });
});
