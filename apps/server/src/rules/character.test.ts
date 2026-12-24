import {
  CLASSES,
  CLASS_IDS,
  LANGUAGE_IDS,
  MAX_LEVEL,
  SPECIES,
  STANDARD_LANGUAGES,
  BuildError,
  characterView,
  createCharacter,
  deriveSheet,
  equip,
  implementedFeatures,
  languageName,
  levelUp,
  levelUpChoices,
  validateBuild,
  SUPPORTED_SPELLS,
  type CharacterBuild,
} from '@dnd/rules-engine';
import { classLevel as srdClassLevel, featuresUpToLevel, getClassDef, loadSrd } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { SAMPLE_BUILDS } from '../sample-party.ts';
import { content, hero, TEST_BUILDS, VARIANT_IDS, type HeroId } from './helpers.ts';

describe('character creation', () => {
  it('accepts the four sample builds', () => {
    for (const build of Object.values(SAMPLE_BUILDS)) expect(validateBuild(build, content)).toEqual([]);
  });

  it('works out a level 1 Fighter', () => {
    const view = characterView(hero('lira'), content);
    expect(view.sheet.abilities).toMatchObject({ str: 17, con: 15 });
    expect(view.hpMax).toBe(12); // d10 + CON 2
    expect(view.armorClass).toBe(17); // Chain Mail 16 + Defense
    expect(view.sheet.proficiencyBonus).toBe(2);
    expect(view.sheet.savingThrows).toMatchObject({ str: 5, con: 4, dex: 1 });
    expect(view.sheet.skills.athletics).toBe(5);
    expect(view.sheet.feats).toEqual(['savage-attacker', 'alert']);
    expect(view.resources).toEqual({ 'second-wind': 2 });
    const greatsword = view.attacks.find((attack) => attack.name === 'Greatsword');
    expect(greatsword).toMatchObject({ attackBonus: 5, damageDice: '2d6', damageModifier: 3 });
  });

  it('works out a level 1 Rogue, Cleric and Wizard', () => {
    const doran = characterView(hero('doran'), content);
    expect(doran.sheet.skills.stealth).toBe(7); // DEX 3 + Expertise 4
    expect(doran.sheet.sneakAttackDice).toBe(1);
    expect(doran.sheet.initiativeBonus).toBe(5); // DEX 3 + Alert

    const maren = characterView(hero('maren'), content);
    expect(maren.hpMax).toBe(11); // d8 + CON 2 + Dwarven Toughness
    expect(maren.armorClass).toBe(14); // Chain Shirt 13 + DEX -1 + Shield 2
    expect(maren.sheet.spellcasting).toMatchObject({ ability: 'wis', saveDc: 13, attackBonus: 5 });
    expect(maren.slots).toEqual([2]);
    expect(maren.sheet.resistances).toContain('poison');
    expect(maren.sheet.spells.find((spell) => spell.index === 'shield-of-faith')).toMatchObject({ source: 'feat' });

    const tavi = characterView(hero('tavi'), content);
    expect(tavi.hpMax).toBe(8);
    expect(tavi.sheet.spellcasting).toMatchObject({ ability: 'int', saveDc: 13 });
    expect(tavi.sheet.spellbook).toHaveLength(6);
    expect(tavi.sheet.spells.map((spell) => spell.index)).toContain('prestidigitation'); // High Elf
  });

  it('reports what is wrong with a build', () => {
    const codes = (change: Partial<CharacterBuild>, base: CharacterBuild = SAMPLE_BUILDS.lira) =>
      validateBuild({ ...base, ...change }, content).map((issue) => issue.code);
    expect(codes({ baseAbilities: { str: 18, dex: 13, con: 14, int: 8, wis: 12, cha: 10 } })).toContain('not-standard-array');
    expect(codes({ classSkills: ['athletics', 'perception'] })).toContain('skill-duplicate');
    expect(codes({ fightingStyle: undefined })).toContain('fighting-style');
    expect(codes({ backgroundIncreases: { str: 2, wis: 1 } })).toContain('increase-ability');
    expect(codes({ weaponMasteries: ['greatsword', 'javelin'] })).toContain('mastery-count');
    expect(codes({ humanFeat: undefined })).toContain('feat-missing');
    expect(codes({ spellbook: ['magic-missile'] }, SAMPLE_BUILDS.tavi)).toContain('spellbook');
    expect(codes({ preparedSpells: ['bless', 'cure-wounds', 'healing-word', 'fire-bolt'] }, SAMPLE_BUILDS.maren)).toContain('prepared');
    expect(() => createCharacter('x', { ...SAMPLE_BUILDS.lira, name: '' }, content)).toThrow(BuildError);
  });

  it('derives a sheet from a half-finished build without throwing', () => {
    const draft = { name: 'Taslak', classId: 'wizard', level: 1, speciesId: 'elf', backgroundId: 'sage' } as CharacterBuild;
    expect(deriveSheet(draft, content).className).toBe('Wizard');
    expect(validateBuild(draft, content).length).toBeGreaterThan(0);
  });

  it('swaps armor and refuses armor the class is not trained in', () => {
    const lira = hero('lira');
    equip(lira, { armor: null }, content);
    expect(characterView(lira, content).armorClass).toBe(11); // 10 + DEX 1, Defense needs armor
    const tavi = hero('tavi');
    tavi.inventory.push({ index: 'chain-mail', count: 1 });
    expect(() => equip(tavi, { armor: 'chain-mail' }, content)).toThrow(/no training/);
  });
});

