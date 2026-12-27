/**
 * The creatures the Summon spells call. Each of those spells carries one stat
 * block in its own text: it grows with the slot the spell is cast with and
 * takes its attack bonus, its save DC and its Proficiency Bonus from the
 * caster. So the block is worked out here when the spell is cast, as a
 * `MonsterDef` like any other creature's, and everything a monster can do in a
 * fight is done by the code that already plays monsters. Immunity to
 * Exhaustion is not written down: the engine keeps no such immunity for any
 * creature.
 */
import type { Ability, AbilityScores } from '../../abilities.ts';
import type { ConditionId, DamageType, MonsterAction, MonsterAttack, MonsterDef, MonsterPassives, Senses, Size } from '../../content.ts';

/** What a called creature takes from the one who calls it. */
export interface Summoner {
  /** Spell attack modifier: the bonus of every attack roll of the creature. */
  attack: number;
  /** Spell save DC: what the creature's own effects are saved against. */
  dc: number;
  proficiency: number;
  /** The caller's own level, for a creature that grows with it and not with a spell slot (a Primal Companion). */
  level?: number;
}

/** What a form of the creature changes in the block all forms share. */
interface Form {
  /** The creature type, where the form decides it (an Otherworldly Steed). */
  type?: string;
  hitPoints?: number;
  armorClass?: number;
  fly?: number;
  swim?: number;
  resistances?: readonly DamageType[];
  immunities?: readonly DamageType[];
  senses?: Senses;
  passives?: MonsterPassives;
  attacks: readonly MonsterAttack[];
  actions?: readonly MonsterAction[];
}

interface Spirit {
  name: string;
  size: Size;
  type: string;
  /** The level of the spell itself: Hit Points grow for each slot level above it. */
  level: number;
  /** Armor Class before the spell's level is added. */
  armorClass: number;
  hitPoints: number;
  perLevel: number;
  speed: number;
  fly?: number;
  swim?: number;
  /** Strength, Dexterity, Constitution, Intelligence, Wisdom, Charisma. */
  abilities: readonly [number, number, number, number, number, number];
  resistances?: readonly DamageType[];
  immunities?: readonly DamageType[];
  conditionImmunities?: readonly ConditionId[];
  senses?: Senses;
  passives?: MonsterPassives;
  /** An Animated Object: its Armor Class does not grow with the slot. */
  plain?: true;
  /** It has no Multiattack, whatever the slot. */
  oneStrike?: true;
  /** The forms the caster chooses among, by the word the spell uses for each. */
  forms: Readonly<Record<string, (level: number, by: Summoner) => Form>>;
}

const DARKVISION: Senses = { darkvision: 60 };

/** "1d8 + 4 plus the spell's level". */
const plus = (dice: string, flat: number): string => `${dice}+${flat}`;

const melee = (name: string, by: Summoner, dice: string, type: DamageType, more: Partial<MonsterAttack> = {}): MonsterAttack => ({
  name,
  kind: 'melee',
  attackBonus: by.attack,
  reach: 5,
  damage: [{ dice, type }],
  ...more,
});

const ranged = (name: string, by: Summoner, feet: number, dice: string, type: DamageType, more: Partial<MonsterAttack> = {}): MonsterAttack => ({
  name,
  kind: 'ranged',
  attackBonus: by.attack,
  range: { normal: feet, long: feet },
  damage: [{ dice, type }],
  ...more,
});

/** Something the creature does to everyone around it at the end of each of its turns, its own side left alone. */
const aura = (name: string, feet: number, ability: Ability, by: Summoner, what: Pick<MonsterAction, 'damage' | 'effects'>): MonsterAction => ({
  name,
  time: 'turn-end',
  save: { ability, dc: by.dc },
  target: { max: 8, range: 'self', shape: { kind: 'emanation', feet }, spares: true },
  onSuccess: 'none',
  ...what,
});

/** The damage types a Draconic Spirit resists, one of which its caster picks for its breath and for themselves. */
export const DRACONIC_TYPES = ['acid', 'cold', 'fire', 'lightning', 'poison'] as const satisfies readonly DamageType[];

