/**
 * A seller's wares as the players see them. The GM opens a shop; the rules
 * stock it for the party's level and set every price, and the players buy and
 * sell with the "buy" and "sell" messages.
 */

/** What kind of seller it is: that decides what lies on the counter. */
export const SHOP_KINDS = ['general', 'smith', 'alchemist', 'magic', 'temple', 'peddler'] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];

/** How dear the seller is: the rulebook's prices, a fifth below them or a quarter above. */
export const SHOP_PRICES = ['low', 'fair', 'high'] as const;
export type ShopPrices = (typeof SHOP_PRICES)[number];

/** The shelf a ware lies on, for whoever groups the list. */
export const WARE_GROUPS = ['magic', 'potion', 'weapon', 'armor', 'ammunition', 'gear', 'tool', 'pack'] as const;
export type WareGroup = (typeof WARE_GROUPS)[number];

/** One thing for sale. */
export interface WareView {
  /** What names the ware in the "buy" message: its index, or for a magic item made from a plain piece both ("weapon-1:longsword"). It is the `key` the thing has in a bag afterwards. */
  key: string;
  /** The index of the rule data, for the picture and the description. */
  index: string;
  /** For a magic item made from a plain piece: that piece ("longsword"). */
  base?: string;
  name: string;
  group: WareGroup;
  /** What one purchase costs, in whole GP. */
  price: number;
  /** How many pieces one purchase puts into the bag, where it is more than one: 20 for Arrows. */
  bundle?: number;
  /** How many purchases are left. Absent for what the seller has plenty of. */
  left?: number;
  /** A magic item: how rare it is, whether it asks for Attunement, and what it gives in the rulebook's words (empty where the GM tells what it does). */
  magic?: { rarity: string; attunement: boolean; summary: string[] };
}

/** The seller the party stands in front of. */
export interface ShopView {
  /** "s1", "s2": a seller keeps its id and its wares while the party knows it. */
  id: string;
  /** The seller's name in the story. */
  seller: string;
  kind: ShopKind;
  prices: ShopPrices;
  wares: WareView[];
  /**
   * What the seller pays for one piece of what the characters carry:
   * character id, then the `key` of the bag entry, then whole GP. A thing
   * that is not listed is not bought: it is worth too little, or it is worn,
   * held by Attunement or made to last a day.
   */
  offers: Record<string, Record<string, number>>;
}
