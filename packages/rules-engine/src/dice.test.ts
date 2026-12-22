import { describe, expect, it } from 'vitest';
import { DiceSyntaxError, formatDice, parseDice, rollDice } from './dice.ts';
import { cryptoRng, fixedRng, seededRng } from './rng.ts';

describe('parseDice', () => {
  it('reads dice terms and flat modifiers', () => {
    expect(parseDice('2d6 + 3')).toEqual({ terms: [{ count: 2, sides: 6, sign: 1 }], modifier: 3 });
    expect(parseDice('D20')).toEqual({ terms: [{ count: 1, sides: 20, sign: 1 }], modifier: 0 });
    expect(parseDice('1d8+1d4-1')).toEqual({
      terms: [
        { count: 1, sides: 8, sign: 1 },
        { count: 1, sides: 4, sign: 1 },
      ],
      modifier: -1,
    });
  });

  it.each(['', 'abc', '2d', 'd1', '0d6', '101d6', '2d6 3', '1d20++2', '1d6x'])(
    'rejects %j',
    (input) => {
      expect(() => parseDice(input)).toThrow(DiceSyntaxError);
    },
  );

  it('normalizes the expression text', () => {
    expect(formatDice(parseDice(' d20 + 5 '))).toBe('1d20+5');
    expect(formatDice(parseDice('-1d4+2d6-2'))).toBe('-1d4+2d6-2');
    expect(formatDice(parseDice('7'))).toBe('7');
  });
});

describe('rollDice', () => {
  it('adds dice and modifier', () => {
    const result = rollDice('2d6+3', fixedRng([4, 5]));
    expect(result.total).toBe(12);
    expect(result.terms[0]?.rolls).toEqual([4, 5]);
  });

  it('subtracts negative terms', () => {
    expect(rollDice('1d20-1d4', fixedRng([10, 3])).total).toBe(7);
  });

  it('is reproducible with a seed', () => {
    expect(rollDice('8d6', seededRng(42))).toEqual(rollDice('8d6', seededRng(42)));
  });

  it('keeps every face in range and reaches both ends', () => {
    const rng = cryptoRng();
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(rng.die(20));
    expect(Math.min(...seen)).toBe(1);
    expect(Math.max(...seen)).toBe(20);
    expect(seen.size).toBe(20);
  });
});
