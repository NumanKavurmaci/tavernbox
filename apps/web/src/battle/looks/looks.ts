import { useEffect, useState } from 'react';
import { currentLanguage, locale, t } from '../../i18n.ts';
import type { Creature } from '../contract.ts';
import challenge from './challenge.json';
import measures from './measures.json';

/** Which way a creature is measured: a wolf by its length, an ogre by its height, a swarm by the ground it covers. */
type Way = 'height' | 'length' | 'width';

const WAY_NAMES: Readonly<Record<Way, string>> = { height: t('Boyu'), length: t('Uzunluğu'), width: t('Genişliği') };

/**
 * SRD monster index: the way it is measured, meters, kilograms. Taken from the 3.5 SRD where it
 * gives them, the giants at their heights of today; the rest are guesses of ours.
 */
const MEASURES = measures as unknown as Readonly<Record<string, readonly [Way, number, number]>>;

/** Two digits are all a guess is worth. */
const rough = (value: number): number => Number(value.toPrecision(2));
const say = (value: number): string => rough(value).toLocaleString(locale());

function distance(meters: number): string {
  if (currentLanguage() === 'en') {
    const feet = meters / 0.3048;
    return feet < 2 ? `${say(feet * 12)} in` : `${say(Math.round(feet))} ft`;
  }
  return meters < 1 ? `${say(meters * 100)} cm` : `${say(meters)} m`;
}

function weight(kilograms: number): string {
  if (currentLanguage() === 'en') {
    const pounds = kilograms / 0.4536;
    return pounds < 1 ? `${say(pounds * 16)} oz` : `${say(pounds)} lb`;
  }
  if (kilograms < 1) return `${say(kilograms * 1000)} g`;
  return kilograms < 1000 ? `${say(kilograms)} kg` : `${say(kilograms / 1000)} ton`;
}

/** What a creature looks like it is: the Beast a Druid has become, or the monster; null for the characters themselves. */
export const kindOf = (fighter: Creature): string | null => fighter.form?.index ?? (fighter.kind === 'monster' ? fighter.ref : null);

/** How big and how heavy it seems, as rows of a name and a value. */
export function measuresOf(index: string): Array<[name: string, value: string]> {
  const known = MEASURES[index];
  if (!known) return [];
  const [way, meters, kilograms] = known;
  return [
    [WAY_NAMES[way], t('yaklaşık {amount}', { amount: distance(meters) })],
    [t('Ağırlığı'), kilograms === 0 ? t('yok gibi') : t('yaklaşık {amount}', { amount: weight(kilograms) })],
  ];
}

const FRACTIONS: Readonly<Record<number, string>> = { 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' };

/** The Challenge Rating of a monster as the rules write it; null for what has none, such as a creature a spell calls. */
export function challengeOf(index: string): string | null {
  const rating = (challenge as Readonly<Record<string, number>>)[index];
  return rating === undefined ? null : (FRACTIONS[rating] ?? String(rating));
}

/** How dangerous an enemy is, for the turn order; the party's own creatures have no need of it. */
export function challengeText(fighter: Creature): string | null {
  const index = fighter.side === 'enemy' ? kindOf(fighter) : null;
  return index && challengeOf(index);
}

let texts: Promise<Readonly<Record<string, string>>> | undefined;

/** Loaded with the first creature somebody looks at. */
const allLooks = () => (texts ??= (currentLanguage() === 'en' ? import('./en/looks.json') : import('./tr/looks.json')).then((file) => file.default));

/** A sentence or two on what the eye sees; null until it is here, and when there is none. */
export function useLook(index: string | null): string | null {
  const [looks, setLooks] = useState<Readonly<Record<string, string>> | null>(null);
  useEffect(() => {
    let wanted = true;
    // Without the text the card still tells the size.
    allLooks().then((all) => wanted && setLooks(all), () => (texts = undefined));
    return () => {
      wanted = false;
    };
  }, []);
  return (index && looks?.[index]) || null;
}
