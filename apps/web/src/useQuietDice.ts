import { useEffect, useRef } from 'react';
import { useLook } from './appearance.ts';
import type { GameView, RollRequest } from './model.ts';

type Asked = Pick<GameView, 'combat' | 'party' | 'answerRoll' | 'gm'>;

/** A roll of a fight. Initiative is asked for before there is one. */
export const isFightRoll = ({ combat }: Pick<GameView, 'combat'>, request: RollRequest): boolean => combat !== null || request.roll === 'initiative';

/** Whether this player answers the roll the game waits for: their character's, or for a Game Master an enemy's Reaction. */
export const isMyRoll = ({ party, answerRoll, gm }: Asked, request: RollRequest): boolean =>
  answerRoll !== undefined && (gm ? request.reaction !== undefined && !party.some((member) => member.id === request.characterId) : party.some((member) => member.id === request.characterId && (member.mine || member.isMe)));

/** A roll that can be made without the player: whether to spend Heroic Inspiration or a Reaction is theirs to say. */
export const rollsItself = (game: Asked, request: RollRequest): boolean => request.kind !== 'inspiration' && request.kind !== 'reaction' && isFightRoll(game, request) && isMyRoll(game, request);

/**
 * For a player who wants no dice screen in a fight: their rolls are made as soon as they are asked
 * for, and what came of them is told by the map and the story alone.
 */
export function useQuietDice(game: GameView): GameView {
  const quiet = useLook().fightDice === 'hide';
  const { rollRequest: request = null, liveCheck, answerRoll, dismissCheck, status } = game;
  const hushed = quiet && request !== null && rollsItself(game, request);
  const unseen = quiet && liveCheck !== null && (liveCheck.inFight === true || game.combat !== null);
  // One question gets one answer, also when it is told anew because somebody else has rolled.
  const answered = useRef<number | RollRequest | null>(null);
  useEffect(() => {
    if (!hushed || status !== 'open' || answered.current === (request.askId ?? request)) return;
    answered.current = request.askId ?? request;
    answerRoll?.(request.characterId, true);
  }, [hushed, request, status, answerRoll]);
  useEffect(() => {
    if (unseen) dismissCheck();
  }, [unseen, dismissCheck]);
  return quiet ? { ...game, liveCheck: unseen ? null : liveCheck, quietDice: true } : game;
}
