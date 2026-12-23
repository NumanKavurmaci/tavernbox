import { applyCommand, concealedFrom, hidingPlace, inShadow, isHidden, sees, type CombatCommand, type Combatant, type Encounter, type Rng } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, walkTo, wall, who } from './board-helpers.ts';
import { arena, d20s, eventsOf, hero, hit, monster, noDice, pc, turnOf } from './helpers.ts';

/**
 * Who sees whom (combat/sight.ts). An Invisible creature is out of sight
 * unless something outlines it, a Blinded one sees nothing, and nobody sees
 * through Total Cover. The rules ask there and nowhere else.
 */

const lira = () => pc(hero('lira', 5));
const ogre = (id = 'o') => monster('ogre', id, 'near');
const invisible = (c: Combatant): Combatant => ({ ...c, conditions: [...c.conditions, { id: 'invisible', source: 'invisibility' }] });
const blinded = (c: Combatant): Combatant => ({ ...c, conditions: [...c.conditions, { id: 'blinded', source: 'a spell' }] });
const outlined = (c: Combatant): Combatant => ({ ...c, effects: [...c.effects, { id: 'faerie-fire', sourceId: 'someone' }] });
const act = (enc: Encounter, command: CombatCommand, dice: Rng = noDice) => applyCommand(enc, command, dice);
const rollOf = (enc: Encounter, attacker: string, target: string, weapon: string) => eventsOf(act(turnOf(enc, attacker), hit(attacker, target, weapon), d20s([12, 12])).events, 'attack')[0]!.roll;

describe('sight', () => {
  it('gives the unseen attacker Advantage and the attack on an unseen target Disadvantage', () => {
    expect(rollOf(arena([invisible(lira()), ogre()]), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'advantage', advantage: ['unseen attacker'] });
    expect(rollOf(arena([lira(), invisible(ogre())]), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'disadvantage', disadvantage: ['unseen target'] });
    // Faerie Fire shows where an Invisible creature is: it hides nothing, and the fire helps whoever attacks it.
    expect(rollOf(arena([outlined(invisible(lira())), ogre()]), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'normal', advantage: [] });
    expect(rollOf(arena([lira(), outlined(invisible(ogre()))]), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'advantage', advantage: ['Faerie Fire'], disadvantage: [] });
  });

  it('says who sees whom: not the Invisible, not through a wall, and a Blinded creature nobody', () => {
    const open = field([on(lira(), 3, 4), on(ogre(), 8, 4)]);
    expect(sees(open, who(open, 'lira'), who(open, 'o'))).toBe(true);
    // The wall of board-helpers stands at x = 5 between them.
    const walled = field([on(lira(), 4, 4), on(monster('goblin-warrior', 'g', 'near'), 6, 4)], wall());
    expect(sees(walled, who(walled, 'lira'), who(walled, 'g'))).toBe(false);
    expect(concealedFrom(walled, who(walled, 'lira'), who(walled, 'g')), 'a wall is cover, not concealment').toBe(false);

    const hid = field([on(lira(), 3, 4), on(invisible(ogre()), 8, 4), on(blinded(monster('goblin-warrior', 'g', 'near')), 8, 6), on(outlined(invisible(ogre('o2'))), 8, 8)]);
    const [l, o, g, o2] = ['lira', 'o', 'g', 'o2'].map((id) => who(hid, id)) as [Combatant, Combatant, Combatant, Combatant];
    expect([sees(hid, l, o), sees(hid, o, l), sees(hid, l, o2)]).toEqual([false, true, true]);
    expect([sees(hid, g, l), sees(hid, l, g)]).toEqual([false, true]);
    expect([concealedFrom(hid, l, o), concealedFrom(hid, l, o2), concealedFrom(hid, g, l)]).toEqual([true, false, false]);
  });

  it('draws an Opportunity Attack only from an enemy that sees the creature leave', () => {
    const leaves = (mover: Combatant, foe: Combatant) => {
      const enc = field([on(mover, 5, 6), on(foe, 6, 6)]);
      return eventsOf(act(enc, walkTo('lira', 2, 6), d20s([2, 2])).events, 'attack').length;
    };
    const goblin = monster('goblin-warrior', 'g', 'near');
    expect(leaves(lira(), goblin)).toBe(1);
    expect(leaves(invisible(lira()), goblin)).toBe(0);
    expect(leaves(outlined(invisible(lira())), goblin)).toBe(1);
    expect(leaves(lira(), blinded(goblin))).toBe(0);
  });

  it('knows the hidden from the Invisible, and shadow from open ground', () => {
    const open = arena([lira(), ogre()]);
    const dim = arena([lira(), ogre()], { canHide: true });
    const actor = who(open, 'lira');
    expect([hidingPlace(open, actor), hidingPlace(dim, actor)]).toEqual([false, true]);
    expect([inShadow(open, actor), inShadow(dim, actor), inShadow(open, { ...actor, concentration: 'darkness' })]).toEqual([false, true, true]);
    expect(inShadow({ ...open, mode: 'free' }, actor), 'between fights nobody asks').toBe(true);
    expect([isHidden(invisible(actor)), isHidden({ ...actor, conditions: [{ id: 'invisible', source: 'hidden' }] })]).toEqual([false, true]);
    expect(() => act(turnOf(open, 'lira'), { type: 'action', actorId: 'lira', action: 'hide' })).toThrow(/nothing to hide behind/);
  });
});
