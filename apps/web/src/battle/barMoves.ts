import type { Move } from './MoveBar.tsx';

/**
 * The moves of the bar in the order the turn first offered them. One that is no longer offered keeps its place,
 * faded and with the reason, but not beside another that is the same thing in its new state: Hunter's Mark that now
 * moves on for free, Font of Magic with other slots to make. What it cost or had left is not said of a faded one:
 * that was true before it was used.
 */
export function barMoves(seen: Iterable<Move>, moves: readonly Move[], spent: (move: Move) => string): Move[] {
  const now = new Map(moves.map((move) => [move.key, move]));
  const kinds = new Set(moves.flatMap(({ kin }) => kin ?? []));
  return [...seen].flatMap((move) => {
    const live = now.get(move.key);
    if (live) return [live];
    if (move.kin !== undefined && kinds.has(move.kin)) return [];
    return [{ ...move, info: { ...move.info, price: null }, off: spent(move) }];
  });
}
