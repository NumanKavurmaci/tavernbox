import type { KnownSpell } from '../../character.ts';
import type { MetamagicId } from '../../classes.ts';
import type { AreaShape, DamageType } from '../../content.ts';
import type { Ctx } from '../core.ts';
import type { Cell, Point } from '../grid.ts';
import type { Aim, Combatant, EffectId, Encounter } from '../types.ts';
import type { LEAPS } from './helpers.ts';

/**
 * Spell mechanics. A spell listed here is resolved by the engine; any other
 * SRD spell can still be cast, but only spends its slot and is left to the GM
 * to adjudicate ("narrative" casting).
 *
 * An area with a `shape` is laid on the battle map and acts on whoever stands
 * in it. One without a shape, and any area outside a fight, takes up to `max`
 * creatures the caster names: the numbers come from the "targets in an area"
 * guidance for play without a grid (cone: size / 10, cube: size / 5, sphere:
 * radius / 5, line: length / 30, rounded up).
 */
export type SpellTarget =
  | { type: 'self' }
  | {
      type: 'creatures';
      count: number;
      /** Extra targets for each slot level above the spell's own. */
      perSlot?: number;
      who: 'any' | 'ally' | 'enemy';
      range: number | 'touch';
      /** Darts and rays: the same creature can be named more than once. */
      repeat?: boolean;
      /** Eldritch Blast: one target for each beam the caster's level gives. */
      beams?: boolean;
      /** Spells that bring back the dead target a dead creature and nothing else. */
      dead?: boolean;
      /** The caster cannot name itself (Warding Bond). */
      other?: boolean;
      /** A spell attack: it can be made at a creature the caster cannot see, with what that does to the roll. Every other spell cast from afar needs a target its caster sees. */
      unseen?: true;
    }
  | {
      type: 'area';
      /** Without a battle map: how many creatures the area catches at most. */
      max: number;
      /** How far away the area can be set down; 'self' for one that starts from its caster. Without a battle map it is all there is to the area. */
      range: number | 'self';
      /** A 5-foot Emanation: with range 'self', only creatures next to the caster. */
      adjacent?: boolean;
      /**
       * On a battle map: the shape, which catches whoever stands in it, friend or
       * foe. A spell without one picks its creatures within range as it does
       * without a map.
       */
      shape?: AreaShape;
      /** The shape one of the spell's `choices` gives the area in place of `shape` (the box of Forcecage). */
      shapeOf?: Readonly<Record<string, AreaShape>>;
      /** The caster picks whom the spell works on among those in the shape (Sleep, Slow), up to `max`. */
      choose?: boolean;
      /** It catches everyone in it but its caster (Entangle). */
      others?: true;
      /** What stays behind harms only the creatures its caster wants harmed (Conjure Animals). */
      spares?: boolean;
    };

export interface CastContext {
  ctx: Ctx;
  caster: Combatant;
  spell: KnownSpell;
  targets: Combatant[];
  /** Slot level the spell is cast at; the spell's own level for a free casting, 0 for cantrips. */
  castLevel: number;
  /** Slot levels above the spell's own level. */
  up: number;
  /** True when a spell slot was spent (Disciple of Life cares). */
  usedSlot: boolean;
  dc: number;
  attackBonus: number;
  abilityModifier: number;
  choice?: string;
  /** On a battle map: the point the command aimed at; a teleport lands on its square. */
  at?: Point;
  /** On a battle map: the squares the spell's area covers as it was aimed. */
  area?: Cell[];
  /** On a battle map: how the spell's area was aimed in the end, whether the command aimed it or named creatures. */
  aim?: Aim;
  /** The spell's caster picks whom the area it leaves behind harms (`spares` of its target). */
  spares?: true;
  /** Things that happen once per casting. */
  state: { empowered: boolean; affinity?: boolean; radiant?: boolean };
  /** What Metamagic does to this casting. */
  meta?: SpellMeta;
  /** The spell was already running and this is its repeated action. */
  again?: boolean;
  /** Cast by a feature that asks no Concentration and holds the spell for a minute (War God's Blessing). */
  unbound?: boolean;
  /** Willing creatures the caster takes along on its teleport (Misty Wanderer). */
  guests?: Combatant[];
}

