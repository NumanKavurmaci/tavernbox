import type { Board, Square } from '../contract.ts';
import { groundAt, levelAt, noise, themeAt } from './things.ts';

/** Map units along one square. */
export const CELL = 50;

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

/** The squares of the map by the floor they have. */
export function floorsOf(board: Board): Array<{ theme: string; squares: Square[] }> {
  const floors = new Map<string, Square[]>();
  board.ground.forEach((row, y) => [...row].forEach((_, x) => {
    const theme = themeAt(board, x, y);
    (floors.get(theme) ?? floors.set(theme, []).get(theme)!).push({ x, y });
  }));
  return [...floors].map(([theme, squares]) => ({ theme, squares }));
}

/** The heights of the terraces, the lowest first. */
export const heightsOf = (board: Board): number[] =>
  [...new Set(board.height5.flatMap((row, y) => [...row].map((level, x) => (groundAt(board, x, y) === '/' ? 0 : Number(level)))))].filter((level) => level > 0).sort((a, b) => a - b);

/** The rock or the boards under the edge of a terrace, where nobody can walk up: a band beside every open edge, dark strokes down it and light ones beside them. */
export function cliffsOf(board: Board, level: number, raised: readonly Square[]): { band: string; strokes: string; lights: string } {
  const [band, strokes, lights]: [string[], string[], string[]] = [[], [], []];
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
        const line = (off: number) => (dy !== 0 ? `M${(left + along + off).toFixed(1)} ${top + (dy > 0 ? CELL : 0)}v${(dy * long).toFixed(1)}` : `M${left + (dx > 0 ? CELL : 0)} ${(top + along + off).toFixed(1)}h${(dx * long).toFixed(1)}`);
        strokes.push(line(0));
        lights.push(line(2.2));
      }
    }
  }
  return { band: band.join(''), strokes: strokes.join(''), lights: lights.join('') };
}
