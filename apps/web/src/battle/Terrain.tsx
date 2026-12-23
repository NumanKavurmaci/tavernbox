import { memo, useId, useMemo, type ReactNode } from 'react';
import type { Board, Square } from './contract.ts';
import { GroundTip } from './scenery/GroundTip.tsx';
import { RoughSquare } from './scenery/Rough.tsx';
import { ThingShape } from './scenery/Things.tsx';
import { groundAt, isPillar, levelAt, noise, themeAt, thingsOf } from './scenery/things.ts';

/** Map units along one square. */
export const CELL = 50;

interface Palette {
  ground: string;
  slow: string;
  slowEdge: string;
  water: string;
  /** Near the bank, where it is shallow. */
  shallow: string;
  waterEdge: string;
  ripple: string;
  high: readonly [string, string];
  rim: string;
  /** The wall of rock, brick or boards under a terrace. */
  cliff: string;
  /** The top of a wall, its front, and the joints in both. */
  wall: readonly [string, string, string];
  /** What the open floor is covered with. */
  cover: 'tufts' | 'flags' | 'planks' | 'cobbles' | 'specks' | 'dunes' | 'cracks';
}

const STONE = { high: ['#77736a', '#98938a'], rim: '#e0dac9', cliff: '#4d483f', wall: ['#45413c', '#837c70', '#24201c'], cover: 'flags' } as const;
const WATER = { water: '#1f4f66', shallow: '#3f8398', waterEdge: '#cfe3dc', ripple: '#c4e8ee' } as const;

const PALETTES: Readonly<Record<string, Palette>> = {
  grass: { ...STONE, ...WATER, ground: '#4d5c33', slow: '#54402a', slowEdge: '#2f2317', cover: 'tufts' },
  swamp: { ...STONE, ...WATER, ground: '#414c32', slow: '#3f3a25', slowEdge: '#241d13', water: '#274238', shallow: '#4a6a4f', waterEdge: '#a3b07a', cover: 'tufts' },
  sand: { ...STONE, ...WATER, ground: '#94825a', slow: '#a8925f', slowEdge: '#6a5b3e', waterEdge: '#f1e6c4', high: ['#a08f68', '#b9a77d'], cliff: '#6d5c3b', wall: ['#7c6a47', '#bba272', '#443720'], cover: 'dunes' },
  snow: { ...STONE, ...WATER, ground: '#97a3ad', slow: '#c6d2db', slowEdge: '#edf3f7', water: '#22465f', shallow: '#5b93ad', waterEdge: '#f7fbfd', high: ['#aeb9c2', '#c2ccd3'], rim: '#ffffff', cliff: '#4f5d69', wall: ['#5a6772', '#93a3b0', '#2c353d'], cover: 'specks' },
  stone: { ...STONE, ...WATER, ground: '#504c48', slow: '#443f3a', slowEdge: '#282522' },
  wood: { ...STONE, ...WATER, ground: '#664c31', slow: '#4b3724', slowEdge: '#2e2115', high: ['#836443', '#997850'], rim: '#e6c794', cliff: '#4a321c', wall: ['#4a3420', '#8a633a', '#20150b'], cover: 'planks' },
  city: { ...STONE, ...WATER, ground: '#5e5a53', slow: '#4a4540', slowEdge: '#322b23', cover: 'cobbles' },
  lava: { ...STONE, ground: '#3f3533', slow: '#2c2220', slowEdge: '#150e0c', water: '#d9521a', shallow: '#ffb23c', waterEdge: '#ffd98a', ripple: '#fff0b0', high: ['#5a4f4b', '#6c5f5a'], cliff: '#241c1a', wall: ['#332b29', '#5e504b', '#120d0c'], cover: 'cracks' },
  deep: { ...STONE, ...WATER, ground: '#2f5f63', slow: '#244f4d', slowEdge: '#17322f', water: '#0c2230', shallow: '#1d4757', waterEdge: '#7fb9b3', high: ['#4f7371', '#648682'], rim: '#bfe0d3', cliff: '#1f3f40', cover: 'dunes' },
  sea: { ...STONE, ...WATER, ground: '#664c31', slow: '#3a7684', slowEdge: '#285562', wall: ['#4a3420', '#8a633a', '#20150b'], cliff: '#4a321c', cover: 'planks' },
};