const SPIRITS: Readonly<Record<string, Spirit>> = {
  'summon-beast': {
    name: 'Bestial Spirit',
    size: 'small',
    type: 'beast',
    level: 2,
    armorClass: 11,
    hitPoints: 30,
    perLevel: 5,
    speed: 30,
    abilities: [18, 11, 16, 4, 14, 5],
    senses: DARKVISION,
    forms: Object.fromEntries(
      (
        [
          ['air', { hitPoints: 20, fly: 60, passives: { flyby: true } }],
          ['land', { passives: { packTactics: true } }],
          ['water', { swim: 30, passives: { packTactics: true } }],
        ] as const
      ).map(([form, own]) => [form, (level: number, by: Summoner): Form => ({ ...own, attacks: [melee('Rend', by, plus('1d8', 4 + level), 'piercing')] })]),
    ),
  },
  // Fey Step is played for the Mirthful mood alone; a Fuming or a Tricksy spirit is not offered. Its summoner has charmed the creature as well (`mayHarm`).
  'summon-fey': {
    name: 'Fey Spirit',
    size: 'small',
    type: 'fey',
    level: 3,
    armorClass: 12,
    hitPoints: 30,
    perLevel: 10,
    speed: 30,
    fly: 30,
    abilities: [13, 16, 14, 14, 11, 16],
    conditionImmunities: ['charmed'],
    senses: DARKVISION,
    forms: {
      mirthful: (level, by) => ({
        attacks: [melee('Fey Blade', by, plus('2d6', 3 + level), 'force')],
        actions: [
          {
            name: 'Fey Step',
            time: 'bonus',
            save: { ability: 'wis', dc: by.dc },
            target: { max: 1, range: 10 },
            onSuccess: 'none',
            effects: [{ conditions: [{ id: 'charmed', endsOnDamage: true, until: 'minute' }] }],
          },
        ],
      }),
    },
  },
  'summon-undead': {
    name: 'Undead Spirit',
    size: 'medium',
    type: 'undead',
    level: 3,
    armorClass: 11,
    hitPoints: 30,
    perLevel: 10,
    speed: 30,
    abilities: [12, 16, 15, 4, 10, 9],
    immunities: ['necrotic', 'poison'],
    conditionImmunities: ['frightened', 'paralyzed', 'poisoned'],
    senses: DARKVISION,
    forms: {
      ghostly: (level, by) => ({
        fly: 40,
        attacks: [melee('Deathly Touch', by, plus('1d8', 3 + level), 'necrotic', { effects: [{ conditions: [{ id: 'frightened', until: 'target-turn-end' }] }] })],
      }),
      putrid: (level, by) => ({
        attacks: [
          melee('Rotting Claw', by, plus('1d6', 3 + level), 'slashing', { effects: [{ needs: 'poisoned', conditions: [{ id: 'paralyzed', until: 'target-turn-end' }] }] }),
        ],
        // The poison holds through the creature's own turn and the spirit's next one, as it does for a creature that began its turn in the aura.
        actions: [aura('Festering Aura', 5, 'con', by, { effects: [{ conditions: [{ id: 'poisoned', until: 'source-turn-end' }] }] })],
      }),
      skeletal: (level, by) => ({ hitPoints: 20, attacks: [ranged('Grave Bolt', by, 150, plus('2d4', 3 + level), 'necrotic')] }),
    },
  },
  'summon-aberration': {
    name: 'Aberrant Spirit',
    size: 'medium',
    type: 'aberration',
    level: 4,
    armorClass: 11,
    hitPoints: 40,
    perLevel: 10,
    speed: 30,
    abilities: [16, 10, 15, 16, 10, 6],
    immunities: ['psychic'],
    senses: DARKVISION,
    forms: {
      beholderkin: (level, by) => ({ fly: 30, attacks: [ranged('Eye Ray', by, 150, plus('1d8', 3 + level), 'psychic')] }),
      'mind-flayer': (level, by) => ({
        attacks: [melee('Psychic Slam', by, plus('1d8', 3 + level), 'psychic')],
        actions: [aura('Whispering Aura', 5, 'wis', by, { damage: [{ dice: '2d6', type: 'psychic' }] })],
      }),
      slaad: (level, by) => ({
        passives: { regeneration: { amount: 5 } },
        attacks: [melee('Claw', by, plus('1d10', 3 + level), 'slashing', { effects: [{ marks: [{ id: 'no-healing', until: 'source-turn-start' }] }] })],
      }),
    },
  },
  // Berserk Lashing, the Reaction of a Clay spirit, is left out: a Clay spirit is the plain block.
  'summon-construct': {
    name: 'Construct Spirit',
    size: 'medium',
    type: 'construct',
    level: 4,
    armorClass: 13,
    hitPoints: 40,
    perLevel: 15,
    speed: 30,
    abilities: [18, 10, 18, 14, 11, 5],
    resistances: ['poison'],
    conditionImmunities: ['charmed', 'frightened', 'paralyzed', 'poisoned'],
    senses: DARKVISION,
    forms: Object.fromEntries(
      (
        [
          ['clay', () => ({})],
          ['metal', () => ({ passives: { heated: { dice: '1d10', type: 'fire' } } })],
          ['stone', (by: Summoner) => ({ actions: [aura('Stony Lethargy', 10, 'wis', by, { effects: [{ marks: [{ id: 'slowed', until: 'source-turn-end' }, { id: 'no-reactions', until: 'source-turn-end' }] }] })] })],
        ] as ReadonlyArray<readonly [string, (by: Summoner) => Omit<Form, 'attacks'>]>
      ).map(([form, own]) => [form, (level: number, by: Summoner): Form => ({ ...own(by), attacks: [melee('Slam', by, plus('1d8', 4 + level), 'bludgeoning')] })]),
    ),
  },
  'summon-elemental': {
    name: 'Elemental Spirit',
    size: 'medium',
    type: 'elemental',
    level: 4,
    armorClass: 11,
    hitPoints: 50,
    perLevel: 10,
    speed: 40,
    abilities: [18, 15, 17, 4, 10, 16],
    immunities: ['poison'],
    conditionImmunities: ['paralyzed', 'petrified', 'poisoned'],
    senses: DARKVISION,
    forms: Object.fromEntries(
      (
        [
          ['air', 'lightning', { fly: 40, resistances: ['lightning', 'thunder'] }],
          ['earth', 'bludgeoning', { resistances: ['piercing', 'slashing'] }],
          ['fire', 'fire', { immunities: ['poison', 'fire'] }],
          ['water', 'cold', { swim: 40, resistances: ['acid'] }],
        ] as ReadonlyArray<readonly [string, DamageType, Omit<Form, 'attacks'>]>
      ).map(([form, type, own]) => [form, (level: number, by: Summoner): Form => ({ ...own, attacks: [melee('Slam', by, plus('1d10', 4 + level), type)] })]),
    ),
  },
  // Healing Touch and the Temporary Hit Points of the Radiant Mace are left out.
  'summon-celestial': {
    name: 'Celestial Spirit',
    size: 'large',
    type: 'celestial',
    level: 5,
    armorClass: 11,
    hitPoints: 40,
    perLevel: 10,
    speed: 30,
    fly: 40,
    abilities: [16, 14, 16, 10, 14, 16],
    resistances: ['radiant'],
    conditionImmunities: ['charmed', 'frightened'],
    senses: DARKVISION,
    forms: {
      avenger: (level, by) => ({ attacks: [ranged('Radiant Bow', by, 600, plus('2d6', 2 + level), 'radiant')] }),
      defender: (level, by) => ({ armorClass: 13, attacks: [melee('Radiant Mace', by, plus('1d10', 3 + level), 'radiant')] }),
    },
  },
  'summon-dragon': {
    name: 'Draconic Spirit',
    size: 'large',
    type: 'dragon',
    level: 5,
    armorClass: 14,
    hitPoints: 50,
    perLevel: 10,
    speed: 30,
    fly: 60,
    swim: 30,
    abilities: [19, 14, 17, 10, 14, 14],
    resistances: DRACONIC_TYPES,
    conditionImmunities: ['charmed', 'frightened', 'poisoned'],
    senses: { blindsight: 30, darkvision: 60 },
    forms: Object.fromEntries(
      DRACONIC_TYPES.map((type) => [
        type,
        (level: number, by: Summoner): Form => ({
          attacks: [melee('Rend', by, plus('1d6', 4 + level), 'piercing', { reach: 10 })],
          actions: [
            {
              name: 'Breath Weapon',
              time: 'action',
              save: { ability: 'dex', dc: by.dc },
              target: { max: 3, range: 'self', shape: { kind: 'cone', feet: 30 } },
              damage: [{ dice: '2d6', type }],
              onSuccess: 'half',
              multiattack: 'adds',
            },
          ],
        }),
      ]),
    ),
  },
  // The teleport after a Yugoloth's Claws is left out.
  'summon-fiend': {
    name: 'Fiendish Spirit',
    size: 'large',
    type: 'fiend',
    level: 6,
    armorClass: 12,
    hitPoints: 50,
    perLevel: 15,
    speed: 40,
    abilities: [13, 16, 15, 10, 10, 16],
    resistances: ['fire'],
    immunities: ['poison'],
    conditionImmunities: ['poisoned'],
    senses: DARKVISION,
    passives: { magicResistance: true },
    forms: {
      demon: (level, by) => ({
        attacks: [melee('Bite', by, plus('1d12', 3 + level), 'necrotic')],
        actions: [
          {
            name: 'Death Throes',
            time: 'death',
            save: { ability: 'dex', dc: by.dc },
            target: { max: 8, range: 'self', shape: { kind: 'emanation', feet: 10 } },
            damage: [{ dice: plus('2d10', level), type: 'fire' }],
            onSuccess: 'half',
          },
        ],
      }),
      devil: (level, by) => ({
        hitPoints: 40,
        fly: 60,
        passives: { magicResistance: true, unimpeded: true },
        attacks: [melee('Fiery Strike', by, plus('2d6', 3 + level), 'fire', { range: { normal: 150, long: 150 } })],
      }),
      yugoloth: (level, by) => ({ hitPoints: 60, attacks: [melee('Claws', by, plus('1d8', 3 + level), 'slashing')] }),
    },
  },
  'giant-insect': {
    name: 'Giant Insect',
    size: 'large',
    type: 'beast',
    level: 4,
    armorClass: 11,
    hitPoints: 30,
    perLevel: 10,
    speed: 40,
    abilities: [17, 13, 15, 4, 14, 3],
    senses: DARKVISION,
    forms: Object.fromEntries(
      (
        [
          [
            'centipede',
            (by: Summoner) => ({
              actions: [
                {
                  name: 'Venomous Spew',
                  time: 'bonus' as const,
                  save: { ability: 'con' as const, dc: by.dc },
                  target: { max: 1, range: 10 },
                  onSuccess: 'none' as const,
                  effects: [{ conditions: [{ id: 'poisoned' as const, until: 'source-turn-start' as const }] }],
                },
              ],
            }),
            () => [],
          ],
          ['spider', () => ({}), (level: number, by: Summoner) => [ranged('Web Bolt', by, 60, plus('1d10', 3 + level), 'bludgeoning', { effects: [{ marks: [{ id: 'halted', until: 'source-turn-start' }] }] })]],
          ['wasp', () => ({ fly: 40 }), () => []],
        ] as ReadonlyArray<readonly [string, (by: Summoner) => Omit<Form, 'attacks'>, (level: number, by: Summoner) => MonsterAttack[]]>
      ).map(([form, own, more]) => [
        form,
        (level: number, by: Summoner): Form => ({
          ...own(by),
          attacks: [melee('Poison Jab', by, plus('1d6', 3 + level), 'piercing', { reach: 10, damage: [{ dice: plus('1d6', 3 + level), type: 'piercing' }, { dice: '1d4', type: 'poison' }] }), ...more(level, by)],
        }),
      ]),
    ),
  },
  // Every object is Medium or smaller: ten Hit Points and a Slam that grows by 1d4 for each slot level above 5.
  'animate-objects': {
    name: 'Animated Object',
    size: 'medium',
    type: 'construct',
    level: 5,
    armorClass: 15,
    hitPoints: 10,
    perLevel: 0,
    speed: 30,
    abilities: [16, 10, 10, 3, 3, 1],
    immunities: ['poison', 'psychic'],
    conditionImmunities: ['charmed', 'frightened', 'paralyzed', 'poisoned'],
    senses: { blindsight: 30 },
    plain: true,
    oneStrike: true,
    forms: { object: (level, by) => ({ attacks: [melee('Slam', by, plus(`${1 + Math.max(0, level - 5)}d4`, 3), 'force')] }) },
  },
  // The Otherworldly Steed of Find Steed. Fey Step and Healing Touch are left out: nobody rides it yet, and no creature of a stat block heals.
  'find-steed': {
    name: 'Otherworldly Steed',
    size: 'large',
    type: 'celestial',
    level: 2,
    armorClass: 10,
    hitPoints: 25,
    perLevel: 10,
    speed: 60,
    abilities: [18, 12, 14, 6, 12, 8],
    oneStrike: true,
    forms: Object.fromEntries(
      (
        [
          ['celestial', 'radiant'],
          ['fey', 'psychic'],
          ['fiend', 'necrotic'],
        ] as const
      ).map(([type, damage]) => [
        type,
        (level: number, by: Summoner): Form => ({
          type,
          ...(level >= 4 ? { fly: 60 } : {}),
          attacks: [melee('Otherworldly Slam', by, plus('1d8', level), damage)],
          ...(type === 'fiend'
            ? { actions: [{ name: 'Fell Glare', time: 'bonus', save: { ability: 'wis', dc: by.dc }, target: { max: 1, range: 60 }, onSuccess: 'none', perDay: 1, effects: [{ conditions: [{ id: 'frightened', until: 'source-turn-end' }] }] }] }
            : {}),
        }),
      ]),
    ),
  },
};

