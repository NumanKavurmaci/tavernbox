import type { Board, Square } from '../contract.ts';
import { CELL, cliffsOf, floorsOf, heightsOf, outline } from './shapes.ts';
import { PALETTES, type Palette } from './palettes.ts';
import { groundAt, isPillar, levelAt, noise, themeAt } from './things.ts';

/**
 * The ground of a battle map as one picture: grass, sand, stone, boards, water and the light on them.
 * It is painted once for a map and only shown after that, which is less work for a phone than
 * drawing the same out of shapes and filters again at every zoom. What stands on the ground
 * is not in it (`Things.tsx`), nor is anything a player has to click.
 */

/** Dots of the picture along one map unit; a very wide map gets fewer, so that no phone runs out of memory. */
const FINE = 2;
const MOST_DOTS = 4_500_000;
/** The painting gives way to everything else this often, in milliseconds. */
const SLICE = 16;

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as unknown as Rgb;
const clamp = (value: number, low = 0, high = 1): number => (value < low ? low : value > high ? high : value);
/** From 0 at `from` to 1 at `to`, without a corner. */
const ramp = (from: number, to: number, value: number): number => {
  const part = clamp((value - from) / (to - from));
  return part * part * (3 - 2 * part);
};

/* ------------------------------ noise ------------------------------ */

const TILE = 256;
let clouds: Float32Array | undefined;
/** Soft noise between 0 and 1 around a half; the tile joins itself on every side. */
function cloudTile(): Float32Array {
  if (clouds) return clouds;
  const tile = new Float32Array(TILE * TILE);
  let [weight, sum] = [1, 0];
  for (const cells of [4, 8, 16, 32, 64]) {
    const lattice = Float32Array.from({ length: cells * cells }, (_, index) => noise(index % cells, Math.floor(index / cells), cells));
    const step = TILE / cells;
    for (let y = 0; y < TILE; y++) {
      const [row, down] = [Math.floor(y / step), ramp(0, 1, (y % step) / step)];
      const below = (row + 1) % cells;
      for (let x = 0; x < TILE; x++) {
        const [col, along] = [Math.floor(x / step), ramp(0, 1, (x % step) / step)];
        const beside = (col + 1) % cells;
        const top = lattice[row * cells + col]! * (1 - along) + lattice[row * cells + beside]! * along;
        const bottom = lattice[below * cells + col]! * (1 - along) + lattice[below * cells + beside]! * along;
        tile[y * TILE + x]! += weight * (top * (1 - down) + bottom * down);
      }
    }
    sum += weight;
    weight *= 0.55;
  }
  // Spread out, or nearly all of it would lie close to a half.
  for (let index = 0; index < tile.length; index++) tile[index] = clamp((tile[index]! / sum - 0.5) * 1.7 + 0.5);
  return (clouds = tile);
}

function cloud(tile: Float32Array, x: number, y: number): number {
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const [along, down] = [x - left, y - top];
  const [a, b] = [left & 255, (left + 1) & 255];
  const [c, d] = [(top & 255) << 8, ((top + 1) & 255) << 8];
  return (tile[c + a]! * (1 - along) + tile[c + b]! * along) * (1 - down) + (tile[d + a]! * (1 - along) + tile[d + b]! * along) * down;
}

/* ------------------------------ distances ------------------------------ */

/** How far a place is inside (above 0) or outside (below 0) a shape, in map units. */
type Edge = (x: number, y: number) => number;

/** The distances are kept for every second map unit. */
const COARSE = 2;
/** Farther than this nothing asks. */
const FAR = 60;

/** Squared distances along one row or column, from what the crossing direction left (Felzenszwalb and Huttenlocher). */
function spread(field: Float32Array, start: number, step: number, count: number, low: Int32Array, bound: Float32Array, line: Float32Array): void {
  for (let index = 0; index < count; index++) line[index] = field[start + index * step]!;
  let last = 0;
  low[0] = 0;
  bound[0] = -Infinity;
  bound[1] = Infinity;
  for (let index = 1; index < count; index++) {
    let meet: number;
    do {
      const other = low[last]!;
      meet = (line[index]! + index * index - line[other]! - other * other) / (2 * (index - other));
    } while (meet <= bound[last]! && --last >= 0);
    last++;
    low[last] = index;
    bound[last] = meet;
    bound[last + 1] = Infinity;
  }
  for (let index = 0, part = 0; index < count; index++) {
    while (bound[part + 1]! < index) part++;
    const off = index - low[part]!;
    field[start + index * step] = off * off + line[low[part]!]!;
  }
}

