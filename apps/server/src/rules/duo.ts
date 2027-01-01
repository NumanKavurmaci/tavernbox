import {
  ABILITIES,
  FIGHTING_STYLES,
  MULTICLASSING,
  SCHOLAR_SKILLS,
  SKILLS,
  characterView,
  classPart,
  createCharacter,
  levelUp,
  levelUpChoices,
  type Ability,
  type Character,
  type CharacterBuild,
  type ClassId,
  type Skill,
} from '@dnd/rules-engine';
import { allSpells } from '@dnd/srd-data';
import { TEST_BUILDS, choicesAt, content, type SampleId } from '../heroes.ts';

/** The sample character of each class: whose choices a character of several classes makes there. */
export const SAMPLE_OF: Readonly<Record<ClassId, SampleId>> = {
  barbarian: 'korg',
  bard: 'melis',
  cleric: 'maren',
  druid: 'yaren',
  fighter: 'lira',
  monk: 'suna',
  paladin: 'aldric',
  ranger: 'nira',
  rogue: 'doran',
  sorcerer: 'kaan',
  warlock: 'zehra',
  wizard: 'tavi',
};

/** High enough in everything for any two classes. */
const SCORES = { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 };

/** What is not taken yet, with the free ones of the pool in the place of what is. */
const fresh = <T extends string>(wanted: readonly T[], taken: readonly T[], pool: readonly T[]): T[] => {
  const kept = wanted.filter((entry) => !taken.includes(entry));
  return [...kept, ...pool.filter((entry) => !taken.includes(entry) && !kept.includes(entry)).slice(0, wanted.length - kept.length)];
};

/** What the sample character of a class chooses on reaching a level of it, with what this one has already given for something else. */
function choicesIn(character: Character, classId: ClassId): Partial<CharacterBuild> {
  const { sheet } = characterView(character, content);
  const part = classPart(character.build, classId);
  const next = part.level + 1;
  const asked = levelUpChoices(character.build, classId);
  const sample = TEST_BUILDS[SAMPLE_OF[classId]];
  const all: Partial<CharacterBuild> = next === 1 ? sample : choicesAt(SAMPLE_OF[classId], next);
  const choices: Partial<CharacterBuild> = Object.fromEntries(Object.entries(all).filter(([field]) => (asked as string[]).includes(field)));
  const skills = sheet.skillProficiencies as Skill[];
  const given = MULTICLASSING[classId];
  if (given.skills && asked.includes('classSkills')) choices.classSkills = fresh((choices.classSkills ?? []).slice(0, given.skills.choose), skills, given.skills.from);
  if (given.toolChoices && asked.includes('classTools')) choices.classTools = ['lute'];
  if (choices.bonusSkills) choices.bonusSkills = fresh(choices.bonusSkills, skills, SKILLS);
  if (choices.primalSkill) choices.primalSkill = fresh([choices.primalSkill], skills, ['athletics', 'intimidation', 'nature', 'perception', 'survival', 'animal-handling'])[0]!;
  const known = [...skills, ...(choices.classSkills ?? [])];
  const expert = (sheet.skillExpertise as Skill[]).filter((skill) => !(part.expertise ?? []).includes(skill));
  if (choices.expertise) choices.expertise = fresh(choices.expertise.map((skill) => skill), [...expert, ...SKILLS.filter((skill) => !known.includes(skill))], known);
  if (choices.scholarSkill) {
    const scholar = SCHOLAR_SKILLS.filter((skill) => known.includes(skill));
    if (scholar.length === 0) delete choices.scholarSkill;
    else if (!scholar.includes(choices.scholarSkill)) choices.scholarSkill = scholar[0]!;
  }
  if (choices.fightingStyle) choices.fightingStyle = fresh([choices.fightingStyle], sheet.fightingStyles, FIGHTING_STYLES)[0]!;
  // A class taken up later does not teach its weapons, so a Rogue's are those everyone can use.
  if (choices.weaponMasteries && part.classId !== character.build.classId && classId === 'rogue') choices.weaponMasteries = ['dagger', 'handaxe'];
  if (choices.cantrips) {
    const others = sheet.spells.filter((spell) => spell.level === 0 && !(part.cantrips ?? []).includes(spell.index)).map((spell) => spell.index);
    choices.cantrips = fresh(choices.cantrips, others, allSpells().filter((spell) => spell.level === 0 && spell.classes.includes(classId)).map((spell) => spell.index));
  }
  // The feat of this level. Two classes that raise the same ability would take it above 20, and the skills of Skilled may be known.
  const feat = choices.feats?.at(-1);
  if (feat) {
    const raises: Partial<Record<Ability, number>> = 'increases' in feat ? (feat.increases ?? {}) : 'ability' in feat && feat.ability ? { [feat.ability]: 1 } : {};
    const over = (Object.entries(raises) as Array<[Ability, number]>).some(([ability, by]) => sheet.abilities[ability] + by > 20);
    const lowest = ABILITIES.toSorted((a, b) => sheet.abilities[a] - sheet.abilities[b])[0]!;
    choices.feats = [...(part.feats ?? []), over || feat.id === 'skilled' ? { id: 'ability-score-improvement', increases: { [lowest]: 2 } } : feat];
  }
  return { ...choices, classId };
}

/**
 * A character of several classes: the classes in the order its levels are
 * taken, each with how many. `build` changes what it starts with.
 */
export function mixed(levels: ReadonlyArray<readonly [ClassId, number]>, build: Partial<CharacterBuild> = {}): Character {
  const [first] = levels[0]!;
  let character = createCharacter(levels.map(([classId]) => classId).join('-'), { ...TEST_BUILDS[SAMPLE_OF[first]], abilityMethod: 'rolled', baseAbilities: SCORES, ...build }, content);
  levels.forEach(([classId, count], at) => {
    for (let taken = at === 0 ? 1 : 0; taken < count; taken += 1) character = levelUp(character, choicesIn(character, classId), content);
  });
  return { ...character, gp: character.gp + 5000 };
}
