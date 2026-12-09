# CLAUDE.md

Personal DnD hex-crawler. TypeScript npm-workspaces monorepo.

## Motivation

This is a tool to help a DM improvise and recall notes quickly while running a game. It gives the DM a hex-based crawler aid with visualized maps, cities and dungeons, so that at the table they can see where the party is, drill from a world hex into a city or dungeon, and instantly surface what's there (points of interest, NPCs, secrets) without flipping through notes.

Design implications:

- **Speed at the table matters most.** Prefer fast, glanceable, low-click UI over configurability. Anything the DM needs mid-session should be one click or keystroke away.
- **Visual and nested.** Maps are the primary interface; hexes drill into child maps (world → region → city → building/dungeon).
- **DM-first, with a player view.** The DM sees secrets and notes; a player-safe view hides them and unrevealed areas (fog of war).
- **Aid the DM's creativity, don't replace it.** Generated content (via offline skills/prompts, see Architecture) provides a backbone that the DM can reshape, and the DM supplies story seeds and overarching events.
- **Personal local tool.** Single user, runs locally; don't over-engineer for hosting, auth or scale.

## Commands

- `npm run dev` — server (tsx watch, :3001) + web (Vite, :5173)
- `npm run stop` — kill whatever is listening on :3001 and :5173 (e.g. a server left running)
- `npm test` — Vitest, run as three projects: `packages/shared` and `apps/server` (node; hex math, API tests with in-memory SQLite) and `apps/web` (jsdom + Testing Library component tests). `npm run test:watch` for watch mode.
- `npm run typecheck` — tsc in every workspace
- `npm run db:generate -w @dnd/server` — generate a SQL migration after editing the schema
- `npm run gen:import` — import result files the run-queue skill wrote (server must be stopped)
- `npm run db:migrate` — apply pending migrations without starting the server (the server also does this on start)
- `npm run db:studio -w @dnd/server` — browse the DB in Drizzle Studio
- `npm run format` — Prettier

## Architecture

- `packages/shared` is consumed as TS source (no build step). All API shapes and import schemas are Zod there; change them there first.
- Maps nest: `hexes.child_map_id` → `maps`, `maps.parent_hex_id` → `hexes`. Coordinates are axial (q, r), pointy-top; rectangular maps use odd-r offset via `rectangleGrid`.
- DB: Drizzle ORM over libsql (SQLite file). Tables live one-per-file in `apps/server/src/models/` (exported from `models/index.ts`); all queries go through `apps/server/src/repo.ts` (async).
- Worlds and history: a `world` is the tenancy and versioning boundary (`ownerId` unused until auth). Maps, entities, story seeds and jobs carry `worldId`; hexes derive it via their map; every `repo` method takes `worldId`. `world_id` is nullable in SQLite only because adding NOT NULL FKs needs a table rebuild; the repo always sets it, so tighten it when moving off SQLite. Authoring writes go through `history.mutate` (via `repo.ts`), which records before/after row images per changeset (`changesets`/`revisions`); undo and rollback apply them in reverse, are recorded themselves (so redo works), and detect conflicts. Only the newest 20 unpinned versions per world are kept; save points are pinned. Fog-of-war (`revealed`) writes are deliberately untracked. Rows carry `rev` for optimistic concurrency (`expectedRev`).
- Migrations: edit a model in `models/` → `npm run db:generate -w @dnd/server` → review/commit the SQL in `apps/server/migrations/`. They apply automatically on server start (`openDb`). Never hand-edit shipped migrations. Drizzle has no down migrations: to undo a change, edit the schema and generate a new migration that reverses it (back up `data/dnd.db` first if it matters).
- Content generation is deliberately **offline**: skills/prompts produce JSON that is validated by the Zod import schemas and imported (`/api/import/*`). No live LLM calls in the app.
- Generation queue: creating a job writes `generated/<world>/queue/<id>.<kind>.md`; the `run-queue` skill (`.claude/skills/run-queue/`) fills `results/<id>.json`; the server polls it and imports (`generation.ts`, `queue.ts`; `npm run gen:import` when the server is off). Per-kind craft (template, example) lives in `.claude/skills/gen-*/`. Model-free kinds roll on tables in `packages/shared/src/procedural*.ts`.

## Conventions

- Prettier: single quotes, 100 cols. Keep the DM-only fields (`dmNotes`, `poi.secret`) hidden in player view.

## Generated / do-not-edit files

Never hand-edit these. Change the source and regenerate (or reinstall) instead.

| Location                                                            | Produced by            | How to change it                                                                                                                                      |
| ------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/server/migrations/*.sql`                                      | `drizzle-kit generate` | Edit a model in `apps/server/src/models/`, then `npm run db:generate -w @dnd/server`. Never edit or delete a migration that has already been applied. |
| `apps/server/migrations/meta/` (`_journal.json`, `*_snapshot.json`) | `drizzle-kit generate` | Same as above. Hand edits corrupt migration history.                                                                                                  |
| `package-lock.json`                                                 | `npm install`          | Change `package.json`, then run `npm install`.                                                                                                        |
| `node_modules/`                                                     | `npm install`          | Reinstall.                                                                                                                                            |
| `data/` (the SQLite DB and its `-wal`/`-shm` files)                 | the server at runtime  | Use the app, `db:migrate`, or Drizzle Studio. Don't write to it directly. Delete only to reset the seed data.                                         |
| `generated/` (planned: skill prompts and results)                   | generation skills      | Re-run the skill.                                                                                                                                     |
| `dist/`                                                             | build output           | Rebuild.                                                                                                                                              |

All of these except `migrations/` and `package-lock.json` are gitignored.

## Permissions

- never run git operations, I will manage that myself
