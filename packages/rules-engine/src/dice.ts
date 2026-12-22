import type { Rng } from './rng.ts';

export interface DiceTerm {
  count: number;
  sides: number;
  sign: 1 | -1;
}

export interface DiceExpression {
  terms: DiceTerm[];
  /** Sum of the flat numbers in the expression. */
  modifier: number;
}

export interface DiceTermRoll extends DiceTerm {
  rolls: number[];
  /** Signed sum of this term's dice. */
  subtotal: number;
}

export interface DiceRollResult {
  /** Normalized expression, for example "2d6+3". */
  expression: string;
  terms: DiceTermRoll[];
  modifier: number;
  total: number;
}

export const MAX_DICE_PER_TERM = 100;
export const MAX_SIDES = 1000;
export const MAX_TERMS = 20;

export class DiceSyntaxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DiceSyntaxError';
  }
}

const TOKEN = /([+-]?)(?:(\d*)d(\d+)|(\d+))/gy;

/** Parses expressions such as "d20", "2d6+3" or "1d8+1d4-1". */
export function parseDice(input: string): DiceExpression {
  // Spaces are allowed only around + and -, so "2d6 3" is not read as "2d63".
  const source = input.trim().replace(/\s*([+-])\s*/g, '$1').toLowerCase();
  if (source.length === 0) throw new DiceSyntaxError('Empty dice expression');
  if (/\s/.test(source)) throw new DiceSyntaxError(`Unexpected space in "${input}"`);

  const terms: DiceTerm[] = [];
  let modifier = 0;
  let position = 0;
  let tokens = 0;
  TOKEN.lastIndex = 0;

  while (position < source.length) {
    TOKEN.lastIndex = position;
    const match = TOKEN.exec(source);
    if (!match) {
      throw new DiceSyntaxError(`Cannot read "${source.slice(position)}" in "${input}"`);
    }
    const [text, signText, countText, sidesText, flatText] = match;
    if (tokens > 0 && signText === '') {
      throw new DiceSyntaxError(`Missing + or - before "${text}" in "${input}"`);
    }
    if (++tokens > MAX_TERMS) throw new DiceSyntaxError(`Too many terms in "${input}"`);
    const sign = signText === '-' ? -1 : 1;

    if (sidesText !== undefined) {
      const count = countText ? Number(countText) : 1;
      const sides = Number(sidesText);
      if (count < 1 || count > MAX_DICE_PER_TERM) {
        throw new DiceSyntaxError(`Dice count must be 1-${MAX_DICE_PER_TERM}, got ${count}`);
      }
      if (sides < 2 || sides > MAX_SIDES) {
        throw new DiceSyntaxError(`Die sides must be 2-${MAX_SIDES}, got ${sides}`);
      }
      terms.push({ count, sides, sign });
    } else {
      modifier += sign * Number(flatText);
    }
    position += text.length;
  }

  if (!Number.isSafeInteger(modifier)) throw new DiceSyntaxError(`Modifier too large in "${input}"`);
  return { terms, modifier };
}

export function formatDice(expression: DiceExpression): string {
  let out = '';
  for (const term of expression.terms) {
    const sign = term.sign === -1 ? '-' : out === '' ? '' : '+';
    out += `${sign}${term.count}d${term.sides}`;
  }
  if (expression.modifier !== 0 || out === '') {
    const sign = expression.modifier < 0 ? '-' : out === '' ? '' : '+';
    out += `${sign}${Math.abs(expression.modifier)}`;
  }
  return out;
}

export function rollDice(input: string | DiceExpression, rng: Rng): DiceRollResult {
  const expression = typeof input === 'string' ? parseDice(input) : input;
  let total = expression.modifier;
  const terms = expression.terms.map((term): DiceTermRoll => {
    const rolls = Array.from({ length: term.count }, () => rng.die(term.sides));
    const subtotal = term.sign * rolls.reduce((sum, face) => sum + face, 0);
    total += subtotal;
    return { ...term, rolls, subtotal };
  });
  return { expression: formatDice(expression), terms, modifier: expression.modifier, total };
}
