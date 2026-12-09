import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CityOverviewImportSchema,
  DISTRICT_GRID,
  DistrictImportSchema,
  SIZES,
  SIZE_CONFIG,
  axialNeighbors,
  axialToOffset,
  offsetToAxial,
  rollCitySpec,
} from '@dnd/shared';
import { openDb } from './db/db';
import {
  ADJACENCY,
  LABEL_MAX,
  PROMPTS,
  budget,
  buildCityOverviewPrompt,
  buildDistrictPrompt,
} from './prompts';

const spec = rollCitySpec(
  { name: 'Saltmere', size: 'city', archetype: 'port_city', climate: 'coastal' },
  21,
);
const example = (file: string) =>
  JSON.parse(readFileSync(new URL(`../../../.claude/skills/${file}`, import.meta.url), 'utf8'));

describe('prompt examples', () => {
  it('are valid against the import schemas the prompts promise', () => {
    expect(CityOverviewImportSchema.safeParse(example(PROMPTS.city_overview.example)).success).toBe(
      true,
    );
    expect(DistrictImportSchema.safeParse(example(PROMPTS.district.example)).success).toBe(true);
  });
});

describe('buildCityOverviewPrompt', () => {
  it('fills every slot and states the spec, grid and district list', () => {
    const built = buildCityOverviewPrompt(spec);
    expect(built.prompt).not.toMatch(/\{\{|\}\}/);
    expect(built).toMatchObject({
      kind: 'city_overview',
      version: 'city-overview@3',
      width: SIZE_CONFIG.city.width,
      height: SIZE_CONFIG.city.height,
    });
    expect(built.prompt).toContain('Name: Saltmere');
    expect(built.prompt).toContain(spec.hook);
    expect(built.prompt).toContain(
      `${SIZE_CONFIG.city.width} columns by ${SIZE_CONFIG.city.height} rows`,
    );
    for (const d of spec.districts) expect(built.prompt).toContain(`**${d.name}**`);
    expect(built.prompt).toContain('Set `width` to 22 and `height` to 18');
    expect(built.prompt).toContain('`wall`');
    expect(built.prompt).toContain('`tavern`');
  });

  it('includes story seeds and parent hex context only when given', () => {
    const plain = buildCityOverviewPrompt(spec).prompt;
    expect(plain).not.toContain('story seeds');
    expect(plain).not.toContain('Where it sits');

    const rich = buildCityOverviewPrompt(spec, {
      seeds: [{ title: 'The missing heir', text: 'Last seen at the docks.' }],
      parent: { terrain: 'plains', label: 'Saltmere', notes: 'River mouth.' },
    }).prompt;
    expect(rich).toContain('**The missing heir**: Last seen at the docks.');
    expect(rich).toContain('plains hex');
    expect(rich).toContain('River mouth.');
  });

  it('is deterministic', () => {
    expect(buildCityOverviewPrompt(spec)).toEqual(buildCityOverviewPrompt(spec));
  });
});

