import { expect, it } from 'vitest';
import type { Board } from '../contract.ts';
import { aboutGround, thingsOf } from './things.ts';

const board = {
  width: 8, height: 5, theme: 'stone', regions: [{ id: 'a', name: 'A', x: 0, y: 0, w: 5, h: 5 }, { id: 'b', name: 'B', x: 5, y: 0, w: 3, h: 5, theme: 'snow' }],
  ground: ['#####T..', '#####..o', '.ooo..#o', 'o...~.~.', '..#.w/v.'],
  height5: ['00000000', '00000000', '00000222', '00000000', '00000000'],
} as unknown as Board;

it('puts one thing on every square nobody can walk through, walls left out', () => {
  const covered = thingsOf(board).flatMap(({ x, y, w, h }) => Array.from({ length: Math.max(w, h) }, (_, index) => `${w > 1 ? x + index : x},${h > 1 ? y + index : y}`));
  const standing = board.ground.flatMap((row, y) => [...row].flatMap((letter, x) => ('To'.includes(letter) || `${x},${y}` === '2,4' || `${x},${y}` === '6,2' ? [`${x},${y}`] : [])));
  expect(covered.sort()).toEqual(standing.sort());
});

it('says what every kind of ground does, and nothing about open floor', () => {
  const things = thingsOf(board);
  const name = (x: number, y: number) => aboutGround(board, things, x, y)?.name ?? null;
  expect([name(0, 0), name(5, 0), name(2, 4), name(6, 2), name(4, 3), name(6, 3), name(4, 4), name(6, 4), name(5, 4), name(5, 2), name(0, 2)]).toEqual([
    'Duvar', 'Çam', 'Sütun', 'Buz sütunu', 'Moloz', 'Derin kar', 'Derin su', 'Yarık', 'Yokuş', 'Yüksek zemin', null,
  ]);
});
