import type { RestKind, Scenario } from './schema.ts';

/**
 * The longest rest the party can finish where it is, or undefined where it
 * can finish none. A scenario that names no resting places leaves it to the GM.
 */
export function restAt(scenario: Scenario, locationId: string, flags: readonly string[]): RestKind | undefined {
  if (scenario.rests.length === 0) return 'long';
  const open = scenario.rests.filter((rest) => rest.location === locationId && (!rest.flag || flags.includes(rest.flag)));
  return open.find((rest) => rest.kind === 'long')?.kind ?? open[0]?.kind;
}
