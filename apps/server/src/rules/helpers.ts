import { isDeepStrictEqual } from 'node:util';
import {
  RuleError,
  addItems,
  applyCommand,
  attune,
  carriedWeapons,
  castingAt,
  characterCombatant,
  combatSuperiority,
  createCharacter,
  engagePair,
  footprint,
  neighbours,
  put,
  currentId,
  fixedRng,
  itemKey,
  levelUp,
  monsterCombatant,
  subclassSpells,
  startEncounter,
  turnOptions,
  wear,
  MAX_LEVEL,
  type AutoReaction,
  type Board,
  type Character,
  type CharacterBuild,
  type CombatCommand,
  type CombatEvent,
  type Combatant,
  type Encounter,
  type InventoryItem,
  type InvocationChoice,
  type LevelFeat,
  type ManeuverId,
  type Rng,
} from '@dnd/rules-engine';
import { CombatCommandSchema } from '@dnd/shared';
import { srdContent } from '@dnd/srd-data';
import { SAMPLE_BUILDS } from '../sample-party.ts';

/**
 * Helpers for the rules tests. They run the engine against the real SRD data,
 * which is why they live in the server package: it is the one place that
 * depends on both the engine and the data.
 */
export const content = srdContent();

/** Dice that must not be rolled: for commands that are pure bookkeeping. */
export const noDice: Rng = fixedRng([]);

/**
 * Test characters for the classes that are not in the starting party: a
 * Barbarian, a Monk, a Paladin, a Ranger, a Bard, a Druid, a Sorcerer and a
 * Warlock.
 */
const EXTRA_BUILDS = {
  korg: {
    name: 'Korg',
    classId: 'barbarian',
    level: 1,
    speciesId: 'dwarf',
    backgroundId: 'soldier',
    abilityMethod: 'standard-array',
    baseAbilities: { str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10 },
    backgroundIncreases: { str: 2, con: 1 },
    classSkills: ['perception', 'survival'],
    weaponMasteries: ['greataxe', 'handaxe'],
    kit: 'a',
  },
  suna: {
    name: 'Suna',
    classId: 'monk',
    level: 1,
    speciesId: 'elf',
    lineage: 'elven-lineage-wood-elf',
    speciesSkill: 'perception',
    speciesSpellAbility: 'wis',
    backgroundId: 'criminal',
    abilityMethod: 'standard-array',
    baseAbilities: { str: 10, dex: 15, con: 13, int: 8, wis: 14, cha: 12 },
    backgroundIncreases: { dex: 2, con: 1 },
    classSkills: ['acrobatics', 'insight'],
    classTools: ['flute'],
    kit: 'a',
  },
  aldric: {
    name: 'Aldric',
    classId: 'paladin',
    level: 1,
    speciesId: 'human',
    size: 'medium',
    speciesSkill: 'insight',
    backgroundId: 'soldier',
    abilityMethod: 'standard-array',
    baseAbilities: { str: 15, dex: 10, con: 13, int: 8, wis: 12, cha: 14 },
    backgroundIncreases: { str: 2, con: 1 },
    classSkills: ['persuasion', 'religion'],
    weaponMasteries: ['longsword', 'javelin'],
    preparedSpells: ['bless', 'cure-wounds'],
    humanFeat: { id: 'alert' },
    kit: 'a',
  },
  nira: {
    name: 'Nira',
    classId: 'ranger',
    level: 1,
    speciesId: 'human',
    size: 'medium',
    speciesSkill: 'insight',
    backgroundId: 'criminal',
    abilityMethod: 'standard-array',
    baseAbilities: { str: 12, dex: 15, con: 13, int: 10, wis: 14, cha: 8 },
    backgroundIncreases: { dex: 2, con: 1 },
    classSkills: ['perception', 'survival', 'nature'],
    weaponMasteries: ['longbow', 'shortsword'],
    preparedSpells: ['cure-wounds', 'ensnaring-strike'],
    humanFeat: { id: 'skilled', skills: ['athletics', 'animal-handling', 'medicine'] },
    kit: 'a',
  },
  melis: {
    name: 'Melis',
    classId: 'bard',
    level: 1,
    speciesId: 'halfling',
    backgroundId: 'acolyte',
    abilityMethod: 'standard-array',
    baseAbilities: { str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15 },
    backgroundIncreases: { cha: 2, wis: 1 },
    classSkills: ['performance', 'persuasion', 'deception'],
    classTools: ['lute', 'flute', 'drum'],
    cantrips: ['vicious-mockery', 'starry-wisp'],
    preparedSpells: ['healing-word', 'dissonant-whispers', 'hideous-laughter', 'faerie-fire'],
    backgroundFeat: { id: 'magic-initiate', list: 'cleric', ability: 'cha', cantrips: ['sacred-flame', 'guidance'], spell: 'bless' },
    kit: 'a',
  },
  yaren: {
    name: 'Yaren',
    classId: 'druid',
    level: 1,
    speciesId: 'dwarf',
    backgroundId: 'sage',
    abilityMethod: 'standard-array',
    baseAbilities: { str: 8, dex: 14, con: 13, int: 10, wis: 15, cha: 12 },
    backgroundIncreases: { wis: 2, con: 1 },
    classSkills: ['nature', 'perception'],
    primalOrder: 'magician',
    cantrips: ['produce-flame', 'shillelagh', 'starry-wisp'],
    preparedSpells: ['cure-wounds', 'entangle', 'faerie-fire', 'thunderwave'],
    backgroundFeat: { id: 'magic-initiate', list: 'wizard', ability: 'wis', cantrips: ['fire-bolt', 'light'], spell: 'magic-missile' },
    kit: 'a',
  },
  kaan: {
    name: 'Kaan',
    classId: 'sorcerer',
    level: 1,
    speciesId: 'halfling',
    backgroundId: 'acolyte',
    abilityMethod: 'standard-array',
    baseAbilities: { str: 8, dex: 13, con: 14, int: 10, wis: 12, cha: 15 },
    backgroundIncreases: { cha: 2, wis: 1 },
    classSkills: ['arcana', 'persuasion'],
    cantrips: ['fire-bolt', 'ray-of-frost', 'sorcerous-burst', 'true-strike'],
    preparedSpells: ['magic-missile', 'burning-hands'],
    backgroundFeat: { id: 'magic-initiate', list: 'cleric', ability: 'cha', cantrips: ['sacred-flame', 'light'], spell: 'healing-word' },
    kit: 'a',
  },
  zehra: {
    name: 'Zehra',
    classId: 'warlock',
    level: 1,
    speciesId: 'dwarf',
    backgroundId: 'criminal',
    abilityMethod: 'standard-array',
    baseAbilities: { str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15 },
    backgroundIncreases: { dex: 2, con: 1 },
    classSkills: ['arcana', 'intimidation'],
    cantrips: ['eldritch-blast', 'chill-touch'],
    preparedSpells: ['hex', 'hellish-rebuke'],
    invocations: [{ id: 'pact-of-the-blade', weapon: 'longsword' }],
    kit: 'a',
  },
} satisfies Record<string, CharacterBuild>;

export const TEST_BUILDS: Readonly<Record<keyof typeof SAMPLE_BUILDS | keyof typeof EXTRA_BUILDS, CharacterBuild>> = {
  ...SAMPLE_BUILDS,
  ...EXTRA_BUILDS,
};

export type SampleId = keyof typeof TEST_BUILDS;

const asi = (increases: Partial<Record<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', number>>): LevelFeat => ({
  id: 'ability-score-improvement',
  increases,
});

/** Adds to a list as the levels go by: each entry is what one level appends. */
function growing<T = string>(start: readonly T[], additions: Record<number, readonly T[]>): Record<number, T[]> {
  const byLevel: Record<number, T[]> = {};
  let current = [...start];
  for (let level = 2; level <= MAX_LEVEL; level += 1) {
    current = [...current, ...(additions[level] ?? [])];
    byLevel[level] = current;
  }
  return byLevel;
}

