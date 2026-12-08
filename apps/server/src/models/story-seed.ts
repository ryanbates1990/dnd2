import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { hexes } from './hex';
import { maps } from './map';

/** DM-authored backbone text consumed by the prompt builder. */
export const storySeeds = sqliteTable('story_seeds', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  mapId: integer('map_id').references(() => maps.id, { onDelete: 'cascade' }),
  hexId: integer('hex_id').references(() => hexes.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  text: text('text').notNull().default(''),
});

export type StorySeedRow = typeof storySeeds.$inferSelect;
export type NewStorySeedRow = typeof storySeeds.$inferInsert;
