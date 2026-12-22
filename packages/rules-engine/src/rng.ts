/**
 * Randomness source for the rules engine. Every die in the game goes through
 * this interface, so the server can use a cryptographic source while tests use
 * a deterministic one.
 */
export interface Rng {
  /** Uniform integer in [1, sides]. */
  die(sides: number): number;
}

function assertSides(sides: number): void {
  if (!Number.isInteger(sides) || sides < 2) {
    throw new RangeError(`A die needs at least 2 sides, got ${sides}`);
  }
}

/** Cryptographically secure dice, without modulo bias. Works in Node and browsers. */
export function cryptoRng(): Rng {
  const buffer = new Uint32Array(1);
  return {
    die(sides) {
      assertSides(sides);
      // Reject values in the incomplete last bucket so every face is equally likely.
      const limit = Math.floor(0x1_0000_0000 / sides) * sides;
      let value: number;
      do {
        globalThis.crypto.getRandomValues(buffer);
        value = buffer[0]!;
      } while (value >= limit);
      return (value % sides) + 1;
    },
  };
}

/** Deterministic dice (mulberry32) for tests and replays. */
export function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000;
  };
  return {
    die(sides) {
      assertSides(sides);
      return Math.floor(next() * sides) + 1;
    },
  };
}

/** Dice that return the given faces in order. For tests that need exact rolls. */
export function fixedRng(faces: readonly number[]): Rng {
  let index = 0;
  return {
    die(sides) {
      assertSides(sides);
      const face = faces[index++];
      if (face === undefined) throw new Error('fixedRng ran out of faces');
      if (face < 1 || face > sides) {
        throw new RangeError(`Face ${face} is not valid on a d${sides}`);
      }
      return face;
    },
  };
}
