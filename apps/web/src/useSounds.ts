import { useEffect, useRef } from 'react';
import type { GameView } from './model.ts';
import { ARRIVES_MS, BREAKS_MS, LANDS_MS } from './battle/replay.ts';
import { spellSounds } from './battle/spells/sounds.ts';
import { isMagic } from './battle/spells/SpellFx.tsx';
import { stepSounds } from './battle/steps.ts';
import { playSound, playSpell, playStep, readySteps } from './sound.ts';

/** The blow of a Critical Hit comes this long after its sound begins. */
const CRITICAL_LEAD_MS = 110;

/** Lets the table be heard: the fight as it is played, its beginning and its end. The dice and the loot make their own. */
export function useSounds({ beat, combat, fightOpening, fightOver, events, status }: GameView): void {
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

  // What changes hands, is drunk or is reached outside a fight. What was there when the player arrived is not news.
  const heard = useRef<number | null>(null);
  const newest = events.at(-1)?.seq ?? -1;
  useEffect(() => {
    if (status !== 'open') {
      heard.current = null;
      return;
    }
    const last = heard.current;
    heard.current = newest;
    if (last === null) return;
    for (const event of events) {
      if (event.seq <= last) continue;
      if (event.type === 'character' && event.kind === 'level_up') playSound('level-up');
      else if (event.type === 'character' && event.by) playSound(event.by);
      // In a fight the drink is played with the turn it is part of.
      else if (event.type === 'combat' && !combat && event.events.some((one) => one.type === 'item' && one.item.startsWith('potion'))) playSound('potion');
    }
  }, [newest, status]);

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
