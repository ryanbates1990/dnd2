import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { hexes } from './hex';
import { worlds } from './world';

/** The seam for generation skills: build prompt -> run skill -> import result. */
export const generationJobs = sqliteTable('generation_jobs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  worldId: integer('world_id').references(() => worlds.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(), // city | region | npc | shop | dungeon ...
  hexId: integer('hex_id').references(() => hexes.id, { onDelete: 'cascade' }),
  params: text('params').notNull().default('{}'),
  prompt: text('prompt').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | imported | failed
  result: text('result'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

export type GenerationJobRow = typeof generationJobs.$inferSelect;
export type NewGenerationJobRow = typeof generationJobs.$inferInsert;
