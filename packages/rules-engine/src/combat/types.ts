import type { Ability, AbilityScores } from '../abilities.ts';
import type { CharacterSettings, CharacterSheet, ConditionSpan, KnownSpell, LastingCondition } from '../character.ts';
import type { ManeuverId, MetamagicId } from '../classes.ts';
import type { AreaShape, ConditionId, DamageType, MonsterAction, MonsterAttack, MonsterDef, MonsterLegendary, MonsterPassives, MonsterSpellcasting, Senses, Size, SpellDice, StoredSpell, WeaponDef } from '../content.ts';
import type { RollMode } from '../d20.ts';
import type { Lamp } from '../items.ts';
import type { Modifiers } from '../modifiers.ts';
import type { Board, Cell, Cover, Point } from './grid.ts';

/**
 * Combat state. An encounter is plain JSON: it can be stored, sent to a
 * browser and resumed. Nothing in here refers to the content or to a
 * character record; `createCombatant…` copies in what a fight needs.
 *
 * A fight happens on a battle map (`Encounter.board`): each combatant stands
 * on a square of it, and its zone is the region of the map under it. Only
 * space.ts reads or changes where a creature stands; everything else asks it.
 */

export type Side = 'party' | 'enemy';

/** Ends at the start or end of a combatant's turn, after that boundary has passed `turns` times. */
export interface Expiry {
  at: 'start' | 'end';
  of: string;
  turns: number;
}

/**
 * The spell something lasting came from, and the slot level it was cast at
 * (0 for a cantrip): what magic that ends other magic asks about (Dispel Magic).
 * Nothing writes it by hand: it is set on whatever a spell leaves on a creature
 * while the spell is being cast (see `whileCasting`).
 */
export interface SpellOrigin {
  spell: string;
  level: number;
}

export interface ConditionState {
  id: ConditionId;
  origin?: SpellOrigin;
  /** What put it there: a spell index, a weapon mastery, "dying". Removal targets one source. */
  source: string;
  sourceId?: string;
  until?: Expiry;
  /** The creature repeats this save at the end of each of its turns; success ends the condition. */
  save?: { ability: Ability; dc: number };
  endsOnDamage?: boolean;
  /** Ends when this caster's Concentration does. */
  concentrationOf?: string;
  /** Grappled, or Restrained by a net: the DC of the check that gets the creature out. */
  escapeDc?: number;
  /** Hidden: the total of the Dexterity (Stealth) check, which a Wisdom (Perception) check must reach to find the creature. */
  stealth?: number;
  /** Damage the creature takes at the start of each of its turns while the condition lasts (Ensnaring Strike). */
  damage?: { dice: string; type: DamageType };
  /** Failing the repeat save turns the condition into this one, which has no save of its own (Sleep, Flesh to Stone). */
  becomes?: ConditionId;
  /** Damage makes the creature repeat `save` at once (Dominate Person); with "advantage", with Advantage (Hideous Laughter). */
  saveOnDamage?: 'normal' | 'advantage';
  /** Lasts only while this creature holds the bearer in a grapple (a monster's "until the grapple ends"). */
  whileGrappledBy?: string;
  /** What the log calls `damage`, when `source` is not a name. */
  label?: string;
  /** The condition outlasts the fight: what ends it afterwards. */
  lasting?: ConditionSpan;
  /** It holds only as long as the creature also has this other condition. */
  rides?: ConditionId;
  /** The creature's Speed is halved while it lasts. */
  slows?: boolean;
  /** A lasting condition's saves for the days to come: the fight only carries them. */
  daily?: LastingCondition['daily'];
}

export const EFFECT_IDS = [
  'bless',
  'bane',
  'shield',
  'shield-of-faith',
  'mage-armor',
  'aid',
  'blur',
  'faerie-fire',
  'dodge',
  'disengage',
  'steady-aim',
  'sapped',
  'vexed',
  'marked',
  'slowed',
  'no-reactions',
  'no-healing',
  'burning',
  'no-regeneration',
  'turned',
  'spiritual-weapon',
  'acid-arrow',
  'haste',
  'lethargy',
  'slow',
  'spirit-guardians',
  'death-ward',
  'stoneskin',
  'energy-protection',
  'beacon-of-hope',
  'aura-of-life',
  'banished',
  'greater-invisibility',
  'vampiric-touch',
  'sunbeam',
  'rage',
  'reckless',
  'hamstrung',
  'staggered',
  'guarded',
  'abjured',
  'sacred-weapon',
  'divine-favor',
  'heroism',
  'magic-weapon',
  'protection-from-evil',
  'hunters-mark',
  'mark-free',
  'searing-smite',
  'barkskin',
  'longstrider',
  'large-form',
  'stonecunning',
  'celestial-revelation',
  'guidance',
  'resistance',
  'enhance-ability',
  'poison-ward',
  'warding-bond',
  'blade-ward',
  'elemental-weapon',
  'aura-of-vitality',
  'aura-of-purity',
  'circle-of-power',
  'fount-of-moonlight',
  'calm-emotions',
  'compelled-duel',
  'crown-of-madness',
  'antilife-shell',
  'enlarged',
  'reduced',
  'jump',
  'levitate',
  'sanctuary',
  'sanctuary-save',
  'feather-fall',
  'heroes-feast',
  'crusaders-mantle',
  'mind-sliver',
  'synaptic-static',
  'armor-of-agathys',
  'witch-bolt',
  'cloud-of-daggers',
  'grasping-vine',
  'yolandes-regal-presence',
  'polymorph',
  'gaseous-form',
  'blink',
  'ethereal',
  'resilient-sphere',
  'inspired',
  'wild-shape',
  'innate-sorcery',
  'extended-spell',
  'hex',
  'hex-free',
  'mocked',
  'lit',
  'shillelagh',
  'mirror-image',
  'fire-shield',
  'enfeebled',
  'haunted',
  'dancing',
  'heated',
  'heat-metal',
  'cursed',
  'confused',
  'call-lightning',
  'moonbeam',
  'flaming-sphere',
  'flame-blade',
  'arcane-hand',
  'conjure-fey',
  'telekinesis',
  'eyebite',
  'dragons-breath',
  'expeditious-retreat',
  'minor-elementals',
  'woodland-beings',
  'freedom-of-movement',
  'fly',
  'vow-of-enmity',
  'zealous-presence',
  'halted',
  'roving-aim',
  'distracted',
  /** Help: the next attack roll of an ally of the source against this creature has Advantage. */
  'helped',
  /** Help: Advantage on this creature's next check to get out of a grapple or a net. */
  'assisted',
  'goaded',
  'feinted',
  'lunging',
  'evasive-footwork',
  'bait-and-switch',
  'eldritch-strike',
  'mantle-of-majesty',
  'shadow-step',
  'elemental-attunement',
  'moonlight-step',
  'wrath-of-the-sea',
  'bastion-of-law',
  'clairvoyant',
  'portent',
  'tides-of-chaos',
  'surge-resistance',
  'surge-shield',
  'beast-near',
  'invoke-duplicity',
  'ill-omen',
  'starry-form',
  'lucky',
  'protected',
  'parrying',
  'crusher',
  'slasher',
  'hobbled',
  // Items: Antitoxin, a flask of Oil, a weapon coated with Basic Poison, a Potion of Invulnerability.
  'antitoxin',
  'oiled',
  'coated',
  'invulnerable',
  /** A Cloak of Displacement after its wearer took damage: no Disadvantage for its attackers until its next turn. */
  'displacement-down',
  /** Boots of Speed, clicked: Speed doubled, and Opportunity Attacks against the wearer have Disadvantage. */
  'boots-of-speed',
  // Spells that sharpen the eye (`sight.ts`) and one that muffles the step.
  'darkvision',
  'see-invisibility',
  'true-seeing',
  'pass-without-trace',
] as const;
export type EffectId = (typeof EFFECT_IDS)[number];

