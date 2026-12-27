import {
  ARTISANS_TOOLS,
  CLASSES,
  INVOCATIONS,
  LANDS,
  MUSICAL_INSTRUMENTS,
  RestError,
  RuleError,
  applyCombatant,
  changeRestChoices,
  characterCheck,
  characterCombatant,
  characterSave,
  characterView,
  createCharacter,
  fixedRng,
  freeEncounter,
  levelUpChoices,
  longRest,
  shortRest,
  suggestSlotRecovery,
  turnOptions,
  validateBuild,
  type CharacterBuild,
  type CombatCommand,
  type Encounter,
  type MetamagicId,
} from '@dnd/rules-engine';
import { findEquipment } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { TEST_BUILDS, act, arena, content, d20s, eventsOf, hero, melee, monster, noDice, pc, stand, turnOf, type Step } from './helpers.ts';

const code = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof RuleError || error instanceof RestError) return error.code;
    throw error;
  }
  return 'no error';
};

const ids = (list: ReadonlyArray<{ id: string }>): string[] => list.map((entry) => entry.id);
const parts = (step: Step, n = 0): string[] => eventsOf(step.events, 'damage')[n]!.parts.map((part) => `${part.label} ${part.dice} ${part.type}`);
const cast = (actorId: string, spell: string, targets: string[], extra: Partial<Extract<CombatCommand, { type: 'cast' }>> = {}): CombatCommand => ({
  type: 'cast',
  actorId,
  spell,
  targets,
  ...extra,
});
const use = (actorId: string, feature: Extract<CombatCommand, { type: 'feature' }>['feature'], extra: Partial<Extract<CombatCommand, { type: 'feature' }>> = {}): CombatCommand => ({
  type: 'feature',
  actorId,
  feature,
  ...extra,
});
const club = (actorId: string, targetId: string): CombatCommand => ({ type: 'attack', actorId, targetId, weapon: 'Greatclub' });
const issuesOf = (build: CharacterBuild): string[] => validateBuild(build, content).map((issue) => issue.code);
const featuresOf = (enc: Encounter, id: string): string[] => turnOptions(enc, id).features.map((feature) => feature.feature);
const spellOf = (enc: Encounter, id: string, spell: string) => turnOptions(enc, id).spells.find((option) => option.spell === spell);

describe('the four spellcasting classes at level 12', () => {
  it('builds a Bard, a Druid, a Sorcerer and a Warlock from level 1 to 12', () => {
    for (const id of ['melis', 'yaren', 'kaan', 'zehra'] as const) expect(validateBuild(TEST_BUILDS[id], content), id).toEqual([]);

    const melis = characterView(hero('melis', 12), content);
    expect(melis.hpMax).toBe(75); // 8 + 11 x 5, CON 13: 1 per level
    expect(melis.slots).toEqual([4, 3, 3, 3, 2, 1]);
    expect(melis.resources).toMatchObject({ 'bardic-inspiration': 5 });
    expect(melis.sheet).toMatchObject({ inspirationDie: 10 });
    expect(melis.sheet.tools).toEqual(expect.arrayContaining(['lute', 'flute', 'drum']));
    expect(melis.sheet.skillExpertise).toEqual(expect.arrayContaining(['performance', 'persuasion', 'deception', 'stealth']));
    // Magical Discoveries and Magical Secrets bring spells from other lists; the two discoveries are always prepared.
    expect(melis.sheet.spells.map((spell) => spell.index)).toEqual(expect.arrayContaining(['fireball', 'spirit-guardians', 'cone-of-cold', 'eyebite']));

    const yaren = characterView(hero('yaren', 12), content);
    expect(yaren.hpMax).toBe(111); // 8 + 11 x 5, CON 17 and Dwarven Toughness: 4 per level
    expect(yaren.resources).toMatchObject({ 'wild-shape': 3, 'wild-resurgence': 1 });
    expect(yaren.sheet).toMatchObject({ primalOrder: 'magician', elementalFury: 'primal-strike', landType: 'temperate' });
    expect(yaren.sheet.wildShapeForms).toHaveLength(8);
    expect(yaren.sheet.resistances).toEqual(expect.arrayContaining(['lightning'])); // Nature's Ward
    // The land's spells are always prepared, and Speak with Animals with them.
    expect(yaren.sheet.spells.map((spell) => spell.index)).toEqual(expect.arrayContaining(['misty-step', 'lightning-bolt', 'freedom-of-movement', 'tree-stride', 'speak-with-animals']));
    expect(yaren.sheet.spells.find((spell) => spell.index === 'speak-with-animals')!.freeCast).toBeUndefined();

    const kaan = characterView(hero('kaan', 12), content);
    expect(kaan.hpMax).toBe(98); // 6 + 11 x 4, CON 17 and Draconic Resilience: 4 per level
    expect(kaan.armorClass).toBe(16); // Draconic Resilience: 10 + DEX 1 + CHA 5
    expect(kaan.resources).toMatchObject({ 'sorcery-points': 12, 'innate-sorcery': 2 });
    expect(kaan.sheet.metamagic).toEqual(['quickened-spell', 'twinned-spell', 'empowered-spell', 'heightened-spell']);
    expect(kaan.sheet.resistances).toContain('fire'); // Elemental Affinity
    expect(kaan.sheet.spells.map((spell) => spell.index)).toEqual(expect.arrayContaining(['chromatic-orb', 'dragons-breath', 'fly', 'charm-monster']));
    // What a spell rolls decides which Metamagic fits it.
    expect(kaan.sheet.spells.find((spell) => spell.index === 'fire-bolt')!.rolls).toEqual(['attack']);
    expect(kaan.sheet.spells.find((spell) => spell.index === 'fireball')!.rolls).toEqual(['save']);

    const zehra = characterView(hero('zehra', 12), content);
    expect(zehra.slots).toEqual([0, 0, 0, 0, 3]); // Pact Magic: three level 5 slots
    expect(zehra.sheet.invocations).toHaveLength(8);
    expect(zehra.sheet).toMatchObject({ pactWeapon: 'longsword' });
    expect(zehra.sheet.resistances).toContain('fire'); // Fiendish Resilience
    expect(zehra.resources).toMatchObject({ 'magical-cunning': 1, 'dark-ones-own-luck': 5, 'free-cast:eyebite': 1 });
    // The pact weapon strikes with Charisma: +4 Proficiency, +5 CHA.
    expect(zehra.attacks.find((attack) => attack.weapon === 'longsword')).toMatchObject({ ability: 'cha', attackBonus: 9, damageDice: '1d8', damageModifier: 5 });
    expect(zehra.sheet.spells.find((spell) => spell.index === 'mage-armor')).toMatchObject({ atWill: 'self' });
    expect(zehra.sheet.spells.map((spell) => spell.index)).toEqual(expect.arrayContaining(['fireball', 'wall-of-fire', 'eyebite', 'contact-other-plane']));
  });

  it('asks for the choices each class makes on the way', () => {
    expect(levelUpChoices(hero('melis', 1).build)).toEqual(['expertise', 'preparedSpells']);
    expect(levelUpChoices(hero('melis', 2).build)).toEqual(['subclassId', 'bonusSkills', 'preparedSpells']);
    expect(levelUpChoices({ ...hero('melis', 2).build, subclassId: 'college-of-valor' })).toEqual(['subclassId', 'preparedSpells']);
    expect(levelUpChoices(hero('melis', 5).build)).toEqual(['magicalDiscoveries', 'preparedSpells']);
    expect(levelUpChoices(hero('yaren', 1).build)).toEqual(['wildShapeForms', 'preparedSpells']);
    expect(levelUpChoices(hero('yaren', 2).build)).toEqual(['subclassId', 'landType', 'preparedSpells']);
    expect(levelUpChoices({ ...hero('yaren', 2).build, subclassId: 'circle-of-the-moon' })).toEqual(['subclassId', 'wildShapeForms', 'preparedSpells']);
    // A Moon Druid's forms grow stronger at levels 6, 9 and 12 as well.
    expect([5, 8, 11].map((level) => levelUpChoices(hero('yaren-moon', level).build).includes('wildShapeForms'))).toEqual([true, true, true]);
    expect([5, 8, 11].map((level) => levelUpChoices(hero('yaren', level).build).includes('wildShapeForms'))).toEqual([false, false, false]);
    expect(levelUpChoices(hero('yaren-moon', 6).build)).not.toContain('wildShapeForms');
    expect(levelUpChoices(hero('yaren', 6).build)).toEqual(['elementalFury', 'preparedSpells']);
    expect(levelUpChoices(hero('kaan', 1).build)).toEqual(['metamagic', 'preparedSpells']);
    expect(levelUpChoices(hero('kaan', 5).build)).toEqual(['elementalAffinity', 'preparedSpells']);
    expect(levelUpChoices(hero('zehra', 9).build)).toEqual(['fiendishResilience', 'invocations', 'cantrips', 'preparedSpells']);
    expect(levelUpChoices(hero('zehra', 10).build)).toEqual(['mysticArcanum', 'invocations', 'preparedSpells']);
  });

  it('names only tools, spells and Beasts the SRD data has', () => {
    for (const index of [...MUSICAL_INSTRUMENTS, ...ARTISANS_TOOLS]) expect(findEquipment(index)?.kind, index).toBe('tool');
    const spells = [
      ...Object.values(INVOCATIONS).flatMap((invocation) => ('spell' in invocation ? [invocation.spell] : [])),
      ...Object.values(LANDS).flatMap((land) => Object.values(land.spells).flat()),
      ...Object.values(CLASSES).flatMap((cls) => [cls, ...cls.subclasses].flatMap((entry) => Object.values(entry.spells ?? {}).flat())),
    ];
    for (const index of spells) expect(content.spell(index), index).toBeDefined();
  });

  it('checks the choices of each class', () => {
    const { classTools: _, ...noTools } = TEST_BUILDS.melis;
    expect(issuesOf(noTools)).toEqual(['class-tools']);
    expect(issuesOf({ ...TEST_BUILDS.melis, classTools: ['lute', 'flute', 'smiths-tools'] })).toEqual(['class-tools']); // a Bard picks instruments
    expect(issuesOf({ ...TEST_BUILDS.suna, classTools: ['smiths-tools'] })).toEqual([]); // a Monk may pick Artisan's Tools
    expect(issuesOf({ ...TEST_BUILDS.suna, classTools: ['thieves-tools'] })).toEqual(['class-tools']); // not one the background already gives
    expect(issuesOf({ ...TEST_BUILDS.lira, classTools: ['lute'] })).toEqual(['class-tools-unused']);
    // Kit "a" holds the first tool chosen.
    expect(hero('melis').inventory).toContainEqual({ index: 'lute', count: 1 });
    expect(createCharacter('m', { ...TEST_BUILDS.melis, kit: 'b' }, content).inventory.map((item) => item.index)).not.toContain('lute');

    const druid = hero('yaren', 2).build;
    expect(issuesOf({ ...druid, wildShapeForms: ['wolf', 'panther', 'giant-badger', 'giant-bat'] })).toEqual(['wild-shape-form']); // flies: level 8
    expect(issuesOf({ ...druid, wildShapeForms: ['wolf', 'panther', 'giant-badger', 'brown-bear'] })).toEqual(['wild-shape-form']); // CR 1: level 8
    expect(issuesOf({ ...druid, wildShapeForms: ['wolf', 'panther', 'giant-badger', 'goblin-warrior'] })).toEqual(['wild-shape-form']);
    expect(issuesOf({ ...druid, wildShapeForms: ['wolf', 'panther'] })).toEqual(['wild-shape-count']);
    const { primalOrder: __, ...noOrder } = TEST_BUILDS.yaren;
    expect(issuesOf(noOrder)).toContain('primal-order');

    const sorcerer = hero('kaan', 2).build;
    expect(issuesOf({ ...sorcerer, metamagic: ['quickened-spell'] })).toEqual(['metamagic']);
    expect(issuesOf({ ...sorcerer, metamagic: ['quickened-spell', 'quickened-spell'] })).toEqual(['metamagic']);
    expect(issuesOf({ ...TEST_BUILDS.kaan, metamagic: ['quickened-spell', 'subtle-spell'] })).toEqual(['metamagic']); // level 2

    const warlock = hero('zehra', 2).build;
    const swap = (invocations: CharacterBuild['invocations']): string[] => issuesOf({ ...warlock, invocations });
    const blade = { id: 'pact-of-the-blade', weapon: 'longsword' } as const;
    expect(swap([blade, { id: 'armor-of-shadows' }])).toEqual(['invocation-count']);
    expect(swap([blade, { id: 'armor-of-shadows' }, { id: 'thirsting-blade' }])).toEqual(['invocation-level']);
    expect(swap([{ id: 'armor-of-shadows' }, { id: 'eldritch-mind' }, { id: 'agonizing-blast', cantrip: 'chill-touch' }])).toEqual([]);
    expect(swap([{ id: 'armor-of-shadows' }, { id: 'eldritch-mind' }, { id: 'agonizing-blast', cantrip: 'mage-hand' }])).toEqual(['invocation-cantrip']);
    expect(swap([blade, { id: 'armor-of-shadows' }, { id: 'armor-of-shadows' }])).toEqual(['invocation-repeat']);
    expect(swap([{ id: 'pact-of-the-blade', weapon: 'longbow' }, { id: 'armor-of-shadows' }, { id: 'eldritch-mind' }])).toEqual(['invocation-weapon']);
    expect(issuesOf({ ...hero('zehra', 5).build, invocations: [{ id: 'thirsting-blade' }, { id: 'armor-of-shadows' }, { id: 'eldritch-mind' }, { id: 'devils-sight' }, { id: 'fiendish-vigor' }] })).toEqual([
      'invocation-requires',
    ]);
    expect(issuesOf({ ...hero('zehra', 11).build, mysticArcanum: 'fireball' })).toEqual(['mystic-arcanum']);
  });
});

