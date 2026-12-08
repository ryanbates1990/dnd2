import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CityOverviewImportSchema,
  DISTRICT_GRID,
  DistrictImportSchema,
  SIZE_CONFIG,
  rollCitySpec,
} from '@dnd/shared';
import { openDb } from './db/db';
import { PROMPTS, buildCityOverviewPrompt, buildDistrictPrompt } from './prompts';

const spec = rollCitySpec(
  { name: 'Saltmere', size: 'city', archetype: 'port_city', climate: 'coastal' },
  21,
);
const example = (file: string) =>
  JSON.parse(readFileSync(new URL(`../prompts/examples/${file}`, import.meta.url), 'utf8'));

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
      version: 'city-overview@1',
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
    expect(built).toMatchObject({ kind: 'district', version: 'district@1', ...DISTRICT_GRID.city });
    expect(built.prompt).toContain(`**${target.name}** (${target.character} district)`);
    expect(built.prompt).toContain('Salt-stained lanes by the water.');
    expect(built.prompt).toContain(`${other.name}`);
    expect(built.prompt).toContain('Fine townhouses.');
    // The target is the subject, not a "do not map" neighbour.
    expect(built.prompt.split('do not map them')[1]).not.toContain(`**${target.name}**`);
  });

  it('works before the overview exists, and rejects a missing district', () => {
    expect(buildDistrictPrompt(spec, 0).prompt).toContain('no overview summary yet');
    expect(() => buildDistrictPrompt(spec, 99)).toThrow('no district 99');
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
