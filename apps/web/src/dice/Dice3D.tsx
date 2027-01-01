import { stillness } from '../pace.ts';
import { useEffect, useRef } from 'react';
import { FINISHES, landingOn, paintDie, paintShadow, resting } from './paint.ts';
import { blessing, clash, cracks, curse, shards } from './contest.ts';
import { about, both, type Vec } from './solids.ts';
import './dice.css';

export interface Die {
  sides: number;
  value: number;
  /** The one Advantage or Disadvantage leaves out; it steps back once all lie still. */
  dropped?: boolean;
}

/** How long a throw takes from the hand to the last die lying still. */
export const THROW_MS = 1500;
/** Every die after the first lands a little later. */
const LATER_MS = 130;
const FADE_MS = 350;
const SPARKS_MS = 900;
/** Two dice against each other: how long both lie there to be compared, and how long the choice between them takes. */
const COMPARE_MS = 380;
const CHOICE_MS = 750;
/** The light or the smoke moves for this long and then stands still. */
const AURA_MS = 9000;
/** When, on the way of the throw, the two dice hit each other. */
const CLASH = 0.5;

/** Advantage and Disadvantage: two dice, and the better or the worse one counts. */
export type Contest = 'advantage' | 'disadvantage';

/** When the die that counts is known, in ms after the throw. */
export const settledAfter = (count: number, contest: Contest | null): number =>
  contest && count > 1 ? THROW_MS + COMPARE_MS + CHOICE_MS * 0.6 : THROW_MS + (count - 1) * LATER_MS;


const smooth = (part: number): number => {
  const x = Math.min(1, Math.max(0, part));
  return x * x * (3 - 2 * x);
};

/** The same die thrown the same way looks the same again, on every redraw. */
const chance = (seed: number) => {
  const wave = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return wave - Math.floor(wave);
};

interface Dice3DProps {
  dice: readonly Die[];
  /** The radius of one die, in pixels. */
  radius?: number;
  /** How far outside its place on the page the throw may be seen, in pixels. */
  spill?: number;
  /** 'thrown' rolls in and lands, 'still' lies there, 'turning' floats and turns, ready to be thrown. */
  mode: 'thrown' | 'still' | 'turning';
  tone?: 'gem' | 'gold';
  /** A natural 20 shines and a natural 1 goes dull. */
  dramatic?: boolean;
  /** Set for the dice of a roll with Advantage or Disadvantage. */
  contest?: Contest | null;
  /** The die lay there waiting and is thrown up from its place, instead of rolling in from the side. */
  tossed?: boolean;
}

/**
 * Dice in three dimensions, drawn on a canvas. What they show was decided before they were thrown:
 * the throw is worked out backwards from the way they come to lie. The canvas says nothing to a
 * screen reader; whoever shows it puts the result in words.
 */
