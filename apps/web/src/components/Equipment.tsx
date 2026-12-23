import { useState, type ReactNode } from 'react';
import { consumableIcon } from '../battle/actionIcons.ts';
import { useMoveText } from '../battle/useMoveText.ts';
import { t, tx } from '../i18n.ts';
import { itemIcon, magicIcon } from '../itemIcons.ts';
import { termName } from '../labels.ts';
import { usePrice } from '../casting.ts';
import type { IconName } from '../iconPaths.ts';
import type { EquipmentItem, ItemChange, MagicTraits, PartyMember, PlayerCommand, PowerOption } from '../model.ts';
import { Icon } from './Icon.tsx';
import { ItemInfo, useItemBook, worthOf, type ItemBook } from './ItemInfo.tsx';

const count = (item: EquipmentItem) => (item.count > 1 ? `${item.count} × ` : '');

/** Using something outside a fight: who a potion can go to, and what to do once that is known. */
export interface ItemUse {
  drinkers: readonly PartyMember[];
  onUse: (use: Pick<Extract<PlayerCommand, { type: 'item' }>, 'item' | 'targetId' | 'power'>) => void;
  /** The GM is telling something: what an item does may be theirs to tell, so it waits. */
  busy: boolean;
}

/** Putting things on and binding to magic ones, for the character's own player. */
export interface ItemCare {
  onEquip: (change: ItemChange) => void;
  onAttune: (change: ItemChange) => void;
  /** At this table a new bond forms over the next Short Rest. */
  bondWaits: boolean;
}

/** One kind of thing; its name opens what it is good for. What can be done with it stands beside it, or else what it is worth. */
function ItemRow(props: { item: EquipmentItem; icon: IconName; book: ItemBook | null; note?: string | null; action?: ReactNode; children?: ReactNode }) {
  const { item, icon, book, note, action, children } = props;
  const [open, setOpen] = useState(false);
  return (
    <li className="item-row">
      <Icon name={icon} />
      <button
        type="button"
        className="item-name"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>
          {count(item)}
          {item.name}
        </span>
        {note && <small className="item-note">{note}</small>}
      </button>
      {action ?? <small className="coins">{worthOf(item, book)}</small>}
      {open && <ItemInfo item={item} book={book} worth={Boolean(action)} />}
      {children}
    </li>
  );
}

/**
 * What the character carries, with the armor they can put on or take off, the potions they can
 * drink and the magic items they can bind to. The Armor Class of each piece, what can be used and
 * what an item gives come from the server.
 */
export function Equipment(props: { member: PartyMember; inCombat: boolean; itemCare?: ItemCare; itemUse?: ItemUse }) {
  const { member, inCombat, itemCare, itemUse } = props;
  const { equipment } = member;
  const book = useItemBook(true);
  if (!equipment) return null;
  const magic = equipment.items.filter(isMagic);
  const wearable = equipment.items.filter((item) => item.wear && !item.magic);
  const usable = equipment.items.filter((item) => item.use);
  const rest = equipment.items.filter((item) => !item.wear && !item.use && !item.magic);
  return (
    <>
      <h3 className="inventory-title">{tx('Envanter {gp}', { gp: <small className="coins">{equipment.gp} GP</small> })}</h3>
      {wearable.length > 0 && (
        <>
          <h4 className="magic-title">{t('Zırh ve kalkan')}</h4>
          <ul className="skills">
            {wearable.map((item) => (
              <ItemRow
                key={item.key}
                item={item}
                icon={itemIcon(item.index)}
                book={book}
                note={item.worn ? t('Üzerinde') : t('Kuşanınca AC {armorClass}', { armorClass: item.armorClass })}
                action={
                  itemCare && !inCombat ? (
                    <button type="button" className="ghost small" onClick={() => itemCare.onEquip({ item: item.key, on: !item.worn })}>
                      {item.worn ? t('Çıkar') : t('Kuşan')}
                    </button>
                  ) : null
                }
              />
            ))}
          </ul>
        </>
      )}
      {magic.length > 0 && <MagicItems items={magic} attunement={equipment.attunement} powers={member.itemPowers ?? []} {...(itemCare && !inCombat ? { itemCare } : {})} {...(itemUse ? { itemUse } : {})} />}
      {itemCare && inCombat && (wearable.length > 0 || magic.some((item) => canWear(item) || item.magic.attunement)) && (
        <p className="hint">{magic.length > 0 ? t('Zırh, kalkan ve magic item’lar savaş bitince değişir.') : t('Zırh ve kalkan savaş bitince değişir.')}</p>
      )}
      {usable.length > 0 && (
        <>
          <h4 className="magic-title">{t('Kullanılabilenler')}</h4>
          <ul className="skills">
            {usable.map((item) => (
              <Consumable key={item.key} item={item} owner={member} book={book} {...(itemUse ? { itemUse } : {})} />
            ))}
          </ul>
        </>
      )}
      {rest.length > 0 && (
        <>
          <h4 className="magic-title">{t('Çantadakiler')}</h4>
          <ul className="skills">
            {rest.map((item) => (
              <ItemRow key={item.key} item={item} icon={itemIcon(item.index)} book={book} />
            ))}
          </ul>
          <p className="hint">{t('Satarken genelde fiyatının yarısını alırsın (1 GP = 10 SP). Bir eşyayı kullanmak için ne yaptığını hikâyeye yaz.')}</p>
        </>
      )}
      {equipment.items.length === 0 && <p className="empty">{t('Henüz eşyan yok.')}</p>}
    </>
  );
}

