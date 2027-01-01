import { coins, coinsText, COMPONENT_ITEMS, SPELL_MATERIALS, SPELL_SCROLL, asCarried, castingAt, classesOf, itemKey, itemTitle, itemUse, gearSummary, magicShield, missingMaterial, scrollOf, spellbookOf, type Character, type Content, type InventoryItem, type Rng } from '@dnd/rules-engine';
import type { ShopKind, ShopPrices, ShopView, WareGroup, WareView } from '@dnd/shared';
import { allComponents, allEquipment, allSpells, findEquipment, findSpell, loadSrd, type EquipmentDef } from '@dnd/srd-data';

/**
 * Sellers and what they have. The GM says who sells and what kind of seller
 * it is; everything else is decided here: what lies on the counter, which
 * special pieces a party of this level is offered, and what each thing costs.
 * The prices are the rulebook's, so nobody has to make one up.
 */

/** A special piece a seller has only so many of. */
export interface Special {
  index: string;
  base?: string;
  left: number;
  /** Put there by the Game Master. */
  set?: true;
}

/** A seller the party has met. Its plain wares follow from its kind; the special ones were drawn once and stay. */
export interface Shop {
  id: string;
  seller: string;
  kind: ShopKind;
  prices: ShopPrices;
  /** The tier of play the special wares were drawn for: a party that outgrows it finds new ones. */
  tier: number;
  special: Special[];
  /** A peddler carries only a handful of plain things: these. */
  carried?: string[];
  /** What the Game Master changed by hand: the price asked for a ware, by its key, the plain wares taken off the counter, and those added to it. */
  asked?: Record<string, number>;
  gone?: string[];
  added?: string[];
}

export interface Shops {
  /** The number of the next seller. */
  next: number;
  /** The id of the seller whose wares are laid out. */
  open: string | null;
  /** GM turns told since the wares were laid out or last traded in. */
  idle: number;
  known: Shop[];
}

export const NO_SHOPS: Shops = { next: 1, open: null, idle: 0, known: [] };

/** How many sellers the game remembers; the one met longest ago is forgotten first. */
export const SHOPS_KEPT = 20;
/** A shop nobody trades in closes after this many GM turns, should the GM forget to say that the party left. */
export const SHOP_WAITS = 4;

/** Two names are the same seller whatever the letter case, the accents and the spacing. */
export const sellerKey = (name: string): string =>
  name
    .trim()
    .toLocaleLowerCase('tr')
    // "MIRZA" and "Mirza": Turkish has two letters i, and players type either.
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');

/* ------------------------------ what things are worth ------------------------------ */

/** "Magic Item Rarities and Values" of the rules, in GP. */
export const RARITY_GP: Readonly<Record<string, number>> = { common: 100, uncommon: 400, rare: 4000, 'very-rare': 40000, legendary: 200000 };

/** The stronger Potions of Healing, which the rule data lists in one entry and the engine carries under indexes of its own. */
const HEALING_RARITY: Readonly<Record<string, string>> = {
  'potion-of-healing-greater': 'uncommon',
  'potion-of-healing-superior': 'rare',
  'potion-of-healing-supreme': 'very-rare',
};

/** The shelf of the rule data each magic item lies on: "potions", "weapons", "rings". */
let shelves: Map<string, string> | undefined;
const shelfOf = (index: string): string | undefined => {
  shelves ??= new Map(loadSrd('magic-items').map((entry) => [entry.index, String((entry.equipment_category as { index?: string } | undefined)?.index ?? '')]));
  return shelves.get(index);
};

/** Used up when used: the rules halve the value of such an item. */
const consumable = (index: string): boolean =>
  index in HEALING_RARITY || shelfOf(index) === 'potions' || /^(?:ammunition|bead|candle|dust|elemental-gem|feather-token|marvelous-pigments|sovereign-glue|universal-solvent)-?/.test(index);

