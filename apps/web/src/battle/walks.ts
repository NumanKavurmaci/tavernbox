import type { GameEvent } from '@dnd/shared';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { Battle, Square } from './contract.ts';
import { farBetween, neighbours } from './way.ts';

/** One creature's way over the map, in the order things happened. A fall happens where it stands. */
interface Walk {
  id: string;
  how: 'walk' | 'teleport' | 'push' | 'pull' | 'fall';
  path: readonly Square[];
}

/** The squares a walk crosses; a leap over a gap crosses several at once. */
const walked = (path: readonly Square[]): number => path.reduce((sum, square, index) => sum + (index ? Math.max(1, farBetween(path[index - 1]!, square)) : 1), 0);

/** How long each takes, in steps of a walk: a shove is fast, a leap and a fall need a moment to be seen. */
const lengthOf = ({ how, path }: Walk): number => (how === 'teleport' ? 5 : how === 'fall' ? 4 : how === 'walk' ? walked(path) : path.length * 0.5 + 1);

const STEP_MS = 130;
/** A round of many walkers is hurried along, so that the players do not wait for it. */
const LONGEST_MS = 4000;

const walksIn = (events: readonly GameEvent[], after: number): Walk[] =>
  events.flatMap((event) =>
    event.seq > after && event.type === 'combat'
      ? event.events.flatMap((entry): Walk[] => {
          if (entry.type === 'move' && entry.path && entry.path.length > 0) return [{ id: entry.combatantId, how: entry.how, path: entry.path }];
          return entry.type === 'fall' ? [{ id: entry.combatantId, how: 'fall', path: [] }] : [];
        })
      : [],
  );

/**
 * Walks the tokens along the squares the engine names, one creature after the
 * other, each time the fight changes. Without a path a token just glides.
 * `cell` is the size of a square; tokens are found by their `data-id`.
 */
export function useWalks(map: RefObject<SVGSVGElement | null>, battle: Battle, events: readonly GameEvent[], cell: number): void {
  const seen = useRef(events.at(-1)?.seq ?? 0);
  const stood = useRef(new Map<string, Square>());
  useLayoutEffect(() => {
    const walks = walksIn(events, seen.current);
    seen.current = events.at(-1)?.seq ?? seen.current;
    const from = stood.current;
    stood.current = new Map(battle.fighters.map(({ id, at }) => [id, at]));
    const steps = walks.reduce((sum, walk) => sum + lengthOf(walk), 0);
    if (steps === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const place = ({ x, y }: Square, offset: number, more: Keyframe = {}): Keyframe => ({ transform: `translate(${x * cell}px, ${y * cell}px)`, offset, ...more });
    const where = new Map(from);
    const frames = new Map<string, Keyframe[]>();
    let done = 0;
    for (const walk of walks) {
      const { id, how, path } = walk;
      const start = from.get(id);
      const way = frames.get(id) ?? (start ? [place(start, 0)] : []);
      const last = way.at(-1);
      // It stands still until its turn comes.
      if (last) way.push({ ...last, offset: done / steps });
      const began = done;
      done += lengthOf(walk);
      const at = (part: number): number => (began + (done - began) * part) / steps;
      const here = where.get(id);
      const end = path.at(-1) ?? here;
      if (how === 'teleport' && here && end) {
        // It fades where it stood and is there again elsewhere, without crossing what lies between.
        way.push(place(here, at(0), { opacity: 1 }), place(here, at(0.45), { opacity: 0 }), place(end, at(0.55), { opacity: 0 }), place(end, at(1), { opacity: 1 }));
      } else if (how === 'fall' && here) {
        way.push(place(here, at(0)), place({ x: here.x, y: here.y - 0.45 }, at(0.35), { easing: 'ease-in' }), place(here, at(0.75)), place({ x: here.x, y: here.y - 0.1 }, at(0.87)), place(here, at(1)));
      } else {
        const whole = walked(path);
        path.forEach((square, index) => {
          const before = path[index - 1] ?? here;
          const [left, landed] = [walked(path.slice(0, index)) / whole, walked(path.slice(0, index + 1)) / whole];
          if (how === 'walk' && before && !neighbours(before, square)) {
            // Over a gap it flies in an arc, higher the further it leaps.
            const high = 0.3 + farBetween(before, square) * 0.12;
            for (const part of [0.2, 0.4, 0.6, 0.8])
              way.push(place({ x: before.x + (square.x - before.x) * part, y: before.y + (square.y - before.y) * part - high * 4 * part * (1 - part) }, at(left + (landed - left) * part)));
          }
          way.push(place(square, at(landed)));
        });
      }
      if (end) where.set(id, end);
      frames.set(id, way);
    }
    for (const { id, at } of battle.fighters) {
      const way = frames.get(id);
      if (!way || way.length < 2) continue;
      // The disc and the name under it walk together.
      for (const token of map.current?.querySelectorAll(`[data-id="${CSS.escape(id)}"]`) ?? []) {
        for (const running of token.getAnimations()) running.cancel();
        token.animate([...way, place(at, 1)], { duration: Math.min(steps * STEP_MS, LONGEST_MS) });
      }
    }
    // Only a changed fight moves anyone; its events have come before it.
  }, [battle]);
}