/** Shield Master: what the Shield Bash does to a creature that fails its save. */
export const SHIELD_BASHES = ['push', 'prone'] as const;
export type ShieldBash = (typeof SHIELD_BASHES)[number];

export interface EffectState {
  id: EffectId;
  origin?: SpellOrigin;
  sourceId?: string;
  until?: Expiry;
  concentrationOf?: string;
  /** Meaning depends on the effect: spell slot level, Hit Point bonus, dice count. */
  value?: number;
  /** A damage type, for effects that protect against one. */
  damageType?: DamageType;
  /** The creature repeats this save at the end of each of its turns; success ends the effect. */
  save?: { ability: Ability; dc: number };
  /** Save DC of what the effect lets its bearer do (Dragon's Breath). */
  dc?: number;
  /** Damage each failed repeat of `save` deals (Phantasmal Killer). */
  damage?: { dice: string; type: DamageType };
  /** What was chosen when the effect began: the animal of Rage of the Wilds. */
  choice?: string;
  /** The square of the battle map the effect stands on: the illusion of Invoke Duplicity. */
  at?: Cell;
}

export interface TurnState {
  /** Actions left: 1 at the start of a turn, 2 after Action Surge. */
  actions: number;
  /** Attacks still to make with the Attack action already taken (Extra Attack). */
  attacksLeft: number;
  /** An action was taken this turn (Slow allows an action or a Bonus Action, not both). */
  actionTaken: boolean;
  /** Spells begun this turn whose repeated action waits for a later turn (Witch Bolt). */
  begun?: string[];
  bonusUsed: boolean;
  /** Feet of movement left. */
  movement: number;
  /** Feet of movement spent this turn. */
  walked?: number;
  moved: boolean;
  /** Step of the Wind: the creature leaps twice as far this turn. */
  farLeaps?: true;
  /** The creature walked 20 feet or more in one go this turn: a charge, for what asks for one. */
  traveled?: boolean;
  /** A Light weapon used with the Attack action this turn; it allows the extra attack. */
  lightWeapon?: string;
  lightExtraUsed: boolean;
  /** Great Weapon Master: the melee weapon whose Critical Hit or kill opened a Hew attack this turn. */
  hew?: string;
  /** Polearm Master: the weapon the Attack action was made with, whose other end can strike. */
  pole?: string;
  nickUsed: boolean;
  cleaveUsed: boolean;
  sneakAttackUsed: boolean;
  savageAttackerUsed: boolean;
  divineStrikeUsed: boolean;
  /** Grappler's Punch and Grab is once per turn. */
  grabUsed: boolean;
  /** Haste gives one extra action that can only be one attack, Dash, Disengage or Hide. */
  hasteAction: boolean;
  /** A lasting area or aura has already hurt the creature on this turn of its own. */
  areaHit: boolean;
  /** Only one spell slot can be spent per turn. */
  slotSpent: boolean;
  actionSurged: boolean;
  /** Creatures attacked with an attack roll this turn, in order. */
  attacked: string[];
  /** Loading: the weapons shot in the Attack action that is going on, by index. Each lets one shot off in an action. */
  loaded?: string[];
  /** Barbarian: Brutal Strike and Frenzy are once per turn. */
  brutalUsed: boolean;
  frenzyUsed: boolean;
  /** Monk: Stunning Strike is once per turn; strikes still owed by Flurry of Blows. */
  stunUsed: boolean;
  flurryLeft: number;
  /** Hunter: once per turn each. */
  colossusUsed: boolean;
  hordeUsed: boolean;
  superiorPreyUsed: boolean;
  /** The first weapon attack of the turn, which Horde Breaker follows: its weapon and its target. */
  hordeFrom?: { weapon: string; target: string };
  /** Sudden Strike: the attack a Dreadful Strike opened, with this weapon at another creature next to that target. */
  suddenFrom?: { weapon: string; target: string };
  /** Beguiling Magic: an Enchantment or Illusion spell was just cast with a slot. */
  beguiling?: boolean;
  /** Thirsting Blade: the attacks still owed are for the pact weapon only. */
  pactOnly?: boolean;
  /** Eldritch Smite and Lifedrinker are once per turn each. */
  smiteUsed?: boolean;
  drinkUsed?: boolean;
  /** Wild Resurgence gives back a use of Wild Shape once per turn. */
  resurgenceUsed?: boolean;
  /** Abjure Foes: the one thing the creature chose to do this turn. */
  limited?: 'move' | 'action' | 'bonus';
  /** Features with one use per turn that were used this turn; emptied for everyone when a turn starts. */
  once: string[];
}

