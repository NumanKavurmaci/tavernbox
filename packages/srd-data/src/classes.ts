import { flattenEquipmentOptions, type EquipmentOption } from './equipment.ts';
import { asAbility, isSkill, type Ability, type RulesText, type Skill } from './ids.ts';
import { lazyJson } from './json.ts';
import { defineView, findSrd, loadSrd, type SrdRef } from './raw.ts';

export interface FeatureDef extends RulesText {
  classIndex: string;
  /** Class level at which the feature is gained. */
  level: number;
  /** Set for features that come from a subclass. */
  subclassIndex?: string;
}

export interface SpellcastingProgress {
  cantripsKnown: number;
  preparedSpells: number;
  /** Spell slots for spell levels 1 to 9; slots[0] is level 1. */
  slots: number[];
}

export interface ClassLevelDef {
  level: number;
  proficiencyBonus: number;
  features: FeatureDef[];
  spellcasting?: SpellcastingProgress;
  /**
   * Per-class numbers from the class table, as the data names them, for example
   * second_wind_uses, sneak_attack {dice_count, dice_value}, channel_divinity_charges.
   */
  classSpecific: Record<string, unknown>;
}

export interface SubclassDef {
  index: string;
  name: string;
  classIndex: string;
  summary: string;
  description: string;
  /** Subclass features keyed by the class level that grants them. */
  featuresByLevel: Record<number, FeatureDef[]>;
  /**
   * Spells the subclass always has prepared (or cantrips it knows), keyed by the
   * class level that grants them. Only the data-extra subclasses carry this; the
   * SRD files list these spells in the feature text alone.
   */
  grantedSpells?: Record<number, string[]>;
  /** Set for a subclass that brings its own Spellcasting (Eldritch Knight, Arcane Trickster). */
  spellcasting?: {
    ability: Ability;
    /** Index of the class whose spell list the subclass uses. */
    spellList: string;
    /** Keyed by class level, from 3 to 12. */
    levels: Record<number, SpellcastingProgress>;
  };
}

export interface ProficiencyChoice {
  choose: number;
  description: string;
  /** Proficiency or equipment indexes to pick from. */
  from: string[];
}

export interface ClassDef {
  index: string;
  name: string;
  /** Hit point die size: 6, 8, 10 or 12. */
  hitDie: number;
  primaryAbilities: Ability[];
  /** "any": one of the primary abilities is enough (Fighter). "all": every one counts. */
  primaryAbilityMode: 'any' | 'all';
  savingThrows: Ability[];
  skillChoices: { choose: number; from: Skill[] };
  /** Tool or instrument picks some classes add (Bard, Monk). */
  otherChoices: ProficiencyChoice[];
  armorTraining: ('light' | 'medium' | 'heavy' | 'shields')[];
  /** Weapon categories the class is proficient with. */
  weaponCategories: ('simple' | 'martial')[];
  /** Further weapon proficiencies as the data lists them (older style entries such as "rapiers"). */
  otherWeaponProficiencies: string[];
  toolProficiencies: string[];
  startingEquipment: EquipmentOption[];
  spellcasting?: { ability: Ability };
  subclasses: SubclassDef[];
  /** levels[0] is level 1. Use classLevel() to read one. */
  levels: ClassLevelDef[];
}

const featureView = defineView<FeatureDef>('features', (raw) => {
  const levelEntry = findSrd('levels', raw.level.index);
  const def: FeatureDef = {
    index: raw.index,
    name: raw.name,
    description: raw.description,
    classIndex: raw.class.index,
    level: Number(levelEntry?.level ?? String(raw.level.index).split('-').pop()),
  };
  if (raw.subclass) def.subclassIndex = raw.subclass.index;
  return def;
});

export const findFeature = featureView.find;
export const getFeature = featureView.get;

function referencedIndexes(choice: any): string[] {
  return (choice?.from?.options ?? []).flatMap((option: any) => {
    if (option.option_type === 'reference') return [option.item.index as string];
    if (option.option_type === 'choice') return referencedIndexes(option.choice);
    return [];
  });
}

function spellcastingProgress(raw: any): SpellcastingProgress | undefined {
  if (!raw) return undefined;
  return {
    cantripsKnown: raw.cantrips_known ?? 0,
    preparedSpells: raw.prepared_spells ?? 0,
    slots: Array.from({ length: 9 }, (_, i) => Number(raw[`spell_slots_level_${i + 1}`] ?? 0)),
  };
}

function classLevels(classIndex: string): ClassLevelDef[] {
  return loadSrd('levels')
    .filter((raw: any) => raw.class.index === classIndex && !raw.subclass)
    .sort((a: any, b: any) => a.level - b.level)
    .map((raw: any) => {
      const def: ClassLevelDef = {
        level: raw.level,
        proficiencyBonus: raw.prof_bonus,
        features: raw.features.map((f: SrdRef) => getFeature(f.index)),
        classSpecific: raw.class_specific ?? {},
      };
      const progress = spellcastingProgress(raw.spellcasting);
      if (progress) def.spellcasting = progress;
      return def;
    });
}

/** The spell slot table the Eldritch Knight and the Arcane Trickster share. */
const thirdCasterTable = lazyJson<
  { level: number; extraCantrips: number; preparedSpells: number; slots: number[] }[]
