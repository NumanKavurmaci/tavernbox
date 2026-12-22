import { featuresUpToLevel, getClassDef, type ClassDef, type FeatureDef } from './classes.ts';
import { spellsForClass, type SrdSpell } from './spells.ts';

/**
 * Roadmap stage 1: four classes, character levels 1 to 3. Each class has one
 * subclass in the SRD, chosen at level 3.
 */
export const STAGE1 = {
  classes: ['fighter', 'rogue', 'cleric', 'wizard'],
  maxLevel: 3,
  /** Highest spell level a level 3 Cleric or Wizard has slots for. */
  maxSpellLevel: 2,
  subclasses: { fighter: 'champion', rogue: 'thief', cleric: 'life-domain', wizard: 'evoker' },
} as const;

export type Stage1Class = (typeof STAGE1.classes)[number];

export function isStage1Class(index: string): index is Stage1Class {
  return (STAGE1.classes as readonly string[]).includes(index);
}

/** The four class definitions with their tables cut to levels 1 to 3. */
export function stage1Classes(): ClassDef[] {
  return STAGE1.classes.map((index) => {
    const def = getClassDef(index);
    return { ...def, levels: def.levels.filter((entry) => entry.level <= STAGE1.maxLevel) };
  });
}

/** Class and subclass features a stage 1 character can have. */
export function stage1Features(classIndex: Stage1Class): FeatureDef[] {
  return featuresUpToLevel(classIndex, STAGE1.maxLevel, STAGE1.subclasses[classIndex]);
}

/** Cantrips and level 1 and 2 spells on the class list; empty for Fighter and Rogue. */
export function stage1Spells(classIndex: Stage1Class): SrdSpell[] {
  return spellsForClass(classIndex, STAGE1.maxSpellLevel);
}
