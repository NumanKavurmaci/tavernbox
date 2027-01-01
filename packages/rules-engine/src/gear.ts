import type { Character, CharacterSheet } from './character.ts';
import type { InventoryItem } from './classes.ts';
import { SIZES, type ArmorDef, type Content, type ItemCast, type ItemPower, type MagicItemDef, type MagicSlot, type Size, type StoredSpell, type WeaponDef, type WeaponMagic, type WeaponRider } from './content.ts';
import { ABILITY_NAMES, type Ability } from './abilities.ts';
import { rollDice } from './dice.ts';
import { itemUse } from './items.ts';
import { combine, named, type Edge, type Modifiers, type Trait } from './modifiers.ts';
import { scrollOf, type Scroll } from './scrolls.ts';
import { title } from './names.ts';
import type { Rng } from './rng.ts';

/**
 * What a character carries, as the rules read it. A bag holds plain
 * equipment and magic items alike; `weaponOf` and `armorOf` are the only
 * places that turn an entry of a bag into a weapon or a piece of armor, so
 * that nothing else has to know whether a thing is magic.
 */

/** What names one thing in a bag: its index and, for a magic item made from a plain piece of someone's choosing, that piece. */
export type ItemRef = Pick<InventoryItem, 'index' | 'base'>;

/**
 * One string for one thing in a bag: "longsword", "weapon-1:longsword". The
 * weapon or armor made of the entry carries it as its `index`, and it is what
 * a character wears (`equipped.armor`) and attacks with.
 */
export const itemKey = (item: ItemRef): string => (item.base ? `${item.index}:${item.base}` : item.index);

export function itemRef(key: string): ItemRef {
  const at = key.indexOf(':');
  return at < 0 ? { index: key } : { index: key.slice(0, at), base: key.slice(at + 1) };
}

/** A "Weapon +1" made from a Longsword is a "Longsword +1"; a Flame Tongue made from one is a "Flame Tongue (Longsword)". */
function craftedName(magic: string, base: string): string {
  const named = magic.replace(/^(?:Weapon|Armor|Ammunition),?(?= )/, base);
  return named === magic ? `${magic} (${base})` : named;
}

/** The plain piece a bag entry stands for: itself, or what the magic item is made from, under the magic item's key and name. */
function madeFrom<T extends { index: string; name: string; base?: string }>(ref: ItemRef | string, content: Content, plain: (index: string) => T | undefined): T | undefined {
  const item = typeof ref === 'string' ? itemRef(ref) : ref;
  const magic = content.magicItem?.(item.index);
  if (!magic) return item.base ? undefined : plain(item.index);
  if (!magic.bases) return undefined;
  // An item of one make names no piece of its own; one of several makes has to.
  const chosen = magic.bases.length > 1;
  if (chosen !== (item.base !== undefined)) return undefined;
  const made = chosen ? item.base! : magic.bases[0]!;
  const base = magic.bases.includes(made) ? plain(made) : undefined;
  if (!base) return undefined;
  const name = content.itemName?.(magic.index) ?? magic.index;
  return { ...base, index: itemKey(item), name: chosen ? craftedName(name, base.name) : name, base: base.index };
}

/** The plain weapon with its magic on it: what the magic changes of the piece itself, and the rest for whoever attacks with it. */
const enchanted = (made: WeaponDef, magic: WeaponMagic): WeaponDef => ({
  ...made,
  ...(magic.deals ? { damageType: magic.deals[0]! } : {}),
  ...(magic.properties ? { properties: [...new Set([...made.properties, ...magic.properties])] } : {}),
  ...(magic.range ? { range: magic.range } : {}),
  magic,
});

/**
 * The weapon a bag entry is, plain or magic; nothing when it is no weapon.
 * With `awake` false a magic weapon is the plain piece under its own name:
 * what it is in the hand of someone its magic does not work for.
 */
