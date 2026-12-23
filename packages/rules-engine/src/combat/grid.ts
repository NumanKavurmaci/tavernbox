import type { Size } from '../content.ts';
import type { Rng } from '../rng.ts';

/**
 * The battle map: a grid of 5-foot squares with ground and height, and the pure
 * geometry the rules ask of it. Nothing here knows about combatants or turns; a
 * creature is a top-left square and a footprint. The board is plain JSON, so it
 * is stored with the encounter and sent to the browser as it is.
 *
 * Distances count a diagonal step as 5 feet, as the 2024 rules do on a grid.
 */

export const CELL_FEET = 5;
/** Difference in height, in feet, from which a ranged attack gains or loses by it. A house rule of this table. */
export const HIGH_GROUND_FEET = 10;

export interface Cell {
  x: number;
  y: number;
}

/** What the picture is made of. The rules do not read it. */
export const BOARD_THEMES = ['grass', 'swamp', 'sand', 'snow', 'stone', 'wood', 'city', 'lava', 'sea', 'deep'] as const;
export type BoardTheme = (typeof BOARD_THEMES)[number];

/** A named part of the map, such as "Kaya terasları". The regions tile the board without overlap. */
export interface Region extends Cell {
  id: string;
  name: string;
  w: number;
  h: number;
  /** What it is made of, where that is not the board's own theme: a room in a tower on a meadow. */
  theme?: BoardTheme;
}

export interface Board {
  width: number;
  height: number;
  theme: BoardTheme;
  /** One string per row, one GROUND letter per square. */
  ground: string[];
  /** One string per row, one digit per square: height in steps of 5 feet. */
  height5: string[];
  regions: Region[];
}

export interface GroundRule {
  /** Difficult Terrain: every foot costs two. */
  slow?: true;
  /** Nobody can walk into it or stand in it. */
  blocks?: true;
  /** Stops sight and effects. */
  opaque?: true;
  /** Low enough to see over: Half Cover for whoever is behind it. */
  low?: true;
  /** Open below: nobody stands in it, and a leap carries over it. */
  gap?: true;
}

export const GROUND = {
  '.': {},
  /** Mud, snow, rubble, shallow water. */
  '~': { slow: true },
  /** Deep water, lava. */
  w: { blocks: true, gap: true },
  /** A chasm. */
  v: { blocks: true, gap: true },
  '#': { blocks: true, opaque: true },
  /** Tree. */
  T: { blocks: true, low: true },
  /** Crates, a fallen log, a table. */
  o: { blocks: true, low: true },
  /** Slope or stairs: the only ground that joins two heights. */
  '/': { slow: true },
} as const satisfies Record<string, GroundRule>;
export type Ground = keyof typeof GROUND;

const FOOTPRINT: Record<Size, number> = { tiny: 1, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 };

/** Squares along one side of the space a creature takes up. */
export const footprint = (size: Size): number => FOOTPRINT[size];

export const inBoard = (board: Board, x: number, y: number): boolean => x >= 0 && y >= 0 && x < board.width && y < board.height;

export const groundAt = (board: Board, x: number, y: number): Ground => (board.ground[y]?.[x] ?? '#') as Ground;

const ruleAt = (board: Board, x: number, y: number): GroundRule => GROUND[groundAt(board, x, y)];

const level = (board: Board, x: number, y: number): number => Number(board.height5[y]?.[x] ?? 0);

/** The squares a creature covers. */
export function cellsOf(at: Cell, side = 1): Cell[] {
  const cells: Cell[] = [];
  for (let y = at.y; y < at.y + side; y++) for (let x = at.x; x < at.x + side; x++) cells.push({ x, y });
  return cells;
}

/** Feet above the lowest ground. A creature on a slope stands as high as its highest square. */
export const elevation = (board: Board, at: Cell, side = 1): number =>
  Math.max(...cellsOf(at, side).map(({ x, y }) => level(board, x, y))) * CELL_FEET;

/** The region a creature stands in, by the middle of its space. */
export function regionAt(board: Board, at: Cell, side = 1): Region {
  const x = at.x + Math.floor((side - 1) / 2);
  const y = at.y + Math.floor((side - 1) / 2);
  const found = board.regions.find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h);
  if (!found) throw new Error(`Square ${x},${y} lies in no region of the board`);
  return found;
}

const gap = (a: number, aSide: number, b: number, bSide: number): number => Math.max(0, b - (a + aSide - 1), a - (b + bSide - 1));

/**
 * Feet between two creatures: 5 when they stand next to each other, corners
 * included. It is the straight line, so what is within a range forms a circle;
 * only walking counts a diagonal step as 5 feet. Height counts when it is the greater part.
 */
export function feetBetween(board: Board, a: Cell, aSide: number, b: Cell, bSide: number): number {
  const across = Math.round(Math.hypot(gap(a.x, aSide, b.x, bSide), gap(a.y, aSide, b.y, bSide))) * CELL_FEET;
  return Math.max(across, Math.abs(elevation(board, a, aSide) - elevation(board, b, bSide)));
}

/** What the height difference does to a ranged attack. */
export function highGround(board: Board, attacker: Cell, attackerSide: number, target: Cell, targetSide: number): 'advantage' | 'disadvantage' | null {
  const above = elevation(board, attacker, attackerSide) - elevation(board, target, targetSide);
  return above >= HIGH_GROUND_FEET ? 'advantage' : above <= -HIGH_GROUND_FEET ? 'disadvantage' : null;
}

