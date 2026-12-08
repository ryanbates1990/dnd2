import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { worlds } from './world';

/** One user-visible action (an edit, an import, an undo). The unit of undo and retention. */
export const changesets = sqliteTable(
  'changesets',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    worldId: integer('world_id')
      .notNull()
      .references(() => worlds.id, { onDelete: 'cascade' }),
    /** Per-world, strictly increasing. This is the "version number" users see. */
    seq: integer('seq').notNull(),
    /** Null until auth exists. */
    authorId: integer('author_id'),
    label: text('label').notNull(),
    /** Named save points are exempt from pruning. */
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    /** seq of the changeset this one reverses (undo/rollback bookkeeping). */
    undoes: integer('undoes'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (t) => [unique().on(t.worldId, t.seq), index('idx_changesets_world').on(t.worldId)],
);

/** Before/after row images (JSON) for one row touched by a changeset. */
export const revisions = sqliteTable(
  'revisions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    changesetId: integer('changeset_id')
      .notNull()
      .references(() => changesets.id, { onDelete: 'cascade' }),
    tableName: text('table_name').notNull(),
    rowId: integer('row_id').notNull(),
    /** Null for a create. */
    before: text('before'),
    /** Null for a delete. */
    after: text('after'),
  },
  (t) => [index('idx_revisions_changeset').on(t.changesetId)],
);

export type ChangesetRow = typeof changesets.$inferSelect;
export type RevisionRow = typeof revisions.$inferSelect;
