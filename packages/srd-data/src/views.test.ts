import { parseDice } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import {
  STAGE1,
  allArmor,
  allBackgroundDefs,
  allClassDefs,
  allEquipment,
  allMonsters,
  allSpeciesDefs,
  allSpells,
  allWeapons,
  classLevel,
  equipmentInCategory,
  featsOfType,
  featuresUpToLevel,
  findArmor,
  findEquipment,
  findFeat,
  findSrd,
  findWeapon,
  formatChallenge,
  getBackgroundDef,
  getClassDef,
  getEquipment,
  getMonster,
  getSpeciesDef,
  getSpell,
  monstersByChallenge,
  spellsForClass,
  srdContent,
  stage1Classes,
  stage1Features,
  stage1Spells,
  type EquipmentOption,
} from './index.ts';

function expectOptionsResolve(owner: string, options: EquipmentOption[]): void {
  expect(options.length, owner).toBeGreaterThanOrEqual(2);
  for (const option of options) {
    for (const item of option.items) expect(findEquipment(item.index), `${owner}: ${item.index}`).toBeDefined();
    for (const pick of option.picks) {
      expect(pick.categories.length, `${owner}: ${pick.description}`).toBeGreaterThan(0);
      for (const category of pick.categories) {
        expect(equipmentInCategory(category).length, `${owner}: ${category}`).toBeGreaterThan(0);
      }
    }
  }
  // The last alternative is always "take gold instead".
  const gold = options.at(-1)!;
  expect(gold.items).toEqual([]);
  expect(gold.gp).toBeGreaterThan(0);
}

describe('weapons and armor', () => {
  it('converts every weapon to the engine shape', () => {
    const weapons = allWeapons();
    expect(weapons).toHaveLength(38);
    for (const weapon of weapons) {
      expect(() => parseDice(weapon.damageDice), weapon.index).not.toThrow();
      expect(weapon.ranged ? weapon.range : weapon.reach, weapon.index).toBeDefined();
      if (weapon.properties.includes('thrown')) expect(weapon.range, weapon.index).toBeDefined();
      if (weapon.properties.includes('versatile')) expect(weapon.versatileDice, weapon.index).toBeDefined();
      if (weapon.properties.includes('ammunition')) {
        expect(findEquipment(weapon.ammunition!), weapon.index).toBeDefined();
      }
    }
  });

  it('reads the details of known weapons', () => {
    expect(findWeapon('longsword')).toMatchObject({
      category: 'martial',
      ranged: false,
      damageDice: '1d8',
      damageType: 'slashing',
      versatileDice: '1d10',
      properties: ['versatile'],
      mastery: 'sap',
      reach: 5,
    });
    expect(findWeapon('dagger')).toMatchObject({ range: { normal: 20, long: 60 }, ranged: false });
    expect(findWeapon('longbow')).toMatchObject({ ranged: true, range: { normal: 150, long: 600 }, ammunition: 'arrows' });
    expect(findWeapon('glaive')?.reach).toBe(10);
    expect(findWeapon('chain-mail')).toBeUndefined();
  });

  it('converts every armor to the engine shape', () => {
    expect(allArmor()).toHaveLength(13);
    expect(findArmor('leather-armor')).toMatchObject({ category: 'light', baseAc: 11, dexBonus: true });
    expect(findArmor('leather-armor')?.maxDexBonus).toBeUndefined();
    expect(findArmor('breastplate')).toMatchObject({ category: 'medium', baseAc: 14, dexBonus: true, maxDexBonus: 2 });
    expect(findArmor('chain-mail')).toMatchObject({
      category: 'heavy',
      baseAc: 16,
      dexBonus: false,
      strMinimum: 13,
      stealthDisadvantage: true,
    });
    expect(findArmor('chain-mail')?.maxDexBonus).toBeUndefined();
    expect(findArmor('shield')).toMatchObject({ category: 'shield', baseAc: 2 });
    expect(findArmor('longsword')).toBeUndefined();
  });

  it('describes packs, tools and prices', () => {
    expect(allEquipment()).toHaveLength(182);
    const pack = findEquipment('dungeoneer-pack')!;
    expect(pack.kind).toBe('pack');
    for (const item of pack.contents!) expect(findEquipment(item.index), item.index).toBeDefined();
    expect(findEquipment('thieves-tools')).toMatchObject({
      kind: 'tool',
      costGp: 25,
      tool: { ability: 'dex', uses: [{ name: 'Pick a lock', dc: 15 }, { name: 'Disarm a trap', dc: 15 }] },
    });
    expect(findEquipment('arrows')).toMatchObject({ kind: 'ammunition', bundleSize: 20 });
  });
});

