import { readFileSync } from 'node:fs';
import {
  CLASS_IDS,
  MULTICLASSING,
  changePreparedSpells,
  characterView,
  classLine,
  createCharacter,
  fixedRng,
  hitDiceOf,
  levelUp,
  levelUpChoices,
  levelUpClasses,
  longRest,
  seededRng,
  shortRest,
  spellChanges,
  turnOptions,
  validateBuild,
  type Character,
  type CharacterBuild,
  type ClassId,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { SAMPLE_OF, mixed } from './duo.ts';
import { TEST_BUILDS, act, arena, cast, code, content, d20s, eventsOf, featuresOf, hero, hit, monster, noDice, pc, saveOf, use } from './helpers.ts';

/** Characters of several classes: what each class gives, what they share, and what does not add up. */

const view = (character: Character) => characterView(character, content);
const sheet = (character: Character) => view(character).sheet;
const against = (character: Character, ...foes: string[]) => arena([pc(character), ...(foes.length > 0 ? foes : ['ogre']).map((index, n) => monster(index, `o${n + 1}`, 'near'))]);
const inClass = (character: Character, classId: ClassId) => sheet(character).classes!.find((part) => part.classId === classId)!;

describe('the sheet of several classes', () => {
  it('Fighter 5 / Wizard 3: the hits of a Fighter and the spells of a Wizard', () => {
    const both = mixed([['fighter', 5], ['wizard', 3]]);
    const own = sheet(both);
    expect(classLine(own)).toBe('Fighter 5 / Wizard 3');
    expect(own).toMatchObject({ level: 8, proficiencyBonus: 3, attacksPerAction: 2 });
    expect(own.spellcasting).toMatchObject({ slotsMax: [4, 2] }); // a level 3 Wizard's
    expect(own.spellcasting!.pact).toBeUndefined();
    expect(inClass(both, 'wizard').spellcasting).toMatchObject({ ability: 'int', saveDc: 13, preparedCount: 6 });
    // 10 + CON 2, then 4 x (6 + 2) and 3 x (4 + 2).
    expect(view(both).hpMax).toBe(62);
    expect(hitDiceOf(own)).toEqual([10, 10, 10, 10, 10, 6, 6, 6]);
    // Saves come from the first class alone.
    expect(own.savingThrowProficiencies).toEqual(['str', 'con']);
  });

  it('adds the levels of casting classes up: all of a full one, half of a half one, a third of a subclass', () => {
    const slots = (...levels: Array<[ClassId, number]>): number[] => sheet(mixed(levels)).spellcasting!.slotsMax;
    expect(slots(['paladin', 2], ['sorcerer', 3])).toEqual([4, 3]); // 1 + 3
    expect(slots(['paladin', 3], ['sorcerer', 3])).toEqual([4, 3, 2]); // rounded up: 2 + 3
    expect(slots(['ranger', 5], ['fighter', 5])).toEqual([4, 2]); // one casting class keeps its own table
    expect(slots(['cleric', 9], ['wizard', 11])).toEqual([4, 3, 3, 3, 3, 2, 2, 1, 1]);
    const knight = mixed([['fighter', 7], ['wizard', 1]]);
    const eldritch = { ...knight.build, subclassId: 'eldritch-knight' };
    expect(characterView({ ...knight, build: eldritch }, content).sheet.spellcasting!.slotsMax).toEqual([4, 2]); // rounded down: 2 + 1
  });

  it('keeps Pact Magic apart from the other slots', () => {
    const both = mixed([['warlock', 3], ['sorcerer', 3]]);
    expect(sheet(both).spellcasting).toMatchObject({ slotsMax: [4, 4], pact: { level: 2, slots: 2 } });
    expect(sheet(mixed([['warlock', 5], ['fighter', 5]])).spellcasting).toMatchObject({ slotsMax: [0, 0, 2], pact: { level: 3, slots: 2 } });
  });

  it('does not add Extra Attack up, and counts the Weapon Mastery of each class', () => {
    const both = mixed([['fighter', 5], ['ranger', 5]]);
    expect(sheet(both).attacksPerAction).toBe(2);
    expect(sheet(both).weaponMasteries).toEqual(['greatsword', 'javelin', 'flail', 'longsword', 'longbow', 'shortsword']);
    expect(new Set(sheet(both).fightingStyles).size).toBe(2);
  });

  it('takes Unarmored Defense from the class that came first', () => {
    const first = (levels: Array<[ClassId, number]>) => view({ ...mixed(levels), equipped: { shield: false } }).armorClassFrom!.parts.map((part) => part.label);
    expect(first([['barbarian', 1], ['monk', 1]])).toEqual(['Base', 'Dexterity', 'Constitution']);
    expect(first([['monk', 1], ['barbarian', 1]])).toEqual(['Base', 'Dexterity', 'Wisdom']);
  });

  it('gives a later class only some of its proficiencies', () => {
    expect(sheet(mixed([['wizard', 1], ['fighter', 1]]))).toMatchObject({ armorTraining: ['light', 'medium', 'shield'], weaponTraining: ['simple', 'martial'], savingThrowProficiencies: ['int', 'wis'] });
    expect(sheet(mixed([['wizard', 1], ['barbarian', 1]])).armorTraining).toEqual(['shield']);
    const thief = sheet(mixed([['wizard', 1], ['rogue', 1]]));
    expect(thief.skillProficiencies.length).toBe(sheet(mixed([['wizard', 1]])).skillProficiencies.length + 1);
    expect(thief.tools).toContain('thieves-tools');
  });

  it('follows the 2024 rules on what each class asks and gives', () => {
    interface Listed {
      index: ClassId;
      multi_classing: {
        prerequisites?: Array<{ ability_score: { index: string }; minimum_score: number }>;
        prerequisite_options?: { from: { options: Array<{ ability_score: { index: string } }> } };
        proficiencies: Array<{ index: string }>;
        proficiency_choices?: Array<{ choose: number; from: { options: Array<{ item: { index: string } }> } }>;
      };
    }
    const data = JSON.parse(readFileSync(new URL('../../../../packages/srd-data/data/5e-SRD-Classes.json', import.meta.url), 'utf8')) as Listed[];
    expect(data.map((entry) => entry.index).sort()).toEqual([...CLASS_IDS].sort());
    for (const { index, multi_classing: book } of data) {
      const own = MULTICLASSING[index];
      const asked = book.prerequisites?.length ? book.prerequisites : (book.prerequisite_options?.from.options ?? []);
      expect([...own.primary].sort(), index).toEqual(asked.map((entry) => entry.ability_score.index).sort());
      const gives = [...own.armor.map((kind) => (kind === 'shield' ? 'shields' : `${kind}-armor`)), ...own.weapons.map((kind) => `${kind}-weapons`), ...(own.tools ?? []).map((tool) => `tool-${tool}`)];
      expect(gives.sort(), index).toEqual(book.proficiencies.map((entry) => entry.index).sort());
      const skills = book.proficiency_choices?.find((choice) => choice.from.options.some((option) => option.item?.index.startsWith('skill-')));
      expect(own.skills?.choose, index).toBe(skills?.choose);
      if (own.skills) expect([...own.skills.from].sort(), index).toEqual(skills!.from.options.map((option) => option.item.index.replace('skill-', '')).sort());
    }
  });
});

describe('taking a level in another class', () => {
  const with13 = (classId: ClassId, scores: Partial<CharacterBuild['baseAbilities']>): Character =>
    createCharacter('it', { ...TEST_BUILDS[SAMPLE_OF[classId]], abilityMethod: 'rolled', baseAbilities: { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14, ...scores } }, content);

  it('asks for 13 in the primary ability of both classes', () => {
    const lira = with13('fighter', { int: 12, str: 12, dex: 8 }); // Soldier: STR +2 makes 14
    expect(sheet(lira).abilities).toMatchObject({ str: 14, int: 12 });
    const options = levelUpClasses(lira);
    expect(options.find((option) => option.classId === 'fighter')).toMatchObject({ level: 2 });
    expect(options.find((option) => option.classId === 'wizard')).toMatchObject({ level: 1, lacks: ['wizard'] });
    expect(options.find((option) => option.classId === 'cleric')!.lacks).toBeUndefined();
    expect(() => levelUp(lira, { classId: 'wizard', cantrips: TEST_BUILDS.tavi.cantrips!, spellbook: TEST_BUILDS.tavi.spellbook!, preparedSpells: TEST_BUILDS.tavi.preparedSpells! }, content)).toThrow(/Intelligence 13/);
    // The class it leaves counts too.
    const weak = with13('wizard', { int: 8 });
    expect(levelUpClasses(weak).find((option) => option.classId === 'cleric')!.lacks).toEqual(['wizard']);
  });

  it('asks for the choices of the class it is taken in', () => {
    const lira = mixed([['fighter', 3]]);
    expect(levelUpChoices(lira.build)).toEqual(['feats', 'weaponMasteries']);
    expect(levelUpChoices(lira.build, 'rogue')).toEqual(['classSkills', 'expertise', 'weaponMasteries']);
    expect(levelUpChoices(lira.build, 'cleric')).toEqual(['divineOrder', 'cantrips', 'preparedSpells']);
    expect(levelUpChoices(lira.build, 'wizard')).toEqual(['cantrips', 'spellbook', 'preparedSpells']);
    const both = mixed([['fighter', 3], ['wizard', 2]]);
    expect(levelUpChoices(both.build, 'wizard')).toContain('spellbook');
    expect(levelUpChoices(both.build, 'fighter')).toEqual(['feats', 'weaponMasteries']);
  });

  it('ends at level 20 for all classes together', () => {
    const both = mixed([['fighter', 10], ['rogue', 10]]);
    expect(both.build.level).toBe(20);
    expect(() => levelUp(both, { classId: 'rogue' }, content)).toThrow(/Level 20/);
  });

  it('refuses levels that do not add up, a class listed twice and one that does not exist', () => {
    const both = mixed([['fighter', 2], ['rogue', 2]]);
    const [rogue] = both.build.classes!;
    const codes = (changes: Partial<CharacterBuild>): string[] => validateBuild({ ...both.build, ...changes }, content).map((issue) => issue.code);
    expect(codes({})).toEqual([]);
    expect(codes({ level: 2 })).toEqual(['class-levels']);
    expect(codes({ classes: [rogue!, rogue!], level: 6 })).toEqual(['class-twice']);
    expect(codes({ classes: [{ ...rogue!, classId: 'fighter' }] })).toEqual(['class-twice']);
    expect(codes({ classes: [{ ...rogue!, classId: 'pirate' as ClassId }] })).toEqual(['class-unknown']);
  });

  it('leaves a character without other classes as it is', () => {
    const lira = hero('lira', 5);
    expect(lira.build.classes).toBeUndefined();
    expect(sheet(lira).classes).toBeUndefined();
    expect(classLine(sheet(lira))).toBe('Fighter');
  });

  it('makes every pair of classes a legal character, in both orders', () => {
    for (const first of CLASS_IDS) {
      for (const second of CLASS_IDS) {
        if (first === second) continue;
        const both = mixed([[first, 6], [second, 6]]);
        expect(validateBuild(both.build, content), `${first} / ${second}`).toEqual([]);
        expect(view(both), `${first} / ${second}`).toMatchObject({ hitDice: hitDiceOf(sheet(both)) });
      }
    }
  });
});

describe('resting with several classes', () => {
  it('gives the slots of Pact Magic back on a Short Rest, and no others', () => {
    const both = { ...mixed([['warlock', 3], ['sorcerer', 3]]), slotsUsed: [2, 3] };
    const rested = shortRest(both, content, noDice, {});
    expect(rested.character.slotsUsed).toEqual([2, 1]);
    expect(longRest(both, content).character.slotsUsed).toEqual([]);
  });

  it('spends the biggest Hit Point Dice first', () => {
    const both = { ...mixed([['fighter', 3], ['wizard', 2]]), hp: 1 };
    const con = 2;
    const rest = shortRest(both, content, fixedRng([10, 10, 10, 6]), { hitDice: 4 });
    expect(rest.hitDiceRolls).toEqual([10 + con, 10 + con, 10 + con, 6 + con]);
    expect(rest.character.hitDiceSpent).toBe(4);
  });

  it('recovers slots by the level in the class that recovers them', () => {
    // A level 2 Wizard recovers one level of slots, whatever its other levels are.
    const both = { ...mixed([['cleric', 6], ['wizard', 2]]), slotsUsed: [2, 2] };
    expect(shortRest(both, content, noDice, { slotRecovery: [1] }).character.slotsUsed).toEqual([1, 2]);
    expect(() => shortRest(both, content, noDice, { slotRecovery: [2] })).toThrow(/combined/);
  });

  it('changes the prepared spells of each class from its own list', () => {
    const both = longRest(mixed([['cleric', 3], ['wizard', 3]]), content).character;
    expect(spellChanges(both).map((change) => change.classId)).toEqual(['cleric', 'wizard']);
    const book = both.build.classes![0]!.spellbook!;
    const others = [...both.build.classes![0]!.preparedSpells!.slice(1), book.find((index) => !both.build.classes![0]!.preparedSpells!.includes(index))!];
    const changed = changePreparedSpells(both, content, others, 'wizard');
    expect(changed.build.classes![0]!.preparedSpells).toEqual(others);
    expect(changed.build.preparedSpells).toEqual(both.build.preparedSpells);
    // The other class still has its change, and this one does not.
    expect(spellChanges(changed).map((change) => change.classId)).toEqual(['cleric']);
    expect(() => changePreparedSpells(both, content, others, 'cleric')).toThrow();
  });
});

describe('fighting with several classes', () => {
  it('attacks twice and casts with Intelligence', () => {
    const both = mixed([['fighter', 5], ['wizard', 3]]);
    const enc = against(both);
    const swing = act(enc, hit('fighter-wizard', 'o1', 'greatsword'), d20s([15]));
    expect(swing.encounter.combatants['fighter-wizard']!.turn).toMatchObject({ actions: 0, attacksLeft: 1 });
    const burned = act(enc, cast('fighter-wizard', 'burning-hands', { slotLevel: 2, targets: ['o1'] }), d20s([5]));
    expect(saveOf(burned)).toMatchObject({ dc: 13 });
    expect(burned.encounter.combatants['fighter-wizard']!.slots).toEqual([4, 1]);
  });

  it('casts the spells of each class with its own ability', () => {
    const both = mixed([['cleric', 3], ['bard', 3]], { baseAbilities: { str: 14, dex: 14, con: 14, int: 14, wis: 16, cha: 13 } });
    const spells = sheet(both).spells;
    const wis = spells.find((spell) => spell.index === 'sacred-flame')!;
    const cha = spells.find((spell) => spell.index === 'vicious-mockery')!;
    expect(wis).toMatchObject({ of: 'cleric', ability: 'wis' });
    expect(cha).toMatchObject({ of: 'bard', ability: 'cha' });
    const enc = against(both);
    expect(saveOf(act(enc, cast('cleric-bard', 'sacred-flame', { targets: ['o1'] }), d20s([5])))).toMatchObject({ dc: inClass(both, 'cleric').spellcasting!.saveDc });
    expect(saveOf(act(enc, cast('cleric-bard', 'vicious-mockery', { targets: ['o1'] }), d20s([5])))).toMatchObject({ dc: inClass(both, 'bard').spellcasting!.saveDc });
  });

  it('smites with the slots of a Sorcerer', () => {
    const both = mixed([['paladin', 2], ['sorcerer', 3]]);
    const enc = against(both);
    const smite = turnOptions(enc, 'paladin-sorcerer').attacks.find((attack) => attack.weapon === 'longsword')!.onHit!.find((spell) => spell.spell === 'divine-smite')!;
    expect(smite.slotLevels).toEqual([1, 2]);
    const struck = act(enc, hit('paladin-sorcerer', 'o1', 'longsword', { onHit: { spell: 'divine-smite', slotLevel: 2 } }), d20s([15], 4));
    expect(struck.encounter.combatants['paladin-sorcerer']!.slots).toEqual([4, 2]);
    expect(eventsOf(struck.events, 'damage')[0]!.parts.some((part) => part.dice === '3d8')).toBe(true);
  });

  it('counts a feature by the level in its class', () => {
    const both = { ...mixed([['fighter', 2], ['cleric', 6]]), hp: 5 };
    const healed = act(against(both), use('fighter-cleric', 'second-wind'), fixedRng([4]));
    expect(eventsOf(healed.events, 'heal')[0]).toMatchObject({ amount: 6 }); // 4 + Fighter level 2
    // Lay On Hands: five for each Paladin level.
    expect(view(mixed([['paladin', 3], ['warlock', 5]])).resources).toMatchObject({ 'lay-on-hands': 15 });
    // Cantrips grow with the character.
    const enc = against(mixed([['wizard', 2], ['fighter', 3]]));
    expect(eventsOf(act(enc, cast('wizard-fighter', 'fire-bolt', { targets: ['o1'] }), d20s([15], 5)).events, 'damage')[0]!.parts[0]!.dice).toBe('2d10');
  });

  it('turns undead with Wisdom and abjures with Charisma, from one pool', () => {
    const both = mixed([['cleric', 3], ['paladin', 9]], { baseAbilities: { str: 14, dex: 14, con: 14, int: 14, wis: 16, cha: 13 } });
    expect(view(both).resources['channel-divinity']).toBe(4); // two of the Cleric, two of the Paladin
    const enc = against(both, 'skeleton');
    const wis = inClass(both, 'cleric').spellcasting!.saveDc;
    const cha = inClass(both, 'paladin').spellcasting!.saveDc;
    expect(wis).not.toBe(cha);
    expect(saveOf(act(enc, use('cleric-paladin', 'turn-undead'), d20s([3])))).toMatchObject({ dc: wis });
    expect(saveOf(act(enc, use('cleric-paladin', 'abjure-foes', { targets: ['o1'] }), d20s([3])))).toMatchObject({ dc: cha });
  });

  it('does not rage in Heavy armor', () => {
    const both = mixed([['fighter', 1], ['barbarian', 1]]);
    const mailed = against(both);
    expect(featuresOf(mailed, 'fighter-barbarian')).not.toContain('rage');
    expect(code(() => act(mailed, use('fighter-barbarian', 'rage')))).toBe('heavy-armor');
    const bare = against({ ...both, equipped: { shield: false } });
    expect(featuresOf(bare, 'fighter-barbarian')).toContain('rage');
  });

  it('sneaks with the dice of its Rogue levels and surges with its Fighter levels', () => {
    const both = mixed([['rogue', 3], ['fighter', 2]]);
    expect(sheet(both).sneakAttackDice).toBe(2);
    expect(featuresOf(against(both), 'rogue-fighter')).toContain('action-surge');
  });

  it('keeps Magical Cunning to the slots of Pact Magic', () => {
    const both = { ...mixed([['warlock', 3], ['sorcerer', 5]]), slotsUsed: [4, 2] };
    const before = pc(both);
    // Two of five slots of level 2 are gone: those of Pact Magic.
    expect(before.slots).toEqual([0, 3, 2]);
    const again = { ...both, slotsUsed: [4, 0] };
    expect(code(() => act(against(again), use('warlock-sorcerer', 'magical-cunning')))).not.toBe('no error');
  });
});

describe('what stays the same', () => {
  it('rolls the same dice for a character whose classes are not listed', () => {
    const lira = hero('lira', 5);
    const rest = (character: Character) => shortRest({ ...character, hp: 1 }, content, seededRng(3), { hitDice: 3 });
    expect(rest({ ...lira, build: { ...lira.build, classes: [] } }).hitDiceRolls).toEqual(rest(lira).hitDiceRolls);
  });
});