const TAVI_BOOK = growing(SAMPLE_BUILDS.tavi.spellbook!, {
  2: ['chromatic-orb', 'false-life'],
  3: ['scorching-ray', 'shatter', 'misty-step', 'hold-person'],
  4: ['invisibility', 'blur'],
  5: ['fireball', 'haste', 'lightning-bolt'],
  6: ['slow', 'hypnotic-pattern'],
  7: ['banishment', 'greater-invisibility', 'ice-storm'],
  8: ['dimension-door', 'wall-of-fire'],
  9: ['hold-monster', 'cloudkill', 'cone-of-cold'],
  10: ['stoneskin', 'fear'],
  11: ['disintegrate', 'circle-of-death', 'chain-lightning'],
  12: ['sunbeam', 'freezing-sphere'],
  13: ['vitriolic-sphere', 'synaptic-static'],
  14: ['steel-wind-strike', 'wall-of-force'],
  15: ['blight', 'fly'],
  16: ['polymorph', 'confusion'],
  17: ['finger-of-death', 'meteor-swarm'],
  18: ['delayed-blast-fireball', 'weird'],
  19: ['sunburst', 'time-stop'],
  20: ['maze', 'prismatic-wall'],
});
const TAVI_PREPARED = growing(['magic-missile', 'shield', 'mage-armor'], {
  2: ['sleep', 'burning-hands'],
  3: ['scorching-ray'],
  4: ['misty-step'],
  5: ['fireball', 'haste'],
  6: ['slow'],
  7: ['banishment'],
  8: ['wall-of-fire'],
  9: ['hold-monster', 'cone-of-cold'],
  10: ['stoneskin'],
  11: ['chain-lightning'],
  13: ['vitriolic-sphere'],
  14: ['steel-wind-strike'],
  15: ['synaptic-static'],
  16: ['wall-of-force', 'fly'],
  17: ['meteor-swarm'],
  18: ['weird'],
  19: ['time-stop'],
  20: ['prismatic-wall'],
});
// Bless and Cure Wounds become Life Domain spells at level 3, so the list starts again there.
const MAREN_PREPARED = growing(['healing-word', 'guiding-bolt', 'bane'], {
  3: ['spiritual-weapon', 'hold-person', 'inflict-wounds'],
  4: ['prayer-of-healing'],
  5: ['spirit-guardians', 'beacon-of-hope'],
  6: ['protection-from-energy'],
  7: ['banishment'],
  8: ['blindness-deafness'],
  9: ['flame-strike', 'insect-plague'],
  10: ['raise-dead'],
  11: ['heal'],
  13: ['harm'],
  15: ['blade-barrier'],
  17: ['mass-heal'],
  18: ['holy-aura'],
  19: ['power-word-heal'],
  20: ['earthquake'],
});

// Divine Smite, Find Steed and the Oath of Devotion spells are always prepared and are not on this list.
const ALDRIC_PREPARED = growing(['bless', 'cure-wounds'], {
  2: ['searing-smite'],
  3: ['heroism'],
  4: ['divine-favor'],
  5: ['shining-smite'],
  7: ['magic-weapon'],
  9: ['lesser-restoration', 'revivify'],
  11: ['prayer-of-healing'],
  13: ['death-ward'],
  15: ['staggering-smite'],
  17: ['command', 'banishing-smite'],
  19: ['destructive-wave'],
});
// Hunter's Mark is always prepared.
const NIRA_PREPARED = growing(['cure-wounds', 'ensnaring-strike'], {
  2: ['entangle'],
  3: ['longstrider'],
  4: ['jump'],
  5: ['barkskin'],
  7: ['lesser-restoration'],
  9: ['conjure-animals', 'revivify'],
  11: ['magic-weapon'],
  13: ['conjure-barrage'],
  15: ['grasping-vine'],
  17: ['fog-cloud', 'spike-growth'],
  19: ['pass-without-trace'],
});

// The College of Lore's Magical Discoveries are a list of their own; Cone of Cold at level 10 is a Magical Secret.
const MELIS_PREPARED = growing(EXTRA_BUILDS.melis.preparedSpells, {
  2: ['sleep'],
  3: ['heat-metal'],
  4: ['hold-person'],
  5: ['hypnotic-pattern', 'slow'],
  6: ['mass-healing-word'],
  7: ['confusion'],
  8: ['greater-invisibility'],
  9: ['hold-monster', 'dominate-person'],
  10: ['cone-of-cold'],
  11: ['eyebite'],
  13: ['synaptic-static'],
  15: ['mass-suggestion'],
  17: ['power-word-stun'],
  18: ['true-polymorph'],
  19: ['regenerate'],
  20: ['befuddlement'],
});
// Speak with Animals and the spells of the land are always prepared.
const YAREN_PREPARED = growing(EXTRA_BUILDS.yaren.preparedSpells, {
  2: ['healing-word'],
  3: ['moonbeam'],
  4: ['flaming-sphere'],
  5: ['call-lightning', 'conjure-animals'],
  6: ['heat-metal'],
  7: ['conjure-woodland-beings'],
  8: ['wall-of-fire'],
  9: ['conjure-elemental', 'contagion'],
  10: ['mass-cure-wounds'],
  11: ['sunbeam'],
  13: ['ice-storm'],
  15: ['cone-of-cold'],
  17: ['storm-of-vengeance'],
  18: ['shapechange'],
  19: ['earthquake'],
  20: ['reverse-gravity'],
});
const YAREN_FORMS = growing(['wolf', 'panther', 'giant-badger', 'constrictor-snake'], {
  4: ['black-bear', 'crocodile'],
  8: ['brown-bear', 'giant-bat'],
});
// The Draconic spells are always prepared.
const KAAN_PREPARED = growing(EXTRA_BUILDS.kaan.preparedSpells, {
  2: ['shield', 'sleep'],
  3: ['scorching-ray', 'web'],
  4: ['hold-person'],
  5: ['fireball', 'haste'],
  6: ['lightning-bolt'],
  7: ['wall-of-fire'],
  8: ['banishment'],
  9: ['cone-of-cold', 'hold-monster'],
  10: ['telekinesis'],
  11: ['chain-lightning'],
  13: ['disintegrate'],
  15: ['cloudkill'],
  17: ['meteor-swarm'],
  18: ['fire-storm'],
  19: ['power-word-kill'],
  20: ['wish'],
});
// The Fiend spells are always prepared.
const ZEHRA_PREPARED = growing(EXTRA_BUILDS.zehra.preparedSpells, {
  2: ['charm-person'],
  3: ['hold-person'],
  4: ['misty-step'],
  5: ['fly'],
  6: ['vampiric-touch'],
  7: ['banishment'],
  8: ['blight'],
  9: ['hold-monster'],
  11: ['mislead'],
  13: ['hunger-of-hadar'],
  15: ['synaptic-static'],
  17: ['dimension-door'],
  19: ['dispel-magic'],
});
const ZEHRA_INVOCATIONS = growing<InvocationChoice>(EXTRA_BUILDS.zehra.invocations, {
  2: [{ id: 'agonizing-blast', cantrip: 'eldritch-blast' }, { id: 'armor-of-shadows' }],
  5: [{ id: 'thirsting-blade' }, { id: 'eldritch-smite' }],
  7: [{ id: 'repelling-blast', cantrip: 'eldritch-blast' }],
  9: [{ id: 'lifedrinker' }],
  12: [{ id: 'devouring-blade' }],
  15: [{ id: 'eldritch-mind' }],
  18: [{ id: 'otherworldly-leap' }],
});

function levels(choices: (level: number) => Partial<CharacterBuild>): Record<number, Partial<CharacterBuild>> {
  return Object.fromEntries(Array.from({ length: MAX_LEVEL - 1 }, (_, index) => [index + 2, choices(index + 2)]));
}