describe('buildDistrictPrompt', () => {
  it('describes the chosen district, its grid and its neighbours', () => {
    const target = spec.districts[1]!;
    const other = spec.districts[0]!;
    const built = buildDistrictPrompt(spec, 1, {
      overviewSummary: 'Salt-stained lanes by the water.',
      neighbourSummaries: { [other.name]: 'Fine townhouses.' },
    });
    expect(built.prompt).not.toMatch(/\{\{|\}\}/);
    expect(built).toMatchObject({ kind: 'district', version: 'district@7', ...DISTRICT_GRID.city });
    expect(built.prompt).toContain(`**${target.name}** (${target.character} district)`);
    expect(built.prompt).toContain('Salt-stained lanes by the water.');
    expect(built.prompt).toContain(`${other.name}`);
    expect(built.prompt).toContain('Fine townhouses.');
    // The target is the subject, not a "do not map" neighbour.
    expect(built.prompt.split('do not map them')[1]).not.toContain(`**${target.name}**`);
  });

  it('takes the outline of the district on the city map when given a shape', () => {
    const shape = [
      { col: 1, row: 0 },
      { col: 2, row: 0 },
      { col: 4, row: 0 },
      { col: 0, row: 1 },
      { col: 1, row: 1 },
    ];
    const built = buildDistrictPrompt(spec, 0, { shape });
    expect(built).toMatchObject({ width: 5, height: 2 });
    expect(built.prompt).not.toMatch(/\{\{|\}\}/);
    expect(built.prompt).toContain('5 cells');
    expect(built.prompt).toContain('row 0: columns 1-2, 4');
    expect(built.prompt).toContain('row 1: columns 0-1');
  });

  it('lists what the overview established, without secrets or coordinates', () => {
    const { prompt } = buildDistrictPrompt(spec, 0, {
      established: [
        { name: 'Fish Auction Hall', kind: 'guild', description: 'Where the catch is bid on.' },
        { name: 'Landward Gate', kind: 'wall' },
      ],
    });
    expect(prompt).toContain('Already established for this district');
    expect(prompt).toContain('- Fish Auction Hall (guild): Where the catch is bid on.');
    expect(prompt).toContain('- Landward Gate (wall)');
    // The section sits between the overview summary and the neighbours.
    expect(prompt.indexOf('Already established')).toBeLessThan(prompt.indexOf('do not map them'));
  });

  it('adds established features on top of the point-of-interest and cell budgets', () => {
    const { width, height } = DISTRICT_GRID[spec.size];
    const base = budget.district(width, height);
    const none = buildDistrictPrompt(spec, 0).prompt;
    expect(none).toContain(`Include about ${base.pois} points of interest, spread`);
    expect(none).toContain(
      `about ${base.cells} listed cells and never more than ${base.cells + 5}`,
    );

    const three = ['a', 'b', 'c'].map((name) => ({ name, kind: 'shop' }));
    const { prompt } = buildDistrictPrompt(spec, 0, { established: three });
    // Same number of new POIs, a little more room for the cells the known ones occupy.
    expect(prompt).toContain(
      `Include about ${base.pois} points of interest, new ones in addition to those already established above, spread`,
    );
    expect(prompt).toContain(
      `about ${base.cells + 3} listed cells and never more than ${base.cells + 8}`,
    );
    expect(prompt).toContain('in addition to the new points of interest');
  });

  it('adds the DM landmarks and brief for the district, and nothing when there are none', () => {
    const plain = buildDistrictPrompt(spec, 0).prompt;
    expect(plain).not.toContain('The DM wants these');
    expect(plain).not.toContain("In the DM's words");

    const withBrief = {
      ...spec,
      districts: spec.districts.map((d, i) =>
        i === 0 ? { ...d, landmarks: ['a leaning clock tower'], brief: '  Quiet by day.  ' } : d,
      ),
    };
    const { prompt } = buildDistrictPrompt(withBrief, 0);
    expect(prompt).toContain('The DM wants these in the district');
    expect(prompt).toContain('- a leaning clock tower');
    expect(prompt).toContain("In the DM's words: Quiet by day.");
    expect(prompt).not.toMatch(/\{\{|\}\}/);
  });

  it('omits the section when nothing was established, and caps a long list', () => {
    expect(buildDistrictPrompt(spec, 0).prompt).not.toContain('Already established');
    const many = Array.from({ length: 20 }, (_, i) => ({ name: `Place ${i}`, kind: 'shop' }));
    const { prompt } = buildDistrictPrompt(spec, 0, { established: many });
    expect(prompt).toContain('Place 7');
    expect(prompt).not.toContain('Place 8');
  });

  it('works before the overview exists, and rejects a missing district', () => {
    expect(buildDistrictPrompt(spec, 0).prompt).toContain('no overview summary yet');
    expect(() => buildDistrictPrompt(spec, 99)).toThrow('no district 99');
  });
});