/** How rare the piece is. A Spell Scroll is as rare as the level of its spell makes it. */
export const rarityOf = (item: Pick<InventoryItem, 'index' | 'base'>, content: Content): string | undefined =>
  scrollOf(item, content)?.rarity ?? HEALING_RARITY[item.index] ?? content.magicItem?.(item.index)?.rarity;

/** The equipment list prices the two cheapest Spell Scrolls itself: a cantrip's and a level 1 spell's. */
const SCROLL_GP: readonly number[] = [30, 50];

/**
 * What one piece is worth by the rules, in GP: the price of the equipment
 * list; for a magic item the value of its rarity, half of it for one that is
 * used up, and the price of the plain piece it is made from on top; for a
 * thing of the story's own what the dice said when it was found. Nothing for
 * what has no price, such as an Artifact.
 */
export function worthOf(item: Pick<InventoryItem, 'index' | 'base' | 'gp'>, content: Content): number | undefined {
  if (item.gp !== undefined) return item.gp;
  const gear = findEquipment(item.index);
  if (gear) return gear.costGp / (gear.bundleSize ?? 1);
  const scroll = scrollOf(item, content);
  if (scroll && SCROLL_GP[scroll.level] !== undefined) return SCROLL_GP[scroll.level];
  const value = RARITY_GP[rarityOf(item, content) ?? ''];
  if (value === undefined) return undefined;
  // A scroll is used up when it is read.
  if (scroll) return value / 2;
  const bases = content.magicItem?.(item.index)?.bases;
  const made = item.base ?? (bases?.length === 1 ? bases[0] : undefined);
  return (consumable(item.index) ? value / 2 : value) + (made ? (findEquipment(made)?.costGp ?? 0) : 0);
}

const FACTOR: Readonly<Record<ShopPrices, number>> = { low: 0.8, fair: 1, high: 1.25 };

/** A Material component with a price: there for tables with the spell components rule. */
const isComponent = (index: string): boolean => Object.hasOwn(COMPONENT_ITEMS, index);
/** Gems are valuables: they keep their full worth in a sale, as the rules have it. */
const isGem = (index: string): boolean => COMPONENT_ITEMS[index]?.kinds.includes('gem') ?? false;

/** The price a seller asks for one purchase, and never nothing: whole GP, or with `silver` whole SP. */
export const askedFor = (worth: number, bundle: number, prices: ShopPrices, silver = false): number => {
  const price = worth * bundle * FACTOR[prices];
  return silver ? Math.max(0.1, coins(price)) : Math.max(1, Math.round(price));
};

/**
 * What a seller pays for one piece: half its price, as the rules have it for
 * equipment; the full worth of a gem, and of a thing of the story's own, which
 * is a valuable too. Rounded down to whole GP, or with `silver` to whole SP, so
 * the cheapest things fetch nothing.
 */
export function paidFor(item: Pick<InventoryItem, 'index' | 'base' | 'gp'>, content: Content, silver = false): number {
  const worth = worthOf(item, content);
  if (worth === undefined) return 0;
  const paid = item.gp !== undefined || isGem(item.index) ? worth : worth / 2;
  // A hair above the sum, for the fractions a computer cannot hold.
  return silver ? Math.floor(paid * 10 + 1e-6) / 10 : Math.floor(paid);
}

/** Why a character cannot sell its last piece of a thing: it has it on, is bound to it, or made it to last a day. */
export function keptFromSale(character: Character, key: string, content: Content): string | undefined {
  if (character.equipped.armor === key || character.equipped.worn?.includes(key)) return 'worn';
  if (key === 'shield' && character.equipped.shield && magicShield(character, content) === undefined) return 'worn';
  if (character.attuned?.includes(key) || character.attuning?.includes(key)) return 'attuned';
  if (character.crafting?.item === key) return 'crafted';
  return undefined;
}

/* ------------------------------ what a seller has ------------------------------ */