/** The shape of a set of squares with its corners rounded by `round` squares; it goes on past the border of the map. Null when the set is empty. */
function edgeOf(board: Board, has: (x: number, y: number) => boolean, round: number): Edge | null {
  const squares: Square[] = [];
  for (let y = -1; y <= board.height; y++) {
    for (let x = -1; x <= board.width; x++) if (has(clamp(x, 0, board.width - 1), clamp(y, 0, board.height - 1))) squares.push({ x: x + 1, y: y + 1 });
  }
  if (squares.length === 0) return null;
  const [width, height] = [((board.width + 2) * CELL) / COARSE, ((board.height + 2) * CELL) / COARSE];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.scale(1 / COARSE, 1 / COARSE);
  context.fill(new Path2D(outline(squares, round)));
  const { data } = context.getImageData(0, 0, width, height);
  const longest = Math.max(width, height);
  const [low, bound, line] = [new Int32Array(longest), new Float32Array(longest + 1), new Float32Array(longest)];
  const distances = (inside: boolean) => {
    const field = new Float32Array(width * height);
    for (let index = 0; index < field.length; index++) field[index] = data[index * 4 + 3]! > 127 === inside ? 1e9 : 0;
    for (let x = 0; x < width; x++) spread(field, x, width, height, low, bound, line);
    for (let y = 0; y < height; y++) spread(field, y * width, 1, width, low, bound, line);
    return field;
  };
  const [within, beyond] = [distances(true), distances(false)];
  for (let index = 0; index < within.length; index++) {
    const far = within[index]! > 0 ? Math.sqrt(within[index]!) - 0.5 : 0.5 - Math.sqrt(beyond[index]!);
    within[index] = clamp(far * COARSE, -FAR, FAR);
  }
  return (x, y) => {
    const [column, row] = [clamp((x + CELL) / COARSE - 0.5, 0, width - 2), clamp((y + CELL) / COARSE - 0.5, 0, height - 2)];
    const [left, top] = [Math.floor(column), Math.floor(row)];
    const [along, down, at] = [column - left, row - top, top * width + left];
    return (within[at]! * (1 - along) + within[at + 1]! * along) * (1 - down) + (within[at + width]! * (1 - along) + within[at + width + 1]! * along) * down;
  };
}

/* ------------------------------ what floors are made of ------------------------------ */

/** The dot being painted. */
const dot = { r: 0, g: 0, b: 0 };
const set = ([r, g, b]: Rgb, light = 1): void => {
  dot.r = r * light;
  dot.g = g * light;
  dot.b = b * light;
};
const blend = ([r, g, b]: Rgb, part: number): void => {
  dot.r += (r - dot.r) * part;
  dot.g += (g - dot.g) * part;
  dot.b += (b - dot.b) * part;
};
const shade = (light: number): void => {
  dot.r *= light;
  dot.g *= light;
  dot.b *= light;
};

/** A stone or a board with edges that catch the light above and to the left, and a dark joint around it. */
function bevel(left: number, top: number, right: number, bottom: number, joint: number, soft: number): void {
  const near = Math.min(left, top, right, bottom);
  if (near < joint) return shade(0.5 + 0.12 * near);
  const [lit, dark] = [Math.min(left, top) - joint, Math.min(right, bottom) - joint];
  if (lit < soft && lit <= dark) shade(1 + 0.2 * (1 - lit / soft));
  else if (dark < soft) shade(1 - 0.2 * (1 - dark / soft));
}

