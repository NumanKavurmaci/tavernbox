import { useEffect, useReducer, useRef } from 'react';
import { foesOf } from './battle/foes.ts';
import type { GameView } from './model.ts';
import { isFast } from './pace.ts';
import { ownRoll } from './useHeldResult.ts';

/** How long the word that a fight begins stays. */
const OPENING_MS = 2600;

/** Whether the last the log tells of a fight is that it goes on; it can know so a moment before the fight itself is there. */
function goesOn(events: GameView['events']): boolean {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]!;
    if (event.type !== 'combat') continue;
    for (const { type } of event.events.toReversed()) {
      if (type === 'combat_end') return false;
      if (type === 'combat_start') return true;
    }
  }
  return false;
}

/**
 * Says that a fight begins before anything of it comes: until then the table stays as it was and no
 * die is asked for. Whoever arrives in the middle of a fight is not told again.
 */
export function useFightOpening(game: GameView): GameView {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const state = useRef({ before: game, joined: false, begun: false, told: false });
  const now = state.current;
  const open = game.status === 'open';
  const begun = game.combat !== null || goesOn(game.events);
  // Between the last Initiative roll and the fight there is a moment with neither, so only a fight that has begun can be over.
  if (now.begun && !begun) now.told = false;
  now.begun = begun;
  // Initiative is asked for before there is a fight.
  const fighting = begun || game.rollRequest?.roll === 'initiative';
  if ((!open || !now.joined || document.visibilityState === 'hidden' || isFast()) && fighting) now.told = true;
  now.joined = open;

  const opening = fighting && !now.told;
  if (!opening) now.before = game;
  // A die that has just landed is read first.
  const landing = ownRoll(game);
  const shown = opening && !(landing && !landing.spare);
  const end = useRef(() => {
    state.current.told = true;
    redraw();
  });
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(end.current, OPENING_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  if (!opening) return game;
  const { events, party, combat, draft, gmBusy, suggestions } = now.before;
  return { ...game, events, party, combat, draft, gmBusy, suggestions, rollRequest: null, ...(shown ? { fightOpening: end.current, fightFoes: foesOf(game.combat, game.rollRequest) } : {}) };
}