describe('classes', () => {
  it('builds all twelve classes with twenty levels each', () => {
    const classes = allClassDefs();
    expect(classes).toHaveLength(12);
    for (const def of classes) {
      expect(def.levels.map((entry) => entry.level), def.index).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
      expect(def.savingThrows, def.index).toHaveLength(2);
      expect(def.skillChoices.choose, def.index).toBeGreaterThanOrEqual(2);
      expect(def.skillChoices.from.length, def.index).toBeGreaterThan(def.skillChoices.choose);
      expect(def.subclasses.length, def.index).toBeGreaterThan(0);
      expectOptionsResolve(def.index, def.startingEquipment);
    }
  });

  it('reads the stage 1 class tables', () => {
    expect(getClassDef('fighter')).toMatchObject({
      hitDie: 10,
      primaryAbilities: ['str', 'dex'],
      primaryAbilityMode: 'any',
      savingThrows: ['str', 'con'],
      armorTraining: ['light', 'medium', 'heavy', 'shields'],
      weaponCategories: ['simple', 'martial'],
    });
    expect(getClassDef('rogue')).toMatchObject({ hitDie: 8, savingThrows: ['dex', 'int'], toolProficiencies: ['thieves-tools'] });
    expect(getClassDef('rogue').skillChoices.choose).toBe(4);
    expect(getClassDef('cleric')).toMatchObject({ hitDie: 8, savingThrows: ['wis', 'cha'], spellcasting: { ability: 'wis' } });
    expect(getClassDef('wizard')).toMatchObject({ hitDie: 6, savingThrows: ['int', 'wis'], spellcasting: { ability: 'int' } });
    expect(getClassDef('fighter').spellcasting).toBeUndefined();

    expect(classLevel('wizard', 1).spellcasting).toEqual({ cantripsKnown: 3, preparedSpells: 4, slots: [2, 0, 0, 0, 0, 0, 0, 0, 0] });
    expect(classLevel('cleric', 3).spellcasting).toEqual({ cantripsKnown: 3, preparedSpells: 6, slots: [4, 2, 0, 0, 0, 0, 0, 0, 0] });
    expect(classLevel('fighter', 1).classSpecific).toEqual({ second_wind_uses: 2, weapon_mastery: 3 });
    expect(classLevel('rogue', 3).classSpecific).toEqual({ sneak_attack: { dice_count: 2, dice_value: 6 } });
    expect(classLevel('cleric', 2).classSpecific).toEqual({ channel_divinity_charges: 2 });
    for (const level of [1, 2, 3]) expect(classLevel('fighter', level).proficiencyBonus).toBe(2);
    expect(classLevel('fighter', 5).proficiencyBonus).toBe(3);
    expect(() => classLevel('fighter', 21)).toThrow(RangeError);
  });

  it('lists features by level, with the subclass when one is named', () => {
    expect(featuresUpToLevel('fighter', 1).map((f) => f.index)).toEqual([
      'fighter-fighting-style',
      'fighter-second-wind',
      'fighter-weapon-mastery',
    ]);
    const thief = featuresUpToLevel('rogue', 3, 'thief');
    expect(thief.map((f) => f.index)).toContain('thief-fast-hands');
    expect(thief.find((f) => f.index === 'thief-fast-hands')).toMatchObject({ level: 3, subclassIndex: 'thief' });
    expect(featuresUpToLevel('rogue', 2, 'thief').some((f) => f.subclassIndex)).toBe(false);
    expect(() => featuresUpToLevel('rogue', 3, 'champion')).toThrow();
    for (const feature of thief) expect(feature.description.length, feature.index).toBeGreaterThan(20);
  });

  it('scopes stage 1', () => {
    expect(stage1Classes().map((c) => c.index)).toEqual([...STAGE1.classes]);
    for (const def of stage1Classes()) expect(def.levels).toHaveLength(3);
    expect(stage1Features('fighter').map((f) => f.index)).toContain('champion-improved-critical');
    expect(stage1Spells('fighter')).toEqual([]);
    expect(stage1Spells('wizard').every((s) => s.level <= 2)).toBe(true);
    expect(stage1Spells('cleric').map((s) => s.index)).toContain('cure-wounds');
    for (const [classIndex, subclass] of Object.entries(STAGE1.subclasses)) {
      expect(getClassDef(classIndex).subclasses[0]?.index).toBe(subclass);
    }
  });
});

