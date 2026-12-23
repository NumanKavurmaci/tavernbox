import { useCallback, useRef, useState } from 'react';
import type { GameView, LandedRoll } from './model.ts';

/** The character a player speaks for has the stage at the table; the dice of their other ones land in a card of their own. */
export function ownRoll({ liveCheck, party }: GameView): { roll: LandedRoll; spare: boolean } | null {
  if (!liveCheck) return null;
  const roller = party.find((member) => member.id === liveCheck.characterId);
  // Until the server says which character is ours, every check is shown.
  if (roller?.isMe || !party.some((member) => member.isMe)) return { roll: liveCheck, spare: false };
  return roller?.mine ? { roll: liveCheck, spare: true } : null;
}

/**
 * The server sends a roll together with all that came of it. While the die is still rolling, the
 * screens go on with the table as it was before, so that the story and the Hit Points do not tell
 * the result first.
 */
export function useHeldResult(game: GameView): GameView {
  const [told, setTold] = useState<LandedRoll | null>(null);
  const before = useRef(game);
  const roll = ownRoll(game)?.roll ?? null;
  const rolling = roll !== null && roll !== told;
  if (!rolling) before.current = game;
  const tellResult = useCallback(() => setTold(roll), [roll]);
  if (!rolling) return { ...game, tellResult };
  const { events, party, combat, draft, gmBusy, suggestions } = before.current;
  return { ...game, events, party, combat, draft, gmBusy, suggestions, rolling, tellResult };
}
