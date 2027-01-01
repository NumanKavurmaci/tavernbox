import type { Ability, AbilityScores, Skill } from './abilities.ts';
import type { CharacterBuild } from './character.ts';
import { classesOf } from './class-parts.ts';
import { ALL_SKILLS, CLASSES, CLASS_IDS, FULL_CASTER_SLOTS, MUSICAL_INSTRUMENTS, castingAt, type ArmorTraining, type ClassId, type WeaponTraining } from './classes.ts';

/** What a class asks of whoever takes it up later, and what it gives them of its starting proficiencies. */
export interface Multiclassing {
  /** The primary abilities: 13 in each of them, or in one of them (`either`). */
  primary: readonly Ability[];
  either?: true;
  armor: readonly ArmorTraining[];
  weapons: readonly WeaponTraining[];
  skills?: { choose: number; from: readonly Skill[] };
  tools?: readonly string[];
  toolChoices?: { choose: number; from: readonly string[] };
}

const WAR: Pick<Multiclassing, 'armor' | 'weapons'> = { armor: ['light', 'medium', 'shield'], weapons: ['martial'] };

export const MULTICLASSING: Readonly<Record<ClassId, Multiclassing>> = {
  barbarian: { primary: ['str'], armor: ['shield'], weapons: ['martial'] },
  bard: { primary: ['cha'], armor: ['light'], weapons: [], skills: { choose: 1, from: ALL_SKILLS }, toolChoices: { choose: 1, from: MUSICAL_INSTRUMENTS } },
  cleric: { primary: ['wis'], armor: ['light', 'medium', 'shield'], weapons: [] },
  druid: { primary: ['wis'], armor: ['light', 'shield'], weapons: [] },
  fighter: { primary: ['str', 'dex'], either: true, ...WAR },
  monk: { primary: ['dex', 'wis'], armor: [], weapons: [] },
  paladin: { primary: ['str', 'cha'], ...WAR },
  ranger: { primary: ['dex', 'wis'], ...WAR, skills: { choose: 1, from: CLASSES.ranger.skillChoices.from } },
  rogue: { primary: ['dex'], armor: ['light'], weapons: [], skills: { choose: 1, from: CLASSES.rogue.skillChoices.from }, tools: ['thieves-tools'] },
  sorcerer: { primary: ['cha'], armor: [], weapons: [] },
  warlock: { primary: ['cha'], armor: ['light'], weapons: [] },
  wizard: { primary: ['int'], armor: [], weapons: [] },
};

/** The score a primary ability needs for a character of several classes. */
export const MULTICLASS_SCORE = 13;

/** Whether these scores allow the class to be one of several. */
export function qualifiesFor(classId: ClassId, scores: AbilityScores): boolean {
  const { primary, either } = MULTICLASSING[classId];
  const enough = (ability: Ability): boolean => scores[ability] >= MULTICLASS_SCORE;
  return either ? primary.some(enough) : primary.every(enough);
}

/** How much the levels of a class count towards the spell slots of a character of several casting classes. */
function slotLevels(build: CharacterBuild): number {
  const cls = CLASSES[build.classId];
  if (cls.pactMagic || !castingAt(build.classId, build.level, build.subclassId)) return 0;
  if (!cls.spellcastingAbility) return Math.floor(build.level / 3);
  return cls.halfCaster ? Math.ceil(build.level / 2) : build.level;
}

/**
 * The spell slots of a character. One casting class has its own table, and
 * several share one. The slots of Pact Magic come on top, and `pact` says
 * which they are.
 */
export function spellSlotsOf(parts: readonly CharacterBuild[]): { slots: number[]; pact?: { level: number; slots: number } } {
  const tableOf = (part: CharacterBuild): readonly number[] => castingAt(part.classId, part.level, part.subclassId)?.spellSlots ?? [];
  const casters = parts.filter((part) => slotLevels(part) > 0);
  const slots = casters.length === 1 ? [...tableOf(casters[0]!)] : casters.length > 1 ? [...FULL_CASTER_SLOTS[Math.min(FULL_CASTER_SLOTS.length, casters.reduce((total, part) => total + slotLevels(part), 0)) - 1]!] : [];
  const warlock = parts.find((part) => CLASSES[part.classId].pactMagic);
  if (!warlock) return { slots };
  const own = tableOf(warlock);
  const level = own.length;
  const merged = Array.from({ length: Math.max(slots.length, level) }, (_, index) => (slots[index] ?? 0) + (own[index] ?? 0));
  return { slots: merged, pact: { level, slots: own[level - 1] ?? 0 } };
}

/** The classes a character could take up with its next level, each with the primary abilities that keep it out. */
export interface ClassOption {
  classId: ClassId;
  /** The level it would have in the class. */
  level: number;
  /** The classes whose primary ability is below 13: its own, or one it has already. Only for a class that is new to it. */
  lacks?: ClassId[];
}

/** What the next level can be in: the classes the character has, then those it could take up. */
export function nextClasses(build: CharacterBuild, scores: AbilityScores): ClassOption[] {
  const own = classesOf(build);
  const held = own.map((part) => part.classId).filter((classId) => !qualifiesFor(classId, scores));
  return [
    ...own.map((part) => ({ classId: part.classId, level: part.level + 1 })),
    ...CLASS_IDS.filter((classId) => !own.some((part) => part.classId === classId)).map((classId): ClassOption => {
      const lacks = [...(qualifiesFor(classId, scores) ? [] : [classId]), ...held];
      return { classId, level: 1, ...(lacks.length > 0 ? { lacks } : {}) };
    }),
  ];
}
