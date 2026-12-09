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
- [x] Queue + runner (first slice): each job writes a job file `generated/<world>/queue/<id>.<kind>.md` (frontmatter + the full prompt); the `run-queue` skill (`.claude/skills/run-queue/`) works through them, writes `results/<id>.json`, and the server polls that folder and imports (or writes `failed/<id>.error.md` for the skill to repair; attempts and last error are on the job). `npm run gen:import` is the one-shot for when the server is off. The paste-in flow still works and clears the job file too.
- [x] Craft lives with the skill: `.claude/skills/gen-city-overview/` and `gen-district/` hold `template.md` + `example.json` (tune generation quality there; bump `version` in `PROMPTS`). `prompts.ts` only supplies per-job context.
- [x] Cascade: a city job with `expand: 'next-level'` queues one district job per district on import (`children` in the result). Default is `none` (lazy).
- [x] Model-free kinds (`packages/shared/src/procedural*.ts`): seeded tables for NPC stub, wilderness encounter and typical building, via `POST /generate/procedural`. Nothing is stored yet; wire to destinations as they exist. Hybrid kinds (procedural base, a skill dresses it) are next.
- [x] Queue UI: Queue panel in the header (waiting count, cascade tree via `parentJobId`, status/attempts, why a result was rejected, copy prompt, retry, cancel; polls so skill imports show up), "Queue every district" switch in the city form, `POST /jobs/:id/cancel` and `/retry`
- [ ] Queue UI follow-ups: jump from a job to its map/hex, a generic params form from a kind registry, hide old imported jobs
- [ ] Unify the two registries (`PROMPTS` for skill kinds, `PROCEDURAL_KINDS`) into one kind registry with `resolver: skill | procedural | hybrid`; generate JSON Schema from Zod (needs zod v4 or `zod-to-json-schema`; zod is v3 now) into each skill folder
- [ ] Further `expand` levels (`all`) once there are levels below districts; run-queue cap and filters need real use
- [ ] Cold-run `run-queue` end to end in a fresh session against a real queue (only the server-side half is covered by tests)
- [ ] Import UI: paste/upload JSON, show Zod errors, attach to hex; mark job `imported`
- [ ] Skills for region, NPC (full), shop, dungeon (each with its own Zod import schema, importer and `gen-*` skill folder)
- [ ] Story-seed editor (premise, world events, secrets) attached to maps/hexes

### City generation (part of Milestone 1)

Author pins as many fields as they like (name, hook, affluence, districts, relics…); a seeded roller fills the rest. Two passes: city overview, then one map per district.

- [x] Phase 0: worlds, world-scoped repo, per-world version history (undo, rollback, save points, newest 20 kept), optimistic concurrency `rev`
- [x] Phase 1: `CitySpec` schema and seeded roller with reroll (`packages/shared`)
- [x] Phase 2: prompt templates and builder, overview/district output schemas, spec-storage columns
- [x] Phase 3: import both passes through `repo.mutate` (one undoable version each), check overview districts match the spec, job endpoints (roll spec, create job, submit result)
- [x] Keep each overview cell's `district` membership (`hexes.district`, migration 0004). Cells the model didn't assign join the nearest listed cell.
- [x] Phase 4: in-app UI in the hex inspector: "Quick town" button, "Plan city…" form with pin/reroll, copy-prompt and paste-result
- [ ] Phase 4 follow-ups: lock/unlock per-district fields (only names are editable now), edit story-seed links, resume a pending city overview prompt after a reload (districts already resume)
- [x] Phase 5: per-district generation from the overview, with the city's reputation carried into each district prompt. District panel on generated cities: status per district, generate / resume / open, "Generate next", pending prompts survive a reload
- [x] Prompt tuning pass 1 (`city-overview@2`, `district@2`): reply budgets cut roughly 3x and capped, neighbour rule and label limit added, density hints, JSON-validity rules
- [x] Prompt tuning pass 2: cold runs (fresh agents seeing only the prompt) of the v2 prompts on a hamlet, town and city, overview plus one district each. All six replies were valid JSON that passed the import schemas, stayed within the cell cap and label limit, kept anchors well apart, matched district names, and kept secrets out of player-visible text. No prompt changes needed
- [x] `district@3`: the district prompt lists what the overview already placed in that district (landmark and feature names, kinds, descriptions; up to 8; no coordinates since the grids differ, no DM secrets) and asks the model to reuse them, so a district map stays consistent with the city map
- [x] Cold-run sweep of `district@3` (fresh agents seeing only the prompt; hamlet, town, city; `city-overview@2` overview, then the district with the most established features, built from that real overview). All six replies were plain JSON, passed the import schemas, matched the grid and district names, kept labels within 18 characters, kept anchors 6+ apart and listed, reused every established feature (5/5, 4/4, 4/4), and kept secrets out of player-visible text. One weakness: the hamlet district had 5 established features against a target of about 4 points of interest, so it added no new ones (town added 3, city 6). Fix to try: ask for the established features plus about N new ones.
- [x] `district@4`: established features are additional to the district's own points-of-interest target, and the cell target and cap grow by the number established (up to 8). Cold rerun of the hamlet case: valid, 6x5, 15 cells, all 5 established features reused plus 4 new points of interest (was 0). Only 3 of 9 points of interest had secrets (the prompt asks for about half); watch whether that drifts down with more established features. Town and city were not rerun
- [x] UI cleanup: three columns. Left Info sidebar renders the selected hex, POI, district or map as markdown (`react-markdown`, DM-only text hidden in player view); right Tools panel has Edit / Generate / Queue / History tabs; every not-yet-generated entity gets a parameter form with a Generate button that queues a job ("run by hand" prompt fallback kept). `HexInspector` was dissolved into these.
- [x] Richer descriptions (`city-overview@3`, `district@6`): a shared style guide `.claude/skills/gen-style.md`, distilled from the DM's older notes (read-aloud openers, a sense beyond sight, named NPCs with a look and mannerism, practical detail, secrets kept apart), is injected into both prompts via `{{style}}`; the examples model it. Not yet cold-run: check that replies are richer without blowing the size budget.
- [ ] Keep checking against real replies from the DM's own model; adjust `budget` in `prompts.ts` and wording if cells exceed the cap, anchors cluster, or secrets leak
- [ ] Procedural no-LLM fallback town for when a prompt round-trip is too slow mid-session

