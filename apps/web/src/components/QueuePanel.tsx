import { useState } from 'react';
import type { JobDto } from '@dnd/shared';

export interface JobNode {
  job: JobDto;
  children: JobNode[];
}

/**
 * Groups jobs into cascade trees by `parentJobId`. A job whose parent isn't in the list (older
 * than the list's window) is a root. Roots are newest first; children keep queue (id) order,
 * the order the runner takes them in.
 */
export function buildJobTree(jobs: JobDto[]): JobNode[] {
  const nodes = new Map(jobs.map((job) => [job.id, { job, children: [] as JobNode[] }]));
  const roots: JobNode[] = [];
  for (const node of [...nodes.values()].sort((a, b) => a.job.id - b.job.id)) {
    const parent = node.job.parentJobId != null ? nodes.get(node.job.parentJobId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  return roots.reverse();
}

const KIND_LABEL: Record<string, string> = { city_overview: 'city', district: 'district' };

/** One-line state: what the runner (or DM) should know at a glance. */
export function jobState(job: JobDto): { label: string; tone: 'wait' | 'warn' | 'ok' | 'off' } {
  if (job.status === 'imported') return { label: 'imported', tone: 'ok' };
  if (job.status === 'cancelled') return { label: 'cancelled', tone: 'off' };
  if (job.status === 'failed') return { label: 'failed', tone: 'warn' };
  return job.attempts > 0
    ? { label: `rejected ×${job.attempts}`, tone: 'warn' }
    : { label: 'waiting', tone: 'wait' };
}

interface Props {
  jobs: JobDto[];
  onCancel: (id: number) => void | Promise<void>;
  onRetry: (id: number) => void | Promise<void>;
  /** Puts the job's prompt on the clipboard, for running it by hand instead of via the skill. */
  onCopyPrompt: (id: number) => Promise<void>;
}

/** The generation queue: what is waiting for the run-queue skill, and how each cascade is going. */
export function QueuePanel({ jobs, onCancel, onRetry, onCopyPrompt }: Props) {
  const waiting = jobs.filter((j) => j.status === 'pending').length;
  const tree = buildJobTree(jobs);

  return (
    <aside className="queue" aria-label="Generation queue">
      <p className="muted">
        {waiting === 0
          ? 'Nothing waiting.'
          : `${waiting} waiting. Run the run-queue skill in a Claude Code session to generate them; results import by themselves.`}
      </p>
      {tree.length === 0 ? (
        <p>No jobs yet. Generate a city to queue one.</p>
      ) : (
        <ul>
          {tree.map((n) => (
            <JobRow key={n.job.id} node={n} depth={0} {...{ onCancel, onRetry, onCopyPrompt }} />
          ))}
        </ul>
      )}
    </aside>
  );
}

function JobRow({
  node,
  depth,
  onCancel,
  onRetry,
  onCopyPrompt,
}: { node: JobNode; depth: number } & Omit<Props, 'jobs'>) {
  const { job, children } = node;
  const state = jobState(job);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const act = async (fn: () => void | Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`job ${state.tone}`}>
      <div className="job-row" style={{ paddingLeft: depth * 14 }}>
        <span className={`badge ${state.tone}`}>{state.label}</span>
        <span className="job-title">
          {job.title} <small className="muted">{KIND_LABEL[job.kind] ?? job.kind}</small>
        </span>
        {job.status === 'pending' && (
          <span className="job-actions">
            <button
              disabled={busy}
              aria-label={`Copy prompt for ${job.title}`}
              onClick={() =>
                act(async () => {
                  await onCopyPrompt(job.id);
                  setCopied(true);
                })
              }
            >
              {copied ? 'Copied ✓' : 'Copy prompt'}
            </button>
            {job.attempts > 0 && (
              <button
                disabled={busy}
                aria-label={`Retry ${job.title}`}
                onClick={() => act(() => onRetry(job.id))}
              >
                Retry
              </button>
            )}
            <button
              disabled={busy}
              aria-label={`Cancel ${job.title}`}
              onClick={() => act(() => onCancel(job.id))}
            >
              Cancel
            </button>
          </span>
        )}
      </div>
      {job.lastError && job.status === 'pending' && (
        <details className="job-error" style={{ marginLeft: depth * 14 }}>
          <summary>Why it was rejected</summary>
          <pre>{job.lastError}</pre>
        </details>
      )}
      {children.length > 0 && (
        <ul>
          {children.map((c) => (
            <JobRow
              key={c.job.id}
              node={c}
              depth={depth + 1}
              {...{ onCancel, onRetry, onCopyPrompt }}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
