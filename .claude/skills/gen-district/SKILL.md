---
name: gen-district
description: Generate the interior hex map of one district of a settlement for the DnD hex-crawler, from a queued job file. Used by run-queue; not meant to be invoked on its own.
---

# gen-district

Craft for the `district` job kind. The rules, output shape and example live beside this file:

- `template.md`: the prompt the server renders for each job. **This is where generation quality is tuned.**
- `example.json`: a valid reply, embedded in every prompt. Must stay valid against `DistrictImportSchema` (a test checks). Its descriptions model the house style, so keep them as rich as the style guide asks.
- `../gen-style.md`: the shared style guide (length, structure and tone of descriptions, distilled from the DM's own notes), filled into the template's `{{style}}` slot. Shared with gen-city-overview.

The bar for descriptions: a point of interest gets 2–4 read-aloud sentences (what you see plus a smell or sound, a named keeper with a look and a mannerism, one usable detail or hook); secrets stay in `poi.secret` / `dmNotes`.

## Running a job

1. Read the job file (`generated/<world>/queue/<id>.district.md`). Below its frontmatter is the complete, rendered prompt, including the city spec and the overview's summary of this district. Follow it exactly. The DM may have added **landmarks** (places that must appear as points of interest, names kept) and a **brief** ("In the DM's words"); treat both as requirements.
2. Reply with the single JSON object it asks for. Do not add prose or code fences to the file.
3. Write it to the `result:` path from the frontmatter, via a temp file then rename.
4. If `error:` exists, a previous reply was rejected: read it, fix exactly what it names, and write a corrected result.

Changing what the model is asked for means bumping `version` in `PROMPTS` (`apps/server/src/prompts.ts`).