/** Feats taken so far at a level, from the levels that grant one. */
const featsBy = (level: number, taken: Array<[number, LevelFeat]>): { feats?: LevelFeat[] } => {
  const feats = taken.filter(([at]) => at <= level).map(([, feat]) => feat);
  return feats.length > 0 ? { feats } : {};
};

/** Build changes each sample character makes when it reaches a level. */
const LEVEL_CHOICES: Record<SampleId, Record<number, Partial<CharacterBuild>>> = {
  lira: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ str: 2 })],
      [6, { id: 'grappler', ability: 'str' }],
      [8, asi({ con: 2 })],
      [12, asi({ dex: 1, con: 1 })],
      [14, asi({ wis: 2 })],
      [16, asi({ cha: 2 })],
      [19, { id: 'boon-of-combat-prowess', ability: 'str' }],
    ]),
    weaponMasteries: ['greatsword', 'javelin', 'flail', ...(level >= 4 ? ['longsword'] : []), ...(level >= 10 ? ['longbow'] : []), ...(level >= 16 ? ['halberd'] : [])],
    ...(level >= 7 ? { additionalFightingStyle: 'great-weapon-fighting' as const } : {}),
  })),
  doran: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ dex: 2 })],
      [8, asi({ dex: 1, con: 1 })],
      [10, { id: 'skilled', skills: ['athletics', 'insight', 'persuasion'] }],
      [12, asi({ con: 2 })],
      [16, asi({ wis: 2 })],
      [19, { id: 'boon-of-the-night-spirit', ability: 'dex' }],
    ]),
    ...(level >= 6 ? { expertise: ['stealth', 'perception', 'acrobatics', 'deception'] } : {}),
  })),
  maren: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ wis: 2 })],
      [8, asi({ wis: 1, con: 1 })],
      [12, { id: 'alert' }],
      [16, asi({ str: 2 })],
      [19, { id: 'boon-of-fate', ability: 'wis' }],
    ]),
    cantrips: ['sacred-flame', 'guidance', 'spare-the-dying', ...(level >= 4 ? ['resistance'] : []), ...(level >= 10 ? ['mending'] : [])],
    preparedSpells: level === 2 ? ['bless', 'cure-wounds', 'healing-word', 'guiding-bolt', 'bane'] : MAREN_PREPARED[level]!,
    ...(level >= 7 ? { blessedStrikes: 'divine-strike' as const } : {}),
  })),
  tavi: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ int: 2 })],
      [8, asi({ int: 1, con: 1 })],
      [12, { id: 'alert' }],
      [16, asi({ wis: 2 })],
      [19, { id: 'boon-of-spell-recall', ability: 'int' }],
    ]),
    scholarSkill: 'arcana',
    cantrips: ['fire-bolt', 'ray-of-frost', 'light', ...(level >= 4 ? ['chill-touch'] : []), ...(level >= 10 ? ['poison-spray'] : [])],
    spellbook: TAVI_BOOK[level]!,
    preparedSpells: TAVI_PREPARED[level]!,
    ...(level >= 18 ? { spellMastery: ['magic-missile', 'scorching-ray'] } : {}),
    ...(level >= 20 ? { signatureSpells: ['fireball', 'haste'] } : {}),
  })),
  korg: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ str: 2 })],
      [8, asi({ str: 1, con: 1 })],
      [12, asi({ con: 2 })],
      [16, asi({ wis: 2 })],
      [19, { id: 'boon-of-irresistible-offense', ability: 'str' }],
    ]),
    weaponMasteries: ['greataxe', 'handaxe', ...(level >= 4 ? ['javelin'] : []), ...(level >= 10 ? ['longsword'] : [])],
    ...(level >= 3 ? { primalSkill: 'nature' as const } : {}),
  })),
  suna: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ dex: 2 })],
      [8, asi({ dex: 1, wis: 1 })],
      [12, asi({ wis: 2 })],
      [16, asi({ con: 2 })],
      [19, { id: 'boon-of-speed', ability: 'dex' }],
    ]),
  })),
  aldric: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ str: 2 })],
      [8, asi({ str: 1, cha: 1 })],
      [12, asi({ cha: 2 })],
      [16, asi({ con: 2 })],
      [19, { id: 'boon-of-fortitude', ability: 'con' }],
    ]),
    fightingStyle: 'defense',
    preparedSpells: ALDRIC_PREPARED[level]!,
  })),
  nira: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ dex: 2 })],
      [8, asi({ dex: 1, wis: 1 })],
      [12, asi({ wis: 2 })],
      [16, asi({ con: 2 })],
      [19, { id: 'boon-of-truesight', ability: 'wis' }],
    ]),
    fightingStyle: 'archery',
    expertise: level >= 9 ? ['stealth', 'perception', 'survival'] : ['stealth'],
    preparedSpells: NIRA_PREPARED[level]!,
    ...(level >= 3 ? { huntersPrey: 'colossus-slayer' as const } : {}),
    ...(level >= 7 ? { defensiveTactics: 'escape-the-horde' as const } : {}),
  })),
  melis: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ cha: 2 })],
      [8, asi({ cha: 1, dex: 1 })],
      [12, asi({ dex: 2 })],
      [16, asi({ con: 2 })],
      [19, { id: 'boon-of-skill', ability: 'cha', expertise: 'medicine' }],
    ]),
    expertise: ['performance', 'persuasion', ...(level >= 9 ? (['deception', 'stealth'] as const) : [])],
    cantrips: ['vicious-mockery', 'starry-wisp', ...(level >= 4 ? ['true-strike'] : []), ...(level >= 10 ? ['light'] : [])],
    preparedSpells: MELIS_PREPARED[level]!,
    ...(level >= 3 ? { bonusSkills: ['arcana', 'history', 'stealth'] } : {}),
    ...(level >= 6 ? { magicalDiscoveries: ['fireball', 'spirit-guardians'] } : {}),
  })),
  yaren: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ wis: 2 })],
      [8, asi({ wis: 1, con: 1 })],
      [12, asi({ con: 2 })],
      [16, asi({ dex: 2 })],
      [19, { id: 'boon-of-recovery', ability: 'wis' }],
    ]),
    cantrips: ['produce-flame', 'shillelagh', 'starry-wisp', ...(level >= 4 ? ['poison-spray'] : []), ...(level >= 10 ? ['spare-the-dying'] : [])],
    preparedSpells: YAREN_PREPARED[level]!,
    wildShapeForms: YAREN_FORMS[level]!,
    ...(level >= 3 ? { landType: 'temperate' as const } : {}),
    ...(level >= 7 ? { elementalFury: 'primal-strike' as const } : {}),
  })),
  kaan: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ cha: 2 })],
      [8, asi({ cha: 1, con: 1 })],
      [12, asi({ con: 2 })],
      [16, asi({ dex: 2 })],
      [19, { id: 'boon-of-dimensional-travel', ability: 'cha' }],
    ]),
    cantrips: ['fire-bolt', 'ray-of-frost', 'sorcerous-burst', 'true-strike', ...(level >= 4 ? ['shocking-grasp'] : []), ...(level >= 10 ? ['acid-splash'] : [])],
    preparedSpells: KAAN_PREPARED[level]!,
    metamagic: ['quickened-spell', 'twinned-spell', ...(level >= 10 ? (['empowered-spell', 'heightened-spell'] as const) : []), ...(level >= 17 ? (['careful-spell', 'distant-spell'] as const) : [])],
    ...(level >= 6 ? { elementalAffinity: 'fire' as const } : {}),
  })),
  zehra: levels((level) => ({
    ...featsBy(level, [
      [4, asi({ cha: 2 })],
      [8, asi({ cha: 2 })],
      [12, asi({ cha: 1, con: 1 })],
      [16, asi({ dex: 2 })],
      [19, { id: 'boon-of-energy-resistance', ability: 'cha', damageTypes: ['cold', 'lightning'] }],
    ]),
    cantrips: ['eldritch-blast', 'chill-touch', ...(level >= 4 ? ['true-strike'] : []), ...(level >= 10 ? ['poison-spray'] : [])],
    preparedSpells: ZEHRA_PREPARED[level]!,
    invocations: ZEHRA_INVOCATIONS[level]!,
    ...(level >= 10 ? { fiendishResilience: 'fire' as const } : {}),
    ...(level >= 11 ? { mysticArcanum: 'eyebite' } : {}),
    ...(level >= 13 ? { mysticArcana: ['finger-of-death', ...(level >= 15 ? ['dominate-monster'] : []), ...(level >= 17 ? ['power-word-kill'] : [])] } : {}),
  })),
};