describe('species, backgrounds and feats', () => {
  it('builds every species', () => {
    const species = allSpeciesDefs();
    expect(species).toHaveLength(10);
    for (const def of species) {
      expect(def.sizes.length, def.index).toBeGreaterThan(0);
      expect(def.speed, def.index).toBeGreaterThanOrEqual(30);
      for (const trait of def.traits) expect(trait.description.length, trait.index).toBeGreaterThan(0);
      for (const lineage of def.lineages) expect(lineage.traits.length, lineage.index).toBeGreaterThan(0);
    }
    expect(getSpeciesDef('human').sizes).toEqual(['Small', 'Medium']);
    expect(getSpeciesDef('halfling')).toMatchObject({ sizes: ['Small'], lineages: [] });
    expect(getSpeciesDef('goliath').speed).toBe(35);
    expect(getSpeciesDef('aasimar').traits.map((trait) => trait.name)).toEqual([
      'Celestial Resistance',
      'Darkvision (60 ft.)',
      'Healing Hands',
      'Light Bearer',
      'Celestial Revelation',
    ]);
    expect(getSpeciesDef('elf').lineages.map((l) => l.index)).toEqual([
      'elven-lineage-drow',
      'elven-lineage-high-elf',
      'elven-lineage-wood-elf',
    ]);
    expect(getSpeciesDef('dragonborn').lineages).toHaveLength(10);
    expect(getSpeciesDef('dragonborn').lineages[0]?.damageType).toBe('acid');
  });

  it('builds every background', () => {
    const backgrounds = allBackgroundDefs();
    // The SRD backgrounds come first, then the ones in data-extra.
    expect(backgrounds.map((b) => b.index)).toEqual([
      'acolyte',
      'criminal',
      'sage',
      'soldier',
      'artisan',
      'charlatan',
      'entertainer',
      'farmer',
      'guard',
      'guide',
      'hermit',
      'merchant',
      'noble',
      'sailor',
      'scribe',
      'wayfarer',
    ]);
    for (const def of backgrounds) {
      expect(def.abilityScores, def.index).toHaveLength(3);
      expect(def.skillProficiencies, def.index).toHaveLength(2);
      expect(findFeat(def.feat.index), def.index).toMatchObject({ type: 'origin' });
      expect(def.toolProficiencies.length + (def.toolChoice ? 1 : 0), def.index).toBe(1);
      for (const tool of def.toolProficiencies) expect(findEquipment(tool), tool).toBeDefined();
      expectOptionsResolve(def.index, def.startingEquipment);
    }
    expect(getBackgroundDef('acolyte').feat).toEqual({ index: 'magic-initiate', name: 'Magic Initiate', note: 'Cleric' });
    expect(getBackgroundDef('soldier').toolChoice?.from).toContain('dice');
    expect(getBackgroundDef('guide').feat).toEqual({ index: 'magic-initiate', name: 'Magic Initiate', note: 'Druid' });
    expect(getBackgroundDef('guard').toolChoice).toEqual(getBackgroundDef('soldier').toolChoice);
    expect(getBackgroundDef('artisan').toolChoice?.description).toBe('Choose one kind of Artisan\'s Tools (see "Equipment")');
    expect(getBackgroundDef('entertainer').toolChoice?.from).toContain('lute');
  });

  // The Player's Handbook prices a kit and its coins at 50 GP together, which
  // catches a missing item or a wrong amount in data-extra.
  it('prices the added kits at 50 GP', () => {
    for (const { index, startingEquipment } of allBackgroundDefs().slice(4)) {
      const [kit, gold] = startingEquipment;
      expect(gold, index).toMatchObject({ label: 'B', items: [], picks: [], gp: 50 });
      const price = (item: string) => getEquipment(item).costGp / Number(findSrd('equipment', item)?.quantity ?? 1);
      const worth = kit!.gp + kit!.items.reduce((sum, item) => sum + item.count * price(item.index), 0);
      if (kit!.picks.length === 0) expect(worth, index).toBeCloseTo(50, 1);
      else expect(worth, index).toBeLessThan(50);
    }
  });

  it('groups feats by type', () => {
    // The SRD feats come first, then the ones in data-extra.
    expect(featsOfType('origin').map((f) => f.index)).toEqual([
      'alert',
      'magic-initiate',
      'savage-attacker',
      'skilled',
      'lucky',
      'tough',
      'healer',
      'musician',
      'tavern-brawler',
      'crafter',
    ]);
    expect(featsOfType('fighting-style').map((f) => f.index)).toEqual([
      'archery',
      'defense',
      'great-weapon-fighting',
      'two-weapon-fighting',
      'dueling',
      'protection',
      'interception',
      'thrown-weapon-fighting',
      'unarmed-fighting',
    ]);
    expect(findFeat('grappler')).toMatchObject({ minLevel: 4, minimumScore: { score: 13, anyOf: ['str', 'dex'] } });
  });
});

