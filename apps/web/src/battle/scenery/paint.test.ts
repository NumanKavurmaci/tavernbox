import { expect, it } from 'vitest';
import type { Board } from '../contract.ts';
import { groundKey } from './paint.ts';
import { cliffsOf, floorsOf, heightsOf } from './shapes.ts';

const board = (more: Partial<Board> = {}): Board => ({
  width: 3,
  height: 2,
  theme: 'grass',
  regions: [
    { id: 'a', name: 'Patika', x: 0, y: 0, w: 2, h: 2 },
    { id: 'b', name: 'Teras', x: 2, y: 0, w: 1, h: 2, theme: 'stone' },
  ],
  ground: ['...', './.'],
  height5: ['002', '012'],
  ...more,
});

it('paints a map once: anew only when its ground is another', () => {
  expect(groundKey(board())).toBe(groundKey(structuredClone(board())));
  expect(groundKey(board({ ground: ['..w', './.'] }))).not.toBe(groundKey(board()));
});

it('knows the floors, the terraces and where they drop', () => {
  expect(floorsOf(board()).map(({ theme, squares }) => [theme, squares.length])).toEqual([['grass', 4], ['stone', 2]]);
  expect(heightsOf(board())).toEqual([2]);
  // Down to the grass, but not where the slope leads up.
  const { band } = cliffsOf(board(), 2, [{ x: 2, y: 0 }, { x: 2, y: 1 }]);
  expect(band.match(/M/g)).toHaveLength(1);
});