/** The build fields a sample character sets on reaching a level, for tests that level up by hand. */
export const choicesAt = (id: SampleId, level: number): Partial<CharacterBuild> => LEVEL_CHOICES[id][level] ?? {};

interface Variant {
  base: SampleId;
  /** Another subclass, chosen at level 3. */
  subclassId?: string;
  without?: ReadonlyArray<keyof CharacterBuild>;
  /** Build fields the new subclass asks for, from level 3 on. */
  choices?: (level: number) => Partial<CharacterBuild>;
  /** Spells prepared in place of the hero's first ones (`knowing`), each from the level given. */
  prepared?: ReadonlyArray<readonly [number, string]>;
  /** Cantrips known in place of the hero's first ones. */
  cantrips?: readonly string[];
  /** Build fields that differ from the first level on. */
  build?: Partial<CharacterBuild>;
  /** Feats taken, in order, in place of the base character's own at the levels that grant one. */
  feats?: readonly LevelFeat[];
  /** Gear added to the pack, and what is worn of it. */
  gear?: readonly string[];
  equipped?: Partial<Character['equipped']>;
  /** Magic items that work for the character: worn where they are worn, bound where they bind. */
  magic?: readonly InventoryItem[];
  /** The spells that wait in those of them that hold spells. */
  stored?: Character['stored'];
  /** The creatures a spell cast before the fight keeps at the character's side, each from the level given. */
  companions?: ReadonlyArray<readonly [number, NonNullable<Character['companions']>[number]]>;
}

/** A Battle Master's picks: three maneuvers at level 3, five at 7 and seven at 10, in this order. */
function battleMaster(maneuvers: ManeuverId[]): (level: number) => Partial<CharacterBuild> {
  return (level) => ({ maneuvers: maneuvers.slice(0, combatSuperiority(level).maneuvers), bonusSkills: ['history'], bonusTools: ['smiths-tools'] });
}

/** Melis without the skills of the College of Lore: her later Expertise goes to a skill she still has. */
const withoutLore = (level: number): Partial<CharacterBuild> => (level >= 9 ? { expertise: ['performance', 'persuasion', 'deception', 'insight'] } : {});

/** Wizard spells for an Eldritch Knight or an Arcane Trickster, in the order they are learned. */
const THIRD_CASTER_SPELLS = ['shield', 'magic-missile', 'burning-hands', 'thunderwave', 'hold-person', 'misty-step', 'scorching-ray', 'mirror-image', 'fireball', 'haste', 'blur', 'greater-invisibility', 'stoneskin'];

function thirdCaster(cantrips: string[]): (level: number) => Partial<CharacterBuild> {
  return (level) => {
    const casting = castingAt('fighter', level, 'eldritch-knight')!;
    return { cantrips: cantrips.slice(0, casting.cantrips), preparedSpells: THIRD_CASTER_SPELLS.slice(0, casting.preparedSpells) };
  };
}

/** A Wizard of another school: the spells its Savant feature asks for take the place of some Tavi learns from level 3 on. */
const scholar = (swaps: Readonly<Record<string, string>>) => (level: number): Partial<CharacterBuild> => {
  const swap = (list: readonly string[]): string[] => list.map((index) => swaps[index] ?? index);
  return { spellbook: swap(TAVI_BOOK[level]!), preparedSpells: swap(TAVI_PREPARED[level]!) };
};
const beastMaster = (companion: NonNullable<CharacterBuild['companion']>) => (): Partial<CharacterBuild> => ({ companion });

/**
 * The same characters with another subclass, chosen at level 3. `without`
 * names the build fields that belong to the subclass they had.
 */