describe('spells', () => {
  it('converts every spell', () => {
    const spells = allSpells();
    // 339 from the SRD and 52 from data-extra.
    expect(spells).toHaveLength(391);
    for (const spell of spells) {
      expect(spell.level, spell.index).toBeGreaterThanOrEqual(0);
      expect(spell.level, spell.index).toBeLessThanOrEqual(9);
      expect(findSrd('magic-schools', spell.school), spell.index).toBeDefined();
      expect(spell.classes.length, spell.index).toBeGreaterThan(0);
      expect(spell.description.length, spell.index).toBeGreaterThan(20);
    }
  });

  it('reads the mechanics the data marks up', () => {
    expect(getSpell('fire-bolt')).toMatchObject({
      level: 0,
      school: 'evocation',
      castingTime: 'action',
      rangeFeet: 120,
      attack: 'ranged',
      damage: { type: 'fire', byCharacterLevel: { 1: '1d10', 5: '2d10' } },
    });
    expect(getSpell('cure-wounds')).toMatchObject({ range: 'Touch', healing: { 1: '2d8 + MOD', 2: '4d8 + MOD' } });
    expect(getSpell('cure-wounds').rangeFeet).toBeUndefined();
    expect(getSpell('bless')).toMatchObject({ concentration: true, components: ['V', 'S', 'M'] });
    expect(getSpell('sleep')).toMatchObject({ save: { ability: 'wis', onSuccess: 'none' }, area: { shape: 'sphere', size: 5 } });
    expect(getSpell('burning-hands')).toMatchObject({ save: { ability: 'dex', onSuccess: 'half' } });
    expect(getSpell('healing-word').castingTime).toBe('bonus');
    expect(getSpell('shield').castingTime).toBe('reaction');
    expect(getSpell('identify')).toMatchObject({ castingTime: 'minutes', castingTimeText: '1 minute' });
    expect(getSpell('detect-magic')).toMatchObject({ ritual: true, concentration: true });
  });

  it('lists a class spell list in level order', () => {
    const wizard = spellsForClass('wizard', 2);
    expect(wizard).toHaveLength(90);
    expect(wizard.map((s) => s.level)).toEqual([...wizard.map((s) => s.level)].sort());
    expect(spellsForClass('cleric', 0).map((s) => s.index)).toEqual([
      'guidance',
      'light',
      'mending',
      'resistance',
      'sacred-flame',
      'spare-the-dying',
      'thaumaturgy',
      'toll-the-dead',
      'word-of-radiance',
    ]);
  });
});