/** What a Druid takes from a Beast's stat block. */
export interface BeastForm {
  index: string;
  name: string;
  size: Size;
  armorClass: number;
  speed: number;
  flies?: boolean;
  swims?: boolean;
  abilities: Pick<AbilityScores, 'str' | 'dex' | 'con'>;
  /** Total saving throw bonuses of the Beast. */
  saves: AbilityScores;
  skills: MonsterDef['skills'];
  attacks: MonsterAttack[];
  multiattack?: MonsterDef['multiattack'];
}

/** A Beast a spell can turn a creature into (Polymorph): the whole stat block, with what tells whom it fits. */
export interface Shape extends BeastForm {
  mind: Pick<AbilityScores, 'int' | 'wis' | 'cha'>;
  hitPoints: number;
  challengeRating: number;
  xp: number;
}

/** What a form puts aside of the creature that takes it, to give back when the form ends. */
export const FORM_KEEPS = ['size', 'ac', 'armored', 'speed', 'flies', 'swims', 'abilities', 'saveBonuses', 'hasShield', 'attacks', 'multiattack', 'skillBonuses'] as const;
/** A form a spell lays on a creature replaces these too: nothing of its own stat block is left to act with. */
export const SPELL_FORM_KEEPS = ['actions', 'spellcasting', 'legendary', 'legendaryTaken'] as const;
/** Polymorph leaves nothing of the stat block at all. */
export const WHOLE_FORM_KEEPS = ['passives', 'resistances', 'vulnerabilities', 'immunities', 'conditionImmunities'] as const;
/** The spells that give a creature another form, as Wild Shape does. */
export type FormSpell = 'polymorph' | 'gaseous-form';

export interface CarriedWeapon {
  def: WeaponDef;
  count: number;
}

export interface Combatant {
  id: string;
  name: string;
  side: Side;
  kind: 'character' | 'monster';
  /** Character id or monster index. */
  ref: string;
  size: Size;
  /** Lower-case creature type: "humanoid", "undead". */
  creatureType: string;
  level: number;
  proficiencyBonus: number;
  abilities: AbilityScores;
  /** Total saving throw bonus for each ability. */
  saveBonuses: AbilityScores;
  /** Armor Class before spells such as Shield. */
  ac: number;
  /** False when a character wears no armor, so Mage Armor applies. */
  armored: boolean;
  /** Wearing Heavy armor (Heavy Armor Master). */
  heavyArmor?: boolean;
  /** Hit Point Dice a character has left to spend (Healer's Battle Medic). */
  hitDice?: number;
  hp: number;
  hpMax: number;
  tempHp: number;
  /** Feet of movement a turn: the walking Speed, or a body's own Fly or Swim Speed when it gets about that way. */
  speed: number;
  /** The creature flies by its own wings: ground, water and height do not stop it. */
  flies?: boolean;
  /** The creature is at home in water: ground that slows others does not slow it. */
  swims?: boolean;
  initiativeBonus: number;
  resistances: DamageType[];
  vulnerabilities: DamageType[];
  immunities: DamageType[];
  conditionImmunities: ConditionId[];
  /**
   * What reaches the creature's rolls, Armor Class and Speed from outside its
   * sheet: gear, lasting states (modifiers.ts). Absent when there is nothing.
   */
  mods?: Modifiers;
  /** The region of the map under the creature. Read and changed through space.ts only. */
  zone: string;
  /** In a fight: the top-left square of the creature's space. Read and changed through space.ts only. */
  at?: Cell;
  conditions: ConditionState[];
  /** Levels of Exhaustion. What they take is in `mods`; changed through `tire` only. */
  exhaustion?: number;
  /** Knocked out by a melee attack that spared it: at 1 Hit Point, Unconscious and out of the fight until it regains Hit Points. Set through `subdue` only. */
  subdued?: true;
  effects: EffectState[];
  turn: TurnState;
  reactionUsed: boolean;
  deathSaves: { successes: number; failures: number };
  dead: boolean;
  /** At 0 Hit Points but no longer rolling Death Saving Throws. */
  stable: boolean;
  /** Spell index the combatant is concentrating on. */
  concentration?: string;
  /** Experience Points the creature is worth when defeated. */
  xp: number;

