import { turnOptions, type CombatCommand, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { describeCombatEvents } from '../describe.ts';
import { act, arena, code, d20s, engaged, eventsOf, hero, hit, monster, pc, stand, turnOf } from './helpers.ts';

const help = (actorId: string, targetId: string): CombatCommand => ({ type: 'help', actorId, targetId });
/** An attack with whatever the character is offered against that target. */
const swing = (enc: Encounter, id: string, targetId: string): CombatCommand =>
  hit(id, targetId, turnOptions(enc, id).attacks.find((attack) => attack.targets.some((target) => target.id === targetId))!.weapon);
const effectsOf = (enc: Encounter, id: string): string[] => enc.combatants[id]!.effects.map((state) => state.id);
const dying = { hp: 0, conditions: [{ id: 'unconscious', source: 'dying' }, { id: 'prone', source: 'dying' }], deathSaves: { successes: 1, failures: 2 } };
/** Lira opens, Maren follows, an ogre stands with them and another far off. */
const field = (): Encounter => arena([pc(hero('lira', 3)), pc(hero('maren', 3)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'far')]);

describe('the Help action', () => {
  it('is offered only when there is someone to help with', () => {
    const enc = field();
    // The ogre is near but not within 5 feet, and nobody is dying or held.
    expect(turnOptions(enc, 'lira').help).toBeUndefined();
    expect(code(() => act(enc, help('lira', 'o1')))).toBe('invalid-target');
    expect(code(() => act(enc, help('lira', 'maren')))).toBe('invalid-target');
    expect(turnOptions(engaged(enc, 'lira', 'o1'), 'lira').help).toEqual([{ id: 'o1', how: 'distract' }]);
  });

  it("distracts an enemy within 5 feet: an ally's next attack on it has Advantage, once", () => {
    const helped = act(engaged(field(), 'lira', 'o1'), help('lira', 'o1'));
    expect(eventsOf(helped.events, 'help')).toEqual([{ type: 'help', combatantId: 'lira', targetId: 'o1', how: 'distract' }]);
    expect(helped.encounter.combatants.lira!.turn.actions).toBe(0);
    expect(turnOptions(helped.encounter, 'lira').help).toBeUndefined();
    expect(code(() => act(helped.encounter, help('lira', 'o1')))).toBe('no-action');
    expect(effectsOf(helped.encounter, 'o1')).toEqual(['helped']);
    const marens = turnOf(helped.encounter, 'maren');
    const first = act(marens, swing(marens, 'maren', 'o1'), d20s([3, 4]));
    expect(eventsOf(first.events, 'attack')[0]!.roll.advantage).toContain('Help');
    expect(effectsOf(first.encounter, 'o1')).toEqual([]);
    expect(describeCombatEvents(helped.events, helped.encounter, 'en')).toContain('Lira distracts Ogre with Help: the next attack roll of an ally against it has Advantage.');
  });

  it('does nothing for the helper, and is gone when their next turn starts', () => {
    // Action Surge gives Lira a second action this turn: her own attack gets nothing out of her Help.
    const helped = act(engaged(field(), 'lira', 'o1'), help('lira', 'o1')).encounter;
    helped.combatants.lira!.turn.actions = 1;
    const own = act(helped, swing(helped, 'lira', 'o1'), d20s([3]));
    expect(eventsOf(own.events, 'attack')[0]!.roll.advantage ?? []).not.toContain('Help');
    expect(effectsOf(own.encounter, 'o1')).toEqual(['helped']);
    // Nobody uses it: once the round comes back to Lira the ogre is no longer distracted.
    let enc = act(own.encounter, { type: 'end_turn', actorId: 'lira' }).encounter;
    enc = act(enc, { type: 'end_turn', actorId: 'maren' }).encounter;
    enc.combatants.o1!.turn.actions = 0;
    expect(effectsOf(turnOf(enc, 'lira'), 'o1')).toEqual([]);
  });

  it('stabilizes a dying friend with a DC 10 Wisdom (Medicine) check', () => {
    const enc = field();
    Object.assign(enc.combatants.maren!, structuredClone(dying));
    expect(turnOptions(enc, 'lira').help).toEqual([{ id: 'maren', how: 'stabilize' }]);
    const medicine = enc.combatants.lira!.sheet!.skills.medicine;
    // Nothing left for Tactical Mind to add.
    enc.combatants.lira!.resources!['second-wind'] = 0;
    const failed = act(enc, help('lira', 'maren'), d20s([9 - medicine]));
    expect(eventsOf(failed.events, 'check')[0]).toMatchObject({ check: 'medicine', dc: 10, success: false, reason: 'Stabilize' });
    expect(eventsOf(failed.events, 'help')[0]).toMatchObject({ how: 'stabilize', success: false });
    expect(failed.encounter.combatants.maren!.stable).toBeFalsy();
    expect(failed.encounter.combatants.lira!.turn.actions).toBe(0);
    const tended = act(enc, help('lira', 'maren'), d20s([10 - medicine]));
    expect(tended.encounter.combatants.maren).toMatchObject({ hp: 0, stable: true, deathSaves: { successes: 0, failures: 0 } });
    expect(describeCombatEvents(tended.events, tended.encounter, 'en').at(-1)).toBe('Lira tends to Maren with Help: stable now.');
    // Stable already: nothing left to help with.
    expect(turnOptions(turnOf(tended.encounter, 'lira'), 'lira').help).toBeUndefined();
  });

  it('gives a held friend Advantage on the check to get free, if the helper has the skill', () => {
    // The Ogre stands next to Maren and a square away from Lira.
    const enc = field();
    stand(enc, 'o1', 3, 8);
    enc.combatants.maren!.conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 14 });
    // Lira is proficient in Athletics; Maren, the other way round, is in neither skill.
    expect(enc.combatants.lira!.sheet!.skillProficiencies).toContain('athletics');
    expect(turnOptions(enc, 'lira').help).toEqual([{ id: 'maren', how: 'assist' }]);
    enc.combatants.lira!.conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 14 });
    expect(turnOptions(turnOf(enc, 'maren'), 'maren').help).toEqual([{ id: 'o1', how: 'distract' }]);
    enc.combatants.lira!.conditions.pop();
    const lent = act(enc, help('lira', 'maren'));
    expect(effectsOf(lent.encounter, 'maren')).toEqual(['assisted']);
    const marens = turnOf(lent.encounter, 'maren');
    const pull = act(marens, { type: 'escape', actorId: 'maren' }, d20s([2, 3]));
    expect(eventsOf(pull.events, 'check')[0]!.roll.advantage).toContain('Help');
    expect(effectsOf(pull.encounter, 'maren')).toEqual([]);
  });
});
