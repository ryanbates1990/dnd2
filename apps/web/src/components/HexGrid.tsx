import { useMemo, useState } from 'react';
import {
  axialToPixel,
  centroid,
  groupBy,
  groupColor,
  groupKey,
  hexCorners,
  isLeafKind,
  type HexDto,
  type MapKind,
  type Terrain,
} from '@dnd/shared';

const DEFAULT_SIZE = 36;

export const TERRAIN_COLORS: Record<Terrain, string> = {
  plains: '#a8c66c',
  forest: '#4f8a4b',
  hills: '#b9a36a',
  mountains: '#8a8a94',
  water: '#4b8bc2',
  swamp: '#6b7d52',
  desert: '#e0c47a',
  road: '#b59b7a',
  street: '#9a948a',
  plaza: '#d8cfb8',
  building: '#a0674b',
  wall: '#5d5d66',
  park: '#7fb069',
};

const POI_ICON: Record<string, string> = {
  shop: '🛒',
  tavern: '🍺',
  temple: '⛪',
  guild: '⚑',
  landmark: '★',
  residence: '⌂',
  dungeon: '☠',
  other: '•',
};

/** Splits a label into at most two lines that fit inside a hex, breaking at the best space. */
export function wrapLabel(label: string, maxLen = 11): string[] {
  const text = label.trim();
  if (text.length <= maxLen || !text.includes(' ')) return [text];
  let best = -1;
  for (let i = 0; i < text.length; i++) {
    if (
      text[i] === ' ' &&
      (best === -1 || Math.abs(i - text.length / 2) < Math.abs(best - text.length / 2))
    ) {
      best = i;
    }
  }
  return [text.slice(0, best), text.slice(best + 1)];
}

interface Props {
  hexes: HexDto[];
  selectedId: number | null;
  playerView: boolean;
  onSelect: (id: number) => void;
  onEnter: (hex: HexDto) => void;
  /** Which level this is. Only `district` maps are explored hex by hex; the rest are scale aids. */
  mapKind?: MapKind;
  /** Whether the DM sees fog of war. Player view always does. */
  showFog?: boolean;
  /** Circumradius of one hex in SVG units; the world map uses bigger hexes so labels fit. */
  hexSize?: number;
  /** Extra hexes picked (shift-click) to form a multi-hex footprint. */
  pickedIds?: number[];
  onTogglePick?: (id: number) => void;
}

