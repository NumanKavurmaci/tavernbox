import { useEffect } from 'react';
import type { GameView } from './model.ts';
import { ARRIVES_MS, BREAKS_MS, LANDS_MS } from './battle/replay.ts';
import { magicSound, playSound } from './sound.ts';

/** The blow of a Critical Hit comes this long after its sound begins. */
const CRITICAL_LEAD_MS = 110;

/** Lets the table be heard: the fight as it is played, its beginning and its end. The dice and the loot make their own. */
export function useSounds({ beat, fightOpening, fightOver }: GameView): void {
  useEffect(() => {
    if (!beat) return;
    const { strike, cast, burst, marks, fallen } = beat;
    if (fallen) playSound('crumble', marks.length > 0 ? BREAKS_MS : 0);
    const healed = marks.some(({ kind }) => kind === 'heal' || kind === 'temp');
    if (burst) playSound(healed && !burst.damage ? 'heal' : magicSound(burst.damage));
    else if (strike) {
      const far = strike.kind === 'ranged';
      const critical = marks.some((mark) => mark.critical);
      const lands = far ? ARRIVES_MS : LANDS_MS;
      if (strike.magic) playSound(magicSound(strike.damage));
      else playSound(far ? 'shot' : 'swing');
      if (!strike.hit) playSound('miss', lands);
      else playSound(critical ? 'critical' : 'hit', critical ? Math.max(0, lands - CRITICAL_LEAD_MS) : lands);
    } else if (cast) playSound(healed ? 'heal' : magicSound(cast.damage));
    else if (healed) playSound('heal');
    else if (marks.some(({ kind }) => kind === 'damage')) playSound('hit');
  }, [beat]);

  const opening = Boolean(fightOpening);
  useEffect(() => {
    if (opening) playSound('start');
  }, [opening]);

  const winner = fightOver?.winner;
  useEffect(() => {
    if (winner) playSound(winner === 'enemy' ? 'lose' : 'win', 400);
  }, [winner]);
}