  // Characters
  sheet?: CharacterSheet;
  weapons?: CarriedWeapon[];
  hasShield?: boolean;
  /** Remaining spell slots; index 0 is level 1. */
  slots?: number[];
  /** Remaining uses of limited features. */
  resources?: Record<string, number>;
  settings?: CharacterSettings;
  /** Heroic Inspiration the character holds. */
  heroicInspiration?: number;
  /** What the character carries that is not felt yet, such as a poison that waits for midnight. Whatever ends that condition in the fight undoes it. */
  dormant?: LastingCondition[];
  /** Dice from the last Long Rest: the Portent rolls a Diviner still holds, a Stars Druid's Cosmic Omen. */
  portent?: number[];
  /** The spells that wait in the character's magic items, by the key of the bag entry. */
  stored?: Record<string, StoredSpell[]>;
  /** The creature has started a turn in this fight (Assassinate looks for those that have not). */
  acted?: boolean;
  /** Indexes of what the character carries besides weapons, for features that need a tool. */
  gear?: string[];
  /** How many the character has left of each item it can use in a fight (items.ts), by index. */
  items?: Record<string, number>;
  /**
   * Ammunition: how many arrows, bolts and the like the character has left, by
   * index. Left out for whoever shoots without counting: a monster, and
   * everyone at a table that plays without the rule (see `ammoLeft`).
   */
  ammo?: Record<string, number>;
  /** Ammunition shot in this fight, by index: half of it is found again afterwards. */
  shot?: Record<string, number>;
  /** A character's purse, in GP: what pays for the Material components of its spells (see `SpellCost`). */
  gp?: number;
  /** Cleric level 10: the spells Divine Intervention can cast. */
  divineSpells?: KnownSpell[];
  /** The dice of the character's spells as the rule data gives them, by spell index: for the roll previews of the turn options. */
  spellDice?: Record<string, SpellDice>;
  /** Druid: the Beast forms Wild Shape can take. */
  forms?: BeastForm[];
  /** Druid: the form it is in, with its own numbers kept to come back to. While it lasts, `attacks` are the Beast's. */
  form?: {
    index: string;
    name: string;
    own: Pick<Combatant, (typeof FORM_KEEPS)[number]> & Partial<Pick<Combatant, (typeof SPELL_FORM_KEEPS)[number] | (typeof WHOLE_FORM_KEEPS)[number]>>;
    /** The spell that gave the form; none for a Druid's Wild Shape. */
    spell?: FormSpell;
  };
  /** The Beasts the creature's Polymorph can give. */
  shapes?: Shape[];
  /** Its special senses and how far each reaches, in feet (`sight.ts`). */
  senses?: Senses;
  /** The best light a character has in the pack: what it can light and put out in a fight (`LIGHT_SOURCES`). */
  lamp?: Lamp;

  // Monsters
  attacks?: MonsterAttack[];
  multiattack?: MonsterDef['multiattack'];
  skillBonuses?: MonsterDef['skills'];
  /** Special actions. One with a Recharge or a daily limit keeps its uses left in `resources` under `specialKey`. */
  actions?: MonsterAction[];
  passives?: MonsterPassives;
  /** Monsters: the spells of the stat block. Characters cast from `sheet`. */
  spellcasting?: MonsterSpellcasting;
  legendary?: MonsterLegendary;
  /** Legendary Actions taken since its last turn that it cannot take twice. */
  legendaryTaken?: string[];
}

export interface Zone {
  id: string;
  name: string;
}

/**
 * How an area is aimed on a battle map, in squares with corners at whole
 * numbers: 3.5, 2.5 is the middle of the square 3, 2.
 * - Sphere: `at` is its centre, usually a corner of the grid.
 * - Cube set down at a distance: `at` is its top-left square.
 * - Cone, Line or Cube that starts from its creature: `toward` is any point in the direction it goes.
 * - Line set down at a distance (a wall): it runs from the square `at` toward `toward`.
 * - Emanation: nothing to aim.
 */
export interface Aim {
  at?: Cell;
  toward?: Cell;
}

/** A lasting area that hurts the creatures in it: Wall of Fire, Cloudkill, Insect Plague. */
/** How well lit a place is. */
export const LIGHTS = ['bright', 'dim', 'dark'] as const;
export type Light = (typeof LIGHTS)[number];
/** The light of a place that is not in Bright Light. */
export const GLOOMS = ['dim', 'dark'] as const satisfies readonly Light[];
export type Gloom = (typeof GLOOMS)[number];

/**
 * A wall a spell raised on the battle map, for as long as its caster
 * concentrates. `solid` (stone, ice) stops whoever walks or flies, every
 * effect and the eye; `force` stops all but the eye; `wind` stops only what
 * is shot or thrown through it. `space.ts` reads these as walls of the map.
 * A `globe` stops no body: spells of the lower levels cast from outside it do
 * nothing to whoever stands in it (`shielded`). The list is replaced, never
 * changed in place.
 */
export interface Barrier {
  spell: string;
  castLevel: number;
  name: string;
  casterId: string;
  kind: 'solid' | 'force' | 'wind' | 'globe';
  cells: Cell[];
  /** Dispel Magic does not end it (Wall of Force). */
  firm?: true;
}

export interface Hazard {
  /** Spell index; the hazard ends with its caster's Concentration on it. */
  spell: string;
  /** The slot level the spell was cast at (see `SpellOrigin`). */
  castLevel: number;
  name: string;
  casterId: string;
  /** The squares it covers: it harms whoever stands on one of them. None outside a fight, where nobody stands anywhere. */
  cells: Cell[];
  save: Ability;
  dc: number;
  dice: string;
  type: DamageType;
  /** Whom it harms: everyone in it, or only the caster's enemies. */
  who: 'all' | 'enemies';
  /** A successful save means no damage instead of half. */
  saveNegates?: boolean;
  /** What a failed save does besides damage: Prone (Sleet Storm), Restrained (Web), a lost turn (Stinking Cloud), or a push away from the caster (Gust of Wind). `dice` is empty when there is no damage. */
  causes?: 'prone' | 'restrained' | 'nausea' | 'push';
  /** It goes on hurting a creature it already holds: that one saves again for the damage alone (Black Tentacles). */
  grinds?: true;
  /** No save and no turn to wait for: every 5 feet a creature walks or is moved on its squares deals the damage. What flies passes over it (Spike Growth). */
  perStep?: true;
  /** Damage without a save at the start of the turn of whoever stands in it, on top of what the save is for (Hunger of Hadar). */
  chill?: { dice: string; type: DamageType };
  /** The damage it has left to deal: it is gone once that is dealt (Guardian of Faith). */
  budget?: number;
  /** The creatures it has left to work on: it is gone after the last (Cordon of Arrows). */
  shots?: number;
  /** No save: whoever it catches takes the damage (Cloud of Daggers). */
  sure?: true;
  /** A second kind of damage, rolled and halved with the first (Jallarzi's Storm of Radiance). */
  also?: { dice: string; type: DamageType };
  /** Its squares are Difficult Terrain (`moveRules`). */
  rough?: true;
  /** It works at the start of a creature's turn instead of the end. */
  atStart?: boolean;
  /** Lasts until this moment without Concentration (Grease). */
  until?: Expiry;
  /**
   * What its squares do to the senses, whatever else it does (`sight.ts`):
   * 'fog' is a Heavily Obscured place no eye gets through, 'darkness' the
   * Darkness of a spell, which Darkvision and plain light do nothing about,
   * and in 'silence' nothing sounds: no spell is spoken there, and Thunder
   * damage does not reach in. One that does nothing else has neither dice nor
   * `causes`, and leaves whoever stands in it alone.
   */
  veil?: Veil;
}