/* ----------------------------- movement ----------------------------- */

/**
 * What a creature in a square does to one that moves through it: an ally lets it
 * pass, some others can be squeezed past at double cost, the rest stop it. Nobody
 * ends a move in a taken square.
 */
export type Passage = 'pass' | 'slow' | 'stop';

export interface MoveRules {
  /** The squares other creatures take up. */
  taken?: (x: number, y: number) => Passage | undefined;
  /** Flying: ground and height do not matter, only walls. */
  fly?: boolean;
  /** Difficult Terrain costs nothing extra. */
  sure?: boolean;
  /** Difficult Terrain that a spell laid over the ground. */
  rough?: (x: number, y: number) => boolean;
  /** Feet of chasm or deep water the mover clears in one leap, after so many feet on foot on the way there. */
  leap?: (ran: number) => number;
}

/** Whether a creature fits here: open ground, and no cliff running under it. */
export function canStand(board: Board, at: Cell, side = 1, rules: MoveRules = {}): boolean {
  return fits(board, at, side, rules) && cellsOf(at, side).every(({ x, y }) => rules.taken?.(x, y) === undefined);
}

function fits(board: Board, at: Cell, side: number, rules: MoveRules): boolean {
  if (at.x < 0 || at.y < 0 || at.x + side > board.width || at.y + side > board.height) return false;
  let low = Infinity;
  let high = -Infinity;
  let slope = false;
  for (const { x, y } of cellsOf(at, side)) {
    const rule = ruleAt(board, x, y);
    if (rules.fly ? rule.opaque : rule.blocks) return false;
    const here = level(board, x, y);
    low = Math.min(low, here);
    high = Math.max(high, here);
    slope ||= groundAt(board, x, y) === '/';
  }
  return rules.fly === true || low === high || slope;
}

/** Nobody cuts the corner of a wall. */
const cutsCorner = (board: Board, from: Cell, way: Cell, side: number): boolean =>
  way.x !== 0 && way.y !== 0 && cellsOf(from, side).some(({ x, y }) => ruleAt(board, x + way.x, y).opaque || ruleAt(board, x, y + way.y).opaque);

/** Difficult Terrain under a creature that feels it. */
const slowed = (board: Board, at: Cell, side: number, rules: MoveRules): boolean =>
  !rules.fly && !rules.sure && cellsOf(at, side).some(({ x, y }) => ruleAt(board, x, y).slow || rules.rough?.(x, y) === true);

/** Feet one step costs, or null when it cannot be taken. */
function stepCost(board: Board, from: Cell, to: Cell, side: number, rules: MoveRules): number | null {
  if (!fits(board, to, side, rules)) return null;
  const way = { x: to.x - from.x, y: to.y - from.y };
  if (cutsCorner(board, from, way, side)) return null;
  for (const { x, y } of cellsOf(from, side)) {
    if (!rules.fly && level(board, x, y) !== level(board, x + way.x, y + way.y) && groundAt(board, x, y) !== '/' && groundAt(board, x + way.x, y + way.y) !== '/') return null;
  }
  const passages = cellsOf(to, side).map(({ x, y }) => rules.taken?.(x, y));
  if (passages.includes('stop')) return null;
  return passages.includes('slow') || slowed(board, to, side, rules) ? CELL_FEET * 2 : CELL_FEET;
}

/** In the air over a gap: nothing solid in the way, and no ground under at least one of its squares. */
function overGap(board: Board, at: Cell, side: number, rules: MoveRules): boolean {
  if (at.x < 0 || at.y < 0 || at.x + side > board.width || at.y + side > board.height) return false;
  const under = cellsOf(at, side).map(({ x, y }) => ruleAt(board, x, y));
  return under.some((rule) => rule.gap) && under.every((rule) => rule.gap || !rule.blocks) && cellsOf(at, side).every(({ x, y }) => rules.taken?.(x, y) !== 'stop');
}

/**
 * A leap straight on from the edge of a gap: where it comes down, and the
 * feet of movement it costs, a foot for each foot of the way. Null when there
 * is no gap ahead, when it is wider than `feet`, or when the far side is no
 * free ground at the height the leap began at.
 */
function leapOver(board: Board, from: Cell, way: Cell, side: number, feet: number, rules: MoveRules): { at: Cell; cost: number } | null {
  if (feet <= 0) return null;
  let at = from;
  let squares = 0;
  for (;;) {
    const next = { x: at.x + way.x, y: at.y + way.y };
    if (cutsCorner(board, at, way, side)) return null;
    if (!overGap(board, next, side, rules)) {
      if (squares === 0 || !canStand(board, next, side, rules) || level(board, next.x, next.y) !== level(board, from.x, from.y)) return null;
      return { at: next, cost: (squares + (slowed(board, next, side, rules) ? 2 : 1)) * CELL_FEET };
    }
    at = next;
    // The gap is as wide as the squares a creature hangs over it, less those a big one still has on the near bank.
    if ((++squares - (side - 1)) * CELL_FEET > feet) return null;
  }
}

