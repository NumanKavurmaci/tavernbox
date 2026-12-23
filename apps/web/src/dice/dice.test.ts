import { describe, expect, it } from 'vitest';
import type { LandedRoll } from '../model.ts';
import { landingOn, resting } from './paint.ts';
import { dot, solidFor, turned } from './solids.ts';
import { partsOf, rememberBonuses } from './tally.ts';

const SHAPES: ReadonlyArray<readonly [number, number]> = [[4, 3], [6, 4], [8, 3], [10, 4], [12, 5], [20, 3]];

describe('the dice as solids', () => {
  it.each(SHAPES)('gives a d%i its faces, each with %i corners and a number of its own', (sides, corners) => {
    const { faces } = solidFor(sides);
    expect(faces.map(({ value }) => value).sort((a, b) => a - b)).toEqual(Array.from({ length: sides }, (_, index) => index + 1));
    expect(new Set(faces.map((face) => face.corners.length))).toEqual(new Set([corners]));
  });

  it.each(SHAPES.filter(([sides]) => sides > 4))('has opposite numbers of a d%i add up to the same', (sides) => {
    const { faces } = solidFor(sides);
    for (const face of faces) {
      const opposite = faces.find((other) => dot(other.normal, face.normal) < -0.999)!;
      expect(face.value + opposite.value).toBe(sides + 1);
    }
  });

  it.each(SHAPES)('lays a d%i down with every number up in its turn', (sides) => {
    const { faces } = solidFor(sides);
    for (const { value } of faces) {
      const heights = faces.map((face) => ({ value: face.value, up: turned(resting(sides, value), face.normal)[2] }));
      expect(heights.sort((a, b) => b.up - a.up)[0]!.value).toBe(value);
    }
  });

  it('borrows a shape for a d100 and writes the number on it', () => {
    expect(solidFor(100).faces).toHaveLength(10);
    expect(landingOn(100, 73)).toEqual({ face: 0, text: '73' });
  });
});

describe('what is added to the die', () => {
  const save = { seq: 1, at: '', type: 'saving_throw', characterId: 'lira', characterName: 'Lira', ability: 'wis', mode: 'normal', rolls: [9], natural: 9, modifier: 5, extra: [{ label: 'Bless', value: 3 }], total: 17, dc: 15, success: true } satisfies LandedRoll;
  const asked = { characterId: 'lira', roll: 'save', bonuses: [{ label: 'Wisdom', value: 3 }, { label: 'Proficiency', value: 2 }, { label: 'Bless', dice: '1d4' }] };

  it('is one number while nobody has named the bonuses', () => {
    expect(partsOf({ ...save, extra: [{ label: 'Bless', value: 3 }] })).toEqual([{ label: 'Wisdom', value: 5 }, { label: 'Bless', value: 3 }]);
  });

  it('is each bonus by its name, and the die behind it, after the question listed them', () => {
    rememberBonuses(asked as never);
    expect(partsOf({ ...save, extra: [{ label: 'Bless', value: 3 }] })).toEqual([{ label: 'Wisdom', value: 3 }, { label: 'Proficiency', value: 2 }, { label: 'Bless', value: 3, sides: 4 }]);
  });

  it('keeps to the total when the list does not fit the roll', () => {
    rememberBonuses(asked as never);
    expect(partsOf({ ...save, modifier: 7, extra: [] })).toEqual([{ label: 'Wisdom', value: 7 }]);
  });
});
