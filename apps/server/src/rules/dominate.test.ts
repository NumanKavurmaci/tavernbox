import { autoTurn, currentId, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { act, arena, cast, d20s, eventsOf, hero, hit, knowing, monster, pc, stand, turnOf } from './helpers.ts';

/**
 * Domination: a creature that is Charmed this way fights for whoever charmed
 * it, on that one's side, until the charm ends.
 */

const side = (enc: Encounter, id: string): string => enc.combatants[id]!.side;
const special = (actorId: string, action: string, targets: string[]) => ({ type: 'special' as const, actorId, action, targets });
/** Ends turns until it is this creature's: every d20 on the way rolls a 3, and every other die a 1. */
const until = (encounter: Encounter, id: string): Encounter => {
  let enc = encounter;
  for (let guard = 0; guard < 20 && currentId(enc) !== id; guard += 1) enc = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(Array(30).fill(3))).encounter;
  return enc;
};

describe('Dominate Person', () => {
  /** Tavi and two bandits 45 feet off. */
  const road = (): Encounter => arena([pc(knowing(hero('tavi', 9), 'dominate-person')), pc(hero('aldric', 9)), monster('bandit', 'b1', 'far'), monster('bandit', 'b2', 'far')]);
  const spell = cast('tavi', 'dominate-person', { slotLevel: 5, targets: ['b1'] });

  it('turns a Humanoid that fails its save on its friends, and tells nobody its numbers', () => {
    // In a fight the save is made with Advantage: both dice low.
    const step = act(road(), spell, d20s([2, 3]));
    expect(eventsOf(step.events, 'dominate')).toEqual([{ type: 'dominate', combatantId: 'tavi', targetId: 'b1' }]);
    expect(step.encounter.combatants.b1).toMatchObject({ side: 'party', masterId: 'tavi', swayed: { by: 'tavi', from: 'enemy', source: 'dominate-person' } });
    const seen = combatView(step.encounter).combatants.find((c) => c.id === 'b1')!;
    expect(seen).toMatchObject({ side: 'party', swayedBy: 'tavi' });
    expect(seen).not.toHaveProperty('hp');
    // On its turn it goes for the other bandit.
    const turn = autoTurn(turnOf(step.encounter, 'b1'), d20s(Array(12).fill(15), 3));
    expect(eventsOf(turn.events, 'attack').map((event) => event.targetId)).toContain('b2');
    // A save made leaves it as it was.
    expect(side(act(road(), spell, d20s([2, 19])).encounter, 'b1')).toBe('enemy');
  });

  it('lasts while the caster concentrates, with no save at the end of a turn', () => {
    let enc = act(road(), spell, d20s([2, 3])).encounter;
    enc = act(turnOf(enc, 'b1'), { type: 'end_turn', actorId: 'b1' }).encounter;
    expect(side(enc, 'b1')).toBe('party');
    // Tavi lets the spell go: the bandit is its own again.
    enc.combatants.tavi!.hp = 1;
    const blow = act(turnOf(enc, 'b2'), hit('b2', 'tavi', 'Light Crossbow'), d20s([19, 19]));
    expect(eventsOf(blow.events, 'free')).toEqual([{ type: 'free', combatantId: 'b1' }]);
    expect(blow.encounter.combatants.b1).toMatchObject({ side: 'enemy' });
    expect(blow.encounter.combatants.b1).not.toHaveProperty('swayed');
    expect(blow.encounter.combatants.b1).not.toHaveProperty('masterId');
    expect(blow.encounter.combatants.b1!.conditions).toEqual([]);
  });

  it('gives the creature a new save whenever it is hurt', () => {
    const enc = turnOf(act(road(), spell, d20s([2, 3])).encounter, 'b2');
    stand(enc, 'b1', 11, 6);
    const kept = act(enc, hit('b2', 'b1', 'Scimitar'), d20s([19, 2]));
    expect(eventsOf(kept.events, 'save')).toMatchObject([{ combatantId: 'b1', ability: 'wis', success: false }]);
    expect(side(kept.encounter, 'b1')).toBe('party');
    const freed = act(enc, hit('b2', 'b1', 'Scimitar'), d20s([19, 19]));
    expect(side(freed.encounter, 'b1')).toBe('enemy');
  });

  it('ends with the fight, and says who was still charmed', () => {
    let enc = act(road(), spell, d20s([2, 3])).encounter;
    enc.combatants.b2!.hp = 1;
    enc = turnOf(enc, 'aldric');
    stand(enc, 'b2', 4, 7);
    const last = act(enc, hit('aldric', 'b2', 'longsword'), d20s([19]));
    expect(last.encounter.over).toMatchObject({ winner: 'party', swayed: ['b1'] });
    expect(side(last.encounter, 'b1')).toBe('enemy');
    expect(last.encounter.over!.xp).toBe(enc.combatants.b1!.xp + enc.combatants.b2!.xp);
  });
});

