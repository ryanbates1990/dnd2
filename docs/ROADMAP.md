# Roadmap

Status legend: `[x]` done · `[ ]` todo. Ideas that aren't committed to yet live in [IDEAS.md](IDEAS.md).

## Milestone 0 — Boilerplate (this pass)

- [x] Pick stack (TypeScript monorepo: Vite/React, Hono, SQLite, Zod)
- [x] Hex math in `packages/shared` + unit tests
- [x] SQLite schema + migration runner (maps, hexes, entities, story_seeds, generation_jobs)
- [x] Seeded world map (12×8) with one nested city
- [x] SVG hex grid, inspector, breadcrumbs, fog-of-war, player-view toggle
- [x] Validated city import endpoint (`POST /api/import/city`) + sample fixture
- [x] First run verified: install, tests, typecheck, dev server, drill-down + fog in browser
- [x] Drizzle ORM + generated migrations (drizzle-kit)
- [ ] ESLint config (Prettier is set up)

## Milestone 1 — Generation via skills (no live API)

Flow: app builds prompt → DM runs a Claude Code skill → skill writes JSON → app imports + validates.

- [ ] "Generate…" dialog on a hex: parameters (POI density, encounter rate, tone, size) + story-seed questions
- [ ] Prompt builder: params + story seeds + JSON Schema (from Zod) → `generated/prompts/<job>.md`; row in `generation_jobs`
- [ ] Project skill `.claude/skills/generate-city/` (low priority; after the in-app paste flow below has shown which failures actually happen). It fetches a pending job's prompt from the server (templates stay the single source), generates the JSON, validates it against the Zod import schema, repairs validation errors itself (e.g. "Cell (6,0) is outside the 6x4 map") and posts the result to the import endpoint. Needs the job and import endpoints from city generation phase 3.
- [ ] CLI + job files (low priority): `gen:city` writes a versioned prompt to `generated/` and creates a job row; `gen:import <job>` validates and imports. Job status (pending/imported/failed) tracked like migrations. The skill above can sit on top of this.
- [ ] Import UI: paste/upload JSON, show Zod errors, attach to hex; mark job `imported`
- [ ] Skills for region, NPC, shop, dungeon (each with its own Zod import schema)
- [ ] Story-seed editor (premise, world events, secrets) attached to maps/hexes

### City generation (part of Milestone 1)

Author pins as many fields as they like (name, hook, affluence, districts, relics…); a seeded roller fills the rest. Two passes: city overview, then one map per district.

- [x] Phase 0: worlds, world-scoped repo, per-world version history (undo, rollback, save points, newest 20 kept), optimistic concurrency `rev`
- [x] Phase 1: `CitySpec` schema and seeded roller with reroll (`packages/shared`)
- [x] Phase 2: prompt templates and builder, overview/district output schemas, spec-storage columns
- [x] Phase 3: import both passes through `repo.mutate` (one undoable version each), check overview districts match the spec, job endpoints (roll spec, create job, submit result)
- [ ] Keep each overview cell's `district` membership (currently dropped on import; the raw result is kept on the job). Needs a `hexes.district` column and a migration.
- [x] Phase 4: in-app UI in the hex inspector: "Quick town" button, "Plan city…" form with pin/reroll, copy-prompt and paste-result
- [ ] Phase 4 follow-ups: lock/unlock per-district fields (only names are editable now), edit story-seed links, resume a pending city overview prompt after a reload (districts already resume)
- [x] Phase 5: per-district generation from the overview, with the city's reputation carried into each district prompt. District panel on generated cities: status per district, generate / resume / open, "Generate next", pending prompts survive a reload
- [x] Prompt tuning pass 1 (`city-overview@2`, `district@2`): reply budgets cut roughly 3x and capped, neighbour rule and label limit added, density hints, JSON-validity rules
- [x] Prompt tuning pass 2: cold runs (fresh agents seeing only the prompt) of the v2 prompts on a hamlet, town and city, overview plus one district each. All six replies were valid JSON that passed the import schemas, stayed within the cell cap and label limit, kept anchors well apart, matched district names, and kept secrets out of player-visible text. No prompt changes needed
- [ ] Keep checking against real replies from the DM's own model; adjust `budget` in `prompts.ts` and wording if cells exceed the cap, anchors cluster, or secrets leak
- [ ] Procedural no-LLM fallback town for when a prompt round-trip is too slow mid-session

## Milestone 2 — Hex crawling tools

- [ ] Party marker + movement between hexes, travel time/clock
- [ ] Random encounter roller driven by terrain + tags + encounter rate
- [ ] Reveal modes: reveal single hex, reveal radius around party
- [ ] Entity pages (NPCs, shops, factions) with links from hexes
- [ ] Edit terrain/labels/POIs in-app; create blank maps

## Milestone 3 — Story-building mode

- [ ] Zoom into a building/room: scene editor with DM-controlled details
- [ ] Scene cards: read-aloud text, NPCs present, hooks, secrets, exits
- [ ] Improv aids: "what's in this room", name generator, rumor table

## Later

- [ ] AI-generated imagery (maps, portraits, scene art) + asset gallery
- [ ] Second-screen player display (separate window / URL)
- [ ] Session log + world-event timeline, faction clocks
- [ ] Export/backup (JSON), Foundry/Roll20 export
- [ ] Hosting (auth, multi-campaign) — only if ever wanted. Groundwork is in: `worlds.ownerId` and `changesets.authorId` exist but are unused. Needs auth, then filling those in and checking access per world.
- [ ] Move from SQLite to Postgres; tighten `world_id` to NOT NULL then (SQLite can't add a NOT NULL foreign key without a table rebuild). `repo.ts` is the seam.
