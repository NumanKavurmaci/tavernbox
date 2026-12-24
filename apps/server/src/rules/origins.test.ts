import { describe, expect, it } from 'vitest';
import {
  BACKGROUNDS,
  BACKGROUND_IDS,
  CRAFTER_TOOLS,
  FAST_CRAFTING,
  GAMING_SETS,
  SKILLS,
  SPECIES_TRAITS,
  SPECIES_TRAITS_ELSEWHERE,
  applyCombatant,
  characterView,
  createCharacter,
  distanceFeet,
  effectiveSpeed,
  fastCraft,
  longRest,
  sheetOf,
  turnOptions,
  validateBuild,
  type BackgroundId,
  type Character,
  type CharacterBuild,
  type Encounter,
  type FeatChoice,
  type Skill,
} from '@dnd/rules-engine';
import { findEquipment, getBackgroundDef, loadSrd } from '@dnd/srd-data';
import { SAMPLE_BUILDS } from '../sample-party.ts';
import { field, ground, on, who } from './board-helpers.ts';
import { act, cast, content, custom, d20s, eventsOf, hero, monster, noDice, parts, pc, turnOf, use } from './helpers.ts';

/** Fighter skills, to pick the class skills from. */
const FIGHTER_SKILLS: readonly Skill[] = ['acrobatics', 'animal-handling', 'athletics', 'history', 'insight', 'intimidation', 'perception', 'persuasion', 'survival'];

/** What a background's Origin feat asks of the player, filled in. */
function featOf(id: BackgroundId, taken: readonly Skill[]): FeatChoice | undefined {
  const background = BACKGROUNDS[id];
  switch (background.feat) {
    case 'magic-initiate': {
      const list = background.magicInitiateList!;
      const spells = { cleric: ['guidance', 'sacred-flame', 'bless'], wizard: ['fire-bolt', 'light', 'shield'], druid: ['druidcraft', 'guidance', 'entangle'] }[list];
      return { id: 'magic-initiate', list, ability: 'wis', cantrips: spells.slice(0, 2), spell: spells[2]! };
    }
    case 'skilled':
      return { id: 'skilled', skills: SKILLS.filter((skill) => !taken.includes(skill)).slice(0, 3) };
    case 'musician':
      return { id: 'musician', instruments: ['drum', 'flute', 'lute'] };
    case 'crafter':
      return { id: 'crafter', tools: ['smiths-tools', 'carpenters-tools', 'weavers-tools'] };
    default:
      return undefined;
  }
}

/** An Orc Fighter of the background, with every choice the background asks for made. */
function of(id: BackgroundId, changes: Partial<CharacterBuild> = {}): CharacterBuild {
  const { humanFeat: _feat, speciesSkill: _skill, size: _size, ...base } = SAMPLE_BUILDS.lira;
  const background = BACKGROUNDS[id];
  const classSkills = FIGHTER_SKILLS.filter((skill) => !background.skills.includes(skill)).slice(0, 2);
  const feat = featOf(id, [...background.skills, ...classSkills]);
  return {
    ...base,
    speciesId: 'orc',
    backgroundId: id,
    backgroundIncreases: { [background.abilities[0]]: 2, [background.abilities[1]]: 1 },
    classSkills,
    ...(feat ? { backgroundFeat: feat } : {}),
    ...changes,
  };
}
const codes = (build: CharacterBuild): string[] => validateBuild(build, content).map((issue) => issue.code);
const made = (build: CharacterBuild) => createCharacter('x', build, content);
const carries = (build: CharacterBuild, index: string): number => made(build).inventory.find((item) => item.index === index)?.count ?? 0;