const BLADES: Rgb = [104, 116, 58];
const SHADY: Rgb = [55, 74, 40];
const EARTH: Rgb = [94, 84, 52];
const MOSS: Rgb = [70, 86, 48];
const LICHEN: Rgb = [66, 72, 50];
const PEAT: Rgb = [44, 42, 28];
const FROST: Rgb = [122, 143, 163];
const GLOW: Rgb = [214, 92, 32];
const CAUSTIC: Rgb = [128, 190, 182];

/** `wide` and `near` are slow and quick noise at the place, `grain` is different for every dot. */
type Floor = (x: number, y: number, wide: number, near: number, grain: number, ground: Rgb, tile: Float32Array) => void;

const boards: Floor = (x, y, wide, near, grain, ground, tile) => {
  const row = Math.floor(y / 25);
  const shift = noise(row, 3, 41) * 150;
  const plank = Math.floor((x + shift) / 150);
  const [u, v] = [x + shift - plank * 150, y - row * 25];
  const tone = noise(plank, row, 42);
  const fibre = cloud(tile, x * 0.18 + tone * 200, y * 2.6 + row * 37);
  set(ground, 0.86 + tone * 0.24 + (fibre - 0.5) * 0.42 + grain * 0.05 + (wide - 0.5) * 0.12);
  // A knot in some of the boards.
  const [knotX, knotY] = [30 + tone * 90, 8 + noise(plank, row, 43) * 9];
  const knot = Math.hypot((u - knotX) * 0.6, v - knotY);
  if (noise(plank, row, 44) > 0.6 && knot < 6) shade(0.62 + 0.06 * knot + 0.1 * Math.sin(knot * 3));
  bevel(u, v, 150 - u, 25 - v, 1.3, 2.5);
  if ((u < 8 || u > 142) && Math.hypot(Math.min(u, 150 - u) - 5, Math.abs(v - 12.5) - 6) < 1.3) shade(0.45);
};

const ripples: Floor = (x, y, wide, near, grain, ground) => {
  const wave = Math.sin((x * 0.1 + y * 0.42) + near * 7 + wide * 9);
  set(ground, 0.93 + wide * 0.2 + wave * 0.055 * (0.4 + near) + grain * 0.09);
};

