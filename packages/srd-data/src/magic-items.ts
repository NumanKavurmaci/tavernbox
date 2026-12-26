import { CLASS_IDS, SPECIES_IDS, type Ability, type ConditionId, type DamageType, type Edge, type ItemBoon, type ItemCast, type ItemPower, type MagicItemDef, type MagicSlot, type WeaponRider } from '@dnd/rules-engine';
import { allArmor, allEquipment, allWeapons } from './equipment.ts';
import { findSrd, type SrdEntry } from './raw.ts';

/**
 * The SRD magic items as the rules engine reads them. Where an item sits and
 * what plain weapon or armor it is made from come out of the item's own
 * entry in the rule data; what the item does is written down here, item by
 * item, in `MAGIC_ITEMS`.
 */

/** What an item does, and where its entry in the rule data does not say enough, where it sits. */
type Mechanics = Partial<Omit<MagicItemDef, 'index' | 'bases'>>;

/** A +1, +2 or +3 to Armor Class from armor or a shield, and to attack and damage rolls from a weapon. */
const plus = (bonus: number): { armor: Mechanics; weapon: Mechanics } => ({ armor: { mods: { ac: bonus } }, weapon: { weapon: { bonus } } });

/** "Your Strength is 21 while you wear this": no effect on a score that is as high without it. */
const score = (ability: Ability, to: number): Mechanics => ({ mods: { scores: [{ ability, to }] } });
/** "Your Dexterity increases by 2, to a maximum of 20." */
const raised = (ability: Ability): Mechanics => ({ mods: { scores: [{ ability, by: 2 }] } });
const resists = (...types: DamageType[]): Mechanics => ({ mods: { resistances: types } });
const swims: Mechanics = { mods: { swims: true } };

type EdgeRule = Omit<Edge, 'label'>;
const AGAINST_MAGIC: EdgeRule = { mode: 'advantage', on: 'save', magic: true };
const STEALTHY: EdgeRule = { mode: 'advantage', on: 'check', skill: 'stealth' };
/** Advantage on Initiative rolls and on Wisdom (Perception) checks. */
const ALERT: EdgeRule[] = [{ mode: 'advantage', on: 'initiative' }, { mode: 'advantage', on: 'check', skill: 'perception' }];

/** The items that come in one kind for each of these, by the end of their index: "ring-of-resistance-fire". */
const kinds = <K extends string>(family: string, each: Record<K, Mechanics>): Record<string, Mechanics> =>
  Object.fromEntries(Object.entries<Mechanics>(each).map(([kind, mechanics]) => [`${family}-${kind}`, mechanics]));

/** The damage types an Armor or a Ring of Resistance comes in. */
const RESISTED: readonly DamageType[] = ['acid', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'poison', 'psychic', 'radiant', 'thunder'];
/** The damage a weapon's blow deals: the kinds an Armor of Vulnerability comes in. */
const BLOWS: readonly DamageType[] = ['bludgeoning', 'piercing', 'slashing'];
const byType = (family: string, types: readonly DamageType[]): Record<string, Mechanics> => kinds(family, Object.fromEntries(types.map((type) => [type, resists(type)])));

/** Dice a magic weapon's hit deals on top; of the weapon's own damage type when none is named. */
const more = (dice: string, type?: DamageType): Pick<WeaponRider, 'extra'> => ({ extra: { dice, ...(type ? { type } : {}) } });
/** A flat amount more, which a Critical Hit does not double. */
const flat = (amount: number, type: DamageType): Pick<WeaponRider, 'damage'> => ({ damage: [{ dice: `${amount}`, type }] });
const UNHOLY = ['fiend', 'undead'];
const ON_A_20 = { natural20: true } as const;

/** An item with charges: how many, the dice of those the dawn brings back (all of them without dice), and the spells they pay for. */
const charged = (max: number, regain: string | undefined, casts: readonly ItemCast[], rest: Mechanics = {}): Mechanics => ({ ...rest, charges: { max, ...(regain ? { regain } : {}) }, casts });
/** A spell for so many charges; with `dc`, against the item's own save DC. */
const spell = (index: string, charges: number, more: Omit<ItemCast, 'spell' | 'charges'> = {}): ItemCast => ({ spell: index, charges, ...more });
/** The spells of a table, each for its charges, all against one DC where the item has one. */
const spells = (costs: Record<string, number>, dc?: number): ItemCast[] => Object.entries(costs).map(([index, charges]) => spell(index, charges, dc === undefined ? {} : { dc }));
/** A wand's seven charges, of which 1d6 + 1 come back. */
const wand = (casts: readonly ItemCast[]): Mechanics => charged(7, '1d6+1', casts);
/** A spell the item casts as often as its bearer likes, or so many times between two dawns. */
const atWill = (index: string, more: Omit<ItemCast, 'spell'> = {}): ItemCast => ({ spell: index, ...more });
const daily = (index: string, more: Omit<ItemCast, 'spell' | 'daily'> = {}): ItemCast => ({ spell: index, daily: 1, ...more });

/** How a power is paid: with charges of the item, or so many times between two dawns; nothing for one that is free. */
type Paid = Pick<ItemPower, 'charges' | 'daily'>;
const ONCE: Paid = { daily: 1 };
/** "Your score increases by 2, to a maximum of 30": a Manual or a Tome. */
const studied = (ability: Ability): Mechanics => ({ mods: { scores: [{ ability, by: 2, max: 30 }] } });
/** One use, and none of it comes back at dawn. */
const SPENT = { max: 1, regain: '0' };
const ELEMENTS = ['air', 'earth', 'fire', 'water'] as const;
/** A power that works on whoever uses the item. */
const boon = (id: string, name: string, time: 'action' | 'bonus', self: ItemBoon, paid: Paid = {}): ItemPower => ({ id, name, time, ...paid, self });
/** A power that calls creatures of the rule data to fight for its user. */
const calls = (id: string, name: string, creatures: readonly string[], paid: Paid, count = 1): ItemPower => boon(id, name, 'action', { summon: { creatures, ...(count > 1 ? { count } : {}) } }, paid);
/**
 * A power that leaves those who fail a save with a condition for a minute;
 * each repeats the save at the end of its turns. `target`: one creature within
 * so many feet, or the shape that catches them.
 */