export interface Step extends Cell {
  /** Feet of movement to get here. */
  cost: number;
  /** The square before this one on the cheapest way. */
  from: Cell;
  /** Someone is in the way: the way may lead through, not end here. */
  through?: true;
  /** Reached in one leap from `from`, over a gap. */
  leap?: true;
}

const STEPS: readonly Cell[] = [
  { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
  { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 },
];

/** Every square within `feet` of movement, nearest first. The start itself is not among them. */
export function reachable(board: Board, start: Cell, side: number, feet: number, rules: MoveRules = {}): Step[] {
  const key = (cell: Cell): number => cell.y * board.width + cell.x;
  const best = new Map<number, Step>([[key(start), { ...start, cost: 0, from: start }]]);
  // Costs are multiples of 5, so a bucket for each cost keeps the order without a heap.
  const buckets: Cell[][] = [[start]];
  const done: Step[] = [];
  for (let bucket = 0; bucket < buckets.length; bucket++) {
    for (const cell of buckets[bucket] ?? []) {
      const here = best.get(key(cell))!;
      if (here.cost !== bucket * CELL_FEET) continue;
      if (bucket > 0) done.push(here);
      for (const way of STEPS) {
        const beside = { x: cell.x + way.x, y: cell.y + way.y };
        const step = stepCost(board, cell, beside, side, rules);
        // Where the ground ends, a creature that can leap looks at the far side.
        const leap = step === null && rules.leap ? leapOver(board, cell, way, side, rules.leap(here.cost), rules) : null;
        if (step === null && !leap) continue;
        const next = leap?.at ?? beside;
        const cost = here.cost + (leap?.cost ?? step!);
        if (cost > feet || cost >= (best.get(key(next))?.cost ?? Infinity)) continue;
        const through = cellsOf(next, side).some((c) => rules.taken?.(c.x, c.y) !== undefined);
        best.set(key(next), { ...next, cost, from: { x: cell.x, y: cell.y }, ...(through ? { through: true as const } : {}), ...(leap ? { leap: true as const } : {}) });
        (buckets[cost / CELL_FEET] ??= []).push(next);
      }
    }
  }
  return done;
}

/** The way to a square out of what `reachable` returned, start left out; null when it cannot be reached or stood on. */
export function pathTo(steps: readonly Step[], goal: Cell): Step[] | null {
  const byCell = new Map(steps.map((step) => [`${step.x},${step.y}`, step]));
  const last = byCell.get(`${goal.x},${goal.y}`);
  if (!last || last.through) return null;
  const path: Step[] = [];
  for (let step: Step | undefined = last; step; step = byCell.get(`${step.from.x},${step.from.y}`)) path.unshift(step);
  return path;
}

export interface Slide {
  /** Where the creature ends up: `start` when nothing gave way. */
  at: Cell;
  /** Feet it fell off an edge at the end, 0 for none. A fall ends the slide. */
  fell: number;
}

/** The direction straight away from one creature to another, for `slide`; turn the signs around to pull. */
export const awayFrom = (from: Cell, fromSide: number, to: Cell, toSide: number): Point => ({
  x: to.x + toSide / 2 - (from.x + fromSide / 2),
  y: to.y + toSide / 2 - (from.y + fromSide / 2),
});

/**
 * Forced movement in a straight line. It stops in front of walls, trees, water,
 * rising ground and other creatures, and goes over the edge of a terrace.
 */
export function slide(board: Board, start: Cell, side: number, direction: Point, feet: number, rules: MoveRules = {}): Slide {
  const longest = Math.max(Math.abs(direction.x), Math.abs(direction.y));
  let at: Cell = { x: start.x, y: start.y };
  if (longest === 0) return { at, fell: 0 };
  let before = at;
  for (let step = 1; step <= Math.floor(feet / CELL_FEET); step++) {
    const next = { x: start.x + Math.round((direction.x / longest) * step), y: start.y + Math.round((direction.y / longest) * step) };
    const dx = next.x - before.x;
    const dy = next.y - before.y;
    const cut = dx !== 0 && dy !== 0 && cellsOf(before, side).some(({ x, y }) => ruleAt(board, x + dx, y).opaque || ruleAt(board, x, y + dy).opaque);
    const shut = cellsOf(next, side).some(({ x, y }) => {
      const rule = ruleAt(board, x, y);
      return !inBoard(board, x, y) || (rules.fly ? rule.opaque : rule.blocks) || rules.taken?.(x, y) !== undefined;
    });
    if (cut || shut) break;
    before = next;
    // A big creature hangs over the edge for a square or two; it falls once all of it is past.
    if (!fits(board, next, side, rules)) continue;
    const drop = elevation(board, at, side) - elevation(board, next, side);
    const onSlope = [at, next].some((cell) => cellsOf(cell, side).some(({ x, y }) => groundAt(board, x, y) === '/'));
    if (!rules.fly && !onSlope && drop < 0) break;
    at = next;
    if (!rules.fly && !onSlope && drop > 0) return { at, fell: drop };
  }
  return { at, fell: 0 };
}

/** The nearest square to `near` where a creature can stand. Ties go to the first in reading order. */
export function freeSpot(board: Board, near: Cell, side = 1, rules: MoveRules = {}): Cell | null {
  let found: Cell | null = null;
  let closest = Infinity;
  for (let y = 0; y <= board.height - side; y++) {
    for (let x = 0; x <= board.width - side; x++) {
      const away = (x - near.x) ** 2 + (y - near.y) ** 2;
      if (away < closest && canStand(board, { x, y }, side, rules)) {
        closest = away;
        found = { x, y };
      }
    }
  }
  return found;
}

/**
 * Starting squares for a group in one region: the first ones in front, the rest
 * in ranks behind them. `facing` is 1 for a group that looks right.
 */
export function formation(board: Board, regionId: string, sides: readonly number[], facing: 1 | -1, taken: (x: number, y: number) => boolean = () => false): Cell[] {
  const region = board.regions.find((r) => r.id === regionId);
  if (!region) throw new Error(`The board has no region "${regionId}"`);
  const placed = new Set<string>();
  const rules: MoveRules = { taken: (x, y) => (placed.has(`${x},${y}`) || taken(x, y) ? 'stop' : undefined) };
  const middle = region.y + Math.floor(region.h / 2);
  const front = facing === 1 ? region.x + region.w - 2 : region.x + 1;
  return sides.map((side, index) => {
    const rank = Math.floor(index / 3);
    const file = [0, -2, 2][index % 3]!;
    const near = { x: front - facing * rank * 2 - (facing === 1 ? side - 1 : 0), y: middle + file * Math.max(1, side - 1) - Math.floor(side / 2) };
    const spot = freeSpot(board, near, side, rules);
    if (!spot) throw new Error('The board has no room left');
    for (const { x, y } of cellsOf(spot, side)) placed.add(`${x},${y}`);
    return spot;
  });
}

/* --------------------------- sight and cover --------------------------- */

/** Wide enough for rounding errors only: a wider one lets a line slip between two walls side by side. */
const GRAZE = 1e-6;

/** Whether the segment runs through the inside of a square; grazing an edge or a corner does not count. */
function crosses(ax: number, ay: number, bx: number, by: number, cell: Cell): boolean {
  let near = 0;
  let far = 1;
  for (const [start, end, low] of [[ax, bx, cell.x], [ay, by, cell.y]] as const) {
    const min = low + GRAZE;
    const max = low + 1 - GRAZE;
    const delta = end - start;
    if (delta === 0) {
      if (start <= min || start >= max) return false;
      continue;
    }
    const one = (min - start) / delta;
    const two = (max - start) / delta;
    near = Math.max(near, Math.min(one, two));
    far = Math.min(far, Math.max(one, two));
  }
  return near < far;
}

/** Squares between two points that stop sight: walls, and ground that rises 10 feet above both ends. */
function sightBlocked(board: Board, ax: number, ay: number, bx: number, by: number, top: number): boolean {
  for (let y = Math.max(0, Math.floor(Math.min(ay, by))); y <= Math.min(board.height - 1, Math.floor(Math.max(ay, by))); y++) {
    for (let x = Math.max(0, Math.floor(Math.min(ax, bx))); x <= Math.min(board.width - 1, Math.floor(Math.max(ax, bx))); x++) {
      if ((ruleAt(board, x, y).opaque || level(board, x, y) * CELL_FEET >= top + HIGH_GROUND_FEET) && crosses(ax, ay, bx, by, { x, y })) return true;
    }
  }
  return false;
}

/** The corners of a creature's space, a hair inside it so that a line along a wall counts as blocked. */
const corners = (at: Cell, side: number): Cell[] => {
  const [near, far] = [0.05, side - 0.05];
  return [[near, near], [far, near], [near, far], [far, far]].map(([x, y]) => ({ x: at.x + x!, y: at.y + y! }));
};

export const COVERS = ['none', 'half', 'three-quarters', 'total'] as const;
export type Cover = (typeof COVERS)[number];
/** What cover adds to AC and Dexterity saving throws. Total Cover cannot be targeted at all. */
export const COVER_BONUS: Record<Cover, number> = { none: 0, half: 2, 'three-quarters': 5, total: 0 };

/**
 * The cover a target has: lines run from the attacker's best corner to the
 * corners of the target's space. Low things and other creatures never give more
 * than Half Cover, and a low thing right in front of the attacker gives none:
 * it leans over it.
 */
export function coverBetween(board: Board, attacker: Cell, attackerSide: number, target: Cell, targetSide: number, creatures: readonly Cell[] = []): Cover {
  const top = Math.max(elevation(board, attacker, attackerSide), elevation(board, target, targetSide));
  const bodies: Cell[] = [...creatures];
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      if (!ruleAt(board, x, y).low) continue;
      if (Math.max(gap(attacker.x, attackerSide, x, 1), gap(attacker.y, attackerSide, y, 1)) <= 1) continue;
      // From high ground one looks over whatever the target is not crouching behind.
      const behind = Math.max(gap(target.x, targetSide, x, 1), gap(target.y, targetSide, y, 1)) <= 1;
      if (level(board, x, y) * CELL_FEET < top && !behind) continue;
      bodies.push({ x, y });
    }
  }
  let best = COVERS.length - 1;
  for (const from of corners(attacker, attackerSide)) {
    let walls = 0;
    let soft = 0;
    for (const to of corners(target, targetSide)) {
      if (sightBlocked(board, from.x, from.y, to.x, to.y, top)) walls++;
      else if (bodies.some((cell) => crosses(from.x, from.y, to.x, to.y, cell))) soft++;
    }
    best = Math.min(best, walls === 4 ? 3 : walls === 3 ? 2 : walls + soft > 0 ? 1 : 0);
  }
  return COVERS[best]!;
}