const FLOORS: Readonly<Record<string, Floor>> = {
  grass: (x, y, wide, near, grain, ground) => {
    set(ground, 0.95 + grain * 0.2);
    blend(BLADES, ramp(0.45, 0.85, wide) * 0.55);
    blend(SHADY, ramp(0.55, 0.2, near) * 0.5);
    // Where feet or rain have worn the grass away.
    blend(EARTH, ramp(0.68, 0.84, wide * 0.55 + near * 0.45) * 0.6);
  },
  swamp: (x, y, wide, near, grain, ground) => {
    set(ground, 0.94 + grain * 0.18);
    blend(MOSS, ramp(0.5, 0.9, near) * 0.6);
    blend(PEAT, ramp(0.5, 0.2, wide) * 0.7);
    // Wet places catch the sky.
    const wet = ramp(0.7, 0.82, wide * 0.6 + (1 - near) * 0.4);
    blend([58, 72, 62], wet * 0.45);
  },
  sand: ripples,
  snow: (x, y, wide, near, grain, ground) => {
    set(ground, 1.02 + grain * 0.06);
    blend([198, 213, 228], ramp(0.4, 0.85, wide * 0.6 + near * 0.4) * 0.45);
    blend(FROST, ramp(0.5, 0.15, near * 0.5 + wide * 0.5) * 0.6);
    if (grain > 0.485) shade(1.16);
  },
  stone: (x, y, wide, near, grain, ground) => {
    // Rows of slabs, each cut in lengths of its own.
    const row = Math.floor(y / 50);
    const half = noise(row, 1, 51) > 0.5 ? 25 : 0;
    const col = Math.floor((x + half) / 50);
    let [u, v, w, h, part] = [x + half - col * 50, y - row * 50, 50, 50, 0];
    const cut = noise(col, row, 52);
    if (cut < 0.35) {
      part = v < 25 ? 0 : 1;
      v -= part * 25;
      h = 25;
    } else if (cut < 0.6) {
      part = u < 25 ? 0 : 1;
      u -= part * 25;
      w = 25;
    }
    const tone = noise(col * 2 + part, row, 53);
    set(ground, 0.88 + tone * 0.24 + (near - 0.5) * 0.3 + (wide - 0.5) * 0.2 + grain * 0.1);
    blend([112, 98, 78], (noise(col, row * 2 + part, 54) - 0.5) * 0.22);
    bevel(u, v, w - u, h - v, 1.5 + near, 3.5);
    if (Math.min(u, v, w - u, h - v) < 5) blend(LICHEN, ramp(0.62, 0.85, wide) * 0.4);
  },
  wood: boards,
  city: (x, y, wide, near, grain, ground) => {
    const row = Math.floor(y / (CELL / 3));
    const line = x + (row % 2 ? 9.4 : 0) + noise(row, 0, 61) * 6;
    const col = Math.floor(line / 18.75);
    const [u, v] = [(line - (col + 0.5) * 18.75) / 9.1, (y - (row + 0.5) * (CELL / 3)) / 8];
    const tone = noise(col, row, 62);
    // Round heads of stone, lit from above and the left.
    const far = Math.pow(u * u * u * u + v * v * v * v, 0.25);
    set(ground, 0.86 + tone * 0.32 + (wide - 0.5) * 0.25 + (near - 0.5) * 0.15 + grain * 0.1);
    blend([116, 96, 74], (noise(col, row, 63) - 0.4) * 0.25);
    shade(1 - (u + v) * 0.1);
    shade(1 - 0.58 * ramp(0.78, 1.02, far));
  },
  lava: (x, y, wide, near, grain, ground, tile) => {
    set(ground, 0.8 + near * 0.45 + grain * 0.14);
    const crack = Math.abs(cloud(tile, x * 0.55 + 90, y * 0.55 + 30) - 0.5);
    shade(0.45 + 0.55 * ramp(0, 0.05, crack));
    // The deepest of the cracks still glow.
    if (crack < 0.014) blend(GLOW, ramp(0.6, 0.85, wide) * 0.45);
  },
  deep: (x, y, wide, near, grain, ground, tile) => {
    ripples(x, y, wide, near, grain, ground, tile);
    // Light that comes down through the waves.
    const net = Math.abs(cloud(tile, x * 0.8 + wide * 26, y * 0.8 + 70) - 0.5);
    blend(CAUSTIC, ramp(0.07, 0, net) * 0.24);
  },
  sea: boards,
};

const BUILT = new Set(['stone', 'wood', 'city', 'sea']);

/* ------------------------------ painting ------------------------------ */

const pause = () => new Promise<void>((done) => setTimeout(done));