export const VEILS = ['fog', 'darkness', 'silence'] as const;
export type Veil = (typeof VEILS)[number];

/** A light in a place that is dim or dark: Bright Light within `bright` feet of it, and Dim Light for `dim` feet beyond. */
export interface LightSource {
  /** The spell's index, or the item's. */
  source: string;
  name: string;
  bright: number;
  dim: number;
  /** The creature that carries it: the light is where that one stands. */
  carriedBy?: string;
  /** The point it was set down at, when nobody carries it. */
  at?: Point;
  /** Sunlight: the light of Daylight. */
  sun?: true;
  /** A spell's light: who cast it, and the slot level it was cast at (see `SpellOrigin`). It ends with that caster's Concentration on the spell, where the spell asks for one. */
  casterId?: string;
  castLevel?: number;
}

/** A light that burns in a fight, as the screen draws it: where it is now, and how far it shines. */
export interface PlacedLight {
  /** The spell's index, or the item's. */
  source: string;
  name: string;
  /** Feet of Bright Light around it, and of Dim Light beyond that. */
  bright: number;
  dim: number;
  /** The point of the map it shines from, in squares: the middle of its bearer's space when one carries it. */
  at: Point;
  /** The creature that carries it. */
  carriedBy?: string;
}

/** An area that stays on the battle map, as the screen draws it: a hazard on its squares, or an emanation around its creature where that stands now. */
export interface LastingArea {
  /** The spell's index, or the name of a monster's aura. */
  source: string;
  name: string;
  casterId: string;
  side: Side;
  cells: Cell[];
  /** Whom it harms: whoever stands in it, or only the enemies of its creature. */
  who: 'all' | 'enemies';
  /** The damage it deals, when it deals any. */
  damageType?: DamageType;
  /** A wall a spell raised on these squares, and of what kind (`Barrier`). */
  wall?: Barrier['kind'];
  /** What the area does to the senses (`Hazard.veil`). */
  veil?: Veil;
}

export interface Encounter {
  /** "free" is used outside combat, to cast a spell or use a feature: there are no turns. */
  mode: 'combat' | 'free';
  zones: Zone[];
  /** Pairs of neighbouring zone ids. */
  links: Array<[string, string]>;
  /**
   * The battle map of a fight: every creature stands on a square of it (`at`),
   * and distance, reach and movement are measured there. Its regions are the
   * zones. Only an encounter without turns (`freeEncounter`) has none.
   */
  board?: Board;
  /**
   * The Game Master said the scene is full of cover: whoever has no enemy next
   * to it can take the Hide action. Without it the place decides (`canHideAt`).
   */
  canHide: boolean;
  /** The Game Master said nobody hides in this fight. */
  noHiding?: true;
  /** The light of the place where it is not Bright Light (`sight.ts`). */
  light?: Gloom;
  /** The lights that burn in it: what its creatures carry lit, and what spells set down (`lightAt`). The list is replaced, never changed in place. */
  lights?: LightSource[];
  /** The table plays without the high ground rule: standing above or below a target does nothing to a ranged attack. */
  levelGround?: true;
  round: number;
  /** Combatant ids in initiative order. */
  order: string[];
  turnIndex: number;
  initiative: Record<string, number>;
  combatants: Record<string, Combatant>;
  hazards?: Hazard[];
  /** The walls spells have raised on the map. */
  barriers?: Barrier[];
  over?: { winner: Side | 'none'; xp: number; spared?: string[] };
}

/* ------------------------------------------------------------------ */
/* Commands                                                             */
/* ------------------------------------------------------------------ */

/**
 * The dice an option would have rolled, for a tooltip. Only the numbers of the
 * creature that acts: nothing of the target's, and nothing that depends on a
 * choice still to be made.
 */
export interface RollPreview {
  /** A d20 attack roll with this bonus. */
  attack?: number;
  /** The targets make this saving throw. `half`: a success halves the damage. */
  save?: { ability: Ability; dc: number; half?: boolean };
  /** Left without a type when the caster picks it. */
  damage?: Array<{ dice: string; type?: DamageType }>;
  healing?: string;
}

/** What the Help action does for its target: distracts an enemy, stops a dying friend from dying, or gives a held friend a hand. */
export const HELP_KINDS = ['distract', 'stabilize', 'assist'] as const;
export type HelpKind = (typeof HELP_KINDS)[number];

/** Conditions under which a creature cannot take actions, Bonus Actions or Reactions. */
export const INCAPACITATING: readonly ConditionId[] = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'];

/** What an action can get a creature out of. */
export const ESCAPES = ['grapple', 'net', 'burning', 'gaseous-form'] as const;
export type Escape = (typeof ESCAPES)[number];

export const STANDARD_ACTIONS = ['dash', 'disengage', 'dodge', 'hide', 'search'] as const;
export type StandardAction = (typeof STANDARD_ACTIONS)[number];

