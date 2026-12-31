import { useEffect, useState } from 'react';
import { useItemBook, type ItemBook } from './components/ItemInfo.tsx';
import { guideData, type GuideSpell } from './guide/api.ts';
import { priceText } from './guide/words.ts';
import { currentLanguage, t } from './i18n.ts';
import { termName } from './labels.ts';
import type { LackingSpell } from './model.ts';

/** The components of a spell as its card names them, and what a character lacks for one at a table that asks for them. */

type Materials = Readonly<Record<string, string>>;
let turkish: Promise<Materials> | undefined;
/** The rule data names the Material components in English only; the Turkish for them is here. */
const materialNames = (): Promise<Materials> => (turkish ??= import('./tr/materials.json').then((file) => file.default));

/** "V, S, M (a feather)". */
export async function componentsText({ index, components, material }: Pick<GuideSpell, 'index' | 'components' | 'material'>): Promise<string> {
  const named = material && currentLanguage() === 'tr' ? ((await materialNames())[index] ?? null) : material;
  return components.join(', ') + (named ? ` (${named})` : '');
}

/** The same for a spell known by its index; null until it is here, and without a server to ask. */
export function useComponents(spell: string | undefined): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let wanted = true;
    setText(null);
    if (spell === undefined) return;
    guideData()
      .then(({ spells }) => spells.find(({ index }) => index === spell))
      .then((found) => found && componentsText(found))
      .then((found) => wanted && setText(found ?? null), () => {});
    return () => {
      wanted = false;
    };
  }, [spell]);
  return text;
}

type Need = NonNullable<LackingSpell['needs']>[number];

/** "Diamond (300 GP)", "3 × Ruby Dust (500 GP each)". What is measured out names the whole worth in `gp`, so the price of one comes from the item. */
function needText({ kind, gp, count, item, total }: Need, book: ItemBook | null): string {
  if (kind === 'coins') return priceText(gp);
  if (!item) return kind === 'melee-weapon' ? t('bir yakın dövüş silahı') : kind === 'weapon' ? t('bir silah') : termName(kind);
  const known = book?.get(item);
  // The size at the end of "diamond-300" is its price, which is said anyway.
  const name = known?.name ?? termName(item.replace(/-\d+$/, ''));
  const price = known?.costGp ?? (count === 1 || !total ? gp : undefined);
  const said = price === undefined || / GP\b/.test(name) ? '' : ` (${count > 1 ? t('tanesi {price}', { price: priceText(price) }) : priceText(price)})`;
  return `${count > 1 ? `${count} × ` : ''}${name}${said}`;
}

/** Why a spell cannot be cast for want of its components: the same words in a fight, on the sheet and beside the message box. */
export function lackingText({ code, needs = [], stowed }: Pick<LackingSpell, 'code' | 'needs' | 'stowed'>, book: ItemBook | null): string {
  if (code === 'no-focus') return t('Büyü odağı ya da Component Pouch gerekir, üzerinde ikisi de yok.');
  if (code === 'no-hand' && stowed) return t('Odağın elinde olmalı. Bu tur zaten bir eşya aldın ya da bıraktın, onu artık çıkaramazsın.');
  if (code === 'no-hand') return t('Boş bir el gerekir, iki elin de dolu.');
  return t('Eksik malzeme: {items}.', { items: needs.map((need) => needText(need, book)).join(', ') });
}

/** Words for what is lacking, with the names of the items once they are here. */
export function useLackingText(lacking: readonly LackingSpell[] | undefined): (spell: LackingSpell) => string {
  const book = useItemBook(lacking?.some(({ needs }) => needs?.some(({ item }) => item)) ?? false);
  return (spell) => lackingText(spell, book);
}
