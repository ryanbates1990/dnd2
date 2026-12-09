import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type CitySpec,
  type Density,
  DISTRICT_GRID,
  POI_KINDS,
  SIZE_CONFIG,
  TERRAINS,
  type Terrain,
} from '@dnd/shared';

/**
 * Builds the text a model is given for one job. The craft (rules, output shape, example) lives
 * with each skill, in `.claude/skills/<skill>/template.md` + `example.json` (plus the shared
 * `.claude/skills/gen-style.md`, filled into `{{style}}`); this file only supplies
 * the per-job context. Bump `version` below when a change would alter what the model is asked for,
 * so stored jobs say which prompt produced them. Jobs keep their own copy of the prompt text, and
 * git history keeps old templates.
 */

export const SKILLS_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../.claude/skills',
);

export const PROMPTS = {
  city_overview: {
    version: 'city-overview@3',
    skill: 'gen-city-overview',
    template: 'gen-city-overview/template.md',
    example: 'gen-city-overview/example.json',
  },
  district: {
    version: 'district@7',
    skill: 'gen-district',
    template: 'gen-district/template.md',
    example: 'gen-district/example.json',
  },
} as const;
export type PromptKind = keyof typeof PROMPTS;

/**
 * Shared writing guidance (length, structure and tone of descriptions), distilled from the DM's
 * own notes. Filled into each template's `{{style}}` slot; editing it changes every prompt, so
 * bump every version above.
 */
export const STYLE_GUIDE = 'gen-style.md';

/** What both passes tile their maps with when a cell isn't listed. Matches `importCity`. */
const FILL_TERRAIN: Terrain = 'street';

export interface BuiltPrompt {
  kind: PromptKind;
  /** e.g. `city-overview@1`. Stored on the generation job. */
  version: string;
  prompt: string;
  /** Grid the model was told to use; the import validates against it. */
  width: number;
  height: number;
}

/** A landmark or feature the city overview put in a district, as the district prompt sees it. */
export interface EstablishedFeature {
  name: string;
  /** The point of interest's kind, or the cell's terrain when it has none. */
  kind: string;
  description?: string;
}

/** Most features listed, so a busy overview can't crowd out the district's own design. */
export const ESTABLISHED_MAX = 8;

export interface SeedText {
  title: string;
  text: string;
}

const cache = new Map<string, string>();
const readAsset = (relative: string) => {
  let text = cache.get(relative);
  if (text === undefined) {
    text = readFileSync(resolve(SKILLS_DIR, relative), 'utf8');
    cache.set(relative, text);
  }
  return text;
};

/** Fills `{{name}}` slots in one pass, so inserted text is never re-scanned. */
function fill(template: string, values: Record<string, string | number>): string {
  const slots = new Set([...template.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]!));
  const missing = [...slots].filter((s) => !(s in values));
  if (missing.length > 0)
    throw new Error(`Prompt template needs values for: ${missing.join(', ')}`);
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(values[key]));
}

const words = (id: string) => id.replaceAll('_', ' ');
const bullets = (items: readonly string[]) => items.map((i) => `- ${i}`).join('\n');
const range = ([min, max]: readonly [number, number]) =>
  `${min.toLocaleString('en-US')}–${max.toLocaleString('en-US')}`;

function describeSpec(spec: CitySpec): string {
  const lines = [
    `Name: ${spec.name}`,
    `Climate: ${spec.climate}`,
    `Size: ${spec.size} (roughly ${range(SIZE_CONFIG[spec.size].population)} people)`,
    `Building density: ${spec.density}`,
    `Affluence: ${spec.affluence}`,
    `Type of place: ${words(spec.archetype)}`,
    `What it is known for, and its recent history: ${spec.hook}`,
  ];
  if (spec.amenities.length > 0) {
    lines.push('', 'Notable amenities:', bullets(spec.amenities));
  }
  if (spec.relics.length > 0) {
    lines.push('', 'Relics and curiosities:', bullets(spec.relics));
  }
  return lines.join('\n');
}

const describeSeeds = (seeds: SeedText[] = []): string =>
  seeds.length === 0
    ? ''
    : `## The DM's story seeds\n\nWork these in. They matter more than anything you invent.\n\n${seeds
        .map((s) => `- **${s.title}**${s.text ? `: ${s.text}` : ''}`)
        .join('\n')}\n\n`;

const describeDistrict = (d: CitySpec['districts'][number]) =>
  `**${d.name}** (${d.character} district): ${d.affluence}, ${d.density} buildings` +
  (d.themes.length > 0 ? `. Themes: ${d.themes.join('; ')}` : '');

