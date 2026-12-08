import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Typed rows: poi | npc | shop | encounter_table | faction | event. `data` is JSON. */
export const entities = sqliteTable('entities', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  type: text('type').notNull(),
  name: text('name').notNull(),
  data: text('data').notNull().default('{}'),
});

export type EntityRow = typeof entities.$inferSelect;
export type NewEntityRow = typeof entities.$inferInsert;