const VARIANTS = {
  'korg-wild-heart': { base: 'korg', subclassId: 'path-of-the-wild-heart' },
  'korg-zealot': { base: 'korg', subclassId: 'path-of-the-zealot' },
  'maren-light': { base: 'maren', subclassId: 'light-domain' },
  'maren-war': { base: 'maren', subclassId: 'war-domain' },
  'aldric-vengeance': { base: 'aldric', subclassId: 'oath-of-vengeance' },
  'aldric-ancients': { base: 'aldric', subclassId: 'oath-of-the-ancients' },
  'nira-gloom': { base: 'nira', subclassId: 'gloom-stalker', without: ['huntersPrey', 'defensiveTactics'] },
  'doran-assassin': { base: 'doran', subclassId: 'assassin' },
  'lira-battle-master': { base: 'lira', subclassId: 'battle-master', without: ['additionalFightingStyle'], choices: battleMaster(['precision-attack', 'riposte', 'trip-attack', 'menacing-attack', 'commanders-strike', 'sweeping-attack', 'rally', 'pushing-attack', 'disarming-attack']) },
  'lira-tactician': { base: 'lira', subclassId: 'battle-master', without: ['additionalFightingStyle'], choices: battleMaster(['parry', 'feinting-attack', 'lunging-attack', 'evasive-footwork', 'bait-and-switch', 'maneuvering-attack', 'goading-attack', 'distracting-strike', 'pushing-attack']) },
  'lira-eldritch': { base: 'lira', subclassId: 'eldritch-knight', without: ['additionalFightingStyle'], choices: thirdCaster(['fire-bolt', 'ray-of-frost', 'shocking-grasp']) },
  'doran-trickster': { base: 'doran', subclassId: 'arcane-trickster', choices: thirdCaster(['fire-bolt', 'minor-illusion', 'ray-of-frost']) },
  'melis-valor': { base: 'melis', subclassId: 'college-of-valor', without: ['bonusSkills', 'magicalDiscoveries'], choices: withoutLore },
  'melis-glamour': { base: 'melis', subclassId: 'college-of-glamour', without: ['bonusSkills', 'magicalDiscoveries'], choices: withoutLore },
  'suna-shadow': { base: 'suna', subclassId: 'warrior-of-shadow' },
  'suna-elements': { base: 'suna', subclassId: 'warrior-of-the-elements' },
  'yaren-moon': { base: 'yaren', subclassId: 'circle-of-the-moon', without: ['landType'] },
  'yaren-sea': { base: 'yaren', subclassId: 'circle-of-the-sea', without: ['landType'] },
  'kaan-clockwork': { base: 'kaan', subclassId: 'clockwork-sorcery', without: ['elementalAffinity'] },
  'zehra-archfey': { base: 'zehra', subclassId: 'archfey-patron', without: ['fiendishResilience'] },
  'zehra-old-one': { base: 'zehra', subclassId: 'great-old-one-patron', without: ['fiendishResilience'] },
  'nira-beast': { base: 'nira', subclassId: 'beast-master', without: ['huntersPrey', 'defensiveTactics'], choices: beastMaster('land') },
  'nira-sea': { base: 'nira', subclassId: 'beast-master', without: ['huntersPrey', 'defensiveTactics'], choices: beastMaster('sea') },
  'nira-sky': { base: 'nira', subclassId: 'beast-master', without: ['huntersPrey', 'defensiveTactics'], choices: beastMaster('sky') },
  'kaan-wild': { base: 'kaan', subclassId: 'wild-magic-sorcery', without: ['elementalAffinity'] },
  'tavi-abjurer': { base: 'tavi', subclassId: 'abjurer', choices: scholar({ shatter: 'protection-from-evil-and-good', 'lightning-bolt': 'protection-from-energy', 'chain-lightning': 'globe-of-invulnerability' }) },
  'tavi-illusionist': { base: 'tavi', subclassId: 'illusionist', choices: scholar({ shatter: 'silent-image', 'hold-person': 'mirror-image', 'lightning-bolt': 'major-image' }) },
  'maren-trickery': { base: 'maren', subclassId: 'trickery-domain' },
  'kaan-shadow': { base: 'kaan', subclassId: 'shadow-sorcery', without: ['elementalAffinity'] },
  'zehra-celestial': { base: 'zehra', subclassId: 'celestial-patron', without: ['fiendishResilience'] },
  'yaren-stars': { base: 'yaren', subclassId: 'circle-of-the-stars', without: ['landType'] },
  'suna-mercy': { base: 'suna', subclassId: 'warrior-of-mercy' },
  'doran-soulknife': { base: 'doran', subclassId: 'soulknife' },
  'aldric-glory': { base: 'aldric', subclassId: 'oath-of-glory' },
  'nira-fey': { base: 'nira', subclassId: 'fey-wanderer', without: ['huntersPrey', 'defensiveTactics'], choices: () => ({ bonusSkills: ['persuasion'] }) },
  'lira-psi': { base: 'lira', subclassId: 'psi-warrior', without: ['additionalFightingStyle'] },
  'kaan-aberrant': { base: 'kaan', subclassId: 'aberrant-sorcery', without: ['elementalAffinity'] },
  'korg-world-tree': { base: 'korg', subclassId: 'path-of-the-world-tree' },
  'melis-dance': { base: 'melis', subclassId: 'college-of-dance', without: ['bonusSkills', 'magicalDiscoveries'], choices: withoutLore },
  'tavi-diviner': {
    base: 'tavi',
    subclassId: 'diviner',
    choices: scholar({ shatter: 'detect-thoughts', 'hold-person': 'see-invisibility', 'lightning-bolt': 'clairvoyance', 'ice-storm': 'arcane-eye', cloudkill: 'scrying', 'circle-of-death': 'true-seeing' }),
  },
  // The same characters with feats in place of their Ability Score Improvements.
  'lira-polearm': {
    base: 'lira',
    build: { humanFeat: { id: 'lucky' }, fightingStyle: 'interception' },
    feats: [{ id: 'great-weapon-master', ability: 'str' }, { id: 'polearm-master', ability: 'str' }, { id: 'sentinel', ability: 'str' }, { id: 'heavy-armor-master', ability: 'con' }],
    gear: ['glaive'],
  },
  'lira-brawler': {
    base: 'lira',
    build: { humanFeat: { id: 'tavern-brawler' }, fightingStyle: 'unarmed-fighting' },
    feats: [{ id: 'grappler', ability: 'str' }, { id: 'resilient', ability: 'wis' }],
  },
  'aldric-shield': {
    base: 'aldric',
    build: { humanFeat: { id: 'tough' }, fightingStyle: 'dueling' },
    feats: [{ id: 'shield-master', ability: 'str' }, { id: 'slasher', ability: 'str' }, { id: 'inspiring-leader', ability: 'cha' }],
  },
  'aldric-protector': {
    base: 'aldric',
    build: { humanFeat: { id: 'musician', instruments: ['drum', 'horn', 'lute'] }, fightingStyle: 'protection' },
    feats: [{ id: 'war-caster', ability: 'cha' }, { id: 'mage-slayer', ability: 'str' }, { id: 'resilient', ability: 'con' }],
  },
  'nira-sharpshooter': {
    base: 'nira',
    build: { fightingStyle: 'thrown-weapon-fighting' },
    feats: [{ id: 'sharpshooter', ability: 'dex' }, { id: 'crossbow-expert', ability: 'dex' }, { id: 'piercer', ability: 'dex' }],
    gear: ['hand-crossbow'],
  },
  'doran-duelist': {
    base: 'doran',
    feats: [{ id: 'defensive-duelist', ability: 'dex' }, { id: 'dual-wielder', ability: 'dex' }, { id: 'speedy', ability: 'dex' }, { id: 'skill-expert', ability: 'cha', skill: 'arcana', expertise: 'arcana' }],
    gear: ['rapier'],
  },
  'korg-crusher': {
    base: 'korg',
    feats: [{ id: 'crusher', ability: 'str' }, { id: 'tavern-brawler' }, { id: 'great-weapon-master', ability: 'str' }],
    gear: ['maul'],
  },
  'maren-healer': {
    base: 'maren',
    feats: [{ id: 'healer' }, { id: 'war-caster', ability: 'wis' }, { id: 'heavy-armor-master', ability: 'con' }],
    gear: ['healers-kit'],
  },
  'tavi-adept': {
    base: 'tavi',
    feats: [{ id: 'elemental-adept', ability: 'int', damageType: 'fire' }, { id: 'telekinetic', ability: 'int' }, { id: 'fey-touched', ability: 'int', spell: 'bless' }],
  },
  'kaan-touched': {
    base: 'kaan',
    feats: [{ id: 'shadow-touched', ability: 'cha', spell: 'false-life' }, { id: 'war-caster', ability: 'cha' }, { id: 'resilient', ability: 'dex' }],
  },
  // Characters with magic items: a weapon that burns and a staff with charges, wands and a ring that holds spells, things that are used by hand.
  'lira-armed': {
    base: 'lira',
    magic: [
      { index: 'flame-tongue', base: 'greatsword', count: 1 },
      { index: 'staff-of-striking', count: 1 },
      { index: 'cloak-of-displacement', count: 1 },
      { index: 'armor-1', base: 'chain-mail', count: 1 },
      { index: 'javelin-of-lightning', count: 1 },
      { index: 'horn-of-blasting', count: 1 },
    ],
  },
  'tavi-wands': {
    base: 'tavi',
    magic: [
      { index: 'wand-of-fireballs', count: 1 },
      { index: 'wand-of-paralysis', count: 1 },
      { index: 'ring-of-spell-storing', count: 1 },
      { index: 'wand-of-magic-missiles', count: 1 },
      { index: 'necklace-of-fireballs', count: 1 },
      { index: 'gem-of-brightness', count: 1 },
    ],
    // A Cleric put these in the ring.
    stored: {
      'ring-of-spell-storing': [
        { spell: 'hold-person', level: 2, ability: 'wis', mod: 3, dc: 14, attack: 6 },
        { spell: 'cure-wounds', level: 1, ability: 'wis', mod: 3, dc: 14, attack: 6 },
      ],
    },
  },
  'doran-ringed': {
    base: 'doran',
    magic: [
      { index: 'ring-of-evasion', count: 1 },
      { index: 'winged-boots', count: 1 },
      { index: 'ring-of-invisibility', count: 1 },
      { index: 'weapon-1', base: 'shortsword', count: 1 },
      { index: 'pipes-of-haunting', count: 1 },
    ],
  },
  // The same characters born to another people: the species whose traits are used in a fight.
  'korg-aasimar': { base: 'korg', build: { speciesId: 'aasimar' } },
  'maren-aasimar': { base: 'maren', build: { speciesId: 'aasimar' } },
  'yaren-goliath': { base: 'yaren', build: { speciesId: 'goliath', lineage: 'giant-ancestry-stones-endurance' } },
  'zehra-dragonborn': { base: 'zehra', build: { speciesId: 'dragonborn', lineage: 'draconic-ancestor-red' } },
  // The support spells of stage 4, wave 1, with casters who would choose them.
  'maren-warden': { base: 'maren', prepared: [[1, 'sanctuary'], [3, 'warding-bond'], [3, 'enhance-ability'], [3, 'protection-from-poison']] },
  'tavi-shaper': { base: 'tavi', prepared: [[1, 'feather-fall'], [1, 'jump'], [3, 'enlarge-reduce'], [3, 'levitate']] },
  // The harmful areas of wave 2.
  'yaren-thorns': { base: 'yaren', prepared: [[3, 'spike-growth'], [3, 'gust-of-wind'], [7, 'grasping-vine']], cantrips: ['thorn-whip'] },
  'tavi-reaver': { base: 'tavi', prepared: [[7, 'black-tentacles'], [9, 'steel-wind-strike']] },
  'zehra-void': { base: 'zehra', prepared: [[5, 'hunger-of-hadar']] },
  'maren-guardian': { base: 'maren', prepared: [[5, 'crusaders-mantle'], [7, 'guardian-of-faith']] },
  // The Player's Handbook spells of wave 2 that strike: smites, shots, and blasts of the mind.
  'aldric-smiter': { base: 'aldric', prepared: [[2, 'thunderous-smite'], [2, 'wrathful-smite'], [9, 'blinding-smite']] },
  'nira-volley': { base: 'nira', prepared: [[2, 'hail-of-thorns'], [5, 'cordon-of-arrows'], [9, 'conjure-barrage'], [9, 'lightning-arrow']] },
  'zehra-frost': { base: 'zehra', prepared: [[1, 'armor-of-agathys'], [1, 'arms-of-hadar'], [2, 'witch-bolt'], [3, 'cloud-of-daggers']] },
  'tavi-static': { base: 'tavi', prepared: [[9, 'synaptic-static'], [9, 'yolandes-regal-presence'], [9, 'jallarzis-storm-of-radiance']], cantrips: ['mind-sliver', 'thunderclap'] },
  // Stage 4, wave 3: the spells that undo other spells, those that give another form, and the walls.
  'tavi-undoer': { base: 'tavi', prepared: [[5, 'counterspell'], [5, 'dispel-magic'], [5, 'blink'], [7, 'polymorph'], [7, 'resilient-sphere'], [9, 'wall-of-force'], [11, 'wall-of-ice'], [11, 'globe-of-invulnerability']] },
  'kaan-undoer': { base: 'kaan', prepared: [[5, 'counterspell'], [5, 'dispel-magic'], [5, 'gaseous-form'], [7, 'polymorph'], [9, 'wall-of-stone'], [11, 'globe-of-invulnerability']] },
  'zehra-undoer': { base: 'zehra', prepared: [[5, 'counterspell'], [5, 'dispel-magic'], [5, 'gaseous-form']] },
  'yaren-undoer': { base: 'yaren', prepared: [[5, 'dispel-magic'], [5, 'wind-wall'], [7, 'polymorph'], [9, 'wall-of-stone']] },
  // Stage 5: lights, and what hides a place from the eye and the ear.
  'tavi-lamplighter': { base: 'tavi', prepared: [[1, 'fog-cloud'], [3, 'darkness'], [3, 'darkvision'], [3, 'see-invisibility']], cantrips: ['light', 'dancing-lights'] },
  'maren-dawn': { base: 'maren', prepared: [[3, 'silence'], [5, 'daylight'], [11, 'true-seeing']], cantrips: ['light'] },
  'yaren-mist': { base: 'yaren', prepared: [[1, 'fog-cloud'], [3, 'pass-without-trace'], [3, 'darkvision'], [5, 'daylight']] },
  'zehra-dusk': { base: 'zehra', prepared: [[3, 'darkness']] },
  // The last spells of the Player's Handbook that the engine resolves: auras, a duel, a crown, and a shell.
  'tavi-warder': { base: 'tavi', prepared: [[3, 'arcane-vigor'], [3, 'crown-of-madness'], [9, 'circle-of-power']], cantrips: ['blade-ward'] },
  'aldric-duelist': { base: 'aldric', prepared: [[2, 'compelled-duel'], [9, 'aura-of-vitality'], [9, 'elemental-weapon'], [9, 'remove-curse']] },
  'maren-calm': { base: 'maren', prepared: [[3, 'calm-emotions'], [5, 'aura-of-vitality'], [5, 'remove-curse'], [7, 'aura-of-purity'], [9, 'circle-of-power']] },
  'yaren-shell': { base: 'yaren', prepared: [[5, 'elemental-weapon'], [5, 'aura-of-vitality'], [7, 'fount-of-moonlight'], [9, 'antilife-shell']] },
  // Stage 6: creatures that are called, a watchdog that is set down, and what sends such creatures away.
  'tavi-keeper': { base: 'tavi', prepared: [[5, 'summon-undead'], [7, 'faithful-hound'], [9, 'animate-objects']] },
  'maren-exorcist': { base: 'maren', prepared: [[9, 'dispel-evil-and-good']] },
  'yaren-caller': { base: 'yaren', prepared: [[3, 'summon-beast'], [7, 'giant-insect']] },
  // Levels 13 to 16: the spells of level 7 from 13, those of level 8 from 15.
  'tavi-archmage': { base: 'tavi', prepared: [[13, 'finger-of-death'], [13, 'forcecage'], [13, 'reverse-gravity'], [15, 'maze'], [15, 'power-word-stun'], [15, 'antimagic-field']] },
  'tavi-prism': { base: 'tavi', prepared: [[13, 'prismatic-spray'], [13, 'delayed-blast-fireball'], [13, 'arcane-sword'], [15, 'sunburst'], [15, 'incendiary-cloud'], [15, 'mind-blank'], [15, 'befuddlement']] },
  'maren-herald': { base: 'maren', prepared: [[13, 'fire-storm'], [13, 'divine-word'], [13, 'conjure-celestial'], [13, 'regenerate'], [13, 'power-word-fortify'], [15, 'earthquake'], [15, 'holy-aura'], [15, 'antimagic-field']] },
  'yaren-quake': { base: 'yaren', prepared: [[13, 'fire-storm'], [13, 'reverse-gravity'], [13, 'regenerate'], [15, 'earthquake'], [15, 'sunburst'], [15, 'incendiary-cloud'], [15, 'befuddlement']] },
  'kaan-storm': { base: 'kaan', prepared: [[13, 'finger-of-death'], [13, 'prismatic-spray'], [13, 'delayed-blast-fireball'], [15, 'dominate-monster'], [15, 'power-word-stun'], [15, 'earthquake']] },
  'melis-word': { base: 'melis', prepared: [[13, 'forcecage'], [13, 'arcane-sword'], [13, 'resurrection'], [13, 'power-word-fortify'], [15, 'dominate-monster'], [15, 'befuddlement'], [15, 'mind-blank']] },
  'zehra-warden': { base: 'zehra', choices: (level) => (level >= 13 ? { mysticArcana: ['forcecage', ...(level >= 15 ? ['power-word-stun'] : []), ...(level >= 17 ? ['power-word-kill'] : [])] } : {}) },
  // Those who walk into the fight with a creature already at their side.
  'tavi-owl': { base: 'tavi', prepared: [[1, 'jump'], [3, 'darkvision']], companions: [[1, { kind: 'familiar', form: 'owl' }]] },
  'zehra-cat': { base: 'zehra', companions: [[1, { kind: 'familiar', form: 'cat' }]] },
  'aldric-rider': { base: 'aldric', companions: [[5, { kind: 'steed', form: 'fiend', level: 2 }]] },
  'maren-raiser': {
    base: 'maren',
    prepared: [[5, 'animate-dead'], [11, 'create-undead']],
    companions: [[5, { kind: 'undead', form: 'skeleton', nth: 1, untilRest: true }], [5, { kind: 'undead', form: 'zombie', nth: 2, untilRest: true }], [7, { kind: 'undead', form: 'skeleton', nth: 3, untilRest: true }], [11, { kind: 'undead', form: 'ghoul', nth: 4, untilRest: true }]],
  },
} satisfies Record<string, Variant>;
/** Low-level spells of the other classes that stand in for the ones a subclass already gives. */
const SPARES: Partial<Record<string, { cantrips: string[]; spells: string[] }>> = {
  druid: { cantrips: ['guidance', 'resistance', 'thorn-whip', 'druidcraft'], spells: ['entangle', 'goodberry', 'jump', 'longstrider', 'charm-person', 'detect-magic', 'animal-friendship', 'create-or-destroy-water', 'purify-food-and-drink'] },
  // Keyed by subclass where a class's own stand-ins would not do: Paladin spells for the ones the Oath of Glory gives.
  'oath-of-glory': { cantrips: [], spells: ['bless', 'command', 'cure-wounds', 'shield-of-faith', 'divine-favor', 'detect-magic', 'protection-from-evil-and-good', 'compelled-duel', 'aid', 'lesser-restoration', 'zone-of-truth', 'locate-object'] },
  'aberrant-sorcery': { cantrips: ['light', 'mage-hand', 'prestidigitation', 'message', 'minor-illusion', 'shocking-grasp'], spells: ['mage-armor', 'shield', 'feather-fall', 'jump', 'detect-magic', 'false-life', 'sleep', 'color-spray', 'chromatic-orb', 'expeditious-retreat', 'fog-cloud', 'silent-image', 'comprehend-languages', 'charm-person'] },
  warlock: { cantrips: ['chill-touch', 'poison-spray', 'minor-illusion'], spells: ['charm-person', 'comprehend-languages', 'detect-magic', 'expeditious-retreat', 'bane', 'armor-of-agathys', 'arms-of-hadar', 'witch-bolt', 'unseen-servant', 'protection-from-evil-and-good'] },
};
/** Level 1 and 2 Cleric spells that stand in for the ones a domain already gives. */
const SPARE_SPELLS = ['sanctuary', 'command', 'detect-magic', 'inflict-wounds', 'protection-from-evil-and-good', 'hold-person', 'silence', 'calm-emotions', 'enhance-ability', 'warding-bond', 'augury', 'find-traps', 'locate-object', 'zone-of-truth'];
export type VariantId = keyof typeof VARIANTS;
export const VARIANT_IDS = Object.keys(VARIANTS) as VariantId[];
export type HeroId = SampleId | VariantId;

