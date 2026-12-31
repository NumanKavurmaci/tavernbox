import type { ClassId, InventoryItem } from './classes.ts';

/**
 * The spell components rule ("spellComponents" of the table's settings, off
 * unless the table asks for it): Material components are things in the pack,
 * and not gold. A Component Pouch or a Spellcasting Focus stands in for those
 * that have no price and are not used up; the others have to be there
 * themselves. This file has what each spell asks for and what each item is
 * good for; `combat/casting-kit.ts` puts the two together.
 */

export type FocusKind = 'arcane' | 'druidic' | 'holy' | 'instrument';

/** What a Material component is. An item can be of several kinds: a diamond is a gem too, and diamond dust is gem dust. */
export type MaterialKind =
  | 'gem' | 'diamond' | 'agate' | 'black-onyx' | 'jacinth' | 'pearl' | 'sapphire'
  | 'gem-dust' | 'diamond-dust' | 'ruby-dust' | 'jade-dust' | 'black-pearl-powder'
  | 'gold-dust' | 'silver-powder' | 'mushroom-powder' | 'incense' | 'ink' | 'rare-ink' | 'rare-oil'
  | 'holy-symbol' | 'holy-water' | 'reliquary' | 'quiver'
  | 'miniature-sword' | 'divination-tokens' | 'clairvoyance-focus' | 'sealable-vessel' | 'self-statuette' | 'target-statuette'
  | 'ivory-strip' | 'silver-bar' | 'silver-rod' | 'gem-bowl' | 'miniature-door' | 'planar-rod' | 'scrying-focus'
  | 'rare-chest' | 'chest-replica' | 'jade-circlet' | 'platinum-ring' | 'gilded-acorn' | 'gilded-flower' | 'gilded-skull'
  | 'tentacle-vial' | 'platinum-lockbox' | 'elemental-vial' | 'bloody-vial' | 'dragon-figure' | 'gilded-ladle'
  /** Coins out of the purse: the two Copper Pieces of Gentle Repose. */
  | 'coins'
  /** A weapon the caster carries: what True Strike and its like are cast with. */
  | 'weapon' | 'melee-weapon';

/** What is measured out: enough of it adds up. A gem, a statuette or a bowl has to be worth the price by itself. */
const MEASURED: readonly MaterialKind[] = ['gem-dust', 'diamond-dust', 'ruby-dust', 'jade-dust', 'black-pearl-powder', 'gold-dust', 'silver-powder', 'mushroom-powder', 'incense', 'ink', 'rare-ink', 'rare-oil'];

/** One of the Material components a spell names a price for, or uses up. */
export interface MaterialPart {
  kind: MaterialKind;
  /** What it must be worth at least, in GP: each of them where there are several. */
  gp: number;
  /** The casting uses it up. */
  spent?: true;
  /** How many of it; one when left out. */
  count?: number;
  /** As many again for every target of the spell. */
  each?: true;
  /** Several of it add up to the price, though it is a thing by the piece: the "diamonds" of True Resurrection. */
  sums?: true;
  /** Other kinds that serve as well. */
  or?: readonly MaterialKind[];
}

const one = (kind: MaterialKind, gp: number, more: Omit<MaterialPart, 'kind' | 'gp'> = {}): MaterialPart[] => [{ kind, gp, ...more }];
const spent = { spent: true } as const;

/**
 * Every spell whose Material components have a price or are used up. A
 * Component Pouch and a Spellcasting Focus do not stand in for these. The
 * tests hold the list against the wording of the rule data: a spell with a
 * price that is missing here fails them.
 */
