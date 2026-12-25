import {
  outsideCasts,
  freeEncounter,
  characterCombatant,
  sheetOf,
  turnOptions,
  validateBuild,
  type CharacterBuild,
  type Encounter,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { field, on, passTo, who } from '../rules/board-helpers.ts';
import { TEST_BUILDS, act, cast, content, d20s, eventsOf, hero, hit, ids, knowing, monster, noDice, pc, use, used } from '../rules/helpers.ts';

/**
 * Rules of the 2024 books that the game of three AI players and an AI in the Game Master's seat (25 December 2026)
 * found the engine to break, and that it keeps now.
 */

const conditionsOf = (enc: Encounter, id: string): string[] => who(enc, id).conditions.map((state) => state.id);

describe('a Barbarian', () => {
  it('keeps the Rage going by forcing an enemy to make a saving throw', () => {
    const enc = field([on(pc(hero('korg', 5)), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const raging = act(enc, use('korg', 'rage'), noDice).encounter;
    // Round 2: no attack roll and no Bonus Action, only a Grapple, which the Ogre has to save against.
    const second = passTo(raging, 'korg').encounter;
    expect(ids(who(second, 'korg').effects)).toContain('rage');
    const grapple = act(second, hit('korg', 'o1', 'unarmed', { unarmed: 'grapple' }), d20s([2], 3));
    expect(eventsOf(grapple.events, 'save')).toMatchObject([{ combatantId: 'o1', success: false }]);
    const after = passTo(grapple.encounter, 'o1').encounter;
    expect(ids(who(after, 'korg').effects)).toContain('rage');
  });

  it('cannot take a Ranged weapon for Weapon Mastery', () => {
    const build: CharacterBuild = { ...TEST_BUILDS.korg, weaponMasteries: ['greataxe', 'longbow'] };
    expect(validateBuild(TEST_BUILDS.korg, content)).toEqual([]);
    const issues = validateBuild(build, content);
    expect(issues.map((issue) => issue.field)).toContain('weaponMasteries');
  });

  it('does not Cleave into a creature more than 5 feet from the first', () => {
    // Korg stands between two Ogres, 10 feet apart: both in reach, but not next to one another.
    const enc = field([on(pc(hero('korg', 1)), 5, 6), on(monster('bandit-captain', 'b1', 'near'), 6, 6), on(monster('bandit-captain', 'b2', 'near'), 4, 6)]);
    const struck = act(enc, hit('korg', 'b1', 'greataxe'), d20s([15, 15], 1));
    expect(eventsOf(struck.events, 'attack')[0]).toMatchObject({ targetId: 'b1', hit: true });
    expect(used(struck)).not.toContain('cleave');
  });
});

describe('getting free', () => {
  it('of a grapple gives the Speed back for the rest of the turn', () => {
    const enc = field([on(monster('ogre', 'o1', 'near'), 4, 6), on(pc(hero('korg', 5)), 3, 6)]);
    who(enc, 'korg').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 12 });
    const his = passTo(enc, 'korg').encounter;
    expect(turnOptions(his, 'korg').movement).toBe(0);
    const free = act(his, { type: 'escape', actorId: 'korg' }, d20s([18])).encounter;
    expect(conditionsOf(free, 'korg')).not.toContain('grappled');
    expect(turnOptions(free, 'korg').movement).toBeGreaterThan(0);
  });
});

describe('spells', () => {
  const web = () => {
    const enc = field([on(pc(knowing(hero('tavi', 5), 'web')), 1, 6), on(monster('ogre', 'o1', 'far'), 7, 5)]);
    return act(enc, cast('tavi', 'web', { slotLevel: 2, at: { x: 8, y: 5 } }), d20s([2], 1));
  };

  it('Web asks for its save when a creature enters it or starts its turn there, not when it is cast', () => {
    const webbed = web();
    expect(eventsOf(webbed.events, 'save')).toEqual([]);
  });

  it('Web lets go only by an action: an Incapacitated creature does not work itself free', () => {
    // It stands in the web, and fails the save as its turn starts there.
    const { encounter } = passTo(web().encounter, 'o1', 2);
    expect(conditionsOf(encounter, 'o1')).toContain('restrained');
    who(encounter, 'o1').conditions.push({ id: 'incapacitated', source: 'hypnotic-pattern', sourceId: 'tavi' });
    // Every d20 is a 20: whatever the Ogre rolls to get out, it makes.
    const later = passTo(encounter, 'tavi', 20).encounter;
    expect(conditionsOf(later, 'o1')).toContain('restrained');
  });

  it('Polymorph offers no form the target is too low a level for', () => {
    const enc = field([on(pc(knowing(hero('tavi', 7), 'polymorph')), 2, 6), on(pc(hero('lira', 7)), 3, 6), on(monster('ogre', 'o1', 'far'), 8, 6)]);
    // Tyrannosaurus Rex is Challenge Rating 8, and nobody here can be more than 7.
    expect(turnOptions(enc, 'tavi').spells.find((option) => option.spell === 'polymorph')!.choices).not.toContain('tyrannosaurus-rex');
    expect(() => act(enc, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'], choice: 'tyrannosaurus-rex' }))).toThrow(/Challenge Rating/);
  });

  it('Polymorph gives the Giant Ape its Boulder Toss', () => {
    const enc = field([on(pc(knowing(hero('tavi', 7), 'polymorph')), 2, 6), on(pc(hero('lira', 7)), 3, 6), on(monster('ogre', 'o1', 'far'), 8, 6)]);
    expect(JSON.stringify(content.monster('giant-ape'))).toMatch(/Boulder Toss/);
    const ape = passTo(act(enc, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'], choice: 'giant-ape' })).encounter, 'lira').encounter;
    expect(who(ape, 'lira').form?.index).toBe('giant-ape');
    const options = JSON.stringify(turnOptions(ape, 'lira'));
    expect(options).toMatch(/Boulder/i);
  });

  it('Suggestion leaves nothing to concentrate on when the target makes its save', () => {
    const enc = field([on(pc(knowing(hero('tavi', 5), 'suggestion')), 2, 6), on(monster('ogre', 'o1', 'near'), 5, 6)]);
    const resisted = act(enc, cast('tavi', 'suggestion', { slotLevel: 2, targets: ['o1'] }), d20s([20, 20]));
    expect(eventsOf(resisted.events, 'save')).toMatchObject([{ combatantId: 'o1', success: true }]);
    expect(conditionsOf(resisted.encounter, 'o1')).toEqual([]);
    expect(who(resisted.encounter, 'tavi').concentration ?? null).toBeNull();
  });

  it('Mage Armor shows in the Armor Class the Game Master reads', () => {
    const enc = field([on(pc(knowing(hero('tavi', 5), 'mage-armor')), 2, 6), on(monster('ogre', 'o1', 'far'), 9, 6)]);
    const plain = who(enc, 'tavi').ac;
    const armored = act(enc, cast('tavi', 'mage-armor', { slotLevel: 1, targets: ['tavi'] }), noDice).encounter;
    expect(ids(who(armored, 'tavi').effects)).toContain('mage-armor');
    // The rules do count it: an attack is rolled against 3 more.
    const blow = act(passTo(armored, 'o1').encounter, { type: 'move', actorId: 'o1', to: { x: 3, y: 6 } }, d20s([1, 1, 1]));
    const swung = act(blow.encounter, hit('o1', 'tavi', 'Greatclub'), d20s([5, 5], 1));
    expect(eventsOf(swung.events, 'attack')[0]!.armorClass).toBe(plain + 3);
    expect(combatView(armored, new Map(), false, true).combatants.find((c) => c.id === 'tavi')!.armorClass).toBe(plain + 3);
  });
});

describe('what a character carries and knows', () => {
  it('a Forest Gnome always has Speak with Animals prepared', () => {
    const { lineage: _l, speciesSkill: _s, ...rest } = TEST_BUILDS.tavi;
    const build = { ...rest, speciesId: 'gnome', lineage: 'gnomish-lineage-forest-gnome', speciesSpellAbility: 'int' } as CharacterBuild;
    const gnome = { ...hero('tavi'), build };
    expect(JSON.stringify(sheetOf(gnome, content))).toContain('minor-illusion');
    const sheet = JSON.stringify([sheetOf(gnome, content), outsideCasts(freeEncounter([characterCombatant(gnome, content, 'here')]), 'tavi')]);
    expect(sheet).toContain('speak-with-animals');
  });

  it('a cantrip the species gives cannot be chosen again', () => {
    const { lineage: _l, speciesSkill: _s, ...rest } = TEST_BUILDS.tavi;
    const gnome = { ...rest, speciesId: 'gnome', lineage: 'gnomish-lineage-forest-gnome', speciesSpellAbility: 'int' } as CharacterBuild;
    expect(validateBuild(gnome, content)).toEqual([]);
    const [, ...others] = gnome.cantrips!;
    const issues = validateBuild({ ...gnome, cantrips: ['minor-illusion', ...others] }, content);
    expect(issues.map((issue) => issue.field)).toContain('cantrips');
  });

  it('a thrown weapon leaves the hand: the only Dagger cannot be thrown twice', () => {
    const doran = hero('doran', 5);
    const single = { ...doran, inventory: [...doran.inventory.filter((item) => item.index !== 'dagger'), { index: 'dagger', count: 1 }] };
    const enc = field([on(pc(single), 3, 6), on(monster('ogre', 'o1', 'near'), 6, 6)]);
    const first = act(enc, hit('doran', 'o1', 'dagger', { thrown: true }), d20s([15, 15], 1)).encounter;
    const later = passTo(first, 'doran').encounter;
    expect(() => act(later, hit('doran', 'o1', 'dagger', { thrown: true }), d20s([15, 15], 1))).toThrow();
  });

  it('Find Familiar offers every form its text names', () => {
    const camp = freeEncounter([characterCombatant(knowing(hero('tavi', 3), 'find-familiar'), content, 'here')]);
    const { choices } = outsideCasts(camp, 'tavi').find((entry) => entry.spell === 'find-familiar')!;
    expect(choices).toContain('owl');
    expect(choices).toContain('octopus');
  });
});
