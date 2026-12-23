import { useLayoutEffect, type RefObject } from 'react';
import type { Square } from './contract.ts';
import { walked, type Beat } from './replay.ts';
import { farBetween, neighbours } from './way.ts';

/** A creature that strikes leans this far towards whom it strikes, in squares. */
const LUNGE = 0.45;

/**
 * Moves the tokens as the beat tells: along the squares the engine names, through the air, or in a
 * lunge at whoever is struck. Without a beat a token just glides to its place.
 * `cell` is the size of a square; tokens are found by their `data-id`.
 */
export function useWalks(map: RefObject<SVGSVGElement | null>, beat: Beat | undefined, cell: number): void {
  useLayoutEffect(() => {
    if (!beat || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const place = ({ x, y }: Square, offset: number, more: Keyframe = {}): Keyframe => ({ transform: `translate(${x * cell}px, ${y * cell}px)`, offset, ...more });
    const move = (id: string, frames: Keyframe[], duration: number, delay = 0) => {
      // The disc and the name under it go together.
      for (const token of map.current?.querySelectorAll(`[data-id="${CSS.escape(id)}"]`) ?? []) {
        for (const running of token.getAnimations()) running.cancel();
        token.animate(frames, { duration, delay });
      }
    };
    const placeOf = (id: string) => beat.combat.combatants.find((one) => one.id === id)?.at;

    const { walk, strike, ms } = beat;
    if (walk) {
      const { id, how, path } = walk;
      const here = walk.from ?? path[0];
      const end = path.at(-1) ?? here;
      if (!here || !end) return;
      if (how === 'teleport') {
        // It fades where it stood and is there again elsewhere, without crossing what lies between.
        return move(id, [place(here, 0, { opacity: 1 }), place(here, 0.45, { opacity: 0 }), place(end, 0.55, { opacity: 0 }), place(end, 1, { opacity: 1 })], ms);
      }
      if (how === 'fall') return move(id, [place(here, 0), place({ x: here.x, y: here.y - 0.45 }, 0.35, { easing: 'ease-in' }), place(here, 0.75), place({ x: here.x, y: here.y - 0.1 }, 0.87), place(here, 1)], ms);
      const whole = walked(path);
      const way = [place(here, 0)];
      path.forEach((square, index) => {
        const last = path[index - 1] ?? here;
        const [left, landed] = [walked(path.slice(0, index)) / whole, walked(path.slice(0, index + 1)) / whole];
        if (how === 'walk' && !neighbours(last, square)) {
          // Over a gap it flies in an arc, higher the further it leaps.
          const high = 0.3 + farBetween(last, square) * 0.12;
          for (const part of [0.2, 0.4, 0.6, 0.8])
            way.push(place({ x: last.x + (square.x - last.x) * part, y: last.y + (square.y - last.y) * part - high * 4 * part * (1 - part) }, left + (landed - left) * part));
        }
        way.push(place(square, landed));
      });
      return move(id, way, ms);
    }
    const [from, to] = [strike && placeOf(strike.from), strike && placeOf(strike.to)];
    if (strike && from && to) {
      const far = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const lean = strike.kind === 'melee' ? LUNGE : -LUNGE / 3;
      move(strike.from, [place(from, 0), place({ x: from.x + ((to.x - from.x) / far) * lean, y: from.y + ((to.y - from.y) / far) * lean }, 0.4, { easing: 'ease-out' }), place(from, 1)], 620);
    }
    for (const { id, kind } of beat.marks) {
      const at = placeOf(id);
      // It shakes when it is hit.
      if (at && kind === 'damage') move(id, [0, -0.09, 0.09, -0.06, 0.04, 0].map((off, index, all) => place({ x: at.x + off, y: at.y }, index / (all.length - 1))), 380, 260);
    }
  }, [beat]);
}