const afflicts = (id: string, name: string, condition: ConditionId, save: { ability: Ability; dc: number }, target: NonNullable<ItemPower['action']>['target'], paid: Paid): ItemPower => ({
  id,
  name,
  time: 'action',
  ...paid,
  action: { save, target, onSuccess: 'none', effects: [{ conditions: [{ id: condition, repeat: true }] }] },
});
const one = (range: number): NonNullable<ItemPower['action']>['target'] => ({ max: 1, range });
/** "Each creature of your choice within 30 feet of you." */
const CHOSEN_30: NonNullable<ItemPower['action']>['target'] = { max: 20, range: 'self', shape: { kind: 'emanation', feet: 30 }, spares: true };
const CONE_30: NonNullable<ItemPower['action']>['target'] = { max: 20, range: 'self', shape: { kind: 'cone', feet: 30 } };
/** A power the story tells of: the rules count what it costs, and the GM says what comes of it. */
const tells = (id: string, name: string, paid: Paid = {}): ItemPower => boon(id, name, 'action', { told: true }, paid);
/** What the rules apply nothing of: the item's own text says what it does, and the GM plays it. */
const told = (...indexes: string[]): Record<string, Mechanics> => Object.fromEntries(indexes.map((index) => [index, { narrative: true }]));
const terror = (id: string, name: string): ItemPower => afflicts(id, name, 'frightened', { ability: 'wis', dc: 15 }, CHOSEN_30, { charges: 1 });

/** The Strength of a giant's belt. */
const GIANTS = { hill: 21, frost: 23, stone: 23, fire: 25, cloud: 27, storm: 29 };
/** The damage the scales of a dragon turn aside. */
const DRAGONS: Record<string, DamageType> = { black: 'acid', blue: 'lightning', brass: 'fire', bronze: 'lightning', copper: 'acid', gold: 'fire', green: 'poison', red: 'fire', silver: 'cold', white: 'cold' };

