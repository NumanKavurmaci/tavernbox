import { coinsText } from '@dnd/shared';
import { useState, type ReactNode } from 'react';
import { consumableIcon, weaponIcon } from '../battle/actionIcons.ts';
import { useMoveText } from '../battle/useMoveText.ts';
import { locale, t, tx } from '../i18n.ts';
import { itemIcon, magicIcon } from '../itemIcons.ts';
import { rarityName, signed, slotName } from '../labels.ts';
import { priceOfUse } from '../casting.ts';
import type { IconName } from '../iconPaths.ts';
import type { EquipmentItem, ItemChange, MagicTraits, PartyMember, PlayerCommand, PowerOption } from '../model.ts';
import { Deal, type Trade } from './Deal.tsx';
import { Give, GiveGold, GivingTo, type Giving } from './Give.tsx';
import { Icon } from './Icon.tsx';
import { ComponentOf, ItemInfo, useItemBook, worthOf, type ItemBook } from './ItemInfo.tsx';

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
  /** A Wizard copies a Spell Scroll into the spellbook. Missing in a fight. */
  onCopy?: (item: string) => void;
  /** At this table a new bond forms over the next Short Rest. */
  bondWaits: boolean;
}

/** One kind of thing; its name opens what it is good for. What can be done with it stands beside it, or else what it is worth. */
function ItemRow(props: { item: EquipmentItem; icon: IconName; book: ItemBook | null; note?: string | null; action?: ReactNode; trade?: Trade | undefined; children?: ReactNode }) {
  const { item, icon, book, note, action, trade, children } = props;
  const [open, setOpen] = useState(false);
  const sale = saleOf(item, trade);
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
        {item.casting?.focus && <small className="item-note item-focus">{t('Büyü odağı')}</small>}
      </button>
      {action}
      {sale ?? (action ? null : <small className="coins">{worthOf(item, book)}</small>)}
      {open && <ItemInfo item={item} book={book} worth={Boolean(action || sale)} />}
      {open && <Give item={item} />}
      {children}
    </li>
  );
}

/** The way to sell a thing, where the seller wants it. */
/** The game keeps a Wizard's prepared spells whatever the bag holds; the story does not. */
const SPELLBOOK_GOES = t('Bu bir büyü kitabı. Bir Wizard isen bütün büyülerin onun içinde yazılı: satarsan hikâyede hepsi satıcıda kalır ve geri almak GM’e bağlı olur.');

function saleOf(item: EquipmentItem, trade: Trade | undefined): ReactNode {
  const price = trade?.offers[item.key];
  // One that is worn stays; the rest of its kind can go.
  return trade && price !== undefined ? <Deal kind="sell" name={item.name} price={price} most={item.worn ? item.count - 1 : item.count} {...(item.index === 'spellbook' ? { warning: SPELLBOOK_GOES } : {})} onDeal={(count) => trade.onSell(item.key, count)} /> : null;
}

/**
 * All of a character's things in two parts. Equipment: the armor and Shield they wear, the weapons
 * they carry, which are all at hand as in the rulebook, and the magic items they wear or are bound
 * to. Inventory: what is in the bag. The Armor Class of each piece, what can be used and what an
 * item gives come from the server.
 */
