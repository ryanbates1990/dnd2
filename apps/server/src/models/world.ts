import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Tenancy and versioning boundary. Every map, entity, seed and job belongs to one world, and
 * history (changesets) is kept per world. `ownerId` is unused until auth exists.
 */
export const worlds = sqliteTable('worlds', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  ownerId: integer('owner_id'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

export type WorldRow = typeof worlds.$inferSelect;
export type NewWorldRow = typeof worlds.$inferInsert;
