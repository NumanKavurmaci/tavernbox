import { useRef, type ReactNode } from 'react';
import { Icon } from '../components/Icon.tsx';
import { t } from '../i18n.ts';
import type { IconName } from '../iconPaths.ts';
import { barMoves } from './barMoves.ts';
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
  /** What it is, whatever state it is in: a faded move goes when another of its kin is offered. */
  kin?: string;
  /** Why it cannot be chosen now. */
  off?: string | undefined;
}

export interface MoveGroup {
  id: string;
  name: ReactNode;
  /** The tab it is kept in. */
  tab: string;
  /** What pays for the moves under this heading: slots, points. */
  left?: ReactNode;
}

export interface MoveTab {
  id: string;
  name: string;
  icon: IconName;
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

interface MoveBarProps {
  tabs: readonly MoveTab[];
  /** The tab last looked at; the first one with something in it stands in where that one is empty. */
  tab: string | null;
  onTab: (id: string) => void;
  groups: readonly MoveGroup[];
  moves: readonly Move[];
  spent: (move: Move) => string;
  held: string | null;
  disabled: boolean;
  about: About;
  onPick: (move: Move) => void;
}

/**
 * What a turn offers, a tab for each kind and a picture for each move. What has been used up this
 * turn keeps its place and fades, so that the hand finds the others where they were.
 */
export function MoveBar({ tabs, tab, onTab, groups, moves, spent, held, disabled, about, onPick }: MoveBarProps) {
  // The bar belongs to one turn, so this holds what that turn has offered so far.
  const seen = useRef(new Map<string, Move>());
  for (const move of moves) seen.current.set(move.key, move);
  const bar = useRef<HTMLDivElement>(null);
  const show = (id: string) => {
    onTab(id);
    // On a phone what the tab opens can lie below the screen.
    requestAnimationFrame(() => bar.current?.scrollIntoView({ block: 'nearest' }));
  };
  const all = barMoves(seen.current.values(), moves, spent);
  const filled = groups.map((group) => ({ ...group, own: all.filter((move) => move.group === group.id) })).filter(({ own, left }) => own.length > 0 || left);
  const shown = tabs.filter(({ id }) => filled.some((group) => group.tab === id && group.own.length > 0));
  const open = (shown.find(({ id }) => id === tab) ?? shown[0])?.id;
  const inside = filled.filter((group) => group.tab === open);
  return (
    <div ref={bar} className="move-bar">
      <div className="move-tabs" role="tablist" aria-label={t('Hamleler')}>
        {shown.map(({ id, name, icon }) => (
          <button key={id} type="button" role="tab" className="tab" aria-selected={id === open} onClick={() => show(id)}>
            <Icon name={icon} />
            {name}
          </button>
        ))}
      </div>
      <div className="move-groups" role="tabpanel" aria-label={shown.find(({ id }) => id === open)?.name}>
        {inside.map(({ id, name, left, own }) => (
          <section key={id} className="move-group">
            {/* The tab has said it already where nothing else is in it. */}
            {(inside.length > 1 || left) && (
              <h3>
                {inside.length > 1 && name}
                {left}
              </h3>
            )}
            {own.length > 0 && (
              <div className="tiles">
                {own.map((move) => (
                  <MoveTile key={move.key} move={move} held={held === move.key} disabled={disabled} about={about} onPick={onPick} />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
