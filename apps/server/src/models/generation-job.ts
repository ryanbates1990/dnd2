import { sql } from 'drizzle-orm';
import { type AnySQLiteColumn, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { hexes } from './hex';
import { worlds } from './world';

/** The seam for generation skills: build prompt -> run skill -> import result. */
export const generationJobs = sqliteTable('generation_jobs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  worldId: integer('world_id').references(() => worlds.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(), // see JOB_KINDS in @dnd/shared
  /** The job this one continues, e.g. a district job points at its city overview job. */
  parentJobId: integer('parent_job_id').references((): AnySQLiteColumn => generationJobs.id, {
    onDelete: 'set null',
  }),
  /** Which prompt template produced `prompt`, e.g. `city-overview@1`. */
  promptVersion: text('prompt_version'),
  hexId: integer('hex_id').references(() => hexes.id, { onDelete: 'cascade' }),
  params: text('params').notNull().default('{}'),
  prompt: text('prompt').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | imported | failed
  result: text('result'),
  /** How many results have been submitted for this job and rejected. */
  attempts: integer('attempts').notNull().default(0),
  /** Why the last submitted result was rejected; the runner reads it to repair and retry. */
  lastError: text('last_error'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

export type GenerationJobRow = typeof generationJobs.$inferSelect;
export type NewGenerationJobRow = typeof generationJobs.$inferInsert;