export function weaponOf(ref: ItemRef | string, content: Content, awake = true): WeaponDef | undefined {
  const item = typeof ref === 'string' ? itemRef(ref) : ref;
  const made = madeFrom(item, content, (index) => content.weapon(index));
  const magic = awake && made?.base ? content.magicItem?.(item.index)?.weapon : undefined;
  return made && magic ? enchanted(made, magic) : made;
}

/** The armor or shield a bag entry is, plain or magic; nothing when it is neither. */
export function armorOf(ref: ItemRef | string, content: Content): ArmorDef | undefined {
  const item = typeof ref === 'string' ? itemRef(ref) : ref;
  const made = madeFrom(item, content, (index) => content.armor(index));
  // Mithral: the armor asks for no Strength and does not spoil Stealth.
  const light = made?.base !== undefined && content.magicItem?.(item.index)?.armor?.light;
  return made && light ? { ...made, strMinimum: 0, stealthDisadvantage: false } : made;
}

/** The character can put the armor on: it has the training, or the armor needs none (Elven Chain). */
export const trainedFor = (training: readonly string[], ref: ItemRef | string, armor: ArmorDef, content: Content): boolean =>
  training.includes(armor.category) || content.magicItem?.((typeof ref === 'string' ? itemRef(ref) : ref).index)?.armor?.trained === true;

/** What the item is called: a magic one made from a plain piece after both ("Longsword +1"). */
/** Magic ammunition in a bag ("ammunition-1:arrows"): the plain ammunition it is shot as, and what it adds to the shot. */
export interface MagicAmmo {
  key: string;
  /** The equipment index of the plain ammunition: what the weapons that shoot it name (`WeaponDef.ammunition`). */
  of: string;
  name: string;
  bonus: number;
}

export function magicAmmoOf(ref: ItemRef | string, content: Content): MagicAmmo | undefined {
  const item = typeof ref === 'string' ? itemRef(ref) : ref;
  const magic = content.magicItem?.(item.index);
  if (!magic?.ammunition || !item.base || !magic.bases?.includes(item.base)) return undefined;
  const plain = content.itemName?.(item.base) ?? item.base;
  return { key: itemKey(item), of: item.base, name: craftedName(content.itemName?.(item.index) ?? item.index, plain), bonus: magic.ammunition.bonus };
}

/** What separates a weapon from the magic ammunition it is shot with in the `weapon` of an attack: "longbow|ammunition-1:arrows". */
export const SHOT_WITH = '|';

export function itemTitle(ref: ItemRef | string, content: Content): string {
  const item = typeof ref === 'string' ? itemRef(ref) : ref;
  const ammo = magicAmmoOf(item, content);
  if (ammo) return ammo.name;
  // A Spell Scroll is called after the spell on it: "Spell Scroll (Fireball)".
  const scroll = scrollOf(item, content);
  if (scroll) return `${content.itemName?.(item.index) ?? 'Spell Scroll'} (${scroll.name})`;
  return (weaponOf(item, content) ?? armorOf(item, content))?.name ?? content.itemName?.(item.index) ?? itemUse(item.index)?.name ?? item.index;
}

/* ------------------------------ Carrying Capacity ------------------------------ */

/** The pounds a creature carries for each point of its Strength, by its size. */
const CARRIED_PER_STRENGTH: Readonly<Record<Size, number>> = { tiny: 7.5, small: 15, medium: 15, large: 30, huge: 60, gargantuan: 120 };
const COINS_PER_POUND = 50;

/** What the character can carry, in pounds: Strength times 15 for a Small or Medium one. Powerful Build counts as a size larger. */
export function carryingCapacity(sheet: Pick<CharacterSheet, 'abilities' | 'size' | 'traits'>): number {
  const size = SIZES[Math.min(SIZES.length - 1, SIZES.indexOf(sheet.size) + (sheet.traits.includes('powerful-build') ? 1 : 0))]!;
  return sheet.abilities.str * CARRIED_PER_STRENGTH[size];
}

/** The pounds the character's magic bags take off its back: what a Bag of Holding holds does not weigh on its owner. */
export const heldApart = (character: Pick<Character, 'inventory'>, content: Content): number =>
  character.inventory.reduce((sum, item) => sum + (item.count > 0 ? (content.magicItem?.(item.index)?.holds ?? 0) * item.count : 0), 0);

