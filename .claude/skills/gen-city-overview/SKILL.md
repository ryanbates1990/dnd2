---
name: gen-city-overview
description: Generate the overview map of a settlement (district layout, anchors, landmarks) for the DnD hex-crawler, from a queued job file. Used by run-queue; not meant to be invoked on its own.
---

# gen-city-overview

Craft for the `city_overview` job kind. The rules, output shape and example live beside this file:

- `template.md`: the prompt the server renders for each job. **This is where generation quality is tuned.** Slots like `{{width}}` are filled per job by `apps/server/src/prompts.ts`.
- `example.json`: a valid reply, embedded in every prompt. Must stay valid against `CityOverviewImportSchema` (a test checks). Its descriptions model the house style, so keep them as rich as the style guide asks.
- `../gen-style.md`: the shared style guide (length, structure and tone of descriptions, distilled from the DM's own notes), filled into the template's `{{style}}` slot. Shared with gen-district.

The bar for descriptions: summaries are 2–3 sentences a DM can read as the party arrives (a smell or sound first, who is here, the tension); landmarks lead with what stands out from a distance. Secrets stay in `poi.secret` / `dmNotes`.

## Running a job

1. Read the job file (`generated/<world>/queue/<id>.city_overview.md`). Below its frontmatter is the complete, rendered prompt. Follow it exactly.
2. Reply with the single JSON object it asks for. Do not add prose or code fences to the file.
3. Write it to the `result:` path from the frontmatter, via a temp file then rename (the server polls that folder and must never see half a file).
4. If `error:` exists, a previous reply was rejected: read it, fix exactly what it names, and write a corrected result.

Changing what the model is asked for means bumping `version` in `PROMPTS` (`apps/server/src/prompts.ts`).
