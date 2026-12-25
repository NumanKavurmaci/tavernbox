import { useDeferredValue, useMemo } from 'react';
import { t } from '../i18n.ts';
import { rarityName, termName } from '../labels.ts';
import type { GuideItem } from './api.ts';
import { ItemArt } from './ItemArt.tsx';
import { KINDS, RARITIES, filterItems, readItemFilter, writeItemFilter, type ItemFilter } from './items.ts';
import { Pick, Toggle } from './Pick.tsx';
import { guideHref } from './route.ts';
import { armorClassText, priceText } from './words.ts';

/** What an item is told apart by in a list: a sword by its damage, armor by its AC, a ring by its rarity. */
const itemKind = ({ magic, rarity, weapon, armor, costGp }: GuideItem): string =>
  [magic && (rarity ? rarityName(rarity) : t('Büyülü')), weapon && `${weapon.damageDice}${weapon.bonus ? `+${weapon.bonus}` : ''} ${termName(weapon.damageType)}`, armor && armorClassText(armor), costGp !== undefined && priceText(costGp)].filter(Boolean).join(' · ');

export function ItemCard({ item }: { item: GuideItem }) {
  const marks = [item.attunement && 'Attunement', item.magic && !item.supported && t('GM anlatır')].filter(Boolean);
  return (
    <a className="guide-card" href={guideHref(['items', item.index])}>
      <ItemArt item={item} />
      <span className="guide-card-text">
        <strong>{item.name}</strong>
        <small>{itemKind(item)}</small>
        {marks.length > 0 && <small className="guide-card-marks">{marks.join(' · ')}</small>}
      </span>
    </a>
  );
}

export function ItemList({ items, search, filter: show }: { items: readonly GuideItem[]; search: URLSearchParams; filter: (href: string) => void }) {
  const filter = readItemFilter(search);
  const change = (next: Partial<ItemFilter>) => show(guideHref(['items'], writeItemFilter({ ...filter, ...next })));
  const query = useDeferredValue(search.toString());
  const found = useMemo(() => filterItems(items, readItemFilter(new URLSearchParams(query))), [items, query]);
  const filtered = Object.keys(writeItemFilter(filter)).length > 0;
  return (
    <>
      <h1>{t('Eşyalar')}</h1>
      <div className="guide-filters">
        <input type="search" value={filter.text} placeholder={t('Eşya adı')} aria-label={t('Eşya adı')} onChange={(event) => change({ text: event.target.value })} />
        <Pick label={t('Tür')} value={filter.kind} onChange={(kind) => change({ kind })} options={KINDS.filter(([kind]) => items.some((item) => item.kind === kind))} />
        <Pick
          label={t('Büyülü mü')}
          value={filter.magic}
          onChange={(magic) => change({ magic })}
          options={[['plain', t('Büyülü olmayanlar')], ['magic', t('Bütün büyülü eşyalar')], ...RARITIES.map((rarity) => [rarity, rarityName(rarity)] as const)]}
        />
        <Toggle label={t('Motorun hesapladıkları')} on={filter.engine} onChange={(engine) => change({ engine })} />
      </div>
      <p className="hint guide-count" aria-live="polite">
        {t('{n} eşya', { n: found.length })}
        {filtered && (
          <button type="button" className="ghost small" onClick={() => show(guideHref(['items']))}>
            {t('Süzgeçleri temizle')}
          </button>
        )}
      </p>
      {KINDS.map(([kind, title]) => {
        const cards = found.filter((item) => item.kind === kind);
        return (
          cards.length > 0 && (
            <section key={kind}>
              <h2>{title}</h2>
              <div className="guide-cards">
                {cards.map((item) => (
                  <ItemCard key={item.index} item={item} />
                ))}
              </div>
            </section>
          )
        );
      })}
    </>
  );
}
