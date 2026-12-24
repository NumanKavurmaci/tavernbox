import { currentId, mayStepIn, startEncounter, fixedRng, type CombatCommand, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { ground, on } from './board-helpers.ts';
import { ZONES, act, d20s, eventsOf, hero, monster, noDice, pc } from './helpers.ts';

/** A table that shares turns: friends whose turns follow each other step in and out of them. */

/** The first one listed acts first, and so on down. */
function drawn(combatants: Combatant[], sharedTurns = true): Encounter {
  const enc = startEncounter({ zones: ZONES, combatants, board: ground(), sharedTurns }, fixedRng([20, ...Array.from({ length: 20 }, () => 1)])).encounter;
  enc.order = combatants.map((c) => c.id);
  return enc;
}
const lira = () => on(pc(hero('lira', 5)), 2, 2);
const doran = () => on(pc(hero('doran', 5)), 2, 4);
const maren = () => on(pc(hero('maren', 5)), 2, 6);
const ogre = (id = 'o1', x = 3) => on(monster('ogre', id, 'near'), x, 2);
const stepIn = (actorId: string): CombatCommand => ({ type: 'step_in', actorId });
const end = (actorId: string): CombatCommand => ({ type: 'end_turn', actorId });
const play = (enc: Encounter, command: CombatCommand) => act(enc, command, d20s(Array.from({ length: 20 }, () => 12), 3)).encounter;

describe('friends whose turns follow each other', () => {
  it('may go in any order, up to the next enemy', () => {
    const enc = drawn([lira(), doran(), ogre(), maren()]);
    expect(currentId(enc)).toBe('lira');
    expect(mayStepIn(enc)).toEqual(['doran']);
    expect(() => act(enc, stepIn('maren'), noDice)).toThrow(/cannot go now/);
    expect(mayStepIn(drawn([lira(), doran(), ogre()], false)), 'at a table that does not share turns').toEqual([]);
    expect(() => act(drawn([lira(), doran(), ogre()], false), stepIn('doran'), noDice)).toThrow(/cannot go now/);
  });

  it('pass over who is down, and an enemy that is dead is in nobody\'s way', () => {
    const enc = drawn([lira(), doran(), ogre(), maren()]);
    Object.assign(enc.combatants.o1!, { dead: true, hp: 0 });
    enc.combatants.doran!.conditions.push({ id: 'stunned', source: 'test' });
    enc.combatants.o2 = { ...ogre('o2', 9) };
    enc.order.push('o2');
    expect(mayStepIn(enc)).toEqual(['maren']);
  });

  it('keeps what the waiting turn had left, and gives nobody a second one', () => {
    let enc = drawn([lira(), doran(), ogre()]);
    enc = play(enc, { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'greatsword' });
    const left = structuredClone(enc.combatants.lira!.turn);
    expect(left.actions).toBe(0);

    enc = play(enc, stepIn('doran'));
    expect(currentId(enc)).toBe('doran');
    expect(enc.combatants.doran!.turn).toMatchObject({ actions: 1, bonusUsed: false });
    expect(mayStepIn(enc), 'and back again').toEqual(['lira']);

    const back = act(enc, stepIn('lira'), noDice);
    expect(back.encounter.combatants.lira!.turn).toEqual({ ...left, smiteUsed: false, drinkUsed: false });
    expect(eventsOf(back.events, 'turn_start')).toHaveLength(1);

    // Lira ends hers; Doran goes on; then it is the ogre's, and in the next round each has one turn again.
    enc = play(back.encounter, end('lira'));
    expect(currentId(enc)).toBe('doran');
    expect(mayStepIn(enc)).toEqual([]);
    enc = play(enc, end('doran'));
    expect(currentId(enc)).toBe('o1');
    enc = play(enc, end('o1'));
    expect(enc.round).toBe(2);
    expect(enc.combatants[currentId(enc)!]!.turn).toMatchObject({ actions: 1 });
    expect(enc.combatants.lira!.turn.held ?? enc.combatants.doran!.turn.held).toBeUndefined();
  });

  it('starts and ends each turn once, whatever happens between', () => {
    let enc = drawn([lira(), doran(), ogre()]);
    // Lasts until the end of Lira's next turn: her own turn is still going on while she waits.
    enc.combatants.lira!.effects.push({ id: 'dodge', sourceId: 'lira', until: { at: 'start', of: 'lira', turns: 1 } });
    for (const command of [stepIn('doran'), stepIn('lira'), stepIn('doran'), stepIn('lira')]) {
      enc = play(enc, command);
      expect(enc.combatants.lira!.effects.some((state) => state.id === 'dodge'), command.actorId).toBe(true);
    }
  });

  it('keeps Sneak Attack to once a turn', () => {
    let enc = drawn([doran(), lira(), ogre()]);
    enc.combatants.doran!.turn.sneakAttackUsed = true;
    enc = play(enc, stepIn('lira'));
    expect(enc.combatants.doran!.turn.sneakAttackUsed, 'another turn, so a Reaction may have it').toBe(false);
    enc = play(enc, end('lira'));
    expect(currentId(enc)).toBe('doran');
    expect(enc.combatants.doran!.turn.sneakAttackUsed, 'his own turn already had it').toBe(true);
  });

  it('passes on when the one that waited went down meanwhile', () => {
    let enc = drawn([lira(), doran(), ogre()]);
    enc = play(enc, stepIn('doran'));
    Object.assign(enc.combatants.lira!, { hp: 0 });
    enc.combatants.lira!.conditions.push({ id: 'unconscious', source: 'dying' });
    const after = act(enc, end('doran'), noDice);
    expect(currentId(after.encounter)).toBe('o1');
    expect(eventsOf(after.events, 'death_save')).toEqual([]);
  });
});
