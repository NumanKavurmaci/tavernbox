import { applyCommand, foeOf, mayHarm, pickTarget, present, turnOptions, type Combatant } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { who } from './board-helpers.ts';
import { arena, hero, hit, monster, noDice, pc, turnOf } from './helpers.ts';

/**
 * Whom a creature may aim an attack or another harmful thing at
 * (`mayHarm` in combat/core.ts). Commands, the lists of choices and the
 * creatures nobody plays all ask there; an area asks only who is `present`.
 */

const banished = (c: Combatant): Combatant => ({ ...c, effects: [...c.effects, { id: 'banished', sourceId: 'someone' }] });
const fight = (...ogres: Combatant[]) => turnOf(arena([pc(hero('lira', 5)), pc(hero('maren', 5)), ...ogres]), 'lira');

describe('whom a creature may aim at', () => {
  it('is nobody dead, nobody banished and not itself; an ally is its own business', () => {
    const enc = fight(monster('ogre', 'o', 'near'), banished(monster('ogre', 'gone', 'near')), { ...monster('ogre', 'dead', 'near'), dead: true, hp: 0 });
    const [lira, maren, o, gone, dead] = ['lira', 'maren', 'o', 'gone', 'dead'].map((id) => who(enc, id)) as Combatant[];
    expect(mayHarm(enc, lira!, o!)).toBeUndefined();
    expect(mayHarm(enc, lira!, maren!)).toBeUndefined();
    expect(mayHarm(enc, lira!, lira!)).toBe('A creature cannot attack itself');
    expect(mayHarm(enc, lira!, gone!)).toBe('Ogre is banished and out of reach');
    expect(mayHarm(enc, lira!, dead!)).toBe('Ogre is dead');
    expect([present(o!), present(gone!), present(dead!)]).toEqual([true, false, false]);
    // An enemy to choose: one that still stands. An ally is never one, and neither is an enemy at 0 Hit Points.
    expect([foeOf(enc, lira!, o!), foeOf(enc, lira!, maren!), foeOf(enc, lira!, gone!), foeOf(enc, lira!, { ...o!, hp: 0 })]).toEqual([true, false, false, false]);
  });

  it('is asked by the attack command, the list of targets and a monster choosing its prey', () => {
    const enc = fight(monster('ogre', 'o', 'near'), banished(monster('ogre', 'gone', 'near')));
    expect(() => applyCommand(enc, hit('lira', 'gone', 'greatsword'), noDice)).toThrow('Ogre is banished and out of reach');
    expect(() => applyCommand(enc, hit('lira', 'lira', 'greatsword'), noDice)).toThrow('A creature cannot attack itself');
    const targets = turnOptions(enc, 'lira').attacks.flatMap((attack) => attack.targets.map((target) => target.id));
    expect(targets).toContain('o');
    expect(targets).not.toContain('gone');
    // The ogre goes for someone it can reach: not for the one who is on another plane.
    const hunted = arena([monster('ogre', 'o', 'near'), banished(pc(hero('lira', 5))), pc(hero('maren', 5))]);
    expect(pickTarget(hunted, who(hunted, 'o'))?.id).toBe('maren');
  });
});