export function Equipment(props: { member: PartyMember; inCombat: boolean; itemCare?: ItemCare; itemUse?: ItemUse; trade?: Trade; giving?: Giving }) {
  const { member, inCombat, itemCare, itemUse, trade, giving } = props;
  const { equipment } = member;
  const book = useItemBook(true);
  if (!equipment) return null;
  const { items } = equipment;
  const care = itemCare && !inCombat ? itemCare : undefined;
  const attacks = new Map(member.attacks.map((attack) => [attack.weapon ?? attack.name, attack]));
  const magic = items.filter(isMagic);
  const isHeld = (item: MagicItem) => item.worn || attacks.has(item.key) || item.magic.attunement === 'attuned' || item.magic.attunement === 'forming';
  const [held, packed] = [magic.filter(isHeld), magic.filter((item) => !isHeld(item))];
  const plain = items.filter((item) => !item.magic && !item.use);
  const armor = plain.filter((item) => item.wear);
  const weapons = plain.filter((item) => !item.wear && attacks.has(item.key));
  const usable = items.filter((item) => item.use);
  const rest = plain.filter((item) => !item.wear && !attacks.has(item.key));
  /** What a cursed armor or Shield takes the place of until the curse is broken. */
  const stuck = new Set(items.filter(isStuck).map(({ wear }) => wear));
  const wears = (kind: 'armor' | 'shield') => items.some((item) => item.worn && item.wear === kind);
  const magicItems = (list: readonly MagicItem[], bonds: boolean) =>
    list.length > 0 && (
      <MagicItems
        items={list}
        attunement={equipment.attunement}
        bonds={bonds}
        attacks={attacks}
        powers={member.itemPowers ?? []}
        trade={trade}
        {...(care ? { itemCare: care } : {})}
        {...(itemUse ? { itemUse } : {})}
      />
    );
  const armorRow = (item: EquipmentItem) => (
    <ItemRow
      key={item.key}
      item={item}
      icon={itemIcon(item.index)}
      book={book}
      note={item.worn ? t('Üzerinde') : t('Kuşanınca Zırh Sınıfı {armorClass}', { armorClass: item.armorClass })}
      trade={trade}
      action={
        care && (item.worn || !stuck.has(item.wear)) ? (
          <button type="button" className="ghost small" onClick={() => care.onEquip({ item: item.key, on: !item.worn })}>
            {item.worn ? t('Çıkar') : t('Kuşan')}
          </button>
        ) : null
      }
    />
  );
  const spare = armor.filter((item) => !item.worn);
  return (
    <GivingTo.Provider value={giving ?? null}>
      <section className="gear">
        <h3>
          {t('Üzerindekiler')} <small className="coins">{t('Zırh Sınıfı')} {member.armorClass}</small>
        </h3>
        <h4 className="magic-title">{t('Zırh')}</h4>
        <ul className="skills">
          {armor.filter((item) => item.worn).map(armorRow)}
          {!wears('armor') && <Nothing icon="shoulder-armor" text={t('Zırh giymiyor')} />}
          {!wears('shield') && <Nothing icon="round-shield" text={t('Shield taşımıyor')} />}
        </ul>
        {itemCare && inCombat && <p className="hint">{t('Zırh, Shield ve takılan eşyalar savaş bitince değişir.')}</p>}
        {weapons.length > 0 && (
          <>
            <h4 className="magic-title">
              {t('Silahlar')}
              <small>{t('hepsi elinin altında')}</small>
            </h4>
            <ul className="skills">
              {weapons.map((item) => (
                <ItemRow key={item.key} item={item} icon={weaponIcon(item.index)} book={book} note={attackText(attacks.get(item.key))} trade={trade} />
              ))}
            </ul>
          </>
        )}
        {magicItems(held, true)}
      </section>
      <section className="gear">
        <h3>
          {t('Çanta')}{' '}
          <small className="coins">
            <Load load={equipment.load} /> {coinsText(equipment.gp)}
          </small>
        </h3>
        <GiveGold purse={equipment.gp} />
        {spare.length > 0 && (
          <>
            <h4 className="magic-title">{t('Zırh')}</h4>
            <ul className="skills">{spare.map(armorRow)}</ul>
          </>
        )}
        {magicItems(packed, held.length === 0)}
        {usable.length > 0 && (
          <>
            <h4 className="magic-title">{t('Kullanılabilenler')}</h4>
            <ul className="skills">
              {usable.map((item) => (
                <Consumable key={item.key} item={item} owner={member} book={book} trade={trade} {...(itemUse ? { itemUse } : {})} />
              ))}
            </ul>
          </>
        )}
        {rest.length > 0 && (
          <>
            <h4 className="magic-title">{t('Diğer')}</h4>
            <ul className="skills">
              {rest.map((item) => (
                <ItemRow key={item.key} item={item} icon={itemIcon(item.index)} book={book} trade={trade} />
              ))}
            </ul>
          </>
        )}
        {spare.length + packed.length + usable.length + rest.length === 0 && <p className="empty">{t('Çantada bir şey yok.')}</p>}
        {itemCare && !trade && rest.length > 0 && <p className="hint">{t('Satmak için hikâyede bir satıcı bul: orada her eşyanın yanında “Sat” çıkar. Bir eşyayı kullanmak için ne yaptığını hikâyeye yaz.')}</p>}
        {giving && giving.friends.length > 0 && spare.length + packed.length + usable.length + rest.length > 0 && <p className="hint">{t('Bir eşyayı arkadaşına vermek için adına bas, sonra “Ver”i seç.')}</p>}
      </section>
    </GivingTo.Provider>
  );
}

/** What a character carries of what it can carry, where the table counts that. */
export function Load({ load }: { load: NonNullable<PartyMember['equipment']>['load'] }) {
  if (!load) return null;
  return (
    <span className={load.carried > load.capacity ? 'load load-over' : 'load'} title={t('Taşınan ağırlık')}>
      {load.carried.toLocaleString(locale())} / {load.capacity} lb
    </span>
  );
}

/** A place where nothing is worn. */
function Nothing({ icon, text }: { icon: IconName; text: string }) {
  return (
    <li className="item-row gear-empty">
      <Icon name={icon} />
      <span>{text}</span>
    </li>
  );
}

type Attack = PartyMember['attacks'][number];
const attackText = (attack: Attack | undefined): string | null => (attack ? `${signed(attack.attackBonus)} · ${attack.damage} ${attack.damageType}` : null);

