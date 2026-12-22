import { useState } from 'react';
import { consumableIcon } from '../battle/actionIcons.ts';
import { t, tx } from '../i18n.ts';
import { itemIcon } from '../itemIcons.ts';
import type { EquipChange, EquipmentItem, PartyMember } from '../model.ts';
import { Icon } from './Icon.tsx';

const count = (item: EquipmentItem) => (item.count > 1 ? `${item.count} × ` : '');

/** Using something up outside a fight: who a potion can go to, and what to do once that is known. */
export interface ItemUse {
  drinkers: readonly PartyMember[];
  onUse: (item: string, targetId?: string) => void;
}

/**
 * What the character carries, with the armor they can put on or take off and the potions they can
 * drink. The Armor Class of each piece, and what can be used, comes from the server.
 */
export function Equipment(props: { member: PartyMember; inCombat: boolean; onEquip?: (change: EquipChange) => void; itemUse?: ItemUse }) {
  const { member, inCombat, onEquip, itemUse } = props;
  const { equipment } = member;
  if (!equipment) return null;
  const wearable = equipment.items.filter((item) => item.wear);
  const usable = equipment.items.filter((item) => item.use);
  const rest = equipment.items.filter((item) => !item.wear && !item.use);
  const change = (item: EquipmentItem): EquipChange => (item.wear === 'shield' ? { shield: !item.worn } : { armor: item.worn ? null : item.index });
  return (
    <>
      <h3>{tx('Eşya {gp}', { gp: <small className="coins">{equipment.gp} GP</small> })}</h3>
      {wearable.length > 0 && (
        <ul className="skills">
          {wearable.map((item) => (
            <li key={item.index}>
              <Icon name={itemIcon(item.index)} />
              <span className="skill-name">
                {item.name}
                <small className="item-note">{item.worn ? t('Üzerinde') : t('Kuşanınca AC {armorClass}', { armorClass: item.armorClass })}</small>
              </span>
              {onEquip && !inCombat && (
                <button type="button" className="ghost small" onClick={() => onEquip(change(item))}>
                  {item.worn ? t('Çıkar') : t('Kuşan')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {onEquip && inCombat && wearable.length > 0 && <p className="hint">{t('Zırh ve kalkan savaş bitince değişir.')}</p>}
      {usable.length > 0 && (
        <ul className="skills">
          {usable.map((item) => (
            <Consumable key={item.index} item={item} owner={member} {...(itemUse ? { itemUse } : {})} />
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <details className="more-skills">
          <summary>{tx('Çantadakiler ({rest})', { rest: rest.length })}</summary>
          <ul className="skills">
            {rest.map((item) => (
              <li key={item.index}>
                <Icon name={itemIcon(item.index)} />
                <span className="skill-name">
                  {count(item)}
                  {item.name}
                  {item.note && <small className="item-note">{item.note}</small>}
                </span>
                {item.gp !== null && <small className="coins">{item.gp} GP</small>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {equipment.items.length === 0 && <p className="empty">{t('Henüz eşyan yok.')}</p>}
    </>
  );
}

/** One kind of potion or the like. With friends around, a potion asks who drinks it. */
function Consumable({ item, owner, itemUse }: { item: EquipmentItem; owner: PartyMember; itemUse?: ItemUse }) {
  const [asking, setAsking] = useState(false);
  const drinkers = item.use === 'drink' ? (itemUse?.drinkers ?? []) : [];
  const asks = drinkers.length > 1;
  const helps = (id: string) => item.drinkers?.includes(id) ?? true;
  const pointless = item.drinkers?.length === 0;
  const open = asks && asking && !pointless;
  const use = (targetId?: string) => {
    setAsking(false);
    itemUse?.onUse(item.index, targetId);
  };
  return (
    <li className="consumable">
      <Icon name={consumableIcon(item.index)} />
      <span className="skill-name">
        {count(item)}
        {item.name}
        {itemUse && pointless && <small className="item-note">{t('Şu an kimsenin işine yaramaz')}</small>}
      </span>
      {itemUse && (
        <button type="button" className="ghost small" disabled={pointless} {...(asks ? { 'aria-expanded': open } : {})} onClick={() => (asks ? setAsking(!asking) : use())}>
          {open ? t('Vazgeç') : t('Kullan')}
        </button>
      )}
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
    </li>
  );
}
