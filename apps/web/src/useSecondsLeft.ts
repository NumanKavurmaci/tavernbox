import { useEffect, useState } from 'react';

/** The server's clock may run ahead of this one; no roll and no rest waits longer than this. */
const LONGEST_WAIT_S = 120;

/** Seconds until the server goes on by itself, or null when it did not say. */
export function useSecondsLeft(deadline: number | null, longest = LONGEST_WAIT_S): number | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (deadline === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  return deadline === null ? null : Math.min(longest, Math.max(0, Math.ceil((deadline - now) / 1000)));
}