/* ------------------------------- areas ------------------------------- */

/** A point on the map in squares, corners at whole numbers: 3.5, 2.5 is the middle of the square 3, 2. */
export type Point = Cell;

export const middleOf = (at: Cell, side = 1): Point => ({ x: at.x + side / 2, y: at.y + side / 2 });

const SAMPLES = [0.125, 0.375, 0.625, 0.875];

/** Squares an area covers about half of, that its origin has a clear line to. */
function covered(board: Board, origin: Point, inside: (x: number, y: number) => boolean): Cell[] {
  const cells: Cell[] = [];
  const base = inBoard(board, Math.floor(origin.x), Math.floor(origin.y)) ? level(board, Math.floor(origin.x), Math.floor(origin.y)) * CELL_FEET : 0;
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      if (ruleAt(board, x, y).opaque) continue;
      let hits = 0;
      for (const dy of SAMPLES) for (const dx of SAMPLES) if (inside(x + dx, y + dy)) hits++;
      if (hits < 7) continue;
      const top = Math.max(base, level(board, x, y) * CELL_FEET);
      if (!sightBlocked(board, origin.x, origin.y, x + 0.5, y + 0.5, top)) cells.push({ x, y });
    }
  }
  return cells;
}

/** A Sphere or Cylinder around a point: Fireball. Put the centre on a corner of the grid. */
export function sphere(board: Board, centre: Point, radiusFeet: number): Cell[] {
  const radius = radiusFeet / CELL_FEET;
  return covered(board, centre, (x, y) => Math.hypot(x - centre.x, y - centre.y) <= radius);
}

