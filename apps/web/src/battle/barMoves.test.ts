import { expect, it } from 'vitest';
import { barMoves } from './barMoves.ts';
import type { Move } from './MoveBar.tsx';

const move = (key: string, kin?: string, price: string | null = null): Move =>
  ({ key, group: 'features', info: { name: key, price }, picture: null, pick: () => undefined, ...(kin ? { kin } : {}) }) as unknown as Move;
const names = (moves: Move[]) => moves.map(({ key, off }) => (off ? `${key}: ${off}` : key));

it('fades what is used up and keeps its place', () => {
  const [mark, rage] = [move('hex'), move('rage')];
  expect(names(barMoves([mark, rage], [rage], () => 'spent'))).toEqual(['hex: spent', 'rage']);
});

it('shows a spell that goes on once, in its new state', () => {
  // The three tables of AI players saw two buttons of Hunter's Mark, the first one dead with a wrong reason.
  const [fresh, moved] = [move("hunters-mark:false", 'spell:hunters-mark'), move('hunters-mark:true', 'spell:hunters-mark')];
  expect(names(barMoves([fresh, moved], [moved], () => 'no target'))).toEqual(['hunters-mark:true']);
  expect(names(barMoves([fresh, moved], [], () => 'no target'))).toEqual(['hunters-mark:false: no target', 'hunters-mark:true: no target']);
});

it('does not say how many uses were left before the last one', () => {
  expect(barMoves([move('action-surge', undefined, '1 left')], [], () => 'none left')[0]!.info.price).toBeNull();
});