/** Every floor, the waters and the soft shadows, one dot for each map unit. */
async function paintDots(board: Board): Promise<HTMLCanvasElement> {
  const [width, height] = [board.width * CELL, board.height * CELL];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const context = canvas.getContext('2d')!;
  const picture = context.createImageData(width, height);
  const tile = cloudTile();
  const letter = (wanted: string) => (x: number, y: number) => groundAt(board, x, y) === wanted;
  await pause();
  const water = edgeOf(board, letter('w'), 0.5);
  await pause();
  const chasm = edgeOf(board, letter('v'), 0.5);
  await pause();
  const slow = edgeOf(board, letter('~'), 0.5);
  await pause();
  const wall = edgeOf(board, (x, y) => groundAt(board, x, y) === '#' && !isPillar(board, x, y), 0.04);
  await pause();
  const high = edgeOf(board, (x, y) => levelAt(board, x, y) > 0 && groundAt(board, x, y) !== '/', 0.32);
  const themes = [...new Set<string>([board.theme, ...board.regions.map((region) => region.theme ?? board.theme)])];
  const kinds = themes.map((theme) => {
    const palette = PALETTES[theme] ?? PALETTES['grass']!;
    return { built: BUILT.has(theme), hot: theme === 'lava', paint: FLOORS[theme] ?? FLOORS['grass']!, ground: rgb(palette.ground), plain: rgb(palette.ground).reduce((sum, part) => sum + part, 0), slow: rgb(palette.slow), high: rgb(palette.high[0]), deep: rgb(palette.water), shallow: rgb(palette.shallow), foam: rgb(palette.waterEdge) };
  });
  const kindOf = Uint8Array.from({ length: board.width * board.height }, (_, index) => themes.indexOf(themeAt(board, index % board.width, Math.floor(index / board.width))));
  const kindAt = (x: number, y: number) => kindOf[clamp(Math.floor(y / CELL), 0, board.height - 1) * board.width + clamp(Math.floor(x / CELL), 0, board.width - 1)]!;

  let since = performance.now();
  for (let y = 0, at = 0; y < height; y++) {
    if (performance.now() - since > SLICE) {
      await pause();
      since = performance.now();
    }
    for (let x = 0; x < width; x++, at += 4) {
      const wide = cloud(tile, x * 0.21 + 40, y * 0.21 + 170);
      const near = tile[((y & 255) << 8) + (x & 255)]!;
      const grain = noiseOf(x, y);
      const [bentX, bentY] = [x + (near - 0.5) * 22 + (wide - 0.5) * 10, y + (tile[(((y + 133) & 255) << 8) + ((x + 77) & 255)]! - 0.5) * 22];

      // Grass runs into sand raggedly; a floor somebody laid ends in a line.
      let kind = kinds[kindAt(x, y)]!;
      if (themes.length > 1 && !kind.built) {
        const other = kinds[kindAt(bentX + grain * 14, bentY)]!;
        if (!other.built) kind = other;
      }
      kind.paint(x, y, wide, near, grain, kind.ground, tile);

      const up = high ? high(x, y) : -FAR;
      if (up > 0) {
        blend(kind.high, kind.built ? 0.45 : 0.3);
        shade(1.09 + 0.1 * ramp(26, 0, up));
      }
      if (slow) {
        const inside = slow(bentX, bentY);
        if (inside > -9) {
          const part = ramp(-5, 7, inside) * (kind.built ? 0.62 : 0.88);
          const keep = dot.r + dot.g + dot.b;
          blend(kind.slow, part);
          shade(1 + ((near - 0.5) * 0.34 + (keep / kind.plain - 1) * 0.35) * part);
          // The ground sinks a little there.
          shade(1 - (kind.plain > 420 ? 0.14 : 0.3) * ramp(8, 0, Math.abs(inside)));
        }
      }
      if (water) {
        const inside = water(bentX, bentY);
        if (kind.hot) {
          if (inside > 0) {
            // Bright where it is thin, with a crust that drifts on it.
            set(kind.deep, 0.9 + near * 0.3);
            blend(kind.shallow, ramp(24, 0, inside) * 0.8 + ramp(0.62, 0.9, near) * 0.6);
            blend([74, 26, 14], ramp(0.5, 0.3, cloud(tile, x * 0.5 + 20, y * 0.5 + 9)) * ramp(6, 20, inside) * 0.4);
          } else {
            shade(1 - 0.45 * ramp(-9, 0, inside));
            blend(GLOW, ramp(-CELL, -2, inside) * 0.42);
          }
        } else if (inside > 0) {
          const depth = ramp(0, 40, inside);
          if (inside < 26) {
            // The bottom shows through near the bank.
            blend(kind.shallow, 0.62 + depth * 0.3);
            shade(0.98);
          } else set(kind.shallow);
          blend(kind.deep, ramp(8, 46, inside) * 0.86);
          const net = Math.abs(cloud(tile, x * 0.5 + near * 9, y * 0.95 + wide * 30) - 0.5);
          blend(kind.foam, ramp(0.05, 0, net) * (0.2 - 0.1 * depth));
          shade(0.94 + wide * 0.16);
          blend(kind.foam, ramp(3, 0.8, Math.abs(inside - 1 - near * 3)) * 0.65);
        } else {
          // Wet ground, and the bank throws no light.
          shade(1 - 0.42 * ramp(-13, 0, inside));
        }
      }
      if (chasm) {
        const inside = chasm(bentX, bentY);
        if (inside > 0) {
          const ledge = inside + (near - 0.5) * 10;
          const strata = 0.75 + 0.25 * Math.sin(ledge * 0.75 + near * 5);
          set([118, 104, 90], strata * (0.62 + near * 0.5) * (1 - ramp(6, 46, ledge)));
          blend([5, 4, 7], ramp(18, 48, ledge));
        } else shade(1 + 0.16 * ramp(-7, -3, inside) - 0.55 * ramp(-3, 0, inside));
      }
      // What is high keeps the light off what lies beside it, toward the lower left.
      if (high && up <= 0) shade(1 - 0.5 * ramp(-13, 9, high(x + 10, y - 26)));
      if (wall) {
        const close = wall(x, y);
        if (close < 0) shade((1 - 0.5 * ramp(-12, 8, wall(x + 6, y - 14))) * (1 - 0.28 * ramp(-12, 0, close)));
      }

      // The light of the place: warmer and brighter toward the upper right, a little uneven, less at the border.
      const border = Math.min(x, y, width - x, height - y);
      shade((0.95 + 0.1 * (x / width) + 0.07 * (1 - y / height)) * (0.92 + wide * 0.16) * (0.8 + 0.2 * ramp(-10, 90, border)));
      picture.data[at] = dot.r * 1.015;
      picture.data[at + 1] = dot.g;
      picture.data[at + 2] = dot.b * 0.975;
      picture.data[at + 3] = 255;
    }
  }
  context.putImageData(picture, 0, 0);
  return canvas;
}