/** The DM's own requests for one district: what it must hold, and how they picture it. */
const describeDistrictBrief = (d: CitySpec['districts'][number]): string => {
  const parts: string[] = [];
  if (d.landmarks.length > 0) {
    parts.push(
      `The DM wants these in the district. Include each as a point of interest, in addition to the ones below, and keep the names:\n\n${bullets(d.landmarks)}`,
    );
  }
  if (d.brief.trim()) parts.push(`In the DM's words: ${d.brief.trim()}`);
  return parts.length > 0 ? `${parts.join('\n\n')}\n\n` : '';
};

/**
 * The overview's contents for one district. Coordinates are left out on purpose: the overview
 * grid is not the district grid, so only names, kinds and descriptions carry over. DM-only
 * secrets are left out too; the district prompt invents its own.
 */
const describeEstablished = (features: EstablishedFeature[] = []): string =>
  features.length === 0
    ? ''
    : `Already established for this district on the city map. Stay true to it: reuse these names and give each its own cell. They are in addition to the new points of interest and the cell allowance below.

${bullets(
  features
    .slice(0, ESTABLISHED_MAX)
    .map((f) => `${f.name} (${words(f.kind)})${f.description ? `: ${f.description}` : ''}`),
)}

`;

type Cell = { col: number; row: number };

/** Bounding box of a normalised outline. */
export const shapeBounds = (shape: Cell[]) => ({
  width: Math.max(...shape.map((c) => c.col)) + 1,
  height: Math.max(...shape.map((c) => c.row)) + 1,
});

/** The outline as per-row column ranges ("row 2: 1-5, 7"), so the model can't leave it. */
const describeShape = (shape: Cell[]): string => {
  const byRow = new Map<number, number[]>();
  for (const c of shape) byRow.set(c.row, [...(byRow.get(c.row) ?? []), c.col]);
  const lines = [...byRow.entries()]
    .sort(([a], [b]) => a - b)
    .map(([row, cols]) => {
      const sorted = cols.sort((a, b) => a - b);
      const ranges: string[] = [];
      for (let i = 0; i < sorted.length;) {
        let j = i;
        while (sorted[j + 1] === sorted[j]! + 1) j++;
        ranges.push(sorted[i] === sorted[j] ? `${sorted[i]}` : `${sorted[i]}-${sorted[j]}`);
        i = j + 1;
      }
      return `  - row ${row}: columns ${ranges.join(', ')}`;
    });
  return `- The map is not a full rectangle: it has the outline this district has on the city map, ${shape.length} cells inside that box. Only the cells below exist, so never list a cell outside them, and spread the points of interest across the whole outline:\n${lines.join('\n')}\n`;
};

/** Longest label that still fits inside a hex at the map's label size. */
export const LABEL_MAX = 18;

/**
 * Tells the model how offset coordinates touch, so "clumps" and "next to" mean something. Odd
 * rows are shifted half a cell right, matching `offsetToAxial`; a test checks this against it.
 */
export const ADJACENCY =
  '- Neighbours: odd-numbered rows are shifted half a cell to the right. A cell `(c, r)` in an even row touches `(c-1, r)`, `(c+1, r)`, `(c-1, r-1)`, `(c, r-1)`, `(c-1, r+1)` and `(c, r+1)`. In an odd row it touches `(c-1, r)`, `(c+1, r)`, `(c, r-1)`, `(c+1, r-1)`, `(c, r+1)` and `(c+1, r+1)`. Use this to keep each clump connected.\n';

const DENSITY_HINT: Record<Density, string> = {
  sparse: 'mostly open ground, yards and gardens, with buildings scattered between',
  moderate: 'a mix of buildings and open lanes',
  dense: 'closely built, with narrow lanes between buildings',
  packed: 'wall-to-wall buildings with very few open spaces',
};

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/**
 * How many cells and points of interest the model is asked for. Counts are kept small so the
 * richer descriptions `gen-style.md` asks for (2–4 sentences per point of interest, one line per
 * cell note) still make a reply of a few thousand tokens at most. A district fills in the detail,
 * so the overview only sketches.
 */
export const budget = {
  /** Overview: a few cells per district (anchor, landmark, gate or water), regardless of grid size. */
  overview: (districts: number, amenities: number, relics: number) => {
    const pois = districts + Math.min(amenities + relics, 6);
    // Always room for every POI plus a few plain cells (water, walls, gates).
    return { cells: Math.max(clamp(districts * 4, 8, 32), pois + 3), pois };
  },
  /** District: a fraction of the grid, capped. Points of interest sit on listed cells. */
  district: (width: number, height: number) => ({
    cells: clamp(Math.round(width * height * 0.2), 10, 28),
    pois: clamp(Math.round(width * height * 0.07), 4, 10),
  }),
};