/** Not on any counter: firearms, and the two Spell Scrolls of the equipment list, which name no spell. A scroll for sale is the magic item with its spell (`drawScrolls`). */
const NOT_SOLD = new Set(['musket', 'pistol', 'bullets-firearm', 'spell-scroll-cantrip', 'spell-scroll-level-1']);

const among = (...indexes: string[]) => (gear: EquipmentDef): boolean => indexes.includes(gear.index);
const shelved = (...categories: string[]) => (gear: EquipmentDef): boolean => categories.some((category) => gear.categories.includes(category));
const either = (...tests: Array<(gear: EquipmentDef) => boolean>) => (gear: EquipmentDef): boolean => tests.some((test) => test(gear));

const GENERAL = (gear: EquipmentDef): boolean =>
  gear.kind === 'pack' || gear.kind === 'ammunition' || (gear.kind === 'gear' && gear.index !== 'poison-basic') || (gear.kind === 'tool' && gear.index !== 'poisoners-kit') || gear.categories.includes('simple-weapons');

/** The plain wares of each kind of seller, out of the equipment list of the rules. */
const PLAIN: Readonly<Record<ShopKind, (gear: EquipmentDef) => boolean>> = {
  general: GENERAL,
  smith: either((gear) => gear.kind === 'weapon' || gear.kind === 'armor' || gear.kind === 'ammunition', among('smiths-tools', 'quiver', 'case-crossbow-bolt')),
  alchemist: among('acid', 'alchemists-fire', 'antitoxin', 'healers-kit', 'potion-of-healing', 'poison-basic', 'oil', 'perfume', 'vial', 'flask', 'bottle-glass', 'component-pouch', 'alchemists-supplies', 'herbalism-kit', 'poisoners-kit', 'brewers-supplies'),
  magic: either(shelved('arcane-foci', 'druidic-foci'), among('component-pouch', 'spellbook', 'ink', 'ink-pen', 'paper', 'parchment', 'book', 'case-map-or-scroll', 'candle', 'potion-of-healing')),
  temple: either(shelved('holy-symbols'), among('holy-water', 'healers-kit', 'potion-of-healing', 'antitoxin', 'candle', 'robe', 'priests-pack')),
  peddler: (gear) => GENERAL(gear) && gear.costGp <= PEDDLER_GP,
};

/** The highest level of the spells a party in each tier of play casts: what they call for is on the counters. */
const TIER_SPELLS: readonly [number, number, number, number] = [2, 5, 8, 9];

interface Component {
  gear: EquipmentDef;
  /** The lowest level of the spells it is the fitting component of, and the classes that cast one of them. */
  level: number;
  classes: ReadonlySet<string>;
}

let components: Component[] | undefined;
/**
 * The Material components with a price, each with the spells it is made for:
 * those it is the cheapest piece for. A Diamond worth 5,000 GP would do for a
 * Chromatic Orb too, but nobody stocks it for that.
 */
const componentShelf = (): Component[] =>
  (components ??= allComponents().map((gear) => {
    const spells = Object.entries(SPELL_MATERIALS).flatMap(([spell, parts]) => (parts.some((part) => missingMaterial(part).item === gear.index) ? (findSpell(spell) ?? []) : []));
    return { gear, level: Math.min(...spells.map((spell) => spell.level)), classes: new Set(spells.flatMap((spell) => spell.classes)) };
  }));

/** What is weighed or measured out, which an alchemist has: dusts, powders, incense, inks and oils. */
const MEASURED = /dust|powder|incense|ink|oil/;

/** Which Material components each kind of seller has, once a party of its tier casts what they are for. */
const COMPONENTS: Readonly<Partial<Record<ShopKind, (component: Component) => boolean>>> = {
  magic: () => true,
  temple: ({ classes }) => classes.has('cleric') || classes.has('paladin'),
  alchemist: ({ gear }) => MEASURED.test(gear.index),
};

/**
 * The Material components on a seller's counter at a table with the spell
 * components rule. They follow from the kind of seller and the tier it is
 * stocked for and are never drawn, so a seller's other wares are the same with
 * and without the rule, and one met before the rule began has them as well.
 */
