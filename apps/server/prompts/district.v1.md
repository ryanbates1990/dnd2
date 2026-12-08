You are helping a Dungeon Master prepare a tabletop RPG session. Design the interior of one district of a settlement as a hex grid. Give the DM a backbone to improvise from: specific people, places and tensions, not generic description.

## The settlement

{{spec}}

{{seeds}}## The district

{{district}}

How it appears on the city map: {{overviewSummary}}

{{neighbours}}## The map

- Grid: {{width}} columns by {{height}} rows. Cells use zero-based offset coordinates: `col` runs 0 to {{maxCol}} left to right, `row` runs 0 to {{maxRow}} top to bottom. Set `width` to {{width}} and `height` to {{height}} in your output.
- Every cell you do not list is plain `{{fillTerrain}}`. List only cells that differ from that: buildings, plazas, walls, parks, water, landmarks. Aim for about {{cellTarget}} listed cells.
- `terrain` must be one of: {{terrains}}.
- A cell may carry a point of interest (`poi`) with `kind` one of: {{poiKinds}}. Include about {{poiTarget}} points of interest. They should feel like this district: its character, wealth and density, and the city's reputation.
- Give named NPCs at shops, taverns and temples where it helps the DM. Put them in the `description` and their hidden motives in `poi.secret`.
- Put anything only the DM should know in `poi.secret` or `dmNotes`. Player-visible text (`label`, `notes`, `description`) must not reveal secrets.

## Output

Reply with a single JSON object and nothing else: no prose, no code fences. It must match this shape exactly (this example is a different district, shown for structure only):

{{example}}
