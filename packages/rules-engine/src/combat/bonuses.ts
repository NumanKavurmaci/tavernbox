/**
 * What a lasting effect gives its bearer in numbers, as the same `Modifiers`
 * its gear gives. An effect that is nothing but a bonus, an Advantage or a
 * Resistance is one line in `EFFECT_BONUSES`, and no rule has to know its
 * name: the rules read `modsOf`, the sum of what the creature carries
 * (`Combatant.mods`) and what lies on it right now.
 */
import type { Ability } from '../abilities.ts';
import { type Bonuses, type Modifiers, combine, named, unaided } from '../modifiers.ts';
import type { Combatant, EffectId, EffectState } from './types.ts';

interface EffectBonus {
  /** The name the effect has in the breakdown of a roll. */
  label: string;
  gives(state: EffectState): Bonuses;
}

const EFFECT_BONUSES: Partial<Record<EffectId, EffectBonus>> = {
  // Advantage on ability checks with the ability chosen at the casting.
  'enhance-ability': { label: 'Enhance Ability', gives: (state) => ({ edges: [{ mode: 'advantage', on: 'check', ability: state.choice as Ability }] }) },
  // Enlarge/Reduce: Strength checks and Strength saving throws. The size and the weapon damage are where those are worked out.
  enlarged: { label: 'Enlarge', gives: () => ({ edges: [{ mode: 'advantage', on: 'check', ability: 'str' }, { mode: 'advantage', on: 'save', ability: 'str' }] }) },
  reduced: { label: 'Reduce', gives: () => ({ edges: [{ mode: 'disadvantage', on: 'check', ability: 'str' }, { mode: 'disadvantage', on: 'save', ability: 'str' }] }) },
  // Fount of Moonlight: the light, the Radiant damage of its melee hits and its Reaction are where those are worked out.
  'fount-of-moonlight': { label: 'Fount of Moonlight', gives: () => ({ resistances: ['radiant'] }) },
  // Gaseous Form: what the mist can and cannot do is in the form it gives (`takeForm`).
  'gaseous-form': {
    label: 'Gaseous Form',
    gives: () => ({ resistances: ['bludgeoning', 'piercing', 'slashing'], conditionImmunities: ['prone'], edges: (['str', 'dex', 'con'] as const).map((ability) => ({ mode: 'advantage', on: 'save', ability })) }),
  },
  // Potion of Giant Strength, between fights: the sheet has the giant's Strength (`sheetOf`). In a fight the score itself is set (`giantStrength`). On a character's record the score is in `score`, in a fight in `value`.
  'giant-strength': { label: 'Potion of Giant Strength', gives: (state) => ({ scores: [{ ability: 'str', to: state.value ?? (state as { score?: number }).score ?? 0 }] }) },
  // Heroes' Feast: the Hit Points are added where the spell is cast.
  'heroes-feast': { label: "Heroes' Feast", gives: () => ({ conditionImmunities: ['frightened', 'poisoned'], resistances: ['poison'] }) },
  // Foresight: every D20 Test of the creature, and the attack rolls against it.
  foresight: {
    label: 'Foresight',
    gives: () => ({ edges: [...(['attack', 'save', 'check'] as const).map((on) => ({ mode: 'advantage' as const, on })), { mode: 'disadvantage', on: 'attacked' }] }),
  },
  // Mind Blank.
  'mind-blank': { label: 'Mind Blank', gives: () => ({ immunities: ['psychic'], conditionImmunities: ['charmed'] }) },
  // Protection from Poison.
  'poison-ward': { label: 'Protection from Poison', gives: () => ({ edges: [{ mode: 'advantage', on: 'save', against: 'poisoned' }], resistances: ['poison'] }) },
  // The cantrip takes 1d4 off damage of the type chosen at the casting, once a turn.
  resistance: { label: 'Resistance', gives: (state) => ({ soaks: state.damageType ? [{ types: [state.damageType], dice: '1d4', once: true }] : [] }) },
  // +1 to Armor Class and saving throws; the Resistance to all damage and the shared wounds are in `applyDamage`.
  'warding-bond': { label: 'Warding Bond', gives: () => ({ ac: 1, saves: 1 }) },
};

/** Everything that reaches the creature's numbers from outside its sheet right now; undefined when nothing does. */
export function modsOf(c: Combatant): Modifiers | undefined {
  const given = effectMods(c.effects);
  // In an Antimagic Field what the creature's magic items give is gone; the spells on it wait elsewhere (`Combatant.muted`).
  const own = c.nulled ? unaided(c.mods) : c.mods;
  return given.length === 0 ? own : combine([own ?? {}, ...given]);
}

/**
 * What these effects give, each under its own name. A character between
 * fights has its lasting effects only as a list (`sheetOf`); in a fight they
 * are on the combatant, where `modsOf` reads them. Parts of the same name
 * count once, so what both see is not doubled.
 */
export function effectMods(effects: readonly EffectState[]): Modifiers[] {
  return effects.flatMap((state) => {
    const entry = EFFECT_BONUSES[state.id];
    return entry ? [named(entry.label, entry.gives(state))] : [];
  });
}