const componentsOf = ({ kind, tier }: Shop): EquipmentDef[] =>
  componentShelf().flatMap((component) => (component.level <= TIER_SPELLS[tier - 1]! && COMPONENTS[kind]?.(component) ? [component.gear] : []));

/** The dearest plain thing a peddler carries, and how many kinds of them. */
const PEDDLER_GP = 50;
const PEDDLER_WARES = 12;

type Draw = Readonly<Partial<Record<'common' | 'uncommon' | 'rare' | 'very-rare', number>>>;

/**
 * The special wares of each kind of seller: the shelves of the rule data they
 * come from, how many of each rarity a party is offered in each tier of play
 * (levels 1-4, 5-10, 11-16, 17 and up), and how many of the stronger Potions
 * of Healing stand beside them. Legendary items are never for sale.
 */
const SPECIAL: Readonly<Record<ShopKind, { shelves: readonly string[]; draws: readonly [Draw, Draw, Draw, Draw]; healing: readonly [number, number, number, number]; scrolls?: { count: number; lists?: readonly string[] } }>> = {
  general: { shelves: [], draws: [{}, {}, {}, {}], healing: [0, 0, 0, 0] },
  smith: { shelves: ['weapons', 'armor'], draws: [{ uncommon: 1 }, { uncommon: 2, rare: 1 }, { uncommon: 2, rare: 2, 'very-rare': 1 }, { uncommon: 1, rare: 2, 'very-rare': 2 }], healing: [0, 0, 0, 0] },
  alchemist: { shelves: ['potions'], draws: [{ common: 1, uncommon: 2 }, { uncommon: 3, rare: 2 }, { uncommon: 2, rare: 3, 'very-rare': 1 }, { uncommon: 1, rare: 3, 'very-rare': 2 }], healing: [1, 2, 3, 3] },
  magic: { shelves: ['wondrous-items', 'rings', 'wands', 'staffs'], draws: [{ common: 1, uncommon: 3 }, { uncommon: 4, rare: 2 }, { uncommon: 3, rare: 3, 'very-rare': 1 }, { uncommon: 2, rare: 3, 'very-rare': 2 }], healing: [0, 1, 1, 2], scrolls: { count: 4 } },
  temple: { shelves: [], draws: [{}, {}, {}, {}], healing: [1, 2, 3, 3], scrolls: { count: 2, lists: ['cleric', 'paladin'] } },
  peddler: { shelves: ['potions', 'wondrous-items', 'rings', 'weapons'], draws: [{ uncommon: 1 }, { uncommon: 1, rare: 1 }, { rare: 2 }, { rare: 1, 'very-rare': 1 }], healing: [1, 1, 1, 1], scrolls: { count: 1 } },
};

/** The levels of the spells on the Spell Scrolls a seller has, by the tier it is stocked for: one is drawn for each scroll. */
const SCROLL_LEVELS: readonly [readonly number[], readonly number[], readonly number[], readonly number[]] = [[0, 1, 1], [1, 2, 3], [2, 3, 4, 5], [3, 4, 5, 6]];

/** The stronger Potions of Healing a seller has by the tier it is stocked for: so many kinds, and how many flasks of each. */
const HEALING_STOCK: ReadonlyArray<readonly [string, number]> = [
  ['potion-of-healing-greater', 3],
  ['potion-of-healing-superior', 2],
  ['potion-of-healing-supreme', 1],
];

/** Never drawn: what harms its buyer without saying so, and magic ammunition, which is sold by the piece at the price of a potion. */
const NOT_DRAWN = /^(?:ammunition-|armor-of-vulnerability|bag-of-devouring|berserker-axe|demon-armor|potion-of-poison|shield-of-missile-attraction)/;

/** The tier of play a party of this level is in: 1 for levels 1-4, 2 for 5-10, 3 for 11-16, 4 from 17 on. */
export const tierOf = (level: number): number => (level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1);