const isVariant = (id: HeroId): id is VariantId => Object.hasOwn(VARIANTS, id);

/** The build fields a hero sets on reaching a level. */
function choicesOf(variant: Variant, level: number): Partial<CharacterBuild> {
  const choices: Partial<CharacterBuild> = { ...LEVEL_CHOICES[variant.base][level] };
  for (const field of variant.without ?? []) delete choices[field];
  if (choices.feats && variant.feats) choices.feats = choices.feats.map((own, slot) => variant.feats![slot] ?? own);
  if (!variant.subclassId) return { ...choices, ...(level >= 3 ? variant.choices?.(level) : {}) };
  // Spells the new subclass keeps prepared give their place to others from the class list.
  const granted = level >= 3 ? subclassSpells(TEST_BUILDS[variant.base].classId, level, variant.subclassId) : [];
  const spares = SPARES[variant.subclassId] ?? SPARES[TEST_BUILDS[variant.base].classId];
  const swap = (chosen: string[], pool: string[]): string[] => {
    const kept = chosen.filter((index) => !granted.includes(index));
    const spare = pool.filter((index) => !kept.includes(index) && !granted.includes(index));
    return [...kept, ...spare.slice(0, chosen.length - kept.length)];
  };
  if (choices.preparedSpells?.some((index) => granted.includes(index))) choices.preparedSpells = swap(choices.preparedSpells, spares?.spells ?? SPARE_SPELLS);
  if (choices.cantrips?.some((index) => granted.includes(index))) choices.cantrips = swap(choices.cantrips, spares?.cantrips ?? []);
  return { ...choices, ...(level >= 3 ? variant.choices?.(level) : {}), ...(level === 3 ? { subclassId: variant.subclassId } : {}) };
}

