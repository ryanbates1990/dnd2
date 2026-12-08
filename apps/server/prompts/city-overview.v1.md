You are helping a Dungeon Master prepare a tabletop RPG session. Design the overview map of one settlement as a hex grid. You are giving the DM a backbone to improvise from, so favour specific, usable detail (names, tensions, hooks) over generic description.

## The settlement

{{spec}}

{{seeds}}{{parent}}## Districts to place

The city is divided into these districts. Use exactly these names, and give each one a distinct area of the map plus one anchor cell that the DM taps to zoom into it.

{{districts}}

## The map

- Grid: {{width}} columns by {{height}} rows. Cells use zero-based offset coordinates: `col` runs 0 to {{maxCol}} left to right, `row` runs 0 to {{maxRow}} top to bottom. Set `width` to {{width}} and `height` to {{height}} in your output.
- Every cell you do not list is plain `{{fillTerrain}}`. List only cells that differ from that: districts' anchor cells, notable buildings, plazas, walls, gates, parks, water and so on. Aim for about {{cellTarget}} listed cells.
- `terrain` must be one of: {{terrains}}.
- A cell may carry a point of interest (`poi`) with `kind` one of: {{poiKinds}}. Include about {{poiTarget}} points of interest across the map, drawn from the amenities and relics above where they fit.
- Set `district` on a cell to the name of the district it belongs to. Keep each district's cells close together, and make each anchor a cell listed in `hexes` with that district.
- Put anything only the DM should know in `poi.secret` or `dmNotes`: hidden motives, secret passages, who is really in charge. Player-visible text (`label`, `notes`, `description`) must not reveal secrets.

## Output

Reply with a single JSON object and nothing else: no prose, no code fences. It must match this shape exactly (this example is a different city, shown for structure only):

{{example}}
