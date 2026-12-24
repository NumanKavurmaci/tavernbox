import { useEffect } from 'react';
import type { GameView } from './model.ts';
import { ARRIVES_MS, BREAKS_MS, LANDS_MS } from './battle/replay.ts';
import { spellSounds } from './battle/spells/sounds.ts';
import { isMagic } from './battle/spells/SpellFx.tsx';
import { stepSounds } from './battle/steps.ts';
import { playSound, playSpell, playStep, readySteps } from './sound.ts';

/** The blow of a Critical Hit comes this long after its sound begins. */
const CRITICAL_LEAD_MS = 110;

/** Lets the table be heard: the fight as it is played, its beginning and its end. The dice and the loot make their own. */
export function useSounds({ beat, combat, fightOpening, fightOver }: GameView): void {
  useEffect(() => {
    if (!beat) return;
    const { strike, marks, fallen } = beat;
    if (fallen) playSound('crumble', marks.length > 0 ? BREAKS_MS : 0);
    const magic = isMagic(beat);
    if (magic) for (const { recipe, at, pitch } of spellSounds(beat)) playSpell(recipe, at, pitch);
    if (strike) {
      const far = strike.magic || strike.kind === 'ranged';
      const critical = marks.some((mark) => mark.critical);
      const lands = far ? ARRIVES_MS : LANDS_MS;
      if (!magic) playSound(far ? 'shot' : 'swing');
      if (!strike.hit) playSound('miss', lands);
      else if (critical) playSound('critical', Math.max(0, lands - CRITICAL_LEAD_MS));
      // A spell lands with a sound of its own.
      else if (!magic) playSound('hit', lands);
    } else if (!magic) {
      if (marks.some(({ kind }) => kind === 'heal' || kind === 'temp')) playSound('heal');
      else if (marks.some(({ kind }) => kind === 'damage')) playSound('hit');
    }
  }, [beat]);

  // One at a time, so that the feet stop when the players skip the way.
  useEffect(() => {
    if (!beat?.walk) return;
    const timers = stepSounds(beat).map((step) => setTimeout(() => playStep(step), step.at));
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [beat]);

  const fighting = Boolean(combat?.board);
  useEffect(() => {
    if (fighting) readySteps();
  }, [fighting]);

  const opening = Boolean(fightOpening);
  useEffect(() => {
    if (opening) playSound('start');
  }, [opening]);

  const winner = fightOver?.winner;
  useEffect(() => {
    if (winner) playSound(winner === 'enemy' ? 'lose' : 'win', 400);
  }, [winner]);
}