export const MAGIC_ITEMS: Readonly<Record<string, Mechanics>> = {
  'weapon-1': plus(1).weapon,
  'weapon-2': plus(2).weapon,
  'weapon-3': plus(3).weapon,
  'armor-1': plus(1).armor,
  'armor-2': plus(2).armor,
  'armor-3': plus(3).armor,
  'shield-1': plus(1).armor,
  'shield-2': plus(2).armor,
  'shield-3': plus(3).armor,
  'dwarven-plate': plus(2).armor,
  'cloak-of-protection': { mods: { ac: 1, saves: 1 } },
  'ring-of-protection': { mods: { ac: 1, saves: 1 } },
  'stone-of-good-luck-luckstone': { mods: { checks: 1, saves: 1 } },
  'mantle-of-spell-resistance': { mods: { edges: [AGAINST_MAGIC] } },
  'boots-of-elvenkind': { mods: { edges: [STEALTHY] } },
  'cloak-of-elvenkind': { mods: { edges: [STEALTHY] } },

  // Ability scores.
  'headband-of-intellect': score('int', 19),
  'gauntlets-of-ogre-power': score('str', 19),
  'amulet-of-health': score('con', 19),
  ...kinds('belt-of-giant-strength', Object.fromEntries(Object.entries(GIANTS).map(([giant, strength]) => [giant, score('str', strength)]))),
  // What the belt gives someone who is no dwarf, a dwarf has already.
  'belt-of-dwarvenkind': { mods: { scores: [{ ability: 'con', by: 2 }], resistances: ['poison'], edges: [{ mode: 'advantage', on: 'save', against: 'poisoned' }] } },
  ...kinds('ioun-stone', {
    agility: raised('dex'),
    fortitude: raised('con'),
    insight: raised('wis'),
    intellect: raised('int'),
    leadership: raised('cha'),
    strength: raised('str'),
    protection: { mods: { ac: 1 } },
    awareness: { mods: { edges: ALERT } },
    // 15 Hit Points at the end of each hour.
    regeneration: { mods: { mends: '15' } },
    reserve: { stores: 4 },
  }),

  // Resistance and Immunity.
  ...byType('armor-of-resistance', RESISTED),
  ...byType('ring-of-resistance', RESISTED),
  // Cursed: Resistance to one of the three, and Vulnerability to the other two for as long as the bond holds.
  ...kinds('armor-of-vulnerability', Object.fromEntries(BLOWS.map((type) => [type, { curse: true, mods: { resistances: [type], vulnerabilities: BLOWS.filter((other) => other !== type) } }]))),
  ...kinds('dragon-scale-mail', Object.fromEntries(Object.entries(DRAGONS).map(([dragon, type]) => [dragon, { mods: { ac: 1, resistances: [type] } }]))),
  'armor-of-invulnerability': resists('bludgeoning', 'piercing', 'slashing'),
  'boots-of-the-winterlands': resists('cold'),
  'brooch-of-shielding': resists('force'),
  'periapt-of-proof-against-poison': { mods: { immunities: ['poison'], conditionImmunities: ['poisoned'] } },

  // Armor and shields that are more than a bonus.
  'adamantine-armor': { mods: { critProof: true } },
  'mithral-armor': { armor: { light: true } },
  'elven-chain': { armor: { trained: true }, mods: { ac: 1 } },
  'glamoured-studded-leather': plus(1).armor,
  // Cursed: it does not come off. Its claws and its Disadvantage against demons are the GM's to tell.
  'demon-armor': { ...plus(1).armor, curse: true },
  'bracers-of-defense': { bare: true, mods: { ac: 2 } },
  'scarab-of-protection': { mods: { ac: 1, edges: [AGAINST_MAGIC] } },
  'sentinel-shield': { mods: { edges: ALERT } },
  'spellguard-shield': { mods: { edges: [AGAINST_MAGIC, { mode: 'disadvantage', on: 'attacked', spell: true }] } },
  'shield-of-the-cavalier': plus(2).armor,

  // Senses, skills and movement.
  'eyes-of-the-eagle': { mods: { edges: [{ mode: 'advantage', on: 'check', skill: 'perception' }] } },
  'rod-of-alertness': { mods: { edges: ALERT }, casts: ['detect-evil-and-good', 'detect-magic', 'detect-poison-and-disease', 'see-invisibility'].map((index) => atWill(index)) },
  'ring-of-swimming': swims,
  'cloak-of-the-manta-ray': swims,
  'gloves-of-swimming-and-climbing': swims,
  'bracers-of-archery': { mods: { weapons: [{ kinds: ['longbow', 'shortbow'], damage: 2, proficient: true }] } },

  // Spellcasting.
  'wand-of-the-war-mage-1': { mods: { spellAttack: 1 } },
  'wand-of-the-war-mage-2': { mods: { spellAttack: 2 } },
  'wand-of-the-war-mage-3': { mods: { spellAttack: 3 } },
  'robe-of-the-archmagi': { mods: { spellAttack: 2, spellDc: 2, edges: [AGAINST_MAGIC] } },
  // Its six stars are its charges: each is a Magic Missile of level 5.
  'robe-of-stars': charged(6, '1d6', [spell('magic-missile', 1, { level: 5 })], { mods: { saves: 1 } }),
  'talisman-of-pure-good': { mods: { spellAttack: 2 } },
  'talisman-of-ultimate-evil': { mods: { spellAttack: 2 } },

  // Magic weapons with more to them than their bonus: what they do on a hit comes with them, here is what they add to every roll.
  // Cursed: its bearer will not part with it. The berserk state is the GM's to tell.
  'berserker-axe': { ...plus(1).weapon, curse: true },
  'dagger-of-venom': plus(1).weapon,
  defender: plus(3).weapon,
  'dragon-slayer': { weapon: { bonus: 1, riders: [{ types: ['dragon'], ...more('3d6') }] } },
  // Thrown, and back in the hand after every throw.
  'dwarven-thrower': {
    weapon: {
      bonus: 3,
      properties: ['thrown'],
      range: { normal: 20, long: 60 },
      returns: true,
      riders: [{ ranged: true, notTypes: ['giant'], ...more('1d8', 'force') }, { ranged: true, types: ['giant'], ...more('2d8', 'force') }],
    },
  },
  'energy-bow': { weapon: { bonus: 1, deals: ['force'] } },
  // Ablaze whenever it is in the hand: the Bonus Action that lights it is not asked for.
  'flame-tongue': { weapon: { riders: [more('2d6', 'fire')] } },
  'frost-brand': { weapon: { riders: [more('1d6', 'cold')] }, ...resists('fire') },
  'giant-slayer': { weapon: { bonus: 1, riders: [{ types: ['giant'], ...more('2d6'), save: { ability: 'str', dc: 15 }, conditions: [{ id: 'prone' }] }] } },
  'hammer-of-thunderbolts': plus(1).weapon,
  // The Advantage of its aura is its wielder's own; the friends around the Paladin do not have it.
  'holy-avenger': { weapon: { bonus: 3, riders: [{ types: UNHOLY, ...more('2d10', 'radiant') }] }, mods: { edges: [AGAINST_MAGIC] } },
  'luck-blade': { ...plus(1).weapon, mods: { saves: 1 } },
  'mace-of-disruption': {
    weapon: {
      riders: [
        { types: UNHOLY, ...more('2d6', 'radiant') },
        { types: UNHOLY, hpAtMost: 25, save: { ability: 'wis', dc: 15 }, slays: true, saved: [{ id: 'frightened', until: 'source-turn-end' }] },
      ],
    },
  },
  'mace-of-smiting': {
    weapon: {
      bonus: 1,
      versus: { types: ['construct'], bonus: 3 },
      riders: [
        { ...ON_A_20, notTypes: ['construct'], ...flat(7, 'bludgeoning') },
        { ...ON_A_20, types: ['construct'], ...flat(14, 'bludgeoning') },
        { ...ON_A_20, types: ['construct'], hpAtMost: 25, slays: true },
      ],
    },
  },
  // Five charges, of the 1d8 + 1 it is found with; they never come back.
  'nine-lives-stealer': {
    weapon: { bonus: 2, riders: [{ ...ON_A_20, hpAtMost: 99, notTypes: ['construct', 'undead'], save: { ability: 'con', dc: 15 }, slays: true, spends: true }] },
    charges: { max: 5, regain: '0' },
  },
  'quarterstaff-of-the-acrobat': { ...plus(2).weapon, mods: { edges: [{ mode: 'advantage', on: 'check', skill: 'acrobatics' }] } },
  'rod-of-lordly-might': plus(3).weapon,
  'scimitar-of-speed': plus(2).weapon,
  'staff-of-power': charged(
    20,
    '2d8+4',
    [...spells({ 'cone-of-cold': 5, 'globe-of-invulnerability': 6, 'hold-monster': 5, levitate: 2, 'magic-missile': 1, 'ray-of-enfeeblement': 1, 'wall-of-force': 5 }), spell('fireball', 5, { level: 5 }), spell('lightning-bolt', 5, { level: 5 })],
    { ...plus(2).weapon, mods: { ac: 2, saves: 2, spellAttack: 2 } },
  ),
  'staff-of-striking': { weapon: { bonus: 3, riders: [{ paid: { each: 1, most: 3 }, ...more('1d6', 'force') }] }, charges: { max: 10, regain: '1d6+4' } },
  // The hour of weakness it leaves behind is not played out.
  'staff-of-withering': { weapon: { riders: [{ paid: { each: 1, most: 1 }, ...more('2d10', 'necrotic') }] }, charges: { max: 3, regain: '1d3' } },
  'staff-of-the-magi': charged(
    50,
    '4d6+2',
    [
      ...spells({
        'arcane-lock': 0, 'conjure-elemental': 7, 'detect-magic': 0, 'dispel-magic': 3, 'enlarge-reduce': 0, 'flaming-sphere': 2, 'ice-storm': 4, invisibility: 2, knock: 2, light: 0,
        'mage-hand': 0, passwall: 5, 'plane-shift': 7, 'protection-from-evil-and-good': 0, telekinesis: 5, 'wall-of-fire': 4, web: 2,
      }),
      spell('fireball', 7, { level: 7 }),
      spell('lightning-bolt', 7, { level: 7 }),
    ],
    { ...plus(2).weapon, mods: { spellAttack: 2, edges: [AGAINST_MAGIC] } },
  ),
  'staff-of-the-woodlands': charged(
    6,
    '1d6',
    spells({ 'animal-friendship': 1, awaken: 5, barkskin: 2, 'locate-animals-or-plants': 2, 'pass-without-trace': 2, 'speak-with-animals': 1, 'speak-with-plants': 3, 'wall-of-thorns': 6 }),
    { ...plus(2).weapon, mods: { spellAttack: 2 } },
  ),
  // What it adds to a hit once a day (Lightning, Thunder, both at once) is left out; its two Magic actions are here, each once a day.
  'staff-of-thunder-and-lightning': {
    ...plus(2).weapon,
    powers: [
      { id: 'strike', name: 'Lightning Strike', time: 'action', daily: 1, action: { save: { ability: 'dex', dc: 17 }, target: { max: 20, range: 'self', shape: { kind: 'line', feet: 120, own: true } }, damage: [{ dice: '9d6', type: 'lightning' }], onSuccess: 'half' } },
      {
        id: 'clap',
        name: 'Thunderclap',
        time: 'action',
        daily: 1,
        action: { save: { ability: 'con', dc: 17 }, target: { max: 20, range: 'self', shape: { kind: 'emanation', feet: 60 } }, damage: [{ dice: '2d6', type: 'thunder' }], onSuccess: 'half', effects: [{ conditions: [{ id: 'deafened' }] }] },
      },
    ],
  },
  'sun-blade': { weapon: { bonus: 2, deals: ['radiant'], properties: ['finesse'], riders: [{ types: ['undead'], ...more('1d8', 'radiant') }] } },
  'sword-of-life-stealing': { weapon: { riders: [{ ...ON_A_20, notTypes: ['construct', 'undead'], ...flat(15, 'necrotic'), leech: true }] } },
  // The Exhaustion level of its 20 is left out.
  'sword-of-sharpness': { weapon: { riders: [{ ...ON_A_20, ...flat(14, 'slashing') }] } },
  'sword-of-wounding': { weapon: { riders: [more('2d6', 'necrotic'), { save: { ability: 'con', dc: 15 }, marks: [{ id: 'no-healing', repeat: true }] }] } },
  'thunderous-greatclub': { weapon: { riders: [more('1d8', 'thunder')] }, ...score('str', 20) },
  'vicious-weapon': { weapon: { riders: [more('2d6')] } },
  // A 20 takes the head off what has one; what keeps its head (an Ooze, a creature that spends Legendary Resistance) takes 30 more instead.
  'vorpal-sword': { weapon: { bonus: 3, pierces: ['slashing'], riders: [{ ...ON_A_20, notTypes: ['ooze'], slays: true }, { ...ON_A_20, ...flat(30, 'slashing') }] } },
  // Its wielder's own Advantage on Initiative; the allies within 30 feet do not have it.
  'weapon-of-warning': { mods: { edges: [{ mode: 'advantage', on: 'initiative' }] } },

  /* Charges, and the spells cast from items. The last charge never destroys an item here. */
  'wand-of-binding': wand(spells({ 'hold-monster': 5, 'hold-person': 2 }, 17)),
  'wand-of-fear': wand(spells({ command: 1, fear: 3 }, 15)),
  'wand-of-fireballs': wand([spell('fireball', 1, { upTo: 3, dc: 15 })]),
  'wand-of-lightning-bolts': wand([spell('lightning-bolt', 1, { upTo: 3, dc: 15 })]),
  'wand-of-magic-missiles': wand([spell('magic-missile', 1, { upTo: 3 })]),
  'wand-of-polymorph': wand([spell('polymorph', 1, { dc: 15 })]),
  'wand-of-web': wand([spell('web', 1, { dc: 13 })]),
  'wand-of-magic-detection': charged(3, '1d3', [spell('detect-magic', 1)]),
  'staff-of-charming': charged(10, '1d8+2', spells({ 'charm-person': 1, command: 1, 'comprehend-languages': 1 })),
  'staff-of-fire': charged(10, '1d6+4', spells({ 'burning-hands': 1, fireball: 3, 'wall-of-fire': 4 }), resists('fire')),
  'staff-of-frost': charged(10, '1d6+4', spells({ 'cone-of-cold': 5, 'fog-cloud': 1, 'ice-storm': 4, 'wall-of-ice': 4 }), resists('cold')),
  // Cure Wounds for a charge a level, up to level 4.
  'staff-of-healing': charged(10, '1d6+4', [spell('cure-wounds', 1, { upTo: 4 }), spell('lesser-restoration', 2), spell('mass-cure-wounds', 5)]),
  'staff-of-swarming-insects': charged(10, '1d6+4', spells({ 'giant-insect': 4, 'insect-plague': 5 })),
  'trident-of-fish-command': charged(3, '1d3', [spell('dominate-beast', 1, { dc: 15 })]),
  'eyes-of-charming': charged(3, undefined, [spell('charm-person', 1, { upTo: 3, dc: 13 })]),
  'medallion-of-thoughts': charged(5, '1d4', [spell('detect-thoughts', 1, { dc: 13 })]),
  'helm-of-teleportation': charged(3, '1d3', [spell('teleport', 1)]),
  'ring-of-animal-influence': charged(3, '1d3', spells({ 'animal-friendship': 1, fear: 1, 'speak-with-animals': 1 }, 13)),
  'rod-of-resurrection': charged(5, '1', spells({ heal: 1, resurrection: 5 })),
  // Shield is a Reaction, which an item has no way to offer here.
  'cube-of-force': charged(10, '1d6', spells({ 'mage-armor': 1, 'tiny-hut': 3, 'private-sanctum': 4, 'resilient-sphere': 4, 'wall-of-force': 5 }, 17)),
  // Its three wishes do not come back.
  'ring-of-three-wishes': charged(3, '0', [spell('wish', 1)]),
  'ring-of-shooting-stars': charged(6, '1d6', [atWill('dancing-lights'), atWill('light'), spell('faerie-fire', 1)]),
  'hat-of-disguise': { casts: [atWill('disguise-self', { self: true })] },
  'boots-of-levitation': { casts: [atWill('levitate', { self: true })] },
  'ring-of-jumping': { casts: [atWill('jump', { self: true })] },
  'ring-of-water-walking': { casts: [atWill('water-walk', { self: true })] },
  'ring-of-telekinesis': { casts: [atWill('telekinesis')] },
  'helm-of-comprehending-languages': { casts: [atWill('comprehend-languages')] },
  'crystal-ball': { casts: [atWill('scrying', { dc: 17 })] },
  // The fan's growing chance to tear is left out.
  'wind-fan': { casts: [atWill('gust-of-wind', { dc: 13 })] },
  'circlet-of-blasting': { casts: [daily('scorching-ray', { attack: 5 })] },
  'cape-of-the-mountebank': { casts: [daily('dimension-door')] },
  'helm-of-telepathy': { casts: [daily('detect-thoughts', { dc: 13 }), daily('suggestion', { dc: 13 })] },
  'sending-stones': { casts: [daily('sending')] },
  // Its Climb Speed and its ease in webs are left out.
  'cloak-of-arachnida': { ...resists('poison'), casts: [daily('web', { dc: 13 })] },
  // What its holder does with it, other than cast a spell. A Long Rest stands for the dawn, and for the hours the wings take to come back.
  'wings-of-flying': { powers: [boon('wings', 'Wings', 'action', { fly: 60 }, ONCE)] },
  'winged-boots': { charges: { max: 4, regain: '1d4' }, powers: [boon('fly', 'Fly', 'action', { fly: 30 }, { charges: 1 })] },
  // Ten minutes of it in all: one use a day covers a fight.
  'boots-of-speed': { powers: [boon('click', 'Click the heels', 'bonus', { swift: true }, ONCE)] },
  'pearl-of-power': { powers: [boon('regain', 'Regain a spell slot', 'action', { slot: 3 }, ONCE)] },
  'ring-of-invisibility': { powers: [boon('vanish', 'Turn Invisible', 'action', { invisible: true })] },
  'cloak-of-invisibility': { charges: { max: 3, regain: '1d3' }, powers: [boon('hood', 'Pull the hood up', 'action', { invisible: true }, { charges: 1 })] },
  'ring-of-evasion': { charges: { max: 3, regain: '1d3' }, powers: [{ id: 'evade', name: 'Evasion', time: 'reaction', when: 'dex-save-failed', charges: 1 }] },
  'wand-of-paralysis': { charges: { max: 7, regain: '1d6+1' }, powers: [afflicts('ray', 'Paralyzing ray', 'paralyzed', { ability: 'con', dc: 15 }, one(60), { charges: 1 })] },
  'pipes-of-haunting': { charges: { max: 3, regain: '1d3' }, powers: [terror('tune', 'Eerie tune')] },
  // The flight of those it frightens is left to whoever plays them.
  'mace-of-terror': { weapon: {}, charges: { max: 3, regain: '1d3' }, powers: [terror('terror', 'Wave of terror')] },
  // Its fifty charges never come back.
  'gem-of-brightness': {
    charges: { max: 50, regain: '0' },
    powers: [
      afflicts('beam', 'Blinding beam', 'blinded', { ability: 'con', dc: 15 }, one(60), { charges: 1 }),
      afflicts('flare', 'Blinding flare', 'blinded', { ability: 'con', dc: 15 }, CONE_30, { charges: 5 }),
    ],
  },
  // The one chance in five that it bursts is left out; once a day stands in for the risk.
  'horn-of-blasting': {
    powers: [{ id: 'blast', name: 'Blast', time: 'action', daily: 1, action: { save: { ability: 'con', dc: 15 }, target: CONE_30, damage: [{ dice: '5d8', type: 'thunder' }], onSuccess: 'half', effects: [{ conditions: [{ id: 'deafened' }] }] } }],
  },
  // The bolt is a Line of 120 feet from the thrower, and whoever stands in it saves.
  'javelin-of-lightning': {
    weapon: { deals: ['piercing', 'lightning'] },
    powers: [{ id: 'bolt', name: 'Lightning Bolt', time: 'action', daily: 1, action: { save: { ability: 'dex', dc: 13 }, target: { max: 20, range: 'self', shape: { kind: 'line', feet: 120, own: true } }, damage: [{ dice: '4d6', type: 'lightning' }], onSuccess: 'half' } }],
  },

  // What works by itself while it is worn.
  'cloak-of-displacement': { mods: { traits: ['displacement'] } },
  'ring-of-free-action': { mods: { traits: ['free-moving'] } },
  'ring-of-feather-falling': { mods: { traits: ['feather-fall'] } },
  'periapt-of-wound-closure': { mods: { traits: ['life-preservation', 'healing-boost'] } },
  'boots-of-striding-and-springing': { mods: { traits: ['striding'] } },
  'ring-of-warmth': { mods: { soaks: [{ types: ['cold'], dice: '2d8' }] } },
  // 1d6 Hit Points every 10 minutes: an hour of rest is six of them.
  'ring-of-regeneration': { mods: { mends: '6d6' } },
  // It is found empty: what the GM would have put in it is the GM's to cast into it in the story.
  'ring-of-spell-storing': { stores: 5 },
  'goggles-of-night': { mods: { darkvision: 60 } },
  'robe-of-eyes': { mods: { darkvision: 120, edges: [{ mode: 'advantage', on: 'check', skill: 'perception' }] } },
  'necklace-of-adaptation': { mods: { edges: [{ mode: 'advantage', on: 'save', against: 'poisoned' }] } },
  'gloves-of-thievery': { mods: { checkOf: { 'sleight-of-hand': 5 } } },
  'cloak-of-the-bat': { mods: { edges: [STEALTHY] }, casts: [daily('polymorph', { self: true })] },
  // Six beads, of the 1d6 + 3 it is found with; each one more than the first adds 1d6 to a Fireball that stays at level 3, to 12d6.
  'necklace-of-fireballs': charged(6, '0', [spell('fireball', 1, { level: 3, upTo: 5, sameLevel: true, range: 60, dc: 15 })]),

  // The last of them: what the rules can count, and the rest for the story.
  // Ten uses, and none come back.
  'chime-of-opening': charged(10, '0', [spell('knock', 1)]),
  'plate-armor-of-etherealness': { casts: [daily('etherealness', { self: true })] },
  'crystal-ball-of-mind-reading': { casts: [atWill('scrying', { dc: 17 }), atWill('detect-thoughts', { dc: 17 })] },
  'crystal-ball-of-telepathy': { casts: [atWill('scrying', { dc: 17 }), daily('suggestion', { dc: 17 })] },
  'crystal-ball-of-true-seeing': { casts: [atWill('scrying', { dc: 17 })] },
  'periapt-of-health': { mods: { edges: [{ mode: 'advantage', on: 'save', against: 'poisoned' }] }, powers: [boon('mend', 'Mend', 'action', { heal: '2d4+2' }, ONCE)] },
  // The spell that fails against the wearer is not turned back on its caster.
  'ring-of-spell-turning': { mods: { edges: [AGAINST_MAGIC] }, narrative: true },
  // Their charges are counted; what a use shows or does is the GM's to tell.
  'gem-of-seeing': { charges: { max: 3, regain: '1d3' }, powers: [tells('peer', 'Peer through the gem', { charges: 1 })] },
  'wand-of-secrets': { charges: { max: 3, regain: '1d3' }, powers: [tells('seek', 'Seek', { charges: 1 })] },
  'wand-of-enemy-detection': { charges: { max: 7, regain: '1d6+1' }, powers: [tells('seek', 'Seek', { charges: 1 })] },
  'wand-of-wonder': { charges: { max: 7, regain: '1d6+1' }, powers: [tells('wonder', 'Wonder', { charges: 1 })] },
  'pipes-of-the-sewers': { charges: { max: 3, regain: '1d3' }, powers: [tells('call', 'Call the rats', { charges: 1 })] },
  'robe-of-scintillating-colors': { charges: { max: 3, regain: '1d3' }, powers: [tells('dazzle', 'Dazzle', { charges: 1 })] },
  'ring-of-the-ram': { charges: { max: 3, regain: '1d3' }, powers: [tells('ram', 'Ram', { charges: 1 })] },
  'iron-bands': { powers: [tells('throw', 'Throw', ONCE)] },
  // Weapons and shields like any other of their make; what else they do is told.
  'dancing-sword': { weapon: {}, narrative: true },
  oathbow: { weapon: {}, narrative: true },
  ...told('animated-shield', 'arrow-catching-shield'),
  // Cursed: the bond holds, and what the curse does with arrows is the GM's to tell.
  'shield-of-missile-attraction': { narrative: true, curse: true },
  // A Spell Scroll in a bag names its spell ("spell-scroll:fireball"), and everything about it follows from that spell: the rules engine reads it (`scrollOf`).
  'spell-scroll': {},
  // Magic ammunition: spent on the shot it is nocked for, with its bonus on the attack and damage roll (`bases` are the plain ammunition).
  'ammunition-1': { ammunition: { bonus: 1 } },
  'ammunition-2': { ammunition: { bonus: 2 } },
  'ammunition-3': { ammunition: { bonus: 3 } },
  // Which kind of creature it slays is the story's to tell.
  ...told('ammunition-of-slaying'),
  // What calls a creature to its owner's side: the creature fights for its user until the fight is over (`ItemBoon.summon`).
  // A Bag of Tricks has three pulls a day, and a die says what comes out.
  'bag-of-tricks-gray': { powers: [calls('pull', 'Pull out a creature', ['weasel', 'giant-rat', 'badger', 'boar', 'panther', 'giant-badger', 'dire-wolf', 'giant-elk'], { daily: 3 })] },
  'bag-of-tricks-rust': { powers: [calls('pull', 'Pull out a creature', ['rat', 'owl', 'mastiff', 'goat', 'giant-goat', 'giant-boar', 'lion', 'brown-bear'], { daily: 3 })] },
  'bag-of-tricks-tan': { powers: [calls('pull', 'Pull out a creature', ['jackal', 'ape', 'baboon', 'axe-beak', 'black-bear', 'giant-weasel', 'giant-hyena', 'tiger'], { daily: 3 })] },
  // An Elemental Gem breaks: one use, and none comes back.
  ...Object.fromEntries(ELEMENTS.map((element) => [`elemental-gem-${element}`, { charges: SPENT, powers: [calls('break', 'Break the gem', [`${element}-elemental`], { charges: 1 })] }])),
  'bowl-of-commanding-water-elementals': { powers: [calls('summon', 'Call an elemental', ['water-elemental'], ONCE)] },
  'brazier-of-commanding-fire-elementals': { powers: [calls('summon', 'Call an elemental', ['fire-elemental'], ONCE)] },
  'censer-of-controlling-air-elementals': { powers: [calls('summon', 'Call an elemental', ['air-elemental'], ONCE)] },
  'stone-of-controlling-earth-elementals': { powers: [calls('summon', 'Call an elemental', ['earth-elemental'], ONCE)] },
  'ring-of-djinni-summoning': { powers: [calls('summon', 'Call the djinni', ['djinni'], ONCE)] },
  'staff-of-the-python': { powers: [calls('snake', 'Throw the staff down', ['giant-constrictor-snake'], ONCE)] },
  // The figurines: once a day here, whatever days each one sleeps in the book.
  'figurine-of-wondrous-power-bronze-griffon': { powers: [calls('wake', 'Wake the figurine', ['griffon'], ONCE)] },
  'figurine-of-wondrous-power-golden-lion': { powers: [calls('wake', 'Wake the figurine', ['lion'], ONCE, 2)] },
  'figurine-of-wondrous-power-goat-of-terror': { powers: [calls('wake', 'Wake the figurine', ['giant-goat'], ONCE)] },
  'figurine-of-wondrous-power-goat-of-traveling': { powers: [calls('wake', 'Wake the figurine', ['giant-goat'], ONCE)] },
  'figurine-of-wondrous-power-goat-of-travail': { powers: [calls('wake', 'Wake the figurine', ['giant-goat'], ONCE)] },
  'figurine-of-wondrous-power-marble-elephant': { powers: [calls('wake', 'Wake the figurine', ['elephant'], ONCE)] },
  'figurine-of-wondrous-power-obsidian-steed': { powers: [calls('wake', 'Wake the figurine', ['nightmare'], ONCE)] },
  'figurine-of-wondrous-power-onyx-dog': { powers: [calls('wake', 'Wake the figurine', ['mastiff'], ONCE)] },
  'figurine-of-wondrous-power-serpentine-owl': { powers: [calls('wake', 'Wake the figurine', ['giant-owl'], ONCE)] },
  'figurine-of-wondrous-power-silver-raven': { powers: [calls('wake', 'Wake the figurine', ['raven'], ONCE)] },
  // Left to the story: a crowd of warriors, a genie that may turn on its finder, a whip that fights by itself, a bird that carries and cannot attack, a fly the rule data has no stat block for.
  ...told('efreeti-bottle', 'feather-token-bird', 'feather-token-whip', 'horn-of-valhalla-1', 'horn-of-valhalla-2', 'horn-of-valhalla-3', 'horn-of-valhalla-4', 'figurine-of-wondrous-power-ebony-fly'),
  // Drunk or set off like any potion, and then the GM tells what it does (`ITEM_USES` in the rules engine has them).
  ...told(
    'potion-of-animal-friendship', 'potion-of-clairvoyance', 'potion-of-climbing', 'potion-of-longevity',
    'potion-of-mind-reading', 'philter-of-love', 'bead-of-nourishment', 'dust-of-dryness', 'dust-of-sneezing-and-choking',
  ),
  // A Fly Speed for the fight: a Magic action makes it hover under its rider.
  'broom-of-flying': { powers: [boon('ride', 'Ride the broom', 'action', { fly: 50 })] },
  'carpet-of-flying-3x5': { powers: [boon('ride', 'Ride the carpet', 'action', { fly: 80 })] },
  'carpet-of-flying-4x6': { powers: [boon('ride', 'Ride the carpet', 'action', { fly: 60 })] },
  'carpet-of-flying-5x7': { powers: [boon('ride', 'Ride the carpet', 'action', { fly: 40 })] },
  'carpet-of-flying-6x9': { powers: [boon('ride', 'Ride the carpet', 'action', { fly: 30 })] },
  // The books that raise an ability score by 2, and the most it can be to 30: here for whoever carries the book it has read. The days of reading are the story's.
  'manual-of-bodily-health': studied('con'),
  'manual-of-gainful-exercise': studied('str'),
  'manual-of-quickness-of-action': studied('dex'),
  'tome-of-clear-thought': studied('int'),
  'tome-of-leadership-and-influence': studied('cha'),
  'tome-of-understanding': studied('wis'),
  // What is in them does not weigh on their owner. The hole's 2,000 pounds are this game's reckoning from its size; the book gives a volume.
  'bag-of-holding': { holds: 500 },
  'handy-haversack': { holds: 120 },
  'portable-hole': { holds: 2000 },
  // Creatures the wielder chooses within 120 feet are Charmed on a failed DC 15 Wisdom save; one within 20 feet is Restrained on a failed DC 15 Dexterity save. Each repeats its save.
  'rod-of-rulership': { powers: [afflicts('rule', 'Command obedience', 'charmed', { ability: 'wis', dc: 15 }, { max: 20, range: 'self', shape: { kind: 'emanation', feet: 120 }, spares: true }, ONCE)] },
  'rope-of-entanglement': { powers: [afflicts('entangle', 'Entangle', 'restrained', { ability: 'dex', dc: 15 }, one(20), {})] },
  // What a journey, a door or a conversation is helped by: nothing a fight or a sheet has a number for.
  ...told(
    'amulet-of-proof-against-detection-and-location', 'amulet-of-the-planes', 'apparatus-of-the-crab', 'bag-of-beans', 'bag-of-devouring', 
    'candle-of-invocation', 'cubic-gate', 'decanter-of-endless-water',
    'deck-of-illusions', 'dimensional-shackles', 'dragon-orb', 'efficient-quiver', 'eversmoking-bottle', 'eyes-of-minute-seeing', 'feather-token-anchor', 'feather-token-fan',
    'feather-token-swan-boat', 'feather-token-tree', 'folding-boat', 'gloves-of-missile-snaring', 'hat-of-many-spells', 'helm-of-brilliance',
    'horseshoes-of-a-zephyr', 'horseshoes-of-speed', 'immovable-rod', 'instant-fortress', 'ioun-stone-absorption', 'ioun-stone-greater-absorption', 'ioun-stone-mastery',
    'ioun-stone-sustenance', 'iron-flask', 'lantern-of-revealing', 'manual-of-golems', 
    'marvelous-pigments', 'mirror-of-life-trapping', 'mysterious-deck', 'necklace-of-prayer-beads', 'oil-of-etherealness', 'oil-of-sharpness', 'oil-of-slipperiness', 
    'ring-of-elemental-command-air', 'ring-of-elemental-command-earth', 'ring-of-elemental-command-fire', 'ring-of-elemental-command-water', 'ring-of-mind-shielding',
    'ring-of-x-ray-vision', 'robe-of-useful-items', 'rod-of-absorption', 'rod-of-security', 'rope-of-climbing', 
    'slippers-of-spider-climbing', 'sovereign-glue', 'sphere-of-annihilation', 'talisman-of-the-sphere', 
    'universal-solvent', 'well-of-many-worlds',
  ),
};

