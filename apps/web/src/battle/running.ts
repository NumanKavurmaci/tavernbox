import type { Creature } from './contract.ts';
import { statesOf, type State } from './looks/states.ts';

/** Told by a line of its own in the head of the turn, or over before the turn is. */
const TOLD_APART: ReadonlySet<string> = new Set(['rage', 'time-stop', 'concentration', 'disengage', 'dodge']);

/**
 * What the player's own creature has at work on it, for the head of its turn: a power that lasts and whose button is
 * gone while it does (Innate Sorcery, Starry Form, Dragon Wings) would look spent otherwise. Conditions are on the
 * piece and in the panel already.
 */
export function runningOn(id: string, everybody: readonly Creature[]): State[] {
  const one = everybody.find((creature) => creature.id === id);
  if (!one) return [];
  const effects: ReadonlySet<string> = new Set(one.effects);
  return statesOf(one, everybody).filter((state) => effects.has(state.id) && !TOLD_APART.has(state.id));
}
