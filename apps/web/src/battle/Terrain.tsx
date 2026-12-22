import { memo, type ReactNode } from 'react';
import type { Board, Square } from './contract.ts';

/** Map units along one square. */
export const CELL = 50;

interface Palette {
  ground: string;
  slow: string;
  slowEdge: string;
  water: string;
  waterEdge: string;
  ripple: string;
  high: readonly [string, string];
  rim: string;
  leaf: readonly [string, string, string];
  /** Wild ground has logs and trees, the rest crates and pillars. */
  wild?: true;
  planks?: true;
}

const STONE = { high: ['#77736a', '#98938a'], rim: '#c9c3b4', leaf: ['#1d2f1c', '#2a4325', '#3a5a30'] } as const;
const WATER = { water: '#27454d', waterEdge: '#8b9a78', ripple: '#8fb9bd' } as const;

const PALETTES: Readonly<Record<string, Palette>> = {
  grass: { ...STONE, ...WATER, ground: '#46512f', slow: '#4a3724', slowEdge: '#2f2317', wild: true },
  swamp: { ...STONE, ...WATER, ground: '#3c452e', slow: '#3d3322', slowEdge: '#241d13', water: '#2b3f38', wild: true },
  sand: { ...STONE, ...WATER, ground: '#83734f', slow: '#6a5b3e', slowEdge: '#4f432c', water: '#2a5560', waterEdge: '#d8cfae', high: ['#8d8064', '#a89a7c'] },
  snow: { ...STONE, ...WATER, ground: '#8d979f', slow: '#b9c3ca', slowEdge: '#dfe6ea', water: '#2a3b4a', waterEdge: '#e6eef2', high: ['#6d757d', '#858e96'], rim: '#f0f5f7', leaf: ['#1f3330', '#3c5650', '#c5d2d3'], wild: true },
  stone: { ...STONE, ...WATER, ground: '#4a4744', slow: '#3b3733', slowEdge: '#282522', water: '#223a43', waterEdge: '#6c665d' },
  wood: { ...STONE, ...WATER, ground: '#59432c', slow: '#6d2f2c', slowEdge: '#4a1f1d', high: ['#75593b', '#8d6d49'], rim: '#c8a877', planks: true },
  city: { ...STONE, ...WATER, ground: '#57534c', slow: '#4a4035', slowEdge: '#322b23' },
  lava: { ...STONE, ground: '#3b3230', slow: '#4b3a34', slowEdge: '#2a1f1b', water: '#c2481a', waterEdge: '#f3a43b', ripple: '#ffd27a', high: ['#564b47', '#6c5f5a'] },
  deep: { ...STONE, ...WATER, ground: '#2c5558', slow: '#23474a', slowEdge: '#17322f', water: '#10272f', high: ['#4a6664', '#5e7d79'], rim: '#9cc0b4', leaf: ['#12312b', '#1c4a3c', '#2f6b4e'], wild: true },
  sea: { ...STONE, ...WATER, ground: '#54442f', slow: '#33565c', slowEdge: '#264347', water: '#1d3f4c', planks: true },
};

const key = (x: number, y: number): string => `${x},${y}`;

/** A number in [0, 1) that is always the same for the same place, so the ground does not flicker between renders. */
function noise(x: number, y: number, salt = 0): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

/** The outline of a set of squares as an SVG path, its corners rounded by `radius` squares. */
export function outline(squares: readonly Square[], radius: number): string {
  const inside = new Set(squares.map(({ x, y }) => key(x, y)));
  const edges = new Map<string, Square[]>();
  const add = (from: Square, to: Square) => edges.set(key(from.x, from.y), [...(edges.get(key(from.x, from.y)) ?? []), to]);
  for (const { x, y } of squares) {
    if (!inside.has(key(x, y - 1))) add({ x, y }, { x: x + 1, y });
    if (!inside.has(key(x + 1, y))) add({ x: x + 1, y }, { x: x + 1, y: y + 1 });
    if (!inside.has(key(x, y + 1))) add({ x: x + 1, y: y + 1 }, { x, y: y + 1 });
    if (!inside.has(key(x - 1, y))) add({ x, y: y + 1 }, { x, y });
  }
  let path = '';
  for (;;) {
    const first = edges.keys().next();
    if (first.done) return path;
    const [startX, startY] = first.value.split(',').map(Number) as [number, number];
    const loop: Square[] = [];
    let here: Square = { x: startX, y: startY };
    do {
      loop.push(here);
      const ways = edges.get(key(here.x, here.y))!;
      const next = ways.pop()!;
      if (ways.length === 0) edges.delete(key(here.x, here.y));
      here = next;
    } while (here.x !== startX || here.y !== startY);
    const at = (index: number): Square => loop[(index + loop.length) % loop.length]!;
    const turns = loop.filter((point, index) => {
      const before = at(index - 1);
      const after = at(index + 1);
      return (point.x - before.x) * (after.y - point.y) !== (point.y - before.y) * (after.x - point.x);
    });
    turns.forEach((point, index) => {
      const near = (other: Square): string => {
        const length = Math.hypot(other.x - point.x, other.y - point.y);
        const part = Math.min(radius, length / 2) / length;
        return `${((point.x + (other.x - point.x) * part) * CELL).toFixed(1)} ${((point.y + (other.y - point.y) * part) * CELL).toFixed(1)}`;
      };
      const before = turns[(index - 1 + turns.length) % turns.length]!;
      const after = turns[(index + 1) % turns.length]!;
      path += `${index === 0 ? 'M' : 'L'}${near(before)}Q${point.x * CELL} ${point.y * CELL} ${near(after)}`;
    });
    path += 'Z';
  }
}