const common = (width: number, height: number, cells: number, pois: number) => ({
  labelMax: LABEL_MAX,
  adjacency: ADJACENCY,
  cellTarget: cells,
  cellMax: cells + 5,
  poiTarget: pois,
  width,
  height,
  maxCol: width - 1,
  maxRow: height - 1,
  fillTerrain: FILL_TERRAIN,
  terrains: TERRAINS.map((t) => `\`${t}\``).join(', '),
  poiKinds: POI_KINDS.map((k) => `\`${k}\``).join(', '),
  style: readAsset(STYLE_GUIDE),
});

const example = (file: string) => JSON.stringify(JSON.parse(readAsset(file)), null, 2);

/** Pass 1: the whole city, its district layout, and each district's anchor cell. */
export function buildCityOverviewPrompt(
  spec: CitySpec,
  ctx: {
    seeds?: SeedText[];
    /** The world hex the city is placed on, for local colour. */
    parent?: { terrain: Terrain; label?: string | null; notes?: string };
  } = {},
): BuiltPrompt {
  const def = PROMPTS.city_overview;
  const { width, height } = SIZE_CONFIG[spec.size];
  const parent = ctx.parent
    ? `## Where it sits\n\nThe settlement lies on a ${ctx.parent.terrain} hex of the world map` +
      (ctx.parent.label ? `, marked "${ctx.parent.label}"` : '') +
      (ctx.parent.notes ? `. Notes: ${ctx.parent.notes}` : '') +
      '.\n\n'
    : '';

  const { cells, pois } = budget.overview(
    spec.districts.length,
    spec.amenities.length,
    spec.relics.length,
  );
  const prompt = fill(readAsset(def.template), {
    ...common(width, height, cells, pois),
    spec: describeSpec(spec),
    seeds: describeSeeds(ctx.seeds),
    parent,
    districts: bullets(spec.districts.map(describeDistrict)),
    example: example(def.example),
  });
  return { kind: 'city_overview', version: def.version, prompt, width, height };
}

/** Pass 2: the inside of one district, run once per district after the overview is imported. */
export function buildDistrictPrompt(
  spec: CitySpec,
  districtIndex: number,
  ctx: {
    seeds?: SeedText[];
    /** The summary the overview gave this district, if the overview has been imported. */
    overviewSummary?: string;
    /** Summaries of the other districts from the overview, by name. */
    neighbourSummaries?: Record<string, string>;
    /** What the overview already placed in this district: landmarks and features to stay true to. */
    established?: EstablishedFeature[];
    /** The district's outline on the city map (normalised offset cells); the map takes this shape. */
    shape?: Cell[];
  } = {},
): BuiltPrompt {
  const district = spec.districts[districtIndex];
  if (!district) throw new Error(`Spec has no district ${districtIndex}`);
  const def = PROMPTS.district;
  const shape = ctx.shape && ctx.shape.length > 0 ? ctx.shape : null;
  const { width, height } = shape ? shapeBounds(shape) : DISTRICT_GRID[spec.size];

  const others = spec.districts.filter((_, i) => i !== districtIndex);
  const neighbours =
    others.length === 0
      ? ''
      : `Other districts of ${spec.name}, for context (do not map them):\n\n${bullets(
          others.map((d) => {
            const summary = ctx.neighbourSummaries?.[d.name];
            return `${describeDistrict(d)}${summary ? `. ${summary}` : ''}`;
          }),
        )}\n\n`;

  // Established features come on top of the district's own budget: counted inside it, a small
  // district (a hamlet's five landmarks against a target of four) would add nothing new.
  const known = Math.min(ctx.established?.length ?? 0, ESTABLISHED_MAX);
  const base = shape ? budget.district(shape.length, 1) : budget.district(width, height);
  const { cells, pois } = { cells: base.cells + known, pois: base.pois };
  const prompt = fill(readAsset(def.template), {
    ...common(width, height, cells, pois),
    shape: shape ? describeShape(shape) : '',
    poiExtra: known > 0 ? ', new ones in addition to those already established above' : '',
    spec: describeSpec(spec),
    seeds: describeSeeds(ctx.seeds),
    district: describeDistrict(district),
    districtBrief: describeDistrictBrief(district),
    densityHint: DENSITY_HINT[district.density],
    overviewSummary:
      ctx.overviewSummary || 'no overview summary yet; design it from the description above.',
    established: describeEstablished(ctx.established),
    neighbours,
    example: example(def.example),
  });
  return { kind: 'district', version: def.version, prompt, width, height };
}