/** Metamagic on one casting, after its cost has been paid. Empowered and Seeking Spell pay when they are used. */
export interface SpellMeta {
  /** Arcane Apotheosis: the option of this casting that costs nothing. */
  waived?: MetamagicId;
  distant?: boolean;
  transmute?: DamageType;
  empowered?: boolean;
  seeking?: boolean;
  careful?: boolean;
  /** Transmuted Spell has changed a damage type and been paid for. */
  transmutePaid?: boolean;
}

export interface SpellMechanics {
  time: 'action' | 'bonus' | 'reaction' | 'minutes';
  target: SpellTarget;
  /** Values `choice` can take; a function when they depend on who casts. Read them with `spellChoices`. */
  choices?: readonly string[] | ((caster: Combatant) => readonly string[] | undefined);
  /** Whether a choice does for a target: a form is no stronger than whoever takes it (Polymorph). A choice no target can take is not offered. */
  choiceFits?(choice: string, target: Combatant, caster: Combatant): boolean;
  /** Whether a choice would do something for a target. One that helps nobody in reach is not offered; cast all the same, the spell does what it can. */
  choiceHelps?(choice: string, target: Combatant): boolean;
  /** While the caster has this effect from an earlier casting, casting again costs no spell slot. */
  again?: EffectId;
  /** Casting time and targets of the repeated action, where they differ from the first casting. 'free' takes no action, once a turn. */
  againTime?: 'action' | 'bonus' | 'free';
  againTarget?: SpellTarget;
  /** The target gains nothing from cover against the spell (Sacred Flame). */
  noCover?: true;
  /** The spell is aimed with a ranged attack roll: a Reflective Carapace throws it back. */
  ranged?: true;
  againFits?(target: Combatant, caster: Combatant, enc: Encounter): boolean;
  /** When the repeated action is open at all: once the caster has walked this turn (Conjure Animals). */
  againWhen?(caster: Combatant): boolean;
  /** The repeated action is for later turns: not in the turn the spell was cast (Witch Bolt, Heat Metal). */
  later?: true;
  /** True Strike: the spell is an attack with a carried weapon. */
  weapon?: boolean;
  /** The spell teleports its caster: 30 feet to a place in sight ('near'), or anywhere ('any'). */
  leap?: keyof typeof LEAPS;
  /**
   * The spell calls a creature, or sets down what stands on a square as one
   * does (Faithful Hound), on a free square this many feet away at most, in its
   * caster's sight: the one the command names with `at`, or one beside the
   * caster when it names none.
   */
  calls?: number;
  /** A limit on who the spell can target beyond range and side; `cast` still refuses the rest. */
  fits?(target: Combatant): boolean;
  /**
   * The spell does what its rules say when no fight is on too, and this says
   * for whom it would do something then: the hurt for one that heals, whoever
   * does not have it yet for one that lasts the day. A spell without it is
   * cast in the story outside a fight: the slot is spent and the GM tells
   * what comes of it.
   */
  outside?(target: Combatant): boolean;
  /**
   * The spell is cast with a Bonus Action the moment an attack hits, so it
   * rides on the attack command instead of being cast on its own. `cast` then
   * runs after the attack's damage, with the creature hit as its one target.
   */
  onHit?: {
    /** Only after a hit with a Melee weapon or an Unarmed Strike (the smites); otherwise after any weapon hit. */
    melee: boolean;
    /** Only after a hit with a Ranged weapon (Hail of Thorns). */
    ranged?: true;
    /** The spell's damage takes the place of the weapon's (Lightning Arrow). */
    replaces?: true;
    /** The spell reaches past the creature hit, so it goes off even when the hit has killed that one. */
    spreads?: true;
    /** Damage the target takes "from the attack": a Critical Hit doubles its dice. */
    damage?(c: CastContext): { dice: string; type: DamageType };
  };
  cast(c: CastContext): void;
}
