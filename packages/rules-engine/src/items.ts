/**
 * Things a creature uses up in play: a potion to drink, a flask to throw, a
 * net. This file says what the rest of the game needs to know about each one;
 * what it does to a creature is in combat/items.ts.
 */

/** 'attack' takes the place of one attack of the Attack action. */
export type ItemCost = 'action' | 'bonus' | 'attack';

/**
 * Who an item is used on. 'drink': the user, or a friend within 5 feet it is
 * given to. 'self': the user alone. 'throw': a creature within `feet`. 'tend':
 * a friend within 5 feet who lies at 0 Hit Points.
 */
export type ItemAim = 'drink' | 'self' | 'throw' | 'tend';

export interface ItemUse {
  name: string;
  cost: ItemCost;
  aim: ItemAim;
  /** With 'throw': how far it flies, in feet. */
  feet?: number;
  /** Using it does not use it up: the ten uses of a Healer's Kit are not counted. */
  kept?: true;
  /** What it does is told in the story: the rules take the item and the action, and the GM says what comes of it. */
  told?: true;
  /** A spell made it, and it is gone with the day: midnight takes what is left of it, or the Long Rest where no clock runs. */
  fades?: true;
}

/** Drinking a potion, or giving it to someone within 5 feet, is a Bonus Action. */
const potion = (name: string): ItemUse => ({ name, cost: 'bonus', aim: 'drink' });
const thrown = (name: string, feet = 20): ItemUse => ({ name, cost: 'attack', aim: 'throw', feet });
/** A potion whose effect the rules do not play. */
const toldPotion = (name: string): ItemUse => ({ ...potion(name), told: true });
/** A thing its user sets off with a Magic or Utilize action, for the story to tell of. */
const toldUse = (name: string): ItemUse => ({ name, cost: 'action', aim: 'self', told: true });
/** The Strength each Potion of Giant Strength gives for an hour, by the giant it is named for. */
export const GIANT_STRENGTH = { hill: 21, frost: 23, stone: 23, fire: 25, cloud: 27, storm: 29 } as const;
export type Giant = keyof typeof GIANT_STRENGTH;
const giantPotion = (kind: Giant): string => `Potion of ${kind.charAt(0).toUpperCase()}${kind.slice(1)} Giant Strength`;
const giants = (): Record<`potion-of-giant-strength-${Giant}`, ItemUse> =>
  Object.fromEntries(Object.keys(GIANT_STRENGTH).map((kind) => [`potion-of-giant-strength-${kind}`, potion(giantPotion(kind as Giant))])) as Record<`potion-of-giant-strength-${Giant}`, ItemUse>;

const PLAYED_USES = {
  'potion-of-healing': potion('Potion of Healing'),
  'potion-of-healing-greater': potion('Potion of Healing (Greater)'),
  'potion-of-healing-superior': potion('Potion of Healing (Superior)'),
  'potion-of-healing-supreme': potion('Potion of Healing (Supreme)'),
  'potion-of-heroism': potion('Potion of Heroism'),
  'potion-of-speed': potion('Potion of Speed'),
  'potion-of-invulnerability': potion('Potion of Invulnerability'),
  'potion-of-resistance': potion('Potion of Resistance'),
  'potion-of-invisibility': potion('Potion of Invisibility'),
  'potion-of-flying': potion('Potion of Flying'),
  'potion-of-poison': potion('Potion of Poison'),
  'potion-of-vitality': potion('Potion of Vitality'),
  'potion-of-water-breathing': potion('Potion of Water Breathing'),
  ...giants(),
  'potion-of-growth': potion('Potion of Growth'),
  'potion-of-diminution': potion('Potion of Diminution'),
  'potion-of-gaseous-form': potion('Potion of Gaseous Form'),
  // Thrown up to 60 feet: it bursts in a 10-foot sphere of force.
  'bead-of-force': { name: 'Bead of Force', cost: 'action', aim: 'throw', feet: 60 },
  // Thrown into the air over its user: whoever stands within 10 feet is hidden with them.
  'dust-of-disappearance': { name: 'Dust of Disappearance', cost: 'action', aim: 'self' },
  'elixir-of-health': potion('Elixir of Health'),
  antitoxin: { name: 'Antitoxin', cost: 'bonus', aim: 'self' },
  'poison-basic': { name: 'Poison, Basic', cost: 'bonus', aim: 'self' },
  acid: thrown('Acid'),
  'alchemists-fire': thrown("Alchemist's Fire"),
  'holy-water': thrown('Holy Water'),
  oil: thrown('Oil'),
  net: thrown('Net', 15),
  'healers-kit': { name: "Healer's Kit", cost: 'action', aim: 'tend', kept: true },
  // A berry of the Goodberry spell: whoever holds it eats it with a Bonus Action.
  goodberry: { name: 'Goodberry', cost: 'bonus', aim: 'self', fades: true },
} as const satisfies Record<string, ItemUse>;

