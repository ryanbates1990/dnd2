import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as schema from '../models';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../..');

/** DB lives in <repo>/data/dnd.db (gitignored). Override with DND_DB_PATH. */
export const DB_PATH = process.env.DND_DB_PATH ?? resolve(repoRoot, 'data', 'dnd.db');

/** Generated SQL migrations (from `npm run db:generate`), committed to git. */
const MIGRATIONS_FOLDER = resolve(here, '../../migrations');

export type Db = ReturnType<typeof createDb>;

function createDb(url: string) {
  return drizzle(createClient({ url }), { schema });
}

/** Opens the database and applies any pending migrations. Use ':memory:' for tests. */
export async function openDb(path = DB_PATH): Promise<Db> {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = createDb(path === ':memory:' ? 'file::memory:' : `file:${path}`);
  await db.$client.execute('PRAGMA foreign_keys = ON');
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return db;
}
