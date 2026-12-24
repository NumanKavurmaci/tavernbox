import { abilityModifier, effectiveSpeed, removeEffects, startEncounter, type Combatant, type ConditionId } from '@dnd/rules-engine';
import initiatives from '@dnd/srd-data/data-extra/monster-initiative.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { ZONES, arena, content, d20s, drawnUp, hero, monster, noDice, pc, plain } from './helpers.ts';

/** Starts a fight of these creatures; `faces` are the d20s in the order they are rolled. */
const started = (combatants: Combatant[], faces: number[]): Record<string, number> =>
  startEncounter({ zones: ZONES, combatants: drawnUp(combatants), board: plain() }, d20s(faces)).encounter.initiative;

const suffering = (c: Combatant, id: ConditionId): Combatant => ({ ...c, conditions: [...c.conditions, { id, source: 'test' }] });

describe('the Initiative of a monster', () => {
  it('is the bonus of its stat block', () => {
    const bonus = (index: string) => monster(index, 'm', 'far').initiativeBonus;
    expect(bonus('adult-red-dragon')).toBe(12);
    expect(bonus('assassin')).toBe(10);
    expect(bonus('archmage')).toBe(6);
    // Where the stat block adds nothing, Dexterity is all there is.
    expect(bonus('goblin-warrior')).toBe(2);
    expect(bonus('ogre')).toBe(-1);
    expect(started([monster('adult-red-dragon', 'm', 'far'), pc(hero('lira', 5), 'near')], [10, 10, 10]).m).toBe(22);
  });

  it('adds Proficiency once or twice to Dexterity, in every stat block that has more', () => {
    for (const [index, initiative] of Object.entries(initiatives)) {
      const def = content.monster(index);
      expect(def, index).toBeDefined();
      const extra = initiative - abilityModifier(def!.abilities.dex);
      expect([def!.proficiencyBonus, 2 * def!.proficiencyBonus], index).toContain(extra);
    }
  });
});

describe('what a creature suffers as Initiative is rolled', () => {
  it('gives an Invisible one Advantage', () => {
    const stalker = monster('invisible-stalker', 'm', 'far');
    expect(started([stalker, pc(hero('maren', 5), 'near')], [5, 15, 10]).m).toBe(15 + stalker.initiativeBonus);
  });

  it('gives an Incapacitated one Disadvantage, whichever condition does it', () => {
    for (const id of ['incapacitated', 'paralyzed', 'stunned', 'unconscious'] as const) {
      const maren = suffering(pc(hero('maren', 5), 'near'), id);
      expect(started([monster('ogre', 'm', 'far'), maren], [10, 15, 5]).maren, id).toBe(5 + maren.initiativeBonus);
    }
  });
});

describe('Stunned', () => {
  it('leaves a creature its Speed, unlike Paralyzed', () => {
    const ogre = monster('ogre', 'm', 'far');
    expect(effectiveSpeed(suffering(ogre, 'stunned'))).toBe(effectiveSpeed(ogre));
    expect(effectiveSpeed(suffering(ogre, 'paralyzed'))).toBe(0);
  });
});

describe('a banished creature', () => {
  it('comes back to the nearest free square when another has taken its own', () => {
    const enc = arena([monster('ogre', 'gone', 'far'), monster('ogre', 'here', 'far'), pc(hero('lira', 5), 'near')]);
    const { gone, here } = enc.combatants;
    gone!.effects.push({ id: 'banished', sourceId: 'lira' });
    here!.at = { ...gone!.at! };
    removeEffects({ enc, rng: noDice, events: [] }, gone!, (state) => state.id === 'banished');
    expect(gone!.at).not.toEqual(here!.at);
    const apart = Math.max(Math.abs(gone!.at!.x - here!.at!.x), Math.abs(gone!.at!.y - here!.at!.y));
    expect(apart).toBe(2); // Two Large creatures side by side.
  });
});
