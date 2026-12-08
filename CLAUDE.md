# CLAUDE.md

Personal DnD hex-crawler. TypeScript npm-workspaces monorepo.

## Commands

- `npm run dev` — server (tsx watch, :3001) + web (Vite, :5173)
- `npm test` — Vitest, run as three projects: `packages/shared` and `apps/server` (node; hex math, API tests with in-memory SQLite) and `apps/web` (jsdom + Testing Library component tests). `npm run test:watch` for watch mode.
- `npm run typecheck` — tsc in every workspace
- `npm run db:generate -w @dnd/server` — generate a SQL migration after editing the schema
- `npm run db:migrate` — apply pending migrations without starting the server (the server also does this on start)
- `npm run db:studio -w @dnd/server` — browse the DB in Drizzle Studio
- `npm run format` — Prettier

## Architecture

- `packages/shared` is consumed as TS source (no build step). All API shapes and import schemas are Zod there; change them there first.
- Maps nest: `hexes.child_map_id` → `maps`, `maps.parent_hex_id` → `hexes`. Coordinates are axial (q, r), pointy-top; rectangular maps use odd-r offset via `rectangleGrid`.
- DB: Drizzle ORM over libsql (SQLite file). Tables live one-per-file in `apps/server/src/models/` (exported from `models/index.ts`); all queries go through `apps/server/src/repo.ts` (async).
- Migrations: edit a model in `models/` → `npm run db:generate -w @dnd/server` → review/commit the SQL in `apps/server/drizzle/`. They apply automatically on server start (`openDb`). Never hand-edit shipped migrations. Drizzle has no down migrations: to undo a change, edit the schema and generate a new migration that reverses it (back up `data/dnd.db` first if it matters).
- Content generation is deliberately **offline**: skills/prompts produce JSON that is validated by the Zod import schemas and imported (`/api/import/*`). No live LLM calls in the app.

## Conventions

- Prettier: single quotes, 100 cols. Keep the DM-only fields (`dmNotes`, `poi.secret`) hidden in player view.

## Generated / do-not-edit files

Never hand-edit these. Change the source and regenerate (or reinstall) instead.

| Location                                                         | Produced by            | How to change it                                                                                                                                      |
| ---------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/server/drizzle/*.sql`                                      | `drizzle-kit generate` | Edit a model in `apps/server/src/models/`, then `npm run db:generate -w @dnd/server`. Never edit or delete a migration that has already been applied. |
| `apps/server/drizzle/meta/` (`_journal.json`, `*_snapshot.json`) | `drizzle-kit generate` | Same as above. Hand edits corrupt migration history.                                                                                                  |
| `package-lock.json`                                              | `npm install`          | Change `package.json`, then run `npm install`.                                                                                                        |
| `node_modules/`                                                  | `npm install`          | Reinstall.                                                                                                                                            |
| `data/` (the SQLite DB and its `-wal`/`-shm` files)              | the server at runtime  | Use the app, `db:migrate`, or Drizzle Studio. Don't write to it directly. Delete only to reset the seed data.                                         |
| `generated/` (planned: skill prompts and results)                | generation skills      | Re-run the skill.                                                                                                                                     |
| `dist/`                                                          | build output           | Rebuild.                                                                                                                                              |

All of these except `drizzle/` and `package-lock.json` are gitignored.

## Permissions

- never run git operations, I will manage that myself
