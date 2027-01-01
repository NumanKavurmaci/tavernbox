import type { ReadyOption, ReadyTrigger } from '@dnd/shared';
import { useState } from 'react';
import { t } from '../i18n.ts';
import { spellLevelName, termName } from '../labels.ts';
import type { PlayerCommand } from '../model.ts';

/** What sets off something held back with the Ready action. */
const WHENS: Readonly<Record<ReadyTrigger, string>> = {
  near: t('Bir düşman menzilime girince'),
  attacks: t('Bir düşman saldırınca'),
  casts: t('Bir düşman büyü yapınca'),
};

/** What a creature holds back, as the order of turns shows it. */
export const readiedText = ({ name }: { name: string }): string => t('Hazır: {name}', { name: termName(name) });

const keyOf = (option: ReadyOption): string => (option.kind === 'spell' ? `spell:${option.spell}` : `attack:${option.weapon}:${option.thrown === true}`);

/** The Ready action: what to hold back, and what it waits for. */
export function HoldBack({ options, actorId, disabled, choiceName, onSend }: { options: readonly ReadyOption[]; actorId: string; disabled: boolean; choiceName: (choice: string) => string; onSend: (command: PlayerCommand) => void }) {
  const [key, setKey] = useState(() => keyOf(options[0]!));
  const [when, setWhen] = useState<ReadyTrigger>('near');
  const [level, setLevel] = useState<number | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const option = options.find((one) => keyOf(one) === key) ?? options[0]!;
  const spell = option.kind === 'spell' ? option : null;
  const slotLevel = spell && (spell.slotLevels.find((one) => one === level) ?? spell.slotLevels[0]);
  const chosen = spell?.choices && (spell.choices.find((one) => one === choice) ?? spell.choices[0]);
  const nameOf = (one: ReadyOption): string =>
    one.kind === 'spell'
      ? [one.name, one.feet !== undefined && `${one.feet} ft`].filter(Boolean).join(' · ')
      : [one.name, one.thrown && t('fırlat'), `${one.feet} ft`].filter(Boolean).join(' · ');
  const group = (label: string, kind: ReadyOption['kind']) => {
    const those = options.filter((one) => one.kind === kind);
    return those.length > 0 && (
      <optgroup label={label}>
        {those.map((one) => (
          <option key={keyOf(one)} value={keyOf(one)} lang="en">
            {nameOf(one)}
          </option>
        ))}
      </optgroup>
    );
  };
  return (
    <div className="hold-back">
      <label>
        {t('Ne yapacaksın?')}
        <select value={keyOf(option)} onChange={(event) => setKey(event.target.value)}>
          {group(t('Saldırılar'), 'attack')}
          {group(t('Büyüler'), 'spell')}
        </select>
      </label>
      {spell && spell.slotLevels.length > 1 && (
        <label>
          {t('Büyü Hanesi')}
          <select value={slotLevel ?? ''} onChange={(event) => setLevel(Number(event.target.value))}>
            {spell.slotLevels.map((one) => (
              <option key={one} value={one}>
                {spellLevelName(one)}
              </option>
            ))}
          </select>
        </label>
      )}
      {spell?.choices && (
        <label>
          {t('Seçim')}
          <select value={chosen ?? ''} onChange={(event) => setChoice(event.target.value)}>
            {spell.choices.map((one) => (
              <option key={one} value={one} lang="en">
                {choiceName(one)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="turn-buttons" role="group" aria-label={t('Ne zaman?')}>
        {(Object.keys(WHENS) as ReadyTrigger[]).map((one) => (
          <button key={one} type="button" className={`ghost small${when === one ? ' armed' : ''}`} aria-pressed={when === one} onClick={() => setWhen(one)}>
            {WHENS[one]}
          </button>
        ))}
      </div>
      {when === 'near' && <p className="hint">{t('Şu an menzilinde olan düşman sayılmaz: an, menziline sonradan giren bir düşmanla gelir.')}</p>}
      <button
        type="button"
        className="small turn-confirm"
        disabled={disabled}
        onClick={() =>
          onSend({
            type: 'ready',
            actorId,
            when,
            ...(option.kind === 'attack'
              ? { weapon: option.weapon, ...(option.thrown ? { thrown: true } : {}) }
              : { spell: option.spell, ...(slotLevel ? { slotLevel } : {}), ...(chosen ? { choice: chosen } : {}) }),
          })
        }
      >
        {t('Hazır bekle')}
      </button>
      {spell && <p className="hint">{spell.level > 0 ? t('Büyü şimdi yapılır: Büyü Hanesi hemen gider ve büyüyü Konsantrasyonla tutarsın. Konsantrasyonun bozulursa ya da an gelmezse büyü boşa gider.') : t('Büyüyü Konsantrasyonla tutarsın. Konsantrasyonun bozulursa ya da an gelmezse boşa gider.')}</p>}
    </div>
  );
}