const key = (x: number, y: number): string => `${x},${y}`;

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

/** What an open floor is made of: quiet enough that nobody takes it for a thing. */
function Cover({ x, y, cover }: Square & { cover: Palette['cover'] }): ReactNode {
  const [left, top] = [x * CELL, y * CELL];
  const [a, b, c] = [noise(x, y, 21), noise(x, y, 22), noise(x, y, 23)];
  const spot = `${(left + 8 + a * 30).toFixed(0)} ${(top + 14 + b * 28).toFixed(0)}`;
  switch (cover) {
    case 'flags': {
      // Slabs of different sizes, each a little lighter or darker than the next.
      const cut = 18 + Math.floor(a * 14);
      return (
        <>
          <path d={`M${left} ${top}h${cut}v${CELL}h-${cut}Z`} fill={b > 0.5 ? '#fff' : '#000'} opacity={0.03 + b * 0.05} />
          <path d={`M${left} ${top}h${CELL}M${left + cut} ${top}v${CELL}M${left + (c > 0.5 ? cut : 0)} ${top + 26}h${c > 0.5 ? CELL - cut : cut}`} stroke="#000" strokeWidth="1.6" opacity=".3" fill="none" />
        </>
      );
    }
    case 'planks':
      return (
        <>
          <path d={`M${left} ${top}h${CELL}v25h-${CELL}Z`} fill={a > 0.5 ? '#fff' : '#000'} opacity={0.03 + a * 0.05} />
          <path d={`M${left} ${top}h${CELL}M${left} ${top + 25}h${CELL}${b > 0.6 ? `M${left + 25} ${top}v25` : ''}${c > 0.6 ? `M${left + 8} ${top + 25}v25` : ''}`} stroke="#1c1108" strokeWidth="2" opacity=".5" fill="none" />
        </>
      );
    case 'cobbles':
      return (
        <path
          d={[0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => `M${left + col * 17 + (row % 2 ? 9 : 1)} ${top + row * 17 + 13}q1-11 8-11t7 11`)).join('')}
          stroke="#1d1a16"
          strokeWidth="1.6"
          opacity=".32"
          fill="none"
        />
      );
    case 'tufts':
      return a > 0.45 ? <path d={`M${spot}q-1-6-5-9m5 9q0-7 1-11m-1 11q2-5 6-7`} stroke={c > 0.5 ? '#8fa55a' : '#2c381d'} strokeWidth="1.8" strokeLinecap="round" fill="none" opacity=".75" /> : null;
    case 'specks':
      return <path d={`M${spot}q7-5 14 0`} stroke={b > 0.4 ? '#fff' : '#71818e'} strokeWidth="2" strokeLinecap="round" fill="none" opacity=".45" />;
    case 'dunes':
      return a > 0.4 ? <path d={`M${left + b * 14} ${top + 12 + c * 26}q9-5 18 0t16 0`} stroke={b > 0.5 ? '#fff' : '#000'} strokeWidth="1.8" strokeLinecap="round" fill="none" opacity=".2" /> : null;
    case 'cracks':
      return a > 0.5 ? <path d={`M${spot}l7-6l3 5l8-4M${spot}l-5 8`} stroke="#120d0b" strokeWidth="2" strokeLinejoin="round" fill="none" opacity=".7" /> : null;
  }
}

/** The waves of deep water; crust and glow on lava, leaves on a bog. */
function Wave({ x, y, theme, ripple }: Square & { theme: string; ripple: string }) {
  const [a, b, c] = [noise(x, y, 31), noise(x, y, 32), noise(x, y, 33)];
  const place = `translate(${(x * CELL + a * 14).toFixed(0)} ${(y * CELL + 6 + b * 22).toFixed(0)})`;
  if (theme === 'lava') {
    return (
      <g transform={`${place} rotate(${(a * 90 - 45).toFixed(0)} 16 10) scale(${(0.6 + b * 0.8).toFixed(2)})`}>
        {c < 0.3 ? null : c > 0.55 ? <path d="M3 9L12 2L25 4L31 13L22 21L8 19Z" fill="#5a1d0d" stroke="#ffcf5e" strokeWidth="2.2" strokeLinejoin="round" /> : <circle cx="16" cy="10" r={3 + b * 4} fill="#ffe08a" stroke="#ff8a2e" strokeWidth="2.5" />}
      </g>
    );
  }
  if (theme === 'swamp' && c > 0.62) {
    return (
      <g transform={place} stroke="#15200f" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M14 10L25 5A12 9 0 1 0 26 14Z" fill="#7fa045" />
        {a > 0.6 && <circle cx="13" cy="8" r="4" fill="#f2c9dc" />}
      </g>
    );
  }
  return c > 0.25 && <path transform={place} d="M0 6q6-7 12 0t12 0t12 0" fill="none" stroke={ripple} strokeWidth="2.4" strokeLinecap="round" opacity={0.35 + a * 0.35} />;
}

