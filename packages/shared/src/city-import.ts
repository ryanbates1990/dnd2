import { z } from 'zod';
import { type Axial, offsetToAxial } from './hex';
import { GeneratedHexSchema } from './schemas';

/**
 * Output contracts for the two city generation passes. Unlike `CityImportSchema`, these use
 * offset coordinates (`col`, `row`, 0-based, top-left origin): they are far easier for a model
 * to get right than axial (q, r). `cellToAxial` converts at import time.
 */

/** A hex written by a model: everything in `GeneratedHexSchema` except axial coordinates. */
export const GeneratedCellSchema = GeneratedHexSchema.omit({ q: true, r: true }).extend({
  col: z.number().int().min(0),
  row: z.number().int().min(0),
});
export type GeneratedCell = z.infer<typeof GeneratedCellSchema>;

export const cellToAxial = (c: { col: number; row: number }): Axial => offsetToAxial(c.col, c.row);

const dims = {
  width: z.number().int().min(1).max(40),
  height: z.number().int().min(1).max(40),
};

type Cell = { col: number; row: number };

function checkCells(
  cells: readonly Cell[],
  width: number,
  height: number,
  ctx: z.RefinementCtx,
  path: string,
) {
  const seen = new Set<string>();
  cells.forEach((c, i) => {
    if (c.col >= width || c.row >= height) {
      ctx.addIssue({
        code: 'custom',
        path: [path, i],
        message: `Cell (${c.col},${c.row}) is outside the ${width}x${height} map`,
      });
    }
    const key = `${c.col},${c.row}`;
    if (seen.has(key)) {
      ctx.addIssue({ code: 'custom', path: [path, i], message: `Duplicate cell ${key}` });
    }
    seen.add(key);
  });
}

/** Pass 1: the city as a whole. Each district gets an anchor cell that drills into its map. */
export const CityOverviewImportSchema = z
  .object({
    name: z.string().min(1),
    summary: z.string().default(''),
    ...dims,
    hexes: z
      .array(
        GeneratedCellSchema.extend({
          /** Name of the district this cell belongs to. */
          district: z.string().optional(),
        }),
      )
      .min(1),
    districts: z
      .array(
        z.object({
          name: z.string().min(1),
          summary: z.string().default(''),
          /** The cell the player taps to enter this district. */
          anchor: z.object({ col: z.number().int().min(0), row: z.number().int().min(0) }),
        }),
      )
      .min(1),
  })
  .superRefine((city, ctx) => {
    checkCells(city.hexes, city.width, city.height, ctx, 'hexes');

    const names = new Set<string>();
    const anchors = new Set<string>();
    city.districts.forEach((d, i) => {
      if (names.has(d.name)) {
        ctx.addIssue({
          code: 'custom',
          path: ['districts', i, 'name'],
          message: `Duplicate district ${d.name}`,
        });
      }
      names.add(d.name);

      const key = `${d.anchor.col},${d.anchor.row}`;
      if (d.anchor.col >= city.width || d.anchor.row >= city.height) {
        ctx.addIssue({
          code: 'custom',
          path: ['districts', i, 'anchor'],
          message: `Anchor (${key}) is outside the map`,
        });
      }
      if (anchors.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['districts', i, 'anchor'],
          message: `Two districts share anchor ${key}`,
        });
      }
      anchors.add(key);
    });

    city.hexes.forEach((h, i) => {
      if (h.district !== undefined && !names.has(h.district)) {
        ctx.addIssue({
          code: 'custom',
          path: ['hexes', i, 'district'],
          message: `Unknown district ${h.district}`,
        });
      }
    });
  });
export type CityOverviewImport = z.infer<typeof CityOverviewImportSchema>;

/** Pass 2: the interior of one district. Its name comes from the overview, not the model. */
export const DistrictImportSchema = z
  .object({
    summary: z.string().default(''),
    ...dims,
    hexes: z.array(GeneratedCellSchema).min(1),
  })
  .superRefine((d, ctx) => checkCells(d.hexes, d.width, d.height, ctx, 'hexes'));
export type DistrictImport = z.infer<typeof DistrictImportSchema>;
