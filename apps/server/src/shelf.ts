import type { GameEvent } from '@dnd/shared';
import type { ScenarioState } from './game.ts';
import type { SavedAdventure } from './party-save.ts';
import type { Shops } from './shop.ts';

/** A scenario the party left before its end, with all it takes to go on from there. */
export interface Shelved {
  state: ScenarioState;
  /** The sellers met in it. */
  shops: Shops;
  /** Encounters that come again won in a row. */
  run: number;
  /** The last of its story, for the GM to pick up the thread from. */
  story: GameEvent[];
  /** Its entry in the party's history. */
  adventure: SavedAdventure | null;
  /** Where the party was, as the players know the place. */
  locationName: string;
  /** ISO time. */
  leftAt: string;
}

/** By scenario id. */
export type Shelf = Record<string, Shelved>;

/** How many events of a story are kept with a scenario that is left. */
const STORY_KEPT = 60;

/** The end of a story, short enough to keep: of a fight only how it ended, as the GM is told of old fights too. */
export function endOf(events: readonly GameEvent[]): GameEvent[] {
  return events
    .flatMap((event): GameEvent[] => {
      if (event.type !== 'combat') return [event];
      const { rules: _then, ...rest } = event;
      return event.events.some(({ type }) => type === 'combat_end') ? [{ ...rest, lines: event.lines.slice(-1) }] : [];
    })
    .slice(-STORY_KEPT);
}
