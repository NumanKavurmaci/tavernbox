import type { FoeView } from '@dnd/shared';
import { Icon } from '../components/Icon.tsx';
import { t } from '../i18n.ts';
import { usePictures } from './looks/usePictures.ts';
import { monsterIcon } from './monsterIcons.ts';

/** So many kinds of enemies fit beside each other on a phone. */
const MOST = 4;

/** The word that a fight begins, and who it is against where that is known. */
export function FightOpening({ foes, onClose }: { foes: readonly FoeView[]; onClose: () => void }) {
  const pictures = usePictures();
  return (
    <div className="dice-moment">
      <button type="button" className="dice-card fight-opening" onClick={onClose}>
        {foes.length === 0 && <Icon name="crossed-sabres" />}
        <strong role="status">{t('Savaş başlıyor!')}</strong>
        {foes.length > 0 && (
          <span className="opening-foes">
            {foes.slice(0, MOST).map(({ ref, name, count, look }) => {
              // Somebody with a look of their own is not shown as one of their kind.
              const picture = look ? undefined : pictures?.[ref];
              return (
                <span key={`${ref}:${name}`} className="opening-foe">
                  {picture ? (
                    <img src={picture} alt="" />
                  ) : (
                    <svg viewBox="0 0 512 512" aria-hidden="true" focusable="false">
                      <path d={monsterIcon(ref)} fill="currentColor" />
                    </svg>
                  )}
                  <span>{count > 1 ? `${count} × ${name}` : name}</span>
                </span>
              );
            })}
          </span>
        )}
        <span className="hint">{t('Hamle sırasını Initiative belirler.')}</span>
      </button>
    </div>
  );
}
