# CLAUDE.md

Personal DnD hex-crawler. TypeScript npm-workspaces monorepo.

## Commands

- `npm run dev` — server (tsx watch, :3001) + web (Vite, :5173)
- `npm test` — Vitest (hex math, API tests with in-memory SQLite)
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

## Permissions

- never run git operations, I will manage that myself
