import { type AnySQLiteColumn, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { MapKind } from '@dnd/shared';
import { hexes } from './hex';

/** One hex grid. Nests via `parentHexId` (the hex this map is the interior of). */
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

export type MapRow = typeof maps.$inferSelect;
export type NewMapRow = typeof maps.$inferInsert;
