import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The on-disk side of the generation queue. The database owns job status; these files are the
 * transport a Claude Code session (the `run-queue` skill) reads and writes:
 *
 *   <dir>/<worldId>/queue/<id>.<kind>.md   job file: frontmatter + the full prompt (until imported)
 *   <dir>/<worldId>/results/<id>.json      the skill drops the model's JSON here
 *   <dir>/<worldId>/done/<id>.json         moved here once imported
 *   <dir>/<worldId>/failed/<id>.json       a rejected result, with <id>.error.md saying why
 *
 * Ids ascend, so processing in id order is processing in creation order, like migrations.
 */

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** Gitignored. Override with DND_GENERATED_DIR. */
export const GENERATED_DIR = process.env.DND_GENERATED_DIR ?? resolve(repoRoot, 'generated');

export interface QueuedJob {
  id: number;
  kind: string;
  skill: string;
  version: string;
  parentJobId: number | null;
  prompt: string;
}

export interface ResultFile {
  jobId: number;
  path: string;
}

/** A result file written this recently may still be mid-write, so wait for the next pass. */
const SETTLE_MS = 500;

export function createQueue(dir = GENERATED_DIR) {
  const sub = (worldId: number, name: string) => join(dir, String(worldId), name);
  const ensure = (path: string) => {
    mkdirSync(path, { recursive: true });
    return path;
  };
  /** Paths in job files are relative to the repo root so a session can open them directly. */
  const rel = (path: string) => relative(repoRoot, path).replaceAll('\\', '/');

  const files = (worldId: number, name: string, test: RegExp) => {
    const folder = sub(worldId, name);
    if (!existsSync(folder)) return [];
    return readdirSync(folder).filter((f) => test.test(f));
  };

  return {
    dir,

    /** Writes the job file for the runner. Returns its path. */
    writeJob(worldId: number, job: QueuedJob): string {
      const path = join(ensure(sub(worldId, 'queue')), `${job.id}.${job.kind}.md`);
      ensure(sub(worldId, 'results')); // So the runner can write straight into it.
      const head = [
        '---',
        `id: ${job.id}`,
        `world: ${worldId}`,
        `kind: ${job.kind}`,
        `skill: ${job.skill}`,
        `version: ${job.version}`,
        ...(job.parentJobId != null ? [`parent: ${job.parentJobId}`] : []),
        `result: ${rel(join(sub(worldId, 'results'), `${job.id}.json`))}`,
        `error: ${rel(join(sub(worldId, 'failed'), `${job.id}.error.md`))}`,
        '---',
        '',
      ].join('\n');
      writeFileSync(path, head + job.prompt);
      return path;
    },

    /** Result files ready to import, oldest job first. */
    pendingResults(worldId: number, now = Date.now()): ResultFile[] {
      const folder = sub(worldId, 'results');
      return files(worldId, 'results', /^\d+\.json$/)
        .map((f) => ({ jobId: Number.parseInt(f, 10), path: join(folder, f) }))
        .filter((f) => now - statSync(f.path).mtimeMs >= SETTLE_MS)
        .sort((a, b) => a.jobId - b.jobId);
    },

    readResult: (file: ResultFile) => readFileSync(file.path, 'utf8'),

    /** The result was imported: archive it and drop the job file and any old error. */
    markDone(worldId: number, file: ResultFile) {
      renameSync(file.path, join(ensure(sub(worldId, 'done')), `${file.jobId}.json`));
      this.clearJob(worldId, file.jobId);
      rmSync(join(sub(worldId, 'failed'), `${file.jobId}.error.md`), { force: true });
    },

    /** The result was rejected: keep it for inspection and say why, for the runner to repair. */
    markFailed(worldId: number, file: ResultFile, error: string) {
      const failed = ensure(sub(worldId, 'failed'));
      renameSync(file.path, join(failed, `${file.jobId}.json`));
      writeFileSync(join(failed, `${file.jobId}.error.md`), `${error}\n`);
    },

    /** Forgets a rejected result's error file, e.g. when the job is retried from scratch. */
    clearFailure(worldId: number, jobId: number) {
      rmSync(join(sub(worldId, 'failed'), `${jobId}.error.md`), { force: true });
    },

    /** Removes the job file(s) for an id, e.g. once it is imported or cancelled. */
    clearJob(worldId: number, jobId: number) {
      for (const f of files(worldId, 'queue', new RegExp(`^${jobId}\\..+\\.md$`))) {
        rmSync(join(sub(worldId, 'queue'), f), { force: true });
      }
    },

    /** Job files still waiting for a result, for listings and tests. */
    queued: (worldId: number) =>
      files(worldId, 'queue', /\.md$/).sort(
        (a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10),
      ),
  };
}

export type Queue = ReturnType<typeof createQueue>;