/**
 * Gold every test hero has on top of its own: enough for the Material
 * components of any spell, so that tests of other rules do not trip over
 * prices. `poor` takes it away again.
 */
const PURSE = 5000;

/** The character with this much gold and no more, for tests about what a spell's components cost. */
export const poor = (character: Character, gp = 0): Character => ({ ...character, gp });

/**
 * The hero with these spells prepared in place of the first of its own: for
 * tests about what a spell does, not about who learns it.
 */
export const knowing = (character: Character, ...spells: string[]): Character => ({
  ...character,
  build: { ...character.build, preparedSpells: [...spells, ...(character.build.preparedSpells ?? []).slice(spells.length)] },
});

/** A sample character raised to a level, with whatever the variant changes about it. */
function raise(id: string, variant: Variant, level: number): Character {
  let character = createCharacter(id, { ...TEST_BUILDS[variant.base], ...variant.build }, content);
  for (let next = 2; next <= level; next += 1) character = levelUp(character, { ...choicesOf(variant, next), ...variant.build }, content);
  const raised: Character = {
    ...character,
    gp: character.gp + PURSE,
    inventory: [...character.inventory, ...(variant.gear ?? []).map((index) => ({ index, count: 1 }))],
    equipped: { ...character.equipped, ...variant.equipped },
    ...(variant.stored ? { stored: structuredClone(variant.stored) } : {}),
    ...(variant.companions ? { companions: variant.companions.flatMap(([from, companion]) => (level >= from ? [{ ...companion }] : [])) } : {}),
  };
  const prepared = (variant.prepared ?? []).flatMap(([from, spell]) => (level >= from ? [spell] : []));
  const cantrips = variant.cantrips ?? [];
  if (cantrips.length > 0) raised.build = { ...raised.build, cantrips: [...cantrips, ...(raised.build.cantrips ?? []).slice(cantrips.length)] };
  return quivered(withMagic(prepared.length > 0 ? knowing(raised, ...prepared) : raised, variant.magic ?? []));
}

/** A weapon that shoots comes with twenty of what it shoots, where the character's own kit brought none. */
function quivered(character: Character): Character {
  for (const { def } of carriedWeapons(character, content)) {
    if (def.ammunition && !character.inventory.some((item) => item.index === def.ammunition)) character.inventory.push({ index: def.ammunition, count: 20 });
  }
  return character;
}

/** The character with these magic items working: worn where they are worn, bound where they bind. */
export function withMagic(character: Character, items: readonly InventoryItem[]): Character {
  addItems(character.inventory, items);
  for (const item of items) {
    const def = content.magicItem!(item.index)!;
    const key = itemKey(item);
    if (!['held', 'none', 'weapon'].includes(def.slot)) wear(character, key, true, content);
    if (def.attunement) attune(character, key, true, content);
  }
  return character;
}

/** A sample character with changes of the test's own: feats, Fighting Style, gear. */
export const custom = (base: SampleId, level: number, changes: Omit<Variant, 'base'>): Character => raise(base, { base, ...changes }, level);

export function hero(id: HeroId, level = 1): Character {
  let character = raise(id, isVariant(id) ? VARIANTS[id] : { base: id }, level);
  // A Diviner starts the day with two foretelling rolls, as after a Long Rest.
  if (id === 'tavi-diviner' && level >= 3) character = { ...character, portent: [4, 17] };
  // A Stars Druid has read its Cosmic Omen: an odd die, Woe.
  if (id === 'yaren-stars' && level >= 6) character = { ...character, portent: [3] };
  return character;
}

export function monster(index: string, id: string, zone: string): Combatant {
  const def = content.monster(index);
  if (!def) throw new Error(`No monster "${index}" in the SRD data`);
  return monsterCombatant(def, { id, zone });
}