describe('backgrounds: the data and the engine agree', () => {
  it('has the sixteen backgrounds of the Player\'s Handbook', () => {
    expect(BACKGROUND_IDS).toHaveLength(16);
    expect(Object.keys(BACKGROUNDS)).toEqual([...BACKGROUND_IDS]);
  });

  it.each(BACKGROUND_IDS)('%s: abilities, feat, skills, tool and equipment', (id) => {
    const engine = BACKGROUNDS[id];
    const data = getBackgroundDef(id);
    expect(engine.name).toBe(data.name);
    expect([...engine.abilities]).toEqual(data.abilityScores);
    expect(engine.feat).toBe(data.feat.index);
    expect(engine.magicInitiateList).toBe(data.feat.note?.toLowerCase());
    expect([...engine.skills].sort()).toEqual([...data.skillProficiencies].sort());
    expect(engine.tool ? [engine.tool] : []).toEqual(data.toolProficiencies);
    // A tool of the player's choice is a proficiency in the data, and a pick in the kit; a Wayfarer's is only the pick.
    if (!engine.tool) expect([...(engine.toolChoice ?? [])].sort()).toEqual([...(data.toolChoice?.from ?? [])].sort());
    const [kit, gold] = data.startingEquipment;
    const items = (list: ReadonlyArray<{ index: string; count: number }>) => list.map((item) => `${item.count} ${item.index}`).sort();
    // An Acolyte's Holy Symbol is a pick in the data; the engine hands out an Amulet.
    const fixed = id === 'acolyte' ? ['amulet'] : [];
    expect(items(engine.kit.items.filter((item) => !fixed.includes(item.index)))).toEqual(items(kit!.items));
    expect(kit!.picks).toHaveLength((engine.toolChoice ? 1 : 0) + fixed.length);
    expect(engine.kit.gp).toBe(kit!.gp);
    expect(engine.gold).toBe(gold!.gp);
  });

  it.each(BACKGROUND_IDS)('%s: makes a character', (id) => {
    expect(codes(of(id))).toEqual([]);
    const view = characterView(made(of(id)), content);
    expect(view.sheet.skillProficiencies).toEqual(expect.arrayContaining([...BACKGROUNDS[id].skills]));
    expect(view.sheet.feats).toContain(BACKGROUNDS[id].feat);
    for (const item of view.inventory) expect(findEquipment(item.index), item.index).toBeDefined();
  });
});

describe('a background\'s tool of choice', () => {
  it('trains the tool picked and puts it in the kit', () => {
    const guard = of('guard', { backgroundTool: 'playing-cards' });
    expect(characterView(made(guard), content).sheet.tools).toContain('playing-cards');
    expect(carries(guard, 'playing-cards')).toBe(1);
    expect(carries(guard, 'dice')).toBe(0);
    const artisan = of('artisan', { backgroundTool: 'jewelers-tools' });
    expect(characterView(made(artisan), content).sheet.tools).toEqual(expect.arrayContaining(['jewelers-tools', 'smiths-tools', 'carpenters-tools', 'weavers-tools']));
    expect(carries(artisan, 'jewelers-tools')).toBe(1);
    expect(carries(of('entertainer', { backgroundTool: 'viol' }), 'viol')).toBe(1);
    // Taking the gold leaves the kit and its tool behind, not the training.
    const rich = of('noble', { backgroundTool: 'dragonchess', backgroundKit: 'gold' });
    expect(carries(rich, 'dragonchess')).toBe(0);
    expect(characterView(made(rich), content).sheet.tools).toContain('dragonchess');
  });

  it('is the first on the list for a build that names none', () => {
    // Characters made before there was a choice: a Soldier's dice.
    expect(SAMPLE_BUILDS.lira.backgroundTool).toBeUndefined();
    expect(characterView(made(SAMPLE_BUILDS.lira), content).sheet.tools).toContain(GAMING_SETS[0]);
    expect(carries(SAMPLE_BUILDS.lira, 'dice')).toBe(1);
  });

  it('gives a Wayfarer the Gaming Set without the training', () => {
    const wayfarer = of('wayfarer', { backgroundTool: 'three-dragon-ante' });
    expect(carries(wayfarer, 'three-dragon-ante')).toBe(1);
    const tools = characterView(made(wayfarer), content).sheet.tools;
    expect(tools).toContain('thieves-tools');
    expect(tools).not.toContain('three-dragon-ante');
  });

  it('refuses a tool the background does not offer', () => {
    expect(codes(of('guard', { backgroundTool: 'lute' }))).toEqual(['background-tool']);
    expect(codes(of('hermit', { backgroundTool: 'dice' }))).toEqual(['background-tool']);
  });
});

