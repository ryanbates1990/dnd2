import { describe, expect, it } from 'vitest';
import { districtMarkdown, esc, hexMarkdown, mapMarkdown } from './entityMarkdown';
import { makeDistrict, makeHex, makeMap } from './test/fixtures';

const poiHex = makeHex({
  q: 2,
  r: 3,
  label: 'Fish Square',
  terrain: 'plaza',
  district: 'The Docks',
  revealed: false,
  notes: 'Bells ring on the hour.',
  dmNotes: 'Party arrives here first.',
  poi: {
    kind: 'guild',
    name: 'Auction Hall',
    description: 'Where the catch is bid on.',
    secret: 'The guild fixes prices.',
  },
});

describe('hexMarkdown', () => {
  it('shows the point of interest as the title, with kind, label, district and description', () => {
    const md = hexMarkdown(poiHex, { playerView: true });
    expect(md).toContain('## Auction Hall');
    expect(md).toContain('*guild · Fish Square · The Docks district*');
    expect(md).toContain('Where the catch is bid on.');
    expect(md).toContain('Bells ring on the hour.');
  });

  it('gives the DM the secret, DM notes and fog state', () => {
    const md = hexMarkdown(poiHex, { playerView: false });
    expect(md).toContain('> 🔒 **Secret.** The guild fixes prices.');
    expect(md).toContain('**DM notes**\n\nParty arrives here first.');
    expect(md).toContain('hidden');
  });

  it('never gives a player the secret, DM notes or fog state', () => {
    const md = hexMarkdown(poiHex, { playerView: true });
    expect(md).not.toContain('fixes prices');
    expect(md).not.toContain('Party arrives');
    expect(md).not.toContain('hidden');
    expect(md).not.toContain('🔒');
  });

  it('falls back to the label, then to coordinates, for a hex without a point of interest', () => {
    expect(
      hexMarkdown(makeHex({ label: 'Old Well', terrain: 'park' }), { playerView: true }),
    ).toMatch(/^## Old Well\n\n\*park\*/);
    expect(hexMarkdown(makeHex({ q: 4, r: 1 }), { playerView: true })).toContain('## Hex (4, 1)');
  });

  it('does not repeat notes that equal the description, and escapes markup in names', () => {
    const md = hexMarkdown(
      makeHex({
        label: 'x',
        notes: 'Same.',
        poi: { kind: 'shop', name: '*Star* [Shop]', description: 'Same.' },
      }),
      { playerView: true },
    );
    expect(md.match(/Same\./g)).toHaveLength(1);
    expect(md).toContain('## \\*Star\\* \\[Shop\\]');
  });
});

describe('districtMarkdown', () => {
  it('summarises the district and says where it stands', () => {
    expect(districtMarkdown(makeDistrict({ status: 'pending' }))).toBe(
      [
        '## The Docks',
        '*harbor district · poor · dense buildings*',
        'Nets and noise.',
        '**Status:** queued, waiting for a result',
      ].join('\n\n'),
    );
    expect(districtMarkdown(makeDistrict({ status: 'generated' }))).toContain(
      '**Status:** generated',
    );
  });
});

describe('mapMarkdown', () => {
  it('shows the summary to the DM only', () => {
    const map = makeMap({ name: 'Hollowford', kind: 'city', summary: 'Ferry guild town.' });
    expect(mapMarkdown(map, { playerView: false })).toBe(
      '# Hollowford\n\n*city map*\n\nFerry guild town.',
    );
    expect(mapMarkdown(map, { playerView: true })).toBe('# Hollowford\n\n*city map*');
  });
});

describe('esc', () => {
  it('escapes the characters that would become markup', () => {
    expect(esc('a_b *c* `d` [e] <f> #g \\h')).toBe(
      'a\\_b \\*c\\* \\`d\\` \\[e\\] \\<f\\> \\#g \\\\h',
    );
  });
});
