import { currentId, turnOptions, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { act, arena, cast, code, d20s, eventsOf, hero, hit, knowing, monster, pc, stand, turnOf } from './helpers.ts';

/**
 * Swallow: the creature is inside the monster, on its square, Blinded and
 * Restrained, out of reach of everything outside, until the monster brings
 * it up or dies.
 */

const special = (actorId: string, targets: string[]) => ({ type: 'special' as const, actorId, action: 'Swallow', targets });
const conditions = (enc: Encounter, id: string): string[] => enc.combatants[id]!.conditions.map((state) => state.id).sort();
/** Ends turns until it is this creature's: every die on the way rolls a 2, and every d20 a 10. */
const until = (encounter: Encounter, id: string): Encounter => {
  let enc = encounter;
  for (let guard = 0; guard < 20 && currentId(enc) !== id; guard += 1) enc = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(Array(20).fill(10), 2)).encounter;
  return enc;
};
/** The same creature's next turn. */
const round = (enc: Encounter, id: string): Encounter => until(act(enc, { type: 'end_turn', actorId: id }, d20s(Array(20).fill(10), 2)).encounter, id);

describe('Swallow', () => {
  /** Doran in the jaws of a Giant Toad, Aldric and a goblin looking on. */
  const pond = (): Encounter => {
    let enc = arena([pc(hero('doran', 3)), pc(hero('aldric', 3)), monster('giant-toad', 't1', 'near'), monster('goblin-warrior', 'g1', 'far')]);
    stand(enc, 't1', 4, 6);
    enc = turnOf(enc, 't1');
    enc = act(enc, hit('t1', 'doran', 'Bite'), d20s([15])).encounter;
    expect(conditions(enc, 'doran')).toEqual(['grappled']);
    return enc;
  };
  /** The toad's next turn: it swallows what it holds. */
  const gulp = (): Encounter => {
    const enc = turnOf(act(pond(), { type: 'end_turn', actorId: 't1' }).encounter, 't1');
    return act(enc, special('t1', ['doran'])).encounter;
  };

  it('puts the creature inside the monster, Blinded and Restrained, and ends the grapple', () => {
    const enc = turnOf(act(pond(), { type: 'end_turn', actorId: 't1' }).encounter, 't1');
    const step = act(enc, special('t1', ['doran']));
    expect(eventsOf(step.events, 'swallow')).toEqual([{ type: 'swallow', combatantId: 't1', targetId: 'doran' }]);
    expect(conditions(step.encounter, 'doran')).toEqual(['blinded', 'restrained']);
    expect(step.encounter.combatants.doran!.at).toEqual(step.encounter.combatants.t1!.at);
    expect(combatView(step.encounter).combatants.find((c) => c.id === 'doran')).toMatchObject({ inside: 't1' });
    // One at a time: with its mouth full it swallows nobody else, and it cannot bite.
    expect(code(() => act(round(step.encounter, 't1'), hit('t1', 'aldric', 'Bite'), d20s([15])))).toBe('mouth-full');
  });

  it('lets nothing outside reach in, and the creature inside reach only what swallowed it', () => {
    const enc = gulp();
    const doran = until(enc, 'doran');
    // Doran strikes the toad from inside, with Disadvantage; the goblin is beyond him.
    expect(turnOptions(doran, 'doran').attacks.flatMap((attack) => attack.targets.map((target) => target.id)).every((id) => id === 't1')).toBe(true);
    expect(code(() => act(doran, hit('doran', 'g1', 'shortbow'), d20s([15])))).not.toBe('no error');
    const blow = act(doran, hit('doran', 't1', 'dagger'), d20s([18, 17]));
    expect(eventsOf(blow.events, 'attack')[0]).toMatchObject({ hit: true, roll: { mode: 'disadvantage' } });
    // The goblin's arrows do not find him, and Aldric's hand does not reach him.
    const goblin = until(enc, 'g1');
    expect(code(() => act(goblin, hit('g1', 'doran', 'Shortbow'), d20s([15])))).toBe('invalid-target');
    const aldric = until(enc, 'aldric');
    expect(code(() => act(aldric, cast('aldric', 'cure-wounds', { slotLevel: 1, targets: ['doran'] })))).not.toBe('no error');
  });

  it('eats at the creature at the end of each of the toad\'s turns, and lets it out when the toad dies', () => {
    let enc = gulp();
    const before = enc.combatants.doran!.hp;
    const end = act(enc, { type: 'end_turn', actorId: 't1' }, d20s([], 2));
    expect(eventsOf(end.events, 'damage').filter((event) => event.source === 'Swallow')).toMatchObject([{ targetId: 'doran', amount: 6 }]);
    expect(end.encounter.combatants.doran!.hp).toBe(before - 6);
    enc = until(end.encounter, 'aldric');
    enc.combatants.t1!.hp = 1;
    const kill = act(enc, hit('aldric', 't1', 'longsword'), d20s([19]));
    expect(eventsOf(kill.events, 'disgorge')).toMatchObject([{ combatantId: 't1', targetId: 'doran' }]);
    expect(conditions(kill.encounter, 'doran')).toEqual(['prone']);
    expect(kill.encounter.combatants.doran!.inside).toBeUndefined();
    expect(combatView(kill.encounter).combatants.find((c) => c.id === 'doran')).not.toHaveProperty('inside');
  });

  it('gives a Giant Frog one dose at the end of its next turn, after which it brings the creature up', () => {
    // Doran is a Halfling: Small.
    let enc = arena([pc(hero('doran', 3)), monster('giant-frog', 'f1', 'near')]);
    stand(enc, 'f1', 4, 6);
    enc = act(turnOf(enc, 'f1'), hit('f1', 'doran', 'Bite'), d20s([18])).encounter;
    enc = act(round(enc, 'f1'), special('f1', ['doran'])).encounter;
    // The turn it swallowed him on passes without harm.
    const first = act(enc, { type: 'end_turn', actorId: 'f1' }, d20s([], 2));
    expect(eventsOf(first.events, 'damage')).toEqual([]);
    const second = act(until(first.encounter, 'f1'), { type: 'end_turn', actorId: 'f1' }, d20s([], 2));
    expect(eventsOf(second.events, 'damage')).toMatchObject([{ targetId: 'doran', source: 'Swallow', amount: 4 }]);
    expect(eventsOf(second.events, 'disgorge')).toMatchObject([{ combatantId: 'f1', targetId: 'doran' }]);
    expect(conditions(second.encounter, 'doran')).toEqual(['prone']);
    expect(second.encounter.combatants.doran!.at).not.toEqual(second.encounter.combatants.f1!.at);
    // A Medium creature is too big for it.
    const big = arena([pc(hero('aldric', 3)), monster('giant-frog', 'f1', 'near')]);
    stand(big, 'f1', 4, 6);
    const held = act(turnOf(big, 'f1'), hit('f1', 'aldric', 'Bite'), d20s([19])).encounter;
    expect(conditions(held, 'aldric')).toEqual(['grappled']);
    expect(code(() => act(round(held, 'f1'), special('f1', ['aldric'])))).toBe('invalid-target');
  });
});