describe('Crafter', () => {
  const artisan = (changes: Partial<CharacterBuild> = {}) => of('artisan', { backgroundTool: 'smiths-tools', ...changes });

  it('trains three different Artisan\'s Tools from the Fast Crafting table', () => {
    expect(CRAFTER_TOOLS).toHaveLength(8);
    for (const index of Object.entries(FAST_CRAFTING).flat(2)) expect(findEquipment(index), index).toBeDefined();
    expect(codes(artisan({ backgroundFeat: undefined }))).toEqual(['feat-missing']);
    expect(codes(artisan({ backgroundFeat: { id: 'crafter', tools: ['smiths-tools', 'smiths-tools', 'masons-tools'] } }))).toEqual(['crafter-tools']);
    expect(codes(artisan({ backgroundFeat: { id: 'crafter', tools: ['smiths-tools', 'masons-tools'] } }))).toEqual(['crafter-tools']);
    // Jeweler's Tools make nothing quickly.
    expect(codes(artisan({ backgroundFeat: { id: 'crafter', tools: ['smiths-tools', 'masons-tools', 'jewelers-tools'] } }))).toEqual(['crafter-tools']);
  });

  it('makes one item after a Long Rest, which lasts until the next', () => {
    const fresh = made(artisan());
    expect(characterView(fresh, content).crafting).toBeUndefined();
    expect(() => fastCraft(fresh, content, 'caltrops')).toThrow(/after a Long Rest/);
    const rested = longRest(fresh, content, noDice).character;
    // It carries the Smith's Tools only: nothing of the carpenter's or the weaver's.
    expect(characterView(rested, content).crafting).toEqual({ options: [...FAST_CRAFTING['smiths-tools']] });
    expect(() => fastCraft(rested, content, 'rope')).toThrow(/tools make/);
    const crafted = fastCraft(rested, content, 'grappling-hook');
    expect(crafted.inventory).toContainEqual({ index: 'grappling-hook', count: 1 });
    expect(characterView(crafted, content).crafting).toEqual({ item: 'grappling-hook' });
    expect(() => fastCraft(crafted, content, 'caltrops')).toThrow(/after a Long Rest/);
    const next = longRest(crafted, content, noDice).character;
    expect(next.inventory.some((item) => item.index === 'grappling-hook')).toBe(false);
    expect(characterView(next, content).crafting?.options).toContain('grappling-hook');
  });

  it('opens nothing for those without the feat, or without their tools', () => {
    expect(longRest(made(of('farmer')), content, noDice).character.crafting).toBeUndefined();
    const rested = longRest(made(artisan({ backgroundKit: 'gold' })), content, noDice).character;
    expect(characterView(rested, content).crafting).toEqual({ options: [] });
    expect(() => fastCraft(rested, content, 'caltrops')).toThrow(/carries none/);
  });
});

