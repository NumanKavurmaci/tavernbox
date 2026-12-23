import { loadScenario } from '@dnd/scenarios';
import type { Game } from '../game.ts';
import { HISTORY_WINDOW } from './prompt.ts';
import { withoutUntold, type SplitNarration } from './suggestions.ts';

/** The options without the people and places of the scenario that the players have not heard of: the GM's notes hold them all from the start. */
export function onlyWhatWasTold(game: Game, { narration, suggestions }: SplitNarration): string[] {
  if (!game.scenario || suggestions.length === 0) return suggestions;
  const { id, locationId } = game.scenario;
  const { npcs, locations } = loadScenario(id, game.language);
  const told = game.log.recent(HISTORY_WINDOW).flatMap((event) => (event.type === 'narration' || event.type === 'player_action' ? [event.text] : event.type === 'combat' ? event.lines : []));
  const party = game.party.flatMap(({ build }) => [build.name, build.backstory ?? '']);
  return withoutUntold(
    suggestions,
    [...told, ...party, narration].join('\n'),
    { people: npcs.map((npc) => npc.name), places: locations.filter((place) => place.id !== locationId).map((place) => place.name) },
    game.language,
  );
}
