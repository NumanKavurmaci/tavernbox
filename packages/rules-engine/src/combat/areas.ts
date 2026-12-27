/**
 * Area shapes as they are aimed on the battle map: which squares a Sphere, a
 * Cube, a Cone, a Line or an Emanation covers. Geometry only, built on grid.ts
 * and without the encounter, so that the screen draws the very squares the
 * rules will use before the player confirms.
 */
import { CELL_FEET, COVERS, GROUND, canStand, cone, coverBetween, cube, emanation, feetBetween, groundAt, inBoard, isIn, line, middleOf, sphere, type Board, type Cell, type Cover, type Point } from './grid.ts';
import type { AreaShape } from '../content.ts';
import { RuleError, type Aim } from './types.ts';

/** The squares that touch a point: one for a point inside a square, up to four for a corner of the grid. Walls are left out. */
function cellsAt(board: Board, point: Point): Cell[] {
  const around = (n: number): number[] => (Number.isInteger(n) ? [n - 1, n] : [Math.floor(n)]);
  return around(point.y)
    .flatMap((y) => around(point.x).map((x) => ({ x, y })))
    .filter(({ x, y }) => inBoard(board, x, y) && !('opaque' in GROUND[groundAt(board, x, y)]));
}

/** Squares along one side of a Cube of this size. */
export const cubeSide = (shape: AreaShape): number => Math.max(1, Math.round(shape.feet / CELL_FEET));

/** The top-left square of a Cube that starts from a creature and lies in the direction of a point: against one of its sides, or off one of its corners. */
function cubeBeside(from: Cell, side: number, shape: AreaShape, toward: Point): Cell {
  const size = cubeSide(shape);
  const middle = middleOf(from, side);
  const [dx, dy] = [toward.x - middle.x, toward.y - middle.y];
  // Eight directions: an axis wins unless the point lies near the diagonal.
  const along = (own: number, other: number): number => (Math.abs(own) * 2 < Math.abs(other) ? 0 : Math.sign(own));
  const place = (start: number, way: number): number => (way > 0 ? start + side : way < 0 ? start - size : start + Math.floor(side / 2) - Math.floor(size / 2));
  return { x: place(from.x, along(dx, dy)), y: place(from.y, along(dy, dx)) };
}

/** How an area of this shape is aimed: with a point (`at`), a direction (`toward`), both, or nothing. */
export function aimOf(shape: AreaShape): { at: boolean; toward: boolean } {
  if (shape.kind === 'emanation') return { at: false, toward: false };
  if (shape.kind === 'cone' || shape.own) return { at: false, toward: true };
  return { at: true, toward: shape.kind === 'line' };
}

/**
 * The squares an area covers as it is aimed by a creature that stands at
 * `from` and is `side` squares wide; walls stop it. Throws when the aim does
 * not fit the shape (see `Aim`).
 */
export function shapeCells(board: Board, from: Cell, side: number, shape: AreaShape, aim: Aim): Cell[] {
  const need = (point: Point | undefined, what: string): Point => {
    if (!point) throw new RuleError('no-aim', `A ${shape.kind} is aimed with ${what}`);
    return point;
  };
  const awayFrom = (origin: Cell, originSide: number): Point => {
    const toward = need(aim.toward, 'a point to run toward ("toward")');
    const middle = middleOf(origin, originSide);
    if (toward.x === middle.x && toward.y === middle.y) throw new RuleError('no-aim', 'An area runs toward a point away from where it starts');
    return toward;
  };
  switch (shape.kind) {
    case 'emanation':
      return emanation(board, from, side, shape.feet);
    case 'cone':
      return cone(board, from, side, awayFrom(from, side), shape.feet);
    case 'line': {
      if (shape.own) return line(board, from, side, awayFrom(from, side), shape.feet, shape.width);
      // A wall: it starts on a square and runs on from there.
      const start = squareOf(need(aim.at, 'the square it starts on ("at") and a point to run toward ("toward")'));
      return [start, ...line(board, start, 1, awayFrom(start, 1), shape.feet - CELL_FEET, shape.width)].filter(({ x, y }) => inBoard(board, x, y));
    }
    case 'cube':
      return cube(board, shape.own ? cubeBeside(from, side, shape, awayFrom(from, side)) : squareOf(need(aim.at, 'its top-left square ("at")')), shape.feet);
    case 'sphere':
      return sphere(board, need(aim.at, 'its centre ("at")'), shape.feet);
  }
}

