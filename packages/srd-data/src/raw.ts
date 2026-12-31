import { lazyJson, readJson } from './json.ts';
import { withVariants } from './magic-item-variants.ts';
import { componentEntries } from './spell-components.ts';

/**
 * Reference data for the 2024 rules: SRD 5.2.1, read from the JSON files in
 * ../data, plus the subclasses, their features, the species, the spells, the feats
 * and the backgrounds in ../data-extra that the SRD leaves out, the Material components
 * with a price, and the magic items
 * that come in several kinds, one entry for each. See ../NOTICE.md for where the files come from.
 */
const FILES = {
  'ability-scores': '5e-SRD-Ability-Scores.json',
  alignments: '5e-SRD-Alignments.json',
  backgrounds: '5e-SRD-Backgrounds.json',
  classes: '5e-SRD-Classes.json',
  conditions: '5e-SRD-Conditions.json',
  'damage-types': '5e-SRD-Damage-Types.json',
  'equipment-categories': '5e-SRD-Equipment-Categories.json',
  equipment: '5e-SRD-Equipment.json',
  feats: '5e-SRD-Feats.json',
  features: '5e-SRD-Features.json',
  languages: '5e-SRD-Languages.json',
  levels: '5e-SRD-Levels.json',
  'magic-items': '5e-SRD-Magic-Items.json',
  'magic-schools': '5e-SRD-Magic-Schools.json',
  monsters: '5e-SRD-Monsters.json',
  poisons: '5e-SRD-Poisons.json',
  proficiencies: '5e-SRD-Proficiencies.json',
  skills: '5e-SRD-Skills.json',
  species: '5e-SRD-Species.json',
  spells: '5e-SRD-Spells.json',
  subclasses: '5e-SRD-Subclasses.json',
  subspecies: '5e-SRD-Subspecies.json',
  traits: '5e-SRD-Traits.json',
  'weapon-mastery-properties': '5e-SRD-Weapon-Mastery-Properties.json',
  'weapon-properties': '5e-SRD-Weapon-Properties.json',
} as const;

export type SrdCollection = keyof typeof FILES;
export const SRD_COLLECTIONS = Object.keys(FILES) as SrdCollection[];

/** Every entry has an index and a name; the other fields depend on the collection. */
export interface SrdEntry {
  index: string;
  name: string;
  [field: string]: unknown;
}

/** One subclass as ../data-extra/subclasses.json writes it. */
interface ExtraSubclass {
  index: string;
  name: string;
  class: string;
  summary: string;
  grantedSpells?: Record<string, string[]>;
  spellcasting?: unknown;
  features: { index: string; name: string; level: number; description: string }[];
}

const extraSubclasses = lazyJson<ExtraSubclass[]>('data-extra/subclasses.json');

/** One fixed item, or a free pick from an equipment category. */
type ExtraItem = { item: string; count?: number; note?: string } | { category: string };

/** One background as ../data-extra/backgrounds.json writes it. */
interface ExtraBackground {
  index: string;
  name: string;
  abilities: string[];
  feat: string;
  /** Narrows the feat, for example the spell list of Magic Initiate. */
  featNote?: string;
  skills: string[];
  tool: ExtraItem;
  kit: ExtraItem[];
  gp: number;
}

/** What every background offers instead of its kit. */
const BACKGROUND_GOLD = 50;

const getSrd = (collection: SrdCollection, index: string): SrdEntry => findSrd(collection, index) ?? missing(collection, index);
const nameOf = (collection: SrdCollection, index: string): string => getSrd(collection, index).name;

function backgroundEntry({ index, name, abilities, feat, featNote, skills, tool, kit, gp }: ExtraBackground): SrdEntry {
  const proficiencies = skills.map((skill) => ({ index: `skill-${skill}`, name: `Skill: ${nameOf('skills', skill)}` }));
  const toolRef = (item: string) => ({ index: `tool-${item}`, name: `Tool: ${nameOf('equipment', item)}` });
  const category = (item: { category: string }) => ({ index: item.category, name: nameOf('equipment-categories', item.category) });
  const items = kit.map((item) =>
    'category' in item
      ? {
          option_type: 'choice',
          choice: { choose: 1, from: { option_set_type: 'equipment_category', equipment_category: category(item) } },
        }
      : {
          option_type: 'counted_reference',
          count: item.count ?? 1,
          of: { index: item.item, name: nameOf('equipment', item.item), ...(item.note ? { note: item.note } : {}) },
        },
  );
  const money = (count: number) => ({ option_type: 'money', count, unit: 'gp' });
  return {
    index,
    name,
    ability_scores: abilities.map((ability) => ({ index: ability, name: ability.toUpperCase() })),
    feat: { index: feat, name: nameOf('feats', feat), ...(featNote ? { note: featNote } : {}) },
    proficiencies: 'item' in tool ? [...proficiencies, toolRef(tool.item)] : proficiencies,
    ...('category' in tool && {
      proficiency_choices: [
        {
          desc: `Choose one kind of ${category(tool).name.replace(/(?<!Tool)s$/, '')} (see "Equipment")`,
          choose: 1,
          from: {
            options: (getSrd('equipment-categories', tool.category).equipment as SrdRef[]).map((entry) => ({
              option_type: 'reference',
              item: toolRef(entry.index),
            })),
          },
        },
      ],
    }),
    equipment_options: [
      { choose: 1, from: { options: [{ option_type: 'multiple', items: [...items, money(gp)] }, money(BACKGROUND_GOLD)] } },
    ],
  };
}

