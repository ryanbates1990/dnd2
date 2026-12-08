import type { HexDto, MapDetailDto } from '@dnd/shared';

/**
 * Which map entering `hex` should open. A city with a single district (a hamlet) skips the
 * district selection screen and goes straight to that district, once it has been generated.
 * Returns null when the hex has nothing to enter.
 */
export async function resolveEnterTarget(
  hex: HexDto,
  fetchMap: (id: number) => Promise<MapDetailDto>,
): Promise<number | null> {
  if (hex.childMapId == null) return null;
  if (hex.child?.kind === 'city' && hex.child.districtCount === 1) {
    const city = await fetchMap(hex.childMapId);
    const entry = city.hexes.find((h) => h.childMapId != null);
    if (entry?.childMapId != null) return entry.childMapId;
  }
  return hex.childMapId;
}
