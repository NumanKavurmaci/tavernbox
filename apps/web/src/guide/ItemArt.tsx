import { Icon } from '../components/Icon.tsx';
import type { GuideItem } from './api.ts';
import { iconPath } from './art.ts';
import { EntryIcon } from './EntryIcon.tsx';
import { pictureOf } from './items.ts';

/** The picture of an item; a magic one shines in the colour of its rarity. */
export function ItemArt({ item, className = '' }: { item: GuideItem; className?: string }) {
  const own = iconPath('items', item.index);
  return (
    <span className={`spell-art ${className}`} data-rarity={item.magic ? (item.rarity ?? 'varies') : undefined}>
      {own ? <EntryIcon path={own} /> : <Icon name={pictureOf(item)} />}
    </span>
  );
}
