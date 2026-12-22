import { flattenEquipmentOptions, type EquipmentOption } from './equipment.ts';
import { asAbility, isSkill, type Ability, type RulesText, type Skill } from './ids.ts';
import { defineView, findSrd, loadSrd, type SrdRef } from './raw.ts';

export interface FeatDef extends RulesText {
  /** origin, general, fighting-style or epic-boon. */
  type: string;
  /** Lowest character level that can take the feat. */
  minLevel?: number;
  /** The character needs this score in at least one of the abilities. */
  minimumScore?: { score: number; anyOf: Ability[] };
  /** Set when the feat can be taken more than once; says what must differ. */
  repeatable?: string;
  // The fields below are set for the data-extra feats only.
  /** Another prerequisite: a spellcasting feature or armor training. */
  requires?: 'spellcasting' | 'heavy-armor' | 'shields';
  /** The feat raises one of these abilities by 1, to at most 20. */
  abilityIncrease?: Ability[];
  /** Spells the feat always prepares, or cantrips it teaches. */
  spells?: string[];
  /** One more spell the player picks from these schools. */
  spellChoice?: { level: number; schools: string[] };
}

/** Reads a minimum score from the SRD files' option list or from data-extra. */
function minimumScore(raw: any): FeatDef['minimumScore'] {
  if (raw.minimumScore) return raw.minimumScore;
  const options: any[] = raw.prerequisite_options?.from?.options ?? [];
  if (options[0]?.option_type !== 'score_prerequisite') return undefined;
  return {
    score: options[0].minimum_score,
    anyOf: options.map((option) => asAbility(option.ability_score.index)),
  };
}

const featView = defineView<FeatDef>('feats', (raw) => {
  const def: FeatDef = { index: raw.index, name: raw.name, description: raw.description, type: raw.type };
  const minLevel = raw.minLevel ?? raw.prerequisites?.minimum_level;
  if (minLevel !== undefined) def.minLevel = minLevel;
  const score = minimumScore(raw);
  if (score) def.minimumScore = score;
  if (raw.repeatable) def.repeatable = raw.repeatable;
  if (raw.requires) def.requires = raw.requires;
  if (raw.abilityIncrease) def.abilityIncrease = raw.abilityIncrease;
  if (raw.spells) def.spells = raw.spells;
  if (raw.spellChoice) def.spellChoice = raw.spellChoice;
  return def;
});

export const findFeat = featView.find;
export const getFeat = featView.get;
export const allFeats = featView.all;

export function featsOfType(type: 'origin' | 'general' | 'fighting-style' | 'epic-boon'): FeatDef[] {
  return allFeats().filter((feat) => feat.type === type);
}

export interface BackgroundDef {
  index: string;
  name: string;
  /**
   * The three abilities the background can raise: +2 to one and +1 to another,
   * or +1 to all three.
   */
  abilityScores: Ability[];
  /** The origin feat. `note` narrows it, for example Magic Initiate (Cleric). */
  feat: { index: string; name: string; note?: string };
  skillProficiencies: Skill[];
  /** Fixed tool proficiencies, as equipment indexes. */
  toolProficiencies: string[];
  /** A tool proficiency the player picks, for example one kind of gaming set. */
  toolChoice?: { choose: number; description: string; from: string[] };
  startingEquipment: EquipmentOption[];
}

const backgroundView = defineView<BackgroundDef>('backgrounds', (raw) => {
  const def: BackgroundDef = {
    index: raw.index,
    name: raw.name,
    abilityScores: raw.ability_scores.map((a: SrdRef) => asAbility(a.index)),
    feat: {
      index: raw.feat.index,
      name: raw.feat.name,
      ...(raw.feat.note ? { note: raw.feat.note } : {}),
    },
    skillProficiencies: [],
    toolProficiencies: [],
    startingEquipment: flattenEquipmentOptions(raw.equipment_options),
  };
  for (const proficiency of raw.proficiencies as SrdRef[]) {
    const skill = proficiency.index.replace(/^skill-/, '');
    if (proficiency.index.startsWith('skill-') && isSkill(skill)) def.skillProficiencies.push(skill);
    else def.toolProficiencies.push(proficiency.index.replace(/^tool-/, ''));
  }
  const choice = raw.proficiency_choices?.[0];
  if (choice) {
    def.toolChoice = {
      choose: choice.choose,
      description: choice.desc,
      from: (choice.from.options ?? [])
        .filter((option: any) => option.option_type === 'reference')
        .map((option: any) => String(option.item.index).replace(/^tool-/, '')),
    };
  }
  return def;
});

export const findBackgroundDef = backgroundView.find;
export const getBackgroundDef = backgroundView.get;
export const allBackgroundDefs = backgroundView.all;

/** Plain lookups for the small reference collections. */
export function rulesTexts(
  collection: 'conditions' | 'damage-types' | 'weapon-properties' | 'weapon-mastery-properties' | 'magic-schools' | 'skills',
): RulesText[] {
  return loadSrd(collection).map((raw) => ({
    index: raw.index,
    name: raw.name,
    description: String(raw.description ?? ''),
  }));
}

export function findRulesText(
  collection: Parameters<typeof rulesTexts>[0],
  index: string,
): RulesText | undefined {
  const raw = findSrd(collection, index);
  return raw ? { index: raw.index, name: raw.name, description: String(raw.description ?? '') } : undefined;
}