export function HexGrid({
  hexes,
  selectedId,
  playerView,
  onSelect,
  onEnter,
  mapKind = 'district',
  showFog = true,
  hexSize,
  pickedIds = [],
  onTogglePick,
}: Props) {
  const size = hexSize ?? (mapKind === 'world' ? 48 : DEFAULT_SIZE);
  const leaf = isLeafKind(mapKind);
  const [hoverKey, setHoverKey] = useState<string | null>(null);

  const cells = useMemo(() => hexes.map((h) => ({ h, c: axialToPixel(h, size) })), [hexes, size]);
  // Region and city maps draw their footprints as coloured areas; world hexes stay terrain.
  const useGroups = mapKind === 'region' || mapKind === 'city';
  const groups = useMemo(
    () => (useGroups ? groupBy(hexes, mapKind) : new Map<string, HexDto[]>()),
    [hexes, mapKind, useGroups],
  );

  const pad = size * 1.2;
  const minX = Math.min(...cells.map((x) => x.c.x)) - pad;
  const maxX = Math.max(...cells.map((x) => x.c.x)) + pad;
  const minY = Math.min(...cells.map((x) => x.c.y)) - pad;
  const maxY = Math.max(...cells.map((x) => x.c.y)) + pad;

  const isHidden = (h: HexDto) => playerView && !h.revealed;

  /** The members of the footprint `h` belongs to, and the one that opens it (if generated). */
  const footprintOf = (h: HexDto) => {
    const key = useGroups ? groupKey(h, mapKind) : null;
    if (!key) return null;
    const members: HexDto[] = groups.get(key) ?? [h];
    return { members, entry: members.find((m) => m.childMapId != null) ?? null };
  };

  // A single click only selects (the sidebar shows it); a double click drills in. The two clicks
  // that precede a double click just select the same thing twice.
  const click = (h: HexDto, shift: boolean) => {
    if (isHidden(h)) return;
    if (leaf) return onSelect(h.id);
    const fp = footprintOf(h);
    if (shift && onTogglePick && !fp) return onTogglePick(h.id);
    // A footprint is selected as a whole, through the member that opens it.
    onSelect(fp ? (fp.entry ?? fp.members[0]!).id : h.id);
  };

  const doubleClick = (h: HexDto, shift: boolean) => {
    if (isHidden(h) || shift) return;
    const fp = footprintOf(h);
    if (fp) return fp.entry && onEnter(fp.entry);
    // Any world hex can be entered: an unexplored one gets a region on demand.
    if (mapKind === 'world' || h.childMapId != null) onEnter(h);
  };

  const groupLabels = [...groups.entries()]
    .filter(([, members]) => !members.every(isHidden))
    .map(([key, members]) => {
      const mid = axialToPixel(centroid(members), size);
      const name = key.startsWith('d:') ? key.slice(2) : (members[0]!.child?.name ?? key);
      return { key, mid, name };
    });

  return (
    <svg
      className="hexgrid"
      viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
      role="img"
      aria-label="Hex map"
    >
      {cells.map(({ h, c }) => {
        const fogged = !h.revealed && (playerView || showFog);
        const hidden = fogged && playerView;
        const key = useGroups ? groupKey(h, mapKind) : null;
        const hovered = key != null && key === hoverKey;
        const picked = pickedIds.includes(h.id);
        const points = hexCorners(c, key ? size : size - 1)
          .map((p) => `${p.x},${p.y}`)
          .join(' ');
        const base = key ? groupColor(key, hovered ? 58 : 42) : TERRAIN_COLORS[h.terrain];
        const fill = hidden ? '#15151b' : fogged ? '#3a3a46' : base;
        const showMarkers = !hidden && h.cities && h.cities.length > 0;
        return (
          <g
            key={h.id}
            className={`hex${h.id === selectedId ? ' selected' : ''}${hovered ? ' group-hover' : ''}${picked ? ' picked' : ''}`}
            onClick={(e) => click(h, e.shiftKey)}
            onDoubleClick={(e) => doubleClick(h, e.shiftKey)}
            onMouseEnter={() => setHoverKey(key)}
            onMouseLeave={() => setHoverKey(null)}
            style={{ cursor: hidden ? 'default' : 'pointer' }}
          >
            <polygon
              points={points}
              fill={fill}
              style={
                hovered && !fogged
                  ? { stroke: '#fff', strokeWidth: 2.5 }
                  : key && !fogged && h.id !== selectedId
                    ? { stroke: fill, strokeWidth: 1 }
                    : undefined
              }
              opacity={fogged && !hidden ? 0.85 : 1}
            />
            {!hidden && h.poi && (
              <text x={c.x} y={c.y + (h.label && !key ? -3 : 6)} textAnchor="middle" fontSize={18}>
                {POI_ICON[h.poi.kind] ?? '•'}
              </text>
            )}
            {leaf && !hidden && h.childMapId != null && (
              <circle cx={c.x + size * 0.5} cy={c.y - size * 0.45} r={5} className="enter-dot" />
            )}
            {showMarkers &&
              h.cities!.map((city) => (
                <g key={city.id} className="city-marker">
                  <circle
                    cx={c.x + city.dx * size * 0.45}
                    cy={c.y + city.dy * size * 0.4}
                    r={3.5}
                  />
                  <text
                    x={c.x + city.dx * size * 0.45}
                    y={c.y + city.dy * size * 0.4 + 11}
                    textAnchor="middle"
                    fontSize={8}
                  >
                    {city.name}
                  </text>
                </g>
              ))}
          </g>
        );
      })}
      {/* Labels sit in their own top layer so neighbouring hexes can't paint over them. */}
      {cells.map(({ h, c }) => {
        if (!h.label || (useGroups && groupKey(h, mapKind))) return null;
        const fogged = !h.revealed && (playerView || showFog);
        if (fogged && playerView) return null;
        const lines = wrapLabel(h.label);
        const fontSize = size * 0.28;
        const top = c.y + (h.poi ? size * 0.2 : -((lines.length - 1) * fontSize * 1.1) / 2 + 3);
        return (
          <text
            key={`label-${h.id}`}
            x={c.x}
            textAnchor="middle"
            fontSize={fontSize}
            className={`hex-label${fogged ? ' fogged' : ''}`}
          >
            {lines.map((line, i) => (
              <tspan key={i} x={c.x} y={top + i * fontSize * 1.1 + fontSize * 0.8}>
                {line}
              </tspan>
            ))}
          </text>
        );
      })}
      {groupLabels.map(({ key, mid, name }) => (
        <text
          key={key}
          x={mid.x}
          y={mid.y + 3}
          textAnchor="middle"
          fontSize={11}
          className="group-label"
        >
          {name}
        </text>
      ))}
    </svg>
  );
}