type MagicItem = EquipmentItem & { magic: MagicTraits };
/** Potions and scrolls have their own place in the list. */
const isMagic = (item: EquipmentItem): item is MagicItem => item.magic !== null && !item.use;
const canWear = ({ wear, magic }: MagicItem): boolean => wear !== null || magic.worn === true;

/** Magic items on a line each that opens; how many bonds are taken stands above them. */
function MagicItems(props: { items: readonly MagicItem[]; attunement: { taken: number; limit: number }; powers: readonly PowerOption[]; itemCare?: ItemCare; itemUse?: ItemUse }) {
  const { items, attunement, powers, itemCare, itemUse } = props;
  const [open, setOpen] = useState<string | null>(null);
  const bonds = items.some(({ magic }) => magic.attunement);
  return (
    <>
      <h4 className="magic-title" lang="en">
        Magic items
        {bonds && (
          <small>
            Attunement {attunement.taken}/{attunement.limit}
          </small>
        )}
      </h4>
      <ul className="spell-list">
        {items.map((item) => (
          <li key={item.key} className={open === item.key ? 'spell-open' : undefined}>
            <button type="button" className="spell-head" aria-expanded={open === item.key} onClick={() => setOpen(open === item.key ? null : item.key)}>
              <Icon name={magicIcon(item.index, item.magic)} />
              <span className="magic-name">
                {count(item)}
                {item.name}
              </span>
              <small>{[standing(item), item.charges && `${item.charges.left}/${item.charges.max}`, item.stored && `${item.stored.max - item.stored.room}/${item.stored.max}`].filter(Boolean).join(' · ')}</small>
            </button>
            {open === item.key && <MagicBody item={item} full={attunement.taken >= attunement.limit} powers={powers.filter((power) => power.item === item.key)} {...(itemCare ? { itemCare } : {})} {...(itemUse ? { itemUse } : {})} />}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Where the item stands with the character, in a word or two. */
function standing({ worn, magic }: MagicItem): string | null {
  if (magic.attunement === 'open') return t('Attunement ister');
  if (magic.attunement === 'forming') return t('Attunement bekliyor');
  if (worn) return t('Üzerinde');
  return magic.attunement === 'attuned' ? 'Attuned' : null;
}

function MagicBody(props: { item: MagicItem; full: boolean; powers: readonly PowerOption[]; itemCare?: ItemCare; itemUse?: ItemUse }) {
  const { item, full, powers, itemCare, itemUse } = props;
  const { key, magic, worn, stored } = item;
  const text = useMoveText({ table: 'item', key: item.index });
  const bond = magic.attunement;
  const bound = bond === 'attuned' || bond === 'forming';
  const crowded = item.inTheWay.length > 0;
  const wearable = canWear(item) && !crowded;
  const bindable = bound || (bond === 'open' && !full);
  const kind = [magic.rarity && termName(magic.rarity), magic.slot !== 'none' && termName(magic.slot)].filter(Boolean).join(' · ');
  return (
    <div className="spell-body">
      {kind && <small lang="en">{kind}</small>}
      {item.note && <p>{item.note}</p>}
      {text ? <p className="magic-text">{text}</p> : magic.summary.length > 0 && <p lang="en">{magic.summary.join(' · ')}</p>}
      {(magic.narrative || magic.summary.length === 0) && <p>{t('Etkisini oyunda GM anlatır.')}</p>}
      {stored && <p>{stored.spells.length > 0 ? tx('İçinde: {spells}', { spells: <span lang="en">{stored.spells.map(({ name, level }) => `${name} (Lv ${level})`).join(', ')}</span> }) : t('İçinde bekleyen büyü yok.')}</p>}
      {item.wear && !worn && <p>{t('Kuşanınca AC {armorClass}', { armorClass: item.armorClass })}</p>}
      {itemCare && crowded && (
        <p>
          {item.inTheWay.length > 1
            ? t('Önce şunlardan birini çıkar: {names}', { names: item.inTheWay.join(', ') })
            : t('Önce şunu çıkar: {names}', { names: item.inTheWay.join(', ') })}
        </p>
      )}
      {bond === 'forming' && <p>{t('Bağ, bir sonraki Short Rest’te kurulur.')}</p>}
      {bond === 'barred' && <p>{t('Bu eşya senin class’ına bağlanmaz.')}</p>}
      {bond === 'open' && full && <p>{t('Attunement’ların dolu. Önce birini bitir.')}</p>}
      {itemUse && powers.length > 0 && (
        <div className="magic-actions">
          {powers.map((power) => (
            <button key={power.power} type="button" className="small" disabled={itemUse.busy} onClick={() => itemUse.onUse({ item: key, power: power.power })}>
              {powers.length > 1 ? <span lang="en">{power.name.replace(`${item.name}: `, '')}</span> : t('Kullan')}
              {usePrice(power) && <small>{usePrice(power)}</small>}
            </button>
          ))}
        </div>
      )}
      {itemCare && (wearable || bindable) && (
        <div className="magic-actions">
          {wearable && (
            <button type="button" className="ghost small" onClick={() => itemCare.onEquip({ item: key, on: !worn })}>
              {worn ? t('Çıkar') : t('Kuşan')}
            </button>
          )}
          {bindable && (
            <button type="button" className="ghost small" onClick={() => itemCare.onAttune({ item: key, on: !bound })}>
              {bound ? t('Attunement’ı bitir') : t('Attunement kur')}
            </button>
          )}
          {bindable && !bound && itemCare.bondWaits && <small>{t('Short Rest’te tamamlanır')}</small>}
        </div>
      )}
    </div>
  );
}

/** One kind of potion or the like. With friends around, a potion asks who drinks it. */
function Consumable({ item, owner, itemUse, book }: { item: EquipmentItem; owner: PartyMember; itemUse?: ItemUse; book: ItemBook | null }) {
  const [asking, setAsking] = useState(false);
  const drinkers = item.use === 'drink' ? (itemUse?.drinkers ?? []) : [];
  const asks = drinkers.length > 1;
  const helps = (id: string) => item.drinkers?.includes(id) ?? true;
  const pointless = item.drinkers?.length === 0;
  const open = asks && asking && !pointless;
  const use = (targetId?: string) => {
    setAsking(false);
    itemUse?.onUse({ item: item.index, ...(targetId ? { targetId } : {}) });
  };
  return (
    <ItemRow
      item={item}
      icon={consumableIcon(item.index)}
      book={book}
      note={itemUse && pointless ? t('Şu an kimsenin işine yaramaz') : null}
      action={
        itemUse ? (
          <button type="button" className="ghost small" disabled={pointless} {...(asks ? { 'aria-expanded': open } : {})} onClick={() => (asks ? setAsking(!asking) : use())}>
            {open ? t('Vazgeç') : t('Kullan')}
          </button>
        ) : null
      }
    >
      {open && (
        <div className="consumable-who" role="group" aria-label={t('Kim içsin?')}>
          <small>{t('Kim içsin?')}</small>
          {drinkers.map((drinker) => (
            <button key={drinker.id} type="button" className="ghost small" disabled={!helps(drinker.id)} onClick={() => use(drinker.id)}>
              {drinker.id === owner.id ? t('Kendim') : drinker.name}
              <small>
                {' '}
                {drinker.hp.current}/{drinker.hp.max} HP
              </small>
            </button>
          ))}
        </div>
      )}
    </ItemRow>
  );
}
