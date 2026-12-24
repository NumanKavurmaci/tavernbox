import type { StepClip } from '../stepClips.ts';
import { sideOf, type Board, type Creature, type Square } from './contract.ts';
import { walked, type Beat } from './replay.ts';
import { groundAt, noise, themeAt } from './scenery/things.ts';
import { neighbours } from './way.ts';

/** What feet can be heard on. */
export type Surface = 'grass' | 'marsh' | 'mud' | 'sand' | 'snow' | 'stone' | 'rubble' | 'wood' | 'boards' | 'cinders' | 'water' | 'depths';

/** Open ground, and what Difficult Terrain is there, as the map draws and names it. */
const SURFACES: Readonly<Record<string, readonly [open: Surface, rough: Surface]>> = {
  grass: ['grass', 'mud'],
  swamp: ['marsh', 'mud'],
  sand: ['sand', 'sand'],
  snow: ['snow', 'snow'],
  stone: ['stone', 'rubble'],
  city: ['stone', 'rubble'],
  wood: ['wood', 'boards'],
  lava: ['cinders', 'cinders'],
  sea: ['wood', 'water'],
  deep: ['depths', 'depths'],
};

/** What a creature on this square hears itself walk on: one slow square under a large one is enough. */
export function surfaceAt(board: Board, { x, y }: Square, side = 1): Surface {
  const squares = Array.from({ length: side * side }, (_, index) => ({ x: x + (index % side), y: y + Math.floor(index / side) }));
  const rough = squares.find((square) => groundAt(board, square.x, square.y) === '~');
  const { x: column, y: row } = rough ?? squares[Math.floor(squares.length / 2)]!;
  return (SURFACES[themeAt(board, column, row)] ?? SURFACES['stone']!)[rough ? 1 : 0];
}

/** Ground that is wet: the first step into it goes deeper, and it takes longer to get out of. */
const PLUNGES: Partial<Record<Surface, StepClip>> = { mud: 'into mud', water: 'into water' };

/** Those that get about in the air, or have nothing to set down. */
const AIRBORNE =
  /elemental$|^animated-flying-sword$|^cloaker$|^darkmantle$|^ghost$|^specter$|^wraith$|^shadow$|^will-o-wisp$|^vampire-mist$|^invisible-stalker$|^djinni$|^efreeti$|^sprite$|^stirge$|bats?$|hawk$|eagle$|owl$|vulture$|ravens?$|wasp$|^pteranodon$/;
const GROUNDED = /^(?:earth|fire|water)-elemental$/;
const ALOFT: ReadonlySet<string> = new Set(['fly', 'levitate', 'gaseous-form', 'dragon-wings', 'ethereal']);

/** Whether a creature sets its feet on the ground when it moves. */
export const treads = ({ ref, effects }: Pick<Creature, 'ref' | 'effects'>): boolean => (!AIRBORNE.test(ref) || GROUNDED.test(ref)) && !effects.some((id) => ALOFT.has(id));

/** How deep and how loud each size steps; `stride` is the squares it covers with one. */
const WEIGHTS: Readonly<Record<string, { pitch: number; loud: number; stride: number }>> = {
  tiny: { pitch: 1.35, loud: 0.45, stride: 1 },
  small: { pitch: 1.15, loud: 0.8, stride: 1 },
  large: { pitch: 0.8, loud: 1.25, stride: 1 },
  huge: { pitch: 0.65, loud: 1.5, stride: 2 },
  gargantuan: { pitch: 0.55, loud: 1.7, stride: 2 },
};
const USUAL = { pitch: 1, loud: 1, stride: 1 };

export interface StepSound {
  /** Which ground is heard, and which of its recordings: two feet after each other are never the same one. */
  clip: StepClip;
  take: number;
  /** Milliseconds after the beat begins. */
  at: number;
  pitch: number;
  loud: number;
}

/** Where and when the feet of whoever moves in this beat come down. */
export function stepSounds({ walk, combat, ms }: Beat): StepSound[] {
  const { board } = combat;
  const who = walk && combat.combatants.find(({ id }) => id === walk.id);
  if (!board || !walk || !who || !treads(who) || walk.path.length === 0) return [];
  const { how, path } = walk;
  const [side, { pitch, loud, stride }] = [sideOf(who), WEIGHTS[who.size ?? ''] ?? USUAL];
  const surface = (square: Square): Surface => (combat.underwater ? 'depths' : surfaceAt(board, square, side));
  const here = walk.from ?? path[0]!;
  // Another way begins with another foot, but it is the same on every screen.
  const first = Math.round(here.x) * 7 + Math.round(here.y) * 13;
  const sound = (on: Surface, plunge: boolean, at: number, foot: number, hard = 1): StepSound => {
    const take = first + foot;
    // Nobody walks like a clock.
    const [early, high, strong] = [noise(take, 1), noise(take, 2), noise(take, 3)].map((one) => one * 2 - 1) as [number, number, number];
    return { clip: (plunge && PLUNGES[on]) || on, take, at: Math.max(0, at + early * 14), pitch: pitch * (1 + high * 0.05), loud: loud * hard * (1 + strong * 0.12) };
  };
  if (how === 'push' || how === 'pull') {
    // It does not walk, but it is heard to end up in something.
    const [on, end] = [surface(here), surface(path.at(-1)!)];
    return on !== end && PLUNGES[end] ? [sound(end, true, ms * 0.85, 0)] : [];
  }
  if (how === 'dismount' || how === 'thrown') {
    const end = path.at(-1)!;
    return [sound(surface({ x: Math.round(end.x), y: Math.round(end.y) }), true, ms * 0.92, 0, 1.4)];
  }
  if (how !== 'walk') return [];
  const whole = walked(path);
  const steps: StepSound[] = [];
  let [last, on, foot] = [here, surface(here), 0];
  path.forEach((square, index) => {
    const [left, landed] = [walked(path.slice(0, index)) / whole, walked(path.slice(0, index + 1)) / whole];
    const leapt = !neighbours(last, square) && (last.x !== square.x || last.y !== square.y);
    const now = surface(square);
    const plunge = now !== on && PLUNGES[now] !== undefined;
    // It is over the edge of the next square halfway there; from a leap it comes down only at the end of it.
    if (plunge || leapt || index % stride === 0) steps.push(sound(now, plunge, (left + (landed - left) * (leapt ? 0.92 : 0.5)) * ms, foot++, leapt ? 1.4 : 1));
    [last, on] = [square, now];
  });
  return steps;
}
