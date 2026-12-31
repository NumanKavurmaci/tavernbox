import { useEffect, useState } from 'react';
import { useMoveText } from '../battle/useMoveText.ts';
import { guideData, type GuideItem } from '../guide/api.ts';
import { guideHref } from '../guide/route.ts';
import { armorClassText, priceText } from '../guide/words.ts';
import { t } from '../i18n.ts';
import { termName } from '../labels.ts';
import type { EquipmentItem } from '../model.ts';

export type ItemBook = ReadonlyMap<string, GuideItem>;

/** What the guide knows of every item, asked for once somebody looks into a bag; null until then, and without a server. */
export function useItemBook(wanted: boolean): ItemBook | null {
  const [book, setBook] = useState<ItemBook | null>(null);
  useEffect(() => {
    if (!wanted || book) return;
    let here = true;
    guideData().then(
      ({ items }) => here && setBook(new Map(items.map((item) => [item.index, item]))),
      // The names and the texts are there without it.
      () => {},
    );
    return () => {
      here = false;
    };
  }, [wanted, book]);
  return book;
}

/** What is needed of a thing to tell about it. */
type Known = Pick<EquipmentItem, 'index' | 'note' | 'gp' | 'count' | 'casting'>;

/** What one of them is worth: the story's own things say so themselves, the rest have a price in the rules. */
export function worthOf({ index, gp, count }: Known, book: ItemBook | null): string | null {
  const known = book?.get(index);
  const worth = gp ?? known?.costGp;
  if (worth === undefined) return null;
  // Ammunition is priced by the bundle, not by the shot.
  if (gp === null && known?.kind === 'ammunition') return t('paketi {price}', { price: priceText(worth) });
  return count > 1 ? t('tanesi {price}', { price: priceText(worth) }) : priceText(worth);
}

const weaponText = ({ damageDice, damageType, versatileDice, range, properties }: NonNullable<GuideItem['weapon']>): string =>
  [
    `${damageDice} ${termName(damageType)}${versatileDice ? ` (${t('iki elle {dice}', { dice: versatileDice })})` : ''}`,
    range && `${range.normal}/${range.long} ft`,
    ...properties.map(termName),
  ]
    .filter(Boolean)
    .join(' · ');

const spellNames = (spells: readonly string[]) => spells.map(termName).join(', ');

/** The spells a thing is a Material component of, and those of them its bearer knows. */
export function ComponentOf({ casting }: Pick<Known, 'casting'>) {
  const { spells, own } = casting ?? {};
  if (!spells) return null;
  return (
    <p>
      {t('Şu büyülerin malzemesi: {spells}.', { spells: spellNames(spells) })}
      {own && own.length < spells.length && ` ${t('Karakterin bildikleri: {spells}.', { spells: spellNames(own) })}`}
    </p>
  );
}

/** What an item is good for, with its numbers. `worth`: say here what it costs, where the row does not. */
export function ItemInfo({ item, book, worth = false }: { item: Known; book: ItemBook | null; worth?: boolean }) {
  const text = useMoveText({ table: 'item', key: item.index });
  const known = book?.get(item.index);
  const price = worth ? worthOf(item, book) : null;
  // The English text of a pack lists what is in it, the Turkish one does not.
  const listed = known?.contents?.every(({ name }) => text?.includes(name));
  return (
    <div className="spell-body item-body">
      {item.note && <p>{item.note}</p>}
      {text && <p className="magic-text">{text}</p>}
      <ComponentOf casting={item.casting} />
      {known?.weapon && <p lang="en">{weaponText(known.weapon)}</p>}
      {known?.armor && <p lang="en">{armorClassText(known.armor)}</p>}
      {known?.contents && !listed && <p>{t('İçinde: {items}', { items: known.contents.map(({ name, count }) => (count > 1 ? `${count} × ${name}` : name)).join(', ') })}</p>}
      {(price || known) && (
        <small>
          {price && t('Fiyatı: {price}', { price })}
          {price && known && ' · '}
          {known && (
            <a href={guideHref(['items', item.index])} target="_blank" rel="noreferrer">
              {t('Rehberde aç')}
            </a>
          )}
        </small>
      )}
    </div>
  );
}
