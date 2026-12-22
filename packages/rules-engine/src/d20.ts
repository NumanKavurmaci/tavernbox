import type { Rng } from './rng.ts';

export type RollMode = 'normal' | 'advantage' | 'disadvantage';

/** Advantage and Disadvantage cancel each other, no matter how many sources there are. */
export function combineRollModes(hasAdvantage: boolean, hasDisadvantage: boolean): RollMode {
  if (hasAdvantage === hasDisadvantage) return 'normal';
  return hasAdvantage ? 'advantage' : 'disadvantage';
}

export interface D20Roll {
  mode: RollMode;
  /** Every d20 that was rolled: one normally, two with Advantage or Disadvantage. */
  rolls: number[];
  /** The die that counts. */
  natural: number;
  /** Dice that were replaced by a reroll (Halfling Luck), in the order they came up. */
  rerolled?: number[];
}

export interface D20Options {
  /** Halfling Luck: a die that shows 1 is rolled again and the new roll stands. */
  rerollOnes?: boolean;
}

export function rollD20(mode: RollMode, rng: Rng, options: D20Options = {}): D20Roll {
  const rerolled: number[] = [];
  const die = (): number => {
    const face = rng.die(20);
    if (face !== 1 || !options.rerollOnes) return face;
    rerolled.push(face);
    return rng.die(20);
  };
  const first = die();
  const extra = rerolled.length > 0 ? { rerolled } : {};
  if (mode === 'normal') return { mode, rolls: [first], natural: first, ...extra };
  const second = die();
  const natural = mode === 'advantage' ? Math.max(first, second) : Math.min(first, second);
  return { mode, rolls: [first, second], natural, ...(rerolled.length > 0 ? { rerolled } : {}) };
}

export interface D20TestInput extends D20Options {
  modifier: number;
  dc: number;
  mode?: RollMode;
}

export interface D20TestResult extends D20Roll {
  modifier: number;
  total: number;
  dc: number;
  success: boolean;
}

/** Ability check or saving throw: d20 + modifier, success when the total meets the DC. */
export function d20Test(input: D20TestInput, rng: Rng): D20TestResult {
  const roll = rollD20(input.mode ?? 'normal', rng, { rerollOnes: input.rerollOnes });
  const total = roll.natural + input.modifier;
  return { ...roll, modifier: input.modifier, total, dc: input.dc, success: total >= input.dc };
}

export interface AttackRollInput {
  attackBonus: number;
  armorClass: number;
  mode?: RollMode;
}

export interface AttackRollResult extends D20Roll {
  attackBonus: number;
  total: number;
  armorClass: number;
  hit: boolean;
  critical: boolean;
}

/** Attack roll: a natural 20 always hits and is a Critical Hit, a natural 1 always misses. */
export function attackRoll(input: AttackRollInput, rng: Rng): AttackRollResult {
  const roll = rollD20(input.mode ?? 'normal', rng);
  const total = roll.natural + input.attackBonus;
  const critical = roll.natural === 20;
  const hit = critical || (roll.natural !== 1 && total >= input.armorClass);
  return { ...roll, attackBonus: input.attackBonus, total, armorClass: input.armorClass, hit, critical };
}