>('data-extra/third-caster.json');

const subclassView = defineView<SubclassDef>('subclasses', (raw) => {
  const featuresByLevel: Record<number, FeatureDef[]> = {};
  for (const level of loadSrd('levels') as any[]) {
    if (level.subclass?.index !== raw.index) continue;
    featuresByLevel[level.level] = level.features.map((f: SrdRef) => getFeature(f.index));
  }
  const def: SubclassDef = {
    index: raw.index,
    name: raw.name,
    classIndex: raw.class.index,
    summary: raw.summary ?? '',
    description: raw.description ?? '',
    featuresByLevel,
  };
  if (raw.grantedSpells) def.grantedSpells = raw.grantedSpells;
  if (raw.spellcasting) {
    const { ability, spellList, cantripsKnown } = raw.spellcasting;
    def.spellcasting = {
      ability: asAbility(ability),
      spellList,
      levels: Object.fromEntries(
        thirdCasterTable().map(({ level, extraCantrips, preparedSpells, slots }) => [
          level,
          {
            cantripsKnown: cantripsKnown + extraCantrips,
            preparedSpells,
            slots: Array.from({ length: 9 }, (_, i) => slots[i] ?? 0),
          },
        ]),
      ),
    };
  }
  return def;
});

export const findSubclass = subclassView.find;
export const getSubclass = subclassView.get;

const ARMOR_TRAINING: Record<string, ClassDef['armorTraining']> = {
  'light-armor': ['light'],
  'medium-armor': ['medium'],
  'heavy-armor': ['heavy'],
  'all-armor': ['light', 'medium', 'heavy'],
  shields: ['shields'],
};

const classView = defineView<ClassDef>('classes', (raw) => {
  const primary = raw.primary_ability;
  const primaryOptions: SrdRef[] | undefined = primary.ability_score_options?.from.options.map(
    (option: any) => option.item,
  );
  const def: ClassDef = {
    index: raw.index,
    name: raw.name,
    hitDie: raw.hit_die,
    primaryAbilities: (primaryOptions ?? primary.ability_scores).map((a: SrdRef) => asAbility(a.index)),
    primaryAbilityMode: primaryOptions ? 'any' : 'all',
    savingThrows: raw.saving_throws.map((a: SrdRef) => asAbility(a.index)),
    skillChoices: { choose: 0, from: [] },
    otherChoices: [],
    armorTraining: [],
    weaponCategories: [],
    otherWeaponProficiencies: [],
    toolProficiencies: [],
    startingEquipment: flattenEquipmentOptions(raw.starting_equipment_options),
    // The SRD subclass comes first, then the ones in data-extra.
    subclasses: subclassView.all().filter((subclass) => subclass.classIndex === raw.index),
    levels: classLevels(raw.index),
  };

  for (const choice of raw.proficiency_choices as any[]) {
    const from = referencedIndexes(choice);
    const skills = from.map((index) => index.replace(/^skill-/, '')).filter(isSkill);
    if (skills.length === from.length && skills.length > 0) {
      def.skillChoices = { choose: choice.choose, from: skills };
    } else {
      def.otherChoices.push({ choose: choice.choose, description: choice.desc, from });
    }
  }

  for (const proficiency of raw.proficiencies as SrdRef[]) {
    const index = proficiency.index;
    const armor = ARMOR_TRAINING[index];
    if (armor) {
      for (const kind of armor) if (!def.armorTraining.includes(kind)) def.armorTraining.push(kind);
    } else if (index === 'simple-weapons') def.weaponCategories.push('simple');
    else if (index === 'martial-weapons') def.weaponCategories.push('martial');
    else if (index.startsWith('saving-throw-')) continue;
    else if (index.startsWith('tool-') || index.endsWith('-kit')) def.toolProficiencies.push(index.replace(/^tool-/, ''));
    else def.otherWeaponProficiencies.push(index);
  }

  if (raw.spellcasting) def.spellcasting = { ability: asAbility(raw.spellcasting.spellcasting_ability.index) };
  return def;
});

export const findClassDef = classView.find;
export const getClassDef = classView.get;
export const allClassDefs = classView.all;

/** The class table row for one level. */
export function classLevel(classIndex: string, level: number): ClassLevelDef {
  const found = getClassDef(classIndex).levels.find((entry) => entry.level === level);
  if (!found) throw new RangeError(`${classIndex} has no level ${level}`);
  return found;
}

/**
 * Every feature a character of this class has at the given level, lowest level
 * first, including the subclass's features when one is named.
 */
export function featuresUpToLevel(classIndex: string, level: number, subclassIndex?: string): FeatureDef[] {
  const def = getClassDef(classIndex);
  const subclass = subclassIndex ? getSubclass(subclassIndex) : undefined;
  if (subclass && subclass.classIndex !== classIndex) {
    throw new Error(`${subclassIndex} is not a ${classIndex} subclass`);
  }
  const features: FeatureDef[] = [];
  for (const entry of def.levels) {
    if (entry.level > level) break;
    features.push(...entry.features, ...(subclass?.featuresByLevel[entry.level] ?? []));
  }
  return features;
}
