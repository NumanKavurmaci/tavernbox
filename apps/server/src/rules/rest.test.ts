import {
  RestError,
  SKILLS,
  SKILL_ABILITY,
  arcaneRecoveryBudget,
  changeRestChoices,
  characterCheck,
  characterSave,
  fixedRng,
  hurt,
  longRest,
  mend,
  sheetOf,
  shortRest,
  type Character,
  type SheetCheckInput,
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

describe('tool proficiency', () => {
  // Nira, a Ranger who was a Criminal: proficient with Thieves' Tools and in Sleight of Hand, not in Arcana.
  const nira = (level = 1) => hero('nira', level);
  const check = (character: Character, input: Omit<SheetCheckInput, 'dc'>, faces: number[] = [10]) => characterCheck(character, content, { dc: 15, ...input }, fixedRng(faces));

  it('adds the Proficiency Bonus to a check made with a tool the character is proficient with', () => {
    const sheet = sheetOf(nira(), content);
    expect(sheet.tools).toContain('thieves-tools');
    expect(sheet.skillProficiencies).not.toContain('arcana');
    const plain = check(nira(), { ability: 'dex' });
    const tooled = check(nira(), { ability: 'dex', tool: 'thieves-tools' });
    expect(tooled).toMatchObject({ modifier: plain.modifier + sheet.proficiencyBonus, mode: 'normal', tool: 'thieves-tools' });
    // With a skill she is not proficient in, the tool still counts.
    expect(check(nira(), { skill: 'arcana', tool: 'thieves-tools' }).modifier).toBe(check(nira(), { skill: 'arcana' }).modifier + sheet.proficiencyBonus);
  });

  it('gives Advantage instead where the skill is a proficiency too: the bonus counts once', () => {
    expect(sheetOf(nira(), content).skillProficiencies).toContain('sleight-of-hand');
    const plain = check(nira(), { skill: 'sleight-of-hand' });
    const tooled = check(nira(), { skill: 'sleight-of-hand', tool: 'thieves-tools' }, [4, 16]);
    expect(tooled).toMatchObject({ modifier: plain.modifier, mode: 'advantage', natural: 16, advantage: ["Thieves' Tools"] });
  });

  it('does nothing for one who is not proficient with the tool, and refuses what is no tool', () => {
    expect(sheetOf(hero('lira'), content).tools).not.toContain('thieves-tools');
    const plain = check(hero('lira'), { ability: 'dex' });
    expect(check(hero('lira'), { ability: 'dex', tool: 'thieves-tools' })).toMatchObject({ modifier: plain.modifier, mode: 'normal', advantage: [] });
    expect(() => check(nira(), { ability: 'dex', tool: 'crowbar' })).toThrow(/is not a tool/);
  });

  it('fills up Jack of All Trades and counts for Reliable Talent', () => {
    // Melis, a Bard at level 2 with a lute: half the bonus is in every skill she lacks, the instrument makes it whole.
    const melis = hero('melis', 2);
    const sheet = sheetOf(melis, content);
    const instrument = sheet.tools[0]!;
    const skill = SKILLS.find((id) => !sheet.skillProficiencies.includes(id))!;
    expect(check(melis, { skill, tool: instrument }).modifier).toBe(sheet.abilityModifiers[SKILL_ABILITY[skill]] + sheet.proficiencyBonus);
    // Doran, a Rogue of level 7, treats a 3 on the d20 as a 10 with his tools, whatever the ability.
    const reliable = check(hero('doran', 7), { ability: 'int', tool: 'thieves-tools' }, [3]);
    expect(reliable.extra).toContainEqual({ label: 'Reliable Talent', value: 7 });
    expect(check(hero('doran', 7), { ability: 'int' }, [3]).extra).toEqual([]);
  });
});

describe('Weapon Mastery after a Long Rest', () => {
  // Korg, a Barbarian: Greataxe and Handaxe. Weapon drills swap one of them.
  const korg = () => hero('korg');

  it('lets one weapon of the list change, once, after a Long Rest', () => {
    expect(korg().build.weaponMasteries).toEqual(['greataxe', 'handaxe']);
    expect(() => changeRestChoices(korg(), content, { weaponMasteries: ['greataxe', 'javelin'] })).toThrow(/after a rest/);
    expect(shortRest(korg(), content, noDice).character.restChoices).toBeUndefined();
    const rested = longRest(korg(), content).character;
    expect(rested.restChoices).toEqual(['weaponMasteries']);
    const drilled = changeRestChoices(rested, content, { weaponMasteries: ['greataxe', 'javelin'] });
    expect(sheetOf(drilled, content).weaponMasteries).toEqual(['greataxe', 'javelin']);
    expect(drilled.restChoices).toBeUndefined();
    expect(() => changeRestChoices(drilled, content, { weaponMasteries: ['greataxe', 'handaxe'] })).toThrow(/after a rest/);
  });

  it('refuses more than one swap, a list of the wrong length and a weapon the class is not trained with', () => {
    const rested = longRest(korg(), content).character;
    const refuse = (weapons: string[]) => () => changeRestChoices(rested, content, { weaponMasteries: weapons });
    expect(refuse(['javelin', 'maul'])).toThrow(/changes one Weapon Mastery choice/);
    expect(refuse(['greataxe', 'handaxe', 'javelin'])).toThrow(/Choose 2 different weapons/);
    expect(refuse(['greataxe', 'greataxe'])).toThrow(/Choose 2 different weapons/);
    expect(refuse(['greataxe', 'club-of-nothing'])).toThrow(/not a weapon with a mastery property/);
    // Doran, a Rogue, is not trained with a Greataxe.
    const doran = longRest(hero('doran'), content).character;
    expect(() => changeRestChoices(doran, content, { weaponMasteries: [doran.build.weaponMasteries![0]!, 'greataxe'] })).toThrow(/not proficient with Greataxe/);
    // The refused choice stays open.
    expect(rested.restChoices).toEqual(['weaponMasteries']);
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