/** Between -0.5 and 0.5, for every dot anew. */
function noiseOf(x: number, y: number): number {
  let value = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296 - 0.5;
}

/** What grows and lies on the open floor, small enough that nobody takes it for a thing. */
function paintGrowth(context: CanvasRenderingContext2D, board: Board): void {
  const strokes = new Map<string, string[]>();
  const fills = new Map<string, string[]>();
  const put = (into: Map<string, string[]>, colour: string, path: string) => (into.get(colour) ?? into.set(colour, []).get(colour)!).push(path);
  const lines = (colour: string, path: string) => put(strokes, colour, path);
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      const ground = groundAt(board, x, y);
      if (ground === '#' && !isPillar(board, x, y)) continue;
      if (!'.To#'.includes(ground)) continue;
      const theme = themeAt(board, x, y);
      const many = theme === 'grass' ? 17 : theme === 'swamp' ? 13 : 3;
      for (let index = 0; index < many; index++) {
        const [a, b, c] = [noise(x, y, 100 + index), noise(x, y, 200 + index), noise(x, y, 300 + index)];
        const spot = `M${((x + a) * CELL).toFixed(1)} ${((y + b) * CELL).toFixed(1)}`;
        const size = 0.7 + c * 0.7;
        switch (theme) {
          case 'grass':
          case 'swamp': {
            const lean = ((c * 7) % 1) * 5 - 2.5;
            const [light, dark] = theme === 'grass' ? ['#8c9c50', '#36461f'] : ['#7a8a4c', '#28351d'];
            lines(c > 0.55 ? light : c > 0.25 ? '#66793a' : dark, `${spot}q${(lean * 0.3).toFixed(1)}-${(4 * size).toFixed(1)} ${lean.toFixed(1)}-${(7 * size).toFixed(1)}m${(-lean + 2.6).toFixed(1)} ${(7 * size).toFixed(1)}q.6-3 ${(lean * 0.5 + 2).toFixed(1)}-${(5 * size).toFixed(1)}`);
            if (index === 0 && theme === 'grass' && a > 0.86) put(fills, b > 0.5 ? '#e6dfb8' : '#c9b25e', [0, 7, 3].map((off, petal) => `M${((x + 0.3 + b * 0.4) * CELL + off).toFixed(1)} ${((y + 0.3 + c * 0.4) * CELL + petal * 4).toFixed(1)}m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0`).join(''));
            break;
          }
          case 'sand':
          case 'deep':
            if (c > 0.55) put(fills, a > 0.5 ? '#00000033' : '#ffffff2b', `${spot}q${(2 * size).toFixed(1)}-${(3 * size).toFixed(1)} ${(4.5 * size).toFixed(1)} 0q-${(2 * size).toFixed(1)} ${(2 * size).toFixed(1)}-${(4.5 * size).toFixed(1)} 0Z`);
            break;
          case 'snow':
            if (c > 0.6) lines('#ffffff88', `${spot}q${(8 * size).toFixed(1)}-5 ${(17 * size).toFixed(1)} 0`);
            if (c < 0.2) lines('#64819a66', `${spot}q${(8 * size + 5).toFixed(1)} 4 ${(20 * size + 5).toFixed(1)} 0`);
            break;
          case 'stone':
          case 'city':
            if (theme === 'stone' && index === 0 && c > 0.86) lines('#17141299', `${spot}l${(6 + a * 8).toFixed(1)} ${(b * 12 - 3).toFixed(1)}l4-3l${(3 + b * 8).toFixed(1)} ${(4 + a * 8).toFixed(1)}`);
            if (c < 0.12) put(fills, '#00000040', `${spot}l3-2l2 2l-2 2Z`);
            break;
          case 'lava':
            if (c > 0.6) put(fills, '#1a110e99', `${spot}l${(4 * size).toFixed(1)}-3l${(4 * size).toFixed(1)} 2l-2 4l-5 1Z`);
            break;
        }
      }
    }
  }
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = 1.3;
  for (const [colour, paths] of strokes) {
    context.strokeStyle = colour;
    context.stroke(new Path2D(paths.join('')));
  }
  for (const [colour, paths] of fills) {
    context.fillStyle = colour;
    context.fill(new Path2D(paths.join('')));
  }
}

