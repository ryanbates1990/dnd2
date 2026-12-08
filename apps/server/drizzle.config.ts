import { defineConfig } from 'drizzle-kit';
import { DB_PATH } from './src/db/db';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/models/index.ts',
  out: './migrations',
  dbCredentials: { url: `file:${DB_PATH}` },
});
