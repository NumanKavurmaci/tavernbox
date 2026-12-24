import { createContext, useContext, useState } from 'react';
import { t } from '../i18n.ts';
import type { EquipmentItem, PartyMember } from '../model.ts';
import { HowMany } from './Deal.tsx';

/** Handing things to friends, for the character's own player outside a fight. */
export interface Giving {
  friends: readonly PartyMember[];
  onGive: (item: string, to: string, count: number) => void;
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