describe('A Purple Worm', () => {
  /** Aldric swallowed by the worm, Tavi well away from it. */
  const belly = (save = 2): Encounter => {
    let enc = arena([pc(hero('aldric', 12)), pc(hero('tavi', 12)), monster('purple-worm', 'w1', 'far')]);
    stand(enc, 'w1', 5, 4);
    stand(enc, 'tavi', 0, 12);
    enc = act(turnOf(enc, 'w1'), hit('w1', 'aldric', 'Bite'), d20s([15])).encounter;
    expect(conditions(enc, 'aldric')).toEqual(['grappled', 'restrained']);
    return act(enc, special('w1', ['aldric']), d20s([save])).encounter;
  };

  it('swallows on a failed save only, and burns what it swallowed at the start of each of its turns', () => {
    expect(belly(20).combatants.aldric!.inside).toBeUndefined();
    const enc = belly();
    expect(enc.combatants.aldric!.inside).toMatchObject({ on: 'w1' });
    expect(conditions(enc, 'aldric')).toEqual(['blinded', 'restrained']);
    // The worm burrows on, and Aldric goes with it.
    stand(enc, 'w1', 8, 2);
    expect(enc.combatants.aldric!.at).toEqual({ x: 8, y: 2 });
    const hp = enc.combatants.aldric!.hp;
    const next = round(enc, 'w1');
    expect(next.combatants.aldric!.hp).toBe(hp - 10);
  });

  it('lets magic that needs to see no square carry the creature out, alone and on a square of its own size', () => {
    let enc = arena([pc(knowing(hero('tavi', 9), 'misty-step', 'dimension-door')), pc(hero('aldric', 9)), monster('giant-toad', 't1', 'near')]);
    stand(enc, 't1', 4, 6);
    enc = act(turnOf(enc, 't1'), hit('t1', 'tavi', 'Bite'), d20s([19])).encounter;
    enc = act(turnOf(act(enc, { type: 'end_turn', actorId: 't1' }).encounter, 't1'), special('t1', ['tavi'])).encounter;
    enc = until(enc, 'tavi');
    expect(enc.combatants.tavi!.inside).toMatchObject({ on: 't1' });
    // Misty Step goes to a square the caster sees, and in there it sees none: the spell is not offered, and not taken.
    const offered = turnOptions(enc, 'tavi').spells.filter((spell) => spell.teleport).map((spell) => spell.spell);
    expect(offered).toEqual(['dimension-door']);
    expect(code(() => act(enc, cast('tavi', 'misty-step', { at: { x: 10, y: 2 } })))).toBe('out-of-range');
    // Dimension Door sets down a Medium creature on one free square, however large the toad is; not on the toad.
    expect(code(() => act(enc, cast('tavi', 'dimension-door', { at: { x: 5, y: 7 } })))).toBe('out-of-range');
    const out = act(enc, cast('tavi', 'dimension-door', { at: { x: 10, y: 2 } })).encounter;
    expect(out.combatants.tavi).toMatchObject({ at: { x: 10, y: 2 } });
    expect(out.combatants.tavi!.inside).toBeUndefined();
    expect(conditions(out, 'tavi')).toEqual([]);
  });

  it('keeps a Fireball thrown at it away from the creature inside', () => {
    const enc = until(belly(), 'tavi');
    const burst = act(enc, cast('tavi', 'fireball', { slotLevel: 3, targets: ['w1'] }), d20s([10], 3));
    expect(eventsOf(burst.events, 'damage').map((event) => event.targetId)).toEqual(['w1']);
  });

  it('saves or brings up what it swallowed when that deals 30 damage to it in one turn', () => {
    const strikes = (enc: Encounter): Encounter => {
      let next = until(enc, 'aldric');
      // Two blows of a Paladin's Longsword, every die at its highest.
      for (let n = 0; n < 2; n += 1) next = act(next, hit('aldric', 'w1', 'longsword'), d20s([19, 19], 8)).encounter;
      return next;
    };
    const inside = strikes(belly());
    expect(inside.combatants.w1!.gnawed).toBeGreaterThanOrEqual(30);
    const out = act(inside, { type: 'end_turn', actorId: 'aldric' }, d20s([2], 2));
    expect(eventsOf(out.events, 'save')).toMatchObject([{ combatantId: 'w1', ability: 'con', dc: 21, success: false }]);
    expect(eventsOf(out.events, 'disgorge')).toMatchObject([{ combatantId: 'w1', targetId: 'aldric' }]);
    expect(conditions(out.encounter, 'aldric')).toEqual(['prone']);
    expect(out.encounter.combatants.w1!.gnawed).toBeUndefined();
    // A worm that makes the save keeps him down.
    const kept = act(strikes(belly()), { type: 'end_turn', actorId: 'aldric' }, d20s([20], 2));
    expect(kept.encounter.combatants.aldric!.inside).toMatchObject({ on: 'w1' });
    expect(kept.encounter.combatants.w1!.gnawed).toBeUndefined();
  });
});
