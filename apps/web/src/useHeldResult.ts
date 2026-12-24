import { useCallback, useRef, useState } from 'react';
import type { GameView, LandedRoll, OwnRoll } from './model.ts';

/** The character a player speaks for has the stage at the table; the dice of their other ones land in a card of their own. */
export function ownRoll({ liveCheck, party }: Pick<GameView, 'liveCheck' | 'party'>): OwnRoll | null {
  if (!liveCheck) return null;
  const roller = party.find((member) => member.id === liveCheck.characterId);
  // Whoever speaks for nobody watches every check.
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
  // Whose a roll is gets settled as it lands: changing characters later must not bring an old one of somebody else back.
  const judged = useRef<{ check: LandedRoll | null; own: OwnRoll | null }>({ check: null, own: null });
  if (judged.current.check !== game.liveCheck) judged.current = { check: game.liveCheck, own: ownRoll(game) };
  const landing = judged.current.own;
  const roll = landing?.roll ?? null;
  const rolling = roll !== null && roll !== told;
  if (!rolling) before.current = game;
  const tellResult = useCallback(() => setTold(roll), [roll]);
  if (!rolling) return { ...game, landing, tellResult };
  const { events, party, combat, draft, gmBusy, suggestions } = before.current;
  return { ...game, events, party, combat, draft, gmBusy, suggestions, rolling, landing, tellResult };
}
