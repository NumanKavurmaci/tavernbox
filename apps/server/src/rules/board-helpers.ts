import { fixedRng, startEncounter, type Board, type Cell, type CombatCommand, type CombatEvent, type Combatant, type Encounter } from '@dnd/rules-engine';
import { ZONES, eventsOf } from './helpers.ts';

/**
 * A fight on a battle map: every creature stands on a square, and distance,
 * reach and movement are measured there. The boards here are bare ground, 14
 * squares by 13, the zone "near" on the left half and "far" on the right.
 */

export function ground(rows?: string[], heights?: string[]): Board {
  const open = Array.from({ length: 13 }, () => '.'.repeat(14));
  return {
    width: 14,
    height: 13,
    theme: 'grass',
    ground: rows ?? open,
    height5: heights ?? open.map((row) => row.replace(/./g, '0')),
    regions: [
      { id: 'near', name: 'Near', x: 0, y: 0, w: 7, h: 13 },
      { id: 'far', name: 'Far', x: 7, y: 0, w: 7, h: 13 },
    ],
  };
}

export const on = (c: Combatant, x: number, y: number): Combatant => ({ ...c, at: { x, y } });

/** Bare ground with these squares changed: a wall "#", a crate "o". */
export function terrain(marks: Array<[x: number, y: number, ground: string]>): Board {
  const rows = ground().ground.map((row, y) => [...row].map((square, x) => marks.find(([mx, my]) => mx === x && my === y)?.[2] ?? square).join(''));
  return ground(rows);
}

/** The right half of the map, from x = 7, lies 10 feet above the left half, with no way up. */
export const hill = (): Board => ground(undefined, ground().ground.map((row) => [...row].map((_, x) => (x >= 7 ? '2' : '0')).join('')));

/** A wall three squares long, north to south, with its southern end at 5, 5. */
export const wall = (): Board => terrain([[5, 3, '#'], [5, 4, '#'], [5, 5, '#']]);

/** A fight on a board in which the first combatant listed acts first. Those without a square line up in their zone. */
export function field(combatants: Combatant[], board = ground()): Encounter {
  const faces = [...combatants.map((_, index) => (index === 0 ? 20 : 1)), ...combatants.map(() => 1)];
  return startEncounter({ zones: ZONES, combatants, board }, fixedRng(faces)).encounter;
}

export const who = (enc: Encounter, id: string): Combatant => enc.combatants[id]!;
export const square = (enc: Encounter, id: string): Cell => who(enc, id).at!;
export const walkTo = (actorId: string, x: number, y: number): CombatCommand => ({ type: 'move', actorId, to: { x, y } });
export const kinds = (events: readonly CombatEvent[]): string[] => events.map((event) => event.type);
export const moves = (events: readonly CombatEvent[]) => eventsOf(events, 'move');