/** What the rules do not play: drunk or set off, it is gone, and the GM tells what it does. */
const TOLD_USES = {
  'potion-of-animal-friendship': toldPotion('Potion of Animal Friendship'),
  'potion-of-clairvoyance': toldPotion('Potion of Clairvoyance'),
  'potion-of-climbing': toldPotion('Potion of Climbing'),
  'potion-of-longevity': toldPotion('Potion of Longevity'),
  'potion-of-mind-reading': toldPotion('Potion of Mind Reading'),
  'philter-of-love': toldPotion('Philter of Love'),
  'bead-of-nourishment': toldUse('Bead of Nourishment'),
  'dust-of-dryness': toldUse('Dust of Dryness'),
  'dust-of-sneezing-and-choking': toldUse('Dust of Sneezing and Choking'),
} as const satisfies Record<string, ItemUse>;

export type ToldItem = keyof typeof TOLD_USES;
/** The items the rules use up and leave to the story. */
export const TOLD_ITEMS = Object.keys(TOLD_USES) as ToldItem[];

export const ITEM_USES = { ...PLAYED_USES, ...TOLD_USES };

export type UsableItem = keyof typeof ITEM_USES;

export const itemUse = (index: string): ItemUse | undefined => (ITEM_USES as Record<string, ItemUse>)[index];

/** Entries of the rule data that stand for several items: the one a character gets. */
const STANDS_FOR: Record<string, UsableItem> = { 'potions-of-healing': 'potion-of-healing' };

/** The index an item is carried under. */
export const itemIndex = (index: string): string => STANDS_FOR[index] ?? index;

/* ------------------------------ lights ------------------------------ */

/** A light a creature carries: Bright Light within `bright` feet of it and Dim Light for `dim` feet beyond. */
export interface Glow {
  name: string;
  bright: number;
  dim: number;
}

/** A light source in a character's pack: `item` is what the pack holds it as. */
export interface Lamp extends Glow {
  item: string;
}

const TORCH: Glow = { name: 'Torch', bright: 20, dim: 20 };
const LAMP: Glow = { name: 'Lamp', bright: 15, dim: 30 };
const HOODED_LANTERN: Glow = { name: 'Hooded Lantern', bright: 30, dim: 30 };
/** Its light is a Cone; whoever carries it turns it where it is needed, so it counts all around. */
const BULLSEYE_LANTERN: Glow = { name: 'Bullseye Lantern', bright: 60, dim: 60 };

/**
 * What sheds light when it is lit, and how far. A pack stands for the best
 * light packed in it. Nothing burns down: a fight is over long before a Torch
 * is, and nobody counts the Oil of a Lamp.
 */
export const LIGHT_SOURCES: Readonly<Record<string, Glow>> = {
  candle: { name: 'Candle', bright: 5, dim: 5 },
  torch: TORCH,
  lamp: LAMP,
  'lantern-hooded': HOODED_LANTERN,
  'lantern-bullseye': BULLSEYE_LANTERN,
  'burglars-pack': HOODED_LANTERN,
  'diplomat-pack': LAMP,
  'dungeoneer-pack': TORCH,
  'entertainers-pack': BULLSEYE_LANTERN,
  'explorers-pack': TORCH,
  'priests-pack': LAMP,
  'scholars-pack': LAMP,
};

/** The light among these things that reaches farthest. */
export function bestLight(items: readonly string[]): Lamp | undefined {
  return items
    .flatMap((item): Lamp[] => (LIGHT_SOURCES[item] ? [{ item, ...LIGHT_SOURCES[item]! }] : []))
    .sort((a, b) => b.bright + b.dim - (a.bright + a.dim) || b.bright - a.bright)[0];
}
