import { type AnySQLiteColumn, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { MapKind } from '@dnd/shared';
import { hexes } from './hex';
import { worlds } from './world';

/** One hex grid. Nests via `parentHexId` (the hex this map is the interior of). */
export const maps = sqliteTable('maps', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  // Nullable only because SQLite can't add a NOT NULL foreign key to existing rows without a
  // table rebuild. The repo always sets it; tighten when moving off SQLite.
  worldId: integer('world_id').references(() => worlds.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  kind: text('kind').$type<MapKind>().notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  summary: text('summary').notNull().default(''),
  parentHexId: integer('parent_hex_id').references((): AnySQLiteColumn => hexes.id, {
    onDelete: 'set null',
  }),
  /** JSON `CitySpec` this map was generated from (city maps), so district passes can reuse it. */
  spec: text('spec'),
  /** Bumped on every write; used for optimistic concurrency. */
  rev: integer('rev').notNull().default(0),
});

export type MapRow = typeof maps.$inferSelect;
export type NewMapRow = typeof maps.$inferInsert;
