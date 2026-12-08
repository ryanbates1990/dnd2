import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../..');

/** DB lives in <repo>/data/dnd.db (gitignored). Override with DND_DB_PATH. */
export const DB_PATH = process.env.DND_DB_PATH ?? resolve(repoRoot, 'data', 'dnd.db');

export type Db = DatabaseSync;

/** Uses Node's built-in SQLite (node:sqlite, Node 22.5+) � no native build step. */
export function openDb(path = DB_PATH): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  return db;
}

/**
 * Tiny forward-only migration runner. Append new SQL strings to MIGRATIONS;
 * never edit existing ones once they've shipped.
 */
const MIGRATIONS: string[] = [
  /* 1: initial schema */ `
  CREATE TABLE maps (
    id            INTEGER PRIMARY KEY,
    name          TEXT NOT NULL,
    kind          TEXT NOT NULL,
    width         INTEGER NOT NULL,
    height        INTEGER NOT NULL,
    summary       TEXT NOT NULL DEFAULT '',
    parent_hex_id INTEGER REFERENCES hexes(id) ON DELETE SET NULL
  );

  CREATE TABLE entities (
    id   INTEGER PRIMARY KEY,
    type TEXT NOT NULL,            -- poi | npc | shop | encounter_table | faction | event
    name TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}' -- JSON, validated by Zod per type
  );

  CREATE TABLE hexes (
    id           INTEGER PRIMARY KEY,
    map_id       INTEGER NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
    q            INTEGER NOT NULL,
    r            INTEGER NOT NULL,
    terrain      TEXT NOT NULL DEFAULT 'plains',
    revealed     INTEGER NOT NULL DEFAULT 0,
    label        TEXT,
    notes        TEXT NOT NULL DEFAULT '',
    dm_notes     TEXT NOT NULL DEFAULT '',
    child_map_id INTEGER REFERENCES maps(id) ON DELETE SET NULL,
    entity_id    INTEGER REFERENCES entities(id) ON DELETE SET NULL,
    UNIQUE (map_id, q, r)
  );
  CREATE INDEX idx_hexes_map ON hexes(map_id);

  -- DM-authored backbone text consumed by the prompt builder.
  CREATE TABLE story_seeds (
    id     INTEGER PRIMARY KEY,
    map_id INTEGER REFERENCES maps(id) ON DELETE CASCADE,
    hex_id INTEGER REFERENCES hexes(id) ON DELETE CASCADE,
    title  TEXT NOT NULL,
    text   TEXT NOT NULL DEFAULT ''
  );

  -- The seam for generation skills: build prompt -> run skill -> import result.
  CREATE TABLE generation_jobs (
    id         INTEGER PRIMARY KEY,
    kind       TEXT NOT NULL,       -- city | region | npc | shop | dungeon ...
    hex_id     INTEGER REFERENCES hexes(id) ON DELETE CASCADE,
    params     TEXT NOT NULL DEFAULT '{}',
    prompt     TEXT NOT NULL DEFAULT '',
    status     TEXT NOT NULL DEFAULT 'pending', -- pending | imported | failed
    result     TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,
];

function migrate(db: Db) {
  const current = (db.prepare('PRAGMA user_version').get() as { user_version: number })
    .user_version;
  for (let i = current; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[i]!);
      db.exec(`PRAGMA user_version = ${i + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}
