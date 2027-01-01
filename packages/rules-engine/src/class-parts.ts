import type { Ability } from './abilities.ts';
import type { CharacterBuild, CharacterSheet } from './character.ts';
import type { ClassId } from './classes.ts';

/*
 * Multiclassing (2024): a character that gains a level may take it in another
 * class. Most rules ask one class at a time ("a level 3 Wizard prepares six
 * spells"), so a character of several classes is read as one build for each
 * of them (`classesOf`), and the rules for a single class work on each.
 */

/** The choices of a build that belong to one of its classes. Everything else is the character's own. */
export const CLASS_CHOICES = [
  'subclassId',
  'classSkills',
  'classTools',
  'expertise',
  'scholarSkill',
  'fightingStyle',
  'additionalFightingStyle',
  'weaponMasteries',
  'divineOrder',
  'blessedStrikes',
  'primalSkill',
  'huntersPrey',
  'companion',
  'defensiveTactics',
  'bonusSkills',
  'bonusTools',
  'maneuvers',
  'magicalDiscoveries',
  'primalOrder',
  'wildShapeForms',
  'elementalFury',
  'landType',
  'metamagic',
  'elementalAffinity',
  'invocations',
  'mysticArcanum',
  'mysticArcana',
  'fiendishResilience',
  'spellMastery',
  'signatureSpells',
  'feats',
  'cantrips',
  'spellbook',
  'copiedSpells',
  'preparedSpells',
] as const;
export type ClassChoice = (typeof CLASS_CHOICES)[number];

/** A class the character took up after its first: the levels it has in it, and what it chose there. */
export type ClassPart = Pick<CharacterBuild, 'classId' | 'level'> & Partial<Pick<CharacterBuild, ClassChoice>>;

/** The build without what belongs to one of its classes. */
function ownChoices(build: CharacterBuild): CharacterBuild {
  const own = { ...build };
  for (const field of CLASS_CHOICES) delete (own as Partial<CharacterBuild>)[field];
  delete own.classes;
  return { ...own, classSkills: [] };
}

/**
 * The build as its classes see it, one for each in the order they were taken:
 * `level` is the level in that class, and the choices are those made for it.
 * A character of one class is its own build.
 */
export function classesOf(build: CharacterBuild): CharacterBuild[] {
  const later = build.classes ?? [];
  if (later.length === 0) return [build];
  const { classes: _later, ...first } = build;
  const own = ownChoices(build);
  return [{ ...first, level: build.level - later.reduce((total, part) => total + part.level, 0) }, ...later.map((part) => ({ ...own, ...part }))];
}

/** The build as one of its classes sees it. A class the character does not have is at level 0, with nothing chosen. */
export function classPart(build: CharacterBuild, classId: ClassId): CharacterBuild {
  return classesOf(build).find((part) => part.classId === classId) ?? { ...ownChoices(build), classId, level: 0 };
}

/** The build with this in the place of what the same class had in it; a class that is new to it comes last. */
export function withPart(build: CharacterBuild, part: CharacterBuild): CharacterBuild {
  const later = build.classes ?? [];
  if (part.classId === build.classId) {
    return { ...part, level: part.level + later.reduce((total, other) => total + other.level, 0), ...(later.length > 0 ? { classes: later } : {}) };
  }
  const kept: ClassPart = { classId: part.classId, level: part.level };
  for (const field of CLASS_CHOICES) if (part[field] !== undefined) Object.assign(kept, { [field]: part[field] });
  const known = later.some((other) => other.classId === part.classId);
  const classes = known ? later.map((other) => (other.classId === part.classId ? kept : other)) : [...later, kept];
  const before = classPart(build, build.classId);
  return { ...build, classes, level: before.level + classes.reduce((total, other) => total + other.level, 0) };
}

/** One class of a character of several, as its sheet has it. */
export interface SheetClass {
  classId: ClassId;
  className: string;
  level: number;
  hitDie: number;
  /** Set from level 3 of the class. */
  subclassId?: string;
  subclassName?: string;
  /** How the character casts the spells of this class, when the class has any. */
  spellcasting?: { ability: Ability; saveDc: number; attackBonus: number; cantripsKnown: number; preparedCount: number };
}

type Classed = Pick<CharacterSheet, 'classId' | 'level' | 'className' | 'hitDie' | 'subclassId' | 'subclassName' | 'classes'>;

/** The classes of a character, in the order they were taken. */
export const sheetClasses = (sheet: Classed): readonly SheetClass[] =>
  sheet.classes ?? [
    {
      classId: sheet.classId,
      className: sheet.className,
      level: sheet.level,
      hitDie: sheet.hitDie,
      ...(sheet.subclassId !== undefined ? { subclassId: sheet.subclassId } : {}),
      ...(sheet.subclassName !== undefined ? { subclassName: sheet.subclassName } : {}),
    },
  ];

/** The character's level in a class; 0 in one it does not have. */
export const levelIn = (sheet: Pick<CharacterSheet, 'classId' | 'level' | 'classes'>, classId: ClassId): number =>
  sheet.classes ? (sheet.classes.find((part) => part.classId === classId)?.level ?? 0) : sheet.classId === classId ? sheet.level : 0;

/** Whether one of the character's classes has this subclass. */
export const hasSubclass = (sheet: Pick<CharacterSheet, 'subclassId' | 'classes'>, subclassId: string): boolean =>
  sheet.classes ? sheet.classes.some((part) => part.subclassId === subclassId) : sheet.subclassId === subclassId;

/** The character's classes in words: "Fighter", or "Fighter 5 / Wizard 3" for one of several. */
export const classLine = (sheet: Classed): string => (sheet.classes ? sheet.classes.map((part) => `${part.className} ${part.level}`).join(' / ') : sheet.className);

/**
 * The Hit Point Dice of a character, one for each level, the biggest first.
 * They are spent in this order, so how many are spent says which are left.
 */
export const hitDiceOf = (sheet: Classed): number[] => sheetClasses(sheet).flatMap((part) => Array<number>(part.level).fill(part.hitDie)).sort((a, b) => b - a);

/** Dice of several sizes as an expression: 2d10+1d6. */
export const diceOf = (dice: readonly number[]): string => [...new Set(dice)].map((die) => `${dice.filter((one) => one === die).length}d${die}`).join('+');