describe('languages', () => {
  const languages = (build: CharacterBuild) => deriveSheet(build, content).languages;

  it('gives a character Common, the two it chose, and the secret tongue of its class', () => {
    expect(languages({ ...SAMPLE_BUILDS.lira, languages: ['giant', 'orc'] })).toEqual(['common', 'giant', 'orc']);
    // Doran is a Rogue, Yaren a Druid.
    expect(languages({ ...SAMPLE_BUILDS.doran, languages: ['halfling', 'goblin'] })).toEqual(['common', 'halfling', 'goblin', 'thieves-cant']);
    expect(hero('yaren').build.classId).toBe('druid');
    expect(deriveSheet(hero('yaren').build, content).languages).toContain('druidic');
  });

  it('lets the species speak for a character made before languages were chosen', () => {
    expect(SAMPLE_BUILDS.lira.languages).toBeUndefined();
    expect(validateBuild(SAMPLE_BUILDS.lira, content)).toEqual([]);
    expect(languages({ ...SAMPLE_BUILDS.lira, speciesId: 'dwarf' })).toEqual(['common', 'dwarvish', 'giant']);
    for (const species of Object.values(SPECIES)) {
      expect(species.languages.every((id) => STANDARD_LANGUAGES.includes(id)) && species.languages[0] !== species.languages[1], species.id).toBe(true);
    }
  });

  it('accepts two different standard languages and nothing else', () => {
    const codes = (picked: string[]) => validateBuild({ ...SAMPLE_BUILDS.lira, languages: picked }, content).map((issue) => issue.code);
    expect(codes(['elvish', 'common-sign-language'])).toEqual([]);
    expect(codes(['elvish', 'dwarvish', 'giant'])).toEqual(['languages']);
    expect(codes(['elvish'])).toEqual(['languages']);
    expect(codes(['elvish', 'elvish'])).toEqual(['languages']);
    // Common is there anyway; Infernal is rare; Klingon is not in the rules.
    expect(codes(['common', 'elvish'])).toEqual(['languages']);
    expect(codes(['infernal', 'elvish'])).toEqual(['languages']);
    expect(codes(['klingon', 'elvish'])).toEqual(['languages']);
  });

  it('knows the languages of the rules data, the standard and the rare', () => {
    const data = loadSrd('languages') as unknown as Array<{ index: string; name: string; is_rare: boolean }>;
    expect(Object.fromEntries(data.map((entry) => [entry.index, entry.name]))).toEqual(Object.fromEntries(LANGUAGE_IDS.map((id) => [id, languageName(id)])));
    // The data files list Druidic among the standard languages; the rules count it, like Thieves' Cant, as a secret one.
    const rare = data.filter((entry) => entry.is_rare || entry.index === 'druidic').map((entry) => entry.index);
    expect(LANGUAGE_IDS.filter((id) => id !== 'common' && !STANDARD_LANGUAGES.includes(id))).toEqual(rare);
  });
});

