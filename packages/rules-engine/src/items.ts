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
}

/** Drinking a potion, or giving it to someone within 5 feet, is a Bonus Action. */
const potion = (name: string): ItemUse => ({ name, cost: 'bonus', aim: 'drink' });
const thrown = (name: string, feet = 20): ItemUse => ({ name, cost: 'attack', aim: 'throw', feet });

export const ITEM_USES = {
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
  'elixir-of-health': potion('Elixir of Health'),
  antitoxin: { name: 'Antitoxin', cost: 'bonus', aim: 'self' },
  'poison-basic': { name: 'Poison, Basic', cost: 'bonus', aim: 'self' },
  acid: thrown('Acid'),
  'alchemists-fire': thrown("Alchemist's Fire"),
  'holy-water': thrown('Holy Water'),
  oil: thrown('Oil'),
  net: thrown('Net', 15),
  'healers-kit': { name: "Healer's Kit", cost: 'action', aim: 'tend', kept: true },
} as const satisfies Record<string, ItemUse>;

export type UsableItem = keyof typeof ITEM_USES;

export const itemUse = (index: string): ItemUse | undefined => (ITEM_USES as Record<string, ItemUse>)[index];

/** Entries of the rule data that stand for several items: the one a character gets. */
const STANDS_FOR: Record<string, UsableItem> = { 'potions-of-healing': 'potion-of-healing' };

/** The index an item is carried under. */
export const itemIndex = (index: string): string => STANDS_FOR[index] ?? index;