/** Where a Wondrous Item is worn, by the kind of thing its name says it is. Anything else is carried. */
const WORN: ReadonlyArray<[RegExp, MagicSlot]> = [
  [/^(?:Cloak|Cape|Mantle|Wings) /, 'cloak'],
  [/^Robe /, 'body'],
  [/^(?:Boots|Slippers|Winged Boots)\b/, 'boots'],
  [/^(?:Helm|Hat|Headband|Circlet|Goggles|Eyes) /, 'head'],
  [/^(?:Gloves|Gauntlets|Bracers) /, 'hands'],
  [/^(?:Amulet|Necklace|Periapt|Medallion|Brooch|Scarab|Talisman) /, 'neck'],
  [/^Belt /, 'waist'],
];

/** "Weapon (Glaive, Greatsword, or Longsword)": the kind of item and what the brackets hold. */
const typeLine = (entry: SrdEntry): { kind: string; of: string } => {
  const line = Array.isArray(entry.desc) ? String(entry.desc[0] ?? '') : '';
  const [, kind = line, of = ''] = /^([^(]+?)\s*\(([^)]*)\)/.exec(line) ?? [];
  return { kind, of };
};

function slotOf(name: string, kind: string, of: string): MagicSlot {
  if (kind === 'Armor') return of === 'Shield' ? 'shield' : 'armor';
  // Ammunition is spent, not wielded.
  if (kind === 'Weapon') return /Ammunition|Rare|Uncommon/.test(of) ? 'none' : 'weapon';
  if (kind === 'Ring') return 'ring';
  if (kind === 'Rod' || kind === 'Staff' || kind === 'Wand') return 'held';
  return WORN.find(([words]) => words.test(name))?.[1] ?? 'none';
}

