import type { TurnOptions } from '@dnd/shared';
import { useState, type CSSProperties } from 'react';
import { t } from '../i18n.ts';
import { SlotStars } from './Powers.tsx';
import './turn.css';

/**
 * What a choice is paid with, as a shape: a circle for an Action, a triangle for a Bonus Action, a
 * diamond for a Reaction, a slash for one attack of an Attack action and a square for 5 feet of movement.
 * The shapes differ as much as the colours, so they can be told apart without them.
 */
export type TurnCost = 'action' | 'bonus' | 'reaction' | 'attack' | 'movement';

export const COST_NAMES: Readonly<Record<TurnCost, string>> = {
  action: 'Action',
  bonus: 'Bonus Action',
  reaction: 'Reaction',
  attack: t('Saldırı Aksiyonundan bir saldırı'),
  movement: t('Hareket (5 ft)'),
};

const SHAPES: Readonly<Record<TurnCost, string>> = {
  action: 'M8 1.5a6.5 6.5 0 1 1 0 13a6.5 6.5 0 1 1 0-13z',
  bonus: 'M8 1.5L15 14H1z',
  reaction: 'M8 .8L15.2 8L8 15.2L.8 8z',
  attack: 'M10.8 1H14.5L5.2 15H1.5z',
  movement: 'M2 2H14V14H2z',
};

export function CostMark({ cost, spent = false }: { cost: TurnCost; spent?: boolean }) {
  return (
    <svg className={`cost cost-${cost}${spent ? ' cost-spent' : ''}`} viewBox="0 0 16 16" role="img" aria-label={COST_NAMES[cost]}>
      <title>{COST_NAMES[cost]}</title>
      <path d={SHAPES[cost]} />
    </svg>
  );
}

/** What is left of the turn, without a word: the shapes still to spend and a bar of 5-foot steps. */
export function TurnPurse({ options, walk }: { options: TurnOptions; walk: number }) {
  const [explained, setExplained] = useState(false);
  const total = Math.round(options.movementMax / 5);
  const left = Math.floor(options.movement / 5);
  const kept = left - Math.ceil(walk / 5);
  const actions = options.actions + (options.hasteAction ? 1 : 0);
  return (
    <span className="purse">
      <span className="purse-marks">
        {Array.from({ length: Math.max(1, actions) }, (_, index) => (
          <CostMark key={index} cost="action" spent={index >= actions} />
        ))}
        {Array.from({ length: options.attacksLeft }, (_, index) => (
          <CostMark key={index} cost="attack" />
        ))}
        <CostMark cost="bonus" spent={!options.bonusAction} />
        <CostMark cost="reaction" spent={!options.reaction} />
      </span>
      <span
        className="purse-steps"
        role="img"
        aria-label={t('Kalan hareket: {left} / {total} ft', { left: options.movement, total: options.movementMax })}
        title={t('Kalan hareket: {left} / {total} ft', { left: options.movement, total: options.movementMax })}
        style={{ '--steps': total } as CSSProperties}
      >
        {Array.from({ length: total }, (_, index) => (
          <i key={index} className={index < kept ? 'step-left' : index < left ? 'step-walk' : undefined} />
        ))}
      </span>
      <button type="button" className="purse-help" aria-expanded={explained} aria-label={t('Semboller ne demek?')} title={t('Semboller ne demek?')} onClick={() => setExplained(!explained)}>
        ?
      </button>
      {explained && (
        <span className="purse-legend">
          {(['action', 'bonus', 'reaction', 'attack', 'movement'] as const).map((cost) => (
            <span key={cost}>
              <CostMark cost={cost} /> {COST_NAMES[cost]}
            </span>
          ))}
          <span>
            <SlotStars slot={{ level: 1, left: 1, max: 1 }} /> Spell slot
          </span>
          <span>
            <span className="dots">
              <i />
            </span>{' '}
            {t('Sınıf puanı ya da hakkı')}
          </span>
        </span>
      )}
    </span>
  );
}
