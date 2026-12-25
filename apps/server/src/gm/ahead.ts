import { loadScenario } from '@dnd/scenarios';
import type { Game } from '../game.ts';
import { arenaOptions } from './arena.ts';
import { visitedPlaces } from './story-push.ts';

/**
 * The key events that may still come, next to the journal of what has happened.
 * The notes hold them too, but spread over many pages, and a small model loses
 * sight of them. They are worked out anew on every turn from what the party has
 * done, and they are no plan: the players may take the main road, leave it, or
 * turn the whole story over.
 */

/** Scenes listed at a time: the nearest ones. */
const SCENES = 4;

/** The part of a clock after which the ways to end come into sight. */
const LATE = 0.5;

export function mayStillCome(game: Game): string {
  if (!game.scenario || game.inCombat || arenaOptions(game)) return '';
  const { id, locationId, flags, clocks } = game.scenario;
  const scenario = loadScenario(id, game.language);
  const nameOf = (place: string): string => scenario.locations.find((one) => one.id === place)?.name ?? place;
  const visited = visitedPlaces(game);
  const roads = new Set(scenario.locations.find((place) => place.id === locationId)?.exits.map(({ to }) => to));
  // Here first, then one road away, new places before known ones.
  const distance = (place: string): number => (place === locationId ? 0 : roads.has(place) ? (visited.has(place) ? 2 : 1) : 3);
  const scenes = scenario.encounters
    .filter(({ id: scene, again }) => !again && !game.encountersFought.includes(scene))
    .map((scene) => ({ ...scene, far: distance(scene.location) }))
    .filter(({ far }) => far < 3)
    .sort((a, b) => a.far - b.far)
    .slice(0, SCENES);
  const steps = scenario.clocks.flatMap(({ id: clock, name, steps: all }) => {
    const next = all[clocks[clock] ?? 0];
    return next ? [`If nobody stops it (${name}): ${next}`] : [];
  });
  const late = flags.length > 0 || scenario.clocks.some(({ id: clock, steps: all }) => (clocks[clock] ?? 0) >= all.length * LATE);
  const lines = [
    ...steps,
    ...scenes.map(({ name, location, trigger }) => `${name} (${nameOf(location)}): ${trigger}`),
    ...(late ? [`It can end in more than one way, and none is the right one: ${scenario.endings.map(({ when }) => when).join(' / ')} Or in a way of the players' own.`] : []),
  ];
  if (lines.length === 0) return '';
  return `\nWhat may still come, for you alone. Nobody in the story knows it, so do not tell or hint it before it happens:\n${lines.map((line) => `- ${line}`).join('\n')}\nThese are possibilities and no plan. The players go where they like, side with whom they like and may turn all of it over: a scene they avoid, prevent or make senseless falls away, and never bend their deed to save it. Then ask what the people in it want now and what they do next, and tell that. A plan of the players' own gets a fair chance and real consequences, good and bad.`;
}