/**
 * A sum of money. Purses and prices are kept in Gold Pieces; a table that counts silver has tenths of them, which are its
 * Silver Pieces. Adding up fractions drifts, so every sum goes through here.
 */
export const coins = (gp: number): number => Math.round(gp * 10) / 10;

/** A sum of money as it is read: "12 GP", "12 GP 3 SP", "3 SP". */
export function coinsText(gp: number): string {
  const tenths = Math.abs(Math.round(gp * 10));
  const [gold, silver] = [Math.floor(tenths / 10), tenths % 10];
  return `${gp < 0 ? '-' : ''}${[...(gold > 0 || silver === 0 ? [`${gold} GP`] : []), ...(silver > 0 ? [`${silver} SP`] : [])].join(' ')}`;
}

/** What the character carries, in pounds: everything in the pack and on the body, and the coins. A magic item made from a plain piece weighs what the piece does; a thing the rule data gives no weight has none. */
export function carriedWeight(character: Pick<Character, 'inventory' | 'gp'>, content: Content): number {
  const things = character.inventory.reduce((sum, item) => sum + item.count * (content.gear?.(item.base ?? item.index)?.weight ?? 0), 0);
  const gp = Math.max(0, character.gp);
  // Each piece weighs the same, whatever it is made of.
  const pieces = Math.floor(coins(gp)) + Math.round((coins(gp) % 1) * 10);
  return Math.round((things + pieces / COINS_PER_POUND) * 10) / 10;
}

/** Who carries things: the part of a character this file reads. */
type Carrier = Pick<Character, 'inventory' | 'equipped' | 'attuned' | 'stored'>;

/** The most magic items one creature can be attuned to: three, and four for a Thief with Use Magic Device. */
export const attunementLimit = (features: readonly string[]): number => (features.includes('use-magic-device') ? 4 : 3);

/** How many items of a kind a body has room for. A slot that is not here is not worn: the item works from the bag or the hand. */
export const WORN_ROOM: Partial<Record<MagicSlot, number>> = { ring: 2, cloak: 1, boots: 1, head: 1, hands: 1, neck: 1, waist: 1, body: 1 };

const has = (carrier: Carrier, key: string): boolean => carrier.inventory.some((item) => itemKey(item) === key && item.count > 0);

/** The magic shield on the character's arm, if the shield it carries is one. */
export const magicShield = (carrier: Carrier, content: Content): string | undefined =>
  carrier.equipped.shield ? carrier.equipped.worn?.find((key) => content.magicItem?.(itemRef(key).index)?.slot === 'shield') : undefined;

/**
 * What has to come off before the character can put the thing on: the worn
 * items that fill its place on the body. Empty when there is room, when the
 * thing is on already, or when it is not worn at all.
 */
export function inTheWay(carrier: Carrier, key: string, content: Content): string[] {
  const slotOf = (other: string): MagicSlot | undefined => content.magicItem?.(itemRef(other).index)?.slot;
  const slot = slotOf(key);
  const room = slot ? WORN_ROOM[slot] : undefined;
  const worn = carrier.equipped.worn ?? [];
  if (!room || worn.includes(key)) return [];
  const there = worn.filter((other) => slotOf(other) === slot);
  return there.length >= room ? there : [];
}

/** The magic of the item reaches its owner: it is attuned if it has to be. */
const bound = (carrier: Carrier, key: string, def: MagicItemDef): boolean => !def.attunement || (carrier.attuned?.includes(key) ?? false);

/** A thing that is worn is on; a thing that is not worn works from the bag or the hand. */
function isOn(carrier: Carrier, key: string, def: MagicItemDef): boolean {
  if (def.slot === 'armor') return carrier.equipped.armor === key;
  const worn = carrier.equipped.worn?.includes(key) ?? false;
  if (def.slot === 'shield') return carrier.equipped.shield && worn;
  if (def.bare && (carrier.equipped.armor !== undefined || carrier.equipped.shield)) return false;
  return WORN_ROOM[def.slot] === undefined || worn;
}

