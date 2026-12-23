/** The dice as solids: corners on a sphere of radius 1, flat faces, and a number on each. */

export type Vec = readonly [number, number, number];
/** Rows of a rotation. */
export type Turn = readonly [Vec, Vec, Vec];

export interface Face {
  /** Corners in order, counterclockwise as seen from outside. */
  corners: readonly Vec[];
  centre: Vec;
  normal: Vec;
  /** The way up for the number on it. */
  up: Vec;
  /** How far the middle is from the nearest edge: the room a number has. */
  room: number;
  value: number;
}

export interface Solid {
  sides: number;
  faces: readonly Face[];
}

export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add = (a: Vec, b: Vec, times = 1): Vec => [a[0] + b[0] * times, a[1] + b[1] * times, a[2] + b[2] * times];
const scale = (a: Vec, by: number): Vec => [a[0] * by, a[1] * by, a[2] * by];
export const unit = (a: Vec): Vec => scale(a, 1 / Math.hypot(...a));

export const turned = (turn: Turn, v: Vec): Vec => [dot(turn[0], v), dot(turn[1], v), dot(turn[2], v)];
const column = (turn: Turn, index: 0 | 1 | 2): Vec => [turn[0][index], turn[1][index], turn[2][index]];
/** First `b`, then `a`. */
export const both = (a: Turn, b: Turn): Turn => {
  const [x, y, z] = [column(b, 0), column(b, 1), column(b, 2)];
  const row = (r: Vec): Vec => [dot(r, x), dot(r, y), dot(r, z)];
  return [row(a[0]), row(a[1]), row(a[2])];
};
export function about(axis: Vec, angle: number): Turn {
  const [x, y, z] = unit(axis);
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const k = 1 - c;
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
}

const signs = [1, -1];
const GOLDEN = (1 + Math.sqrt(5)) / 2;
/** (0, ±a, ±b) and its two cousins. */
const cyclic = (a: number, b: number): Vec[] => signs.flatMap((s) => signs.flatMap((q): Vec[] => [[0, s * a, q * b], [s * a, q * b, 0], [q * b, 0, s * a]]));
const CUBE = signs.flatMap((x) => signs.flatMap((y) => signs.map((z): Vec => [x, y, z])));

/** Scaled so that the farthest corner is on the sphere. */
const fitted = (corners: readonly Vec[]): Vec[] => corners.map((corner) => scale(corner, 1 / Math.max(...corners.map((one) => Math.hypot(...one)))));

/** The points of a d10: two tips, and ten corners that zigzag around the middle just so that each kite is flat. */
function kites(): Vec[] {
  const tip = 1.12;
  const lift = (tip * (1 - Math.cos(Math.PI / 5))) / (1 + Math.cos(Math.PI / 5));
  const ring = Array.from({ length: 10 }, (_, i): Vec => [Math.cos((i * Math.PI) / 5), Math.sin((i * Math.PI) / 5), i % 2 ? lift : -lift]);
  return [...ring, [0, 0, tip], [0, 0, -tip]];
}

const CORNERS: Readonly<Record<number, () => Vec[]>> = {
  4: () => CUBE.filter(([x, y, z]) => x * y * z > 0),
  6: () => CUBE,
  8: () => signs.flatMap((s): Vec[] => [[s, 0, 0], [0, s, 0], [0, 0, s]]),
  10: kites,
  12: () => [...CUBE, ...cyclic(1 / GOLDEN, GOLDEN)],
  20: () => cyclic(1, GOLDEN),
};

/** The flat sides of a convex solid: every plane through three corners with nothing beyond it. */
function flats(corners: readonly Vec[]): Array<Omit<Face, 'value'>> {
  const found: Array<Omit<Face, 'value'>> = [];
  corners.forEach((a, i) =>
    corners.slice(i + 1).forEach((b, j) =>
      corners.slice(i + j + 2).forEach((c) => {
        let normal = unit(cross(add(b, a, -1), add(c, a, -1)));
        if (dot(normal, a) < 0) normal = scale(normal, -1);
        const reach = dot(normal, a);
        if (corners.some((other) => dot(normal, other) > reach + 1e-6) || found.some((face) => dot(face.normal, normal) > 1 - 1e-6)) return;
        const on = corners.filter((other) => dot(normal, other) > reach - 1e-6);
        const centre = scale(on.reduce((sum, corner) => add(sum, corner), [0, 0, 0] as Vec), 1 / on.length);
        const side = unit(add(on[0]!, centre, -1));
        const other = cross(normal, side);
        const angle = (corner: Vec) => Math.atan2(dot(corner, other), dot(corner, side));
        const order = [...on].sort((p, q) => angle(p) - angle(q));
        const middles = order.map((corner, index) => scale(add(corner, order[(index + 1) % order.length]!), 0.5));
        // A square stands on its edge; a kite points down with its tip, and the others stand on a side.
        const far = [...order].sort((p, q) => Math.hypot(...add(q, centre, -1)) - Math.hypot(...add(p, centre, -1)))[0]!;
        const towards = order.length === 4 ? (corners.length === 8 ? middles[0]! : add(centre, add(far, centre, -1), -1)) : order[0]!;
        const room = Math.min(
          ...order.map((corner, index) => {
            const along = unit(add(order[(index + 1) % order.length]!, corner, -1));
            return Math.hypot(...cross(along, add(centre, corner, -1)));
          }),
        );
        found.push({ corners: order, centre, normal, up: unit(add(towards, centre, -1)), room });
      }),
    ),
  );
  return found;
}

/** Puts the numbers on, with those on opposite faces adding up to one more than the sides, as on real dice. */
function numbered(faces: ReadonlyArray<Omit<Face, 'value'>>): Face[] {
  const sides = faces.length;
  const values = new Map<Omit<Face, 'value'>, number>();
  let low = 1;
  for (const face of faces) {
    if (values.has(face)) continue;
    const opposite = faces.find((other) => dot(other.normal, face.normal) < -1 + 1e-6);
    // High and low take turns, so that no side of the die is the lucky one.
    const value = opposite && low % 2 === 0 ? sides + 1 - low : low;
    values.set(face, value);
    if (opposite) values.set(opposite, sides + 1 - value);
    low += 1;
  }
  return faces.map((face) => ({ ...face, value: values.get(face)! }));
}

const made = new Map<number, Solid>();

/** The solid for a die; one with an unusual number of sides, such as a d100, borrows a shape. */
export function solidFor(sides: number): Solid {
  const shape = sides === 100 ? 10 : (Object.keys(CORNERS).map(Number).find((known) => known >= sides) ?? 20);
  let solid = made.get(shape);
  if (!solid) {
    solid = { sides: shape, faces: numbered(flats(fitted(CORNERS[shape]!()))) };
    made.set(shape, solid);
  }
  return solid;
}

/** The rotation that turns a face to the viewer (who looks down the z axis) with its number upright. */
export const facing = ({ normal, up }: Face): Turn => [cross(up, normal), up, normal];