/** Unit vector from the middle of a creature's space toward a point, and where that line leaves the space. */
export function aim(from: Cell, side: number, toward: Point): { ux: number; uy: number; edge: Point } {
  const middle = middleOf(from, side);
  const dx = toward.x - middle.x;
  const dy = toward.y - middle.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) throw new Error('An area needs a direction away from its caster');
  const out = side / 2 / Math.max(Math.abs(dx), Math.abs(dy));
  return { ux: dx / length, uy: dy / length, edge: { x: middle.x + dx * out, y: middle.y + dy * out } };
}

/** A Cone from the edge of the caster's space: as wide at any point as it is far from its origin. */
export function cone(board: Board, from: Cell, side: number, toward: Point, feet: number): Cell[] {
  const { ux, uy, edge } = aim(from, side, toward);
  const own = new Set(cellsOf(from, side).map(({ x, y }) => `${x},${y}`));
  return covered(board, edge, (x, y) => {
    const along = (x - edge.x) * ux + (y - edge.y) * uy;
    const aside = Math.abs((y - edge.y) * ux - (x - edge.x) * uy);
    return along >= 0 && along <= feet / CELL_FEET && aside <= along / 2 + 0.01;
  }).filter(({ x, y }) => !own.has(`${x},${y}`));
}

/** A Line from the edge of the caster's space: Lightning Bolt is 100 by 5 feet. */
export function line(board: Board, from: Cell, side: number, toward: Point, feet: number, widthFeet = 5): Cell[] {
  const { ux, uy, edge } = aim(from, side, toward);
  const own = new Set(cellsOf(from, side).map(({ x, y }) => `${x},${y}`));
  return covered(board, edge, (x, y) => {
    const along = (x - edge.x) * ux + (y - edge.y) * uy;
    const aside = Math.abs((y - edge.y) * ux - (x - edge.x) * uy);
    return along >= 0 && along <= feet / CELL_FEET && aside <= widthFeet / CELL_FEET / 2;
  }).filter(({ x, y }) => !own.has(`${x},${y}`));
}

/** A Cube by its top-left square: Web, Grease. */
export function cube(board: Board, at: Cell, feet: number): Cell[] {
  const side = Math.max(1, Math.round(feet / CELL_FEET));
  return covered(board, middleOf(at, side), (x, y) => x > at.x && x < at.x + side && y > at.y && y < at.y + side);
}

/** An Emanation: every square within `feet` of the creature, its own left out. */
export function emanation(board: Board, from: Cell, side: number, feet: number): Cell[] {
  const reach = feet / CELL_FEET;
  return covered(board, middleOf(from, side), (x, y) => {
    const away = Math.round(Math.hypot(gap(from.x, side, x - 0.5, 1), gap(from.y, side, y - 0.5, 1)));
    return away > 0 && away <= reach;
  });
}

/** Whether any square of a creature lies in an area. */
export const isIn = (area: readonly Cell[], at: Cell, side = 1): boolean =>
  area.some(({ x, y }) => x >= at.x && y >= at.y && x < at.x + side && y < at.y + side);

/* ---------------------------- making a board ---------------------------- */

/**
 * hall: walls along both long sides. bridge: nothing but a way across water, or
 * across a chasm where the zone has one. pillars: more of them than a stone floor has.
 */
export const REGION_TRAITS = ['high', 'slow', 'water', 'chasm', 'trees', 'clutter', 'hall', 'bridge', 'pillars'] as const;
export type RegionTrait = (typeof REGION_TRAITS)[number];