### Scale drill-down and footprints (part of Milestone 1)

World → Region → City → District. Only the district map is explored hex by hex; the levels above are scale aids. A footprint is several hexes on one map sharing a child map (a city on a region map) or a `district` (on a city map).

- [x] Four-level nesting with lazy empty regions, colour-coded footprints, hover-highlights-the-whole-footprint, click-to-enter, city dots on the world map, "Show fog" toggle (DM sees everything by default), hamlets skip district selection
- [x] Multi-hex city footprints: shift-click neighbouring region hexes before generating (must be connected and unused)
- [ ] Multi-select polish: drag/paint selection, show a suggested footprint size from the city size (hamlet 1 up to metropolis ~12), and a way to extend or shrink a footprint after generation
- [ ] Generate a district from several hexes of a city map (pick the hexes, generate, enter), the same way cities are placed. Today districts come from the overview's anchors plus nearest-cell assignment, so the DM can't choose a district's shape or add one later.
- [x] Parameterized district generation (first slice): the Generate tab's district form is prefilled from the spec and sends overrides (character, affluence, density, themes, landmarks, brief) with the job; `district@5` asks the model to include the landmarks and follow the brief. Name isn't overridable (import matches on it).
- [ ] Parameterized district generation follow-ups: seeded reroll per district, lock/unlock fields, forms for POI and building kinds as their skills land
- [ ] More sensible district-layer layouts: the interior map is currently a sparse list of cells over plain street. Wants coherent blocks, a street network, plazas and open ground that fit the district's character and density, walls and water in the right place, and POIs spread sensibly (a procedural base layer the model dresses, or tighter prompt rules). Overlaps Milestone 1.5: every hex must be interesting, so streets stop being cells.
- [ ] District side panel shares colours with the map and highlights the hovered footprint; inspector shows the hovered group's name and summary on non-leaf maps
- [ ] Retrofit tool: insert a region above an existing city that was created before the region level existed

## Milestone 1.5 — Below the district: hex contents, buildings, dungeons

Full drill-down: World → Region → City → District (hex map) → **hex block view** (square grid of buildings) → **building view** (finer battle-map grid). Dungeons sit beside this chain and can hang off a building, a hex, or the ground below either. These are not built yet, but earlier work (district prompts, `hexes` schema, `MapKind`, entities, history) should leave room for them.

Authoring principle: **AI fills in, the DM steers.** At every level the DM can seed (give themes, POIs, NPC hooks before generating), pin (keep a field and reroll the rest), and edit afterwards. Generation is lazy and per-level (nothing below a hex exists until the DM opens it) and always optional. A level that can only be generated and not edited or seeded is unfinished.

### Prerequisite: in-app editing

- [x] Edit label, terrain, notes and POI on any hex (Edit form, one Save is one undoable version, `expectedRev` checked inside the transaction); rename any map; create a blank district under a city-map hex (regions already come blank on entering a world hex). All writes go through `history.mutate`.
- [ ] Editing follow-ups: terrain paint brush (click/drag across hexes, one stroke is one version), blank city maps (needs a way to define districts by hand), editing a city's `district` membership, surfacing a concurrent-edit conflict on map rename, an inline "undo last edit" after Save.

### Hex contents (district level)