describe('species traits in a fight', () => {
  // Korg the Barbarian, born to another people for the test.
  const dragonborn = (level: number) => custom('korg', level, { build: { speciesId: 'dragonborn', lineage: 'draconic-ancestor-red' } });
  const goliath = (level: number) => custom('korg', level, { build: { speciesId: 'goliath', lineage: 'giant-ancestry-stones-endurance' } });
  const offered = (enc: Encounter, feature: string) => turnOptions(enc, 'korg').features.find((entry) => entry.feature === feature);
  const ogre = () => on(monster('ogre', 'o', 'far'), 11, 9);

  it('gives a Dragonborn of level 5 wings for the fight, once between Long Rests', () => {
    expect(sheetOf(dragonborn(4), content).traits).not.toContain('draconic-flight');
    const enc = field([on(pc(dragonborn(5)), 3, 4), ogre()]);
    expect(offered(enc, 'draconic-flight')).toMatchObject({ cost: 'bonus', uses: 1 });
    const flown = act(enc, { type: 'feature', actorId: 'korg', feature: 'draconic-flight' }).encounter;
    const korg = who(flown, 'korg');
    // A Fly Speed as great as its Speed.
    expect(korg.effects.find((state) => state.id === 'fly')).toMatchObject({ value: korg.speed });
    expect(korg.turn.bonusUsed).toBe(true);
    expect(offered(flown, 'draconic-flight')).toBeUndefined();
    expect(() => act(flown, { type: 'feature', actorId: 'korg', feature: 'draconic-flight' })).toThrow();
    expect(applyCombatant(dragonborn(5), korg).resourcesUsed['draconic-flight']).toBe(1);
    expect(longRest(applyCombatant(dragonborn(5), korg), content).character.resourcesUsed['draconic-flight'] ?? 0).toBe(0);
  });

  it('lets a Goliath of level 5 grow Large: four squares, 10 feet more Speed, Advantage on Strength checks', () => {
    expect(sheetOf(goliath(4), content).traits).not.toContain('large-form');
    const enc = field([on(pc(goliath(5)), 3, 4), ogre()]);
    const before = effectiveSpeed(who(enc, 'korg'));
    const grown = act(enc, { type: 'feature', actorId: 'korg', feature: 'large-form' }).encounter;
    expect(who(grown, 'korg')).toMatchObject({ size: 'large', at: { x: 3, y: 4 } });
    expect(effectiveSpeed(who(grown, 'korg'))).toBe(before + 10);
    // It takes up the squares to its east and south too: a creature two squares off is now next to it.
    const near = (in_: Encounter) => distanceFeet(in_, who(in_, 'korg'), { ...who(in_, 'o'), at: { x: 5, y: 5 } });
    expect([near(enc), near(grown)]).toEqual([10, 5]);
    expect(offered(grown, 'large-form')).toBeUndefined();
    // Held by the Ogre on a later turn: Powerful Build and the Large Form both help it out.
    who(grown, 'korg').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o', escapeDc: 12 });
    const out = act(grown, { type: 'escape', actorId: 'korg' }, d20s([3, 15]));
    expect(eventsOf(out.events, 'check')[0]!.roll).toMatchObject({ mode: 'advantage', advantage: ['Powerful Build', 'Large Form'] });
  });

  it('gives every Goliath Advantage on the check that ends a grapple', () => {
    const held = (c: Character) => {
      const enc = field([on(pc(c), 3, 4), on(monster('ogre', 'o', 'near'), 4, 4)]);
      who(enc, c.id).conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o', escapeDc: 12 });
      return eventsOf(act(enc, { type: 'escape', actorId: c.id }, d20s([3, 15])).events, 'check')[0]!.roll;
    };
    expect(held(goliath(1))).toMatchObject({ mode: 'advantage', advantage: ['Powerful Build'] });
    expect(held(hero('korg'))).toMatchObject({ mode: 'normal', advantage: [] });
  });

  it('lets a Halfling slip through the space of a bigger foe, without stopping there', () => {
    // A wall from north to south with one gap, and a Bandit standing in the gap.
    const gap = ground(ground().ground.map((row, y) => (y === 4 ? row : `${row.slice(0, 5)}#${row.slice(6)}`)));
    const beyond = (c: Character) => {
      const enc = field([on(pc(c), 3, 4), on(monster('bandit', 'b', 'near'), 5, 4)], gap);
      return turnOptions(enc, c.id).steps!.filter(([x]) => x >= 5).map(([x, y]) => `${x},${y}`);
    };
    expect(who(field([pc(hero('doran'))]), 'doran').size).toBe('small');
    expect(beyond(hero('doran'))).toContain('6,4');
    expect(beyond(hero('doran'))).not.toContain('5,4');
    expect(beyond(hero('lira'))).toEqual([]);
  });

  describe('the Aasimar', () => {
    const aasimar = (level: number, base: 'korg' | 'maren' = 'korg') => custom(base, level, { build: { speciesId: 'aasimar' } });
    const bandit = (id: string, x: number, y: number) => on(monster('bandit', id, 'near'), x, y);
    const reveal = (enc: Encounter, choice: string, dice = noDice) => act(enc, use('korg', 'celestial-revelation', { choice }), dice);

    it('resists Necrotic and Radiant damage, sees in the dark and knows Light, cast with Charisma', () => {
      const sheet = sheetOf(aasimar(1), content);
      expect(sheet.resistances).toEqual(expect.arrayContaining(['necrotic', 'radiant']));
      expect(sheet.darkvision).toBe(60);
      expect(sheet.spells.find((spell) => spell.index === 'light')).toMatchObject({ ability: 'cha', source: 'species' });
      expect(sheet.traits).toEqual(expect.arrayContaining(['celestial-resistance', 'healing-hands', 'light-bearer']));
      expect(sheet.traits).not.toContain('celestial-revelation');
      expect(sheetOf(aasimar(3), content).traits).toContain('celestial-revelation');
      // Medium or Small, as the player likes.
      expect(validateBuild({ ...aasimar(1).build, size: 'small' }, content)).toEqual([]);
    });

    it('heals a d4 for each point of its Proficiency Bonus with a touch, once between Long Rests', () => {
      const enc = field([on(pc(aasimar(5)), 3, 4), on(pc(hero('lira', 5)), 4, 4), on(pc(hero('doran', 5)), 9, 4), on(monster('ogre', 'o', 'far'), 11, 9)]);
      for (const id of ['lira', 'doran']) who(enc, id).hp = 5;
      // Only the friend it can touch is offered.
      expect(offered(enc, 'healing-hands')).toMatchObject({ cost: 'action', uses: 1, targets: ['lira'], maxTargets: 1 });
      expect(() => act(enc, use('korg', 'healing-hands', { targets: ['doran'] }))).toThrow(/must touch/);
      const healed = act(enc, use('korg', 'healing-hands', { targets: ['lira'] }), d20s([], 3)).encounter;
      expect(who(healed, 'lira').hp).toBe(5 + 3 * 3);
      expect(who(healed, 'korg').turn.actions).toBe(0);
      expect(offered(healed, 'healing-hands')).toBeUndefined();
      expect(longRest(applyCombatant(aasimar(5), who(healed, 'korg')), content).character.resourcesUsed['healing-hands'] ?? 0).toBe(0);
    });

    it('takes wing with Heavenly Wings and adds its Proficiency Bonus to one hit on each of its turns', () => {
      const enc = field([on(pc(aasimar(5)), 3, 4), on(monster('ogre', 'o', 'far'), 4, 4)]);
      expect(offered(enc, 'celestial-revelation')).toMatchObject({ cost: 'bonus', uses: 1, choices: ['heavenly-wings', 'inner-radiance', 'necrotic-shroud'] });
      expect(() => reveal(enc, 'halo')).toThrow(/takes one of/);
      const winged = reveal(enc, 'heavenly-wings').encounter;
      const korg = who(winged, 'korg');
      expect(korg.effects.find((state) => state.id === 'fly')).toMatchObject({ value: korg.speed });
      expect(offered(winged, 'celestial-revelation')).toBeUndefined();
      // Two hits on its turn: the light rides on the first only.
      const hit = { type: 'attack', actorId: 'korg', targetId: 'o', weapon: 'greataxe' } as const;
      const first = act(winged, hit, d20s([15], 3));
      expect(parts(first)).toContainEqual('Celestial Revelation 3 radiant');
      expect(parts(act(first.encounter, hit, d20s([15], 3)))).not.toContainEqual('Celestial Revelation 3 radiant');
      // And again on its next turn.
      const later = act(turnOf(act(first.encounter, { type: 'end_turn', actorId: 'korg' }, noDice).encounter, 'korg'), hit, d20s([15], 3));
      expect(parts(later)).toContainEqual('Celestial Revelation 3 radiant');
      // A minute: the wings and the light count their ten turns each, not five between them.
      let turns = winged;
      for (let n = 0; n < 9; n += 1) turns = turnOf(act(turns, { type: 'end_turn', actorId: 'korg' }, noDice).encounter, 'korg');
      expect(who(turns, 'korg').effects.map((state) => state.id)).toEqual(expect.arrayContaining(['celestial-revelation', 'fly']));
      turns = turnOf(act(turns, { type: 'end_turn', actorId: 'korg' }, noDice).encounter, 'korg');
      expect(who(turns, 'korg').effects.map((state) => state.id)).not.toEqual(expect.arrayContaining(['fly']));
    });

    it('sears everyone within 10 feet with Inner Radiance as its turn ends, friend and foe', () => {
      const enc = field([on(pc(aasimar(5)), 3, 4), on(pc(hero('lira', 5)), 4, 4), bandit('near', 5, 4), bandit('off', 7, 4)]);
      const bright = reveal(enc, 'inner-radiance').encounter;
      const ended = act(bright, { type: 'end_turn', actorId: 'korg' }, noDice);
      const seared = eventsOf(ended.events, 'damage').filter((event) => event.parts.some((part) => part.label === 'Inner Radiance'));
      expect(seared.map((event) => [event.targetId, event.amount])).toEqual(expect.arrayContaining([['lira', 3], ['near', 3]]));
      expect(seared.map((event) => event.targetId)).not.toContain('off');
      expect(seared.map((event) => event.targetId)).not.toContain('korg');
    });

    it('frightens the foes within 10 feet under the Necrotic Shroud, and its extra damage is Necrotic', () => {
      const enc = field([on(pc(aasimar(5)), 3, 4), on(pc(hero('lira', 5)), 3, 5), bandit('weak', 4, 4), bandit('firm', 4, 5), bandit('off', 8, 4)]);
      // The first Bandit fails its Charisma save, the second makes it.
      const shrouded = reveal(enc, 'necrotic-shroud', d20s([2, 19]));
      expect(eventsOf(shrouded.events, 'save').map((event) => [event.combatantId, event.ability])).toEqual([['weak', 'cha'], ['firm', 'cha']]);
      expect(who(shrouded.encounter, 'weak').conditions).toContainEqual(expect.objectContaining({ id: 'frightened', sourceId: 'korg' }));
      for (const id of ['firm', 'off', 'lira']) expect(who(shrouded.encounter, id).conditions.some((state) => state.id === 'frightened')).toBe(false);
      // The Greataxe cleaves on into the second Bandit: the extra damage is for one target a turn.
      const struck = act(shrouded.encounter, { type: 'attack', actorId: 'korg', targetId: 'weak', weapon: 'greataxe' }, d20s([15, 15], 3));
      expect(parts(struck)).toContainEqual('Celestial Revelation 3 necrotic');
      expect(parts(struck, 1)).not.toContainEqual('Celestial Revelation 3 necrotic');
    });

    it('adds the same to a spell that harms one creature', () => {
      const maren = aasimar(5, 'maren');
      const enc = field([on(pc(maren), 3, 4), on(pc(hero('lira', 5)), 3, 6), bandit('b', 6, 4)]);
      const winged = act(enc, use('maren', 'celestial-revelation', { choice: 'heavenly-wings' }), noDice).encounter;
      const flame = act(winged, cast('maren', 'sacred-flame', { targets: ['b'] }), d20s([2], 4));
      expect(parts(flame)).toContainEqual('Celestial Revelation 3 radiant');
    });
  });

  it('knows every species trait of the rules data: applied here, kept in the species table, or left for a later stage', () => {
    const families = /^(draconic-breath-weapon|draconic-damage-resistance|darkvision|giant-ancestry|gnomish-lineage|lineage-resistance|lineage-spell)-/;
    const single = loadSrd('traits').map((entry) => entry.index).filter((index) => !families.test(index));
    const unknown = single.filter((index) => !(SPECIES_TRAITS as readonly string[]).includes(index) && !Object.hasOwn(SPECIES_TRAITS_ELSEWHERE, index));
    expect(unknown).toEqual([]);
    // Nothing is listed twice, and nothing is listed that the data does not have.
    expect(Object.keys(SPECIES_TRAITS_ELSEWHERE).filter((index) => (SPECIES_TRAITS as readonly string[]).includes(index) || !single.includes(index))).toEqual([]);
  });
});