/**
 * The magic items that work for the character right now. An item that asks
 * for Attunement works only once the character is attuned to it; armor, a
 * shield and anything else that is worn work only while they are on.
 */
export function activeGear(carrier: Carrier, content: Content): Array<{ key: string; name: string; def: MagicItemDef }> {
  return carrier.inventory.flatMap((item) => {
    const def = item.count > 0 ? content.magicItem?.(item.index) : undefined;
    const key = itemKey(item);
    return def && bound(carrier, key, def) && isOn(carrier, key, def) ? [{ key, name: itemTitle(item, content), def }] : [];
  });
}

/** What the character's magic items add to its numbers, each part under the item's name. */
export const gearModifiers = (carrier: Carrier, content: Content): Modifiers =>
  combine(activeGear(carrier, content).map((gear) => named(gear.name, gear.def.mods ?? {})));

/** The resource that counts the charges an item in the bag has left. */
export const chargesOf = (key: string): string => `charges:${key}`;
/** The resource that counts the castings of one spell an item has left for the day, or the uses of one of its powers. */
const dailyOf = (key: string, id: string): string => `daily:${key}:${id}`;
/** The resource a casting or a use is paid from: the item's charges, its own count for the day, or nothing. */
const poolOf = (key: string, paid: { charges?: number; daily?: number }, id: string): string | undefined =>
  paid.charges !== undefined ? chargesOf(key) : paid.daily !== undefined ? dailyOf(key, id) : undefined;
/** The resource counts charges, which a casting can take several of; the other kind counts castings. */
export const isGearCharge = (id: string): boolean => id.startsWith('charges:');
/** The bag key of the item a resource counts for; nothing for a resource that is no item's. */
export function gearUseKey(id: string): string | undefined {
  if (isGearCharge(id)) return id.slice('charges:'.length);
  // "daily:<key>:<spell or power>": a key can hold a colon of its own, the name after it cannot.
  return id.startsWith('daily:') ? id.slice('daily:'.length, id.lastIndexOf(':')) : undefined;
}
/** The resource belongs to a magic item, not to a feature of the character. */
export const isGearUse = (id: string): boolean => isGearCharge(id) || id.startsWith('daily:');

/** A spell of an item as its bearer has it: from which bag entry, and the resource one casting is paid from, if any. */
export interface GearCast extends ItemCast {
  from: string;
  item: string;
  pool?: string;
}

/** A power of an item as its bearer has it: `cost` is what one use takes from `pool`; `title` names the use, with the power's own name where the item has several. */
export interface GearPower extends ItemPower {
  from: string;
  item: string;
  title: string;
  pool?: string;
  cost: number;
}

/**
 * What the character's magic items hold for it. `uses`: the most charges and
 * castings a day of every such item in the bag, by the resource that counts
 * them, so that an item keeps what it has spent while its magic sleeps.
 * `casts`, `powers`: the spells and the powers of the items that work for
 * the character now. `stores`: every item in the bag that holds spells cast
 * into it, by its key; `kept`: the spells that wait in those that work.
 */
export interface Lent {
  uses: Record<string, number>;
  casts: GearCast[];
  powers: GearPower[];
  stores: Record<string, SpellStore>;
  kept: Array<{ from: string; item: string; spell: StoredSpell }>;
  /** The Spell Scrolls in the bag: whether the character can read one is its class's to say. */
  scrolls: Array<{ from: string; item: string; scroll: Scroll; count: number }>;
}

/** An item that holds spells: what it is called, the levels of spells it has room for in all, and whether its bearer can cast what is in it. */
export interface SpellStore {
  item: string;
  max: number;
  works?: true;
}

/** The levels of spells an item still has room for. */
export const roomIn = (store: SpellStore, kept: readonly StoredSpell[] | undefined): number => store.max - (kept ?? []).reduce((sum, spell) => sum + spell.level, 0);

