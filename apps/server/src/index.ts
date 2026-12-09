import { serve } from '@hono/node-server';
import { createApp } from './app';
import { DB_PATH, openDb } from './db/db';
import { createQueue } from './queue';
import { createRepo } from './repo';
import { seedIfEmpty } from './seed';
import { createGeneration } from './generation';

const db = await openDb();
const repo = createRepo(db);
await seedIfEmpty(repo);
const queue = createQueue();

const port = Number(process.env.PORT ?? 3001);
serve({ fetch: createApp(repo, { queue }).fetch, port }, () => {
  console.log(`[server] http://localhost:${port}  (db: ${DB_PATH}, queue: ${queue.dir})`);
});

// Pick up result files the run-queue skill drops. Polling, not fs.watch: the repo can sit in a
// OneDrive folder, where watch events are unreliable.
const gen = createGeneration(repo, queue);
let busy = false;
setInterval(async () => {
  if (busy) return;
  busy = true;
  try {
    for (const world of await repo.listWorlds()) {
      for (const r of await gen.ingestResults(world.id)) {
        console.log(`[queue] job ${r.jobId} ${r.ok ? 'imported' : `rejected: ${r.error}`}`);
      }
    }
  } catch (e) {
    console.error('[queue] ingest failed', e);
  } finally {
    busy = false;
  }
}, 1500);
