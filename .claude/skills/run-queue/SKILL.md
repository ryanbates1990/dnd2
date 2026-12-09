---
name: run-queue
description: Work through the DnD hex-crawler's queued generation jobs (cities, districts, and later buildings, dungeons, NPCs) by reading job files from generated/ and writing results back for the server to import. Use when the user says "run the queue", "process pending jobs", or asks to generate what the app has queued.
---

# run-queue

The app never calls a model. When the DM asks for generation it stores a job and writes a job file; this skill is the model side. Files are the transport; the server's database owns job status.

```
generated/<world>/queue/<id>.<kind>.md   job file: frontmatter + the full prompt (removed once imported)
generated/<world>/results/<id>.json      you write the model's JSON here
generated/<world>/done/<id>.json         the server moves it here after importing
generated/<world>/failed/<id>.json       a rejected result, with <id>.error.md saying why
```

## Steps

1. **List** `generated/*/queue/*.md`, ordered by numeric id (ids ascend in creation order, parents before children). Skip any job whose `results/<id>.json` already exists (waiting to be imported). Honour the user's filters if given: a kind, a world, a count (`--limit N`), or "leaves only". If the user said to preview, print the list and stop.
2. **For each job**, read the file and follow the skill named in its `skill:` frontmatter (`gen-city-overview`, `gen-district`, ...). The prompt below the frontmatter is complete; do not add to it.
3. **Write the result** to the `result:` path. Write `<id>.tmp` in that folder, then rename to `<id>.json`. The server polls the folder and imports each file as one undoable version.
4. **Check the outcome** (give the server a few seconds; it ingests every ~1.5 s):
   - `done/<id>.json` exists: imported. Move on.
   - `failed/<id>.error.md` exists: read it, fix what it names, write a new result. Give up on a job after **3 attempts** and say which one and why.
   - Nothing after ~15 s: the server is probably not running. Run `npm run gen:import` (only with the server stopped) or tell the user.
5. **Cascade.** An import can queue child jobs (e.g. one district per district of a city that asked to expand). Re-list after each import and continue, parents first. Stop at the user's limit; by default stop after **12 jobs** per run and report what is left, so a big city can't run away mid-session.

## Report

End with a short table: job id, kind, target, outcome (imported / failed after N tries), and how many jobs remain queued.

## Rules

- Only write inside `generated/`. Never edit the database, the job files or anything under `done/`/`failed/`.
- Do not invent fields or "improve" the schema in the reply; the importer validates strictly and the error file will say what it rejects.
- Player-visible fields (`label`, `notes`, `description`) must never reveal DM secrets; the job prompt says which fields are DM-only.