export const SPELL_MATERIALS: Readonly<Record<string, readonly MaterialPart[]>> = {
  'arcane-lock': one('gold-dust', 25, spent),
  'arcane-sword': one('miniature-sword', 250),
  'astral-projection': [{ kind: 'jacinth', gp: 1000, spent: true, each: true }, { kind: 'silver-bar', gp: 100, spent: true, each: true }],
  augury: one('divination-tokens', 25),
  awaken: one('agate', 1000, spent),
  bless: one('holy-symbol', 5),
  'chromatic-orb': one('diamond', 50),
  'circle-of-death': one('black-pearl-powder', 500),
  clairvoyance: one('clairvoyance-focus', 100),
  clone: [{ kind: 'diamond', gp: 1000, spent: true }, { kind: 'sealable-vessel', gp: 2000 }],
  'conjure-barrage': one('weapon', 0.01),
  'conjure-volley': one('weapon', 0.01),
  contingency: one('self-statuette', 1500),
  'continual-flame': one('ruby-dust', 50, spent),
  'create-undead': one('black-onyx', 150, { each: true }),
  divination: one('incense', 25, spent),
  'find-familiar': one('incense', 10, spent),
  'find-the-path': one('divination-tokens', 100),
  forbiddance: one('ruby-dust', 1000),
  forcecage: one('ruby-dust', 1500, spent),
  gate: one('diamond', 5000),
  'gentle-repose': one('coins', 0.02, spent),
  'glyph-of-warding': one('diamond-dust', 200, spent),
  'greater-restoration': one('diamond-dust', 100, spent),
  'guards-and-wards': one('silver-rod', 10),
  hallow: one('incense', 1000, spent),
  'heroes-feast': one('gem-bowl', 1000, spent),
  'holy-aura': one('reliquary', 1000),
  identify: one('pearl', 100),
  'illusory-script': one('ink', 10, spent),
  imprisonment: one('target-statuette', 5000),
  'instant-summons': one('sapphire', 1000),
  'legend-lore': [{ kind: 'incense', gp: 250, spent: true }, { kind: 'ivory-strip', gp: 50, count: 4 }],
  'magic-circle': one('silver-powder', 100, spent),
  'magic-jar': one('gem', 500, { or: ['reliquary'] }),
  'magic-mouth': one('jade-dust', 10, spent),
  'magnificent-mansion': one('miniature-door', 15),
  nondetection: one('diamond-dust', 25, spent),
  'planar-binding': one('gem', 1000, spent),
  'plane-shift': one('planar-rod', 250),
  'programmed-illusion': one('jade-dust', 25),
  'project-image': one('self-statuette', 5),
  'protection-from-evil-and-good': one('holy-water', 25, spent),
  'raise-dead': one('diamond', 500, spent),
  reincarnate: one('rare-oil', 1000, spent),
  resurrection: one('diamond', 1000, spent),
  revivify: one('diamond', 300, spent),
  scrying: one('scrying-focus', 1000),
  'secret-chest': [{ kind: 'rare-chest', gp: 5000 }, { kind: 'chest-replica', gp: 50 }],
  sequester: one('gem-dust', 5000, spent),
  shapechange: one('jade-circlet', 1500),
  simulacrum: one('ruby-dust', 1500, spent),
  'steel-wind-strike': one('melee-weapon', 0.1),
  stoneskin: one('diamond-dust', 100, spent),
  'summon-aberration': one('tentacle-vial', 400),
  'summon-beast': one('gilded-acorn', 200),
  'summon-celestial': one('reliquary', 500),
  'summon-construct': one('platinum-lockbox', 400),
  'summon-dragon': one('dragon-figure', 500),
  'summon-elemental': one('elemental-vial', 400),
  'summon-fey': one('gilded-flower', 300),
  'summon-fiend': one('bloody-vial', 600),
  'summon-undead': one('gilded-skull', 300),
  'swift-quiver': one('quiver', 1),
  symbol: one('diamond-dust', 1000, spent),
  'tashas-bubbling-cauldron': one('gilded-ladle', 500),
  'teleportation-circle': one('rare-ink', 50, spent),
  'true-resurrection': one('diamond', 25000, { spent: true, sums: true }),
  'true-seeing': one('mushroom-powder', 25, spent),
  'true-strike': one('weapon', 0.01),
  'warding-bond': one('platinum-ring', 50, { count: 2 }),
};

/** What an item is as a Material component, and what one of it is worth. */
export interface MaterialDef {
  kinds: readonly MaterialKind[];
  gp: number;
}

