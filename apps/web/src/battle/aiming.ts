import { feetToPoint, isIn, shapeCells, type Aim, type AreaOption, type AreaShape } from '@dnd/shared';
import type { AreaDrawing } from './AreaShape.tsx';
import { spaceOf, type Battle, type Fighter, type Square } from './contract.ts';

/** What the player has to point out for a shape: a spot, a direction, both one after the other (a wall), or nothing. */
export function askedOf({ kind, own }: AreaShape): ReadonlyArray<'at' | 'toward'> {
  if (kind === 'emanation') return [];
  if (kind === 'cone' || own) return ['toward'];
  return kind === 'line' ? ['at', 'toward'] : ['at'];
}

export const isPlaced = (shape: AreaShape, aim: Aim | null): boolean => aim !== null && askedOf(shape).every((part) => aim[part] !== undefined);

export const sameAim = (a: Aim | null, b: Aim | null): boolean =>
  a !== null && b !== null && a.at?.x === b.at?.x && a.at?.y === b.at?.y && a.toward?.x === b.toward?.x && a.toward?.y === b.toward?.y;

const half = (value: number): number => Math.round(value * 2) / 2;

/**
 * The aim a point of the map stands for, moved to where a shape can lie: a
 * Sphere on a corner of the grid, a Cube on whole squares, a direction on half
 * squares. `begun` is the first end of a wall. Null where it means nothing.
 */
export function aimAt(shape: AreaShape, point: Square, caster: Fighter, begun: Aim | null): Aim | null {
  const asked = askedOf(shape);
  if (asked.length === 0) return {};
  if (asked[0] === 'toward' || begun?.at) {
    const toward = { x: half(point.x), y: half(point.y) };
    const side = spaceOf(caster);
    const start = begun?.at ? { x: begun.at.x + 0.5, y: begun.at.y + 0.5 } : { x: caster.at.x + side / 2, y: caster.at.y + side / 2 };
    if (toward.x === start.x && toward.y === start.y) return null;
    return { ...(begun?.at ? { at: begun.at } : {}), toward };
  }
  if (shape.kind === 'sphere') return { at: { x: Math.round(point.x), y: Math.round(point.y) } };
  const side = shape.kind === 'cube' ? shape.feet / 5 : 1;
  return { at: { x: Math.round(point.x - side / 2), y: Math.round(point.y - side / 2) } };
}

/** Where the range is measured to: the middle of a Sphere or a Cube, the first square of a wall. */
function markOf({ kind, feet }: AreaShape, { x, y }: Square): Square {
  if (kind === 'sphere') return { x, y };
  const side = kind === 'cube' ? feet / 5 : 1;
  return { x: x + side / 2, y: y + side / 2 };
}

export interface AimedArea {
  drawing: AreaDrawing;
  /** Everyone alive it would catch, the caster too where the shape covers them. */
  caught: Fighter[];
  /** Too far away, or nothing in sight there: it cannot be placed so. */
  outside: boolean;
}

/** What an aimed area covers. */
export function aimedArea(battle: Battle, caster: Fighter, { shape, range, origin }: AreaOption, aim: Aim, damage: string | undefined): AimedArea {
  const { board, fighters } = battle;
  const side = spaceOf(caster);
  const squares = !isPlaced(shape, aim) ? (aim.at ? [aim.at] : []) : shapeCells(board, caster.at, side, shape, aim);
  return {
    drawing: {
      shape: shape.kind,
      feet: shape.feet,
      ...(shape.width !== undefined ? { width: shape.width } : {}),
      ...(shape.own ? { own: true } : {}),
      ...aim,
      from: { at: caster.at, side },
      squares,
      damage,
    },
    caught: fighters.filter((fighter) => fighter.health !== 'dead' && isIn(squares, fighter.at, spaceOf(fighter))),
    outside: squares.length === 0 || (origin === 'point' && aim.at !== undefined && feetToPoint(board, caster.at, side, markOf(shape, aim.at)) > range),
  };
}