/**
 * The species of ../data-extra/species.json. Its traits are written out in place;
 * one that has no description is a trait the SRD already has.
 */
interface ExtraSpecies extends SrdEntry {
  traits: (SrdRef & { description?: string })[];
}

/** The data-extra entries of a collection, in the shape the SRD files use. */
function extraEntries(collection: SrdCollection): SrdEntry[] {
  if (collection === 'spells' || collection === 'feats' || collection === 'monsters') {
    return readJson<SrdEntry[]>(`data-extra/${collection}.json`);
  }
  if (collection === 'equipment') return componentEntries();
  if (collection === 'backgrounds') return readJson<ExtraBackground[]>('data-extra/backgrounds.json').map(backgroundEntry);
  if (collection === 'species' || collection === 'traits') {
    const species = readJson<ExtraSpecies[]>('data-extra/species.json');
    if (collection === 'species') return species;
    return species.flatMap(({ index, name, traits }) =>
      traits.filter((trait) => trait.description).map((trait) => ({ ...trait, species: [{ index, name }] })),
    );
  }
  if (collection !== 'subclasses' && collection !== 'features' && collection !== 'levels') return [];
  return extraSubclasses().flatMap((subclass): SrdEntry[] => {
    const owner = {
      class: { index: subclass.class, name: subclass.class },
      subclass: { index: subclass.index, name: subclass.name },
    };
    if (collection === 'subclasses') {
      const { features: _features, ...entry } = subclass;
      return [{ ...entry, class: owner.class, description: subclass.summary }];
    }
    if (collection === 'features') {
      return subclass.features.map((feature) => ({
        ...feature,
        ...owner,
        level: { index: `${subclass.index}-${feature.level}`, name: `${subclass.name} ${feature.level}` },
      }));
    }
    const levels = [...new Set(subclass.features.map((feature) => feature.level))];
    return levels.map((level) => ({
      index: `${subclass.index}-${level}`,
      name: `${subclass.name} ${level}`,
      level,
      ...owner,
      features: subclass.features
        .filter((feature) => feature.level === level)
        .map(({ index, name }) => ({ index, name })),
    }));
  });
}

const cache = new Map<SrdCollection, SrdEntry[]>();
const byIndex = new Map<SrdCollection, Map<string, SrdEntry>>();

export function loadSrd(collection: SrdCollection): SrdEntry[] {
  let entries = cache.get(collection);
  if (!entries) {
    const read = readJson<SrdEntry[]>(`data/${FILES[collection]}`);
    entries = collection === 'magic-items' ? withVariants(read) : [...read, ...extraEntries(collection)];
    cache.set(collection, entries);
  }
  return entries;
}

export function findSrd(collection: SrdCollection, index: string): SrdEntry | undefined {
  let lookup = byIndex.get(collection);
  if (!lookup) {
    lookup = new Map(loadSrd(collection).map((entry) => [entry.index, entry]));
    byIndex.set(collection, lookup);
  }
  return lookup.get(index);
}

/** Entry count per collection. */
export function srdSummary(): Record<SrdCollection, number> {
  return Object.fromEntries(
    SRD_COLLECTIONS.map((collection) => [collection, loadSrd(collection).length]),
  ) as Record<SrdCollection, number>;
}

/** A link from one entry to another, as the data files write it. */
export interface SrdRef {
  index: string;
  name: string;
  url?: string;
}

export class SrdLookupError extends Error {}

function missing(collection: SrdCollection, index: string): never {
  throw new SrdLookupError(`No "${index}" in SRD ${collection}`);
}

/**
 * Builds a lazily filled lookup for one collection: each raw entry is converted
 * once, on first use.
 */
export function defineView<T>(collection: SrdCollection, convert: (raw: any) => T) {
  const converted = new Map<string, T>();
  const find = (index: string): T | undefined => {
    let value = converted.get(index);
    if (value === undefined) {
      const raw = findSrd(collection, index);
      if (!raw) return undefined;
      value = convert(raw);
      converted.set(index, value);
    }
    return value;
  };
  const get = (index: string): T => find(index) ?? missing(collection, index);
  const all = (): T[] => loadSrd(collection).map((entry) => get(entry.index));
  return { find, get, all };
}
