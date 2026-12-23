import type { CombatView } from '@dnd/shared';
import type { FocusEvent, PointerEvent } from 'react';

/** A square of the map, the top-left one for a creature that fills several. */
export interface Square {
  x: number;
  y: number;
}

export type Board = NonNullable<CombatView['board']>;

export type Creature = CombatView['combatants'][number];
export type Fighter = Creature & { at: Square };

export interface Battle {
  board: Board;
  /** In initiative order. */
  fighters: Fighter[];
  /** The same with the enemies whose place nobody in the party knows: they take their turns too. */
  listed: Creature[];
  /** Of the whole place; without it, it is bright. */
  light?: CombatView['light'];
  currentId: string;
  round: number;
}

/** The fight as the map draws it, or null when it has no board: such a fight shows its list of zones. */
export function battleOf(combat: CombatView | null): Battle | null {
  if (!combat?.board) return null;
  const byId = new Map(combat.combatants.map((fighter) => [fighter.id, fighter]));
  const listed = combat.order.flatMap((id) => byId.get(id) ?? []).filter(({ at, unseen }) => at !== undefined || unseen);
  const fighters = listed.filter((one): one is Fighter => one.at !== undefined);
  return { board: combat.board, fighters, listed, light: combat.light, currentId: combat.currentId, round: combat.round };
}

/** Squares the current creature can walk to, each with its cost in feet. */
export type Steps = NonNullable<NonNullable<CombatView['options']>['steps']>;

/** Where a creature is pointed at; null when that ends. */
export type OnPoint = (id: string, element: Element | null) => void;

/** Tells when the mouse or the keyboard points at a creature. A finger does not hover: its tap is the choice itself. */
export const pointing = (id: string, onPoint: OnPoint) => ({
  onPointerEnter: (event: PointerEvent) => event.pointerType === 'mouse' && onPoint(id, event.currentTarget),
  onPointerLeave: () => onPoint(id, null),
  onFocus: (event: FocusEvent) => event.currentTarget.matches(':focus-visible') && onPoint(id, event.currentTarget),
  onBlur: () => onPoint(id, null),
});

const SIDES: Readonly<Record<string, number>> = { large: 2, huge: 3, gargantuan: 4 };

/** Squares along one side of a creature's space. */
export const sideOf = (fighter: Creature): number => SIDES[fighter.size ?? ''] ?? 1;

/** Every square a creature stands on. */
export function squaresOf(fighter: Fighter): Square[] {
  const side = sideOf(fighter);
  return Array.from({ length: side * side }, (_, index) => ({ x: fighter.at.x + (index % side), y: fighter.at.y + Math.floor(index / side) }));
}
