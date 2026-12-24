import { useEffect, useRef } from 'react';
import { Icon } from '../components/Icon.tsx';
import { t } from '../i18n.ts';
import type { FightOver } from '../model.ts';
import { useBack } from '../route.ts';
import { isTyping } from '../typing.ts';
import type { TaleLine } from './fightTale.ts';

const ICONS = { party: 'laurel-crown', enemy: 'death-skull', none: 'crossed-sabres' } as const;
const titleOf = (winner: FightOver['winner']): string => (winner === 'party' ? t('Kazandınız!') : winner === 'enemy' ? t('Kaybettiniz') : t('Savaş bitti'));

/** How the fight ended, over the field it left; the story waits until the player goes back to it. */
export function FightEnd({ over: { winner, xp, combat, close }, tale }: { over: FightOver; tale: readonly TaleLine[] }) {
  const back = useRef<HTMLButtonElement>(null);
  useBack(true, close);
  useEffect(() => {
    // Whoever is writing keeps the box.
    if (!isTyping(document.activeElement)) back.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className={`fight-end fight-end-${winner}`} role="dialog" aria-labelledby="fight-end-title">
      <div className="fight-end-card">
        <Icon name={ICONS[winner]} />
        <h2 id="fight-end-title">{titleOf(winner)}</h2>
        <p>
          {combat.round === 1 ? t('Savaş ilk rauntta bitti.') : t('Savaş {rounds} raunt sürdü.', { rounds: combat.round })}
          {winner === 'party' && xp > 0 && ` ${t('Parti {xp} XP kazandı.', { xp })}`}
        </p>
        {tale.length > 0 && (
          <ul className="fight-end-tale" aria-label={t('Savaştan akılda kalanlar')}>
            {tale.map(({ icon, text }) => (
              <li key={icon}>
                <Icon name={icon} />
                {text}
              </li>
            ))}
          </ul>
        )}
        <button ref={back} type="button" onClick={close}>
          {t('Hikâyeye dön')}
        </button>
      </div>
    </div>
  );
}