export interface BoardZone {
  id: string;
  name: string;
  /** What the ground is like. Read off the name when left out. */
  traits?: readonly RegionTrait[];
  /** What it is made of. Worked out from the name and the map's theme when left out. */
  floor?: BoardTheme;
}

/**
 * Word beginnings in the scenarios' zone names, Turkish and English, that say what
 * a place is like. An encounter that needs something else names its traits itself.
 */
const NAME_HINTS: Partial<Record<RegionTrait, readonly string[]>> = {
  high: [
    'teras', 'çatı', 'sahanlı', 'üst', 'tepe', 'yamaç', 'yamac', 'kaya', 'kaide', 'dam', 'damı', 'taht', 'merdiven', 'basamak', 'sur', 'rampa',
    'terrace', 'roof', 'landing', 'upper', 'hill', 'slope', 'rock', 'pedestal', 'throne', 'stairs', 'staircase', 'stair', 'steps', 'step', 'walls', 'ramp',
  ],
  slow: [
    'çamur', 'batak', 'kar', 'karlı', 'çığ', 'saz', 'mantar', 'yosun', 'moloz', 'ağ', 'iplik', 'kök', 'halı', 'sığ', 'kalabalı',
    'mud', 'snow', 'avalanche', 'reed', 'mushroom', 'kelp', 'moss', 'rubble', 'web', 'nets', 'threads', 'root', 'shallow', 'crowd', 'carpet',
  ],
  water: [
    'su', 'sular', 'suyun', 'göl', 'gölü', 'gölün', 'gölünün', 'deniz', 'dere', 'kıyı', 'kıyısı', 'rıhtım', 'iskele', 'lav', 'sarnıc', 'tekne', 'kayık', 'sandal', 'sandalı',
    'water', 'sea', 'lake', 'shore', 'stream', 'pier', 'quay', 'lava', 'cistern', 'boat',
  ],
  chasm: ['uçurum', 'yarığ', 'çukur', 'cliff', 'drop', 'crack', 'pit', 'chasm'],
  trees: [
    'ağaç', 'koru', 'orman', 'dal', 'dallar', 'dalları', 'fidan', 'meşe', 'söğüd', 'söğüt', 'zeytin', 'çalı', 'bahçe', 'patika', 'çayır', 'tarla',
    'tree', 'grove', 'forest', 'branches', 'sapling', 'oak', 'willow', 'olive', 'bush', 'garden', 'path', 'track', 'meadow', 'field', 'schoolyard',
  ],
  clutter: [
    'sandık', 'fıçı', 'raf', 'sıra', 'masa', 'siper', 'sütun', 'araba', 'duvar', 'ağıl', 'lahit', 'heykel', 'kütü', 'örs', 'kasa', 'kasalar', 'kasası', 'kasanın', 'sofra', 'çit', 'çiti', 'beşik', 'vana', 'terazi', 'tezgâh', 'çadır', 'depo', 'kalıp', 'ambar', 'körük', 'sandalye', 'mobilya', 'yuva',
    'chest', 'crate', 'barrel', 'shelves', 'rack', 'rows', 'table', 'desk', 'pillar', 'column', 'cart', 'handcart', 'wall', 'folds', 'coffin', 'statue', 'stump', 'anvil', 'vault', 'loom', 'workbench', 'tents', 'store', 'storeroom', 'hold', 'mold', 'bellows', 'chairs', 'furniture', 'nest', 'trench', 'strongroom', 'treasury',
  ],
};
/** Short stems that begin unrelated words, matched whole: "su" is water, "surat" is not. */
const WHOLE_WORDS: ReadonlySet<string> = new Set(['su', 'kar', 'ağ', 'sur', 'dam', 'lav', 'dal', 'dallar', 'dalları', 'üst', 'kasa', 'çit', 'çiti', 'sandal', 'sandalı', 'sea', 'pit', 'web', 'step', 'wall', 'hold', 'root', 'drop']);

/** The foot of a stair is not up on it. */
const FOOT_WORDS: ReadonlySet<string> = new Set(['dibi', 'eteği', 'altı', 'altındaki', 'önü', 'ağzı', 'foot', 'bottom', 'under', 'below', 'beneath']);

const wordsOf = (name: string): string[] => name.toLocaleLowerCase('tr').split(/[^\p{L}]+/u).filter(Boolean);
const says = (words: readonly string[], hints: readonly string[]): boolean =>
  hints.some((hint) => words.some((word) => (WHOLE_WORDS.has(hint) ? word === hint : word.startsWith(hint))));

export function traitsOfName(name: string): RegionTrait[] {
  const words = wordsOf(name);
  const foot = words.some((word) => FOOT_WORDS.has(word));
  return REGION_TRAITS.filter((trait) => says(words, NAME_HINTS[trait] ?? []) && !(trait === 'high' && foot));
}

/** Words for places that have a floor of their own, wherever they stand: the lamp room of a lighthouse, a deck, a beach. */
const FLOOR_HINTS: ReadonlyArray<readonly [BoardTheme, readonly string[]]> = [
  ['wood', ['güverte', 'kamara', 'ambar', 'tekne', 'kayık', 'iskele', 'rıhtım', 'kulübe', 'deck', 'cabin', 'boat', 'pier', 'quay']],
  ['stone', ['oda', 'katı', 'merdiven', 'sahanlı', 'basamak', 'basamaklar', 'kemer', 'salon', 'mahzen', 'kubbe', 'room', 'stair', 'landing', 'hall', 'cellar']],
  ['sand', ['kumsal', 'çakıl', 'kıyı', 'beach', 'shingle', 'shore']],
];
const OPEN_COUNTRY: ReadonlySet<BoardTheme> = new Set(['grass', 'swamp', 'sand', 'snow']);

