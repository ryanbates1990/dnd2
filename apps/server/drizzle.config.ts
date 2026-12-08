import { defineConfig } from 'drizzle-kit';
import { DB_PATH } from './src/db/db';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: `file:${DB_PATH}` },
});
