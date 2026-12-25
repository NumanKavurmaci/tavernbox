import type { CombatView } from '@dnd/shared';

/** Conditions under which a creature can do nothing at all. */
const HELPLESS: ReadonlySet<string> = new Set(['unconscious', 'paralyzed', 'petrified', 'stunned', 'incapacitated']);

/** Every enemy that is left can do nothing: the fight goes on by the rules, but there is nobody to fight. */
export function foesHelpless({ combatants }: Pick<CombatView, 'combatants'>): boolean {
  const left = combatants.filter(({ side, health }) => side === 'enemy' && health !== 'dead');
  return left.length > 0 && left.every(({ health, conditions }) => health === 'down' || conditions.some((id) => HELPLESS.has(id)));
}
