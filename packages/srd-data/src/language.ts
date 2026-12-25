import { readJson } from './json.ts';
import type { Glossary } from './terms.ts';

/**
 * The languages the game can be played in. Names and rules terms are English
 * in all of them, as in the rulebooks; a language decides the explanations,
 * the stories and the GM's prose.
 */
export const LANGUAGES = ['tr', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'tr';

/**
 * Short rules explanations for players, by section. Each language has the same
 * files in ../<language>, with the same sections and keys: tr/ is written by
 * hand, en/ is built from the English rules text (see english.ts). They cover
 * all twelve classes and their 43 subclasses up to level 12, every species and
 * background, every feat except the Epic Boons, every spell of level 0 to 6,
 * the class options and the Wild Magic Surge table in data-extra, the items
 * starting equipment can hold, every magic item, and the monsters the scenarios
 * use. Anything not covered falls back to the English rules text. The text of a
 * cursed item keeps the curse from the player; the GM reads it in the rules text.
 */
export const TEXT_FILES = {
  'core.json': [
    'abilities',
    'skills',
    'classes',
    'subclasses',
    'species',
    'lineages',
    'backgrounds',
    'feats',
    'conditions',
    'damage-types',
    'weapon-properties',
    'weapon-masteries',
    'terms',
  ],
  'features.json': ['features', 'traits', 'options', 'wild-magic-surge'],
} as const;

/** Sections with a file of their own, named after the section. */
export const OWN_FILE_SECTIONS = ['spells', 'monsters', 'equipment', 'magic-items'] as const;

export type TextSection = (typeof TEXT_FILES)[keyof typeof TEXT_FILES][number] | (typeof OWN_FILE_SECTIONS)[number];
export const TEXT_SECTIONS: TextSection[] = [...Object.values(TEXT_FILES).flat(), ...OWN_FILE_SECTIONS];

export type Texts = Readonly<Record<string, string>>;

const loaded = new Map<Language, Map<TextSection, Texts>>();

function load(language: Language): Map<TextSection, Texts> {
  const known = loaded.get(language);
  if (known) return known;
  const sections = new Map<TextSection, Texts>();
  for (const [file, names] of Object.entries(TEXT_FILES)) {
    const content = readJson<Record<string, Texts>>(`${language}/${file}`);
    for (const name of names) sections.set(name, content[name] ?? {});
  }
  for (const name of OWN_FILE_SECTIONS) sections.set(name, readJson<Texts>(`${language}/${name}.json`));
  loaded.set(language, sections);
  return sections;
}

/**
 * Every explanation in a section, keyed by SRD index. The `terms` section is
 * keyed by the English rules term instead, for example "Advantage".
 */
export function ruleTexts(section: TextSection, language: Language = DEFAULT_LANGUAGE): Texts {
  return load(language).get(section) ?? {};
}

/** The explanation of one entry, or undefined when none has been written. */
export function ruleText(section: TextSection, index: string, language: Language = DEFAULT_LANGUAGE): string | undefined {
  return ruleTexts(section, language)[index];
}

const glossaries = new Map<Language, Glossary>();
function glossary(language: Language): Glossary {
  const known = glossaries.get(language) ?? readJson<Glossary>(`${language}/glossary.json`);
  glossaries.set(language, known);
  return known;
}

const ABILITY_TERMS: Readonly<Record<string, string>> = { str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' };

/** What a rules term is called in a language, by its index: a condition, a damage type, an ability, a skill, an action. Undefined for the name of anything else. */
export function ruleName(index: string, language: Language = DEFAULT_LANGUAGE): string | undefined {
  const terms = glossary(language);
  return (terms[ABILITY_TERMS[index] ?? index] ?? terms[`skill-${index}`])?.name;
}

/** The same by what the rulebooks call it, "Half Cover" or "Prone"; undefined where that is no rules term, or is called the same. */
export function ruleWord(english: string, language: Language = DEFAULT_LANGUAGE): string | undefined {
  return Object.values(glossary(language)).find((entry) => entry.english === english)?.name;
}
