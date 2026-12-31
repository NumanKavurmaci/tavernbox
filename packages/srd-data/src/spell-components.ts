import { COMPONENT_ITEMS } from '@dnd/rules-engine';
import { lazyJson } from './json.ts';
import { DEFAULT_LANGUAGE, type Language } from './language.ts';

/**
 * The Material components a table with the spell components rule buys and
 * carries: gems, dusts, incense and the things a spell is cast with. The
 * rulebook has no list of them, so they are an extra to its equipment. The
 * rules engine says which there are and what each is worth (COMPONENT_ITEMS);
 * ../data-extra/spell-components.json has their names, texts and weights.
 */
interface ComponentText {
  index: string;
  name: string;
  nameTr: string;
  /** In pounds. */
  weight: number;
  description: string;
}

/** The equipment category all of them are in, and nothing else. */
export const SPELL_COMPONENTS = 'spell-components';

const texts = lazyJson<ComponentText[]>('data-extra/spell-components.json');

/** The components in the shape of the entries of the SRD's equipment file. */
export const componentEntries = () =>
  texts().map(({ index, name, weight, description }) => {
    const def = COMPONENT_ITEMS[index];
    if (!def) throw new Error(`data-extra/spell-components.json: the rules engine has no component "${index}"`);
    return { index, name, equipment_categories: [{ index: SPELL_COMPONENTS, name: 'Spell Components' }], cost: { quantity: def.gp, unit: 'gp' }, weight, description };
  });

/** What a component is called in a language; undefined for any other item, whose name is English everywhere. */
export function componentName(index: string, language: Language = DEFAULT_LANGUAGE): string | undefined {
  const entry = texts().find((text) => text.index === index);
  return language === 'tr' ? entry?.nameTr : entry?.name;
}
