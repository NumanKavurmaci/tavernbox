import type { CombatView, TurnOptions } from '@dnd/shared';

/**
 * How the Rage of whoever's turn it is stands: 'on' ends with this turn unless something keeps it going, 'kept'
 * goes on past it. An attack roll against an enemy keeps it going, hit or miss.
 */
export function rageOf(combat: CombatView, id: string): 'off' | 'on' | 'kept' {
  const one = combat.combatants.find((combatant) => combatant.id === id);
  if (!one?.effects.includes('rage')) return 'off';
  const until = one.states?.find((state) => state.id === 'rage')?.until;
  return !until || until.turns > 1 ? 'kept' : 'on';
}

/** The choices of a turn without the Bonus Action that would keep a Rage going which goes on anyway. */
export function withoutKeptRage(options: TurnOptions, combat: CombatView): TurnOptions {
  if (!options.features.some(({ feature }) => feature === 'rage') || rageOf(combat, options.combatantId) !== 'kept') return options;
  return { ...options, features: options.features.filter(({ feature }) => feature !== 'rage') };
}