describe('levelling up', () => {
  it('needs enough Experience Points', () => {
    const lira = hero('lira');
    expect(characterView(lira, content)).toMatchObject({ canLevelUp: false, xpForNextLevel: 300 });
    lira.xp = 300;
    expect(characterView(lira, content).canLevelUp).toBe(true);
  });

  it('takes a Fighter to level 3', () => {
    const view = characterView(hero('lira', 3), content);
    expect(view.sheet.level).toBe(3);
    expect(view.hpMax).toBe(12 + 2 * 8); // 6 + CON 2 per level
    expect(view.sheet.features).toEqual(expect.arrayContaining(['action-surge', 'tactical-mind', 'improved-critical', 'remarkable-athlete']));
    expect(view.sheet.subclassId).toBe('champion');
    expect(view.resources).toMatchObject({ 'second-wind': 2, 'action-surge': 1 });
    expect(view.xp).toBe(900);
  });

  it('takes a Rogue, a Cleric and a Wizard to level 3', () => {
    const doran = characterView(hero('doran', 3), content);
    expect(doran.sheet.sneakAttackDice).toBe(2);
    expect(doran.sheet.features).toEqual(expect.arrayContaining(['cunning-action', 'steady-aim', 'fast-hands']));

    const maren = characterView(hero('maren', 3), content);
    expect(maren.slots).toEqual([4, 2]);
    expect(maren.resources['channel-divinity']).toBe(2);
    const marenSpells = maren.sheet.spells.map((spell) => spell.index);
    expect(marenSpells).toEqual(expect.arrayContaining(['aid', 'bless', 'cure-wounds', 'lesser-restoration', 'spiritual-weapon']));

    const tavi = characterView(hero('tavi', 3), content);
    expect(tavi.slots).toEqual([4, 2]);
    expect(tavi.sheet.spellbook).toHaveLength(12);
    expect(tavi.sheet.skillExpertise).toContain('arcana'); // Scholar
  });

  it('asks only for the choices the new level brings, and checks them', () => {
    expect(levelUpChoices(SAMPLE_BUILDS.lira)).toEqual([]);
    expect(levelUpChoices(SAMPLE_BUILDS.tavi)).toEqual(['scholarSkill', 'spellbook', 'preparedSpells']);
    expect(() => levelUp(hero('tavi'), {}, content)).toThrow(BuildError);
    expect(() => levelUp(hero('lira', MAX_LEVEL), {}, content)).toThrow(/highest level/);
  });
});

describe('engine class tables against the SRD data', () => {
  it('agree on hit die, spell slots, cantrips and prepared spells for every level', () => {
    for (const classId of CLASS_IDS) {
      const engine = CLASSES[classId];
      const srd = getClassDef(classId);
      expect(engine.hitDie, classId).toBe(srd.hitDie);
      for (let level = 1; level <= MAX_LEVEL; level += 1) {
        const row = engine.levels[level - 1]!;
        const data = srdClassLevel(classId, level).spellcasting;
        if (!data) {
          expect(row.spellSlots, `${classId} ${level}`).toBeUndefined();
          continue;
        }
        expect(row.cantrips, `${classId} ${level} cantrips`).toBe(data.cantripsKnown);
        expect(row.preparedSpells, `${classId} ${level} prepared`).toBe(data.preparedSpells);
        const slots = [...data.slots];
        while (slots.at(-1) === 0) slots.pop();
        expect([...(row.spellSlots ?? [])], `${classId} ${level} slots`).toEqual(slots);
      }
    }
  });

  it('agree on which feature arrives at which level, for every class and subclass', () => {
    // SRD entries that are a heading for choices or a note rather than a rule of their own.
    const notRules = /-(subclass|subclass-feature|ability-score-improvement|epic-boon)$/;
    for (const classId of CLASS_IDS) {
      for (const subclass of CLASSES[classId].subclasses) {
        const implemented = implementedFeatures().filter((entry) => entry.classId === classId && (entry.subclassId ?? subclass.id) === subclass.id);
        const byIndex = new Map(implemented.map((entry) => [entry.srdIndex, entry.level]));
        const srd = new Map<string, number>();
        for (let level = 1; level <= MAX_LEVEL; level += 1) {
          for (const feature of featuresUpToLevel(classId, level, subclass.id)) {
            if (!srd.has(feature.index)) srd.set(feature.index, level);
          }
        }
        for (const [index, level] of byIndex) expect(srd.get(index), `${index} in the SRD`).toBe(level);
        const missing = [...srd.keys()].filter((index) => !byIndex.has(index) && !notRules.test(index));
        expect(missing, `${subclass.id}: SRD features without mechanics`).toEqual([]);
      }
    }
  });

  it('has an SRD entry for every spell with mechanics and every item in a starting kit', () => {
    for (const index of SUPPORTED_SPELLS) expect(content.spell(index), index).toBeDefined();
    const weaponsAndArmor = ['chain-mail', 'greatsword', 'flail', 'javelin', 'leather-armor', 'dagger', 'shortsword', 'shortbow', 'chain-shirt', 'shield', 'mace', 'quarterstaff', 'spear'];
    for (const index of weaponsAndArmor) expect(content.weapon(index) ?? content.armor(index), index).toBeDefined();
  });
});