/** The rock, the bricks or the boards under every terrace, and the edge that catches the light. */
function paintCliffs(context: CanvasRenderingContext2D, board: Board): void {
  const draw = (path: Path2D, colour: string, width: number) => {
    context.strokeStyle = colour;
    context.lineWidth = width;
    context.stroke(path);
  };
  context.lineJoin = 'round';
  for (const level of heightsOf(board)) {
    for (const { theme, squares } of floorsOf(board)) {
      const raised = squares.filter(({ x, y }) => levelAt(board, x, y) >= level && groundAt(board, x, y) !== '/');
      if (raised.length === 0) continue;
      const palette = PALETTES[theme] ?? PALETTES['grass']!;
      const { band, strokes, lights } = cliffsOf(board, level, raised);
      const [sides, top] = [new Path2D(band), new Path2D(outline(raised, 0.32))];
      context.fillStyle = palette.cliff;
      context.fill(sides);
      draw(sides, '#0f0b08', 2);
      draw(new Path2D(strokes), '#0f0b08aa', 2.2);
      draw(new Path2D(lights), '#ffffff2e', 1.6);
      draw(top, '#0f0b08', 6);
      draw(top, palette.rim, 2.6);
    }
  }
}

/** The walls: their tops, and the front where somebody could stand before it. */
function paintWalls(context: CanvasRenderingContext2D, board: Board): void {
  const walls: Square[] = [];
  for (let y = 0; y < board.height; y++) for (let x = 0; x < board.width; x++) if (groundAt(board, x, y) === '#' && !isPillar(board, x, y)) walls.push({ x, y });
  if (walls.length === 0) return;
  const block = (x: number, y: number, w: number, h: number, colour: string, light: number) => {
    context.fillStyle = colour;
    context.fillRect(x, y, w, h);
    context.fillStyle = light > 0.5 ? `rgb(255 255 255 / ${((light - 0.5) * 0.16).toFixed(3)})` : `rgb(0 0 0 / ${((0.5 - light) * 0.36).toFixed(3)})`;
    context.fillRect(x, y, w, h);
    context.fillStyle = 'rgb(255 255 255 / .16)';
    context.fillRect(x, y, w, 1.4);
    context.fillRect(x, y, 1.2, h);
    context.fillStyle = 'rgb(0 0 0 / .3)';
    context.fillRect(x, y + h - 1.6, w, 1.6);
    context.fillRect(x + w - 1.4, y, 1.4, h);
  };
  for (const { x, y } of walls) {
    const theme = themeAt(board, x, y);
    const [crown, face, joint] = (PALETTES[theme] ?? PALETTES['grass']!).wall;
    const [left, top] = [x * CELL, y * CELL];
    const fronted = y + 1 < board.height && groundAt(board, x, y + 1) !== '#';
    const long = fronted ? 26 : CELL;
    context.fillStyle = joint;
    context.fillRect(left, top, CELL, CELL);
    if (theme === 'wood' || theme === 'sea') {
      for (let row = 0; row * 12.5 < long; row++) block(left, top + row * 12.5, CELL, Math.min(12, long - row * 12.5), crown, noise(x >> 1, y * 4 + row, 71));
      if (fronted) for (let col = 0; col < 4; col++) block(left + col * 12.5, top + long, 12, CELL - long, face, noise(x * 4 + col, y, 72));
    } else {
      for (let row = 0; row * 25 < long; row++) {
        const shift = (y * 2 + row) % 2 ? 0 : 12.5;
        for (const col of shift ? [-1, 0, 1] : [0, 1]) {
          const from = Math.max(0, col * 25 + shift);
          const to = Math.min(CELL, col * 25 + shift + 24);
          if (to > from) block(left + from, top + row * 25, to - from, Math.min(24, long - row * 25), crown, noise(x * 2 + col + (shift ? 0.5 : 0), y * 2 + row, 73));
        }
      }
      if (fronted) {
        block(left, top + long, 24.4, 11.4, face, noise(x, y, 74));
        block(left + 25, top + long, 24.6, 11.4, face, noise(x, y, 75));
        block(left, top + long + 12, 11.6, 11, face, noise(x, y, 76));
        block(left + 12.2, top + long + 12, 24.6, 11, face, noise(x, y, 77));
        block(left + 37.4, top + long + 12, 12.6, 11, face, noise(x, y, 78));
      }
    }
    if (fronted) {
      context.fillStyle = 'rgb(255 255 255 / .3)';
      context.fillRect(left, top + long - 1, CELL, 2);
      const foot = context.createLinearGradient(0, top + long, 0, top + CELL);
      foot.addColorStop(0, 'rgb(0 0 0 / 0)');
      foot.addColorStop(1, 'rgb(0 0 0 / .5)');
      context.fillStyle = foot;
      context.fillRect(left, top + long, CELL, CELL - long);
    }
  }
  context.strokeStyle = '#0f0b08';
  context.lineWidth = 3.5;
  context.stroke(new Path2D(outline(walls, 0.04)));
}