/** The floor of one zone, when it differs from the rest of the map. */
function floorOf(zone: BoardZone, theme: BoardTheme, traits: ReadonlySet<RegionTrait>): BoardTheme | undefined {
  const words = wordsOf(zone.name);
  // Trees do not grow on planks or flagstones.
  if (traits.has('trees') && !OPEN_COUNTRY.has(theme)) return 'grass';
  if (!OPEN_COUNTRY.has(theme) || words.some((word) => FOOT_WORDS.has(word))) return undefined;
  const floor = FLOOR_HINTS.find(([, hints]) => says(words, hints))?.[0];
  return floor === theme ? undefined : floor;
}

const REGION_WIDTH = 7;
const BOARD_HEIGHT = 13;
/** The width of a slope: 4 squares, so that even a Gargantuan creature gets up. */
const SLOPE_ROWS = 4;
/** The rows a bridge covers: enough for the widest creature. */
const BRIDGE_ROWS = [4, 8] as const;
const WALL_ROWS = 2;

/** What the ground is made of where a scenario's scene plays; open country when the scene is not listed. */
const SCENE_THEMES: Readonly<Record<string, BoardTheme>> = {
  'coastal-village': 'sand', shipwreck: 'sand', 'storm-coast': 'sand', underwater: 'deep', 'open-sea': 'sea', 'swamp-hut': 'swamp',
  'cliff-path': 'stone', 'sea-cave': 'stone', 'sunken-ruin': 'stone', 'mountain-gate': 'stone', 'ruined-tower': 'stone', 'forge-hall': 'stone',
  tunnel: 'stone', vault: 'stone', 'dwarf-hall': 'stone', cellar: 'stone', crypt: 'stone', 'drowned-city': 'stone', abyss: 'stone',
  'mountain-pass': 'snow', 'ice-cave': 'snow', 'lava-cavern': 'lava',
  'village-square': 'city', 'city-square': 'city', 'sky-castle': 'city', 'mountain-inn': 'wood', mansion: 'wood', archive: 'wood',
};

export const themeOfScene = (scene: string | null | undefined): BoardTheme => SCENE_THEMES[scene ?? ''] ?? 'grass';

export interface BoardPlan {
  /** In a row, the party's end first. */
  zones: readonly BoardZone[];
  theme?: BoardTheme;
}

/**
 * Lays out a map for a list of zones, side by side. The same plan and the same
 * dice give the same map. Whatever is put on it, every square a creature fits
 * in stays within reach of every other, so nobody is ever locked in.
 */