describe('a monster that takes a mind', () => {
  it('has an aboleth turn a character on its friends until that one is hurt and saves', () => {
    let enc = arena([pc(hero('korg', 10)), pc(hero('doran', 10)), monster('aboleth', 'a1', 'near')]);
    stand(enc, 'a1', 6, 5);
    enc = until(enc, 'a1');
    const taken = act(enc, special('a1', 'Dominate Mind', ['korg']), d20s([2]));
    expect(taken.encounter.combatants.korg).toMatchObject({ side: 'enemy', masterId: 'a1' });
    // His player still sees his numbers, and no longer commands him.
    expect(combatView(taken.encounter).combatants.find((c) => c.id === 'korg')).toMatchObject({ side: 'enemy', swayedBy: 'a1', hp: expect.any(Number) });
    // Korg's player still sees his numbers.
    // With one character the last of them standing, the aboleth has no use for him.
    const alone = until(arena([pc(hero('doran', 10)), monster('aboleth', 'a1', 'near')]), 'a1');
    expect(() => act(alone, special('a1', 'Dominate Mind', ['doran']), d20s([2]))).toThrow(/does nothing to Doran/);
    // Doran's dagger wakes him.
    const doran = until(taken.encounter, 'doran');
    stand(doran, 'korg', 3, 7);
    const woken = act(doran, hit('doran', 'korg', 'dagger'), d20s([19, 19]));
    expect(woken.encounter.combatants.korg).toMatchObject({ side: 'party' });
    expect(woken.encounter.combatants.korg).not.toHaveProperty('masterId');
  });

  it('has a ghost go into a body, and come out beside it when the body drops', () => {
    let enc = arena([pc(hero('aldric', 5)), pc(hero('doran', 5)), monster('ghost', 'g1', 'near')]);
    enc = turnOf(enc, 'g1');
    const taken = act(enc, special('g1', 'Possession', ['aldric']), d20s([2]));
    expect(taken.encounter.combatants.aldric).toMatchObject({ side: 'enemy', masterId: 'g1' });
    expect(taken.encounter.combatants.g1!.effects.map((effect) => effect.id)).toContain('possessing');
    // The ghost is nowhere to be struck.
    const doran = until(taken.encounter, 'doran');
    expect(() => act(doran, hit('doran', 'g1', 'shortbow'), d20s([15]))).toThrow(/out of reach/);
    // Aldric drops: he is himself again, and the ghost is back.
    doran.combatants.aldric!.hp = 1;
    stand(doran, 'aldric', 3, 7);
    const out = act(doran, hit('doran', 'aldric', 'dagger'), d20s([19]));
    expect(eventsOf(out.events, 'free')).toEqual([{ type: 'free', combatantId: 'aldric' }]);
    expect(out.encounter.combatants.aldric).toMatchObject({ side: 'party', hp: 0 });
    expect(out.encounter.combatants.g1!.effects.map((effect) => effect.id)).not.toContain('possessing');
    expect(out.encounter.combatants.g1!.conditions.map((state) => state.id)).not.toContain('incapacitated');
    expect(currentId(out.encounter)).toBeDefined();
  });
});