export const ZONES = [
  { id: 'near', name: 'Near' },
  { id: 'far', name: 'Far' },
];

/** Open, level ground, 20 squares by 16: "near" is its left side, "far" its right. */
export function plain(): Board {
  const open = Array.from({ length: 16 }, () => '.'.repeat(20));
  return {
    width: 20,
    height: 16,
    theme: 'grass',
    ground: open,
    height5: open.map((row) => row.replace(/./g, '0')),
    regions: [
      { id: 'near', name: 'Near', x: 0, y: 0, w: 9, h: 16 },
      { id: 'far', name: 'Far', x: 9, y: 0, w: 11, h: 16 },
    ],
  };
}

/**
 * Where the creatures of a test fight stand when the test does not say: the
 * party "near" two abreast at x = 2 and 3, all within 5 feet of one another,
 * and its enemies there in a column at x = 5, a square off: one step from a
 * melee. Whoever is "far" stands 45 feet from that front rank, enemies at
 * x = 12 and party members at x = 10.
 */
export function drawnUp(combatants: Combatant[]): Combatant[] {
  const ranks = [[3, 6], [3, 7], [2, 6], [2, 7], [3, 5], [2, 5], [3, 8], [2, 8]] as const;
  let abreast = 0;
  const columns: Record<string, number> = {};
  return combatants.map((c) => {
    if (c.at) return c;
    if (c.side === 'party' && c.zone === 'near') {
      const [x, y] = ranks[abreast++]!;
      return { ...c, at: { x, y } };
    }
    const x = c.side === 'party' ? 10 : c.zone === 'near' ? 5 : 12;
    const y = columns[x] ?? 6;
    columns[x] = y + footprint(c.size);
    return { ...c, at: { x, y } };
  });
}

/**
 * Starts a fight on open ground. The first combatant listed acts first: it
 * rolls a 20 for Initiative and everyone else rolls a 1.
 */
export function arena(combatants: Combatant[], options: { canHide?: boolean; underwater?: boolean } = {}): Encounter {
  const faces = combatants.map((_, index) => (index === 0 ? 20 : 1));
  // Halfling Luck rerolls a 1, so give each of those a second face.
  const padded = [...faces, ...combatants.map(() => 1)];
  return startEncounter({ zones: ZONES, combatants: drawnUp(combatants), board: plain(), ...options }, fixedRng(padded)).encounter;
}

/** Sets a creature of the fight down on another square: its top left one. */
export function stand(enc: Encounter, id: string, x: number, y: number): void {
  put(enc, enc.combatants[id]!, { x, y });
}

/** The ids of the enemies within 5 feet of a creature: those it is in melee with. */
export const melee = (enc: Encounter, id: string): string[] =>
  neighbours(enc, enc.combatants[id]!)
    .filter((c) => c.side !== enc.combatants[id]!.side)
    .map((c) => c.id);

export const pc = (character: Character, zone = 'near'): Combatant => characterCombatant(character, content, zone);

/** A character fighting for the other side, for tests that need an enemy spellcaster. */
export const foe = (character: Character, zone = 'far'): Combatant => characterCombatant(character, content, zone, 'enemy');

/**
 * Dice for tests that care about the d20s only: they come up in the given
 * order, and every other die shows `other` (or its highest face, if that is lower).
 */
export function d20s(faces: readonly number[], other = 1): Rng {
  let index = 0;
  return {
    die(sides) {
      if (sides !== 20) return Math.min(other, sides);
      const face = faces[index++];
      if (face === undefined) throw new Error('d20s ran out of faces');
      return face;
    },
  };
}

export interface Step {
  encounter: Encounter;
  events: CombatEvent[];
}

/** Applies a command with exactly the given dice faces, or with the given dice. */
export function act(encounter: Encounter, command: CombatCommand, faces: readonly number[] | Rng = []): Step {
  reaches(command);
  return applyCommand(encounter, command, 'die' in faces ? faces : fixedRng(faces));
}

/**
 * A command a screen sends passes the protocol's schema on its way to the
 * rules, and the schema drops whatever field it does not name. So every
 * command a test plays is held against it: what the schema lets through has
 * to arrive whole.
 */
export function reaches(command: CombatCommand): void {
  const sent = CombatCommandSchema.safeParse(command);
  if (sent.success && !isDeepStrictEqual(sent.data, JSON.parse(JSON.stringify(command)))) {
    throw new Error(`The protocol drops part of this command: ${JSON.stringify(command)} arrives as ${JSON.stringify(sent.data)}`);
  }
}

/** Ends turns, without dice, until it is the given combatant's turn. */
export function turnOf(encounter: Encounter, id: string): Encounter {
  let enc = encounter;
  for (let guard = 0; guard < 50 && currentId(enc) !== id; guard += 1) {
    enc = applyCommand(enc, { type: 'end_turn', actorId: currentId(enc)! }, noDice).encounter;
  }
  if (currentId(enc) !== id) throw new Error(`It never became ${id}'s turn`);
  return enc;
}

export function eventsOf<T extends CombatEvent['type']>(events: readonly CombatEvent[], type: T): Array<Extract<CombatEvent, { type: T }>> {
  return events.filter((event): event is Extract<CombatEvent, { type: T }> => event.type === type);
}

/* ------------------------------------------------------------------ */
/* Short hands the feature tests share                                */
/* ------------------------------------------------------------------ */

export const code = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof RuleError) return error.code;
    throw error;
  }
  return 'no error';
};
export const ids = (list: ReadonlyArray<{ id: string }>): string[] => list.map((entry) => entry.id);
export const parts = (step: Step, n = 0): string[] => eventsOf(step.events, 'damage')[n]!.parts.map((part) => `${part.label} ${part.dice} ${part.type}`);
export const used = (step: Step): string[] => eventsOf(step.events, 'feature').map((event) => event.feature);
export const use = (actorId: string, feature: Extract<CombatCommand, { type: 'feature' }>['feature'], extra: Partial<Extract<CombatCommand, { type: 'feature' }>> = {}): CombatCommand => ({
  type: 'feature',
  actorId,
  feature,
  ...extra,
});
export const hit = (actorId: string, targetId: string, weapon: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}): CombatCommand => ({
  type: 'attack',
  actorId,
  targetId,
  weapon,
  ...extra,
});
export const featuresOf = (enc: Encounter, id: string): string[] => turnOptions(enc, id).features.map((feature) => feature.feature);
/** A fight the hero opens, against ogres next to it and whoever else is named. */
export const pit = (id: HeroId, level: number, others: HeroId[] = [], ogres = 2): Encounter =>
  arena([pc(hero(id, level)), ...others.map((other) => pc(hero(other, level))), ...Array.from({ length: ogres }, (_, n) => monster('ogre', `o${n + 1}`, 'near'))]);
export const swing = (enc: Encounter, attackerId: string, targetId: string): CombatCommand => hit(attackerId, targetId, enc.combatants[attackerId]!.attacks![0]!.name);
export const cast = (actorId: string, spell: string, extra: Partial<Extract<CombatCommand, { type: 'cast' }>> = {}): CombatCommand => ({ type: 'cast', actorId, spell, ...extra });
export const saveOf = (step: Step, n = 0) => eventsOf(step.events, 'save')[n]!;
/** The same fight with two creatures already in melee. */
export const engaged = (enc: Encounter, a: string, b: string): Encounter => {
  const next = structuredClone(enc);
  engagePair(next, next.combatants[a]!, next.combatants[b]!);
  return next;
};
export const without = (enc: Encounter, id: string, reaction: AutoReaction): Encounter => {
  const next = structuredClone(enc);
  next.combatants[id]!.settings = { ...next.combatants[id]!.settings!, reactions: { [reaction]: false } };
  return next;
};