export const FEATURE_COMMANDS = [
  'second-wind',
  'action-surge',
  'steady-aim',
  'divine-spark',
  'turn-undead',
  'preserve-life',
  'adrenaline-rush',
  'breath-weapon',
  'clouds-jaunt',
  'draconic-flight',
  'large-form',
  'stonecunning',
  'healing-hands',
  'celestial-revelation',
  'spiritual-weapon',
  'rage',
  'patient-defense',
  'step-of-the-wind',
  'wholeness-of-body',
  'lay-on-hands',
  'divine-sense',
  'sacred-weapon',
  'abjure-foes',
  'tireless',
  'bardic-inspiration',
  'font-of-inspiration',
  'wild-shape',
  'wild-companion',
  'wild-resurgence',
  'lands-aid',
  'innate-sorcery',
  'font-of-magic',
  'magical-cunning',
  'dragons-breath',
  'rage-of-the-wilds',
  'warrior-of-the-gods',
  'zealous-presence',
  'vow-of-enmity',
  'natures-wrath',
  'radiance-of-the-dawn',
  'maneuver',
  'beguiling-magic',
  'mantle-of-inspiration',
  'mantle-of-majesty',
  'shadow-step',
  'elemental-attunement',
  'elemental-burst',
  'moonlight-step',
  'wrath-of-the-sea',
  'bastion-of-law',
  'awakened-mind',
  'beasts-strike',
  'tides-of-chaos',
  'arcane-ward',
  'portent',
  'invoke-duplicity',
  'beasts-of-ill-omen',
  'healing-light',
  'illusory-self',
  'starry-form',
  'hand-of-healing',
  'psychic-teleportation',
  'lucky',
  'battle-medic',
  'telekinetic-shove',
] as const;
export type FeatureCommand = (typeof FEATURE_COMMANDS)[number];

/** Barbarian level 9: what a Brutal Strike does besides its extra damage. */
export const BRUTAL_STRIKES = ['forceful', 'hamstring'] as const;
export type BrutalStrike = (typeof BRUTAL_STRIKES)[number];

/** Warrior of the Open Hand: what a Flurry of Blows hit can also do. */
export const OPEN_HAND_TECHNIQUES = ['addle', 'push', 'topple'] as const;
export type OpenHandTechnique = (typeof OPEN_HAND_TECHNIQUES)[number];

/** A spell cast as a Bonus Action the moment an attack hits: Divine Smite, Searing Smite, Shining Smite, Ensnaring Strike. */
export interface OnHitSpell {
  spell: string;
  /** Slot level to spend; the lowest that fits when left out. */
  slotLevel?: number;
  /** Use the casting without a slot (Paladin's Smite). */
  free?: boolean;
}

export const CUNNING_STRIKES = ['poison', 'trip', 'withdraw', 'stealth'] as const;
export type CunningStrike = (typeof CUNNING_STRIKES)[number];

/** What an Unarmed Strike does: damage, a grapple, or a shove that pushes away or knocks Prone. */
export const UNARMED_MODES = ['damage', 'grapple', 'shove-push', 'shove-prone'] as const;
export type UnarmedMode = (typeof UNARMED_MODES)[number];

export const TACTICAL_MASTERIES = ['push', 'sap', 'slow'] as const;
export type TacticalMastery = (typeof TACTICAL_MASTERIES)[number];

/** The animals of Rage of the Wilds: a choice each time the Rage begins. */
export const RAGE_ANIMALS = ['bear', 'eagle', 'wolf'] as const;

/** What a Dreadful Strike does besides its damage: nothing, or one effect of Stalker's Flurry. */
export const DREADFUL_STRIKES = ['strike', 'sudden-strike', 'mass-fear'] as const;
export type DreadfulStrike = (typeof DREADFUL_STRIKES)[number];

/** Warrior of the Elements: the damage types of its strikes and its Elemental Burst. */
export const ELEMENTAL_TYPES = ['acid', 'cold', 'fire', 'lightning', 'thunder'] as const;
/** Elemental Attunement: where a strike moves a target that fails its save. */
export const ELEMENTAL_MOVES = ['toward', 'away'] as const;
export type ElementalMove = (typeof ELEMENTAL_MOVES)[number];

