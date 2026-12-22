import { autoTurn, currentId, type Board, type CombatEvent, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, hill, on, square, terrain } from './board-helpers.ts';
import { act, cast, d20s, eventsOf, hero, monster, pc } from './helpers.ts';

/**
 * How the creatures nobody plays choose their way on a battle map: whom they
 * go for, where they stop, what they walk around, and that a turn with
 * nothing to do still ends.
 */

const beast = (index: string, id: string, x: number, y: number): Combatant => on(monster(index, id, x < 7 ? 'near' : 'far'), x, y);
const lira = (x: number, y: number): Combatant => on(pc(hero('lira', 5)), x, y);
const doran = (x: number, y: number): Combatant => on(pc(hero('doran', 5)), x, y);
/** The turn of the creature whose turn it is: every d20 a 15, every other die a 3. */
const turn = (enc: Encounter) => autoTurn(enc, d20s([15, 15, 15, 15], 3));
const struck = (events: readonly CombatEvent[]): string[] => eventsOf(events, 'attack').map((event) => event.targetId);
const dashed = (events: readonly CombatEvent[]): boolean => eventsOf(events, 'action').some((event) => event.action === 'dash');
const burned = (events: readonly CombatEvent[]): string[] => eventsOf(events, 'damage').filter((event) => event.source === 'Wall of Fire').map((event) => event.targetId);
/** A wall from north to south at x = 5 that leaves the top row and the bottom rows open. */
const longWall = (): Board => terrain(Array.from({ length: 8 }, (_, index): [number, number, string] => [5, index + 1, '#']));
/** Walls all around the square 4, 6. */
const cell = (): Board => terrain([[3, 5, '#'], [4, 5, '#'], [5, 5, '#'], [3, 6, '#'], [5, 6, '#'], [3, 7, '#'], [4, 7, '#'], [5, 7, '#']]);
function passTo(encounter: Encounter, id: string): Encounter {
  let enc = encounter;
  while (currentId(enc) !== id) enc = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s([15, 15, 15], 1)).encounter;
  return enc;
}

describe('an archer nobody plays', () => {
  it('walks to a square it has a clear path from and shoots, instead of running at a wall', () => {
    const shot = turn(field([beast('goblin-warrior', 'g', 4, 4), lira(7, 4)], longWall()));
    expect(square(shot.encounter, 'g')).toEqual({ x: 5, y: 0 });
    expect(struck(shot.events)).toEqual(['lira']);
    expect(dashed(shot.events)).toBe(false);
  });

  it('stays where it is when it has that path already', () => {
    // Too far to walk up to this turn, well within the range of its bow.
    const shot = turn(field([beast('skeleton', 's', 0, 4), lira(12, 4)]));
    expect(square(shot.encounter, 's')).toEqual({ x: 0, y: 4 });
    expect(struck(shot.events)).toEqual(['lira']);
  });
});

describe('whom a creature goes for', () => {
  it('is the one it can get to, not the nearer one behind walls', () => {
    const bitten = turn(field([beast('wolf', 'w', 6, 6), lira(4, 6), doran(11, 6)], cell()));
    expect(struck(bitten.events)).toEqual(['doran']);
  });

  it('is the one on its own level, not the nearer one up a terrace with no way up', () => {
    const bitten = turn(field([beast('wolf', 'w', 6, 6), lira(7, 6), doran(2, 6)], hill()));
    expect(struck(bitten.events)).toEqual(['doran']);
    expect(square(bitten.encounter, 'w')).toEqual({ x: 3, y: 6 });
  });
});

describe('how near a creature comes', () => {
  it('is as far as its reach: a troll stops 10 feet away and strikes from there', () => {
    const rent = turn(field([beast('troll', 't', 1, 6), lira(8, 6)]));
    // It is two squares wide: its right side is on 6, with one square between it and its mark.
    expect(square(rent.encounter, 't')).toEqual({ x: 5, y: 6 });
    expect(struck(rent.events)).toEqual(['lira', 'lira', 'lira']);
  });
});

describe('a Wall of Fire in the way', () => {
  const fire = (board?: Board): Encounter => {
    const enc = field([on(pc(hero('tavi', 9)), 12, 2), beast('wolf', 'w', 5, 6), lira(11, 6)], board);
    // Twelve squares from the top edge down: the bottom row stays open.
    return passTo(act(enc, cast('tavi', 'wall-of-fire', { slotLevel: 4, at: { x: 8, y: 0 }, toward: { x: 8.5, y: 13 } }), d20s([], 1)).encounter, 'w');
  };

  it('is walked around when there is a way around, even if that takes the whole turn', () => {
    const round = turn(fire());
    expect(burned(round.events)).toEqual([]);
    expect(dashed(round.events)).toBe(true);
    expect(square(round.encounter, 'w')).toEqual({ x: 10, y: 7 });
    // The turn after, it is next to its mark and bites.
    expect(struck(turn(passTo(round.encounter, 'w')).events)).toEqual(['lira']);
  });

  it('is walked through when it shuts the whole map', () => {
    const through = turn(fire(terrain([[8, 12, '#']])));
    expect(burned(through.events)).toEqual(['w']);
    expect(struck(through.events)).toEqual(['lira']);
  });
});

describe('a turn with nothing to do', () => {
  it('ends, for a creature that is walled in and for an archer with no square to shoot from', () => {
    for (const index of ['wolf', 'skeleton']) {
      const stuck = turn(field([beast(index, 'x', 4, 6), lira(11, 6)], cell()));
      expect(currentId(stuck.encounter)).toBe('lira');
      expect(square(stuck.encounter, 'x')).toEqual({ x: 4, y: 6 });
      expect(struck(stuck.events)).toEqual([]);
    }
  });
});

describe('a creature that flies or swims', () => {
  it('moves by the Speed its body gets about with', () => {
    // A stirge walks 10 feet and flies 40; a shark does not walk at all; a wolf only walks.
    expect(monster('stirge', 's', 'far')).toMatchObject({ speed: 40, flies: true });
    expect(monster('giant-shark', 'k', 'far')).toMatchObject({ speed: 60, swims: true });
    expect(monster('wolf', 'w', 'far')).toMatchObject({ speed: 40 });
    expect(monster('wolf', 'w', 'far').flies ?? monster('wolf', 'w', 'far').swims).toBeUndefined();
  });

  it('flies up a drop a walker has to go around', () => {
    // Lira stands on a terrace with no slope up to it.
    const flown = turn(field([beast('stirge', 's', 3, 4), lira(8, 4)], hill()));
    expect(struck(flown.events)).toEqual(['lira']);
    const walked = turn(field([beast('wolf', 'w', 3, 4), lira(8, 4)], hill()));
    expect(struck(walked.events)).toEqual([]);
  });
});
