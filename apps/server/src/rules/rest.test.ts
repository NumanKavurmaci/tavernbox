import {
  RestError,
  arcaneRecoveryBudget,
  characterCheck,
  characterSave,
  fixedRng,
  hurt,
  longRest,
  mend,
  shortRest,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { content, hero, noDice } from './helpers.ts';

describe('Short Rest', () => {
  it('spends Hit Point Dice and brings back Second Wind and Action Surge', () => {
    const lira = hero('lira', 3);
    lira.hp = 10;
    lira.resourcesUsed = { 'second-wind': 2, 'action-surge': 1 };
    // Two d10 Hit Point Dice: 4 + CON 2 and 7 + CON 2.
    const rest = shortRest(lira, content, fixedRng([4, 7]), { hitDice: 2 });
    expect(rest.hitDiceRolls).toEqual([6, 9]);
    expect(rest.character).toMatchObject({ hp: 25, hitDiceSpent: 2 });
    expect(rest.resourcesRecovered).toEqual({ 'second-wind': 1, 'action-surge': 1 });
    expect(rest.character.resourcesUsed).toMatchObject({ 'second-wind': 1, 'action-surge': 0 });
    expect(lira.hp).toBe(10); // the input is left alone
  });

  it('does not spend dice a character does not need, or have', () => {
    const doran = hero('doran');
    doran.hp = 9;
    const rest = shortRest(doran, content, fixedRng([8]), { hitDice: 1 });
    expect(rest.character).toMatchObject({ hp: 10, hitDiceSpent: 1 });
    expect(() => shortRest(rest.character, content, noDice, { hitDice: 1 })).toThrow(RestError);
  });

  it('recovers spell slots with Arcane Recovery once per Long Rest', () => {
    const tavi = hero('tavi', 3);
    tavi.slotsUsed = [3, 2];
    expect(arcaneRecoveryBudget(3)).toBe(2);
    const rest = shortRest(tavi, content, noDice, { slotRecovery: [2] });
    expect(rest.character.slotsUsed).toEqual([3, 1]);
    expect(() => shortRest(rest.character, content, noDice, { slotRecovery: [1] })).toThrow(/already used/);
    expect(() => shortRest(tavi, content, noDice, { slotRecovery: [2, 1] })).toThrow(/combined/);
    expect(() => shortRest(hero('maren'), content, noDice, { slotRecovery: [1] })).toThrow(/no feature that recovers spell slots/);
  });
});

describe('Long Rest', () => {
  it('restores Hit Points, Hit Point Dice, spell slots and features, and ends lasting spells', () => {
    const maren = hero('maren', 3);
    maren.hp = 3;
    maren.tempHp = 4;
    maren.hitDiceSpent = 2;
    maren.slotsUsed = [4, 1];
    maren.resourcesUsed = { 'channel-divinity': 2 };
    maren.longEffects = [{ id: 'aid', hpBonus: 5 }];
    const rest = longRest(maren, content);
    expect(rest.character).toMatchObject({ hp: 27, tempHp: 0, hitDiceSpent: 0, slotsUsed: [], resourcesUsed: {}, longEffects: [] });
    expect(rest.slotsRecovered).toEqual([1, 1, 1, 1, 2]);
    expect(rest.hpRegained).toBe(24);
  });

  it('gives a Human Heroic Inspiration and wakes a character who was down', () => {
    const lira = hero('lira');
    lira.hp = 0;
    lira.deathSaves = { successes: 1, failures: 2 };
    const rest = longRest(lira, content);
    expect(rest.character).toMatchObject({ hp: 12, heroicInspiration: 1, deathSaves: { successes: 0, failures: 0 } });
    const dead = hero('doran');
    dead.dead = true;
    expect(() => longRest(dead, content)).toThrow(RestError);
  });
});

describe('ability checks and saving throws from the sheet', () => {
  it('uses the sheet modifier, Expertise included', () => {
    const check = characterCheck(hero('doran'), content, { skill: 'stealth', dc: 15 }, fixedRng([8]));
    expect(check).toMatchObject({ ability: 'dex', skill: 'stealth', modifier: 7, total: 15, success: true });
  });

  it('rerolls a 1 for a Halfling', () => {
    const check = characterCheck(hero('doran'), content, { ability: 'str', dc: 10 }, fixedRng([1, 14]));
    expect(check).toMatchObject({ natural: 14, rerolled: [1], total: 13, success: true });
  });

  it('gives Disadvantage on Stealth in Chain Mail and Advantage on Athletics to a Champion', () => {
    const sneak = characterCheck(hero('lira'), content, { skill: 'stealth', dc: 10 }, fixedRng([15, 4]));
    expect(sneak).toMatchObject({ mode: 'disadvantage', natural: 4, disadvantage: ['Chain Mail'], success: false });
    const climb = characterCheck(hero('lira', 3), content, { skill: 'athletics', dc: 15 }, fixedRng([3, 12]));
    expect(climb).toMatchObject({ mode: 'advantage', natural: 12, advantage: ['Remarkable Athlete'], success: true });
  });

  it('adds Tactical Mind to a failed check and spends Second Wind only when it helps', () => {
    const lira = hero('lira', 2);
    // Perception +3: d20 5 = 8 against DC 12, then 1d10 = 6.
    const saved = characterCheck(lira, content, { skill: 'perception', dc: 12 }, fixedRng([5, 6]));
    expect(saved).toMatchObject({ total: 14, success: true, extra: [{ label: 'Tactical Mind', value: 6 }] });
    expect(saved.character.resourcesUsed['second-wind']).toBe(1);
    const wasted = characterCheck(lira, content, { skill: 'perception', dc: 12 }, fixedRng([5, 2]));
    expect(wasted).toMatchObject({ total: 10, success: false });
    expect(wasted.character.resourcesUsed['second-wind'] ?? 0).toBe(0);
    lira.settings.autoTacticalMind = false;
    expect(characterCheck(lira, content, { skill: 'perception', dc: 12 }, fixedRng([5])).extra).toEqual([]);
  });

  it('rolls saving throws with proficiency and species traits', () => {
    const save = characterSave(hero('maren'), content, { ability: 'con', dc: 12, against: ['poisoned'] }, fixedRng([4, 11]));
    expect(save).toMatchObject({ mode: 'advantage', natural: 11, modifier: 2, total: 13, success: true });
    expect(characterSave(hero('maren'), content, { ability: 'wis', dc: 15 }, fixedRng([9]))).toMatchObject({ modifier: 5, success: false });
  });
});

describe('damage and healing outside combat', () => {
  it('takes Temporary Hit Points first and never heals above the maximum', () => {
    const lira = hero('lira');
    lira.tempHp = 3;
    const fall = hurt(lira, content, 7);
    expect(fall.character).toMatchObject({ hp: 8, tempHp: 0 });
    expect(fall.down).toBe(false);
    expect(mend(fall.character, content, 20)).toMatchObject({ healed: 4, character: { hp: 12 } });
    expect(hurt(lira, content, 15)).toMatchObject({ down: true, character: { hp: 0, dead: false } });
    expect(hurt(lira, content, 40).character.dead).toBe(true);
  });
});