export type CombatCommand =
  | {
      type: 'attack';
      actorId: string;
      targetId: string;
      /** Weapon index, "unarmed", or the name of a monster attack. */
      weapon: string;
      /** Hold a Versatile weapon in two hands. */
      twoHanded?: boolean;
      /** Throw a Thrown weapon even though the target could be reached in melee. */
      thrown?: boolean;
      /** The extra attack of the Light property. */
      extra?: boolean;
      /** Goliath: spend a Giant Ancestry use on this hit (Fire's Burn, Frost's Chill, Hill's Tumble). */
      ancestry?: boolean;
      /** What an Unarmed Strike does; "damage" when left out. */
      unarmed?: UnarmedMode;
      /** Fighter level 9, Tactical Master: use this mastery instead of the weapon's own. */
      mastery?: TacticalMastery;
      /** Rogue level 5, Cunning Strike: effects to buy with Sneak Attack dice if the attack deals Sneak Attack damage. */
      cunning?: CunningStrike[];
      /** Use the extra action of Haste for this attack. */
      haste?: boolean;
      /** Knocking Out: a melee attack that would drop the target to 0 Hit Points leaves it at 1, Unconscious. */
      nonlethal?: boolean;
      /** Barbarian: attack recklessly from the first attack of the turn on. */
      reckless?: boolean;
      /** Barbarian level 9: give up Reckless Attack's Advantage on this attack for a Brutal Strike. */
      brutal?: BrutalStrike;
      /** Monk: an Unarmed Strike as a Bonus Action (Martial Arts), or one still owed by Flurry of Blows. */
      bonus?: boolean;
      /** Monk, with `bonus`: spend 1 Focus Point for Flurry of Blows. */
      flurry?: boolean;
      /** Monk level 5: spend 1 Focus Point on a Stunning Strike if the attack hits. */
      stunning?: boolean;
      /** Warrior of Mercy: spend 1 Focus Point on Hand of Harm if the Unarmed Strike hits. */
      harm?: boolean;
      /** Tavern Brawler, Crusher: push the target 5 feet away if the attack hits; once per turn. */
      push?: boolean;
      /** Shield Master: bash the target with the Shield if the attack hits; it saves or is pushed or knocked Prone. */
      bash?: ShieldBash;
      /** Great Weapon Master: the Bonus Action attack that follows a Critical Hit or a kill with a melee weapon. */
      hew?: boolean;
      /** Polearm Master: the Bonus Action attack with the other end of the weapon. */
      pole?: boolean;
      /** Warrior of the Open Hand: what a Flurry of Blows hit also does. */
      technique?: OpenHandTechnique;
      /** Cast this spell with a Bonus Action if the attack hits. */
      onHit?: OnHitSpell;
      /** Hunter, Horde Breaker: the extra attack against another creature next to the first target. */
      horde?: boolean;
      /** Warlock, Eldritch Smite: spend a Pact Magic slot if the pact weapon hits. */
      smite?: boolean;
      /** A magic weapon with charges to spend on a hit (`AttackOption.charges`): so many are taken if the attack hits. */
      charges?: number;
      /** Gloom Stalker, Dreadful Strike: spend a use if the weapon hits; from level 11 it can carry Stalker's Flurry. */
      dreadful?: DreadfulStrike;
      /** Gloom Stalker, Sudden Strike: the attack a Dreadful Strike opened, at another creature next to its target. */
      sudden?: boolean;
      /**
       * Battle Master: a maneuver that rides on the attack. A Superiority Die is
       * spent only if it applies: on a hit, or for Precision Attack on a miss the die could mend.
       */
      maneuver?: ManeuverId;
      /** With `maneuver`: the second creature of Sweeping Attack, or the ally Maneuvering Attack frees. */
      maneuverTarget?: string;
      /** College of Valor, Combat Inspiration: add the Bardic Inspiration die the attacker holds to the damage of a hit. */
      inspired?: boolean;
      /** Warrior of the Elements, attuned: an Unarmed Strike that hits also pulls the target close or pushes it away, unless it saves. */
      elemental?: ElementalMove;
    }
  | { type: 'multiattack'; actorId: string; targetId: string }
  /** A monster's special action by name: a breath, a gaze. */
  | { type: 'special'; actorId: string; action: string; targets: string[] }
  | {
      type: 'cast';
      actorId: string;
      spell: string;
      /** Slot level to spend; the lowest that fits when left out. With `from`: the level to cast at, for an item that takes more charges for a higher one. */
      slotLevel?: number;
      /** Cast without a slot: the free casting of a feat, species or feature, or an invocation's at-will casting. */
      free?: boolean;
      /** Cast from a magic item: the key of its bag entry. The item's charges pay, never a slot. */
      from?: string;
      /**
       * Cast into an item that holds spells (Ring of Spell Storing): the key of
       * its bag entry, and who carries it when that is not the caster. The slot
       * is spent and the spell does nothing but wait there.
       */
      into?: { key: string; holder?: string };
      /** Sorcerer: Metamagic options to use on the spell; two at most, and two only as the rules allow. */
      metamagic?: MetamagicId[];
      /** With Transmuted Spell: the new damage type. */
      transmute?: DamageType;
      /**
       * Target ids. For spells with several darts or rays, one entry per dart, repeats allowed.
       * An area aimed on a battle map (`at`, `toward`) catches whoever stands in it: the ids then
       * matter only for a spell whose caster picks among those (Sleep, Slow).
       */
      targets?: string[];
      /** On a battle map: where an area is set down. See `Aim`. */
      at?: Cell;
      /** On a battle map: the point an area runs toward. See `Aim`. */
      toward?: Cell;
      /** A choice the spell asks for, such as Chromatic Orb's damage type. */
      choice?: string;
      /** Cleric level 10, Divine Intervention: cast any Cleric spell of level 5 or lower without a slot. */
      divine?: boolean;
    }
  /**
   * Walk. `to` is the square to end on (the top-left one of a big creature),
   * which `TurnOptions.steps` lists. `toward` walks as far as the movement
   * goes toward a creature.
   */
  | { type: 'move'; actorId: string; to?: Cell; toward?: string }
  | { type: 'stand'; actorId: string }
  /** Use an action to get out of what holds the creature: a grapple, a net, the flames of Alchemist's Fire. The first it is in when `from` is left out. */
  | { type: 'escape'; actorId: string; from?: Escape }
  /**
   * Use an item from the pack. `targetId` is who drinks it or whom it is thrown at; the user itself when left out.
   * A power of a magic item (`TurnOptions.powers`): `item` is the key of its bag entry and `power` the power's id,
   * which an item with one power does not need; `targets` are the creatures it is used on, and `at`, `toward` aim its area on a battle map.
   */
  | { type: 'item'; actorId: string; item: string; targetId?: string; power?: string; targets?: string[]; at?: Cell; toward?: Cell }
  /** The Help action. What it does follows from the target: see `helpTargets`. */
  | { type: 'help'; actorId: string; targetId: string }
  | {
      type: 'action';
      actorId: string;
      action: StandardAction;
      /** Take it as a Bonus Action (Rogue's Cunning Action). */
      bonus?: boolean;
      /** Use the extra action of Haste. */
      haste?: boolean;
    }
  | {
      type: 'feature';
      actorId: string;
      feature: FeatureCommand;
      targets?: string[];
      /** Preserve Life: Hit Points for each target, in the same order. */
      amounts?: number[];
      choice?: string;
      /** How a feature with an area is aimed (see `Aim`), or the square a teleport or an illusion lands on. */
      at?: Cell;
      toward?: Cell;
      /** With the feature "maneuver": which one. */
      maneuver?: ManeuverId;
    }
  | { type: 'end_turn'; actorId: string };

/* ------------------------------------------------------------------ */
/* Events: what happened, for the log, the screen and the GM            */
/* ------------------------------------------------------------------ */

export interface D20Detail {
  mode: RollMode;
  rolls: number[];
  natural: number;
  /** Flat modifier added to the die. */
  modifier: number;
  /** Extra dice such as Bless (+1d4) or Bane (-1d4). */
  extra: Array<{ label: string; value: number }>;
  total: number;
  advantage: string[];
  disadvantage: string[];
}

export type DamageAdjustment = 'resistance' | 'vulnerability' | 'immunity' | 'halved' | 'reduced' | 'evaded';

export interface DamagePart {
  label: string;
  dice: string;
  rolls: number[];
  total: number;
  type: DamageType;
}

