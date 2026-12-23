import { currentId, fixedRng, startEncounter, type Board, type Cell, type CombatCommand, type CombatEvent, type Combatant, type Encounter } from '@dnd/rules-engine';
import { ZONES, act, d20s, eventsOf, type Step } from './helpers.ts';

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
/** The ground east of x = 7 lies so many steps of 5 feet higher. */
export const terrace = (steps: number): Board => ground(undefined, ground().ground.map((row) => [...row].map((_, x) => (x >= 7 ? String(steps) : '0')).join('')));

export const hill = (): Board => terrace(2);

/** A wall three squares long, north to south, with its southern end at 5, 5. */
export const wall = (): Board => terrain([[5, 3, '#'], [5, 4, '#'], [5, 5, '#']]);

/** A fight on a board in which the first combatant listed acts first. Those without a square line up in their zone. */
export function field(combatants: Combatant[], board = ground()): Encounter {
  const faces = [...combatants.map((_, index) => (index === 0 ? 20 : 1)), ...combatants.map(() => 1)];
  return startEncounter({ zones: ZONES, combatants, board }, fixedRng(faces)).encounter;
}

/** Ends turns until it is this combatant's, with dice for whatever happens on the way: every d20 an 18, every other die a 1 unless told otherwise. */
export function passTo(encounter: Encounter, id: string, d20 = 18, die = 1): Step {
  let enc = encounter;
  const events: CombatEvent[] = [];
  do {
    const ended = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(Array.from({ length: 8 }, () => d20), die));
    enc = ended.encounter;
    events.push(...ended.events);
  } while (currentId(enc) !== id);
  return { encounter: enc, events };
}

export const who = (enc: Encounter, id: string): Combatant => enc.combatants[id]!;
export const square = (enc: Encounter, id: string): Cell => who(enc, id).at!;
export const walkTo = (actorId: string, x: number, y: number): CombatCommand => ({ type: 'move', actorId, to: { x, y } });
export const kinds = (events: readonly CombatEvent[]): string[] => events.map((event) => event.type);
export const moves = (events: readonly CombatEvent[]) => eventsOf(events, 'move');
