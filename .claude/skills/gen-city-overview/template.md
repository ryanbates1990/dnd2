You are helping a Dungeon Master prepare a tabletop RPG session. Design the overview map of one settlement as a hex grid. You are giving the DM a backbone to improvise from, so favour specific, usable detail (names, tensions, hooks) over generic description. The DM will use this at the table, so keep the reply compact.

## The settlement

{{spec}}

{{seeds}}{{parent}}## Districts to place

The settlement is divided into these districts. Use exactly these names. Give each one its own area of the map and one anchor cell that the DM taps to zoom into it. Each district gets its own detailed map later, so here you only sketch where things are and what each district is like.

{{districts}}

## The map

- Grid: {{width}} columns by {{height}} rows. Cells use zero-based offset coordinates: `col` runs 0 to {{maxCol}} left to right, `row` runs 0 to {{maxRow}} top to bottom. Set `width` to {{width}} and `height` to {{height}} in your output.
  {{adjacency}}- Every cell you do not list is plain `{{fillTerrain}}`. List only cells that differ from that, and list each cell at most once. Aim for about {{cellTarget}} listed cells and never more than {{cellMax}}.
- `terrain` must be one of: {{terrains}}.
- Lay the districts out across the whole grid, each as a clump of neighbouring cells, with its anchor near the middle of its clump. Anchors must be at least two cells apart. Add water where the climate or type of place calls for it (a coast, river or canal), and walls and gates if the place is fortified.
- A cell may carry a point of interest (`poi`) with `kind` one of: {{poiKinds}}. Include about {{poiTarget}} points of interest in total: a landmark in each district, plus the amenities and relics above where they fit. At least two should reflect what the settlement is known for.
- Set `district` on a cell to the name of the district it belongs to. Every district's anchor must be a listed cell with that `district`.
- `label` is drawn on the map: keep it to {{labelMax}} characters or fewer and put detail in `notes` or `description`.
- Give roughly half of the points of interest a `secret`. Put anything only the DM should know in `poi.secret` or `dmNotes`: hidden motives, secret passages, who is really in charge. Player-visible text (`label`, `notes`, `description`) must not reveal secrets.
- Names should fit the climate and culture of the place. Avoid overused fantasy names.

## Output

Reply with a single JSON object and nothing else: no prose, no code fences, no comments, no trailing commas. Use only the fields shown or named above. It must match this shape exactly (this example is a different city, shown for structure only):

{{example}}
