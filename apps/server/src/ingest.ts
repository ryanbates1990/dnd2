import { openDb } from './db/db';
import { createGeneration } from './generation';
import { createQueue } from './queue';
import { createRepo } from './repo';

/**
 * One-shot import of waiting result files: `npm run gen:import`. For when the server is not
 * running; with it running, it does this on its own every couple of seconds, and two importers
 * at once could race.
 */
const repo = createRepo(await openDb());
const gen = createGeneration(repo, createQueue());
let total = 0;
for (const world of await repo.listWorlds()) {
  for (const r of await gen.ingestResults(world.id)) {
    total++;
    console.log(`world ${world.id} job ${r.jobId}: ${r.ok ? 'imported' : `rejected: ${r.error}`}`);
  }
}
console.log(total === 0 ? 'No results waiting.' : `${total} result file(s) processed.`);
