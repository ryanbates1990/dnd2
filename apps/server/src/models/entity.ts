import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { worlds } from './world';

/** Typed rows: poi | npc | shop | encounter_table | faction | event. `data` is JSON. */
export const entities = sqliteTable('entities', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  // Nullable at the DB level for the same reason as maps.worldId; the repo always sets it.
  worldId: integer('world_id').references(() => worlds.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  name: text('name').notNull(),
  data: text('data').notNull().default('{}'),
  rev: integer('rev').notNull().default(0),
});

export type EntityRow = typeof entities.$inferSelect;
export type NewEntityRow = typeof entities.$inferInsert;