/** The square a point lies in. */
export const squareOf = ({ x, y }: Point): Cell => ({ x: Math.floor(x), y: Math.floor(y) });

/** The point an area set down at a distance starts from: the centre of a Sphere or a Cube, the first square of a wall. Undefined for one that starts from its creature. */
export function shapeOrigin(shape: AreaShape, aim: Aim): Point | undefined {
  const how = aimOf(shape);
  if (!how.at || !aim.at) return undefined;
  if (shape.kind === 'cube') return middleOf(squareOf(aim.at), cubeSide(shape));
  return shape.kind === 'line' ? middleOf(squareOf(aim.at)) : aim.at;
}

/** Feet from a creature to a point on the map; Infinity for a point further than `most`, and for one it has no clear path to. */
export function feetToPoint(board: Board, from: Cell, side: number, point: Point, most = Infinity): number {
  const near = cellsAt(board, point)
    .map((cell) => ({ cell, feet: feetBetween(board, from, side, cell, 1) }))
    .filter(({ feet }) => feet <= most)
    .sort((a, b) => a.feet - b.feet);
  return near.find(({ cell }) => coverBetween(board, from, side, cell, 1) !== 'total')?.feet ?? Infinity;
}

/** The cover a creature has from the point an area starts from: walls and low things, the least from any square that touches the point. */
export function coverFromPoint(board: Board, point: Point, target: Cell, targetSide: number): Cover {
  const covers = cellsAt(board, point).map((cell) => (isIn([cell], target, targetSide) ? 0 : COVERS.indexOf(coverBetween(board, cell, 1, target, targetSide))));
  return COVERS[Math.min(COVERS.length - 1, ...covers)]!;
}

/** A teleport: how far it takes a creature, and whether it has to see where it lands. */
export interface Leap {
  feet: number;
  sight: boolean;
  /** The square the distance is measured from when that is not where the creature stands: an illusion that is moved. */
  from?: Cell;
  /** The creature is thrown there, by no magic: an Antimagic Field does not stop it. */
  thrown?: true;
  /** It ends in Dim Light or Darkness: `only` holds the squares that qualify, where not all of them do. */
  dark?: true;
  only?: readonly Cell[];
  /** What is set down there leaves room for creatures: a square somebody stands on will do. */
  crowded?: true;
}

/**
 * Whether a creature that stands at `from` can teleport to a square: within
 * reach, on ground it fits on and nobody stands on, and not behind Total Cover
 * when it has to see the place. `taken` are the squares of the other creatures.
 */
export function canLand(board: Board, from: Cell, side: number, to: Cell, leap: Leap, taken: readonly Cell[]): boolean {
  const start = leap.from ?? from;
  if (!leap.crowded && [from, start].some((cell) => cell.x === to.x && cell.y === to.y)) return false;
  if (leap.only && !leap.only.some((cell) => cell.x === to.x && cell.y === to.y)) return false;
  if (!canStand(board, to, side, { taken: (x, y) => (!leap.crowded && taken.some((cell) => cell.x === x && cell.y === y) ? 'stop' : undefined) })) return false;
  if (feetBetween(board, start, side, to, side) > leap.feet) return false;
  return !leap.sight || coverBetween(board, from, side, to, side) !== 'total';
}

/** Every square a teleport can take the creature to, in reading order. */
export function landings(board: Board, from: Cell, side: number, leap: Leap, taken: readonly Cell[]): Cell[] {
  const cells: Cell[] = [];
  for (let y = 0; y <= board.height - side; y++) {
    for (let x = 0; x <= board.width - side; x++) if (canLand(board, from, side, { x, y }, leap, taken)) cells.push({ x, y });
  }
  return cells;
}
