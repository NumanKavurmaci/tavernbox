import { readJson } from './json.ts';
import type { SrdEntry } from './raw.ts';

/**
 * Magic items the rule data writes as one entry although they are several
 * items: a Ring of Resistance is one ring for each type of damage. Every kind
 * becomes an entry of its own, the way the data itself does it for Weapon +1,
 * +2 and +3: the family lists its `variants`, and only those are items.
 */

type Kinds = Record<string, Record<string, string | number>>;

/** One family as ../data-extra/magic-item-variants.json writes it; `{field}` in a text is that field of the kind. */
interface Family {
  name: string;
  text: string[];
  /** The kinds by the end of their index, or the name of a list that several families share. */
  kinds: string | Kinds;
  /** The rarity of each kind, where they differ from the family's. */
  rarity?: Record<string, string>;
}

const fill = (text: string, fields: Kinds[string]): string => text.replace(/\{(\w+)\}/g, (_, field: string) => String(fields[field])).trim();

function variantsOf(family: SrdEntry, { name, text, kinds, rarity }: Family, shared: Record<string, Kinds>): SrdEntry[] {
  const { url: _url, ...rest } = family;
  return Object.entries(typeof kinds === 'string' ? shared[kinds]! : kinds).map(([kind, fields]) => ({
    ...rest,
    index: `${family.index}-${kind}`,
    name: fill(name, fields),
    variants: [],
    variant: true,
    rarity: rarity ? { name: rarity[kind] } : family.rarity,
    // The type line of the family says where the item sits and what it is made from.
    desc: [(family.desc as string[])[0]!, ...text.map((line) => fill(line, fields))],
  }));
}

/** The magic items of the rule data, each family followed by its kinds. */
export function withVariants(items: SrdEntry[]): SrdEntry[] {
  const { kinds, families } = readJson<{ kinds: Record<string, Kinds>; families: Record<string, Family> }>('data-extra/magic-item-variants.json');
  return items.flatMap((item) => {
    const family = families[item.index];
    if (!family) return [item];
    const variants = variantsOf(item, family, kinds);
    return [{ ...item, variants: variants.map(({ index, name }) => ({ index, name })) }, ...variants];
  });
}
