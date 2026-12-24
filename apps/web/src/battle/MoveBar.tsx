import { useRef, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import type { MoveInfo } from './MoveTip.tsx';
import { COST_NAMES, CostMark, type TurnCost } from './TurnCosts.tsx';
import '../components/tiles.css';
import './moveBar.css';

/** One thing a creature can do on its turn, as an icon on the bar. */
export interface Move {
  key: string;
  /** The heading it stands under. */
  group: string;
  info: MoveInfo;
  picture: ReactNode;
  cost?: TurnCost | null;
  /** A letter or a number that tells it from another with the same picture. */
  mark?: string | undefined;
  /** What choosing it does; nothing runs before a second step. */
  pick: () => void;
  /** Why it cannot be chosen now. */
  off?: string | undefined;
}

export interface MoveGroup {
  id: string;
  name: ReactNode;
  /** What pays for the moves under this heading: slots, points. */
  left?: ReactNode;
}

type About = (info: MoveInfo) => object;

export function MoveTile({ move, held, disabled, about, onPick }: { move: Move; held: boolean; disabled: boolean; about: About; onPick: (move: Move) => void }) {
  const { info, picture, cost, mark, off } = move;
  return (
    <button
      type="button"
      className={`tile${held ? ' armed' : ''}`}
      aria-label={[info.name, info.kind, cost && COST_NAMES[cost]].filter((part) => typeof part === 'string' && part).join(', ')}
      aria-pressed={held}
      // What cannot be chosen still says why, so it stays a button that can be reached.
      aria-disabled={off !== undefined || disabled}
      {...about({ ...info, picture, why: off })}
      onClick={() => off === undefined && !disabled && onPick(move)}
    >
      {picture}
      {mark && <b aria-hidden>{mark}</b>}
      {cost && <CostMark cost={cost} />}
    </button>
  );
}

/**
 * Everything a turn offers at once, a picture for each move. What has been used up this turn keeps
 * its place and fades, so that the hand finds the others where they were.
 */
export function MoveBar(props: { groups: readonly MoveGroup[]; moves: readonly Move[]; spent: (move: Move) => string; held: string | null; disabled: boolean; about: About; onPick: (move: Move) => void }) {
  const { groups, moves, spent, held, disabled, about, onPick } = props;
  // The bar belongs to one turn, so this holds what that turn has offered so far.
  const seen = useRef(new Map<string, Move>());
  const now = new Map(moves.map((move) => [move.key, move]));
  for (const move of moves) seen.current.set(move.key, move);
  const all = [...seen.current.values()].map((move) => now.get(move.key) ?? { ...move, off: spent(move) });
  return (
    <div className="move-bar" role="group" aria-label={t('Hamleler')}>
      {groups.map(({ id, name, left }) => {
        const own = all.filter(({ group }) => group === id);
        if (own.length === 0 && !left) return null;
        return (
          <section key={id} className="move-group">
            <h3>
              {name}
              {left}
            </h3>
            {own.length > 0 && (
              <div className="tiles">
                {own.map((move) => (
                  <MoveTile key={move.key} move={move} held={held === move.key} disabled={disabled} about={about} onPick={onPick} />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