export function gearLent(carrier: Carrier, content: Content): Lent {
  const lent: Lent = { uses: {}, casts: [], powers: [], stores: {}, kept: [], scrolls: [] };
  const active = new Set(activeGear(carrier, content).map((gear) => gear.key));
  for (const item of carrier.inventory) {
    const def = item.count > 0 ? content.magicItem?.(item.index) : undefined;
    if (!def) continue;
    const key = itemKey(item);
    const scroll = scrollOf(item, content);
    if (scroll) lent.scrolls.push({ from: key, item: itemTitle(item, content), scroll, count: item.count });
    if (def.charges) lent.uses[chargesOf(key)] = def.charges.max * item.count;
    const works = active.has(key);
    const name = itemTitle(item, content);
    for (const cast of def.casts ?? []) {
      const pool = poolOf(key, cast, cast.spell);
      if (cast.daily !== undefined && cast.charges === undefined) lent.uses[pool!] = cast.daily * item.count;
      if (works) lent.casts.push({ ...cast, from: key, item: name, ...(pool ? { pool } : {}) });
    }
    for (const power of def.powers ?? []) {
      const pool = poolOf(key, power, power.id);
      if (power.daily !== undefined && power.charges === undefined) lent.uses[pool!] = power.daily * item.count;
      const title = def.powers!.length > 1 ? `${name}: ${power.name}` : name;
      if (works) lent.powers.push({ ...power, from: key, item: name, title, ...(pool ? { pool } : {}), cost: power.charges ?? (power.daily !== undefined ? 1 : 0) });
    }
    if (def.stores !== undefined) {
      lent.stores[key] = { item: name, max: def.stores * item.count, ...(works ? { works: true as const } : {}) };
      if (works) for (const spell of carrier.stored?.[key] ?? []) lent.kept.push({ from: key, item: name, spell });
    }
  }
  return lent;
}

/**
 * Dawn: every item regains the charges its entry gives dice for, or all of
 * them. Returns the charges still spent, by resource, and what came back, by
 * the name of the item.
 */
export function regainCharges(carrier: Carrier, used: Readonly<Record<string, number>>, content: Content, rng: Rng): { spent: Record<string, number>; back: Record<string, number> } {
  const spent: Record<string, number> = {};
  const back: Record<string, number> = {};
  for (const item of carrier.inventory) {
    const charges = item.count > 0 ? content.magicItem?.(item.index)?.charges : undefined;
    const id = chargesOf(itemKey(item));
    const gone = used[id] ?? 0;
    if (!charges || gone <= 0) continue;
    const regained = Math.min(gone, charges.regain ? rollDice(charges.regain, rng).total : gone);
    if (regained < gone) spent[id] = gone - regained;
    if (regained > 0) back[itemTitle(item, content)] = regained;
  }
  return { spent, back };
}

/** The weapons the character can attack with. The magic of one that asks for Attunement sleeps until the character is attuned to it. */
export function carriedWeapons(carrier: Carrier, content: Content): Array<{ def: WeaponDef; count: number }> {
  return carrier.inventory.flatMap((item) => {
    const magic = content.magicItem?.(item.index);
    const def = item.count > 0 ? weaponOf(item, content, !magic || bound(carrier, itemKey(item), magic)) : undefined;
    return def ? [{ def, count: item.count }] : [];
  });
}

/** What is no longer in the bag is no longer worn, and the bond with it is gone. */
export function dropUnowned(character: Carrier & Pick<Character, 'attuning'>, content: Content): void {
  const { equipped } = character;
  const kept = (keys: string[] | undefined): string[] => (keys ?? []).filter((key) => has(character, key));
  if (equipped.armor && !has(character, equipped.armor)) delete equipped.armor;
  if (equipped.worn) equipped.worn = kept(equipped.worn);
  if (equipped.shield && !magicShield(character, content) && !has(character, 'shield')) equipped.shield = false;
  if (character.attuned) character.attuned = kept(character.attuned);
  if (character.attuning) character.attuning = kept(character.attuning);
}

const signed = (value: number): string => (value < 0 ? `${value}` : `+${value}`);