type MagicItem = EquipmentItem & { magic: MagicTraits };
/** Potions and scrolls have their own place in the list. */
const isMagic = (item: EquipmentItem): item is MagicItem => item.magic !== null && !item.use;
/** Worn and cursed: it does not come off. */
const isStuck = (item: EquipmentItem): boolean => item.worn && item.wear !== null && item.magic?.cursed === true;
const canWear = ({ wear, magic }: MagicItem): boolean => wear !== null || magic.worn === true;

const ATTUNEMENT = t('Attunement, eşyayla kurduğun bağdır: Kısa Dinlenmede kurulur, eşyanın büyüsü ancak ondan sonra işler. Aynı anda en çok üç eşyayla bağ kurarsın; bazı özellikler bu sınırı artırır.');

/** Magic items on a line each that opens; how many bonds are taken stands above them. */
function MagicItems(props: { items: readonly MagicItem[]; attunement: { taken: number; limit: number }; /** Say here how many bonds are taken. */ bonds: boolean; attacks: ReadonlyMap<string, Attack>; trade: Trade | undefined; powers: readonly PowerOption[]; itemCare?: ItemCare; itemUse?: ItemUse }) {
  const { items, attunement, attacks, trade, powers, itemCare, itemUse } = props;
  const [open, setOpen] = useState<string | null>(null);
  const bonds = props.bonds && items.some(({ magic }) => magic.attunement);
  return (
    <>
      <h4 className="magic-title">
        {t('Büyülü eşyalar')}
        {bonds && (
          <small title={ATTUNEMENT}>
            {t('Attunement {taken}/{limit}', { taken: attunement.taken, limit: attunement.limit })}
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
              <small>{[standing(item), item.casting?.focus && t('Büyü odağı'), item.charges && t('{left}/{max} yük', { left: item.charges.left, max: item.charges.max }), item.stored && `${item.stored.max - item.stored.room}/${item.stored.max}`].filter(Boolean).join(' · ')}</small>
            </button>
            {open === item.key && <MagicBody item={item} attack={attacks.get(item.key)} trade={trade} full={attunement.taken >= attunement.limit} powers={powers.filter((power) => power.item === item.key)} {...(itemCare ? { itemCare } : {})} {...(itemUse ? { itemUse } : {})} />}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Where the item stands with the character, in a word or two. */
function standing({ worn, magic }: MagicItem): string | null {
  if (magic.cursed) return t('Lanetli');
  if (magic.attunement === 'open') return t('Attunement ister');
  if (magic.attunement === 'forming') return t('Attunement bekliyor');
  if (worn) return t('Üzerinde');
  return magic.attunement === 'attuned' ? 'Attuned' : null;
}

/** What a Spell Scroll holds, who reads it, and for a Wizard what copying it into the spellbook takes. */
function ScrollFacts({ scroll, onCopy }: { scroll: NonNullable<MagicTraits['scroll']>; onCopy?: () => void }) {
  const { level, dc, attack, reads, check, copy } = scroll;
  const bars = {
    known: t('Bu büyü zaten büyü kitabında.'),
    level: t('Bu seviyeden Büyü Hanen olunca kitabına kopyalayabilirsin.'),
    gold: t('Kopyalamak için yeterli altının yok.'),
  };
  return (
    <>
      <p>
        {level === 0 ? t('Bazbüyü') : t('{level}. seviye', { level })} · {t('Kurtulma Zorluğu {dc}, isabet +{attack}', { dc, attack })}
      </p>
      <p>
        {!reads
          ? t('Bu büyü sınıfının büyü listesinde yok: okuyamazsın.')
          : check !== undefined
            ? t('Okuyabilirsin, ama büyü atabildiğin seviyenin üstünde: önce Zorluk {dc} bir büyü yeteneği zarı atılır, tutmazsa scroll boşa gider.', { dc: check })
            : t('Okuyabilirsin: büyü, Büyüler sekmesinde bu eşyanın altında durur. Okununca scroll toza dönüşür, Material bileşen istemez.')}
      </p>
      {copy && (
        <p>
          {t('Büyü kitabına kopyalama: {hours} saat, {gp} GP ve Zorluk {dc} Intelligence (Arcana) zarı. Zar tutsa da tutmasa da scroll toza dönüşür, altın ve zaman harcanır.', copy)}
          {copy.bar && ` ${bars[copy.bar]}`}
        </p>
      )}
      {copy && !copy.bar && onCopy && (
        <div className="magic-actions">
          <button type="button" className="small" onClick={onCopy}>
            {t('Kitaba kopyala')}
          </button>
        </div>
      )}
    </>
  );
}

function MagicBody(props: { item: MagicItem; attack: Attack | undefined; trade: Trade | undefined; full: boolean; powers: readonly PowerOption[]; itemCare?: ItemCare; itemUse?: ItemUse }) {
  const { item, attack, trade, full, powers, itemCare, itemUse } = props;
  const { key, magic, worn, stored } = item;
  const sale = saleOf(item, trade);
  const text = useMoveText({ table: 'item', key: item.index });
  const bond = magic.attunement;
  const bound = bond === 'attuned' || bond === 'forming';
  const crowded = item.inTheWay.length > 0;
  // A cursed item neither comes off nor lets go of its bond.
  const wearable = canWear(item) && !crowded && !(magic.cursed && worn);
  const bindable = (bound && !magic.cursed) || (bond === 'open' && !full);
  const kind = [magic.rarity && rarityName(magic.rarity), magic.slot !== 'none' && slotName(magic.slot)].filter(Boolean).join(' · ');
  return (
    <div className="spell-body">
      {kind && <small>{kind}</small>}
      {attack && <p lang="en">{attackText(attack)}</p>}
      {item.note && <p>{item.note}</p>}
      {text ? <p className="magic-text">{text}</p> : magic.summary.length > 0 && <p lang="en">{magic.summary.join(' · ')}</p>}
      <ComponentOf casting={item.casting} />
      {(magic.narrative || (magic.summary.length === 0 && !magic.scroll)) && <p>{t('Etkisini oyunda GM anlatır.')}</p>}
      {magic.scroll && <ScrollFacts scroll={magic.scroll} {...(itemCare?.onCopy ? { onCopy: () => itemCare.onCopy?.(key) } : {})} />}
      {stored && <p>{stored.spells.length > 0 ? tx('İçinde: {spells}', { spells: <span lang="en">{stored.spells.map(({ name, level }) => `${name} (${t('{level}. seviye', { level })})`).join(', ')}</span> }) : t('İçinde bekleyen büyü yok.')}</p>}
      {item.wear && !worn && <p>{t('Kuşanınca Zırh Sınıfı {armorClass}', { armorClass: item.armorClass })}</p>}
      {itemCare && crowded && (
        <p>
          {item.inTheWay.length > 1
            ? t('Önce şunlardan birini çıkar: {names}', { names: item.inTheWay.join(', ') })
            : t('Önce şunu çıkar: {names}', { names: item.inTheWay.join(', ') })}
        </p>
      )}
      {magic.cursed && <p className="cursed">{t('Lanetli: lanet kalkana kadar çıkmaz, bağı bitmez ve elden çıkarılamaz. Remove Curse kaldırır.')}</p>}
      {bond === 'forming' && <p>{t('Bağ, bir sonraki Kısa Dinlenmede kurulur.')}</p>}
      {bond === 'barred' && <p>{t('Bu eşya senin sınıfına bağlanmaz.')}</p>}
      {bond === 'open' && <p>{ATTUNEMENT}</p>}
      {bond === 'open' && full && <p>{t('Attunement’ların dolu. Önce birini bitir.')}</p>}
      {itemUse && powers.length > 0 && (
        <div className="magic-actions">
          {powers.map((power) => (
            <button key={power.power} type="button" className="small" disabled={itemUse.busy} onClick={() => itemUse.onUse({ item: key, power: power.power })}>
              {powers.length > 1 ? <span lang="en">{power.name.replace(`${item.name}: `, '')}</span> : t('Kullan')}
              {priceOfUse(power) && <small>{priceOfUse(power)}</small>}
            </button>
          ))}
        </div>
      )}
      {((itemCare && (wearable || bindable)) || sale) && (
        <div className="magic-actions">
          {itemCare && wearable && (
            <button type="button" className="ghost small" onClick={() => itemCare.onEquip({ item: key, on: !worn })}>
              {worn ? t('Çıkar') : t('Kuşan')}
            </button>
          )}
          {itemCare && bindable && (
            <button type="button" className="ghost small" onClick={() => itemCare.onAttune({ item: key, on: !bound })}>
              {bound ? t('Attunement’ı bitir') : t('Attunement kur')}
            </button>
          )}
          {bindable && !bound && itemCare?.bondWaits && <small>{t('Kısa Dinlenmede tamamlanır')}</small>}
          {sale}
        </div>
      )}
      <Give item={item} />
    </div>
  );
}

/** One kind of potion or the like. With friends around, a potion asks who drinks it. */
function Consumable({ item, owner, itemUse, book, trade }: { item: EquipmentItem; owner: PartyMember; itemUse?: ItemUse; book: ItemBook | null; trade: Trade | undefined }) {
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
      trade={trade}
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
                {drinker.hp.current}/{drinker.hp.max} {t('Sağlık Puanı')}
              </small>
            </button>
          ))}
        </div>
      )}
    </ItemRow>
  );
}