/** The tier the living party plays in, by its average level. */
export function partyTier(party: readonly Character[]): number {
  const living = party.filter((character) => !character.dead);
  const levels = (living.length > 0 ? living : party).map((character) => character.build.level);
  return tierOf(levels.length > 0 ? Math.floor(levels.reduce((sum, level) => sum + level, 0) / levels.length) : 1);
}

/** One of `count` things, by the game's dice. */
const drawn = (rng: Rng, count: number): number => (count > 1 ? rng.die(count) - 1 : 0);

/** So many of the list, in no order, without taking one twice. */
function some<T>(rng: Rng, list: readonly T[], count: number): T[] {
  const left = [...list];
  const taken: T[] = [];
  while (taken.length < count && left.length > 0) taken.push(...left.splice(drawn(rng, left.length), 1));
  return taken;
}

/**
 * The magic items of a rarity on the given shelves, family by family: an item
 * that comes in several kinds (a Ring of Resistance for each damage type) is
 * one thing to draw among the others, and its kind is drawn after it.
 */
function families(rarity: string, shelves: readonly string[], content: Content): string[][] {
  return loadSrd('magic-items')
    .filter((entry) => entry.variant !== true)
    .map((entry) =>
      [entry.index, ...((entry.variants as Array<{ index: string }> | undefined) ?? []).map((kind) => kind.index)].filter(
        (index) => content.magicItem?.(index)?.rarity === rarity && shelves.includes(shelfOf(index) ?? '') && !NOT_DRAWN.test(index),
      ),
    )
    .filter((family) => family.length > 0);
}

/** The special wares a seller of this kind offers a party in this tier. Magic arms and armor are of a kind someone in the party uses. */
export function drawSpecial(kind: ShopKind, tier: number, party: readonly Character[], content: Content, rng: Rng): Special[] {
  const { shelves, draws, healing } = SPECIAL[kind];
  const special: Special[] = HEALING_STOCK.slice(0, healing[tier - 1]).map(([index, left]) => ({ index, left }));
  const living = party.filter((character) => !character.dead);
  for (const [rarity, count] of Object.entries(draws[tier - 1]!)) {
    for (const family of some(rng, families(rarity, shelves, content), count)) {
      const index = family[drawn(rng, family.length)]!;
      // A buyer is found for it sooner when someone fights in the piece it is made from.
      const piece = living.length > 0 ? asCarried(living[drawn(rng, living.length)]!, { index }, content, { companions: living }) : asCarried(BLANK, { index }, content, { companions: [] });
      if (special.some((other) => itemKey(other) === itemKey(piece))) continue;
      special.push({ ...piece, left: consumable(index) ? 2 : 1 });
    }
  }
  // The scrolls come last, so that a seller's other wares are the same with and without them.
  const { scrolls } = SPECIAL[kind];
  return scrolls ? [...special, ...drawScrolls(scrolls.count, tier, scrolls.lists, living, rng)] : special;
}

/**
 * The Spell Scrolls a seller has: so many, each of a spell of a level that
 * fits the tier. Where someone in the party can read scrolls, they are of
 * spells of those spell lists, and a Wizard is not offered what its spellbook
 * holds already. `lists`: the seller has only spells of these class lists.
 */
function drawScrolls(count: number, tier: number, lists: readonly string[] | undefined, party: readonly Character[], rng: Rng): Special[] {
  const readers = party.flatMap((character) => classesOf(character.build)).flatMap((part) => castingAt(part.classId, part.level, part.subclassId)?.list ?? []);
  const known = new Set(party.flatMap((character) => spellbookOf(character.build)));
  const sold = allSpells().filter((spell) => !known.has(spell.index) && (!lists || spell.classes.some((id) => lists.includes(id))));
  const scrolls: Special[] = [];
  for (let drawing = 0; drawing < count; drawing++) {
    const levels = SCROLL_LEVELS[tier - 1]!;
    const level = levels[drawn(rng, levels.length)]!;
    const ofLevel = sold.filter((spell) => spell.level === level && !scrolls.some((other) => other.base === spell.index));
    const wanted = ofLevel.filter((spell) => spell.classes.some((id) => readers.includes(id as never)));
    const pool = wanted.length > 0 ? wanted : ofLevel;
    if (pool.length > 0) scrolls.push({ index: SPELL_SCROLL, base: pool[drawn(rng, pool.length)]!.index, left: 1 });
  }
  return scrolls;
}

