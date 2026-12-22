import type { RulesText } from './ids.ts';
import { defineView, findSrd, loadSrd, type SrdRef } from './raw.ts';

export type CreatureSize = 'Tiny' | 'Small' | 'Medium' | 'Large' | 'Huge' | 'Gargantuan';

export interface LineageTrait extends RulesText {
  /** Character level at which the trait starts to apply. */
  level: number;
}

/** A choice inside a species: an elven lineage, a draconic ancestor, a giant ancestry. */
export interface LineageDef {
  index: string;
  name: string;
  speciesIndex: string;
  /** Damage type index tied to the choice, for dragonborn ancestors. */
  damageType?: string;
  traits: LineageTrait[];
}

export interface SpeciesDef {
  index: string;
  name: string;
  creatureType: string;
  /** Sizes the player may pick from; most species allow one. */
  sizes: CreatureSize[];
  /** Walking speed in feet. */
  speed: number;
  traits: RulesText[];
  /** When this is not empty, the player picks exactly one. */
  lineages: LineageDef[];
}

function trait(ref: SrdRef): RulesText {
  const raw = findSrd('traits', ref.index);
  return { index: ref.index, name: raw?.name ?? ref.name, description: String(raw?.description ?? '') };
}

const lineageView = defineView<LineageDef>('subspecies', (raw) => {
  const def: LineageDef = {
    index: raw.index,
    name: raw.name,
    speciesIndex: raw.species.index,
    traits: raw.traits.map((t: SrdRef & { level?: number }) => ({ ...trait(t), level: t.level ?? 1 })),
  };
  if (raw.damage_type) def.damageType = raw.damage_type.index;
  return def;
});

const speciesView = defineView<SpeciesDef>('species', (raw) => ({
  index: raw.index,
  name: raw.name,
  creatureType: raw.type,
  sizes: raw.size
    ? [raw.size]
    : raw.size_options.from.options.map((option: { size: CreatureSize }) => option.size),
  speed: raw.speed,
  traits: raw.traits.map(trait),
  lineages: loadSrd('subspecies')
    .filter((sub: any) => sub.species.index === raw.index)
    .map((sub) => lineageView.get(sub.index)),
}));

export const findSpeciesDef = speciesView.find;
export const getSpeciesDef = speciesView.get;
export const allSpeciesDefs = speciesView.all;
export const findLineage = lineageView.find;
export const getLineage = lineageView.get;
