import { lazyJson } from './json.ts';
import { OWN_FILE_SECTIONS, TEXT_FILES, ruleTexts, type TextSection, type Texts } from './language.ts';
import { findClassOption, wildMagicSurgeTable } from './options.ts';
import { findSrd, type SrdCollection } from './raw.ts';

/**
 * Builds the files in ../en. A player's explanation is the rules text itself
 * where the data has one; ../data-extra/descriptions-en.json holds the ones it
 * lacks, written for this project. The keys come from tr/, so both languages
 * always explain the same things. Run `pnpm --filter @dnd/srd-data build:en`
 * after changing any of the sources; a test compares the result with ../en.
 */

/** The collection a section's keys belong to, for the sections that have one. */
export const TEXT_SOURCE: Partial<Record<TextSection, SrdCollection>> = {
  skills: 'skills',
  classes: 'classes',
  subclasses: 'subclasses',
  species: 'species',
  lineages: 'subspecies',
  backgrounds: 'backgrounds',
  feats: 'feats',
  conditions: 'conditions',
  'damage-types': 'damage-types',
  'weapon-properties': 'weapon-properties',
  'weapon-masteries': 'weapon-mastery-properties',
  features: 'features',
  traits: 'traits',
  spells: 'spells',
  monsters: 'monsters',
  equipment: 'equipment',
  'magic-items': 'magic-items',
};

const written = lazyJson<Partial<Record<TextSection, Texts>>>('data-extra/descriptions-en.json');

/** Rules text as plain lines: no Markdown emphasis, indents or table borders. */
export function plainText(text: string): string {
  return text
    .replace(/_?\*+_?/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !/^[|\s:-]*-{3}[|\s:-]*$/.test(line))
    .map((line) => {
      if (!line.includes('|')) return line;
      const cells = line.split('|').map((cell) => cell.trim()).filter(Boolean);
      return cells.length === 2 ? cells.join(': ') : cells.join(' | ');
    })
    .join('\n');
}

function rulesText(section: TextSection, index: string): string | undefined {
  if (section === 'options') return findClassOption(index)?.description;
  if (section === 'wild-magic-surge') return wildMagicSurgeTable().find((row) => row.index === index)?.description;
  const collection = TEXT_SOURCE[section];
  const entry = collection && findSrd(collection, index);
  if (!entry) return undefined;
  // A magic item's text comes in paragraphs, below its type line and, in a variant, its rarity ("Rare (+2)").
  if (Array.isArray(entry.desc)) return entry.desc.slice(1).filter((line) => !/^[A-Z][A-Za-z ]+ \(\+\d\)$/.test(line)).join('\n');
  const lines = [entry.description, entry.higher_level].filter((part) => typeof part === 'string' && part !== '');
  return lines.length > 0 ? lines.join('\n') : undefined;
}

function sectionTexts(section: TextSection): Texts {
  return Object.fromEntries(
    Object.keys(ruleTexts(section, 'tr')).map((index) => {
      const text = written()[section]?.[index] ?? rulesText(section, index);
      if (!text) throw new Error(`No English text for ${section}: ${index}. Add it to data-extra/descriptions-en.json.`);
      return [index, plainText(text)];
    }),
  );
}

/** What each file in ../en holds, by file name. */
export function buildEnglishFiles(): Record<string, unknown> {
  return {
    ...Object.fromEntries(
      Object.entries(TEXT_FILES).map(([file, sections]) => [
        file,
        Object.fromEntries(sections.map((section) => [section, sectionTexts(section)])),
      ]),
    ),
    ...Object.fromEntries(OWN_FILE_SECTIONS.map((section) => [`${section}.json`, sectionTexts(section)])),
  };
}
