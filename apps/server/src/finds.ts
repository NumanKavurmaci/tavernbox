/**
 * What a player's character comes across because its player said so: "I open
 * the wardrobe and find an old coat". The dice decide whether there is anything
 * to it and how much it is worth; the GM gives it a name and a look, and it
 * goes into the pack only when the player takes it.
 */

export type FindTier = 'plain' | 'gear' | 'common' | 'uncommon' | 'rare';

/** Something found that waits for its player's answer. */
export interface Find {
  id: string;
  tier: FindTier;
  /** What the player said the character finds. */
  what: string;
  place: string;
  /** What an ordinary thing or a curiosity is worth. */
  gp: number;
  /** `uncommon` and `rare`: the magic items of the rules the GM picks one of. */
  offers?: string[];
  /** GM turns that have told their story since the find was rolled. */
  told?: number;
}

/**
 * How long a find waits: through the GM turn that asks whether the player
 * takes it and the one that hears the answer. Left alone after that, it is
 * gone, so that nobody hands it over later unasked.
 */
export const FIND_WAITS = 2;

export interface Finds {
  /** The number of the next find. */
  next: number;
  /** Find rolls since the last rest. */
  rolls: number;
  /** Places searched since the last Long Rest. */
  searched: string[];
  waiting: Find[];
}

export const NO_FINDS: Finds = { next: 1, rolls: 0, searched: [], waiting: [] };

/** Find rolls a party gets between two rests, by how the table set its finds. */
export const FIND_LIMITS = { few: 1, normal: 3, many: 6 } as const;
/** The dearest SRD equipment a find can be. */
export const FIND_GEAR_GP = 25;
/** What the die for the worth of a find is: an ordinary thing, and a Common curiosity. */
export const FIND_WORTH = { plain: '1d15', common: '2d10+10' } as const;
/** How many magic items a lucky find offers the GM to pick from. */
export const FIND_OFFERS = 3;

/** Two places are the same when their names are, whatever the letter case and the spacing. */
export const placeKey = (place: string): string => place.trim().toLowerCase().replace(/\s+/g, ' ');

/** What a d20 finds: nothing on 1-4, an ordinary thing on 5-16, useful gear on 17-18, a Common curiosity on 19, a magic item on 20. */
export function findTier(d20: number): FindTier | 'lucky' | undefined {
  if (d20 <= 4) return undefined;
  if (d20 <= 16) return 'plain';
  if (d20 <= 18) return 'gear';
  return d20 === 19 ? 'common' : 'lucky';
}

/** A 20 is an Uncommon magic item, and a Rare one when a second d20 shows 18 or more. */
export const luckyTier = (second: number): FindTier => (second >= 18 ? 'rare' : 'uncommon');

/** What the GM is told to do with a find. */
export function describeFind(find: Find, rolled: string): string {
  const ask = 'and ask whether they take it. Only if they say yes: give_items with';
  const head = `Find ${find.id} (${rolled}):`;
  switch (find.tier) {
    case 'plain':
      return `${head} an ordinary thing worth ${find.gp} GP. Give it a name and a look that fit "${find.what}", tell the player what it is worth ${ask} find "${find.id}" and name.`;
    case 'gear':
      return `${head} useful gear. Offer SRD equipment worth ${FIND_GEAR_GP} GP or less that fits "${find.what}", or an ordinary thing worth ${find.gp} GP, ${ask} find "${find.id}" and index (the equipment) or name (the ordinary thing).`;
    case 'common':
      return `${head} a Common curiosity worth ${find.gp} GP. Give it a name and one small, harmless property of your own that fits "${find.what}", ${ask} find "${find.id}", name and note (the property).`;
    default:
      return `${head} ${find.tier === 'rare' ? 'a Rare' : 'an Uncommon'} magic item, one of: ${(find.offers ?? []).join(', ')}. Pick the one that fits "${find.what}" best, describe it ${ask} find "${find.id}" and index.`;
  }
}

/** One line for the GM about a find that still waits. */
export const briefFind = (find: Find): string =>
  `Find ${find.id} waits for the player's answer: ${find.tier}${find.offers ? ` (${find.offers.join(', ')})` : `, worth ${find.gp} GP`}, "${find.what}" in ${find.place}.`;
