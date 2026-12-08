import { sql } from 'drizzle-orm';
import {
  type AnySQLiteColumn,
  index,
  integer,
  sqliteTable,
  text,
  unique,
} from 'drizzle-orm/sqlite-core';
import type { MapKind, Terrain } from '@dnd/shared';

/**
 * Source of truth for the DB schema. After editing, run `npm run db:generate`
 * to create a SQL migration in ./drizzle, review it, and commit it.
 * Migrations are applied automatically on server start (see db.ts).
 */

export const maps = sqliteTable('maps', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  kind: text('kind').$type<MapKind>().notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  summary: text('summary').notNull().default(''),
  parentHexId: integer('parent_hex_id').references((): AnySQLiteColumn => hexes.id, {
    onDelete: 'set null',
  }),
});

/** Typed rows: poi | npc | shop | encounter_table | faction | event. `data` is JSON. */
export const entities = sqliteTable('entities', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  type: text('type').notNull(),
  name: text('name').notNull(),
  data: text('data').notNull().default('{}'),
});

export const hexes = sqliteTable(
  'hexes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    mapId: integer('map_id')
      .notNull()
      .references(() => maps.id, { onDelete: 'cascade' }),
    q: integer('q').notNull(),
    r: integer('r').notNull(),
    terrain: text('terrain').$type<Terrain>().notNull().default('plains'),
    revealed: integer('revealed', { mode: 'boolean' }).notNull().default(false),
    label: text('label'),
    notes: text('notes').notNull().default(''),
    dmNotes: text('dm_notes').notNull().default(''),
    childMapId: integer('child_map_id').references((): AnySQLiteColumn => maps.id, {
      onDelete: 'set null',
    }),
    entityId: integer('entity_id').references(() => entities.id, { onDelete: 'set null' }),
  },
  (t) => [unique().on(t.mapId, t.q, t.r), index('idx_hexes_map').on(t.mapId)],
);

/** DM-authored backbone text consumed by the prompt builder. */
export const storySeeds = sqliteTable('story_seeds', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  mapId: integer('map_id').references(() => maps.id, { onDelete: 'cascade' }),
  hexId: integer('hex_id').references(() => hexes.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  text: text('text').notNull().default(''),
});

/** The seam for generation skills: build prompt -> run skill -> import result. */
export const generationJobs = sqliteTable('generation_jobs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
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