/** The forms the caster of a Summon spell chooses among, when the spell is one. */
export const spiritForms = (spell: string): string[] | undefined => (Object.hasOwn(SPIRITS, spell) ? Object.keys(SPIRITS[spell]!.forms) : undefined);

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z]+/g, '-');

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const satisfies readonly Ability[];

/** The stat block of what `spell` calls in this form, cast with a slot of this level by this caster. */
export function spirit(spell: string, form: string, level: number, by: Summoner): MonsterDef | undefined {
  const base = Object.hasOwn(SPIRITS, spell) ? SPIRITS[spell]! : undefined;
  const made = base && Object.hasOwn(base.forms, form) ? base.forms[form]!(level, by) : undefined;
  if (!base || !made) return undefined;
  const fly = made.fly ?? base.fly;
  const swim = made.swim ?? base.swim;
  const senses = made.senses ?? base.senses;
  const passives = made.passives ?? base.passives;
  const strikes = Math.floor(level / 2);
  return {
    index: slug(base.name),
    name: base.name,
    size: base.size,
    type: made.type ?? base.type,
    armorClass: (made.armorClass ?? base.armorClass) + (base.plain ? 0 : level),
    hitPoints: (made.hitPoints ?? base.hitPoints) + base.perLevel * Math.max(0, level - base.level),
    hitDice: '',
    speed: base.speed,
    ...(fly ? { fly } : {}),
    ...(swim ? { swim } : {}),
    abilities: Object.fromEntries(ABILITIES.map((ability, at) => [ability, base.abilities[at]!])) as unknown as AbilityScores,
    proficiencyBonus: by.proficiency,
    savingThrows: {},
    skills: {},
    resistances: made.resistances ?? base.resistances ?? [],
    vulnerabilities: [],
    immunities: made.immunities ?? base.immunities ?? [],
    conditionImmunities: base.conditionImmunities ?? [],
    challengeRating: 0,
    xp: 0,
    ...(senses ? { senses } : {}),
    attacks: made.attacks,
    ...(!base.oneStrike && strikes > 1 ? { multiattack: [{ options: made.attacks.map((attack) => attack.name), count: strikes }] } : {}),
    ...(made.actions ? { actions: made.actions } : {}),
    ...(passives ? { passives } : {}),
  };
}