/** Nobody: where there is no party to fit a piece to, it is made from the first plain piece it can be. */
const BLANK = { inventory: [], equipped: { shield: false } } as unknown as Character;

/** The handful of plain things a peddler has along. */
export const drawCarried = (rng: Rng): string[] =>
  some(
    rng,
    allEquipment().filter((gear) => PLAIN.peddler(gear) && !NOT_SOLD.has(gear.index) && gear.index !== 'potion-of-healing'),
    PEDDLER_WARES,
  ).map((gear) => gear.index);

const PLAIN_GROUP: Readonly<Record<EquipmentDef['kind'], WareGroup>> = { weapon: 'weapon', armor: 'armor', tool: 'tool', pack: 'pack', ammunition: 'ammunition', gear: 'gear' };
const GROUP_ORDER: readonly WareGroup[] = ['magic', 'potion', 'weapon', 'armor', 'ammunition', 'gear', 'tool', 'pack'];
const title = (rarity: string): string => rarity.replace(/(^|-)(\w)/g, (_all, gap: string, letter: string) => `${gap ? ' ' : ''}${letter.toUpperCase()}`);

function plainWare(gear: EquipmentDef, prices: ShopPrices, silver: boolean): WareView {
  const bundle = gear.bundleSize ?? 1;
  return {
    key: gear.index,
    index: gear.index,
    name: gear.name,
    group: itemUse(gear.index)?.aim === 'drink' ? 'potion' : PLAIN_GROUP[gear.kind],
    // No haggling over a gem: it could be sold again at a profit.
    price: askedFor(gear.costGp / bundle, bundle, prices === 'low' && isGem(gear.index) ? 'fair' : prices, silver),
    ...(bundle > 1 ? { bundle } : {}),
  };
}

function specialWare(piece: Special, prices: ShopPrices, content: Content, silver: boolean): WareView | undefined {
  if (piece.left <= 0) return undefined;
  // A plain thing the Game Master has only so many of.
  const gear = findEquipment(piece.index);
  if (gear) return { ...plainWare(gear, prices, silver), left: piece.left };
  // What has no price in the rules, such as an Artifact, was given one by the Game Master.
  const worth = worthOf(piece, content) ?? (piece.set ? 1 : undefined);
  if (worth === undefined) return undefined;
  const def = content.magicItem?.(piece.index);
  const scroll = scrollOf(piece, content);
  return {
    key: itemKey(piece),
    index: piece.index,
    ...(piece.base ? { base: piece.base } : {}),
    name: itemTitle(piece, content),
    group: shelfOf(piece.index) === 'potions' || piece.index in HEALING_RARITY ? 'potion' : 'magic',
    price: askedFor(worth, 1, prices, silver),
    left: piece.left,
    magic: { rarity: rarityOf(piece, content) ?? 'common', attunement: def?.attunement !== undefined, summary: scroll ? scrollSummary(scroll) : def ? gearSummary(def) : [] },
  };
}

/** What a Spell Scroll is, in a line, for whoever shows it on a counter. */
const scrollSummary = (scroll: NonNullable<ReturnType<typeof scrollOf>>): string[] => [
  `${scroll.level > 0 ? `Level ${scroll.level} spell` : 'Cantrip'}, save DC ${scroll.dc}, +${scroll.attack} to hit`,
  `Read by: ${scroll.classes.map((id) => id.charAt(0).toUpperCase() + id.slice(1)).join(', ')}`,
];

