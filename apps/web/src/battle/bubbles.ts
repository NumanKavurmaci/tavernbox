import type { Square } from './contract.ts';
import { CELL } from './Terrain.tsx';

/**
 * Where a speech bubble goes, so that nobody takes it for a neighbour's: next to whoever speaks,
 * over as few others as possible, and with a tail that ends on the speaker's own disc.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A disc on the map: its middle and its radius. */
export interface Disc {
  x: number;
  y: number;
  radius: number;
}

export const discOf = (at: Square, side: number): Disc => ({ x: (at.x + side / 2) * CELL, y: (at.y + side / 2) * CELL, radius: side * CELL * 0.43 });

/** Between the disc and the bubble; the second one reaches over whoever stands next to it. */
const GAPS = [10, 34];
/** The number of what was lost stands over the head and rises from there: this much of the map belongs to it. */
const NUMBER = { half: 30, high: 44 };
/** The tail meets the bubble this far from its corners, and is this wide there. */
const CORNER = 18;
const WIDE = 7;

const shared = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

const boxOf = ({ x, y, radius }: Disc): Box => ({ x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius });

const between = (low: number, value: number, high: number): number => (low > high ? (low + high) / 2 : Math.max(low, Math.min(high, value)));

export function placeBubble(speaker: Disc, size: { width: number; height: number }, around: { map: { width: number; height: number }; others: readonly Disc[]; bubbles: readonly Box[]; /** A number stands over the speaker. */ number: boolean }): Box {
  const { width, height } = size;
  const { map, others, bubbles, number } = around;
  const { x, y, radius } = speaker;
  const taken = others.map(boxOf);
  const above = { x: x - NUMBER.half, y: y - radius - NUMBER.high, width: 2 * NUMBER.half, height: radius + NUMBER.high };
  const places: Box[] = GAPS.flatMap((gap) => {
    const [over, under, right, left] = [y - radius - gap - height, y + radius + gap, x + radius + gap, x - radius - gap - width];
    const near = radius * 0.6 + gap / 2;
    const aside = number ? Math.max(near, NUMBER.half) : near;
    return [
      // Straight over the head, then leaning to either side, then over a shoulder.
      { x: x - width / 2, y: over },
      { x: x - CORNER, y: over },
      { x: x - width + CORNER, y: over },
      { x: x + aside, y: y - near - height },
      { x: x - aside - width, y: y - near - height },
      { x: right, y: y - height / 2 },
      { x: left, y: y - height / 2 },
      { x: x + near, y: y + near },
      { x: x - near - width, y: y + near },
      { x: x - width / 2, y: under },
    ].map((spot) => ({ ...spot, width, height }));
  });
  let best = places[0]!;
  let least = Infinity;
  for (const [index, wanted] of places.entries()) {
    const place = { ...wanted, x: between(3, wanted.x, map.width - width - 3), y: between(3, wanted.y, map.height - height - 3) };
    const cost =
      index * 12 +
      taken.reduce((sum, one) => sum + shared(place, one), 0) +
      bubbles.reduce((sum, one) => sum + 3 * shared(place, one), 0) +
      (number ? 3 * shared(place, above) : 0) +
      4 * shared(place, boxOf(speaker));
    if (cost < least) [best, least] = [place, cost];
  }
  return best;
}

/** The tail of a bubble: from its edge to the rim of the speaker's disc, wherever the bubble stands. */
export function tailOf(box: Box, { x, y, radius }: Disc): { tip: Square; path: string } {
  const [right, bottom] = [box.x + box.width, box.y + box.height];
  const level = y > box.y && y < bottom;
  // Out of the edge that faces the disc; it starts a little inside, so that no line cuts it off.
  const root = level
    ? { x: x < box.x ? box.x + 1 : right - 1, y: between(box.y + CORNER, y, bottom - CORNER) }
    : { x: between(box.x + CORNER, x, right - CORNER), y: y < box.y ? box.y + 1 : bottom - 1 };
  const far = Math.hypot(x - root.x, y - root.y) || 1;
  const tip = { x: x - ((x - root.x) / far) * radius, y: y - ((y - root.y) / far) * radius };
  const [dx, dy] = level ? [0, WIDE] : [WIDE, 0];
  return { tip, path: `M${root.x - dx} ${root.y - dy}L${tip.x} ${tip.y}L${root.x + dx} ${root.y + dy}` };
}
