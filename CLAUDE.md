# CLAUDE.md

Personal DnD hex-crawler. TypeScript npm-workspaces monorepo.

## Commands

- `npm run dev` — server (tsx watch, :3001) + web (Vite, :5173)
- `npm test` — Vitest (hex math, API tests with in-memory SQLite)
- `npm run typecheck` — tsc in every workspace
- `npm run format` — Prettier

## Architecture

- `packages/shared` is consumed as TS source (no build step). All API shapes and import schemas are Zod there; change them there first.
- Maps nest: `hexes.child_map_id` → `maps`, `maps.parent_hex_id` → `hexes`. Coordinates are axial (q, r), pointy-top; rectangular maps use odd-r offset via `rectangleGrid`.
- DB access goes through `apps/server/src/repo.ts`. Schema changes = append a new string to `MIGRATIONS` in `db/db.ts`; never edit shipped ones.
- Content generation is deliberately **offline**: skills/prompts produce JSON that is validated by the Zod import schemas and imported (`/api/import/*`). No live LLM calls in the app.

## Conventions

- Prettier: single quotes, 100 cols. Keep the DM-only fields (`dmNotes`, `poi.secret`) hidden in player view.