export function Dice3D({ dice, radius = 52, spill = 0, mode, tone = 'gem', dramatic = false, contest = null, tossed = false }: Dice3DProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const place = radius * 2.35;
  const width = dice.length * place;
  const height = radius * 2.5;
  const asked = dice.map(({ sides, value, dropped }) => `${sides}:${value}:${dropped ? 1 : 0}`).join(' ');

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const sharp = Math.min(window.devicePixelRatio || 1, 2);
    const [w, h] = [width + spill * 2, height + spill * 2];
    element.width = Math.round(w * sharp);
    element.height = Math.round(h * sharp);
    const calm = mode === 'still' || stillness();
    // Two dice meet in the middle and knock each other apart; any other number just rolls in.
    const duel = contest !== null && dice.length === 2;
    const landed = duel ? THROW_MS : THROW_MS + (dice.length - 1) * LATER_MS;
    const chosen = contest ? landed + COMPARE_MS : landed;
    const middle = spill + width / 2;
    const start = performance.now();
    let frame = 0;

    const draw = (now: number) => {
      const time = calm ? Infinity : now - start;
      ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const settled = mode === 'turning' ? 0 : Math.min(1, Math.max(0, (time - chosen) / (contest ? CHOICE_MS : FADE_MS)));
      const choice = contest ? smooth(settled) : 0;

      const seen = dice.map((die, index) => {
        const seed = die.value * 7 + die.sides + index * 31;
        const home: [number, number] = [spill + place * (index + 0.5), spill + height / 2];
        const rest = resting(die.sides, die.value, (chance(seed) - 0.5) * 0.4);
        if (mode === 'turning') {
          const turn = calm ? rest : both(about([0.35, 1, 0.15], time / 1300), rest);
          return { die, at: home, up: 0, turn, shown: 1 };
        }
        if (duel) {
          const side = index === 0 ? -1 : 1;
          const own = calm ? 1 : Math.min(1, time / THROW_MS);
          const [far, touch, apart] = [radius * 5.5, radius * 0.9, radius * 1.3];
          const back = Math.min(1, (own - CLASH) / (1 - CLASH));
          // In fast, against the other die, and back from it until friction has the last word.
          const out = own < CLASH ? touch + (far - touch) * (1 - own / CLASH) ** 1.15 : touch + (apart - touch) * (1 - (1 - back) ** 2.2);
          const lean = own < CLASH ? (1 - own / CLASH) * radius * 0.9 : 0;
          const roll = about([0, 1, 0], (side * (out - apart) * 1.5) / radius);
          const twist = about([0, 0, 1], own < CLASH ? side * (1 - own) * 2.5 : side * (1 - back) ** 2 * 1.3);
          const at: [number, number] = [middle + side * out, home[1] + side * lean];
          const clear = Math.min(at[0], w - at[0]) / radius;
          // The one that counts takes the middle, the other makes room.
          const goal = die.dropped ? middle + side * radius * 1.95 : middle;
          at[0] += (goal - at[0]) * choice;
          return {
            die,
            at,
            up: own < CLASH ? Math.abs(Math.sin((own / CLASH) * Math.PI * 1.5)) * 0.7 * (1 - own / CLASH) : Math.sin(back * Math.PI) * 0.45 * (1 - back),
            turn: both(roll, both(twist, rest)),
            shown: calm ? 1 : Math.min(1, Math.max(0, (clear - 1) / 0.6)),
          };
        }
        const own = calm ? 1 : Math.min(1, Math.max(0, time - index * LATER_MS) / THROW_MS);
        if (tossed) {
          const spin = (1 - own) ** 1.6;
          // One high throw and two small bounces, always over its own place.
          const [hop, high] = own < 0.55 ? [own / 0.55, 2.3] : own < 0.82 ? [(own - 0.55) / 0.27, 0.6] : [(own - 0.82) / 0.18, 0.15];
          const turn = both(about([0.8, 0.5, 0.25], spin * (13 + chance(seed + 3) * 4)), both(about([0, 0, 1], spin * 2.5), rest));
          return { die, at: [home[0], home[1]] as [number, number], up: calm ? 0 : 4 * hop * (1 - hop) * high, turn, shown: 1 };
        }
        // Fast out of the hand, then friction: what is left of the way shrinks to nothing.
        const left = (1 - own) ** 1.9;
        const from = Math.max(spill + place * (index + 1), radius * 6);
        const slant = 0.25 + chance(seed + 3) * 0.3;
        const way: Vec = [Math.cos(slant), Math.sin(slant), 0];
        // Rolling: the top of the die goes where the die goes, once around for every girth of the way.
        const roll = about([-way[1], way[0], 0], (-left * from * 1.5) / radius);
        const twist = about([0, 0, 1], left * (chance(seed + 5) - 0.5) * 5);
        const at: [number, number] = [home[0] - way[0] * from * left, home[1] + way[1] * from * left * 0.8];
        // It comes into sight as it leaves the edge, so that the edge never cuts through it.
        const clear = Math.min(at[0], h - at[1]) / radius;
        return {
          die,
          at,
          up: Math.abs(Math.cos(own ** 0.8 * Math.PI * 3.5)) * (1 - own) ** 1.4 * 1.15,
          turn: both(roll, both(twist, rest)),
          shown: calm ? 1 : Math.min(1, Math.max(0, (clear - 1) / 0.6)),
        };
      });

      const fading = (die: Die) => (die.dropped ? 1 - settled * (contest ? 0.5 : 0.72) : 1);
      // The one that counts is drawn last, over the other.
      if (contest && mode !== 'turning') seen.sort((a, b) => Number(b.die.dropped ?? false) - Number(a.die.dropped ?? false));
      if (mode !== 'turning') for (const { die, at, up, shown } of seen) paintShadow(ctx, at[0], at[1], radius, up, fading(die) * shown);
      for (const { die, at, up, turn, shown } of seen) {
        const counts = !die.dropped && mode !== 'turning';
        const special = dramatic && die.sides === 20 && counts && settled > 0 ? (die.value === 20 ? 'triumph' : die.value === 1 ? 'doom' : null) : null;
        // Advantage lifts its die into the light; Disadvantage lifts its own only to bring it down hard.
        const lift = !contest || !counts ? 0 : contest === 'advantage' ? choice * 0.3 + (settled < 1 ? Math.sin(settled * Math.PI) * 0.4 : 0) : settled < 0.6 ? Math.sin((settled / 0.6) * Math.PI) * 0.9 : 0;
        const shrunk = die.dropped ? 1 - (contest ? choice * 0.34 : settled * 0.14) : 1;
        const look = {
          x: at[0],
          y: at[1] - (up + lift) * radius * 0.5,
          radius: radius * (1 + (up + lift) * 0.16) * shrunk * (contest && counts ? 1 + choice * 0.08 : 1),
          turn,
          sides: die.sides,
          relabel: landingOn(die.sides, die.value),
          alpha: fading(die) * shown,
        };
        const centre = [look.x, look.y] as const;
        if (contest && counts && settled > 0) (contest === 'advantage' ? blessing : curse)(ctx, centre, radius, choice, calm ? 0 : (time - chosen) / 1000);
        if (special === 'triumph') glow(ctx, centre, radius, settled);
        paintDie(ctx, { ...look, finish: FINISHES[tone] });
        const over = mode === 'turning' ? contest && FINISHES[contest === 'advantage' ? 'blessed' : 'cursed'] : !contest ? null : counts ? FINISHES[contest === 'advantage' ? 'blessed' : 'cursed'] : FINISHES.stone;
        if (over) paintDie(ctx, { ...look, finish: over, alpha: look.alpha * (mode === 'turning' ? 1 : choice) });
        // The colour of the great and the terrible washes over the die once it lies still.
        if (special) paintDie(ctx, { ...look, finish: FINISHES[special], alpha: settled });
        if (special === 'triumph' && !calm) sparks(ctx, centre, radius, (time - chosen) / SPARKS_MS);
        if (contest === 'disadvantage' && die.dropped && settled > 0) {
          cracks(ctx, centre, look.radius, Math.min(1, settled * 3));
          if (!calm) shards(ctx, centre, radius, (time - chosen) / SPARKS_MS);
        }
      }
      if (duel && !calm && mode === 'thrown') clash(ctx, [middle, spill + height / 2], radius, (time / THROW_MS - CLASH) / 0.22);
      if (!calm && (mode === 'turning' || time < chosen + (contest ? AURA_MS : SPARKS_MS))) frame = requestAnimationFrame(draw);
    };
    draw(start);
    return () => cancelAnimationFrame(frame);
    // `asked` says all that is in `dice`, which is a new list with every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, mode, radius, spill, tone, dramatic, contest, tossed, width, height, place]);

  return (
    <span className="dice3d" style={{ width, height }} aria-hidden="true">
      <canvas ref={canvas} style={{ inset: -spill, width: width + spill * 2, height: height + spill * 2 }} />
    </span>
  );
}