/** "Advantage on Dexterity (Stealth) checks", in the words a player knows. */
function edgeLine(edge: Omit<Edge, 'label'>): string {
  const mode = title(edge.mode);
  const attacks = edge.spell ? 'spell attack rolls' : 'attack rolls';
  if (edge.on === 'attacked') return `${mode} on ${attacks} against you`;
  if (edge.on === 'attack') return `${mode} on ${attacks}`;
  if (edge.on === 'initiative') return `${mode} on Initiative rolls`;
  const ability = edge.ability ? `${ABILITY_NAMES[edge.ability]} ` : '';
  if (edge.on === 'save') return `${mode} on ${ability}saving throws${edge.magic ? ' against spells and other magical effects' : ''}${edge.against ? ` against the ${title(edge.against)} condition` : ''}`;
  return `${mode} on ${edge.skill ? `${title(edge.skill)} checks` : `${ability}checks`}`;
}

/** What each trait does, in a line. */
const TRAIT_LINES: Record<Trait, string> = {
  'free-moving': 'Difficult Terrain costs no extra movement, and nothing leaves you Paralyzed or Restrained',
  'feather-fall': 'Falls deal no damage',
  'life-preservation': 'A Death Saving Throw of 9 or lower counts as a 10',
  'healing-boost': 'Hit Point Dice restore twice as much',
  displacement: 'Disadvantage on attack rolls against you until you take damage; it returns at the start of your next turn',
  striding: 'Heavy armor does not slow you',
};

/** What a magic item gives while it works, line by line, for whoever shows it. Empty when the engine applies nothing of it. */
export function gearSummary(def: MagicItemDef): string[] {
  const { mods = {} } = def;
  const each = (given: Partial<Record<string, number>> | undefined, name: (key: string) => string): string[] =>
    Object.entries(given ?? {}).flatMap(([key, value]) => (value ? [`${name(key)} ${signed(value)}`] : []));
  return [
    ...weaponLines(def.weapon),
    ...(def.holds ? [`Holds ${def.holds} lb. that do not weigh on you`] : []),
    ...(def.ammunition ? [`Attack and damage rolls ${signed(def.ammunition.bonus)} for the shot it is spent on`] : []),
    ...(def.charges ? [`${def.charges.max} charges, ${def.charges.regain === undefined ? 'all' : def.charges.regain === '0' ? 'none' : def.charges.regain} back at dawn`] : []),
    ...(def.casts ?? []).map(castLine),
    ...(def.powers ?? []).map((power) => powerLine(power, def.powers!.length > 1)),
    ...(def.stores !== undefined ? [`Holds up to ${def.stores} levels of spells cast into it, for its wearer to cast`] : []),
    ...each({ 'Armor Class': mods.ac, 'Attack rolls': mods.attack, 'Saving throws': mods.saves, 'Ability checks': mods.checks, 'D20 Tests': mods.d20 }, (key) => key),
    ...(mods.speed ? [`Speed ${signed(mods.speed)} ft.`] : []),
    ...(mods.darkvision ? [`Darkvision ${signed(mods.darkvision)} ft.`] : []),
    ...each(mods.saveOf, (key) => `${ABILITY_NAMES[key as Ability]} saving throws`),
    ...each(mods.checkOf, (key) => `${key in ABILITY_NAMES ? ABILITY_NAMES[key as Ability] : title(key)} checks`),
    ...each({ 'Spell attack rolls': mods.spellAttack, 'Spell save DC': mods.spellDc }, (key) => key),
    ...(mods.scores ?? []).map(({ ability, by, max = 20, to }) => `${ABILITY_NAMES[ability]} ${to ?? `${signed(by ?? 0)} (to ${max} at most)`}`),
    ...(mods.resistances?.length ? [`Resistance to ${listed(mods.resistances.map(title))} damage`] : []),
    ...(mods.immunities?.length ? [`Immunity to ${listed(mods.immunities.map(title))} damage`] : []),
    ...(mods.conditionImmunities?.length ? [`Immunity to the ${listed(mods.conditionImmunities.map(title))} condition`] : []),
    ...(mods.weapons ?? []).map((boon) => `${listed(boon.kinds.map(title))}: ${[...(boon.damage ? [`damage rolls ${signed(boon.damage)}`] : []), ...(boon.proficient ? ['proficiency'] : [])].join(', ')}`),
    ...(mods.soaks ?? []).map((soak) => `${listed(soak.types.map(title))} damage you take is lowered by ${soak.dice}`),
    ...(mods.traits ?? []).map((trait) => TRAIT_LINES[trait]),
    ...(mods.mends ? [`${mods.mends} Hit Points back over a Short Rest`] : []),
    ...(mods.critProof ? ['Critical Hits against you are normal hits'] : []),
    ...(mods.swims ? ['Swim Speed'] : []),
    ...(def.armor?.light ? ['No Strength requirement, no Disadvantage on Stealth checks'] : []),
    ...(def.armor?.trained ? ['Needs no training with armor'] : []),
    ...(mods.edges ?? []).map(edgeLine),
    ...(def.bare ? ['Only without armor and without a Shield'] : []),
  ];
}