describe('Bard', () => {
  const stage = (level: number): Encounter => arena([pc(hero('melis', level)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);

  it('hands out a Bardic Inspiration die that turns a near miss into a hit', () => {
    let enc = stage(5);
    expect(turnOptions(enc, 'melis').features).toContainEqual({ feature: 'bardic-inspiration', cost: 'bonus', uses: 4, targets: ['lira'], maxTargets: 1, range: 60 });
    expect(code(() => act(enc, use('melis', 'bardic-inspiration', { targets: ['melis'] })))).toBe('invalid-target');
    enc = act(enc, use('melis', 'bardic-inspiration', { targets: ['lira'] })).encounter;
    expect(enc.combatants.lira!.effects).toContainEqual({ id: 'inspired', sourceId: 'melis', value: 8 }); // a d8 from level 5
    expect(enc.combatants.melis).toMatchObject({ resources: { 'bardic-inspiration': 3 }, turn: { bonusUsed: true } });
    // One die at a time.
    expect(featuresOf(enc, 'melis')).not.toContain('bardic-inspiration');

    enc = turnOf(enc, 'lira');
    // 2 + 7 misses AC 11 by 2: the die (4) is rolled and the attack hits.
    const swing = act(enc, { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'greatsword' }, d20s([2], 4));
    expect(eventsOf(swing.events, 'attack')[0]).toMatchObject({ hit: true, roll: { total: 13, extra: [{ label: 'Bardic Inspiration', value: 4 }] } });
    expect(ids(swing.encounter.combatants.lira!.effects)).not.toContain('inspired');
    // A roll that hits anyway keeps the die.
    const clean = act(enc, { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'greatsword' }, d20s([10], 4));
    expect(ids(clean.encounter.combatants.lira!.effects)).toContain('inspired');
  });

  it('keeps the die after the fight, for a check or a save that fails by little', () => {
    let enc = stage(1);
    enc = act(enc, use('melis', 'bardic-inspiration', { targets: ['lira'] })).encounter;
    const lira = applyCombatant(hero('lira', 5), enc.combatants.lira!);
    expect(lira.longEffects).toContainEqual({ id: 'inspired', die: 6 });
    // Wisdom save +1 with a 9 against DC 12: fails by 2, the d6 shows 3.
    const saved = characterSave(lira, content, { ability: 'wis', dc: 12 }, fixedRng([9, 3]));
    expect(saved).toMatchObject({ success: true, total: 13, extra: [{ label: 'Bardic Inspiration', value: 3 }] });
    expect(saved.character.longEffects).toEqual([]);
    // And it comes back into the next fight if it was not used.
    expect(ids(characterCombatant(lira, content, 'near').effects)).toContain('inspired');
  });

  it('mocks an enemy into Disadvantage and cuts a hit into a miss (Vicious Mockery, Cutting Words)', () => {
    let enc = stage(5);
    // Wisdom save 3 - 2 against DC 15; 2d6 Psychic at level 5.
    const mock = act(enc, cast('melis', 'vicious-mockery', ['o1']), d20s([3]));
    expect(parts(mock)).toEqual(['Vicious Mockery 2d6 psychic']);
    expect(ids(mock.encounter.combatants.o1!.effects)).toContain('mocked');
    enc = turnOf(mock.encounter, 'o1');
    // 8 + 6 hits AC 13; Cutting Words takes the d8 (6) off the roll.
    const blow = act(enc, club('o1', 'melis'), d20s([8, 8], 6));
    expect(eventsOf(blow.events, 'feature')[0]).toMatchObject({ combatantId: 'melis', feature: 'cutting-words', targets: ['o1'] });
    expect(eventsOf(blow.events, 'attack')[0]).toMatchObject({ hit: false, roll: { mode: 'disadvantage', total: 8, disadvantage: ['Vicious Mockery'], extra: [{ label: 'Cutting Words', value: -6 }] } });
    expect(blow.encounter.combatants.melis).toMatchObject({ reactionUsed: true, resources: { 'bardic-inspiration': 3 } });
    expect(ids(blow.encounter.combatants.o1!.effects)).not.toContain('mocked');

    // Not when the die could hardly turn the hit, and not when the player turned it off.
    const heavy = act(enc, club('o1', 'melis'), d20s([19, 19], 6));
    expect(eventsOf(heavy.events, 'feature')).toEqual([]);
    enc.combatants.melis!.settings = { ...enc.combatants.melis!.settings!, autoCuttingWords: false };
    expect(eventsOf(act(enc, club('o1', 'melis'), d20s([8, 8], 6)).events, 'attack')[0]).toMatchObject({ hit: true });
    // A level 1 Bard has no Cutting Words.
    expect(eventsOf(act(turnOf(stage(1), 'o1'), club('o1', 'melis'), d20s([8], 6)).events, 'feature')).toEqual([]);
  });

  it('buys inspiration back with spell slots and gets all of it on a Short Rest from level 5 (Font of Inspiration)', () => {
    const enc = stage(5);
    expect(featuresOf(enc, 'melis')).not.toContain('font-of-inspiration'); // nothing spent yet
    enc.combatants.melis!.resources!['bardic-inspiration'] = 1;
    expect(turnOptions(enc, 'melis').features).toContainEqual({ feature: 'font-of-inspiration', cost: 'free', uses: 1, choices: ['1', '2', '3'] });
    const bought = act(enc, use('melis', 'font-of-inspiration', { choice: '2' }));
    expect(bought.encounter.combatants.melis).toMatchObject({ resources: { 'bardic-inspiration': 2 }, slots: [4, 2, 2] });
    expect(code(() => act(stage(4), use('melis', 'font-of-inspiration', { choice: '1' })))).toBe('no-feature');

    const spent = (level: number) => ({ ...hero('melis', level), resourcesUsed: { 'bardic-inspiration': 2 } });
    expect(shortRest(spent(5), content, noDice).resourcesRecovered).toEqual({ 'bardic-inspiration': 2 });
    expect(shortRest(spent(4), content, noDice).resourcesRecovered).toEqual({});
  });

  it('adds half the Proficiency Bonus to checks it is not proficient in (Jack of All Trades)', () => {
    // Athletics: STR -1, half of +2.
    expect(characterCheck(hero('melis', 2), content, { ability: 'str', skill: 'athletics', dc: 10 }, fixedRng([10]))).toMatchObject({ modifier: 0 });
    expect(characterCheck(hero('melis', 1), content, { ability: 'str', skill: 'athletics', dc: 10 }, fixedRng([10]))).toMatchObject({ modifier: -1 });
    // Expertise in Persuasion: CHA 3, twice +2.
    expect(characterCheck(hero('melis', 2), content, { ability: 'cha', skill: 'persuasion', dc: 10 }, fixedRng([10]))).toMatchObject({ modifier: 7 });
  });

  it('lets an ally reroll a failed save against fear with Advantage (Countercharm)', () => {
    const scare = (level: number): Step => {
      const enc = arena([pc(hero('tavi', 5)), pc(hero('melis', level)), monster('ogre', 'o1', 'far')]);
      // The Bard stands 25 feet behind Tavi, out of the Cone that comes from the other side.
      stand(enc, 'melis', 3, 11);
      // Tavi fears the Ogre through a spell cast back at the party: use the Ogre's side of Fear by hand.
      enc.combatants.kaan = { ...pc(hero('kaan', 5)), side: 'enemy', zone: 'near', at: { x: 3, y: 1 } };
      enc.order.unshift('kaan');
      enc.turnIndex = 0;
      return act(enc, cast('kaan', 'fear', ['tavi']), d20s([2, 15, 3]));
    };
    const calm = scare(7);
    expect(eventsOf(calm.events, 'feature').map((event) => event.feature)).toContain('countercharm');
    expect(eventsOf(calm.events, 'save').at(-1)).toMatchObject({ combatantId: 'tavi', success: true, roll: { mode: 'advantage', advantage: ['Countercharm'] } });
    expect(ids(calm.encounter.combatants.tavi!.conditions)).not.toContain('frightened');
    expect(calm.encounter.combatants.melis!.reactionUsed).toBe(true);
    const afraid = scare(6);
    expect(ids(afraid.encounter.combatants.tavi!.conditions)).toContain('frightened');
  });
});

describe('Druid', () => {
  const grove = (level: number): Encounter => arena([pc(hero('yaren', level)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'far')]);

  it('takes the body of a Beast and keeps its own Hit Points (Wild Shape)', () => {
    const enc = grove(8);
    expect(turnOptions(enc, 'yaren').features.find((feature) => feature.feature === 'wild-shape')).toMatchObject({
      cost: 'bonus',
      uses: 3,
      choices: ['wolf', 'panther', 'giant-badger', 'constrictor-snake', 'black-bear', 'crocodile', 'brown-bear', 'giant-bat'],
    });
    const own = enc.combatants.yaren!;
    const shaped = act(enc, use('yaren', 'wild-shape', { choice: 'brown-bear' }));
    const bear = shaped.encounter.combatants.yaren!;
    // The Brown Bear's body: AC 11, Speed 40, STR 17, DEX 12, CON 15. Temporary Hit Points equal to the Druid level.
    expect(bear).toMatchObject({ ac: 11, speed: 40, hp: own.hp, tempHp: 8, abilities: { str: 17, dex: 12, con: 15, wis: 20 }, form: { index: 'brown-bear' } });
    expect(bear.resources).toMatchObject({ 'wild-shape': 2 });
    expect(code(() => act(shaped.encounter, cast('yaren', 'moonbeam', ['o1'])))).toBe('wild-shaped');
    const options = turnOptions(shaped.encounter, 'yaren');
    expect(options.spells).toEqual([]);
    expect(options.attacks.map((attack) => [attack.weapon, attack.attackBonus, attack.damage])).toEqual([['Bite', 5, '1d8+3'], ['Claw', 5, '1d4+3']]);
    expect(options.features.map((feature) => feature.feature)).not.toContain('wild-companion');

    // Multiattack: one Bite and one Claw. Primal Strike adds 1d8 of the element that hurts most, once per turn.
    const bite = act(shaped.encounter, { type: 'attack', actorId: 'yaren', targetId: 'o1', weapon: 'Bite' }, d20s([12], 3));
    expect(parts(bite)).toEqual(['Bite 1d8+3 piercing', 'Primal Strike 1d8 cold']);
    const claw = act(bite.encounter, { type: 'attack', actorId: 'yaren', targetId: 'o1', weapon: 'Claw' }, d20s([12], 3));
    expect(parts(claw)).toEqual(['Claw 1d4+3 slashing']);
    expect(code(() => act(claw.encounter, { type: 'attack', actorId: 'yaren', targetId: 'o1', weapon: 'Claw' }, d20s([12], 3)))).toBe('no-action');
    expect(code(() => act(shaped.encounter, { type: 'attack', actorId: 'yaren', targetId: 'o1', weapon: 'sickle' }, d20s([12], 3)))).toBe('no-attack');

    // Back to its own body on the next turn; the Temporary Hit Points stay.
    const next = turnOf(act(claw.encounter, { type: 'end_turn', actorId: 'yaren' }).encounter, 'yaren');
    expect(turnOptions(next, 'yaren').features.find((feature) => feature.feature === 'wild-shape')!.choices).toContain('revert');
    const back = act(next, use('yaren', 'wild-shape', { choice: 'revert' }));
    expect(back.encounter.combatants.yaren).toMatchObject({ ac: own.ac, speed: own.speed, abilities: own.abilities, tempHp: 8 });
    expect(back.encounter.combatants.yaren!.form).toBeUndefined();
    expect(spellOf(back.encounter, 'yaren', 'moonbeam')).toBeDefined();
    // The fight ends: the Druid is itself again.
    expect(applyCombatant(hero('yaren', 8), shaped.encounter.combatants.yaren!).resourcesUsed).toMatchObject({ 'wild-shape': 1 });
  });

  it('leaves the form when it drops, and cannot take one it does not know', () => {
    const enc = grove(2);
    expect(code(() => act(enc, use('yaren', 'wild-shape', { choice: 'brown-bear' })))).toBe('invalid-choice');
    expect(code(() => act(grove(1), use('yaren', 'wild-shape', { choice: 'wolf' })))).toBe('no-feature');
    let shaped = act(enc, use('yaren', 'wild-shape', { choice: 'wolf' })).encounter;
    shaped.combatants.yaren!.hp = 3;
    shaped = turnOf(shaped, 'o1');
    // 2 Temporary Hit Points and 3 Hit Points against 2d8 + 4.
    const blow = act(shaped, club('o1', 'yaren'), d20s([15], 8));
    expect(blow.encounter.combatants.yaren).toMatchObject({ hp: 0 });
    expect(blow.encounter.combatants.yaren!.form).toBeUndefined();
    expect(ids(blow.encounter.combatants.yaren!.effects)).not.toContain('wild-shape');
  });

  it('trades Wild Shape for spell slots and back (Wild Resurgence, Wild Companion)', () => {
    const enc = grove(5);
    expect(turnOptions(enc, 'yaren').features).toContainEqual({ feature: 'wild-resurgence', cost: 'free', uses: 1, choices: ['slot'] });
    // A use of Wild Shape becomes a level 1 slot, once per Long Rest.
    const slot = act(enc, use('yaren', 'wild-resurgence', { choice: 'slot' }));
    expect(slot.encounter.combatants.yaren).toMatchObject({ slots: [5, 3, 2], resources: { 'wild-shape': 1, 'wild-resurgence': 0 } });
    expect(code(() => act(slot.encounter, use('yaren', 'wild-resurgence', { choice: 'slot' })))).toBe('no-uses');
    // Wild Companion: Find Familiar for a use of Wild Shape.
    const familiar = act(slot.encounter, use('yaren', 'wild-companion'));
    expect(familiar.encounter.combatants.yaren).toMatchObject({ resources: { 'wild-shape': 0 }, turn: { actions: 0 } });
    // With no uses left, a spell slot buys one, once per turn.
    expect(turnOptions(familiar.encounter, 'yaren').features).toContainEqual({ feature: 'wild-resurgence', cost: 'free', uses: 0, choices: ['shape'] });
    const bought = act(familiar.encounter, use('yaren', 'wild-resurgence', { choice: 'shape' }));
    expect(bought.encounter.combatants.yaren).toMatchObject({ slots: [4, 3, 2], resources: { 'wild-shape': 1 } });
    expect(featuresOf(bought.encounter, 'yaren')).not.toContain('wild-resurgence');
    expect(featuresOf(bought.encounter, 'yaren')).toContain('wild-shape');
    expect(featuresOf(grove(4), 'yaren')).not.toContain('wild-resurgence');
  });

  it("hurts enemies and heals an ally with the land's vitality (Land's Aid)", () => {
    const enc = grove(3);
    enc.combatants.lira!.hp = 10;
    // A 10-foot Sphere set down within 60 feet: the enemies it could catch and the hurt ally it could heal.
    const offered = turnOptions(enc, 'yaren').features.filter((feature) => feature.feature === 'lands-aid');
    expect(offered).toMatchObject([{ cost: 'action', uses: 2, area: { shape: { kind: 'sphere', feet: 10 }, range: 60, origin: 'point', who: 'all' } }]);
    expect([...offered[0]!.targets!].sort()).toEqual(['lira', 'o1', 'o2']);
    // Set down between Lira and the near ogre. Constitution save 3 + 3 against DC 13: 2d6 Necrotic; the ally in it who is hurt most regains 2d6.
    const aid = act(enc, use('yaren', 'lands-aid', { at: { x: 5, y: 7 } }), d20s([3], 4));
    expect(eventsOf(aid.events, 'feature')[0]).toMatchObject({ targets: ['o1'] });
    expect(eventsOf(aid.events, 'feature')[0]!.area).toHaveLength(12);
    expect(parts(aid)).toEqual(["Land's Aid 2d6 necrotic"]);
    expect(eventsOf(aid.events, 'damage')[0]).toMatchObject({ targetId: 'o1', amount: 8 });
    expect(eventsOf(aid.events, 'heal')[0]).toMatchObject({ targetId: 'lira', amount: 8 });
    expect(aid.encounter.combatants.yaren).toMatchObject({ resources: { 'wild-shape': 1 }, turn: { actions: 0 } });
    const saved = act(enc, use('yaren', 'lands-aid', { targets: ['o1', 'lira'] }), d20s([15], 4));
    expect(eventsOf(saved.events, 'damage')[0]).toMatchObject({ amount: 4 });
    // Named without a point, it is set down where it catches them; the two ogres are too far apart for one Sphere.
    expect(code(() => act(enc, use('yaren', 'lands-aid', { targets: ['o1', 'o2'] }), d20s([3, 3], 4)))).toBe('no-aim');
    expect(code(() => act(enc, use('yaren', 'lands-aid', { at: { x: 5, y: 7 }, targets: ['o2'] }), d20s([3], 4)))).toBe('out-of-range');
    expect(code(() => act(grove(2), use('yaren', 'lands-aid', { targets: ['o1'] }), d20s([3], 4)))).toBe('no-feature');
  });

  it('adds Wisdom to Arcana and Nature as a Magician, and knows one more cantrip', () => {
    const yaren = hero('yaren', 1);
    // Nature: INT 0, Proficiency 2, WIS 3.
    expect(characterCheck(yaren, content, { ability: 'int', skill: 'nature', dc: 10 }, fixedRng([10]))).toMatchObject({ modifier: 5 });
    expect(characterView(yaren, content).sheet.spells.filter((spell) => spell.level === 0 && spell.source === 'class')).toHaveLength(3);
    const warden = createCharacter('w', { ...TEST_BUILDS.yaren, primalOrder: 'warden', cantrips: ['produce-flame', 'shillelagh'] }, content);
    expect(characterView(warden, content).sheet.armorTraining).toContain('medium');
    expect(characterView(warden, content).sheet.weaponTraining).toContain('martial');
  });

  it('calls a Moonbeam that burns whoever ends a turn in it', () => {
    let enc = grove(5);
    // Constitution save 3 + 3 against DC 15: 2d10 Radiant when it appears.
    const beam = act(enc, cast('yaren', 'moonbeam', ['o1']), d20s([3], 5));
    expect(parts(beam)).toEqual(['Moonbeam 2d10 radiant']);
    expect(beam.encounter.hazards).toHaveLength(1);
    enc = turnOf(beam.encounter, 'o1');
    // The Ogre ends its turn in the beam and saves: half of 2d10.
    const burn = act(enc, { type: 'end_turn', actorId: 'o1' }, d20s([15], 5));
    expect(eventsOf(burn.events, 'damage')[0]).toMatchObject({ targetId: 'o1', source: 'Moonbeam', amount: 5 });
    // Allies are spared.
    expect(eventsOf(act(turnOf(beam.encounter, 'lira'), { type: 'end_turn', actorId: 'lira' }).events, 'damage')).toEqual([]);
    expect(beam.encounter.combatants.yaren!.concentration).toBe('moonbeam');
  });

  it('fights with a staff and Wisdom (Shillelagh) and recovers slots on a Short Rest (Natural Recovery)', () => {
    const enc = grove(6);
    const before = turnOptions(enc, 'yaren').attacks.find((attack) => attack.weapon === 'quarterstaff')!;
    expect(before).toMatchObject({ attackBonus: 2, damage: '1d6-1' }); // STR 8
    const staff = act(enc, cast('yaren', 'shillelagh', []));
    // WIS 4 + Proficiency 3; the die is a d10 from level 5.
    expect(turnOptions(staff.encounter, 'yaren').attacks.find((attack) => attack.weapon === 'quarterstaff')).toMatchObject({ attackBonus: 7, damage: '1d10+4' });

    const tired = { ...hero('yaren', 6), slotsUsed: [2, 1, 3] };
    expect(suggestSlotRecovery(tired, content)).toEqual([3]); // half the level, rounded up: 3 slot levels
    const rest = shortRest(tired, content, noDice, { slotRecovery: [2, 1] });
    expect(rest.character.slotsUsed).toEqual([1, 0, 3]);
    expect(code(() => shortRest(rest.character, content, noDice, { slotRecovery: [1] }))).toBe('arcane-recovery-used');
    expect(suggestSlotRecovery(rest.character, content)).toEqual([]);
    expect(suggestSlotRecovery({ ...hero('yaren', 5), slotsUsed: [2, 1, 2] }, content)).toEqual([]);
  });

  it('chooses its land again after a Long Rest', () => {
    const yaren = hero('yaren', 10);
    expect(yaren.restChoices).toBeUndefined();
    expect(code(() => changeRestChoices(yaren, content, { landType: 'polar' }))).toBe('no-rest-choice');
    const rested = longRest(yaren, content).character;
    expect(characterView(rested, content).restChoices).toEqual(['landType']);
    expect(code(() => changeRestChoices(rested, content, { landType: 'swamp' as never }))).toBe('bad-rest-choice');
    const polar = changeRestChoices(rested, content, { landType: 'polar' });
    expect(polar.restChoices).toBeUndefined();
    const sheet = characterView(polar, content).sheet;
    expect(sheet.spells.map((spell) => spell.index)).toEqual(expect.arrayContaining(['hold-person', 'sleet-storm', 'ice-storm', 'cone-of-cold']));
    expect(sheet.spells.map((spell) => spell.index)).not.toContain('lightning-bolt');
    expect(sheet.resistances).toContain('cold'); // Nature's Ward follows the land
    // A Short Rest does not open the choice.
    expect(shortRest(yaren, content, noDice).character.restChoices).toBeUndefined();
  });
});

describe('Sorcerer', () => {
  const duel = (level: number, metamagic?: MetamagicId[]): Encounter => {
    const enc = arena([pc(hero('kaan', level)), pc(hero('lira', 5)), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
    if (metamagic) enc.combatants.kaan!.sheet!.metamagic = metamagic;
    return enc;
  };

  it('sharpens its spells for a minute with Innate Sorcery', () => {
    const enc = duel(5);
    const on = act(enc, use('kaan', 'innate-sorcery'));
    expect(on.encounter.combatants.kaan).toMatchObject({ resources: { 'innate-sorcery': 1 }, turn: { bonusUsed: true } });
    // Advantage on the attack rolls of Sorcerer spells, and their save DC is 1 higher.
    const bolt = act(on.encounter, cast('kaan', 'fire-bolt', ['o1']), d20s([12, 3]));
    expect(eventsOf(bolt.events, 'attack')[0]).toMatchObject({ roll: { mode: 'advantage', advantage: ['Innate Sorcery'], modifier: 7 } });
    const ball = act(on.encounter, cast('kaan', 'fireball', ['o1', 'o2']), d20s([3, 3]));
    expect(eventsOf(ball.events, 'save')[0]).toMatchObject({ dc: 16 });
    expect(eventsOf(act(enc, cast('kaan', 'fireball', ['o1', 'o2']), d20s([3, 3])).events, 'save')[0]).toMatchObject({ dc: 15 });
    expect(code(() => act(on.encounter, use('kaan', 'innate-sorcery')))).toBe('already-active');

    // Sorcery Incarnate, level 7: out of uses, 2 Sorcery Points pay for it, and a spell takes two Metamagic options.
    const late = duel(7);
    late.combatants.kaan!.resources!['innate-sorcery'] = 0;
    expect(turnOptions(late, 'kaan').metamagic).toMatchObject({ points: 7, limit: 1 });
    const paid = act(late, use('kaan', 'innate-sorcery'));
    expect(paid.encounter.combatants.kaan!.resources).toMatchObject({ 'sorcery-points': 5, 'innate-sorcery': 0 });
    expect(turnOptions(paid.encounter, 'kaan').metamagic).toMatchObject({ points: 5, limit: 2 });
    enc.combatants.kaan!.resources!['innate-sorcery'] = 0;
    expect(featuresOf(enc, 'kaan')).not.toContain('innate-sorcery');
  });

  it('turns spell slots into Sorcery Points and back (Font of Magic)', () => {
    const enc = duel(5);
    enc.combatants.kaan!.resources!['sorcery-points'] = 1;
    const options = turnOptions(enc, 'kaan').features.filter((feature) => feature.feature === 'font-of-magic');
    // 1 point buys no slot; any slot can become points.
    expect(options).toEqual([{ feature: 'font-of-magic', cost: 'free', uses: 1, choices: ['points-1', 'points-2', 'points-3'] }]);
    const gained = act(enc, use('kaan', 'font-of-magic', { choice: 'points-3' }));
    expect(gained.encounter.combatants.kaan).toMatchObject({ slots: [4, 3, 1], resources: { 'sorcery-points': 4 } });
    // A level 2 slot costs 3 points and a Bonus Action.
    const made = act(gained.encounter, use('kaan', 'font-of-magic', { choice: 'slot-2' }));
    expect(made.encounter.combatants.kaan).toMatchObject({ slots: [4, 4, 1], resources: { 'sorcery-points': 1 }, turn: { bonusUsed: true } });
    expect(code(() => act(made.encounter, use('kaan', 'font-of-magic', { choice: 'slot-1' })))).toBe('no-points');
    // Never more points than the Sorcerer level.
    const full = duel(5);
    expect(code(() => act(full, use('kaan', 'font-of-magic', { choice: 'points-1' })))).toBe('full');
    expect(code(() => act(duel(5), use('kaan', 'font-of-magic', { choice: 'slot-4' })))).toBe('invalid-choice'); // no level 4 slots at level 5
    expect(code(() => act(duel(1), use('kaan', 'font-of-magic', { choice: 'points-1' })))).toBe('no-feature');
  });

  it('casts faster and at one more target (Quickened Spell, Twinned Spell)', () => {
    const enc = duel(5);
    expect(turnOptions(enc, 'kaan').metamagic).toEqual({ points: 5, costs: { 'quickened-spell': 2, 'twinned-spell': 1 }, limit: 1, transmute: ['acid', 'cold', 'fire', 'lightning', 'poison', 'thunder'] });
    expect(spellOf(enc, 'kaan', 'fireball')!.metamagic).toEqual(['quickened-spell']);
    // Twinned Spell is for spells a higher slot aims at one more creature: Fly and Hold Person, not Haste.
    expect(spellOf(enc, 'kaan', 'haste')!.metamagic).toEqual(['quickened-spell']);
    expect(spellOf(enc, 'kaan', 'fly')!.metamagic).toEqual(['quickened-spell', 'twinned-spell']);
    expect(spellOf(enc, 'kaan', 'hold-person')!.metamagic).toEqual(['quickened-spell', 'twinned-spell']);
    expect(spellOf(enc, 'kaan', 'true-strike')!.metamagic).toEqual(['quickened-spell']);
    expect(spellOf(enc, 'kaan', 'shield')).toBeUndefined(); // a Reaction

    // Fireball as a Bonus Action, then a cantrip with the action: no second spell from a slot.
    const quick = act(enc, cast('kaan', 'fireball', ['o1', 'o2'], { metamagic: ['quickened-spell'] }), d20s([3, 3]));
    expect(eventsOf(quick.events, 'spell')[0]).toMatchObject({ metamagic: ['quickened-spell'], slotLevel: 3 });
    expect(quick.encounter.combatants.kaan).toMatchObject({ resources: { 'sorcery-points': 3 }, turn: { bonusUsed: true, actions: 1, slotSpent: true } });
    expect(code(() => act(quick.encounter, cast('kaan', 'scorching-ray', ['o1', 'o1', 'o1']), d20s([3, 3, 3])))).toBe('quickened');
    expect(eventsOf(act(quick.encounter, cast('kaan', 'fire-bolt', ['o1']), d20s([12])).events, 'attack')).toHaveLength(1);
    // With the action gone, a spell is still on offer as a Quickened Bonus Action.
    const busy = act(enc, cast('kaan', 'fire-bolt', ['o1']), d20s([12]));
    expect(spellOf(busy.encounter, 'kaan', 'fireball')).toMatchObject({ time: 'bonus', quickenedOnly: true, metamagic: ['quickened-spell'] });
    expect(code(() => act(busy.encounter, cast('kaan', 'fireball', ['o1', 'o2']), d20s([3, 3])))).toBe('no-action');
    expect(eventsOf(act(busy.encounter, cast('kaan', 'fireball', ['o1', 'o2'], { metamagic: ['quickened-spell'] }), d20s([3, 3])).events, 'damage')).toHaveLength(2);

    // Twinned Spell: Fly on two allies, as if the slot were a level higher.
    const twin = act(enc, cast('kaan', 'fly', ['kaan', 'lira'], { metamagic: ['twinned-spell'] }));
    expect(code(() => act(enc, cast('kaan', 'fly', ['kaan', 'lira'])))).toBe('too-many-targets');
    expect(twin.encounter.combatants.kaan).toMatchObject({ resources: { 'sorcery-points': 4 }, slots: [4, 3, 1] });
    expect(ids(twin.encounter.combatants.lira!.effects)).toContain('fly');
    expect(ids(twin.encounter.combatants.kaan!.effects)).toContain('fly');
    expect(code(() => act(enc, cast('kaan', 'haste', ['kaan'], { metamagic: ['twinned-spell'] })))).toBe('invalid-metamagic');

    // One option on a spell, and only options the Sorcerer knows and can pay for.
    expect(code(() => act(enc, cast('kaan', 'fly', ['kaan', 'lira'], { metamagic: ['quickened-spell', 'twinned-spell'] })))).toBe('too-many-options');
    expect(code(() => act(enc, cast('kaan', 'fireball', ['o1'], { metamagic: ['careful-spell'] }), d20s([3])))).toBe('no-feature');
    enc.combatants.kaan!.resources!['sorcery-points'] = 1;
    expect(code(() => act(enc, cast('kaan', 'fireball', ['o1'], { metamagic: ['quickened-spell'] }), d20s([3])))).toBe('no-points');
    expect(spellOf(enc, 'kaan', 'fireball')!.metamagic).toBeUndefined();
  });

  it('pays for a reroll or a harder save only when they happen (Empowered Spell, Heightened Spell)', () => {
    const enc = duel(10);
    expect(spellOf(enc, 'kaan', 'fireball')!.metamagic).toEqual(['quickened-spell', 'empowered-spell', 'heightened-spell']);
    expect(spellOf(enc, 'kaan', 'fire-bolt')!.metamagic).toEqual(['quickened-spell', 'empowered-spell']); // no save to heighten
    expect(spellOf(enc, 'kaan', 'haste')!.metamagic).toEqual(['quickened-spell']); // nothing to reroll or to save against

    // Heightened Spell: the first target saves with Disadvantage. 2 points.
    const hard = act(enc, cast('kaan', 'fireball', ['o1', 'o2'], { metamagic: ['heightened-spell'] }), d20s([18, 3, 18], 2));
    const saves = eventsOf(hard.events, 'save');
    expect(saves[0]).toMatchObject({ combatantId: 'o1', success: false, roll: { mode: 'disadvantage', disadvantage: ['Heightened Spell'] } });
    expect(saves[1]).toMatchObject({ combatantId: 'o2', roll: { mode: 'normal' } });
    expect(hard.encounter.combatants.kaan!.resources).toMatchObject({ 'sorcery-points': 8 });
    // Elemental Affinity adds CHA 5 to one damage roll of a Fire spell.
    expect(parts(hard)).toEqual(['Fireball 8d6+5 fire']);

    // Empowered Spell rerolls the low dice, up to CHA 5 of them, once.
    const low = act(enc, cast('kaan', 'fire-bolt', ['o1'], { metamagic: ['empowered-spell'] }), d20s([12], 1));
    expect(eventsOf(low.events, 'feature').map((event) => event.feature)).toContain('empowered-spell');
    expect(low.encounter.combatants.kaan!.resources).toMatchObject({ 'sorcery-points': 9 });
    // Nothing to reroll on high dice: no point is spent.
    const high = act(enc, cast('kaan', 'fire-bolt', ['o1'], { metamagic: ['empowered-spell'] }), d20s([12], 10));
    expect(high.encounter.combatants.kaan!.resources).toMatchObject({ 'sorcery-points': 10 });
    // Empowered Spell joins any other option.
    const both = act(enc, cast('kaan', 'fireball', ['o1', 'o2'], { metamagic: ['heightened-spell', 'empowered-spell'] }), d20s([18, 3, 18], 1));
    expect(both.encounter.combatants.kaan!.resources).toMatchObject({ 'sorcery-points': 7 });
  });

  it('spares allies, reaches farther, changes the element and hides the casting', () => {
    const enc = duel(5, ['careful-spell', 'distant-spell', 'transmuted-spell', 'subtle-spell', 'seeking-spell', 'extended-spell']);
    // Lira is among the Ogres, 40 feet from the Sorcerer.
    stand(enc, 'lira', 11, 7);
    enc.combatants.kaan!.sheet!.spells.push({ ...enc.combatants.kaan!.sheet!.spells.find((spell) => spell.index === 'fireball')!, index: 'hypnotic-pattern', name: 'Hypnotic Pattern', school: 'illusion' });
    expect(spellOf(enc, 'kaan', 'fireball')!.metamagic).toEqual(['careful-spell', 'distant-spell', 'transmuted-spell', 'subtle-spell']);
    expect(spellOf(enc, 'kaan', 'fire-bolt')!.metamagic).toEqual(['distant-spell', 'transmuted-spell', 'subtle-spell', 'seeking-spell']);
    expect(spellOf(enc, 'kaan', 'haste')!.metamagic).toEqual(['distant-spell', 'subtle-spell', 'extended-spell']);

    // Careful Spell: up to CHA 3 allies save automatically and take nothing.
    const careful = act(enc, cast('kaan', 'fireball', ['o1', 'o2', 'lira'], { metamagic: ['careful-spell'] }), d20s([3, 3]));
    expect(eventsOf(careful.events, 'damage').map((event) => event.targetId)).toEqual(['o1', 'o2']);
    // A spell that only asks for a save: the ally passes it without a roll.
    const pattern = act(enc, cast('kaan', 'hypnotic-pattern', ['o1', 'lira'], { metamagic: ['careful-spell'] }), d20s([3]));
    expect(eventsOf(pattern.events, 'save').find((event) => event.combatantId === 'lira')).toMatchObject({ success: true, automatic: true });
    expect(ids(pattern.encounter.combatants.lira!.conditions)).toEqual([]);
    expect(careful.encounter.combatants.kaan!.resources).toMatchObject({ 'sorcery-points': 4 });

    // Transmuted Spell: Fireball as Cold. Paid when the damage changes.
    const cold = act(enc, cast('kaan', 'fireball', ['o1'], { metamagic: ['transmuted-spell'], transmute: 'cold' }), d20s([3]));
    expect(parts(cold)).toEqual(['Fireball 8d6 cold']);
    expect(cold.encounter.combatants.kaan!.resources).toMatchObject({ 'sorcery-points': 4 });
    expect(code(() => act(enc, cast('kaan', 'fireball', ['o1'], { metamagic: ['transmuted-spell'] }), d20s([3])))).toBe('invalid-choice');
    expect(code(() => act(enc, cast('kaan', 'fireball', ['o1'], { metamagic: ['transmuted-spell'], transmute: 'radiant' }), d20s([3])))).toBe('invalid-choice');

    // Seeking Spell: a missed spell attack is rolled again. 1 point, only when it misses.
    const seek = act(enc, cast('kaan', 'fire-bolt', ['o1'], { metamagic: ['seeking-spell'] }), d20s([2, 15]));
    expect(eventsOf(seek.events, 'attack').at(-1)).toMatchObject({ hit: true });
    expect(seek.encounter.combatants.kaan!.resources).toMatchObject({ 'sorcery-points': 4 });
    const straight = act(enc, cast('kaan', 'fire-bolt', ['o1'], { metamagic: ['seeking-spell'] }), d20s([15]));
    expect(straight.encounter.combatants.kaan!.resources).toMatchObject({ 'sorcery-points': 5 });

    // Distant Spell doubles the range: Haste (30 feet) reaches her 40 feet away.
    expect(spellOf(enc, 'kaan', 'haste')).toMatchObject({ targets: ['kaan'], distantTargets: ['kaan', 'lira'] });
    expect(code(() => act(enc, cast('kaan', 'haste', ['lira'])))).toBe('out-of-range');
    const far = act(enc, cast('kaan', 'haste', ['lira'], { metamagic: ['distant-spell'] }));
    expect(ids(far.encounter.combatants.lira!.effects)).toContain('haste');
    // Extended Spell: Advantage on the saves that keep Concentration.
    const long = act(enc, cast('kaan', 'haste', ['kaan'], { metamagic: ['extended-spell'] }));
    expect(ids(long.encounter.combatants.kaan!.effects)).toContain('extended-spell');
    expect(long.encounter.combatants.kaan!.resources).toMatchObject({ 'sorcery-points': 4 });
  });

  it('gets Sorcery Points back on a Short Rest once per Long Rest (Sorcerous Restoration)', () => {
    const spent = { ...hero('kaan', 6), resourcesUsed: { 'sorcery-points': 5 } };
    const rest = shortRest(spent, content, noDice);
    expect(rest.resourcesRecovered).toEqual({ 'sorcery-points': 3 }); // half the level
    expect(rest.character.resourcesUsed).toMatchObject({ 'sorcery-points': 2, 'sorcerous-restoration': 1 });
    expect(shortRest(rest.character, content, noDice).resourcesRecovered).toEqual({});
    expect(shortRest({ ...hero('kaan', 4), resourcesUsed: { 'sorcery-points': 3 } }, content, noDice).resourcesRecovered).toEqual({});
  });

  it("lends an ally a dragon's breath", () => {
    let enc = duel(5);
    stand(enc, 'o1', 5, 6);
    enc = act(enc, cast('kaan', 'dragons-breath', ['lira'], { choice: 'cold' })).encounter;
    expect(enc.combatants.kaan!.concentration).toBe('dragons-breath');
    enc = turnOf(enc, 'lira');
    // A 15-foot Cone from where she stands: whoever it can catch, the Sorcerer beside her as well.
    expect(turnOptions(enc, 'lira').features).toContainEqual({ feature: 'dragons-breath', cost: 'action', targets: ['kaan', 'o1'], area: { shape: { kind: 'cone', feet: 15 }, range: 0, origin: 'self', who: 'all' } });
    // Dexterity save 3 - 1 against the Sorcerer's DC 15: 3d6 Cold.
    const breath = act(enc, use('lira', 'dragons-breath', { targets: ['o1'] }), d20s([3], 2));
    expect(parts(breath)).toEqual(["Dragon's Breath 3d6 cold"]);
    expect(eventsOf(breath.events, 'save')[0]).toMatchObject({ dc: 15, ability: 'dex' });
    expect(breath.encounter.combatants.lira!.turn.actions).toBe(0);
  });
});

describe('Warlock', () => {
  const pit = (level: number): Encounter => arena([pc(hero('zehra', level)), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'near')]);
  const sword = (targetId: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}): CombatCommand => ({ type: 'attack', actorId: 'zehra', targetId, weapon: 'longsword', ...extra });

  it('casts every spell with its few Pact Magic slots, which a Short Rest brings back', () => {
    const enc = pit(5);
    expect(enc.combatants.zehra!.slots).toEqual([0, 0, 2]);
    expect(spellOf(enc, 'zehra', 'hex')).toMatchObject({ level: 1, slotLevels: [3] });
    // Burning Hands from a level 3 slot: 5d6.
    const burn = act(enc, cast('zehra', 'burning-hands', ['o2']), d20s([3]));
    expect(parts(burn)).toEqual(['Burning Hands 5d6 fire']);
    expect(burn.encounter.combatants.zehra!.slots).toEqual([0, 0, 1]);

    const tired = applyCombatant(hero('zehra', 5), { ...burn.encounter.combatants.zehra!, slots: [0, 0, 0] });
    expect(tired.slotsUsed).toEqual([0, 0, 2]);
    const rest = shortRest(tired, content, noDice);
    expect(rest.slotsRecovered).toEqual([3, 3]);
    expect(rest.character.slotsUsed).toEqual([0, 0, 0]);

    // Magical Cunning: a minute's rite brings back half of them, once per Long Rest. Not in a fight.
    expect(code(() => act(enc, use('zehra', 'magical-cunning')))).toBe('too-slow');
    const idle = freeEncounter([pc(tired)]);
    const rite = act(idle, use('zehra', 'magical-cunning'));
    expect(rite.encounter.combatants.zehra).toMatchObject({ slots: [0, 0, 1], resources: { 'magical-cunning': 0 } });
    expect(code(() => act(rite.encounter, use('zehra', 'magical-cunning')))).toBe('no-uses');
    expect(code(() => act(freeEncounter([pc(hero('zehra', 5))]), use('zehra', 'magical-cunning')))).toBe('full');
  });

  it('fires more beams as it grows, each with its invocations (Eldritch Blast)', () => {
    const enc = pit(9);
    enc.combatants.o2!.zone = 'far';
    expect(spellOf(enc, 'zehra', 'eldritch-blast')!.target).toMatchObject({ count: 2, repeat: true });
    // Two beams at level 5; Agonizing Blast adds CHA 4 to each.
    const blast = act(enc, cast('zehra', 'eldritch-blast', ['o1', 'o2']), d20s([12, 12], 3));
    expect(eventsOf(blast.events, 'attack').map((event) => event.targetId)).toEqual(['o1', 'o2']);
    expect(parts(blast, 0)).toEqual(['Eldritch Blast 1d10+4 force']);
    expect(parts(blast, 1)).toEqual(['Eldritch Blast 1d10+4 force']);
    expect(code(() => act(enc, cast('zehra', 'eldritch-blast', ['o1', 'o2', 'o1']), d20s([12, 12, 12])))).toBe('too-many-targets');
    expect(spellOf(pit(1), 'zehra', 'eldritch-blast')!.target).toMatchObject({ count: 1 });

    // Repelling Blast pushes a creature next to the Warlock out of melee.
    let close = pit(9);
    close = act(close, { type: 'move', actorId: 'zehra', toward: 'o2' }).encounter;
    expect(melee(close, 'zehra')).toEqual(['o2']);
    const shove = act(close, cast('zehra', 'eldritch-blast', ['o2', 'o2']), d20s([12, 12, 12], 3));
    expect(melee(shove.encounter, 'zehra')).toEqual([]);
  });

  it('curses a target with Hex and moves the curse when it dies', () => {
    let enc = pit(5);
    enc.combatants.o2!.hp = 5;
    const hex = act(enc, cast('zehra', 'hex', ['o2']));
    expect(hex.encounter.combatants.zehra).toMatchObject({ concentration: 'hex', slots: [0, 0, 1], turn: { bonusUsed: true } });
    // Every hit adds 1d6 Necrotic.
    const hit = act(hex.encounter, sword('o2'), d20s([12], 3));
    expect(parts(hit)).toEqual(['Longsword 1d8+3 slashing', 'Hex 1d6 necrotic']);
    expect(hit.encounter.combatants.o2!.dead).toBe(true);
    // Dark One's Blessing: CHA 3 + level 5 Temporary Hit Points for the kill.
    expect(eventsOf(hit.events, 'temp_hp')[0]).toMatchObject({ targetId: 'zehra', tempHp: 8 });
    // The curse can move to a new target on a later turn, without a slot.
    expect(ids(hit.encounter.combatants.zehra!.effects)).toContain('hex-free');
    enc = turnOf(act(hit.encounter, { type: 'end_turn', actorId: 'zehra' }).encounter, 'zehra');
    expect(spellOf(enc, 'zehra', 'hex')).toMatchObject({ again: true, slotLevels: [], targets: ['o1'] });
    const moved = act(enc, cast('zehra', 'hex', ['o1']));
    expect(moved.encounter.combatants.zehra!.slots).toEqual([0, 0, 1]);
    expect(ids(moved.encounter.combatants.o1!.effects)).toContain('hex');
  });

  it('answers a blow with Hellish Rebuke', () => {
    let enc = turnOf(pit(5), 'o2');
    // The Ogre hits for 2d8 + 4; the rebuke is 4d10 Fire from a level 3 slot, Dexterity save 3 - 1 against DC 15.
    const blow = act(enc, club('o2', 'zehra'), d20s([15, 3], 4));
    expect(eventsOf(blow.events, 'spell')[0]).toMatchObject({ casterId: 'zehra', spell: 'hellish-rebuke', slotLevel: 3, targets: ['o2'] });
    expect(parts(blow, 1)).toEqual(['Hellish Rebuke 4d10 fire']);
    expect(blow.encounter.combatants.zehra).toMatchObject({ reactionUsed: true, slots: [0, 0, 1] });
    enc.combatants.zehra!.settings = { ...enc.combatants.zehra!.settings!, autoHellishRebuke: false };
    expect(eventsOf(act(enc, club('o2', 'zehra'), d20s([15], 4)).events, 'spell')).toEqual([]);
    enc = turnOf(pit(5), 'o2');
    enc.combatants.zehra!.slots = [0, 0, 0];
    expect(eventsOf(act(enc, club('o2', 'zehra'), d20s([15], 4)).events, 'spell')).toEqual([]);
  });

  it('fights with its pact weapon: Charisma, two attacks, a smite and stolen life', () => {
    const early = pit(1);
    // The pact weapon is conjured: it needs no place in the pack. CHA 2, Proficiency 2.
    expect(turnOptions(early, 'zehra').attacks.find((attack) => attack.weapon === 'longsword')).toMatchObject({ attackBonus: 4, damage: '1d8+2' });
    expect(hero('zehra').inventory.map((item) => item.index)).not.toContain('longsword');

    const enc = pit(9);
    const option = turnOptions(enc, 'zehra').attacks.find((attack) => attack.weapon === 'longsword')!;
    expect(option).toMatchObject({ attackBonus: 8, damage: '1d8+4', smite: true });
    // Eldritch Smite: a Pact Magic slot for 1d8 Force and 1d8 more per slot level, and the target falls Prone. Lifedrinker: 1d6 once a turn.
    const smite = act(enc, sword('o2', { smite: true }), d20s([12], 3));
    expect(parts(smite)).toEqual(['Longsword 1d8+4 slashing', 'Lifedrinker 1d6 necrotic', 'Eldritch Smite 6d8 force']);
    expect(ids(smite.encounter.combatants.o2!.conditions)).toContain('prone');
    expect(smite.encounter.combatants.zehra).toMatchObject({ slots: [0, 0, 0, 0, 1], turn: { attacksLeft: 1, pactOnly: true } });
    // Thirsting Blade: the second attack is with the pact weapon, and one smite a turn.
    const options = turnOptions(smite.encounter, 'zehra').attacks;
    expect(options.map((attack) => attack.weapon)).toEqual(['longsword']);
    expect(options[0]!.smite).toBeUndefined();
    expect(code(() => act(smite.encounter, { type: 'attack', actorId: 'zehra', targetId: 'o2', weapon: 'dagger' }, d20s([12])))).toBe('pact-weapon');
    expect(code(() => act(smite.encounter, sword('o2', { smite: true }), d20s([12])))).toBe('once-per-turn');
    const second = act(smite.encounter, sword('o2'), d20s([12, 3], 3));
    expect(parts(second)).toEqual(['Longsword 1d8+4 slashing']);
    expect(code(() => act(second.encounter, sword('o2'), d20s([12])))).toBe('no-action');
    // A miss spends no slot.
    expect(act(enc, sword('o2', { smite: true }), d20s([2])).encounter.combatants.zehra!.slots).toEqual([0, 0, 0, 0, 2]);
    expect(code(() => act(enc, { type: 'attack', actorId: 'zehra', targetId: 'o2', weapon: 'dagger', smite: true }, d20s([12])))).toBe('no-feature');
    // Devouring Blade, level 12: three attacks.
    const late = act(pit(12), sword('o2'), d20s([12], 3));
    expect(late.encounter.combatants.zehra!.turn.attacksLeft).toBe(2);
  });

  it('casts the spells of its invocations without a slot', () => {
    const enc = pit(2);
    // Armor of Shadows is Mage Armor on the Warlock only, and it wears leather: only a slot can cast it, on someone else.
    expect(spellOf(enc, 'zehra', 'mage-armor')).toMatchObject({ free: false, slotLevels: [1], targets: [] });
    enc.combatants.zehra!.armored = false;
    enc.combatants.zehra!.ac = 13;
    expect(spellOf(enc, 'zehra', 'mage-armor')).toMatchObject({ free: true, freeSelf: true, slotLevels: [1], target: { type: 'creatures' }, targets: ['zehra'] });
    expect(code(() => act(arena([pc(hero('zehra', 2)), pc(hero('tavi', 1)), monster('ogre', 'o1', 'far')]), cast('zehra', 'mage-armor', ['tavi'], { free: true })))).toBe('invalid-target');
    const armor = act(enc, cast('zehra', 'mage-armor', [], { free: true }));
    expect(armor.encounter.combatants.zehra).toMatchObject({ slots: [2] });
    expect(ids(armor.encounter.combatants.zehra!.effects)).toContain('mage-armor');
    enc.combatants.zehra!.slots = [0];
    expect(spellOf(enc, 'zehra', 'mage-armor')).toMatchObject({ free: true, slotLevels: [], target: { type: 'self' } });

    // Mystic Arcanum: Eyebite once per Long Rest, without a slot.
    const late = pit(11);
    expect(spellOf(late, 'zehra', 'eyebite')).toMatchObject({ free: true, slotLevels: [] });
    const eye = act(late, cast('zehra', 'eyebite', ['o2'], { free: true, choice: 'asleep' }), d20s([3]));
    expect(eye.encounter.combatants.zehra).toMatchObject({ slots: [0, 0, 0, 0, 3], resources: { 'free-cast:eyebite': 0 } });
    expect(code(() => act(late, cast('zehra', 'eyebite', ['o2'], { choice: 'asleep' }), d20s([3])))).toBe('no-slot');
  });

  it("adds a d10 to a failed save or check (Dark One's Own Luck)", () => {
    const zehra = hero('zehra', 6);
    // Strength save -1 with a 5 against DC 10: the d10 shows 7.
    const saved = characterSave(zehra, content, { ability: 'str', dc: 10 }, fixedRng([5, 7]));
    expect(saved).toMatchObject({ success: true, total: 11, extra: [{ label: "Dark One's Own Luck", value: 7 }] });
    expect(saved.character.resourcesUsed).toMatchObject({ 'dark-ones-own-luck': 1 });
    // Not when the roll succeeds, when the player turned it off, or before level 6.
    expect(characterSave(zehra, content, { ability: 'str', dc: 4 }, fixedRng([5])).character.resourcesUsed).toEqual({});
    const off = { ...zehra, settings: { ...zehra.settings, autoDarkOnesLuck: false } };
    expect(characterSave(off, content, { ability: 'str', dc: 10 }, fixedRng([5])).success).toBe(false);
    expect(characterSave(hero('zehra', 5), content, { ability: 'str', dc: 10 }, fixedRng([5])).success).toBe(false);
  });

  it('chooses its Fiendish Resilience again after any rest', () => {
    const zehra = hero('zehra', 10);
    expect(characterView(zehra, content).sheet.resistances).toContain('fire');
    const rested = shortRest(zehra, content, noDice).character;
    expect(rested.restChoices).toEqual(['fiendishResilience']);
    expect(code(() => changeRestChoices(rested, content, { fiendishResilience: 'force' }))).toBe('bad-rest-choice');
    expect(code(() => changeRestChoices(rested, content, { landType: 'polar' }))).toBe('no-rest-choice');
    const cold = changeRestChoices(rested, content, { fiendishResilience: 'cold' });
    expect(characterView(cold, content).sheet.resistances).toContain('cold');
    expect(characterView(cold, content).sheet.resistances).not.toContain('fire');
    expect(code(() => changeRestChoices(cold, content, { fiendishResilience: 'fire' }))).toBe('no-rest-choice');
    expect(longRest(cold, content).character.restChoices).toEqual(['fiendishResilience']);
    expect(shortRest(hero('zehra', 9), content, noDice).character.restChoices).toBeUndefined();
  });
});