function glow(ctx: CanvasRenderingContext2D, [x, y]: readonly [number, number], radius: number, strength: number) {
  const light = ctx.createRadialGradient(x, y, radius * 0.6, x, y, radius * 1.7);
  light.addColorStop(0, `rgb(255 205 105 / ${0.6 * strength})`);
  light.addColorStop(1, 'rgb(255 205 105 / 0%)');
  ctx.fillStyle = light;
  ctx.fillRect(x - radius * 1.7, y - radius * 1.7, radius * 3.4, radius * 3.4);
}

function sparks(ctx: CanvasRenderingContext2D, [x, y]: readonly [number, number], radius: number, time: number) {
  if (time <= 0 || time >= 1) return;
  const out = 1 - (1 - time) ** 3;
  ctx.save();
  ctx.fillStyle = '#ffd98a';
  ctx.globalAlpha = 1 - time;
  for (let index = 0; index < 22; index++) {
    const angle = (index / 22) * Math.PI * 2 + chance(index) * 0.3;
    const far = radius * (0.95 + out * (0.55 + chance(index + 50) * 0.9));
    ctx.beginPath();
    ctx.arc(x + Math.cos(angle) * far, y + Math.sin(angle) * far + time * time * radius * 0.3, radius * 0.05 * (1.3 - time), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