describe('what the character panel is told', () => {
  const idsOf = (view: ReturnType<typeof characterView>) => view.automatic.map((entry) => entry.id);

  it('names every item and says what the character can put on', () => {
    const tavi = hero('tavi', 1);
    tavi.inventory.push({ index: 'chain-mail', count: 1 }, { index: 'studded-leather-armor', count: 1 }, { index: 'shield', count: 1 });
    const inventory = characterView(tavi, content).inventory;
    const item = (index: string) => inventory.find((entry) => entry.index === index)!;
    expect(item('spellbook').name).toBe('Spellbook');
    expect(item('dagger')).toEqual({ index: 'dagger', key: 'dagger', count: 2, name: 'Dagger' });
    // A Wizard has no armor training: the armor is described, and there is nothing to wear.
    expect(item('chain-mail').armor).toMatchObject({ category: 'heavy', baseAc: 16 });
    expect(item('chain-mail').wear).toBeUndefined();
    expect(item('shield').wear).toBeUndefined();

    const maren = hero('maren', 1);
    maren.equipped = { shield: false };
    const worn = characterView(maren, content);
    // Dexterity 8: Armor Class 9 with nothing on.
    expect(worn.armorClass).toBe(9);
    expect(worn.inventory.find((entry) => entry.index === 'chain-shirt')).toMatchObject({ wear: 'armor', armorClass: 12 });
    expect(worn.inventory.find((entry) => entry.index === 'shield')).toMatchObject({ wear: 'shield', armorClass: 11 });
  });

  it('lists only the automatics the character has, with the default worked in', () => {
    expect(idsOf(characterView(hero('lira', 1), content))).toEqual(['autoOpportunityAttack', 'autoInspiration']);
    expect(idsOf(characterView(hero('lira', 9), content))).toEqual(['autoOpportunityAttack', 'autoTacticalMind', 'autoInspiration', 'autoIndomitable']);
    expect(idsOf(characterView(hero('tavi', 5), content))).toContain('autoShield');
    expect(idsOf(characterView(hero('lira-tactician', 5), content))).toContain('parry');
    expect(idsOf(characterView(hero('aldric-protector', 5), content))).toContain('protection');
    expect(idsOf(characterView(hero('lira-polearm', 8), content))).toEqual(expect.arrayContaining(['lucky', 'interception', 'reactive-strike', 'sentinel']));

    const lira = hero('lira', 9);
    lira.settings = { ...lira.settings, autoIndomitable: false, autoOpportunityAttack: false };
    const state = Object.fromEntries(characterView(lira, content).automatic.map((entry) => [entry.id, entry.on]));
    expect(state).toEqual({ autoOpportunityAttack: false, autoTacticalMind: true, autoInspiration: true, autoIndomitable: false });

    const parrying = hero('lira-tactician', 5);
    parrying.settings = { ...parrying.settings, reactions: { parry: false } };
    expect(characterView(parrying, content).automatic.find((entry) => entry.id === 'parry')).toEqual({ id: 'parry', on: false, ask: false });
  });

  it('offers Combat Inspiration to everyone at a table with a Valor Bard', () => {
    const lira = hero('lira', 5);
    const bard = hero('melis-valor', 5);
    expect(idsOf(characterView(lira, content))).not.toContain('combat-inspiration');
    expect(idsOf(characterView(lira, content, [lira, bard]))).toContain('combat-inspiration');
    expect(idsOf(characterView(bard, content, [lira, bard]))).toContain('combat-inspiration');
  });
});

