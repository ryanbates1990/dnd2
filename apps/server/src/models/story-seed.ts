import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { hexes } from './hex';
import { maps } from './map';
import { worlds } from './world';

/** DM-authored backbone text consumed by the prompt builder. */
export const storySeeds = sqliteTable('story_seeds', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  worldId: integer('world_id').references(() => worlds.id, { onDelete: 'cascade' }),
  mapId: integer('map_id').references(() => maps.id, { onDelete: 'cascade' }),
  hexId: integer('hex_id').references(() => hexes.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  text: text('text').notNull().default(''),
  rev: integer('rev').notNull().default(0),
});

export type StorySeedRow = typeof storySeeds.$inferSelect;
export type NewStorySeedRow = typeof storySeeds.$inferInsert;