describe('monsters', () => {
  it('converts every monster to the engine shape', () => {
    const monsters = allMonsters();
    expect(monsters).toHaveLength(342);
    for (const monster of monsters) {
      const label = monster.index;
      expect(monster.armorClass, label).toBeGreaterThan(0);
      expect(monster.hitPoints, label).toBeGreaterThan(0);
      expect(() => parseDice(monster.hitDice), label).not.toThrow();
      expect(monster.proficiencyBonus, label).toBeGreaterThanOrEqual(2);
      expect(Object.values(monster.abilities).every((score) => score >= 1 && score <= 30), label).toBe(true);
      for (const attack of monster.attacks) {
        for (const roll of [...attack.damage, ...attack.conditionalDamage]) {
          expect(() => parseDice(roll.dice), `${label} ${attack.name}`).not.toThrow();
        }
        expect(attack.reach ?? attack.range, `${label} ${attack.name}`).toBeDefined();
      }
      const names = new Set(monster.attacks.map((a) => a.name));
      for (const entry of monster.multiattack ?? []) {
        expect(entry.count, label).toBeGreaterThan(0);
        expect(entry.options.length, label).toBeGreaterThan(0);
        for (const option of entry.options) expect(names.has(option), `${label} ${option}`).toBe(true);
      }
    }
  });

  it('gives nearly every attack roll a damage entry', () => {
    const without = allMonsters().flatMap((m) =>
      m.attacks.filter((a) => a.damage.length === 0).map((a) => `${m.index}: ${a.name}`),
    );
    // The roper's tentacle only grapples.
    expect(without).toEqual(['roper: Tentacle']);
  });

  it('keeps conditional damage out of the damage every hit deals', () => {
    const goblin = getMonster('goblin-warrior');
    expect(goblin).toMatchObject({
      size: 'small',
      type: 'fey',
      armorClass: 15,
      hitPoints: 10,
      hitDice: '3d6',
      speed: 30,
      challengeRating: 0.25,
      xp: 50,
      skills: { stealth: 6 },
      senses: { darkvision: 60 },
      passivePerception: 9,
    });
    const scimitar = goblin.attacks[0]!;
    expect(scimitar).toMatchObject({ name: 'Scimitar', kind: 'melee', attackBonus: 4, reach: 5 });
    expect(scimitar.damage).toEqual([{ dice: '1d6+2', type: 'slashing' }]);
    expect(scimitar.conditionalDamage).toEqual([
      { dice: '1d4', type: 'slashing', condition: 'if the attack roll had Advantage' },
    ]);
    expect(goblin.attacks[1]).toMatchObject({ kind: 'ranged', range: { normal: 80, long: 320 } });
    // Nimble Escape is the engine's to play: no note for the Game Master.
    expect(goblin.passives?.bonusActions).toEqual(['disengage', 'hide']);
    expect(goblin.notes?.join('\n') ?? '').not.toContain('Nimble Escape');

    expect(getMonster('swarm-of-rats').attacks[0]).toMatchObject({
      damage: [{ dice: '2d4', type: 'piercing' }],
      conditionalDamage: [{ dice: '1d4', type: 'piercing', condition: 'if the swarm is Bloodied' }],
    });
  });

  it('reads multi-part damage, riders, saves and multiattack', () => {
    const ghoul = getMonster('ghoul');
    expect(ghoul.multiattack).toEqual([{ options: ['Bite'], count: 2 }]);
    expect(ghoul.attacks[0]?.damage).toEqual([
      { dice: '1d6+2', type: 'piercing' },
      { dice: '1d6', type: 'necrotic' },
    ]);
    expect(ghoul.attacks[1]?.rider).toContain('Paralyzed');
    expect(ghoul.immunities).toEqual(['poison']);
    expect(ghoul.conditionImmunities).toEqual(['charmed', 'poisoned']);
    expect(ghoul.allConditionImmunities).toContain('exhaustion');

    const captain = getMonster('bandit-captain');
    expect(captain.size).toBe('medium');
    expect(captain.hitDice).toBe('8d8+16');
    expect(captain.savingThrows).toEqual({ str: 4, dex: 5, wis: 2 });
    expect(captain.multiattack).toEqual([{ options: ['Scimitar', 'Pistol'], count: 2 }]);
    expect(getMonster('roper').multiattack).toEqual([
      { options: ['Tentacle'], count: 2 },
      { options: ['Bite'], count: 2 },
    ]);
    expect(getMonster('pirate').multiattack).toEqual([{ options: ['Dagger'], count: 2 }]);
    expect(getMonster('dryad').multiattack).toEqual([{ options: ['Vine Lash', 'Thorn Burst'], count: 1 }]);
    expect(getMonster('barbed-devil').multiattack).toEqual([
      { options: ['Claws'], count: 1 },
      { options: ['Tail'], count: 1 },
    ]);
    expect(captain.reactions[0]?.name).toBe('Parry');

    const spider = getMonster('giant-spider');
    expect(spider.speeds).toEqual({ walk: 30, climb: 30 });
    expect(spider.otherActions[0]).toMatchObject({ name: 'Web', save: { ability: 'dex', dc: 13 }, rechargeOn: 5 });
    expect(getMonster('sprite').attacks[1]?.rider).toBe(
      'The target has the Charmed condition until the start of the sprite’s next turn.',
    );
    expect(getMonster('worg').attacks[0]?.rider).toMatch(/^The next attack roll made against the target/);
    expect(getMonster('skeleton').vulnerabilities).toEqual(['bludgeoning']);
    expect(getMonster('baboon').attacks[0]?.damage).toEqual([{ dice: '1d4-1', type: 'piercing' }]);
    expect(getMonster('awakened-shrub').attacks[0]?.damage).toEqual([{ dice: '1', type: 'slashing' }]);
  });

  it('filters by challenge rating', () => {
    const low = monstersByChallenge(0.25);
    expect(low.length).toBeGreaterThan(50);
    expect(low.every((m) => m.challengeRating <= 0.25)).toBe(true);
    expect(formatChallenge(0.125)).toBe('1/8');
    expect(formatChallenge(3)).toBe('3');
  });
});

describe('srdContent', () => {
  it('answers the lookups the rules engine makes', () => {
    const content = srdContent();
    expect(content.weapon('shortsword')?.damageDice).toBe('1d6');
    expect(content.armor('studded-leather-armor')?.baseAc).toBe(12);
    expect(content.monster('zombie')?.type).toBe('undead');
    expect(content.spell('magic-missile')).toMatchObject({ level: 1, classes: ['sorcerer', 'wizard'] });
    expect(content.itemName?.('rope')).toBe('Rope');
    expect(content.itemName?.('potion-of-water-breathing')).toBe('Potion of Water Breathing');
    expect(content.itemName?.('nope')).toBeUndefined();
    expect(content.weapon('nope')).toBeUndefined();
    expect(content.monster('nope')).toBeUndefined();
  });
});