/** One square of wall: the top, with the front below it where somebody could stand before it. */
function Wall({ x, y, wall, brick, fronted }: Square & { wall: Palette['wall']; brick: boolean; fronted: boolean }) {
  const [left, top] = [x * CELL, y * CELL];
  const [crown, face, joint] = wall;
  const long = fronted ? 26 : CELL;
  const shift = (x + y) % 2 ? 12 : 0;
  return (
    <>
      <rect x={left} y={top} width={CELL + 0.5} height={CELL + 0.5} fill={crown} />
      <path
        d={brick ? `M${left} ${top + 13}h${CELL}M${left} ${top + 38}h${CELL}M${left + 13 + shift} ${top + 13}v25M${left + 38 - shift} ${top}v13M${left + 25} ${top + 38}v12` : `M${left} ${top + 16}h${CELL}M${left} ${top + 33}h${CELL}M${left + 10 + shift} ${top + 16}v17`}
        stroke={joint}
        strokeWidth="2"
        opacity=".55"
        fill="none"
      />
      {fronted && (
        <>
          <rect x={left} y={top + long} width={CELL + 0.5} height={CELL - long} fill={face} />
          <path
            d={brick ? `M${left} ${top + long + 12}h${CELL}M${left + 16} ${top + long}v12M${left + 41} ${top + long}v12M${left + 4} ${top + long + 12}v12M${left + 29} ${top + long + 12}v12` : `M${left + 12} ${top + long}v24M${left + 25} ${top + long}v24M${left + 38} ${top + long}v24M${left} ${top + long}v24`}
            stroke={joint}
            strokeWidth="2"
            opacity=".8"
            fill="none"
          />
          <path d={`M${left} ${top + long}h${CELL}`} stroke="#fff" strokeWidth="2.5" opacity=".45" />
          <path d={`M${left} ${top + CELL - 1}h${CELL}`} stroke="#000" strokeWidth="3" opacity=".6" />
        </>
      )}
    </>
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
  const id = useId();
  const things = useMemo(() => thingsOf(board), [board]);
  const kind = (letter: string) => squares.filter(({ ground }) => ground === letter);
  const slopes = kind('/');
  /** Parts of the map with a floor of their own are painted one after the other. */
  const floors = [...new Set(board.regions.map((region) => region.theme ?? board.theme))].map((theme) => {
    const regions = board.regions.filter((region) => (region.theme ?? board.theme) === theme);
    const mine = ({ x, y }: Square) => regions.some((region) => x >= region.x && x < region.x + region.w && y >= region.y && y < region.y + region.h);
    return { theme, regions, palette: PALETTES[theme] ?? palette, mine, slow: outline(kind('~').filter(mine), 0.5), water: outline(kind('w').filter(mine), 0.5) };
  });
  const chasm = outline(kind('v'), 0.5);
  const wallSquares = kind('#').filter(({ x, y }) => !isPillar(board, x, y));
  const walls = outline(wallSquares, 0.04);
  const paletteAt = (x: number, y: number): Palette => PALETTES[themeAt(board, x, y)] ?? palette;
  const heights = [...new Set(squares.filter(({ ground }) => ground !== '/').map(({ level }) => level))].filter((level) => level > 0).sort((a, b) => a - b);

  /** The rock or the boards under the edge of a terrace, where nobody can walk up: a band beside every open edge, and strokes down it. */
  const cliffs = (level: number, raised: readonly Square[]): { band: string; strokes: string } => {
    const [band, strokes]: [string[], string[]] = [[], []];
    for (const { x, y } of raised) {
      for (const [dx, dy] of [[0, 1], [-1, 0], [0, -1], [1, 0]] as const) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx < 0 || ny < 0 || nx >= board.width || ny >= board.height || levelAt(board, nx, ny) >= level || groundAt(board, nx, ny) === '/') continue;
        // Seen from the south at a slant, the side toward the viewer is the deepest.
        const deep = dy > 0 ? 24 : dy < 0 ? 5 : 15;
        const [left, top] = [x * CELL, y * CELL];
        band.push(dy !== 0 ? `M${left} ${top + (dy > 0 ? CELL : 0)}h${CELL}v${dy * deep}h-${CELL}Z` : `M${left + (dx > 0 ? CELL : 0)} ${top}v${CELL}h${dx * deep}v-${CELL}Z`);
        for (let index = 0; index < 4; index++) {
          const along = 6 + index * 12.5 + noise(x + index, y, dx + dy * 2) * 5;
          const long = deep * (0.55 + noise(x, y + index, dx) * 0.45);
          strokes.push(dy !== 0 ? `M${(left + along).toFixed(0)} ${top + (dy > 0 ? CELL : 0)}v${(dy * long).toFixed(1)}` : `M${left + (dx > 0 ? CELL : 0)} ${(top + along).toFixed(0)}h${(dx * long).toFixed(1)}`);
        }
      }
    }
    return { band: band.join(''), strokes: strokes.join('') };
  };

  const arrows: ReactNode[] = [];
  /** Steps across a slope, lighter the higher they lie, with an arrow that says which way is up. */
  const treads: ReactNode[] = slopes.map(({ x, y }) => {
    const climbs = (nx: number, ny: number) => groundAt(board, nx, ny) !== '/' && levelAt(board, nx, ny) > levelAt(board, x, y);
    const turn = climbs(x + 1, y) ? 0 : climbs(x, y + 1) ? 90 : climbs(x - 1, y) ? 180 : climbs(x, y - 1) ? 270 : 0;
    const floor = paletteAt(x, y);
    // One arrow for a flight of steps, in its middle.
    const beside = turn % 180 === 0 ? [0, 1] : [1, 0];
    let before = 0;
    while (groundAt(board, x - beside[0]! * (before + 1), y - beside[1]! * (before + 1)) === '/') before++;
    if (before === 1) {
      arrows.push(
        <g key={key(x, y)} transform={`translate(${x * CELL} ${y * CELL}) rotate(${turn} 25 25) translate(0 ${turn === 0 || turn === 90 ? 25 : -25})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 25H39M28 13L40 25L28 37" stroke="#15100b" strokeWidth="10" />
          <path d="M9 25H39M28 13L40 25L28 37" stroke="#ffe3a3" strokeWidth="5" />
        </g>,
      );
    }
    return (
      <g key={key(x, y)} transform={`translate(${x * CELL} ${y * CELL}) rotate(${turn} 25 25)`}>
        <rect width={CELL} height={CELL} fill={floor.high[0]} />
        {[0, 1, 2, 3].map((step) => (
          <g key={step}>
            <rect x={step * 12.5} width="12.5" height={CELL} fill={step < 2 ? '#000' : '#fff'} opacity={[0.38, 0.16, 0.06, 0.2][step]} />
            <path d={`M${step * 12.5 + 1} 0V${CELL}`} stroke="#120e0a" strokeWidth="3" opacity=".75" />
            <path d={`M${step * 12.5 + 3.5} 0V${CELL}`} stroke={floor.rim} strokeWidth="2" opacity=".8" />
          </g>
        ))}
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
          </g>
        )),
      )}
      <rect width={width} height={height} filter="url(#map-dark)" opacity=".28" />
      {squares.map(({ x, y, ground }) => (ground === '.' && levelAt(board, x, y) === 0) && <Cover key={key(x, y)} x={x} y={y} cover={paletteAt(x, y).cover} />)}
      {floors.map(({ theme, palette: floor, slow, water, mine }) => (
        <g key={theme}>
          {slow && (
            <g filter="url(#map-wobble)">
              <path d={slow} fill={floor.slow} stroke={floor.slowEdge} strokeWidth="5" strokeOpacity=".7" />
            </g>
          )}
          {kind('~').filter(mine).map(({ x, y }) => (
            <RoughSquare key={key(x, y)} x={x} y={y} theme={theme} />
          ))}
          {water && (
            <>
              {theme === 'lava' && <path d={water} fill="none" stroke="#ff7a22" strokeWidth="34" opacity=".5" filter="url(#map-soft)" />}
              <clipPath id={`${id}-${theme}`}>
                <path d={water} />
              </clipPath>
              <g filter="url(#map-wobble)">
                <path d={water} fill={floor.water} />
                {/* Shallow along the bank: strokes that are cut off at the shore. */}
                <g clipPath={`url(#${id}-${theme})`} fill="none" stroke={floor.shallow}>
                  <path d={water} strokeWidth="46" opacity=".45" />
                  <path d={water} strokeWidth="22" opacity=".6" />
                </g>
                <path d={water} fill="none" stroke="#000" strokeWidth="8" opacity=".35" />
                <path d={water} fill="none" stroke={floor.waterEdge} strokeWidth="3.5" />
              </g>
            </>
          )}
          {kind('w').filter(mine).map(({ x, y }) => (
            <Wave key={key(x, y)} x={x} y={y} theme={theme} ripple={floor.ripple} />
          ))}
        </g>
      ))}
      {chasm && (
        <>
          <clipPath id={`${id}-chasm`}>
            <path d={chasm} />
          </clipPath>
          <g filter="url(#map-wobble)">
            <path d={chasm} fill="#050406" />
            {/* Ledges that go down into the dark. */}
            <g clipPath={`url(#${id}-chasm)`} fill="none">
              <path d={chasm} stroke="#2a2422" strokeWidth="62" />
              <path d={chasm} stroke="#4a413b" strokeWidth="36" />
              <path d={chasm} stroke="#766a5d" strokeWidth="16" />
              <path d={chasm} stroke="#050406" strokeWidth="38" strokeDasharray="3 17" opacity=".8" />
            </g>
            <path d={chasm} fill="none" stroke="#000" strokeWidth="7" opacity=".5" />
            <path d={chasm} fill="none" stroke={palette.rim} strokeWidth="3.5" />
          </g>
        </>
      )}
      {heights.flatMap((level, index) =>
        floors.map(({ theme, palette: floor, mine }) => {
          const raised = squares.filter((square) => square.level >= level && square.ground !== '/' && mine(square));
          const shape = outline(raised, 0.32);
          const { band, strokes } = cliffs(level, raised);
          return shape && (
            <g key={`${level}-${theme}`}>
              <path d={shape} transform="translate(-8 14)" fill="#000" opacity=".55" filter="url(#map-soft)" />
              <path d={band} fill={floor.cliff} stroke="#0f0b08" strokeWidth="2.5" strokeLinejoin="round" />
              <path d={strokes} stroke="#0f0b08" strokeWidth="2.5" strokeLinecap="round" opacity=".7" />
              <path d={shape} fill={floor.high[Math.min(index, 1)]} />
              <path d={shape} fill="none" stroke="#0f0b08" strokeWidth="7" />
              <path d={shape} fill="none" stroke={floor.rim} strokeWidth="4" />
            </g>
          );
        }),
      )}
      {squares.map(({ x, y, ground, level }) => (ground === '.' && level > 0) && <Cover key={key(x, y)} x={x} y={y} cover={paletteAt(x, y).cover} />)}
      {treads}
      {arrows}
      <rect width={width} height={height} filter="url(#map-grain)" opacity=".18" />
      <path
        d={Array.from({ length: board.width + 1 }, (_, x) => `M${x * CELL} 0V${height}`).join('') + Array.from({ length: board.height + 1 }, (_, y) => `M0 ${y * CELL}H${width}`).join('')}
        stroke="#000"
        opacity=".3"
      />
      {walls && (
        <g>
          <path d={walls} transform="translate(4 12)" fill="#000" opacity=".6" filter="url(#map-soft)" />
          {wallSquares.map(({ x, y }) => {
            const theme = themeAt(board, x, y);
            return <Wall key={key(x, y)} x={x} y={y} wall={paletteAt(x, y).wall} brick={theme !== 'wood' && theme !== 'sea'} fronted={y + 1 < board.height && groundAt(board, x, y + 1) !== '#'} />;
          })}
          <path d={walls} fill="none" stroke="#0f0b08" strokeWidth="4" />
        </g>
      )}
      {things.map((thing) => (
        <ThingShape key={key(thing.x, thing.y)} thing={thing} theme={themeAt(board, thing.x, thing.y)} />
      ))}
      <GroundTip board={board} things={things} />
    </g>
  );
});
