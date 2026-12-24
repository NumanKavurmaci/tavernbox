import type { ReactNode } from 'react';
import { Icon } from '../components/Icon.tsx';
import { featureIcon } from '../featureIcons.ts';
import { t } from '../i18n.ts';
import { resourceName } from '../labels.ts';
import type { PartyMember } from '../model.ts';
import './powers.css';

type SlotStat = PartyMember['spellSlots'][number];
type ResourceStat = PartyMember['resources'][number];

/**
 * The pool a class lives by. Only one is shown, the first of these a character has: the uses left of
 * everything else are on its own button.
 */
const MAIN_POOLS = ['sorcery-points', 'focus', 'superiority-dice', 'psionic-dice', 'rage', 'bardic-inspiration', 'wild-shape', 'lay-on-hands', 'channel-divinity', 'healing-light', 'second-wind'];
/** Pools whose picture goes by the feature they come with. */
const PICTURES: Readonly<Record<string, string>> = { focus: 'monks-focus', 'sorcery-points': 'metamagic' };
/** A pool with more in it than this is a bar with a number. */
const MOST_DOTS = 12;

/** Which of the marks in a row are used up, and which the choice being made would take. */
const markOf = (index: number, left: number, spend: number): string | undefined => (index >= left ? 'gone' : index >= left - spend ? 'going' : undefined);

/** The spell slots of one level as stars. */
export function SlotStars({ slot, spend = 0 }: { slot: SlotStat; spend?: number }) {
  const said = t('{level}. seviye Büyü Hanesi: {left} / {max} kaldı', { level: slot.level, left: slot.left, max: slot.max });
  return (
    <span className="stars" role="img" aria-label={said} title={said}>
      {Array.from({ length: slot.max }, (_, index) => (
        <svg key={index} viewBox="0 0 16 16" className={markOf(index, slot.left, spend)}>
          <path d="M8 .6L10.3 5.7L15.4 8L10.3 10.3L8 15.4L5.7 10.3L.6 8L5.7 5.7z" />
        </svg>
      ))}
    </span>
  );
}

function Pool({ resource: { key, left, max }, spend }: { resource: ResourceStat; spend: number }) {
  const name = resourceName(key);
  const said = t('{name}: {left} / {max} kaldı', { name, left, max });
  return (
    <span className="powers-pool" title={said}>
      <Icon name={featureIcon(PICTURES[key] ?? key)} />
      {max > MOST_DOTS ? (
        <span className="pool-bar" role="img" aria-label={said}>
          <i style={{ width: `${(left / max) * 100}%` }} />
          <b>{left}</b>
        </span>
      ) : (
        <span className="dots" role="img" aria-label={said}>
          {Array.from({ length: max }, (_, index) => (
            <i key={index} className={markOf(index, left, spend)} />
          ))}
        </span>
      )}
    </span>
  );
}

/** What the class of a character lives by, if anything. */
export function mainPool(member: PartyMember, points: Readonly<Record<string, number>> = {}): ReactNode {
  const pool = MAIN_POOLS.map((key) => member.resources.find((resource) => resource.key === key && resource.max > 0)).find(Boolean);
  return pool && <Pool resource={pool} spend={points[pool.key] ?? 0} />;
}

/**
 * What a character has left for the day, on one line: a star for each spell slot after the number of
 * its level, and a dot for each point of the class. Only for the player who speaks for the character;
 * the others have to ask.
 */
export function Powers({ member }: { member: PartyMember }) {
  const slots = member.spellSlots.filter(({ max }) => max > 0);
  if (slots.length === 0 && member.resources.length === 0) return null;
  return (
    <span className="powers">
      {slots.map((one) => (
        <span key={one.level} className="powers-slot">
          <b>{one.level}</b>
          <SlotStars slot={one} />
        </span>
      ))}
      {mainPool(member)}
    </span>
  );
}