export function makeBoard(plan: BoardPlan, rng: Rng): Board {
  if (plan.zones.length === 0) throw new Error('A board needs at least one zone');
  const theme = plan.theme ?? 'grass';
  const regionWidth = plan.zones.length === 1 ? REGION_WIDTH * 2 : REGION_WIDTH;
  const width = regionWidth * plan.zones.length;
  const height = BOARD_HEIGHT;
  const ground: Ground[][] = Array.from({ length: height }, () => Array.from({ length: width }, () => '.' as Ground));
  const heights: number[][] = Array.from({ length: height }, () => Array.from({ length: width }, () => 0));
  const traits = plan.zones.map((zone) => new Set(zone.traits ?? traitsOfName(zone.name)));
  const regions = plan.zones.map((zone, index): Region => {
    const floor = zone.floor ?? floorOf(zone, theme, traits[index]!);
    return { id: zone.id, name: zone.name, x: index * regionWidth, y: 0, w: regionWidth, h: height, ...(floor && floor !== theme ? { theme: floor } : {}) };
  });
  const snapshot = (): Board => ({ width, height, theme, regions, ground: ground.map((row) => row.join('')), height5: heights.map((row) => row.join('')) });
  const pick = (from: number, to: number): number => (to <= from ? from : from + rng.die(to - from + 1) - 1);

  // High ground first: a terrace as wide as its zone, with a slope toward each lower neighbour.
  regions.forEach((region, index) => {
    if (!traits[index]!.has('high')) return;
    const joins = (other: number): boolean => traits[other]?.has('high') ?? false;
    const left = region.x + (index === 0 || joins(index - 1) ? 0 : 1);
    const right = region.x + region.w - (index === regions.length - 1 || joins(index + 1) ? 1 : 2);
    for (let y = 0; y < height; y++) for (let x = left; x <= right; x++) heights[y]![x] = 2;
    const crossed = [index - 1, index, index + 1].some((other) => traits[other]?.has('bridge'));
    const top = crossed ? BRIDGE_ROWS[0] : pick(2, height - SLOPE_ROWS - 2);
    for (const [other, x] of [[index - 1, left - 1], [index + 1, right + 1]] as const) {
      if (!regions[other] || joins(other)) continue;
      for (let y = top; y < top + SLOPE_ROWS; y++) {
        ground[y]![x] = '/';
        heights[y]![x] = 1;
      }
    }
    // A single high zone still needs a way up from somewhere.
    if (regions.length === 1) {
      for (let y = 0; y < height; y++) for (let x = left; x < left + 5; x++) heights[y]![x] = 0;
      for (let y = top; y < top + SLOPE_ROWS; y++) {
        ground[y]![left + 5] = '/';
        heights[y]![left + 5] = 1;
      }
    }
  });

  regions.forEach((region, index) => {
    const has = traits[index]!;
    for (let x = region.x; x < region.x + region.w; x++) {
      for (let y = 0; y < height; y++) {
        if (ground[y]![x] === '/') continue;
        if (has.has('hall') && (y < WALL_ROWS || y >= height - WALL_ROWS)) ground[y]![x] = '#';
        else if (has.has('bridge') && (y < BRIDGE_ROWS[0] || y > BRIDGE_ROWS[1])) ground[y]![x] = has.has('chasm') ? 'v' : 'w';
      }
    }
  });

  /** The smallest and the widest creature can still walk from any square they fit in to any other, and fit in every zone. */
  const open = (): boolean => {
    const board = snapshot();
    return [1, 4].every((side) => {
      const spots = cellsOf({ x: 0, y: 0 }, width).filter((cell) => canStand(board, cell, side));
      if (!regions.every((region) => spots.some((spot) => regionAt(board, spot, side) === region))) return false;
      return reachable(board, spots[0]!, side, 10_000).length === spots.length - 1;
    });
  };

  /** Puts something on level, empty ground, and takes it back when it closes the way. */
  const put = (cells: readonly Cell[], letter: Ground): boolean => {
    const first = cells[0]!;
    const flat = cells.every(({ x, y }) => ground[y]?.[x] === '.' && heights[y]![x] === heights[first.y]![first.x]);
    if (!flat) return false;
    for (const { x, y } of cells) ground[y]![x] = letter;
    if (!GROUND[letter as 'w'].blocks || open()) return true;
    for (const { x, y } of cells) ground[y]![x] = '.';
    return false;
  };
  const touches = ({ x, y }: Cell): boolean => STEPS.some((step) => {
    const letter = ground[y + step.y]?.[x + step.x];
    return letter === 'o' || letter === 'T' || letter === '#' || letter === '/';
  });

  const within = (region: Region, cell: Cell): boolean => cell.x >= region.x && cell.x < region.x + region.w && cell.y >= 0 && cell.y < height;
  /** A round patch, its rim roughened. */
  const patch = (region: Region, centre: Cell, rx: number, ry: number): Cell[] => {
    const cells: Cell[] = [];
    for (let y = centre.y - ry; y <= centre.y + ry; y++) {
      for (let x = centre.x - rx; x <= centre.x + rx; x++) {
        const away = ((x - centre.x) / (rx + 0.5)) ** 2 + ((y - centre.y) / (ry + 0.5)) ** 2;
        if (within(region, { x, y }) && (away < 0.6 || (away < 1 && rng.die(3) > 1))) cells.push({ x, y });
      }
    }
    return cells;
  };

  // Water and chasms come first: they take the most room, and a crate must not keep them out.
  regions.forEach((region, index) => {
    const has = traits[index]!;
    if (!has.has('bridge') && (has.has('water') || has.has('chasm') || theme === 'lava' || theme === 'sea')) {
      const letter = has.has('chasm') ? 'v' : 'w';
      const inset = has.has('hall') ? WALL_ROWS : 0;
      const edge = rng.die(2) === 1 ? inset : height - 1 - inset;
      for (let tries = 0; tries < 12; tries++) {
        const pool = patch(region, { x: region.x + pick(2, region.w - 3), y: edge }, 3, 3).filter(({ x, y }) => ground[y]![x] === '.' && heights[y]![x] === 0);
        if (pool.length > 0 && put(pool, letter)) break;
      }
    }
  });

  regions.forEach((region, index) => {
    const has = traits[index]!;
    const inside = (cell: Cell): boolean => within(region, cell);
    const floor = region.theme ?? theme;
    if (has.has('slow') || floor === 'swamp') {
      const mud = patch(region, { x: region.x + pick(2, region.w - 3), y: pick(4, height - 5) }, 2, 3);
      for (const cell of mud) put([cell], '~');
    }
    const scatter = (count: number, letter: Ground, longest: number): void => {
      for (let tries = 0, left = count; left > 0 && tries < count * 6; tries++) {
        const length = pick(1, longest);
        const upright = rng.die(2) === 1;
        const at = { x: region.x + pick(0, region.w - 1), y: pick(0, height - 1) };
        const cells = Array.from({ length }, (_, step) => ({ x: at.x + (upright ? 0 : step), y: at.y + (upright ? step : 0) }));
        if (cells.every(inside) && !cells.some(touches) && put(cells, letter)) left--;
      }
    };
    const wild = floor === 'grass' || floor === 'swamp' || floor === 'snow' || floor === 'deep';
    if (has.has('trees') || wild) scatter(has.has('trees') ? 5 : 2, 'T', 1);
    scatter(has.has('clutter') ? 4 : 1, 'o', 3);
    if (has.has('pillars')) scatter(6, '#', 1);
    else if (floor === 'stone' || floor === 'lava') scatter(2, '#', 1);
  });
  return snapshot();
}
