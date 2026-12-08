import { serve } from '@hono/node-server';
import { createApp } from './app';
import { DB_PATH, openDb } from './db/db';
import { createRepo } from './repo';
import { seedIfEmpty } from './seed';

const db = await openDb();
const repo = createRepo(db);
await seedIfEmpty(repo);

const port = Number(process.env.PORT ?? 3001);
serve({ fetch: createApp(repo).fetch, port }, () => {
  console.log(`[server] http://localhost:${port}  (db: ${DB_PATH})`);
});
