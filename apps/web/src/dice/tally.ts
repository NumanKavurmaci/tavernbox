import { abilityFullName, plainDamage, reasonName, signed } from '../labels.ts';
import type { LandedRoll, RollRequest } from '../model.ts';

/** One thing added to the die, in the order it is added. */
export interface Part {
  label: string;
  value: number;
  /** The sides of the die behind it, when it was rolled as well. */
  sides?: number;
}

const oneDie = /^[+-]?1?d(\d+)$/;

/** What the last question listed as bonuses. The result says only what they come to. */
let listed: Pick<RollRequest, 'characterId' | 'roll' | 'bonuses'> | null = null;
export const rememberBonuses = (request: RollRequest): void => {
  listed = request;
};

/** What will be added to the die, as the question lists it: numbers first, then the dice of others, like the result does. */
export function askedParts({ bonuses }: RollRequest): Array<{ label: string; text: string; sides?: number }> {
  const fixed = bonuses.flatMap(({ label, value }) => (value ? [{ label: reasonName(label), text: signed(value) }] : []));
  const dice = bonuses.flatMap(({ label, dice: rolled }) => {
    const sides = Number(oneDie.exec(rolled ?? '')?.[1]);
    return rolled ? [{ label: reasonName(label), text: plainDamage(rolled), ...(sides ? { sides } : {}) }] : [];
  });
  return [...fixed, ...dice];
}

const KINDS: Readonly<Record<string, RollRequest['roll']>> = { ability_check: 'check', saving_throw: 'save' };

/** What comes on top of the d20: each bonus by its name where the question named them, and the dice of others. */
export function partsOf(roll: LandedRoll): Part[] {
  const kind = roll.type === 'fight_roll' ? roll.roll : KINDS[roll.type];
  const bonuses = listed && listed.characterId === roll.characterId && listed.roll === kind ? listed.bonuses : [];
  const fixed = bonuses.flatMap(({ label, value }) => (value ? [{ label: reasonName(label), value }] : []));
  const named = fixed.length > 0 && fixed.reduce((sum, { value }) => sum + value, 0) === roll.modifier;
  const ability = 'ability' in roll && roll.ability ? abilityFullName(roll.ability) : 'Bonus';
  return [
    ...(named ? fixed : roll.modifier !== 0 ? [{ label: ability, value: roll.modifier }] : []),
    ...(roll.extra ?? []).filter(({ value }) => value !== 0).map(({ label, value }): Part => {
      const sides = Number(oneDie.exec(bonuses.find((bonus) => bonus.label === label)?.dice ?? '')?.[1]);
      return { label: reasonName(label), value, ...(sides && Math.abs(value) <= sides ? { sides } : {}) };
    }),
  ];
}
