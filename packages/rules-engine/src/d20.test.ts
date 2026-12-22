import { describe, expect, it } from 'vitest';
import { abilityCheck, abilityModifier, proficiencyBonus, type CheckProfile } from './abilities.ts';
import { attackRoll, combineRollModes, d20Test } from './d20.ts';
import { fixedRng } from './rng.ts';

describe('d20Test', () => {
  it('succeeds when the total meets the DC', () => {
    expect(d20Test({ modifier: 5, dc: 15 }, fixedRng([10])).success).toBe(true);
    expect(d20Test({ modifier: 5, dc: 15 }, fixedRng([9])).success).toBe(false);
  });

  it('keeps the higher die with Advantage and the lower with Disadvantage', () => {
    expect(d20Test({ modifier: 0, dc: 10, mode: 'advantage' }, fixedRng([3, 17])).natural).toBe(17);
    expect(d20Test({ modifier: 0, dc: 10, mode: 'disadvantage' }, fixedRng([3, 17])).natural).toBe(3);
  });

  it('cancels Advantage against Disadvantage', () => {
    expect(combineRollModes(true, true)).toBe('normal');
    expect(combineRollModes(true, false)).toBe('advantage');
    expect(combineRollModes(false, true)).toBe('disadvantage');
  });
});

describe('attackRoll', () => {
  it('always hits and crits on a natural 20', () => {
    const result = attackRoll({ attackBonus: -5, armorClass: 30 }, fixedRng([20]));
    expect(result).toMatchObject({ hit: true, critical: true });
  });

  it('always misses on a natural 1', () => {
    expect(attackRoll({ attackBonus: 20, armorClass: 5 }, fixedRng([1])).hit).toBe(false);
  });

  it('compares the total with Armor Class otherwise', () => {
    expect(attackRoll({ attackBonus: 5, armorClass: 15 }, fixedRng([10])).hit).toBe(true);
    expect(attackRoll({ attackBonus: 5, armorClass: 16 }, fixedRng([10])).hit).toBe(false);
  });
});

describe('ability scores', () => {
  it('derives modifiers', () => {
    expect([1, 8, 10, 11, 15, 20, 30].map(abilityModifier)).toEqual([-5, -1, 0, 0, 2, 5, 10]);
  });

  it('derives the proficiency bonus from level', () => {
    expect([1, 4, 5, 8, 9, 12, 13, 16, 17, 20].map(proficiencyBonus)).toEqual([
      2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
    ]);
  });
});

describe('abilityCheck', () => {
  const lira: CheckProfile = {
    level: 5,
    abilities: { str: 16, dex: 12, con: 14, int: 10, wis: 8, cha: 13 },
    skillProficiencies: ['athletics', 'stealth'],
    skillExpertise: ['stealth'],
  };

  it('adds the ability modifier and proficiency', () => {
    const result = abilityCheck(lira, { skill: 'athletics', dc: 15 }, fixedRng([9]));
    expect(result).toMatchObject({ ability: 'str', modifier: 6, total: 15, success: true });
  });

  it('doubles proficiency with Expertise', () => {
    expect(abilityCheck(lira, { skill: 'stealth', dc: 10 }, fixedRng([1])).modifier).toBe(7);
  });

  it('leaves out proficiency for untrained skills', () => {
    expect(abilityCheck(lira, { skill: 'perception', dc: 10 }, fixedRng([10])).modifier).toBe(-1);
  });

  it('allows a raw ability check', () => {
    const result = abilityCheck(lira, { ability: 'con', dc: 12 }, fixedRng([10]));
    expect(result).toMatchObject({ ability: 'con', modifier: 2, success: true });
  });
});