const DUST = 'gem-dust';
/** The items made for this rule, by index: each is worth its price in a shop. Names and texts are in the rule data (srd-data). */
export const COMPONENT_ITEMS: Readonly<Record<string, MaterialDef>> = {
  // Gems
  'diamond-50': { kinds: ['diamond', 'gem'], gp: 50 },
  'diamond-300': { kinds: ['diamond', 'gem'], gp: 300 },
  'diamond-500': { kinds: ['diamond', 'gem'], gp: 500 },
  'diamond-1000': { kinds: ['diamond', 'gem'], gp: 1000 },
  'diamond-5000': { kinds: ['diamond', 'gem'], gp: 5000 },
  pearl: { kinds: ['pearl', 'gem'], gp: 100 },
  'black-onyx': { kinds: ['black-onyx', 'gem'], gp: 150 },
  agate: { kinds: ['agate', 'gem'], gp: 1000 },
  jacinth: { kinds: ['jacinth', 'gem'], gp: 1000 },
  sapphire: { kinds: ['sapphire', 'gem'], gp: 1000 },
  // Dusts, powders, incense, inks and oils
  'diamond-dust-25': { kinds: ['diamond-dust', DUST], gp: 25 },
  'diamond-dust-100': { kinds: ['diamond-dust', DUST], gp: 100 },
  'ruby-dust-50': { kinds: ['ruby-dust', DUST], gp: 50 },
  'ruby-dust-500': { kinds: ['ruby-dust', DUST], gp: 500 },
  'jade-dust-10': { kinds: ['jade-dust', DUST], gp: 10 },
  'jade-dust-25': { kinds: ['jade-dust', DUST], gp: 25 },
  'black-pearl-powder': { kinds: ['black-pearl-powder', DUST], gp: 500 },
  'gem-dust-1000': { kinds: [DUST], gp: 1000 },
  'gold-dust': { kinds: ['gold-dust'], gp: 25 },
  'powdered-silver': { kinds: ['silver-powder'], gp: 100 },
  'mushroom-powder': { kinds: ['mushroom-powder'], gp: 25 },
  'incense-10': { kinds: ['incense'], gp: 10 },
  'incense-25': { kinds: ['incense'], gp: 25 },
  'incense-250': { kinds: ['incense'], gp: 250 },
  'rare-ink': { kinds: ['rare-ink', 'ink'], gp: 50 },
  'rare-oil': { kinds: ['rare-oil'], gp: 1000 },
  // Things that stay
  'miniature-sword': { kinds: ['miniature-sword'], gp: 250 },
  'divination-tokens': { kinds: ['divination-tokens'], gp: 25 },
  'divination-tokens-100': { kinds: ['divination-tokens'], gp: 100 },
  'clairvoyance-focus': { kinds: ['clairvoyance-focus'], gp: 100 },
  'sealable-vessel': { kinds: ['sealable-vessel'], gp: 2000 },
  'self-statuette-5': { kinds: ['self-statuette'], gp: 5 },
  'self-statuette-1500': { kinds: ['self-statuette'], gp: 1500 },
  'target-statuette': { kinds: ['target-statuette'], gp: 5000 },
  'ivory-strip': { kinds: ['ivory-strip'], gp: 50 },
  'silver-bar': { kinds: ['silver-bar'], gp: 100 },
  'silver-rod': { kinds: ['silver-rod'], gp: 10 },
  'gem-encrusted-bowl': { kinds: ['gem-bowl'], gp: 1000 },
  'reliquary-500': { kinds: ['reliquary', 'holy-symbol'], gp: 500 },
  'reliquary-1000': { kinds: ['reliquary', 'holy-symbol'], gp: 1000 },
  'miniature-door': { kinds: ['miniature-door'], gp: 15 },
  'planar-rod': { kinds: ['planar-rod'], gp: 250 },
  'scrying-focus': { kinds: ['scrying-focus'], gp: 1000 },
  'rare-chest': { kinds: ['rare-chest'], gp: 5000 },
  'chest-replica': { kinds: ['chest-replica'], gp: 50 },
  'jade-circlet': { kinds: ['jade-circlet'], gp: 1500 },
  'platinum-ring': { kinds: ['platinum-ring'], gp: 50 },
  'gilded-acorn': { kinds: ['gilded-acorn'], gp: 200 },
  'gilded-flower': { kinds: ['gilded-flower'], gp: 300 },
  'gilded-skull': { kinds: ['gilded-skull'], gp: 300 },
  'tentacle-vial': { kinds: ['tentacle-vial'], gp: 400 },
  'platinum-lockbox': { kinds: ['platinum-lockbox'], gp: 400 },
  'elemental-vial': { kinds: ['elemental-vial'], gp: 400 },
  'bloody-vial': { kinds: ['bloody-vial'], gp: 600 },
  'dragon-figure': { kinds: ['dragon-figure'], gp: 500 },
  'gilded-ladle': { kinds: ['gilded-ladle'], gp: 500 },
};