function Tree({ x, y, leaf }: Square & { leaf: Palette['leaf'] }) {
  const cx = (x + 0.5) * CELL;
  const cy = (y + 0.5) * CELL;
  const radius = CELL * 0.6 * (0.9 + noise(x, y) * 0.25);
  return (
    <g>
      <ellipse cx={cx + 8} cy={cy + 11} rx={radius} ry={radius * 0.95} className="map-shade" />
      {leaf.map((fill, layer) => {
        const size = radius * [1, 0.8, 0.52][layer]!;
        const mx = cx - layer * 2;
        const my = cy - layer * 2.5;
        return (
          <g key={layer} fill={fill}>
            <circle cx={mx} cy={my} r={size * 0.7} />
            {Array.from({ length: 9 }, (_, leafIndex) => {
              const angle = (leafIndex * 2 * Math.PI) / 9 + layer;
              return <circle key={leafIndex} cx={mx + Math.cos(angle) * size * 0.62} cy={my + Math.sin(angle) * size * 0.62} r={size * (0.38 + noise(x + leafIndex, y, layer) * 0.1)} />;
            })}
          </g>
        );
      })}
    </g>
  );
}

/** Low obstacles that touch in a straight line are one thing: a log, a row of crates, a table. */
function runs(squares: readonly Square[]): Array<Square & { w: number; h: number }> {
  const left = new Set(squares.map(({ x, y }) => key(x, y)));
  const found: Array<Square & { w: number; h: number }> = [];
  for (const { x, y } of squares) {
    if (!left.has(key(x, y))) continue;
    let w = 1;
    let h = 1;
    while (left.has(key(x + w, y))) w++;
    if (w === 1) while (left.has(key(x, y + h))) h++;
    for (let i = 0; i < Math.max(w, h); i++) left.delete(key(x + (w > 1 ? i : 0), y + (h > 1 ? i : 0)));
    found.push({ x, y, w, h });
  }
  return found;
}

function Obstacle({ x, y, w, h, log }: Square & { w: number; h: number; log: boolean }) {
  const [left, top] = [x * CELL, y * CELL];
  if (log && w !== h) {
    const upright = h > w;
    const length = Math.max(w, h) * CELL - 6;
    return (
      <g transform={`translate(${left + (upright ? CELL / 2 : 3)} ${top + (upright ? 3 : CELL / 2)})${upright ? ' rotate(90)' : ''}`}>
        <rect x="3" y="-9" width={length} height="28" rx="13" className="map-shade" />
        <rect x="0" y="-14" width={length} height="28" rx="13" fill="#6b4c2e" />
        <path d={`M16 -5H${length - 14}M22 6H${length - 24}`} stroke="#3d2a18" strokeWidth="2.5" />
        <ellipse cx="9" cy="0" rx="8" ry="11" fill="#a5814f" stroke="#3d2a18" strokeWidth="2" />
      </g>
    );
  }
  return (
    <g>
      {Array.from({ length: Math.max(w, h) }, (_, index) => {
        const cx = left + (w > 1 ? index * CELL : 0) + CELL / 2;
        const cy = top + (h > 1 ? index * CELL : 0) + CELL / 2;
        return log ? (
          <g key={index}>
            <ellipse cx={cx + 3} cy={cy + 6} rx="20" ry="16" className="map-shade" />
            <path d={`M${cx - 19} ${cy + 6}l6 -16l15 -6l14 8l4 13l-11 10l-18 1Z`} fill="#6f6c63" stroke="#35332e" strokeWidth="2" />
            <path d={`M${cx - 12} ${cy - 8}l14 5l13 -4`} stroke="#a09b8d" strokeWidth="2" fill="none" />
          </g>
        ) : (
          <g key={index} transform={`rotate(${(noise(x + index, y) * 12 - 6).toFixed(1)} ${cx} ${cy})`}>
            <rect x={cx - 16} y={cy - 13} width="38" height="36" rx="3" className="map-shade" />
            <rect x={cx - 19} y={cy - 19} width="38" height="38" rx="3" fill="#7a5a36" stroke="#3a2917" strokeWidth="2.5" />
            <path d={`M${cx - 18} ${cy - 7}h36M${cx - 18} ${cy + 6}h36M${cx - 16} ${cy + 16}L${cx + 16} ${cy - 16}`} stroke="#3a2917" strokeWidth="2" opacity=".7" />
          </g>
        );
      })}
    </g>
  );
}

