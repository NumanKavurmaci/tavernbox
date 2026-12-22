import { describe, expect, it } from 'vitest';
import {
  BACKGROUNDS,
  BACKGROUND_IDS,
  CRAFTER_TOOLS,
  FAST_CRAFTING,
  GAMING_SETS,
  SKILLS,
  characterView,
  createCharacter,
  fastCraft,
  longRest,
  validateBuild,
  type BackgroundId,
  type CharacterBuild,
  type FeatChoice,
  type Skill,
} from '@dnd/rules-engine';
import { findEquipment, getBackgroundDef } from '@dnd/srd-data';
import { SAMPLE_BUILDS } from '../sample-party.ts';
import { content, noDice } from './helpers.ts';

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
