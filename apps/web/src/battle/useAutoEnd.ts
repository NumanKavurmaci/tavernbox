import { useEffect, useEffectEvent, useState } from 'react';
import { useLook } from '../appearance.ts';

/** How long the button counts before it presses itself. */
const SECONDS = 3;

/**
 * For players who asked for it: once nothing is left to do, the turn ends by itself after a short count.
 * `seconds` is what is left of the count, null while there is none; `wait` calls it off for this turn.
 */
export function useAutoEnd(turn: string, over: boolean, end: () => void): { seconds: number | null; wait: () => void } {
  const wanted = useLook().endTurn === 'auto';
  const [held, setHeld] = useState<string | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const counting = wanted && over && held !== turn;
  useEffect(() => {
    setSeconds(counting ? SECONDS : null);
  }, [counting, turn]);
  // The table can have changed while the count ran: what ends is the turn as it is then.
  const finish = useEffectEvent(end);
  useEffect(() => {
    if (!counting || seconds === null) return;
    const timer = setTimeout(() => (seconds > 1 ? setSeconds(seconds - 1) : finish()), 1000);
    return () => clearTimeout(timer);
  }, [counting, seconds, turn]);
  return { seconds: counting ? seconds : null, wait: () => setHeld(turn) };
}
