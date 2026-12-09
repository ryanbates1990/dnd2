You are helping a Dungeon Master prepare a tabletop RPG session. Design the interior of one district of a settlement as a hex grid. Give the DM a backbone to improvise from: specific people, places and tensions, not generic description. The DM will use this at the table: keep the map lean (few cells, short notes) and spend your words on the points of interest.

## The settlement

{{spec}}

{{seeds}}## The district

{{district}}

On the ground, this district is {{densityHint}}.

{{districtBrief}}
How it appears on the city map: {{overviewSummary}}

{{established}}{{neighbours}}## The map

- Grid: {{width}} columns by {{height}} rows. Cells use zero-based offset coordinates: `col` runs 0 to {{maxCol}} left to right, `row` runs 0 to {{maxRow}} top to bottom. Set `width` to {{width}} and `height` to {{height}} in your output.
  {{adjacency}}- Every cell you do not list is plain `{{fillTerrain}}`, so streets and open ground show through. List only cells that differ from that, and list each cell at most once. Aim for about {{cellTarget}} listed cells and never more than {{cellMax}}. Cells with a point of interest count towards that total.
{{shape}}- `terrain` must be one of: {{terrains}}.
- A cell may carry a point of interest (`poi`) with `kind` one of: {{poiKinds}}. Include about {{poiTarget}} points of interest{{poiExtra}}, spread across the map. They should feel like this district: its character, wealth and density, and the city's reputation. At least two should reflect what the settlement is known for.
- Every point of interest that people run or use gets a named NPC in its `description`, with a look and a mannerism the DM can play. Their hidden motives go in `poi.secret`. Give roughly half of the points of interest a `secret`.
- Not every listed cell needs `notes`. Use them to give a street or block a distinct feel, and never repeat the same note across neighbouring cells.
- `label` is drawn on the map: keep it to {{labelMax}} characters or fewer and put detail in `notes` or `description`.
- Put anything only the DM should know in `poi.secret` or `dmNotes`. Player-visible text (`label`, `notes`, `description`) must not reveal secrets.
- Names should fit the climate and culture of the place. Avoid overused fantasy names.

{{style}}
## Output

Reply with a single JSON object and nothing else: no prose, no code fences, no comments, no trailing commas. Use only the fields shown or named above. It must match this shape exactly (this example is a different district, shown for structure only):

{{example}}