const named = (list: ReadonlyArray<{ index: string; name: string }>, names: string): string[] =>
  names
    .split(/,\s*(?:or\s+)?|\s+or\s+/)
    .map((name) => list.find((entry) => entry.name.toLowerCase() === name.trim().toLowerCase())?.index)
    .filter((index): index is string => index !== undefined);

/** The plain weapons or pieces of armor the item's type line allows. */
function basesOf(kind: string, of: string, text: string): string[] | undefined {
  if (kind === 'Weapon') {
    if (of === 'Any Simple or Martial') return allWeapons().map((weapon) => weapon.index);
    if (of === 'Any Melee Weapon') return allWeapons().filter((weapon) => !weapon.ranged).map((weapon) => weapon.index);
    const listed = named(allWeapons(), of);
    return listed.length > 0 ? listed : undefined;
  }
  if (kind === 'Armor') {
    const suits = allArmor().filter((armor) => armor.category !== 'shield');
    if (of === 'Shield') return ['shield'];
    if (of === 'Any Light, Medium, or Heavy') return suits.map((armor) => armor.index);
    if (of === 'Any Medium or Heavy, Except Hide Armor') return suits.filter((armor) => armor.category !== 'light' && armor.index !== 'hide-armor').map((armor) => armor.index);
    const listed = named(suits, of);
    return listed.length > 0 ? listed : undefined;
  }
  // A staff that "can be wielded as a magic Quarterstaff" is one, and so is a rod that "functions as a magic Mace".
  const wielded = /(?:wielded|functions) as a magic (\w+)/.exec(text)?.[1];
  const listed = wielded ? named(allWeapons(), wielded) : [];
  return listed.length > 0 ? listed : undefined;
}