- [ ] Every district hex is interesting: no filler "road" hexes. Each hex gets a character (e.g. fishmonger's row, temple close, tenement warren) plus zero or more POIs. Roads, walls and water become edge or decoration data, not cells. This changes the `district@3` prompt rules and the sparse-cell import (cells not listed are currently plain street).
- [ ] Hex seeding: before generating a hex, the DM can supply POIs, themes, NPCs or an adventure hook ("a smuggler's cellar under the tannery"); the generator keeps them and fills the rest. Same pin/reroll model as `CitySpec`.
- [ ] Hex-level fields: `character`, tags, short summary, POI list (name, kind, DM-only secret, optional link to a building). These stay on the hex row for now.

### Block view (square grid of buildings)

- [ ] New map kind and a square-grid renderer (the hex renderer and `rectangleGrid` are hex-specific). Opens when a district hex is clicked, replacing the current inspector-only click.
- [ ] "Typical building" concept: a per-hex (or per-district) archetype with a default description and look. Only POIs are materialised as individual buildings; every other cell is typical and costs nothing to generate. Clicking a typical building shows the archetype, and can promote it to a real building (name, notes, generate its interior).
- [ ] Tooltips: hover a building for its name and short description (DM-only parts hidden in player view). Descriptions come from the archetype or the POI.
- [ ] Layout: streets, plazas and building footprints (a building may span several cells) come from a procedural base layer; the model names and dresses it instead of drawing coordinates.

### Building view (battle-map grid)

- [ ] Finer square grid (a "battle map" scale), generated on demand when a building is opened: rooms, doors, stairs, features. Typical buildings get a stock floor plan from the archetype so the DM is never blocked.
- [ ] In-app editing: move/rename rooms, add features, place NPCs and items. Builds on the in-app editing prerequisite above.
- [ ] Generation approach: models draw spatial layouts poorly, so prefer a procedural layout (room-packing from a building archetype) with the model supplying names, contents and hooks. Same split as the district layout item above.

### Contents: NPCs, items, dungeons

- [ ] Buildings, rooms and hexes can hold NPCs and items. Reuse the `entities` table; add a generic location reference (map, cell or building, room) so entities are not tied to one map kind.
- [ ] Dungeon concept: a single-level map with rooms, connections and entrances (multiple levels are deferred, see Later). It can be a cellar or cave below a hex or building, or a standalone site on the region map. Needs its own layout model (room-and-corridor graph on a grid) and entrance/exit links to the surface map.
- [ ] Dungeon generation: the same seed, pin and reroll flow (theme, size, inhabitants, loot level, hooks), a `DungeonSpec`, prompt and import schema. Keyed rooms (read-aloud text, monsters, traps, treasure, secrets), all DM-only fields hidden in player view.
- [ ] Link story seeds and hooks to a hex, building, room or dungeon so they show up when the party gets there.

### Open questions (to settle before building)

Decided:

- Scale changes at every layer and only matters from the district layer down. A district hex is about 500×500 ft.
- Clicking a typical building offers to generate an interior on the spot: a small set of rooms with a very canned description. A real (POI) building gets a fuller generation.
- The party marker does not come before this milestone.
- In-app editing comes before this milestone (first item below).
- POIs stay on the hex row for now; reconsider a shared place table if that proves awkward.
- Block and building edits and generation are undoable, through `history.mutate` like everything else.
- Fog of war is not a concern for the new levels; revisit later.
- Floors are deferred (see Later): a building is one map for now. Keep the data model open to adding floors, but don't design them yet.

- The district hex map is mostly a menu into block views. Hex notes stay descriptive (character, summary, POIs) but are not the main interaction.
- Block grid is 20×20 cells inside a 500 ft hex, so one cell is 25 ft. The building view uses 5 ft squares (a cell is 5×5 squares).

Still open:

- Building footprints on the block grid: a typical building is probably 1–2 cells wide (25–50 ft), larger ones more. Confirm the sizes once the archetypes are written.

## Milestone 2 — Hex crawling tools

- [ ] Party marker + movement between hexes, travel time/clock
- [ ] Random encounter roller driven by terrain + tags + encounter rate
- [ ] Reveal modes: reveal single hex, reveal radius around party
- [ ] Entity pages (NPCs, shops, factions) with links from hexes
- In-app editing (terrain, labels, POIs, blank maps) moved to the start of Milestone 1.5

## Milestone 3 — Story-building mode

- [ ] Zoom into a building/room: scene editor with DM-controlled details (the map side of this is now under Milestone 1.5; this item is the scene editing on top)
- [ ] Scene cards: read-aloud text, NPCs present, hooks, secrets, exits
- [ ] Improv aids: "what's in this room", name generator, rumor table

## Later

- [ ] Floors: multi-floor buildings (upper storeys, cellars) with stairs linking them, and multi-level dungeons. Deferred from Milestone 1.5; open question is one map per floor vs one stacked map.
- [ ] AI-generated imagery (maps, portraits, scene art) + asset gallery
- [ ] Second-screen player display (separate window / URL)
- [ ] Session log + world-event timeline, faction clocks
- [ ] Export/backup (JSON), Foundry/Roll20 export
- [ ] Hosting (auth, multi-campaign) — only if ever wanted. Groundwork is in: `worlds.ownerId` and `changesets.authorId` exist but are unused. Needs auth, then filling those in and checking access per world.
- [ ] Move from SQLite to Postgres; tighten `world_id` to NOT NULL then (SQLite can't add a NOT NULL foreign key without a table rebuild). `repo.ts` is the seam.