/** What of a table's rules changes a counter. */
export interface Counting {
  components?: boolean;
  silver?: boolean;
}

/** Everything the seller has, the special pieces first, each shelf by price. `components`: the table plays with the spell components rule; `silver`: it counts Silver Pieces. */
export function waresOf(shop: Shop, content: Content, { components = false, silver = false }: Counting = {}): WareView[] {
  const sold = shop.kind === 'peddler' ? (gear: EquipmentDef) => gear.index === 'potion-of-healing' || (shop.carried ?? []).includes(gear.index) : PLAIN[shop.kind];
  const stocked = new Set(components ? componentsOf(shop) : []);
  const plain = [...allEquipment(), ...allComponents()]
    .filter((gear) => shop.added?.includes(gear.index) || ((stocked.has(gear) || (!isComponent(gear.index) && sold(gear))) && !NOT_SOLD.has(gear.index) && !shop.gone?.includes(gear.index)))
    .map((gear) => plainWare(gear, shop.prices, silver));
  const special = shop.special.flatMap((piece) => specialWare(piece, shop.prices, content, silver) ?? []);
  const priced = [...special, ...plain].map((ware) => {
    const asked = shop.asked?.[ware.key];
    // A price from when the table still counted silver.
    return asked === undefined ? ware : { ...ware, price: silver ? asked : Math.ceil(asked) };
  });
  return priced.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.price - b.price || a.name.localeCompare(b.name));
}

/** The counter without this ware. */
export function withoutWare(shop: Shop, { key, index, left }: Pick<WareView, 'key' | 'index' | 'left'>): Shop {
  const { [key]: _asked, ...asked } = shop.asked ?? {};
  if (left !== undefined) return { ...shop, asked, special: shop.special.filter((piece) => itemKey(piece) !== key) };
  return { ...shop, asked, added: (shop.added ?? []).filter((one) => one !== index), gone: [...new Set([...(shop.gone ?? []), index])] };
}

/** The counter with this ware on it, at the price and in the number the Game Master says. A plain ware without a number never runs out, a magic one is a single piece. */
export function withWare(shop: Shop, piece: { index: string; base?: string }, { price, count }: { price?: number; count?: number }): Shop {
  const key = itemKey(piece);
  const held = shop.special.find((one) => itemKey(one) === key);
  const next: Shop = { ...shop, ...(price !== undefined ? { asked: { ...shop.asked, [key]: price } } : {}) };
  if (held) return count === undefined ? next : { ...next, special: shop.special.map((one) => (one === held ? { ...one, left: count, set: true } : one)) };
  if (findEquipment(piece.index) && count === undefined) return { ...next, gone: (shop.gone ?? []).filter((one) => one !== piece.index), added: [...new Set([...(shop.added ?? []), piece.index])] };
  // A plain ware that is counted from now on lies with the special ones and no longer on its shelf.
  return {
    ...next,
    special: [...shop.special, { index: piece.index, ...(piece.base ? { base: piece.base } : {}), left: count ?? 1, set: true }],
    ...(findEquipment(piece.index) ? { added: (shop.added ?? []).filter((one) => one !== piece.index), gone: [...new Set([...(shop.gone ?? []), piece.index])] } : {}),
  };
}

/** What the seller would pay each character for one piece of each thing it carries and can part with. */
export function offersFor(party: readonly Character[], content: Content, silver = false): ShopView['offers'] {
  const offers: ShopView['offers'] = {};
  for (const character of party) {
    if (character.dead) continue;
    const mine: Record<string, number> = {};
    for (const item of character.inventory) {
      const key = itemKey(item);
      const paid = paidFor(item, content, silver);
      if (item.count > 0 && paid > 0 && !(item.count === 1 && keptFromSale(character, key, content))) mine[key] = paid;
    }
    offers[character.id] = mine;
  }
  return offers;
}