/** Everything on the map that does not move. */
export const Terrain = memo(function Terrain({ board }: { board: Board }) {
  const palette = PALETTES[board.theme] ?? PALETTES['grass']!;
  const width = board.width * CELL;
  const height = board.height * CELL;
  const squares: Array<Square & { ground: string; level: number }> = board.ground.flatMap((row, y) =>
    [...row].map((ground, x) => ({ x, y, ground, level: Number(board.height5[y]?.[x] ?? 0) })),
  );
  const levelAt = (x: number, y: number): number => Number(board.height5[y]?.[x] ?? 0);
  const groundAt = (x: number, y: number): string => board.ground[y]?.[x] ?? '';
  const kind = (letter: string) => squares.filter(({ ground }) => ground === letter);
  const slopes = kind('/');
  /** Parts of the map with a floor of their own are painted one after the other. */
  const floors = [...new Set(board.regions.map((region) => region.theme ?? board.theme))].map((theme) => {
    const regions = board.regions.filter((region) => (region.theme ?? board.theme) === theme);
    const mine = ({ x, y }: Square) => regions.some((region) => x >= region.x && x < region.x + region.w && y >= region.y && y < region.y + region.h);
    return { theme, regions, palette: PALETTES[theme] ?? palette, mine, slow: outline(kind('~').filter(mine), 0.5), water: outline(kind('w').filter(mine), 0.5) };
  });
  const chasm = outline(kind('v'), 0.5);
  const walls = outline(kind('#'), 0.08);
  const heights = [...new Set(squares.filter(({ ground }) => ground !== '/').map(({ level }) => level))].filter((level) => level > 0).sort((a, b) => a - b);

  /** Short strokes down the side of a terrace, where nobody can walk up. */
  const cliffs = (level: number, raised: readonly Square[]): string =>
    raised
      .flatMap(({ x, y }) =>
        ([[0, 1], [-1, 0], [0, -1], [1, 0]] as const).flatMap(([dx, dy]) => {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx >= board.width || ny >= board.height || levelAt(nx, ny) >= level || groundAt(nx, ny) === '/') return [];
          return Array.from({ length: 6 }, (_, index) => {
            const along = ((index + 0.5) / 6) * CELL;
            const long = 9 + noise(x + index, y, dx + dy * 2) * 8;
            return dy !== 0
              ? `M${(x * CELL + along).toFixed(0)} ${(y + (dy > 0 ? 1 : 0)) * CELL}v${(dy * long).toFixed(1)}`
              : `M${(x + (dx > 0 ? 1 : 0)) * CELL} ${(y * CELL + along).toFixed(0)}h${(dx * long).toFixed(1)}`;
          });
        }),
      )
      .join('');

  /** Steps across a slope, drawn along the line that has one height. */
  const treads: ReactNode[] = slopes.map(({ x, y }) => {
    const climbs = (nx: number, ny: number) => groundAt(nx, ny) !== '/' && levelAt(nx, ny) > levelAt(x, y);
    const across = climbs(x - 1, y) || climbs(x + 1, y);
    const floor = floors.find(({ mine }) => mine({ x, y }))?.palette ?? palette;
    return (
      <g key={key(x, y)}>
        <rect x={x * CELL} y={y * CELL} width={CELL} height={CELL} fill={floor.high[0]} />
        <path
          d={Array.from({ length: 4 }, (_, index) => {
            const offset = 6 + index * 12.5;
            return across ? `M${x * CELL + offset} ${y * CELL}v${CELL}` : `M${x * CELL} ${y * CELL + offset}h${CELL}`;
          }).join('')}
          stroke={floor.rim}
          strokeWidth="2.5"
          opacity=".6"
        />
      </g>
    );
  });

  return (
    <g className="map-terrain" aria-hidden="true">
      <defs>
        <filter id="map-wobble" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency=".022" numOctaves="3" seed="3" />
          <feDisplacementMap in="SourceGraphic" scale="16" />
        </filter>
        <filter id="map-soft" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <filter id="map-dark" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="5" seed="8" />
          <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .9 .9 0 0 -.62" />
        </filter>
        <filter id="map-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="5" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 .95  0 0 0 0 .8  0 .7 0 0 -.33" />
        </filter>
      </defs>
      <rect width={width} height={height} fill={palette.ground} />
      {floors.map(({ theme, regions, palette: floor }) =>
        regions.map((region) => (
          <g key={region.id}>
            {theme !== board.theme && <rect x={region.x * CELL} y={region.y * CELL} width={region.w * CELL} height={region.h * CELL} fill={floor.ground} />}
            {floor.planks && (
              <path
                d={Array.from({ length: region.h * 2 }, (_, index) => `M${region.x * CELL} ${(region.y + index / 2) * CELL}h${region.w * CELL}`).join('')}
                stroke="#000"
                strokeWidth="2"
                opacity=".28"
              />
            )}
          </g>
        )),
      )}
      {floors.map(({ theme, palette: floor, slow, water, mine }) => (
        <g key={theme}>
          {slow && (
            <g filter="url(#map-wobble)">
              <path d={slow} fill={floor.slow} stroke={floor.slowEdge} strokeWidth="5" strokeOpacity=".7" />
            </g>
          )}
          {kind('~').filter(mine).map(({ x, y }) => (
            <g key={key(x, y)}>
              <ellipse cx={(x + 0.2 + noise(x, y) * 0.6) * CELL} cy={(y + 0.2 + noise(x, y, 1) * 0.6) * CELL} rx={5 + noise(x, y, 2) * 7} ry="4" fill={floor.slowEdge} opacity=".7" />
              <ellipse cx={(x + 0.2 + noise(x, y, 3) * 0.6) * CELL} cy={(y + 0.2 + noise(x, y, 4) * 0.6) * CELL} rx={4 + noise(x, y, 5) * 6} ry="3" fill={floor.slowEdge} opacity=".7" />
            </g>
          ))}
          {water && (
            <g filter="url(#map-wobble)">
              <path d={water} fill={floor.water} stroke={floor.waterEdge} strokeWidth="5" strokeOpacity=".55" />
            </g>
          )}
          <path
            d={kind('w').filter(mine).map(({ x, y }) => `M${((x + noise(x, y) * 0.4) * CELL).toFixed(0)} ${((y + 0.2 + noise(x, y, 1) * 0.6) * CELL).toFixed(0)}q9 -5 18 0t18 0`).join('')}
            stroke={floor.ripple}
            strokeWidth="1.6"
            fill="none"
            opacity=".45"
          />
        </g>
      ))}
      {chasm && (
        <g filter="url(#map-wobble)">
          <path d={chasm} fill="#0b090d" stroke={palette.rim} strokeWidth="5" strokeOpacity=".6" />
          <path d={chasm} fill="none" stroke="#000" strokeWidth="22" strokeOpacity=".35" />
        </g>
      )}
      {heights.flatMap((level, index) =>
        floors.map(({ theme, palette: floor, mine }) => {
          const raised = squares.filter((square) => square.level >= level && square.ground !== '/' && mine(square));
          const shape = outline(raised, 0.32);
          return shape && (
            <g key={`${level}-${theme}`}>
              <path d={shape} transform="translate(-8 14)" fill="#000" opacity=".55" filter="url(#map-soft)" />
              <path d={shape} fill={floor.high[Math.min(index, 1)]} />
              <path d={cliffs(level, raised)} stroke="#14110d" strokeWidth="3" strokeLinecap="round" opacity=".75" />
              <path d={shape} fill="none" stroke={floor.rim} strokeWidth="3.5" />
            </g>
          );
        }),
      )}
      {treads}
      <rect width={width} height={height} filter="url(#map-dark)" opacity=".5" />
      <rect width={width} height={height} filter="url(#map-grain)" opacity=".25" />
      <path
        d={Array.from({ length: board.width + 1 }, (_, x) => `M${x * CELL} 0V${height}`).join('') + Array.from({ length: board.height + 1 }, (_, y) => `M0 ${y * CELL}H${width}`).join('')}
        stroke="#000"
        opacity=".3"
      />
      {walls && (
        <g>
          <path d={walls} transform="translate(5 9)" fill="#000" opacity=".5" filter="url(#map-soft)" />
          <path d={walls} fill="#2a2725" stroke="#8b8478" strokeWidth="3" />
        </g>
      )}
      {kind('#').map(({ x, y }) => (
        <rect key={key(x, y)} x={x * CELL + 7} y={y * CELL + 7} width={CELL - 14} height={CELL - 14} rx="3" fill="#3f3b37" opacity={0.6 + noise(x, y) * 0.4} />
      ))}
      {runs(kind('o')).map((run) => (
        <Obstacle key={key(run.x, run.y)} {...run} log={floors.find(({ mine }) => mine(run))?.palette.wild === true} />
      ))}
      {kind('T').map(({ x, y }) => (
        <Tree key={key(x, y)} x={x} y={y} leaf={(floors.find(({ mine }) => mine({ x, y }))?.palette ?? palette).leaf} />
      ))}
    </g>
  );
});
