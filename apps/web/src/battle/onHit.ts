import type { TurnOptions } from '@dnd/shared';

type AttackOption = TurnOptions['attacks'][number];
export type OnHit = NonNullable<AttackOption['onHit']>[number];

/** A spell that is cast when an attack hits, and the attacks that can carry it to somebody right now. */
export interface Rider {
  spell: OnHit;
  attacks: AttackOption[];
}

const carries = (attack: AttackOption, spell: OnHit): boolean => attack.targets.some(({ how }) => !spell.melee || how === 'melee');

/**
 * The spells that ride on an attack, each once. The rules list them under every attack they fit; a player
 * looks for them among the spells. One no attack can carry now is there all the same, with none.
 */
export function ridersOf(attacks: readonly AttackOption[]): Rider[] {
  const riders = new Map<string, Rider>();
  for (const attack of attacks) {
    for (const spell of attack.onHit ?? []) {
      const rider = riders.get(spell.spell) ?? { spell, attacks: [] };
      riders.set(spell.spell, rider);
      if (carries(attack, spell)) rider.attacks.push(attack);
    }
  }
  return [...riders.values()].sort((a, b) => a.spell.level - b.spell.level || a.spell.name.localeCompare(b.spell.name));
}

/** How the spell is paid for unless the player says otherwise: without a slot where that is possible, or else with the lowest. */
export const cheapest = (spell: OnHit): number | null => (spell.free ? null : (spell.slotLevels[0] ?? null));

/** The spell as this attack lists it. */
export const riderOn = (attack: AttackOption, spell: string): OnHit | undefined => attack.onHit?.find((one) => one.spell === spell);
