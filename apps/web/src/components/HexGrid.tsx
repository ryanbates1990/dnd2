import { axialToPixel, hexCorners, type HexDto, type Terrain } from '@dnd/shared';

const SIZE = 36;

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

interface Props {
  hexes: HexDto[];
  selectedId: number | null;
  playerView: boolean;
  onSelect: (id: number) => void;
  onEnter: (hex: HexDto) => void;
}

export function HexGrid({ hexes, selectedId, playerView, onSelect, onEnter }: Props) {
  const cells = hexes.map((h) => ({ h, c: axialToPixel(h, SIZE) }));
  const pad = SIZE * 1.2;
  const minX = Math.min(...cells.map((x) => x.c.x)) - pad;
  const maxX = Math.max(...cells.map((x) => x.c.x)) + pad;
  const minY = Math.min(...cells.map((x) => x.c.y)) - pad;
  const maxY = Math.max(...cells.map((x) => x.c.y)) + pad;

  return (
    <svg
      className="hexgrid"
      viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`}
      role="img"
      aria-label="Hex map"
    >
      {cells.map(({ h, c }) => {
        const fogged = !h.revealed;
        const hidden = fogged && playerView;
        const points = hexCorners(c, SIZE - 1)
          .map((p) => `${p.x},${p.y}`)
          .join(' ');
        const fill = hidden ? '#15151b' : fogged ? '#3a3a46' : TERRAIN_COLORS[h.terrain];
        return (
          <g
            key={h.id}
            className={`hex${h.id === selectedId ? ' selected' : ''}`}
            onClick={() => !hidden && onSelect(h.id)}
            onDoubleClick={() => !hidden && h.childMapId != null && onEnter(h)}
            style={{ cursor: hidden ? 'default' : 'pointer' }}
          >
            <polygon points={points} fill={fill} opacity={fogged && !hidden ? 0.85 : 1} />
            {!hidden && h.poi && (
              <text x={c.x} y={c.y + 6} textAnchor="middle" fontSize={18}>
                {POI_ICON[h.poi.kind] ?? '•'}
              </text>
            )}
            {!hidden && h.childMapId != null && (
              <circle cx={c.x + SIZE * 0.5} cy={c.y - SIZE * 0.45} r={5} className="enter-dot" />
            )}
            {!hidden && h.label && (
              <text
                x={c.x}
                y={c.y + SIZE * 0.8}
                textAnchor="middle"
                fontSize={9}
                className={`hex-label${fogged ? ' fogged' : ''}`}
              >
                {h.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