describe('where the Armor Class comes from', () => {
  const view = (id: HeroId, level: number, change: (character: ReturnType<typeof hero>) => void = () => {}) => {
    const character = hero(id, level);
    change(character);
    return characterView(character, content);
  };
  const names = (v: ReturnType<typeof view>) => v.armorClassFrom!.parts.map((part) => `${part.label} ${part.value}`);

  it('names the parts, and they add up to the Armor Class of every hero', () => {
    for (const id of [...(Object.keys(TEST_BUILDS) as HeroId[]), ...VARIANT_IDS]) {
      const v = view(id, 12);
      expect(v.armorClassFrom!.parts.reduce((sum, part) => sum + part.value, 0), id).toBe(v.armorClass);
      expect(v.armorClassFrom!.parts.every((part) => part.value !== 0), id).toBe(true);
    }
    // A Monk: 10, Dexterity and Wisdom. A weapon in hand changes nothing.
    const monk = view('suna', 1);
    expect([monk.armorClass, monk.armorClassFrom!.feature, names(monk)]).toEqual([15, 'unarmored-defense', ['Base 10', 'Dexterity 3', 'Wisdom 2']]);
    expect(monk.attacks.length).toBeGreaterThan(1);
    // A Barbarian carries a Shield with its Unarmored Defense.
    const barbarian = view('korg', 12, (c) => void (c.equipped = { shield: true }));
    expect([barbarian.armorClassFrom!.feature, names(barbarian)]).toEqual(['unarmored-defense', ['Base 10', 'Dexterity 1', 'Constitution 4', 'Shield 2']]);
  });

  it('says which feature that asks for no armor is at work, and what is worn that stops it', () => {
    expect(view('suna', 2).unarmored).toEqual([
      { feature: 'unarmored-defense', on: true },
      { feature: 'martial-arts', on: true },
      { feature: 'unarmored-movement', on: true },
    ]);
    // A Shield stops all three for a Monk, and counts for its own 2.
    const shielded = view('suna', 2, (c) => void (c.equipped = { shield: true }));
    expect([shielded.armorClass, shielded.armorClassFrom!.feature, names(shielded)]).toEqual([15, undefined, ['Base 10', 'Dexterity 3', 'Shield 2']]);
    expect(shielded.unarmored).toEqual(['unarmored-defense', 'martial-arts', 'unarmored-movement'].map((feature) => ({ feature, on: false, blockedBy: ['shield'] })));
    const armored = view('suna', 2, (c) => void (c.equipped = { armor: 'leather-armor', shield: true }));
    expect([armored.armorClass, names(armored)]).toEqual([16, ['Leather Armor 11', 'Dexterity 3', 'Shield 2']]);
    expect(armored.unarmored!.map((entry) => entry.blockedBy)).toEqual([['armor', 'shield'], ['armor', 'shield'], ['armor', 'shield']]);
    // Mage Armor gives more than this Monk's Wisdom: nothing is in the way, and Unarmored Defense is not what counts.
    const warded = view('suna', 2, (c) => void (c.longEffects = [{ id: 'mage-armor' }]));
    expect([warded.armorClass, names(warded), warded.unarmored![0]]).toEqual([16, ['Mage Armor 13', 'Dexterity 3'], { feature: 'unarmored-defense', on: false }]);
    // A Barbarian's Shield stops nothing; armor does.
    expect(view('korg', 12, (c) => void (c.equipped = { shield: true })).unarmored).toEqual([{ feature: 'unarmored-defense', on: true }]);
    expect(view('korg', 12, (c) => void (c.equipped = { armor: 'leather-armor', shield: false })).unarmored).toEqual([{ feature: 'unarmored-defense', on: false, blockedBy: ['armor'] }]);
    // A character with no such feature has no list.
    expect(view('lira', 5).unarmored).toBeUndefined();
  });
});
