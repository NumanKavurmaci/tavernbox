import { memo, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from 'react';
import type { Board, Square } from './contract.ts';
import { GroundTip } from './scenery/GroundTip.tsx';
import { RoughSquare } from './scenery/Rough.tsx';
import { ThingShape } from './scenery/Things.tsx';
import { groundKey, groundPicture } from './scenery/paint.ts';
import { PALETTES, type Palette } from './scenery/palettes.ts';
import { CELL, floorsOf, heightsOf, outline } from './scenery/shapes.ts';
import { groundAt, isPillar, levelAt, noise, themeAt, thingsOf } from './scenery/things.ts';

export { CELL, outline };

const key = (x: number, y: number): string => `${x},${y}`;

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

/** The ground in flat colours: for the moment before the picture is painted, and for a browser that cannot paint it. */
function FlatGround({ board }: { board: Board }) {
  const letters = [['~', 'slow', 0.5], ['w', 'water', 0.5]] as const;
  return floorsOf(board).map(({ theme, squares }) => {
    const palette = PALETTES[theme] ?? PALETTES['grass']!;
    const of = (wanted: (square: Square) => boolean, radius: number) => outline(squares.filter(wanted), radius);
    return (
      <g key={theme}>
        <path d={outline(squares, 0)} fill={palette.ground} />
        {letters.map(([letter, colour, radius]) => (
          <path key={letter} d={of(({ x, y }) => groundAt(board, x, y) === letter, radius)} fill={palette[colour]} />
        ))}
        <path d={of(({ x, y }) => groundAt(board, x, y) === 'v', 0.5)} fill="#050406" stroke={palette.rim} strokeWidth="3" />
        {heightsOf(board).map((level, index) => (
          <path key={level} d={of(({ x, y }) => groundAt(board, x, y) !== '/' && levelAt(board, x, y) >= level, 0.32)} fill={palette.high[Math.min(index, 1)]} stroke={palette.rim} strokeWidth="4" />
        ))}
        <path d={of(({ x, y }) => groundAt(board, x, y) === '#' && !isPillar(board, x, y), 0.04)} fill={palette.wall[0]} stroke="#0f0b08" strokeWidth="4" />
      </g>
    );
  });
}

/** The painted ground; null until it is there, and where it is not wanted. */
function useGroundPicture(board: Board, wanting: boolean): string | null {
  const [picture, setPicture] = useState<{ of: string; url: string } | null>(null);
  const name = groundKey(board);
  // The board is a new object with every message; its ground is the same as long as the name is.
  const paint = useEffectEvent(() => groundPicture(board));
  useEffect(() => {
    if (!wanting) return;
    let wanted = true;
    paint().then((url) => wanted && setPicture({ of: name, url }), () => undefined);
    return () => {
      wanted = false;
    };
  }, [name, wanting]);
  return picture?.of === name ? picture.url : null;
}

/** Everything on the map that does not move. `small`: a picture of the map to choose by, in flat colours and with nothing to point at. */
export const Terrain = memo(function Terrain({ board, small = false }: { board: Board; small?: boolean }) {
  const palette = PALETTES[board.theme] ?? PALETTES['grass']!;
  const width = board.width * CELL;
  const height = board.height * CELL;
  const picture = useGroundPicture(board, !small);
  const things = useMemo(() => thingsOf(board), [board]);
  const kind = (letter: string): Square[] => board.ground.flatMap((row, y) => [...row].flatMap((ground, x) => (ground === letter ? [{ x, y }] : [])));
  const slopes = kind('/');
  const paletteAt = (x: number, y: number): Palette => PALETTES[themeAt(board, x, y)] ?? palette;
  const solid = (x: number, y: number) => groundAt(board, x, y) === '#' && !isPillar(board, x, y);
  /** The upper and the left side of every square, but not inside a wall. */
  const grid = board.ground
    .flatMap((row, y) => [...row].map((_, x) => (solid(x, y) ? '' : `${y > 0 && !solid(x, y - 1) ? `M${x * CELL} ${y * CELL}h${CELL}` : ''}${x > 0 && !solid(x - 1, y) ? `M${x * CELL} ${y * CELL}v${CELL}` : ''}`)))
    .join('');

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
      {picture ? <image href={picture} width={width} height={height} preserveAspectRatio="none" /> : <FlatGround board={board} />}
      {kind('~').map(({ x, y }) => (
        <RoughSquare key={key(x, y)} x={x} y={y} theme={themeAt(board, x, y)} />
      ))}
      {kind('w').map(({ x, y }) => (
        <Wave key={key(x, y)} x={x} y={y} theme={themeAt(board, x, y)} ripple={paletteAt(x, y).ripple} />
      ))}
      {treads}
      {arrows}
      <path d={grid} stroke="#000" opacity=".3" />
      {things.map((thing) => (
        <ThingShape key={key(thing.x, thing.y)} thing={thing} theme={themeAt(board, thing.x, thing.y)} />
      ))}
      {!small && <GroundTip board={board} things={things} />}
    </g>
  );
});