export const shopView = (shop: Shop, party: readonly Character[], content: Content, counting: Counting = {}): ShopView => ({
  id: shop.id,
  seller: shop.seller,
  kind: shop.kind,
  prices: shop.prices,
  wares: waresOf(shop, content, counting),
  offers: offersFor(party, content, counting.silver),
});

/* ------------------------------ what the GM is told ------------------------------ */

const SHELF_NAMES: Readonly<Record<WareGroup, string>> = { magic: 'magic items', potion: 'potions', weapon: 'weapons', armor: 'armor and shields', ammunition: 'ammunition', gear: 'adventuring gear', tool: 'tools', pack: 'packs' };
const HOW_DEAR: Readonly<Record<ShopPrices, string>> = { low: 'a fifth below the rulebook\'s prices', fair: 'at the rulebook\'s prices', high: 'a quarter above the rulebook\'s prices' };

const priced = (ware: WareView): string => `${ware.name}${ware.bundle ? ` (${ware.bundle})` : ''} ${coinsText(ware.price)}`;

/** A few plain wares that show the range of the counter: the cheapest, the dearest and some between. */
function examples(plain: readonly WareView[], count: number): WareView[] {
  const byPrice = [...plain].sort((a, b) => a.price - b.price);
  if (byPrice.length <= count) return byPrice;
  return Array.from({ length: count }, (_unused, step) => byPrice[Math.round((step * (byPrice.length - 1)) / (count - 1))]!);
}

/** The special wares in one line, for the GM. */
export const specialLine = (wares: readonly WareView[]): string =>
  wares
    .filter((ware) => ware.left !== undefined)
    .map((ware) => `${priced(ware)}${ware.magic ? ` (${title(ware.magic.rarity)}${ware.magic.attunement ? ', Attunement' : ''})` : ''}${(ware.left ?? 1) > 1 ? `, ${ware.left} left` : ''}`)
    .join('; ');

/** What the GM is told when a seller lays out wares: enough to tell of them, not the whole list. */
export function describeShop(shop: Shop, wares: readonly WareView[], purses: string): string {
  const plain = wares.filter((ware) => ware.left === undefined);
  const shelves = GROUP_ORDER.flatMap((group) => {
    const count = plain.filter((ware) => ware.group === group).length;
    return count > 0 ? [`${count} ${SHELF_NAMES[group]}`] : [];
  });
  const special = specialLine(wares);
  const components = plain.filter((ware) => isComponent(ware.index));
  return [
    `Shop ${shop.id}: ${shop.seller} (${shop.kind}), selling ${HOW_DEAR[shop.prices]}. The players now see every ware and its price on their screens, and they buy and sell there themselves: the rules engine moves the coins and the items.`,
    plain.length > 0 ? `Plain wares, as many as anyone wants: ${shelves.join(', ')}. For example: ${examples(plain, 5).map(priced).join(', ')}.` : 'No plain wares.',
    ...(components.length > 0 ? [`Among them the priced Material components of spells: ${components.map(priced).join(', ')}.`] : []),
    special ? `Special wares, while they last: ${special}.` : 'No special wares: nothing magic is for sale here.',
    `For what the party sells, ${shop.seller} pays half the rulebook's price${components.length > 0 ? ', and the full worth of a gem' : ''}.`,
    `The party's coins: ${purses}.`,
    `Tell how ${shop.seller} shows the wares, and name the special ones with exactly these prices. Name no ware and no price that is not listed here; what a plain ware costs, the players read on their screens. When a player buys or sells in words instead, call trade.`,
  ].join('\n');
}

/** One line for the GM about the shop that is open. */
export const briefShop = (shop: Shop, wares: readonly WareView[]): string => {
  const special = specialLine(wares);
  return `Shop ${shop.id} is open: the players buy from and sell to ${shop.seller} (${shop.kind}) on their screens, and trade does it for one who says so in words.${special ? ` Special wares: ${special}.` : ''} Once the party has left ${shop.seller}, call show_wares with that seller and closed true.`;
};