/** Things the game has had all along that are a priced component of some spell. */
const FAMILIAR_ITEMS: Readonly<Record<string, MaterialDef>> = {
  amulet: { kinds: ['holy-symbol'], gp: 5 },
  emblem: { kinds: ['holy-symbol'], gp: 5 },
  reliquary: { kinds: ['holy-symbol', 'reliquary'], gp: 5 },
  ink: { kinds: ['ink'], gp: 10 },
  'holy-water': { kinds: ['holy-water'], gp: 25 },
  quiver: { kinds: ['quiver'], gp: 1 },
  // A magic Crystal Ball is worth far more than the plain one Scrying asks for.
  'crystal-ball': { kinds: ['scrying-focus'], gp: 50000 },
};

type Ref = Pick<InventoryItem, 'index' | 'base'>;

/** What the item is as a priced Material component; nothing when it is none. */
export const materialOf = (index: string): MaterialDef | undefined => (Object.hasOwn(COMPONENT_ITEMS, index) ? COMPONENT_ITEMS[index] : Object.hasOwn(FAMILIAR_ITEMS, index) ? FAMILIAR_ITEMS[index] : undefined);

export const COMPONENT_POUCH = 'component-pouch';
/** The item a Wizard reads its spells from: a Spellcasting Focus for a Wizard. */
export const SPELLBOOK = 'spellbook';

const PLAIN_FOCI: Readonly<Record<string, readonly FocusKind[]>> = {
  crystal: ['arcane'], orb: ['arcane'], rod: ['arcane'], wand: ['arcane'],
  // The wooden staff of either craft is a Quarterstaff, and the rule data sells the one as the other.
  staff: ['arcane', 'druidic'], quarterstaff: ['arcane', 'druidic'],
  'sprig-of-mistletoe': ['druidic'], 'yew-wand': ['druidic'],
  amulet: ['holy'], emblem: ['holy'], reliquary: ['holy'], 'reliquary-500': ['holy'], 'reliquary-1000': ['holy'],
  ...Object.fromEntries(['bagpipes', 'drum', 'dulcimer', 'flute', 'horn', 'lute', 'lyre', 'pan-flute', 'shawm', 'viol'].map((index) => [index, ['instrument'] as const])),
};

/** A magic staff, wand or rod is an Arcane Focus unless its text says otherwise, and none does. */
const MAGIC_FOCUS = /^(?:staff-of-|wand-of-|rod-of-|immovable-rod$)/;

/** What kinds of Spellcasting Focus the item is; none for most things. A magic Quarterstaff is what the plain one is. */
export function focusKinds({ index, base }: Ref): readonly FocusKind[] {
  const plain = base ?? index;
  if (Object.hasOwn(PLAIN_FOCI, plain)) return PLAIN_FOCI[plain]!;
  return MAGIC_FOCUS.test(index) ? ['arcane'] : [];
}

const CLASS_FOCUS: Partial<Record<ClassId, FocusKind>> = {
  bard: 'instrument', cleric: 'holy', druid: 'druidic', paladin: 'holy', ranger: 'druidic', sorcerer: 'arcane', warlock: 'arcane', wizard: 'arcane',
};
/** Fighters and Rogues who cast as Wizards do. */
const SUBCLASS_FOCUS: Readonly<Record<string, FocusKind>> = { 'eldritch-knight': 'arcane', 'arcane-trickster': 'arcane' };

/** The kind of Spellcasting Focus the class lets its members use. Whoever has none casts from a Component Pouch. */
export const focusOf = (who: { classId: ClassId; subclassId?: string | undefined }): FocusKind | undefined => CLASS_FOCUS[who.classId] ?? (who.subclassId ? SUBCLASS_FOCUS[who.subclassId] : undefined);

