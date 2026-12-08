# Ideas parking lot

Unprioritized. Move items to [ROADMAP.md](ROADMAP.md) when we commit to them.

## Generation

- Deterministic seeds so a generation can be reproduced and tweaked
- "Regenerate this part" with locks on the bits the DM likes
- Layered generation: region premise → settlements → districts → buildings → NPCs, each inheriting story seeds
- Tag-driven encounter tables (e.g. `undead`, `coastal`, `war-torn`) that world events can modify
- Prompt packs: versioned prompt templates so we can improve skills without breaking old jobs
- Generate "rumors" per settlement that foreshadow nearby hexes

## Story & campaign

- World events timeline that alters generation parameters ("plague" raises undead encounters, closes shops)
- Faction clocks ticking between sessions
- Secrets/clue graph: which hex or NPC reveals which clue (Three Clue Rule)
- Per-hex "mood" (weather, time of day, ambient description)

## Map & UI

- Hex map as canvas/WebGL if maps get huge; pan/zoom
- Hand-drawn / painterly terrain art via image generation, per-terrain tiles
- Roads, rivers, and borders as edge features rather than hex terrain
- Different hex scales per level (6mi → 1mi → 100ft)
- Undo/redo history for map edits
- Keyboard-driven DM mode for fast improv

## Tooling

- Export to Foundry VTT / Roll20 / printable PDF
- Local-first sync/backup of the SQLite file
- Optional live-API provider behind an interface, if we ever want in-app generation
