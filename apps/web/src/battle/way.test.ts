import { expect, it } from 'vitest';
import type { Board, Steps } from './contract.ts';
import { wayTo } from './way.ts';

const boardOf = (...ground: string[]) => ({ ground, height5: ground.map((row) => [...row].map(() => 0)) }) as unknown as Board;
const xs = (way: ReturnType<typeof wayTo>) => way.map(({ x }) => x);

it('leaps from bank to bank', () => {
  // Two squares of water after a run of 10 feet: 15 feet through the air.
  const steps: Steps = [[1, 0, 5], [2, 0, 10], [5, 0, 25], [6, 0, 30]];
  expect(xs(wayTo(boardOf('...ww..'), steps, { x: 0, y: 0 }, { x: 6, y: 0 }))).toEqual([0, 1, 2, 5, 6]);
});

it('takes a big creature off from where its far side stands at the edge', () => {
  // Two squares wide: from 0 its right half is on the edge, and it lands clear of the water on 3.
  const row = '..w..';
  expect(xs(wayTo(boardOf(row, row), [[3, 0, 15]], { x: 0, y: 0 }, { x: 3, y: 0 }))).toEqual([0, 3]);
});

it('lands on Difficult Terrain for 5 feet more', () => {
  expect(xs(wayTo(boardOf('..v~.'), [[1, 0, 5], [3, 0, 20]], { x: 0, y: 0 }, { x: 3, y: 0 }))).toEqual([0, 1, 3]);
});

it('follows a crawl, which costs twice as much', () => {
  expect(xs(wayTo(boardOf('..~.'), [[1, 0, 10], [2, 0, 25], [3, 0, 35]], { x: 0, y: 0 }, { x: 3, y: 0 }))).toEqual([0, 1, 2, 3]);
});
