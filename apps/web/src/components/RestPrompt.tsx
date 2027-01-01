import { diceOf, type RestOffer } from '@dnd/shared';
import { useState } from 'react';
import { featureIcon } from '../featureIcons.ts';
import { t } from '../i18n.ts';
import { signed } from '../labels.ts';
import type { GameView } from '../model.ts';
import { useSecondsLeft } from '../useSecondsLeft.ts';
import { Icon } from './Icon.tsx';

/**
 * A Short Rest at a table with a player as its Game Master: every player says at the same time how many Hit Point
 * Dice their character spends and which spell slots it gets back.
 */
export function RestPrompt({ game }: { game: GameView }) {
  const rest = game.restAsked?.rest;
  if (!rest) return null;
  const offer = rest.offers[0];
  if (offer && game.chooseRest) return <Offer key={offer.characterId} game={game} offer={offer} waiting={rest.waiting} />;
  if (rest.waiting.length === 0) return null;
  return (
    <div className="roll-wait">
      <p role="status">
        <Icon name="feature" />
        <span>{t('Kısa Dinlenme: {names} seçimini yapıyor.', { names: rest.waiting.join(', ') })}</span>
      </p>
      {game.gm && (
        <button type="button" className="ghost small" onClick={() => void game.gm?.act('end_rest', {})}>
          {t('Beklemeden bitir')}
        </button>
      )}
    </div>
  );
}

function Stepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (value: number) => void }) {
  return (
    <span className="rest-steps" role="group" aria-label={label}>
      <button type="button" className="ghost small" aria-label={t('Bir azalt')} disabled={value <= 0} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output>{value}</output>
      <button type="button" className="ghost small" aria-label={t('Bir artır')} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  );
}

function Offer({ game, offer, waiting }: { game: GameView; offer: RestOffer; waiting: readonly string[] }) {
  const { recovery } = offer;
  const [hitDice, setHitDice] = useState(offer.hitDice);
  const [slots, setSlots] = useState<readonly number[]>(recovery?.slots ?? []);
  const [sent, setSent] = useState(false);
  const left = useSecondsLeft(game.restAsked?.deadline ?? null);
  const used = slots.reduce((sum, level) => sum + level, 0);
  const setCount = (level: number, count: number) => setSlots([...slots.filter((other) => other !== level), ...Array.from({ length: count }, () => level)]);
  return (
    <div className="dice-moment roll-prompt">
      <section className="dice-card rest-card" role="dialog" aria-label={t('Kısa Dinlenme')}>
        <span className="dice-who">{offer.characterName}</span>
        <span className="dice-subject">{t('Kısa Dinlenme')}</span>
        {offer.hitDiceLeft > 0 && (
          <div className="rest-line">
            <span>
              <strong>{t('Kaç Sağlık Zarı harcayacaksın?')}</strong>
              <small>
                {offer.dice
                  ? t('Sağlık Puanın {hp}/{max}. Zarların: {dice}. Büyük zardan başlanır, her zara {plus} eklenir.', { hp: offer.hp, max: offer.hpMax, dice: diceOf(offer.dice), plus: signed(offer.perDie) })
                  : t('Sağlık Puanın {hp}/{max}. Her zar d{die}{plus} iyileştirir; {left} zarın var.', {
                  hp: offer.hp,
                  max: offer.hpMax,
                  die: offer.hitDie,
                  plus: offer.perDie === 0 ? '' : signed(offer.perDie),
                  left: offer.hitDiceLeft,
                })}
              </small>
            </span>
            <Stepper label={t('Sağlık Zarı')} value={hitDice} max={offer.hitDiceLeft} onChange={setHitDice} />
          </div>
        )}
        {recovery && (
          <>
            <p className="rest-recovery">
              <Icon name={featureIcon(recovery.feature.toLowerCase().replace(/ /g, '-'))} />
              <span>
                <strong lang="en">{recovery.feature}</strong>
                <small>{t('Toplamı en çok {budget} seviye eden Büyü Hanelerini geri al. Uzun Dinlenmeye kadar bir kez. Şu an: {used}/{budget}.', { budget: recovery.budget, used })}</small>
              </span>
            </p>
            {recovery.spent
              .filter(({ level }) => level <= recovery.budget)
              .map(({ level, count }) => {
                const chosen = slots.filter((other) => other === level).length;
                const label = t('{level}. seviye Büyü Hanesi', { level });
                return (
                  <div key={level} className="rest-line">
                    <span>{label}</span>
                    <Stepper label={label} value={chosen} max={Math.min(count, chosen + Math.floor((recovery.budget - used) / level))} onChange={(value) => setCount(level, value)} />
                  </div>
                );
              })}
          </>
        )}
        <button
          type="button"
          disabled={sent || game.status !== 'open'}
          onClick={() => {
            setSent(true);
            game.chooseRest?.(offer.characterId, hitDice, [...slots]);
          }}
        >
          {t('Dinlen')}
        </button>
        {waiting.length > 0 && <small className="hint">{t('Seçimi beklenenler: {names}.', { names: waiting.join(', ') })}</small>}
        <small className="roll-left">{left === null ? '\u00a0' : t('{left} saniye içinde seçmezsen oyun senin yerine seçer.', { left })}</small>
      </section>
    </div>
  );
}
