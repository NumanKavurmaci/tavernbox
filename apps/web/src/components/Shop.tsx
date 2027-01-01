import { coins, coinsText, type ShopKind, type WareGroup, type WareView } from '@dnd/shared';
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react';
import { consumableIcon } from '../battle/actionIcons.ts';
import { useMoveText } from '../battle/useMoveText.ts';
import type { IconName } from '../iconPaths.ts';
import { t } from '../i18n.ts';
import { itemIcon } from '../itemIcons.ts';
import { rarityName, termName } from '../labels.ts';
import type { GameView, GmDesk, PartyMember } from '../model.ts';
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
  const stocks = game.gm !== undefined && !game.combat;
  if (!shop || !(stocks || customerOf(game))) return null;
  return (
    <button type="button" className="shop-button" onClick={onOpen}>
      <Icon name="scales" />
      <span>
        <strong>{shop.seller}</strong>
        <small>{KIND_NAMES[shop.kind]}</small>
      </span>
      <span className="shop-look">{stocks ? t('Malları düzenle') : t('Mallara bak')}</span>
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
  // The Game Master stands behind the counter: what lies on it and what it costs is theirs to change.
  const stocks = game.gm !== undefined && !game.combat ? game.gm : null;
  const here = Boolean(shop && (customer || stocks));
  const leave = useEffectEvent(onClose);
  useEffect(() => {
    if (!here) return leave();
    dialogRef.current?.showModal();
    // A dialog gives its first box the focus, which on a touch screen brings the keyboard up over the wares.
    if (window.matchMedia('(pointer: coarse)').matches) dialogRef.current?.focus();
  }, [here]);
  const equipment = customer?.equipment;
  if (!shop || !(stocks || (equipment && trade))) return null;
  const gp = equipment?.gp ?? 0;
  const silver = game.settings?.current.silver ?? false;
  const down = customer !== null && customer.hp.current <= 0;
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
      silver={silver}
      {...(stocks ? { stocks } : {})}
      trouble={down ? t('0 Sağlık Puanında alışveriş yapılamaz') : gp < ware.price ? t('Para yetmiyor') : null}
      most={Math.min(99, ware.left ?? 99, ware.price > 0 ? Math.floor(coins(gp) / ware.price + 1e-6) : 99)}
      onBuy={(count) => customer && trade?.('buy', customer.id, ware.key, count)}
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
          {!stocks && equipment && (
            <strong className="shop-purse">
              <Load load={equipment.load} />
              <Icon name="two-coins" />
              {coinsText(gp)}
            </strong>
          )}
        </div>
        {stocks && <NewWare gm={stocks} book={book} silver={silver} />}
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
          {!stocks && (
            <button type="button" className="ghost" onClick={onSell}>
              {t('Eşyalarını sat')}
            </button>
          )}
          <button type="button" className="ghost" onClick={onClose}>
            {t('Kapat')}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** What the server says to a change of the counter, or why it was not made. */
function useStocking(gm: GmDesk): { said: { ok: boolean; text: string } | null; stock: (change: Record<string, unknown>) => Promise<boolean> } {
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  return {
    said,
    stock: async (change) => {
      const answer = await gm.act('stock_shop', change);
      setSaid({ ok: answer.ok, text: answer.text });
      return answer.ok;
    },
  };
}

/** Puts a thing on the counter: any the rules know, by its name. */
function NewWare({ gm, book, silver }: { gm: GmDesk; book: ItemBook | null; silver: boolean }) {
  const [name, setName] = useState('');
  const [count, setCount] = useState('');
  const [price, setPrice] = useState('');
  const { said, stock } = useStocking(gm);
  const listId = useId();
  const items = book ? [...book.values()] : [];
  const wanted = items.find((item) => item.name.toLowerCase() === name.trim().toLowerCase());
  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const done = await stock({ index: wanted?.index ?? name.trim().toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9+]+/g, '-'), ...(count ? { count: Number(count) } : {}), ...(price ? { price: Number(price) } : {}) });
    if (!done) return;
    setName('');
    setCount('');
    setPrice('');
  };
  return (
    <form className="shop-new" onSubmit={(event) => void add(event)}>
      <input list={listId} value={name} lang="en" placeholder={t('Eklenecek eşya')} aria-label={t('Eklenecek eşya')} onChange={(event) => setName(event.target.value)} />
      <datalist id={listId}>
        {items.map((item) => (
          <option key={item.index} value={item.name} />
        ))}
      </datalist>
      <input type="number" inputMode="numeric" min={1} max={99} value={count} placeholder={t('Adet')} aria-label={t('Adet')} onChange={(event) => setCount(event.target.value)} />
      <input type="number" inputMode={silver ? 'decimal' : 'numeric'} step={silver ? 0.1 : 1} min={0} max={1000000} value={price} placeholder="GP" aria-label={t('Fiyat (GP)')} onChange={(event) => setPrice(event.target.value)} />
      <button type="submit" className="small" disabled={!name.trim()}>
        {t('Ekle')}
      </button>
      <small>{t('Fiyatı boş bırakırsan kurallardaki fiyat kullanılır. Adedi boş bırakırsan sıradan mal bitmez, büyülü eşya bir tanedir.')}</small>
      {said && (
        <p className={`notice${said.ok ? '' : ' notice-warn'}`} role="status">
          {said.text}
        </p>
      )}
    </form>
  );
}

/** The Game Master's side of a ware: another price, or off the counter with it. */
function Stocked({ gm, ware, silver }: { gm: GmDesk; ware: WareView; silver: boolean }) {
  const [price, setPrice] = useState(String(ware.price));
  const { said, stock } = useStocking(gm);
  useEffect(() => setPrice(String(ware.price)), [ware.price]);
  const changed = price !== '' && Number(price) !== ware.price;
  return (
    <form
      className="shop-stocked"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed) void stock({ index: ware.key, price: Number(price) });
      }}
    >
      <input type="number" inputMode={silver ? 'decimal' : 'numeric'} step={silver ? 0.1 : 1} min={0} max={1000000} value={price} aria-label={t('{name} fiyatı, GP', { name: ware.name })} onChange={(event) => setPrice(event.target.value)} />
      <span>GP</span>
      {changed && (
        <button type="submit" className="small">
          {t('Kaydet')}
        </button>
      )}
      <button type="button" className="ghost small" aria-label={t('{name} satılmasın', { name: ware.name })} onClick={() => void stock({ index: ware.key, remove: true })}>
        {t('Kaldır')}
      </button>
      {said && !said.ok && <small role="alert">{said.text}</small>}
    </form>
  );
}

function Ware({ ware, book, silver, trouble, most, stocks, onBuy }: { ware: WareView; /** Prices may have tenths. */ silver: boolean; /** Set for the Game Master, who changes what players buy. */ stocks?: GmDesk; book: ItemBook | null; trouble: string | null; most: number; onBuy: (count: number) => void }) {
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
      {stocks ? <Stocked gm={stocks} ware={ware} silver={silver} /> : <Deal kind="buy" name={name} price={price} most={most} trouble={trouble} onDeal={onBuy} />}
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