async function paint(board: Board): Promise<string> {
  const dots = await paintDots(board);
  const fine = Math.min(FINE, Math.sqrt(MOST_DOTS / (dots.width * dots.height)));
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(dots.width * fine), Math.round(dots.height * fine)];
  const context = canvas.getContext('2d', { alpha: false })!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(dots, 0, 0, canvas.width, canvas.height);
  context.scale(canvas.width / dots.width, canvas.height / dots.height);
  await pause();
  paintGrowth(context, board);
  await pause();
  paintCliffs(context, board);
  paintWalls(context, board);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  // Safari holds on to the memory of a canvas until it is made small.
  canvas.width = canvas.height = dots.width = dots.height = 0;
  if (!blob) throw new Error('The browser gave no picture of the ground');
  return URL.createObjectURL(blob);
}

/** Every message of the fight brings the board anew; the picture stays as long as the ground does. */
export const groundKey = (board: Board): string => JSON.stringify([board.theme, board.regions.map(({ x, y, w, h, theme }) => [x, y, w, h, theme]), board.ground, board.height5]);

const painted = new Map<string, Promise<string>>();
/** The maps kept, so that going back to one shows it at once. */
const KEPT = 2;

export function groundPicture(board: Board): Promise<string> {
  const name = groundKey(board);
  const known = painted.get(name);
  if (known) return known;
  const picture = paint(board);
  painted.set(name, picture);
  picture.catch(() => painted.delete(name));
  for (const [old, url] of [...painted].slice(0, -KEPT)) {
    painted.delete(old);
    void url.then((address) => URL.revokeObjectURL(address), () => undefined);
  }
  return picture;
}