/** The item is good for something under this rule: a focus, a pouch, or a priced component. */
export const forCasting = (item: Ref): boolean => item.index === COMPONENT_POUCH || item.index === SPELLBOOK || focusKinds(item).length > 0 || materialOf(item.index) !== undefined;

const served = (part: MaterialPart, def: MaterialDef): boolean => def.kinds.some((kind) => kind === part.kind || part.or?.includes(kind));
const adds = (part: MaterialPart): boolean => part.sums === true || MEASURED.includes(part.kind);

/**
 * Picks what a casting takes for one component out of what is there: the
 * cheapest that will do. `have` counts the items by their index. Undefined
 * when it is not enough.
 */
export function pickMaterial(part: MaterialPart, have: Readonly<Record<string, number>>, targets = 1): Record<string, number> | undefined {
  const wanted = (part.count ?? 1) * (part.each ? Math.max(1, targets) : 1);
  const usable = Object.entries(have)
    .flatMap(([index, count]) => { const def = materialOf(index); return def && count > 0 && served(part, def) ? [{ index, count, gp: def.gp }] : []; })
    .sort((a, b) => a.gp - b.gp || a.index.localeCompare(b.index));
  const picked: Record<string, number> = {};
  if (!adds(part)) {
    let left = wanted;
    for (const { index, count, gp } of usable) {
      if (left === 0 || gp < part.gp) continue;
      picked[index] = Math.min(count, left);
      left -= picked[index];
    }
    return left === 0 ? picked : undefined;
  }
  // From the largest measure down, the last bit with the smallest that covers it, and then without whatever that made needless.
  let left = part.gp * wanted;
  for (const { index, count, gp } of [...usable].reverse()) {
    const take = Math.min(count, Math.floor(left / gp));
    if (take > 0) { picked[index] = take; left -= take * gp; }
  }
  if (left > 0) {
    const last = usable.find(({ index, count, gp }) => gp >= left && count > (picked[index] ?? 0));
    if (!last) return undefined;
    picked[last.index] = (picked[last.index] ?? 0) + 1;
    left -= last.gp;
    for (const { index, gp } of usable) {
      while ((picked[index] ?? 0) > 0 && left + gp <= 0) { picked[index]! -= 1; left += gp; }
      if (picked[index] === 0) delete picked[index];
    }
  }
  return picked;
}

/** A component a caster lacks: what it is, what it must be worth, and the item that would do, where the game sells one. */
export interface MissingMaterial {
  kind: MaterialKind;
  gp: number;
  /** The cheapest item that serves, and how many of it. None for a weapon or for coins. */
  item?: string;
  count: number;
  /** `gp` is what all of it is worth together: dust, incense and the like are measured, and not counted. */
  total?: true;
}

export function missingMaterial(part: MaterialPart, targets = 1): MissingMaterial {
  const wanted = (part.count ?? 1) * (part.each ? Math.max(1, targets) : 1);
  const usable = Object.entries({ ...FAMILIAR_ITEMS, ...COMPONENT_ITEMS }).filter(([index, def]) => index !== 'crystal-ball' && served(part, def)).sort(([, a], [, b]) => a.gp - b.gp);
  if (!adds(part)) {
    const fit = usable.find(([, def]) => def.gp >= part.gp);
    return { kind: part.kind, gp: part.gp, count: wanted, ...(fit ? { item: fit[0] } : {}) };
  }
  // One measure of it where there is one that will do, else as many of the largest as it takes.
  const fit = usable.find(([, def]) => def.gp >= part.gp * wanted) ?? usable.at(-1);
  return { kind: part.kind, gp: part.gp * wanted, total: true, count: fit ? Math.ceil((part.gp * wanted) / fit[1].gp) : 1, ...(fit ? { item: fit[0] } : {}) };
}

/** The spells an item is a priced component of, by index: alone, or as one of several of its kind. */
export function spellsServed(index: string): string[] {
  const def = materialOf(index);
  return def ? Object.entries(SPELL_MATERIALS).flatMap(([spell, parts]) => (parts.some((part) => served(part, def) && (adds(part) || def.gp >= part.gp)) ? [spell] : [])) : [];
}
