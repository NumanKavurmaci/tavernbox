import type { CombatView } from '@dnd/shared';
import type { FocusEvent, PointerEvent } from 'react';
import { t } from '../i18n.ts';

/** A square of the map, the top-left one for a creature that fills several. */
export interface Square {
  x: number;
  y: number;
}

export type Board = NonNullable<CombatView['board']>;

export type Creature = CombatView['combatants'][number];
export type Fighter = Creature & {
  at: Square;
  /** Set for a rider and for one that was swallowed: where its disc is drawn, over the other's, in squares and parts of them. */
  seat?: Square;
  /** Set for them too: the squares along one side of the other, all of which it counts as standing on. */
  space?: number;
};

export interface Battle {
  board: Board;
  /** In initiative order. */
  fighters: Fighter[];
  /** The same with the enemies whose place nobody in the party knows: they take their turns too. */
  listed: Creature[];
  /** Of the whole place; without it, it is bright. */
  light?: CombatView['light'];
  /** The whole fight is under water. */
  underwater: boolean;
  currentId: string;
  round: number;
}

/** What takes a creature off the map while it lasts: to another plane, or into someone's body. */
export const AWAY: ReadonlySet<string> = new Set(['banished', 'ethereal', 'possessing']);

/** Whoever is elsewhere is still in the fight, but stands nowhere. */
function placeless(creature: Creature): Creature {
  if (!creature.effects.some((id) => AWAY.has(id))) return creature;
  const { at: _, feet: __, ...rest } = creature;
  return rest;
}

/** The fight as the map draws it, or null when it has no board: such a fight shows its list of zones. */
export function battleOf(combat: CombatView | null): Battle | null {
  if (!combat?.board) return null;
  const byId = new Map(combat.combatants.map((fighter) => [fighter.id, fighter]));
  const listed = combat.order.flatMap((id) => byId.get(id) ?? []).filter(({ at, unseen }) => at !== undefined || unseen).map(placeless);
  const fighters = seated(listed);
  return { board: combat.board, fighters, listed, light: combat.light, underwater: combat.underwater === true, currentId: combat.currentId, round: combat.round };
}

/** How long a creature holds its breath yet; nothing for one that breathes. A turn is over at 0: from then on it chokes. */
export const breathText = ({ breath }: Creature): string | null => (breath === undefined ? null : breath > 0 ? t('Nefes {turns} tur', { turns: breath }) : t('Nefesi tükendi'));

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

/** Squares along one side of the space a creature reaches and is reached from: a rider's is its mount's. */
export const spaceOf = (fighter: Creature & { space?: number }): number => fighter.space ?? sideOf(fighter);

/** How far above the middle of its mount a rider is drawn, in squares, so that both can be told. */
const SADDLE = 0.75;

/** The size of a swallowed creature's disc, in squares: a mark in the corner of whoever swallowed it. */
const SWALLOWED = 0.62;

/** Squares and parts of them along one side of a creature's disc. */
export const discOf = (fighter: Fighter): number => (fighter.inside && fighter.seat ? SWALLOWED : sideOf(fighter));

/** Those with a place on the map, with the riders in their saddles and the swallowed in the corner of whoever has them. */
export function seated(creatures: readonly Creature[]): Fighter[] {
  const placed = creatures.filter((one): one is Fighter => one.at !== undefined);
  return placed.map((one) => {
    const host = one.inside === undefined ? undefined : placed.find(({ id }) => id === one.inside);
    if (host) {
      // The top one: the name stands below.
      return { ...one, space: sideOf(host), seat: { x: host.at.x + sideOf(host) - SWALLOWED, y: host.at.y } };
    }
    const mount = one.riding === undefined ? undefined : placed.find(({ id }) => id === one.riding);
    if (!mount) return one;
    const [space, own] = [sideOf(mount), sideOf(one)];
    const aside = (space - own) / 2;
    // On the top row there is no room above the mount.
    return { ...one, space, seat: { x: mount.at.x + aside, y: Math.max(0, mount.at.y + aside - SADDLE) } };
  });
}

/** Where the top left corner of a creature's disc is drawn. */
export const drawnAt = ({ at, seat }: Fighter): Square => seat ?? at;

/** Every square a creature stands on. */
export function squaresOf(fighter: Fighter): Square[] {
  const side = spaceOf(fighter);
  return Array.from({ length: side * side }, (_, index) => ({ x: fighter.at.x + (index % side), y: fighter.at.y + Math.floor(index / side) }));
}
