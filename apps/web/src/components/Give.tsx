import { coins, coinsText } from '@dnd/shared';
import { createContext, useContext, useState } from 'react';
import { t } from '../i18n.ts';
import type { EquipmentItem, PartyMember } from '../model.ts';
import { shareOf } from '../coins.ts';
import { HowMany } from './Deal.tsx';

/** Handing things to friends, for the character's own player outside a fight. */
export interface Giving {
  friends: readonly PartyMember[];
  /** The table counts Silver Pieces. */
  silver: boolean;
  onGive: (item: string, to: string, count: number) => void;
  /** Coins, to one of them or with null split evenly with all of them. */
  onGiveGold: (to: string | null, gp: number) => void;
}

/** Whom the things on this page can be handed to; null where nothing changes hands. */
export const GivingTo = createContext<Giving | null>(null);

/** How many of a thing can leave the bag: the last one stays while it is worn or bound. */
export const spareOf = ({ count, worn, magic }: EquipmentItem): number => (worn || magic?.attunement === 'attuned' || magic?.attunement === 'forming' ? count - 1 : count);

/** The button that hands a thing to a friend; pressed, it asks whom, and how many where there are more. */
export function Give({ item }: { item: EquipmentItem }) {
  const giving = useContext(GivingTo);
  const [asking, setAsking] = useState(false);
  const [wanted, setWanted] = useState(1);
  const most = spareOf(item);
  if (!giving || giving.friends.length === 0) return null;
  if (most < 1) return <small className="give-stays">{t('Birine vermek için önce çıkar ya da bağını bitir.')}</small>;
  const count = Math.min(wanted, most);
  return (
    <div className="give">
      <button
        type="button"
        className="ghost small"
        aria-expanded={asking}
        aria-label={asking ? undefined : t('Ver: {name}', { name: item.name })}
        onClick={() => {
          setWanted(1);
          setAsking(!asking);
        }}
      >
        {asking ? t('Vazgeç') : t('Ver')}
      </button>
      {asking && (
        <div className="consumable-who" role="group" aria-label={t('Kime?')}>
          {most > 1 && <HowMany count={count} most={most} onChange={setWanted} />}
          <small>{t('Kime?')}</small>
          {giving.friends.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              className="small"
              onClick={() => {
                setAsking(false);
                giving.onGive(item.key, id, count);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A player at a Turkish keyboard writes 2,5. */
const sumOf = (typed: string): number => Number(typed.replace(',', '.'));

/** Hands coins to a friend, or shares them out evenly: whole GP, and with `silver` tenths of them too. */
export function GiveGold({ purse }: { purse: number }) {
  const giving = useContext(GivingTo);
  const silver = giving?.silver ?? false;
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState('');
  const most = silver ? purse : Math.floor(purse);
  const least = silver ? 0.1 : 1;
  if (!giving || giving.friends.length === 0 || most < least) return null;
  const gp = sumOf(typed);
  const fits = (silver ? coins(gp) === gp : Number.isInteger(gp)) && gp >= least && gp <= most;
  const each = fits ? shareOf(gp, giving.friends.length + 1, silver) : 0;
  const hand = (to: string | null) => {
    setAsking(false);
    setTyped('');
    giving.onGiveGold(to, gp);
  };
  return (
    <div className="give give-gold">
      <button type="button" className="ghost small" aria-expanded={asking} onClick={() => setAsking(!asking)}>
        {asking ? t('Vazgeç') : t('Altın ver')}
      </button>
      {asking && (
        <div className="consumable-who" role="group" aria-label={t('Altın ver')}>
          <input type="number" inputMode={silver ? 'decimal' : 'numeric'} min={least} max={most} step={least} value={typed} placeholder={silver ? t('GP, 0,1 = 1 SP') : 'GP'} aria-label={t('Kaç GP?')} onChange={(event) => setTyped(event.target.value)} />
          <button type="button" className="link" onClick={() => setTyped(String(most))}>
            {t('Hepsi')}
          </button>
          <small>{t('Kime?')}</small>
          {giving.friends.map(({ id, name }) => (
            <button key={id} type="button" className="small" disabled={!fits} onClick={() => hand(id)}>
              {name}
            </button>
          ))}
          <button type="button" className="ghost small" disabled={each <= 0} onClick={() => hand(null)}>
            {each > 0 ? t('Eşit paylaş: herkese {each}', { each: coinsText(each) }) : t('Eşit paylaş')}
          </button>
        </div>
      )}
    </div>
  );
}