/**
 * Who an item that asks for Attunement binds to: anyone, "Spellcaster", the
 * classes its entry lists ("Cleric, Druid, or Paladin"), or a species, with
 * the other item whose bond does as well ("Dwarf or a Creature Attuned to a
 * Belt of Dwarvenkind").
 */
function bondOf(limit: string): NonNullable<MagicItemDef['attunement']> {
  if (limit === 'Spellcaster') return { caster: true };
  const among = <T extends string>(ids: readonly T[]): T[] => ids.filter((id) => new RegExp(`\\b${id}\\b`, 'i').test(limit));
  const classes = among(CLASS_IDS);
  if (classes.length > 0) return { classes };
  const species = among(SPECIES_IDS);
  const orWith = /Attuned to an? (.+)$/.exec(limit)?.[1]?.toLowerCase().replace(/ /g, '-');
  return species.length > 0 ? { species, ...(orWith ? { orWith } : {}) } : true;
}

const found = new Map<string, MagicItemDef | undefined>();

/** One magic item for the engine. The entries that only gather their variants ("Weapon" for Weapon +1, +2 and +3) are no items. */
export function findMagicItem(index: string): MagicItemDef | undefined {
  if (found.has(index)) return found.get(index);
  const entry = findSrd('magic-items', index);
  let def: MagicItemDef | undefined;
  if (entry && !(Array.isArray(entry.variants) && entry.variants.length > 0)) {
    const { kind, of } = typeLine(entry);
    const bases = MAGIC_ITEMS[index]?.ammunition ? allEquipment().filter((piece) => piece.kind === 'ammunition').map((piece) => piece.index) : basesOf(kind, of, Array.isArray(entry.desc) ? entry.desc.join(' ') : '');
    const rarity = /^(?:Common|Uncommon|Rare|Very Rare|Legendary|Artifact)/.exec(String((entry.rarity as { name?: string } | undefined)?.name ?? ''))?.[0];
    def = {
      index,
      slot: slotOf(entry.name, kind, of),
      ...(bases ? { bases } : {}),
      ...(rarity ? { rarity: rarity.toLowerCase().replace(' ', '-') } : {}),
      ...(entry.attunement === true ? { attunement: bondOf(String(entry['limited-to'] ?? '')) } : {}),
      ...MAGIC_ITEMS[index],
    };
  }
  found.set(index, def);
  return def;
}