export type CombatEvent =
  | {
      type: 'combat_start';
      order: Array<{ id: string; name: string; side: Side; initiative: number; natural: number }>;
    }
  | { type: 'round_start'; round: number }
  | { type: 'turn_start'; round: number; combatantId: string }
  | { type: 'turn_end'; combatantId: string }
  /**
   * `from` and `to` are zones. On a board `at` is the square the creature ended
   * on and `path` the squares it walked through to get there, in order; a walk
   * that an Opportunity Attack interrupts is told as one event for each stretch.
   */
  /**
   * `how` tells a walk from a teleport and, on a battle map, from being pushed
   * or pulled in a straight line. On a map `at` is where the creature ends up
   * and `path` the squares it passed.
   */
  | { type: 'move'; combatantId: string; from: string; to: string; how: 'walk' | 'teleport' | 'push' | 'pull'; at?: Cell; path?: Cell[] }
  /** The creature fell so many feet where it stands; the damage and Prone follow as their own events. */
  | { type: 'fall'; combatantId: string; feet: number }
  | { type: 'engage'; combatantId: string; targetId: string }
  | { type: 'withdraw'; combatantId: string; forced: boolean }
  | { type: 'action'; combatantId: string; action: StandardAction | 'stand' | 'escape'; bonus: boolean }
  | {
      type: 'attack';
      attackerId: string;
      targetId: string;
      /** Weapon, spell or monster attack name. */
      attack: string;
      kind: 'melee' | 'ranged';
      roll: D20Detail;
      /** With everything this attack has to beat: cover, a parry, a held die. */
      armorClass: number;
      /** Half or Three-Quarters Cover the target had; its bonus is in `armorClass`. */
      cover?: Cover;
      hit: boolean;
      critical: boolean;
      opportunity: boolean;
    }
  | {
      type: 'check';
      combatantId: string;
      /** Skill or ability. */
      check: string;
      roll: D20Detail;
      dc: number;
      success: boolean;
      reason: string;
    }
  | {
      type: 'save';
      combatantId: string;
      ability: Ability;
      roll?: D20Detail;
      dc: number;
      success: boolean;
      /** Set when the save was decided without a roll: failed while Paralyzed, passed under Careful Spell or Sculpt Spells. */
      automatic?: boolean;
      /** What the save is against: a spell index, a feature. */
      source: string;
    }
  | {
      type: 'damage';
      targetId: string;
      sourceId?: string;
      /** What dealt it: weapon, spell or feature name. */
      source: string;
      parts: DamagePart[];
      /** Sum before resistance and the like. */
      rolled: number;
      /** Hit Points and Temporary Hit Points actually lost. */
      amount: number;
      adjustments: DamageAdjustment[];
      tempHpLost: number;
      hp: number;
      hpMax: number;
    }
  | { type: 'heal'; targetId: string; sourceId?: string; source: string; amount: number; hp: number; hpMax: number }
  | { type: 'temp_hp'; targetId: string; source: string; tempHp: number }
  | { type: 'condition'; targetId: string; condition: ConditionId; added: boolean; source: string }
  | { type: 'effect'; targetId: string; effect: EffectId; added: boolean }
  | {
      type: 'death_save';
      combatantId: string;
      natural: number;
      successes: number;
      failures: number;
      result: 'success' | 'failure' | 'stable' | 'dead' | 'revived';
    }
  | { type: 'down'; combatantId: string }
  /** A dying creature was made Stable by a spell or an item, with no Death Saving Throw rolled. */
  | { type: 'stabilized'; combatantId: string }
  /** Knocking Out: the creature was spared at 1 Hit Point and lies Unconscious. */
  | { type: 'knocked_out'; combatantId: string }
  | { type: 'death'; combatantId: string }
  /** The creature's Exhaustion changed: `level` is what it has now. */
  | { type: 'exhaustion'; combatantId: string; level: number }
  | {
      type: 'spell';
      casterId: string;
      spell: string;
      name: string;
      /** 0 for cantrips and free castings. */
      slotLevel: number;
      /** Cast as a Ritual: ten minutes longer, no slot. */
      ritual?: true;
      /** Cast from a magic item: its name, the level it was cast at and the charges that took. */
      item?: { name: string; level: number; charges: number };
      /** Cast into an item that holds spells: its name and who carries it. The spell waits there. */
      into?: { name: string; holder: string };
      targets: string[];
      /** On a battle map: the squares an area spell covered, for the screen to show. */
      area?: Cell[];
      /** True when the engine has no mechanics for the spell and the GM decides what it does. */
      narrative: boolean;
      /** Metamagic used on the spell. */
      metamagic?: string[];
    }
  | {
      type: 'feature';
      combatantId: string;
      feature: string;
      targets: string[];
      /** On a battle map: the squares its area covered (a breath, a burst), for the screen to show. */
      area?: Cell[];
      /** Wild Magic Surge: the d100; Portent: the foretold d20. */
      roll?: number;
    }
  /** An item was used. `detail` is what the item itself decided: the damage type of a Potion of Resistance. */
  /** `narrative`: outside a fight, where the engine keeps nothing of what the item did (wings, a hood pulled up): the Game Master tells what comes of it. */
  | { type: 'item'; combatantId: string; item: string; name: string; targets: string[]; detail?: string; narrative?: true; /** A Torch or a Lamp: it was lit, or put out. */ lit?: boolean }
  /** The Help action. `success` is the Wisdom (Medicine) check of 'stabilize', whose event comes just before. */
  | { type: 'help'; combatantId: string; targetId: string; how: HelpKind; success?: boolean }
  | { type: 'concentration'; combatantId: string; spell: string; kept: boolean }
  /** `spared`: the enemies that were knocked out and lie alive as the fight ends. */
  | { type: 'combat_end'; winner: Side | 'none'; xp: number; spared?: string[] };

export interface CommandResult {
  encounter: Encounter;
  events: CombatEvent[];
}

/** A command the rules do not allow. `code` is stable; the message is for logs and the GM. */
export class RuleError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'RuleError';
  }
}
