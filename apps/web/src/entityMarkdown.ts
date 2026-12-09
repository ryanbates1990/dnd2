import type { DistrictDto, HexDto, MapDto } from '@dnd/shared';

/**
 * What the left sidebar shows: one markdown document per entity. Pure functions, so what a
 * player may see is easy to test. DM-only text (secrets, DM notes, map summaries, district
 * summaries) is only ever added when `playerView` is false.
 */

/** Escapes characters that would turn a name into markup. Body text is left alone: it is prose. */
export const esc = (text: string) => text.replace(/[\\`*_[\]<>#]/g, (c) => `\\${c}`);

const words = (id: string) => id.replaceAll('_', ' ');
const join = (parts: (string | false | null | undefined)[]) =>
  parts.filter((p): p is string => typeof p === 'string' && p !== '').join('\n\n');

export interface ViewOptions {
  playerView: boolean;
}

/** A hex: its point of interest if it has one, otherwise its label and terrain. */
export function hexMarkdown(hex: HexDto, { playerView }: ViewOptions): string {
  const title = hex.poi?.name ?? hex.label ?? `Hex (${hex.q}, ${hex.r})`;
  const meta = [
    words(hex.poi?.kind ?? hex.terrain),
    hex.poi && hex.label && hex.label !== hex.poi.name ? esc(hex.label) : null,
    hex.district ? `${esc(hex.district)} district` : null,
    !playerView && !hex.revealed ? 'hidden' : null,
  ].filter(Boolean);

  const description = hex.poi?.description.trim();
  const notes = hex.notes.trim();
  return join([
    `## ${esc(title)}`,
    `*${meta.join(' · ')}*`,
    description,
    notes && notes !== description ? notes : null,
    !playerView && hex.poi?.secret ? `> 🔒 **Secret.** ${hex.poi.secret}` : null,
    !playerView && hex.dmNotes.trim() ? `**DM notes**\n\n${hex.dmNotes.trim()}` : null,
  ]);
}

const STATUS = {
  generated: 'generated',
  pending: 'queued, waiting for a result',
  not_generated: 'not generated yet',
} as const;

/** A district of a generated city. Its summary comes from the DM-facing overview. */
export function districtMarkdown(d: DistrictDto): string {
  return join([
    `## ${esc(d.name)}`,
    `*${words(d.character)} district · ${d.affluence} · ${d.density} buildings*`,
    d.summary,
    `**Status:** ${STATUS[d.status]}`,
  ]);
}

/** The map being viewed, for when no hex is selected. */
export function mapMarkdown(map: MapDto, { playerView }: ViewOptions): string {
  return join([
    `# ${esc(map.name)}`,
    `*${words(map.kind)} map*`,
    !playerView && map.summary.trim() ? map.summary.trim() : null,
  ]);
}
