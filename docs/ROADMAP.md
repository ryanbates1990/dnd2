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
- [ ] Project skill `.claude/skills/generate-city/` that reads a job and writes `generated/results/<job>.json`
- [ ] Import UI: paste/upload JSON, show Zod errors, attach to hex; mark job `imported`
- [ ] Skills for region, NPC, shop, dungeon (each with its own Zod import schema)
- [ ] Story-seed editor (premise, world events, secrets) attached to maps/hexes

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
- [ ] Hosting (auth, multi-campaign) — only if ever wanted
