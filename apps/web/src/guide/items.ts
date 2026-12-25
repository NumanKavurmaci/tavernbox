import { itemIcon, magicIcon } from '../itemIcons.ts';
import type { IconName } from '../iconPaths.ts';
import type { MagicTraits } from '../model.ts';
import type { GuideItem } from './api.ts';
import { nameHas } from './spellNames.ts';

/** The kinds in the order of the page. Like the other terms of the rules they stay English. */
export const KINDS: readonly (readonly [string, string])[] = [
  ['weapon', 'Weapons'],
  ['armor', 'Armor'],
  ['ammunition', 'Ammunition'],
  ['potion', 'Potions'],
  ['scroll', 'Scrolls'],
  ['ring', 'Rings'],
  ['wand', 'Wands'],
  ['staff', 'Staffs'],
  ['rod', 'Rods'],
  ['wondrous', 'Wondrous Items'],
  ['gear', 'Adventuring Gear'],
  ['tool', 'Tools'],
  ['pack', 'Packs'],
];

export const RARITIES = ['common', 'uncommon', 'rare', 'very-rare', 'legendary', 'artifact'] as const;

export interface ItemFilter {
  text: string;
  kind: string;
  /** "plain", or the rarity of a magic item; "magic" is every rarity. */
  magic: string;
  engine: boolean;
}

export const readItemFilter = (search: URLSearchParams): ItemFilter => ({
  text: search.get('q') ?? '',
  kind: search.get('kind') ?? '',
  magic: search.get('magic') ?? '',
  engine: search.has('engine'),
});

export const writeItemFilter = ({ text, kind, magic, engine }: ItemFilter): Record<string, string> => ({
  ...(text && { q: text }),
  ...(kind && { kind }),
  ...(magic && { magic }),
  ...(engine && { engine: '1' }),
});

export const filterItems = (items: readonly GuideItem[], { text, kind, magic, engine }: ItemFilter): GuideItem[] =>
  items.filter(
    (item) =>
      nameHas(item.name, text) &&
      (!kind || item.kind === kind) &&
      (!magic || (magic === 'plain' ? !item.magic : item.magic && (magic === 'magic' || item.rarity === magic))) &&
      (!engine || item.supported),
  );

export function pictureOf({ index, kind, magic, slot = 'none', base }: GuideItem): IconName {
  if (kind === 'potion') return itemIcon('perfume');
  // A plain weapon or armor without a picture of its own looks like any other.
  const worn = magic ? slot : kind === 'weapon' || kind === 'armor' ? kind : null;
  return worn ? magicIcon(index, { made: base?.index, slot: worn } as MagicTraits) : itemIcon(index);
}
