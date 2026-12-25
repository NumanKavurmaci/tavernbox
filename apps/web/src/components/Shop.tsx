import type { ShopKind, WareGroup, WareView } from '@dnd/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { consumableIcon } from '../battle/actionIcons.ts';
import { useMoveText } from '../battle/useMoveText.ts';
import type { IconName } from '../iconPaths.ts';
import { t } from '../i18n.ts';
import { itemIcon } from '../itemIcons.ts';
import { rarityName, termName } from '../labels.ts';
import type { GameView, PartyMember } from '../model.ts';
import { Deal } from './Deal.tsx';
import { Load } from './Equipment.tsx';
import { Icon } from './Icon.tsx';
import { ItemInfo, useItemBook, type ItemBook } from './ItemInfo.tsx';

const KIND_NAMES: Readonly<Record<ShopKind, string>> = {
  general: t('Genel dükkân'),
  smith: t('Demirci'),
  alchemist: t('Simyacı'),
  magic: t('Büyülü eşya satıcısı'),
  temple: t('Tapınak'),
  peddler: t('Gezgin satıcı'),
};
const GROUP_NAMES: Readonly<Record<WareGroup, string>> = {
  magic: t('Büyülü eşyalar'),
  potion: t('İksirler'),
  weapon: t('Silahlar'),
  armor: t('Zırh'),
  ammunition: t('Cephane'),
  gear: t('Macera eşyaları'),
  tool: t('Aletler'),
  pack: t('Hazır çantalar'),
};
/** From this many wares on a search is worth its room. */
const MANY = 12;

const wareIcon = ({ index, base, group }: WareView): IconName => (group === 'potion' ? consumableIcon(index) : itemIcon(base ?? index));

/** The one of this player who stands at the counter, and what keeps them from buying at all. */
export function customerOf({ party, combat }: GameView): PartyMember | null {
  const me = party.find((member) => member.isMe);
  return me?.mine && me.equipment && !combat ? me : null;
}

/** Leads to the seller's wares, for as long as the party stands before one. */
export function ShopButton({ game, onOpen }: { game: GameView; onOpen: () => void }) {
  const { shop } = game;
  if (!shop || !customerOf(game)) return null;
  return (
    <button type="button" className="shop-button" onClick={onOpen}>
      <Icon name="scales" />
      <span>
        <strong>{shop.seller}</strong>
        <small>{KIND_NAMES[shop.kind]}</small>
      </span>
      <span className="shop-look">{t('Mallara bak')}</span>
    </button>
  );
}

/** What a seller has, shelf by shelf. Things of one's own are sold from the bag. */
export function Shop({ game, onSell, onClose }: { game: GameView; /** Opens the bag, where things are sold. */ onSell: () => void; onClose: () => void }) {
  const { shop, trade } = game;
  const customer = customerOf(game);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [wanted, setWanted] = useState('');
  const book = useItemBook(true);
  const here = Boolean(shop && customer);
  useEffect(() => {
    if (!here) return onClose();
    dialogRef.current?.showModal();
    // A dialog gives its first box the focus, which on a touch screen brings the keyboard up over the wares.
    if (window.matchMedia('(pointer: coarse)').matches) dialogRef.current?.focus();
  }, [here]);
  if (!shop || !customer?.equipment || !trade) return null;
  const { gp } = customer.equipment;
  const down = customer.hp.current <= 0;
  const search = wanted.trim().toLowerCase();
  const wares = shop.wares.filter(({ name }) => name.toLowerCase().includes(search));
  // What there are only a few of is what makes this seller worth a visit.
  const special = wares.filter(({ left }) => left !== undefined);
  const groups = Object.keys(GROUP_NAMES) as WareGroup[];
  const row = (ware: WareView) => (
    <Ware
      key={ware.key}
      ware={ware}
      book={book}
      trouble={down ? t('0 Sağlık Puanında alışveriş yapılamaz') : gp < ware.price ? t('GP yetmiyor') : null}
      most={Math.min(99, ware.left ?? 99, ware.price > 0 ? Math.floor(gp / ware.price) : 99)}
      onBuy={(count) => trade('buy', customer.id, ware.key, count)}
    />
  );
  return (
    <dialog ref={dialogRef} tabIndex={-1} className="table-settings shop panel" aria-labelledby={titleId} onCancel={onClose}>
      <div className="table-settings-form">
        <div className="shop-head">
          <div>
            <h2 id={titleId}>{shop.seller}</h2>
            <small>{KIND_NAMES[shop.kind]}</small>
          </div>
          <strong className="shop-purse">
            <Load load={customer.equipment.load} />
            <Icon name="two-coins" />
            {gp} GP
          </strong>
        </div>
        {shop.wares.length >= MANY && (
          <input type="search" value={wanted} placeholder={t('Eşya ara')} aria-label={t('Eşya ara')} onChange={(event) => setWanted(event.target.value)} />
        )}
        {game.error && (
          <p className="notice notice-warn" role="alert">
            {game.error}
          </p>
        )}
        <div className="table-settings-body shop-shelves">
          {special.length > 0 && (
            <section>
              <h3>{t('Az bulunanlar')}</h3>
              <ul className="skills">{special.map(row)}</ul>
            </section>
          )}
          {groups.map((group) => {
            const shelf = wares.filter((ware) => ware.group === group && ware.left === undefined);
            return shelf.length === 0 ? null : (
              // A search shows what it found; otherwise the shelves are opened one by one.
              <details key={`${group}${search ? ':found' : ''}`} className="shop-shelf" open={search !== '' || shop.wares.length < MANY}>
                <summary>
                  <span lang="en">{GROUP_NAMES[group]}</span> <small>{shelf.length}</small>
                </summary>
                <ul className="skills">{shelf.map(row)}</ul>
              </details>
            );
          })}
          {wares.length === 0 && <p className="empty">{t('Bu adla bir şey yok.')}</p>}
        </div>
        <div className="table-settings-foot">
          <button type="button" className="ghost" onClick={onSell}>
            {t('Eşyalarını sat')}
          </button>
          <button type="button" className="ghost" onClick={onClose}>
            {t('Kapat')}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function Ware({ ware, book, trouble, most, onBuy }: { ware: WareView; book: ItemBook | null; trouble: string | null; most: number; onBuy: (count: number) => void }) {
  const { index, name, price, bundle, left, magic } = ware;
  const [open, setOpen] = useState(false);
  const notes = [magic && rarityName(magic.rarity), magic?.attunement && t('Attunement ister'), left !== undefined && t('{left} tane kaldı', { left })].filter(Boolean);
  return (
    <li className="item-row">
      <Icon name={wareIcon(ware)} />
      <button type="button" className="item-name" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>
          {bundle !== undefined && `${bundle} × `}
          {name}
        </span>
        {notes.length > 0 && <small className="item-note">{notes.join(' · ')}</small>}
      </button>
      <Deal kind="buy" name={name} price={price} most={most} trouble={trouble} onDeal={onBuy} />
      {open && (magic ? <MagicWare index={index} summary={magic.summary} /> : <ItemInfo item={{ index, note: null, gp: null, count: 1 }} book={book} />)}
    </li>
  );
}

function MagicWare({ index, summary }: { index: string; summary: readonly string[] }) {
  const text = useMoveText({ table: 'item', key: index });
  return (
    <div className="spell-body item-body">
      {text ? <p className="magic-text">{text}</p> : summary.length > 0 ? <p lang="en">{summary.join(' · ')}</p> : <p>{t('Etkisini oyunda GM anlatır.')}</p>}
    </div>
  );
}
