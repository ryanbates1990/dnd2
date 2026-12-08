import {
  type AnySQLiteColumn,
  index,
  integer,
  sqliteTable,
  text,
  unique,
} from 'drizzle-orm/sqlite-core';
import type { Terrain } from '@dnd/shared';
import { entities } from './entity';
import { maps } from './map';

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
    /** City maps only: the district this hex belongs to, so districts can be drawn as areas. */
    district: text('district'),
    entityId: integer('entity_id').references(() => entities.id, { onDelete: 'set null' }),
    /** Bumped on every write; used for optimistic concurrency. World is derived via `mapId`. */
    rev: integer('rev').notNull().default(0),
  },
  (t) => [unique().on(t.mapId, t.q, t.r), index('idx_hexes_map').on(t.mapId)],
);

export type HexRow = typeof hexes.$inferSelect;
export type NewHexRow = typeof hexes.$inferInsert;
