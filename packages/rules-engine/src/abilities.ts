import { d20Test, type D20TestResult, type RollMode } from './d20.ts';
import type { Rng } from './rng.ts';

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Ability = (typeof ABILITIES)[number];
export type AbilityScores = Record<Ability, number>;
export const ABILITY_NAMES: Readonly<Record<Ability, string>> = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

/** Skill indexes match the SRD data files. */
export const SKILL_ABILITY = {
  acrobatics: 'dex',
  'animal-handling': 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  'sleight-of-hand': 'dex',
  stealth: 'dex',
  survival: 'wis',
} as const satisfies Record<string, Ability>;
export type Skill = keyof typeof SKILL_ABILITY;
export const SKILLS = Object.keys(SKILL_ABILITY) as Skill[];
export const isSkill = (name: string): name is Skill => (SKILLS as readonly string[]).includes(name);

export function abilityModifier(score: number): number {
  if (!Number.isInteger(score) || score < 1 || score > 30) {
    throw new RangeError(`Ability score must be 1-30, got ${score}`);
  }
  return Math.floor((score - 10) / 2);
}

export function proficiencyBonus(level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > 20) {
    throw new RangeError(`Level must be 1-20, got ${level}`);
  }
  return 2 + Math.floor((level - 1) / 4);
}

/** The part of a character sheet that ability checks need. */
export interface CheckProfile {
  level: number;
  abilities: AbilityScores;
  skillProficiencies: readonly Skill[];
  skillExpertise?: readonly Skill[];
}

export interface AbilityCheckInput {
  /** Defaults to the skill's own ability when a skill is given. */
  ability?: Ability;
  skill?: Skill;
  dc: number;
  mode?: RollMode;
}

export interface AbilityCheckResult extends D20TestResult {
  ability: Ability;
  skill?: Skill;
  abilityModifier: number;
  proficiencyBonus: number;
}

export function abilityCheck(
  profile: CheckProfile,
  input: AbilityCheckInput,
  rng: Rng,
): AbilityCheckResult {
  const ability = input.ability ?? (input.skill ? SKILL_ABILITY[input.skill] : undefined);
  if (!ability) throw new Error('An ability check needs an ability or a skill');
  if (!Number.isInteger(input.dc) || input.dc < 1 || input.dc > 40) {
    throw new RangeError(`DC must be 1-40, got ${input.dc}`);
  }

  const abilityMod = abilityModifier(profile.abilities[ability]);
  let proficiency = 0;
  if (input.skill && profile.skillProficiencies.includes(input.skill)) {
    proficiency = proficiencyBonus(profile.level);
    if (profile.skillExpertise?.includes(input.skill)) proficiency *= 2;
  }

  const test = d20Test({ modifier: abilityMod + proficiency, dc: input.dc, mode: input.mode }, rng);
  return {
    ...test,
    ability,
    ...(input.skill ? { skill: input.skill } : {}),
    abilityModifier: abilityMod,
    proficiencyBonus: proficiency,
  };
}