describe('output budget', () => {
  it('keeps replies small however big the city is, and leaves room for every POI', () => {
    for (const size of SIZES) {
      const { width, height } = DISTRICT_GRID[size];
      const d = budget.district(width, height);
      expect(d.cells).toBeLessThanOrEqual(28);
      expect(d.cells).toBeGreaterThan(d.pois);
      expect(d.pois).toBeLessThanOrEqual(10);

      const o = budget.overview(SIZE_CONFIG[size].districts[1], 10, 2);
      expect(o.cells).toBeLessThanOrEqual(32);
      expect(o.cells).toBeGreaterThan(o.pois);
    }
  });

  it('scales the overview with the number of districts, not the size of the grid', () => {
    expect(budget.overview(2, 3, 0).cells).toBeLessThan(budget.overview(6, 3, 0).cells);
    const hamlet = rollCitySpec({ size: 'hamlet' }, 1);
    const metropolis = rollCitySpec({ size: 'metropolis' }, 1);
    const cells = (p: string) => Number(p.match(/about (\d+) listed cells/)![1]);
    expect(cells(buildCityOverviewPrompt(metropolis).prompt)).toBeLessThanOrEqual(32);
    expect(cells(buildCityOverviewPrompt(hamlet).prompt)).toBeGreaterThanOrEqual(8);
  });

  it('states the cap, the label limit and the neighbour rule in both prompts', () => {
    const spec2 = rollCitySpec({ size: 'town' }, 2);
    for (const p of [buildCityOverviewPrompt(spec2).prompt, buildDistrictPrompt(spec2, 0).prompt]) {
      expect(p).toMatch(/never more than \d+/);
      expect(p).toContain(`${LABEL_MAX} characters or fewer`);
      expect(p).toContain(ADJACENCY.trim());
    }
  });

  it('includes the shared style guide in both prompts, before the output section', () => {
    const spec2 = rollCitySpec({ size: 'town' }, 2);
    for (const p of [buildCityOverviewPrompt(spec2).prompt, buildDistrictPrompt(spec2, 0).prompt]) {
      expect(p).toContain('## How to write descriptions');
      expect(p.indexOf('## How to write descriptions')).toBeLessThan(p.indexOf('## Output'));
    }
  });

  it('describes the district density to the model', () => {
    const spec3 = rollCitySpec({ districts: [{ density: 'packed' }], exactDistricts: true }, 3);
    expect(buildDistrictPrompt(spec3, 0).prompt).toContain('wall-to-wall buildings');
  });
});

describe('ADJACENCY', () => {
  /** Reads the `(c±n, r±n)` lists out of the prompt text, for a cell, and applies them. */
  function neighboursFromText(col: number, row: number): string[] {
    const sentence = ADJACENCY.split(row % 2 === 0 ? 'even row' : 'odd row')[1]!.split('. ')[0]!;
    const out: string[] = [];
    for (const m of sentence.matchAll(/\(c([+-]\d)?, r([+-]\d)?\)/g)) {
      out.push(`${col + Number(m[1] ?? 0)},${row + Number(m[2] ?? 0)}`);
    }
    return out.sort();
  }

  it('matches the hex math the app uses, for even and odd rows', () => {
    for (const [col, row] of [
      [4, 4],
      [4, 5],
      [7, 2],
      [7, 3],
    ] as const) {
      const real = axialNeighbors(offsetToAxial(col, row))
        .map(axialToOffset)
        .map((c) => `${c.col},${c.row}`)
        .sort();
      expect(neighboursFromText(col, row)).toEqual(real);
    }
  });
});

describe('spec storage columns', () => {
  it('exist after migrating', async () => {
    const db = await openDb(':memory:');
    const cols = async (table: string) =>
      (await db.$client.execute(`PRAGMA table_info(${table})`)).rows.map((r) => r.name);
    expect(await cols('maps')).toContain('spec');
    expect(await cols('generation_jobs')).toEqual(
      expect.arrayContaining(['parent_job_id', 'prompt_version']),
    );
  });
});