/** "Bludgeoning, Piercing and Slashing". */
const listed = (names: readonly string[], last = 'and'): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ${last} ${names.at(-1)}` : (names[0] ?? ''));

/** "a Fiend or an Undead". */
const anyOf = (types: readonly string[]): string => listed(types.map((type) => `${/^[aeiou]/.test(type) ? 'an' : 'a'} ${title(type)}`), 'or');

/** "Action (1 charge): one creature within 60 ft., Constitution save DC 15 or Paralyzed". */
function powerLine(power: ItemPower, several: boolean): string {
  const { action, self = {} } = power;
  const paid = [
    ...(power.charges ? [`${power.charges} charge${power.charges === 1 ? '' : 's'}`] : []),
    ...(power.daily !== undefined ? [power.daily === 1 ? 'once a day' : `${power.daily} times a day`] : []),
  ];
  const befalls = (action?.effects ?? []).flatMap((entry) => (entry.conditions ?? []).map((condition) => title(condition.id)));
  const reach = action?.target.shape
    ? `a ${action.target.shape.feet}-foot ${title(action.target.shape.kind)}`
    : action && (action.target.max === 1 ? `one creature within ${action.target.range} ft.` : `up to ${action.target.max} creatures within ${action.target.range} ft.`);
  const harm = action?.damage?.map((roll) => `${roll.dice} ${title(roll.type)} damage`) ?? [];
  const failed = [...harm, ...befalls].join(' and ');
  const does = [
    ...(power.when === 'dex-save-failed' ? ['a failed Dexterity save succeeds instead'] : []),
    ...(self.fly !== undefined ? [`a Fly Speed of ${self.fly} ft.`] : []),
    ...(self.swift ? ['Speed doubled, and Disadvantage on Opportunity Attacks against you'] : []),
    ...(self.invisible ? ['you are Invisible'] : []),
    ...(self.slot !== undefined ? [`one expended spell slot of level ${self.slot} or lower comes back`] : []),
    ...(self.heal !== undefined ? [`you regain ${self.heal} Hit Points`] : []),
    ...(self.summon ? [`${self.summon.count && self.summon.count > 1 ? `${self.summon.count} creatures fight` : 'a creature fights'} for you until the fight is over (${self.summon.creatures.length > 1 ? 'one of ' : ''}${self.summon.creatures.map(title).join(', ')})`] : []),
    ...(self.told ? ['the GM tells what it does'] : []),
    ...(action ? [`${reach}${action.save ? `, ${ABILITY_NAMES[action.save.ability]} save DC ${action.save.dc} or ${failed}${action.onSuccess === 'half' ? ' (half the damage on a success)' : ''}` : `, ${failed}`}`] : []),
  ];
  const when = power.time === 'reaction' ? 'Reaction' : power.time === 'bonus' ? 'Bonus Action' : 'Action';
  return `${several ? `${power.name}. ` : ''}${when}${paid.length > 0 ? ` (${paid.join(', ')})` : ''}: ${does.join('; ')}`;
}

/** "Casts Fireball (level 3, 1 charge, up to 3 for a higher level, save DC 15)". */
function castLine(cast: ItemCast): string {
  const how = [
    ...(cast.level !== undefined ? [`level ${cast.level}`] : []),
    ...(cast.charges ? [`${cast.charges} charge${cast.charges === 1 ? '' : 's'}`] : []),
    ...(cast.upTo !== undefined ? [`up to ${cast.upTo} for ${cast.sameLevel ? 'more damage' : 'a higher level'}`] : []),
    ...(cast.range !== undefined ? [`range ${cast.range} feet`] : []),
    ...(cast.daily !== undefined ? [cast.daily === 1 ? 'once a day' : `${cast.daily} times a day`] : []),
    ...(cast.dc !== undefined ? [`save DC ${cast.dc}`] : []),
    ...(cast.attack !== undefined ? [`${signed(cast.attack)} to hit`] : []),
    ...(cast.self ? ['on yourself only'] : []),
  ];
  return `Casts ${title(cast.spell)}${how.length > 0 ? ` (${how.join(', ')})` : ''}`;
}

/** "On a hit against a Giant: 2d6 damage more, DC 15 Strength saving throw or Prone". */
function riderLine(rider: WeaponRider): string {
  const charge = (count: number): string => `${count} charge${count === 1 ? '' : 's'}`;
  const when = [
    ...(rider.paid ? [`For ${charge(rider.paid.each)}${rider.paid.most > rider.paid.each ? ` (up to ${rider.paid.most})` : ''},`] : []),
    ...(rider.spends ? ['While it has a charge (it takes one when it slays),'] : []),
    rider.natural20 ? 'on a 20' : rider.ranged ? 'on a ranged hit' : 'on a hit',
    ...(rider.types ? [`against ${anyOf(rider.types)}`] : []),
    ...(rider.notTypes ? [`except against ${anyOf(rider.notTypes)}`] : []),
    ...(rider.hpAtMost !== undefined ? [`that leaves it with ${rider.hpAtMost} Hit Points or fewer`] : []),
  ].join(' ');
  const harm = [...(rider.conditions ?? []).map((condition) => title(condition.id)), ...(rider.marks ?? []).map((mark) => title(mark.id)), ...(rider.slays ? ['it dies'] : [])];
  const what = [
    ...(rider.extra ? [`${rider.extra.dice} ${rider.extra.type ? `${title(rider.extra.type)} ` : ''}damage more`] : []),
    ...(rider.damage ?? []).map((roll) => `${roll.dice} ${title(roll.type)} damage more${rider.leech ? ', gained as Temporary Hit Points' : ''}`),
    ...(harm.length === 0 ? [] : [rider.save ? `DC ${rider.save.dc} ${ABILITY_NAMES[rider.save.ability]} saving throw or ${listed(harm)}${rider.saved ? ` (${listed(rider.saved.map((condition) => title(condition.id)))} on a success)` : ''}` : listed(harm)]),
  ];
  return `${when.charAt(0).toUpperCase()}${when.slice(1)}: ${what.join(', ')}`;
}

/** What the magic of a weapon does, line by line. */
function weaponLines(magic: WeaponMagic | undefined): string[] {
  if (!magic) return [];
  return [
    ...(magic.bonus ? [`Attack and damage rolls ${signed(magic.bonus)}${magic.versus ? `, ${signed(magic.versus.bonus)} against ${anyOf(magic.versus.types)}` : ''}`] : []),
    ...(magic.deals ? [`Deals ${listed(magic.deals.map(title), 'or')} damage`] : []),
    ...(magic.properties ? [`${listed(magic.properties.map(title))}${magic.range ? ` (range ${magic.range.normal}/${magic.range.long} ft.)` : ''}`] : []),
    ...(magic.pierces ? [`Ignores Resistance to ${listed(magic.pierces.map(title))} damage`] : []),
    ...(magic.riders ?? []).map(riderLine),
  ];
}
