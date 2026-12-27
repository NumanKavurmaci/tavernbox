import { afflict, applyCombatant, autoTurn, cannotAct, characterCheck, characterSave, characterView, currentId, deriveSheet, distanceFeet, effectiveSpeed, exhaust, fixedRng, heal, hitPointMaximum, hurt, isActive, KNOCKED_OUT, lieInWait, longRest, mayHarm, outsideCasts, partsFor, partyAtRest, raiseDead, relieve, shortRest, spanOf, tire, turnOptions, type Character, type Combatant, type Ctx } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, walkTo, wall, who } from './board-helpers.ts';
import { act, arena, content, d20s, eventsOf, hero, hit, monster, noDice, pc, turnOf } from './helpers.ts';

/** Poisoned outside a fight: a save says what failing does, and the rules apply it. */

const poisoned = (character: Character, ends: 'short' | 'long' | 'cure' = 'cure'): Character => ({ ...character, conditions: [{ id: 'poisoned', source: 'zehirli iğne', ends }] });
const venom = { damage: { dice: '2d6', type: 'poison', half: true }, condition: 'poisoned', hours: 24 } as const;

describe('A saving throw with a consequence', () => {
  it('deals the damage and gives the condition on a failure', () => {
    const lira = hero('lira', 3);
    // d20 3 + 4 misses DC 15; 2d6 comes up 4 and 5.
    const save = characterSave(lira, content, { ability: 'con', dc: 15, onFail: venom, source: 'zehirli iğne' }, fixedRng([3, 4, 5]));
    expect(save).toMatchObject({ success: false, outcome: { damage: { rolled: 9, taken: 9, type: 'poison', resisted: false, down: false }, condition: { id: 'poisoned', ends: 'cure', applied: true } } });
    expect(save.character.hp).toBe(lira.hp - 9);
    expect(save.character.conditions).toEqual([{ id: 'poisoned', source: 'zehirli iğne', ends: 'cure' }]);
    expect(lira.conditions).toBeUndefined(); // the input is left alone
    expect(characterView(save.character, content).conditions).toEqual(save.character.conditions);
  });

  it('halves the damage and spares the condition on a success', () => {
    const lira = hero('lira', 3);
    const save = characterSave(lira, content, { ability: 'con', dc: 15, onFail: venom }, fixedRng([18, 4, 5]));
    expect(save).toMatchObject({ success: true, outcome: { damage: { rolled: 9, taken: 4 } } });
    expect(save.outcome?.condition).toBeUndefined();
    expect(save.character.conditions).toBeUndefined();
    // Without `half` a success costs nothing, and no damage die is rolled.
    const spared = characterSave(lira, content, { ability: 'dex', dc: 5, onFail: { damage: { dice: '2d10', type: 'fire' } } }, fixedRng([18]));
    expect(spared.outcome).toEqual({});
    expect(spared.character.hp).toBe(lira.hp);
  });

  it('gives a Dwarf Advantage on the save and Resistance to the damage', () => {
    const korg = hero('korg');
    const save = characterSave(korg, content, { ability: 'con', dc: 15, onFail: venom }, fixedRng([2, 5, 6, 6]));
    expect(save).toMatchObject({ mode: 'advantage', advantage: ['species trait'], success: false, outcome: { damage: { rolled: 12, taken: 6, resisted: true } } });
  });

  it('leaves alone a character who is immune', () => {
    const yaren = hero('yaren', 10);
    expect(deriveSheet(yaren.build, content).conditionImmunities).toContain('poisoned');
    const save = characterSave(yaren, content, { ability: 'con', dc: 30, onFail: { condition: 'poisoned' } }, fixedRng([2, 2]));
    expect(save.outcome).toEqual({ condition: { id: 'poisoned', ends: 'short', applied: false, immune: true } });
    expect(save.character.conditions).toBeUndefined();
  });

  it('knocks out but does not kill, short of massive damage', () => {
    const tavi = hero('tavi');
    const save = characterSave(tavi, content, { ability: 'con', dc: 15, onFail: { damage: { dice: '2d6' }, condition: 'poisoned' } }, fixedRng([2, 5, 5]));
    expect(save.outcome).toMatchObject({ damage: { taken: 10, hp: 0, down: true, dead: false }, condition: { applied: true } });
    expect(save.character).toMatchObject({ hp: 0, dead: false });
  });
});

describe('The Poisoned condition between fights', () => {
  it('does not stack: the one that lasts longer stays', () => {
    const lira = poisoned(hero('lira'), 'long');
    const sheet = deriveSheet(lira.build, content);
    expect(afflict(lira, sheet, { id: 'poisoned', source: 'örümcek', ends: 'short' })).toBe(false);
    expect(lira.conditions).toEqual([{ id: 'poisoned', source: 'zehirli iğne', ends: 'long' }]);
    expect(afflict(lira, sheet, { id: 'poisoned', source: 'kadeh', ends: 'cure' })).toBe(true);
    expect(lira.conditions).toEqual([{ id: 'poisoned', source: 'kadeh', ends: 'cure' }]);
    // Only the conditions the rules follow outside a fight are kept.
    expect(afflict(lira, sheet, { id: 'prone', source: 'x', ends: 'cure' })).toBe(false);
  });

  it('gives Disadvantage on ability checks and leaves saving throws alone', () => {
    const lira = poisoned(hero('lira'));
    const check = characterCheck(lira, content, { skill: 'athletics', dc: 10 }, fixedRng([15, 4]));
    expect(check).toMatchObject({ mode: 'disadvantage', disadvantage: ['Poisoned'], natural: 4 });
    expect(characterSave(lira, content, { ability: 'str', dc: 10 }, fixedRng([15]))).toMatchObject({ mode: 'normal', disadvantage: [] });
  });

  it('ends with the rest its hours fit into', () => {
    expect([1, 2, 8, 9, 24].map(spanOf)).toEqual(['short', 'long', 'long', 'cure', 'cure']);
    const hour = shortRest(poisoned(hero('lira'), 'short'), content, noDice);
    expect(hour.conditionsEnded).toEqual(['poisoned']);
    expect(hour.character.conditions).toBeUndefined();
    const day = poisoned(hero('lira'), 'long');
    expect(shortRest(day, content, noDice)).toMatchObject({ conditionsEnded: [], character: { conditions: day.conditions } });
    expect(longRest(day, content, noDice).conditionsEnded).toEqual(['poisoned']);
    const worse = poisoned(hero('lira'), 'cure');
    expect(longRest(worse, content, noDice)).toMatchObject({ conditionsEnded: [], character: { conditions: worse.conditions } });
  });

  it('comes into a fight and is still there after it', () => {
    const lira = poisoned(hero('lira', 3));
    const enc = arena([pc(lira), monster('goblin-warrior', 'g1', 'far')]);
    expect(enc.combatants.lira!.conditions).toEqual([{ id: 'poisoned', source: 'zehirli iğne', lasting: 'cure' }]);
    expect(applyCombatant(lira, enc.combatants.lira!).conditions).toEqual(lira.conditions);
  });

  it('is cured in a fight for good, and a fight\'s passing conditions end with it', () => {
    const lira = poisoned(hero('lira', 3));
    const maren = hero('maren', 3);
    const enc = arena([pc(maren), pc(lira), monster('goblin-warrior', 'g1', 'far')]);
    const cured = act(enc, { type: 'cast', actorId: 'maren', spell: 'lesser-restoration', targets: ['lira'] }).encounter;
    expect(applyCombatant(lira, cured.combatants.lira!).conditions).toBeUndefined();
    // Poisoned to the end of a turn is gone with the fight; a sting that works for an hour is not.
    const stung = structuredClone(enc.combatants.lira!);
    stung.conditions = [{ id: 'poisoned', source: 'hand-of-harm', until: { at: 'end', of: 'g1', turns: 1 } }, { id: 'prone', source: 'x', lasting: 'cure' }];
    expect(applyCombatant(hero('lira', 3), stung).conditions).toBeUndefined();
    stung.conditions = [{ id: 'poisoned', source: 'Sting', lasting: 'short' }];
    expect(applyCombatant(hero('lira', 3), stung).conditions).toEqual([{ id: 'poisoned', source: 'Sting', ends: 'short' }]);
  });

  it('reads how long a monster\'s poison lasts from its stat block', () => {
    const sting = content.monster('pseudodragon')!.actions!.find((action) => action.name === 'Sting')!;
    // "Failure by 5 or More: While Poisoned, the target also has the Unconscious condition, which ends early if the target takes damage".
    expect(sting.effects).toEqual([{ conditions: [{ id: 'poisoned', hours: 1 }, { id: 'unconscious', hours: 1, rides: 'poisoned', by: 5, endsOnDamage: true }] }]);
  });
});

/** A poison of the rules as a saving throw takes it. */
const poison = (name: string) => {
  const { ability, dc, onFail } = content.poison!(name)!;
  return { ability, dc, onFail, source: name };
};
const full = (character: Character): number => hitPointMaximum(deriveSheet(character.build, content), character.longEffects);

describe('Conditions that hold while another does', () => {
  it('Malice blinds for as long as it poisons', () => {
    // Lira: d20 3 + 4 misses DC 15.
    const save = characterSave(hero('lira', 3), content, poison('Malice'), fixedRng([3]));
    expect(save.outcome).toEqual({ condition: { id: 'poisoned', ends: 'short', applied: true, immune: false }, also: ['blinded'] });
    expect(save.character.conditions).toEqual([
      { id: 'poisoned', source: 'Malice', ends: 'short' },
      { id: 'blinded', source: 'Malice', ends: 'short', rides: 'poisoned' },
    ]);
    // Whatever ends Poisoned ends the blindness with it.
    const cured = structuredClone(save.character);
    expect(relieve(cured, (condition) => condition.id === 'poisoned').map((condition) => condition.id)).toEqual(['poisoned', 'blinded']);
    expect(cured.conditions).toBeUndefined();
    expect(shortRest(save.character, content, noDice).conditionsEnded).toEqual(['poisoned', 'blinded']);
    // Ending the blindness alone leaves the poison.
    const seeing = structuredClone(save.character);
    relieve(seeing, (condition) => condition.id === 'blinded');
    expect(seeing.conditions).toEqual([{ id: 'poisoned', source: 'Malice', ends: 'short' }]);
  });

  it('Oil of Taggit puts a creature to sleep until it is hurt', () => {
    const asleep = characterSave(hero('lira', 3), content, poison('Oil of Taggit'), fixedRng([3])).character;
    expect(asleep.conditions).toEqual([
      { id: 'poisoned', source: 'Oil of Taggit', ends: 'cure' },
      { id: 'unconscious', source: 'Oil of Taggit', ends: 'cure', rides: 'poisoned', wakes: true },
    ]);
    // Unconscious: nothing can be attempted, and Strength and Dexterity saves fail without a die.
    expect(cannotAct(asleep)).toBe('Unconscious');
    expect(() => characterCheck(asleep, content, { skill: 'perception', dc: 10 }, noDice)).toThrow(/Lira is Unconscious and cannot attempt anything/);
    expect(characterSave(asleep, content, { ability: 'dex', dc: 5 }, noDice)).toMatchObject({ success: false, rolls: [], total: 0, extra: [{ label: 'Unconscious: fails automatically', value: 0 }] });
    expect(characterSave(asleep, content, { ability: 'con', dc: 5 }, fixedRng([10])).success).toBe(true);
    // Damage wakes the sleeper, and the poison is still in the blood.
    expect(hurt(asleep, content, 0).character.conditions).toHaveLength(2);
    expect(hurt(asleep, content, 1).character.conditions).toEqual([{ id: 'poisoned', source: 'Oil of Taggit', ends: 'cure' }]);
    const burnt = characterSave(asleep, content, { ability: 'dex', dc: 12, onFail: { damage: { dice: '1d6', type: 'fire' } } }, fixedRng([4]));
    expect(burnt).toMatchObject({ success: false, outcome: { damage: { taken: 4 } }, character: { hp: asleep.hp - 4, conditions: [{ id: 'poisoned' }] } });
  });

  it("Spider's Sting knocks out only on a save missed by 5 or more", () => {
    // DC 13 with +4: a 5 misses by 4, a 4 by 5.
    const near = characterSave(hero('lira', 3), content, poison("Spider's Sting"), fixedRng([5]));
    expect(near.outcome).toEqual({ condition: { id: 'poisoned', ends: 'short', applied: true, immune: false } });
    const far = characterSave(hero('lira', 3), content, poison("Spider's Sting"), fixedRng([4]));
    expect(far.outcome?.also).toEqual(['unconscious']);
    expect(far.character.conditions?.[1]).toEqual({ id: 'unconscious', source: "Spider's Sting", ends: 'short', rides: 'poisoned', wakes: true });
  });

  it('comes into a fight with what it rides on, and leaves it the same', () => {
    const asleep = characterSave(hero('lira', 3), content, poison('Oil of Taggit'), fixedRng([3])).character;
    const maren = hero('maren', 3);
    const enc = arena([pc(maren), pc(asleep), monster('goblin-warrior', 'g1', 'far')]);
    expect(enc.combatants.lira!.conditions).toEqual([
      { id: 'poisoned', source: 'Oil of Taggit', lasting: 'cure' },
      { id: 'unconscious', source: 'Oil of Taggit', lasting: 'cure', endsOnDamage: true, rides: 'poisoned' },
    ]);
    expect(applyCombatant(asleep, enc.combatants.lira!).conditions).toEqual(asleep.conditions);
    // Lesser Restoration ends Poisoned, and the sleep that held only while it did.
    const cured = act(enc, { type: 'cast', actorId: 'maren', spell: 'lesser-restoration', targets: ['lira'], choice: 'poisoned' }).encounter;
    expect(cured.combatants.lira!.conditions).toEqual([]);
    expect(applyCombatant(asleep, cured.combatants.lira!).conditions).toBeUndefined();
  });

  it("a pseudodragon's sting does the same in a fight", () => {
    const stung = (save: number) => act(arena([monster('pseudodragon', 'm', 'near'), pc(hero('lira', 5))]), { type: 'special', actorId: 'm', action: 'Sting', targets: ['lira'] }, d20s([save])).encounter.combatants.lira!.conditions;
    // DC 12 with +5: a 5 misses by 2, a 2 by 5.
    expect(stung(5)).toMatchObject([{ id: 'poisoned', lasting: 'short' }]);
    expect(stung(2)).toMatchObject([{ id: 'poisoned', lasting: 'short' }, { id: 'unconscious', lasting: 'short', rides: 'poisoned', endsOnDamage: true }, { id: 'prone' }]);
  });
});

describe('Poisons that ask for the save again', () => {
  it('Burnt Othur Fumes burn turn after turn until three saves are made', () => {
    const lira = hero('lira', 3);
    // DC 13 with +4. Failed: 3d6 = 6. Then: failed (1d6 = 4), made, failed (1d6 = 1), made, made.
    const save = characterSave(lira, content, poison('Burnt Othur Fumes'), fixedRng([3, 2, 2, 2, 3, 4, 12, 2, 1, 15, 20]));
    expect(save.outcome).toEqual({
      damage: { rolled: 6, taken: 6, type: 'poison', resisted: false, hp: lira.hp - 6, down: false, dead: false },
      played: { rounds: 5, failures: 2, damage: 5, conditions: [], hp: lira.hp - 11, down: false, dead: false },
    });
    expect(save.character).toMatchObject({ hp: lira.hp - 11 });
    expect(save.character.conditions).toBeUndefined();
    // A save made at once spares everything.
    expect(characterSave(lira, content, poison('Burnt Othur Fumes'), fixedRng([15])).outcome).toEqual({});
  });

  it('Crawler Mucus paralyzes for the rounds it takes to shake it off, a minute at most', () => {
    const lira = hero('lira', 3);
    const save = characterSave(lira, content, poison('Crawler Mucus'), fixedRng([3, 2, 9]));
    expect(save.outcome).toEqual({ played: { rounds: 2, failures: 1, damage: 0, conditions: ['poisoned', 'paralyzed'], hp: lira.hp, down: false, dead: false } });
    expect(save.character.conditions).toBeUndefined();
    expect(characterSave(lira, content, poison('Crawler Mucus'), fixedRng([3, ...Array.from({ length: 10 }, () => 2)])).outcome?.played).toMatchObject({ rounds: 10, failures: 10 });
    // One who is down already goes through it all the same; turn by turn damage has nobody left to burn.
    const down = { ...lira, hp: 0 };
    expect(characterSave(down, content, poison('Crawler Mucus'), fixedRng([3, 2, 9])).outcome?.played).toMatchObject({ rounds: 2, conditions: ['poisoned', 'paralyzed'], down: false });
    expect(characterSave(down, content, poison('Burnt Othur Fumes'), fixedRng([3, 2, 2, 2, 2, 2, 2])).outcome).not.toHaveProperty('played');
    // Immune to Poisoned: nothing of it happens, and no repeat is rolled.
    expect(characterSave(hero('yaren', 10), content, poison('Crawler Mucus'), fixedRng([2, 2])).outcome).toEqual({ condition: { id: 'poisoned', ends: 'short', applied: false, immune: true } });
  });

  it('Pale Tincture asks for a save with every day, and seven successes end it', () => {
    const lira = hero('lira', 3);
    // DC 16: failed, 1d6 = 4.
    const sick = characterSave(lira, content, poison('Pale Tincture'), fixedRng([3, 4])).character;
    expect(sick.conditions).toEqual([{ id: 'poisoned', source: 'Pale Tincture', ends: 'cure', daily: { ability: 'con', dc: 16, left: 7, damage: { dice: '1d6', type: 'poison' } } }]);
    // The players see the condition, not the DC behind it.
    expect(characterView(sick, content).conditions).toEqual([{ id: 'poisoned', source: 'Pale Tincture', ends: 'cure' }]);
    // A failed day costs Hit Points the rest had just given back.
    const bad = longRest(sick, content, fixedRng([2, 5]));
    expect(bad.lingering).toEqual([{ source: 'Pale Tincture', ability: 'con', dc: 16, natural: 2, total: 6, success: false, damage: { taken: 5, type: 'poison', hp: full(lira) - 5, down: false, dead: false }, ended: false }]);
    expect(bad.character).toMatchObject({ hp: full(lira) - 5, conditions: [{ daily: { left: 7 } }] });
    // A day's success counts down, and the seventh ends the poison.
    const good = longRest(sick, content, fixedRng([15]));
    expect(good.lingering).toEqual([{ source: 'Pale Tincture', ability: 'con', dc: 16, natural: 15, total: 19, success: true, ended: false }]);
    expect(good.character).toMatchObject({ hp: full(lira), conditions: [{ daily: { left: 6 } }] });
    const last = structuredClone(sick);
    last.conditions![0]!.daily!.left = 1;
    const over = longRest(last, content, fixedRng([15]));
    expect(over.lingering).toMatchObject([{ success: true, ended: true }]);
    expect(over.character.conditions).toBeUndefined();
    // The fight carries the saves that are still to come.
    const enc = arena([pc(sick), monster('goblin-warrior', 'g1', 'far')]);
    expect(applyCombatant(sick, enc.combatants.lira!).conditions).toEqual(sick.conditions);
  });

  it('Torpor lasts the hours its dice say and halves the Speed', () => {
    // DC 15: failed; 4d6 = 14 hours.
    const save = characterSave(hero('lira', 3), content, poison('Torpor'), fixedRng([3, 2, 3, 4, 5]));
    expect(save.outcome).toEqual({ condition: { id: 'poisoned', ends: 'cure', applied: true, immune: false, hours: 14 } });
    expect(save.character.conditions).toEqual([{ id: 'poisoned', source: 'Torpor', ends: 'cure', slows: true }]);
    expect(characterSave(hero('lira', 3), content, poison('Torpor'), fixedRng([3, 1, 1, 1, 1])).outcome?.condition).toMatchObject({ ends: 'long', hours: 4 });
    const brisk = arena([pc(hero('lira', 3)), monster('goblin-warrior', 'g1', 'far')]).combatants.lira!;
    const torpid = arena([pc(save.character), monster('goblin-warrior', 'g1', 'far')]).combatants.lira!;
    expect(effectiveSpeed(torpid)).toBe(Math.floor(effectiveSpeed(brisk) / 2));
    expect(applyCombatant(save.character, torpid).conditions).toEqual(save.character.conditions);
  });
});

describe('Midnight Tears', () => {
  const carrier = (): Character => lieInWait(hero('lira', 3), content, poison('Midnight Tears')).character;

  it('is in the blood without a roll, and nothing shows', () => {
    const taken = lieInWait(hero('lira', 3), content, poison('Midnight Tears'));
    expect(taken.taken).toBe(true);
    expect(taken.character.conditions).toEqual([{ id: 'poisoned', source: 'Midnight Tears', ends: 'cure', latent: { ability: 'con', dc: 17, damage: { dice: '9d6', type: 'poison', half: true } } }]);
    expect(characterView(taken.character, content).conditions).toBeUndefined();
    expect(characterCheck(taken.character, content, { skill: 'perception', dc: 10 }, fixedRng([12]))).toMatchObject({ mode: 'normal', disadvantage: [] });
    expect(lieInWait(hero('yaren', 10), content, poison('Midnight Tears'))).toMatchObject({ taken: false });
    // A rest that ends an hour's poison does not touch it.
    expect(shortRest(taken.character, content, noDice).character.conditions).toEqual(taken.character.conditions);
  });

  it('strikes when the day turns: the Long Rest asks for the save', () => {
    const lira = carrier();
    // 18 + 4 makes DC 17: half of 9d6 = 9.
    const night = longRest(lira, content, fixedRng([18, 1, 1, 1, 1, 1, 1, 1, 1, 1]));
    expect(night.lingering).toEqual([{ source: 'Midnight Tears', ability: 'con', dc: 17, natural: 18, total: 22, success: true, damage: { taken: 4, type: 'poison', hp: full(lira) - 4, down: false, dead: false }, ended: true }]);
    expect(night.character.conditions).toBeUndefined();
    const worse = longRest(lira, content, fixedRng([2, 3, 3, 3, 3, 3, 3, 3, 3, 3]));
    expect(worse.lingering).toMatchObject([{ success: false, damage: { taken: 27 }, ended: true }]);
  });

  it('does nothing in a fight, and whatever ends Poisoned there undoes it', () => {
    const lira = carrier();
    const enc = arena([pc(hero('maren', 3)), pc(lira), monster('goblin-warrior', 'g1', 'far')]);
    expect(enc.combatants.lira!.conditions).toEqual([]);
    expect(applyCombatant(lira, enc.combatants.lira!).conditions).toEqual(lira.conditions);
    const cured = act(enc, { type: 'cast', actorId: 'maren', spell: 'lesser-restoration', targets: ['lira'], choice: 'poisoned' }).encounter;
    expect(applyCombatant(lira, cured.combatants.lira!).conditions).toBeUndefined();
  });
});

describe('A character who cannot act', () => {
  it('is one at 0 Hit Points, dead, or held by a condition that takes its actions', () => {
    const lira = hero('lira', 3);
    expect(cannotAct(lira)).toBeUndefined();
    expect(cannotAct({ ...lira, hp: 0 })).toBe('unconscious at 0 Hit Points');
    expect(cannotAct({ ...lira, hp: 0, dead: true })).toBe('dead');
    expect(cannotAct({ ...lira, conditions: [{ id: 'paralyzed', source: 'x', ends: 'cure' }] })).toBe('Paralyzed');
    expect(cannotAct({ ...lira, conditions: [{ id: 'blinded', source: 'x', ends: 'cure' }] })).toBeUndefined();
    expect(() => characterCheck({ ...lira, hp: 0 }, content, { skill: 'perception', dc: 10 }, noDice)).toThrow(/unconscious at 0 Hit Points and cannot attempt anything/);
  });
});

describe('Antitoxin', () => {
  it('keeps working after the fight, until the next rest', () => {
    const lira = { ...hero('lira', 3), inventory: [...hero('lira', 3).inventory, { index: 'antitoxin', count: 1 }] };
    const drunk = act(arena([pc(lira), monster('goblin-warrior', 'g1', 'far')]), { type: 'item', actorId: 'lira', item: 'antitoxin' }).encounter;
    const after = applyCombatant(lira, drunk.combatants.lira!);
    expect(after.longEffects).toEqual([{ id: 'antitoxin' }]);
    expect(characterSave(after, content, { ability: 'con', dc: 10, onFail: { condition: 'poisoned' } }, fixedRng([3, 12]))).toMatchObject({ mode: 'advantage', advantage: ['Antitoxin'], success: true });
    // It helps only against poison.
    expect(characterSave(after, content, { ability: 'con', dc: 10 }, fixedRng([12])).mode).toBe('normal');
    expect(shortRest(after, content, noDice).character.longEffects).toEqual([]);
  });
});

describe('Exhaustion', () => {
  const tired = (character: Character, level: number): Character => ({ ...character, exhaustion: level });
  const march = { exhaustion: 1 } as const;

  it('takes 2 from every d20 Test and 5 feet of Speed for each level, in a fight and out of one', () => {
    const fresh = hero('lira', 5);
    const lira = tired(fresh, 2);
    const check = characterCheck(lira, content, { skill: 'athletics', dc: 10 }, d20s([10, 10]));
    expect(check.modifier).toBe(characterCheck(fresh, content, { skill: 'athletics', dc: 10 }, d20s([10, 10])).modifier - 4);
    const save = characterSave(lira, content, { ability: 'con', dc: 10 }, d20s([10]));
    expect(save.modifier).toBe(characterSave(fresh, content, { ability: 'con', dc: 10 }, d20s([10])).modifier - 4);
    const [view, rested] = [characterView(lira, content), characterView(fresh, content)];
    expect(view).toMatchObject({ exhaustion: 2, speed: rested.speed - 10 });
    expect(view.sheet.skills.stealth).toBe(rested.sheet.skills.stealth - 4);
    expect(view.sheet.initiativeBonus).toBe(rested.sheet.initiativeBonus - 4);
    expect(rested).not.toHaveProperty('exhaustion');

    const enc = arena([pc(lira), monster('goblin-warrior', 'g1', 'far')]);
    const [worn, well] = [enc.combatants.lira!, pc(fresh)];
    expect(worn.exhaustion).toBe(2);
    expect(effectiveSpeed(worn)).toBe(effectiveSpeed(well) - 10);
    for (const test of [{ on: 'attack' }, { on: 'save', ability: 'dex' }, { on: 'check', ability: 'str', skill: 'athletics' }, { on: 'initiative' }] as const) {
      expect(partsFor(worn.mods, test)).toEqual([{ label: 'Exhaustion', value: -4 }]);
      expect(partsFor(well.mods, test)).toEqual([]);
    }
    // An attack roll in the fight: the same die comes to 4 less.
    const swing = (who: Character) => eventsOf(act(arena([pc(who), monster('goblin-warrior', 'g1', 'near')]), { type: 'attack', actorId: 'lira', targetId: 'g1', weapon: 'greatsword' }, d20s([10])).events, 'attack')[0]!;
    expect(swing(lira).roll.total).toBe(swing(fresh).roll.total - 4);
    expect(swing(lira).roll.extra).toContainEqual({ label: 'Exhaustion', value: -4 });
    // Five levels cannot take more Speed than there is.
    expect(characterView(tired(fresh, 5), content).speed).toBe(Math.max(0, rested.speed - 25));
  });

  it('comes from a failed save, level upon level, and the sixth kills', () => {
    const lira = hero('lira', 3);
    const kept = characterSave(lira, content, { ability: 'con', dc: 15, onFail: march }, fixedRng([18]));
    expect(kept.outcome).toEqual({});
    expect(kept.character.exhaustion).toBeUndefined();
    const first = characterSave(lira, content, { ability: 'con', dc: 15, onFail: march }, fixedRng([3]));
    expect(first).toMatchObject({ success: false, outcome: { exhaustion: { level: 1, dead: false } }, character: { exhaustion: 1 } });
    // The next save is rolled with what the first one cost: 12 + 4 would have made DC 15.
    const second = characterSave(first.character, content, { ability: 'con', dc: 15, onFail: { exhaustion: 2, condition: 'poisoned' } }, fixedRng([12]));
    expect(second).toMatchObject({ success: false, modifier: first.modifier - 2, outcome: { exhaustion: { level: 3, dead: false }, condition: { id: 'poisoned', applied: true } } });
    const last = characterSave(tired(lira, 5), content, { ability: 'con', dc: 30, onFail: { exhaustion: 1, condition: 'poisoned' } }, fixedRng([10]));
    expect(last.outcome).toEqual({ exhaustion: { level: 6, dead: true } });
    expect(last.character).toMatchObject({ exhaustion: 6, hp: 0, dead: true });
    expect(last.character.conditions).toBeUndefined();
    // It never goes past the sixth level or below none.
    const one = tired(lira, 1);
    expect(exhaust(one, -3)).toBe(0);
    expect(one).not.toHaveProperty('exhaustion');
    expect(exhaust(one, 9)).toBe(6);
  });

  it('loses a level with every Long Rest, and none with a Short Rest', () => {
    const lira = tired(hero('lira', 3), 2);
    expect(shortRest(lira, content, noDice).character.exhaustion).toBe(2);
    const night = longRest(lira, content, noDice);
    expect(night).toMatchObject({ exhaustion: 1, character: { exhaustion: 1 } });
    const next = longRest(night.character, content, noDice);
    expect(next.exhaustion).toBe(0);
    expect(next.character).not.toHaveProperty('exhaustion');
    expect(longRest(next.character, content, noDice)).not.toHaveProperty('exhaustion');
  });

  it('goes into a fight and comes out of it as it is then', () => {
    const lira = tired(hero('lira', 3), 2);
    const enc = arena([pc(lira), monster('goblin-warrior', 'g1', 'far')]);
    expect(applyCombatant(lira, enc.combatants.lira!).exhaustion).toBe(2);
    const fight = structuredClone(enc);
    const ctx: Ctx = { enc: fight, rng: noDice, events: [] };
    tire(ctx, fight.combatants.lira!, 1);
    expect(ctx.events).toEqual([{ type: 'exhaustion', combatantId: 'lira', level: 3 }]);
    expect(partsFor(fight.combatants.lira!.mods, { on: 'attack' })).toEqual([{ label: 'Exhaustion', value: -6 }]);
    expect(effectiveSpeed(fight.combatants.lira!)).toBe(effectiveSpeed(enc.combatants.lira!) - 5);
    expect(applyCombatant(lira, fight.combatants.lira!).exhaustion).toBe(3);
    tire(ctx, fight.combatants.lira!, 3);
    expect(fight.combatants.lira).toMatchObject({ exhaustion: 6, dead: true, hp: 0 });
    expect(ctx.events.slice(1).map((event) => event.type)).toEqual(['exhaustion', 'death']);
    expect(applyCombatant(lira, fight.combatants.lira!)).toMatchObject({ exhaustion: 6, dead: true });
    // Without a level the record carries nothing.
    tire(ctx, enc.combatants.lira!, -2);
    expect(enc.combatants.lira!.mods ?? {}).toEqual({});
    expect(applyCombatant(lira, enc.combatants.lira!)).not.toHaveProperty('exhaustion');
  });

  it('loses a level to Greater Restoration, asked for or when it is all there is to lift', () => {
    const lira = tired(hero('lira', 9), 3);
    const maren = hero('maren', 9);
    const enc = arena([pc(maren), pc(lira), monster('goblin-warrior', 'g1', 'far')]);
    const lifted = act(enc, { type: 'cast', actorId: 'maren', spell: 'greater-restoration', targets: ['lira'] });
    expect(lifted.encounter.combatants.lira!.exhaustion).toBe(2);
    expect(lifted.events).toContainEqual({ type: 'exhaustion', combatantId: 'lira', level: 2 });
    expect(applyCombatant(lira, lifted.encounter.combatants.lira!).exhaustion).toBe(2);
    // With a condition of its own to lift, the spell takes that unless Exhaustion is asked for.
    const stone = structuredClone(enc);
    stone.combatants.lira!.conditions = [{ id: 'petrified', source: 'gaze' }];
    expect(act(stone, { type: 'cast', actorId: 'maren', spell: 'greater-restoration', targets: ['lira'] }).encounter.combatants.lira).toMatchObject({ exhaustion: 3, conditions: [] });
    expect(act(stone, { type: 'cast', actorId: 'maren', spell: 'greater-restoration', targets: ['lira'], choice: 'exhaustion' }).encounter.combatants.lira).toMatchObject({ exhaustion: 2, conditions: [{ id: 'petrified' }] });
    // Between fights the spell is offered for the one who is worn out.
    const cast = outsideCasts(partyAtRest([maren, lira], content), 'maren').find((entry) => entry.spell === 'greater-restoration')!;
    expect(cast).toMatchObject({ slotLevels: [5], targets: { useful: ['lira'], max: 1 }, choices: ['exhaustion', 'charmed', 'petrified', 'curse', 'befuddlement'] });
    const rested = act(partyAtRest([maren, lira], content), { type: 'cast', actorId: 'maren', spell: 'greater-restoration', targets: ['lira'] }).encounter;
    expect(applyCombatant(lira, rested.combatants.lira!).exhaustion).toBe(2);
  });

  it('is a level short of deadly on one who is raised from the dead', () => {
    const lira = { ...tired(hero('lira', 5), 6), hp: 0, dead: true };
    expect(raiseDead(lira)).toMatchObject({ exhaustion: 5, dead: false, hp: 1 });
    expect(raiseDead({ ...hero('lira', 5), hp: 0, dead: true })).not.toHaveProperty('exhaustion');
    const maren = hero('maren', 5);
    const enc = arena([pc(maren), pc(lira), monster('goblin-warrior', 'g1', 'far')]);
    const raised = act(enc, { type: 'cast', actorId: 'maren', spell: 'revivify', targets: ['lira'] }, d20s([]));
    expect(raised.encounter.combatants.lira).toMatchObject({ exhaustion: 5, dead: false, hp: 1 });
  });
});

describe('Charmed', () => {
  /** Zehra charms the bandit: its save has Advantage in a fight, and both dice come up low. */
  const charmedBy = (party: Character[]) => {
    const enc = arena([...party.map((member) => pc(member)), monster('bandit', 'o1', 'near')]);
    return act(enc, { type: 'cast', actorId: 'zehra', spell: 'charm-person', targets: ['o1'] }, d20s([2, 3]));
  };

  it('keeps a creature from harming its charmer, and leaves it free to fight everyone else', () => {
    const cast = charmedBy([hero('zehra', 3), hero('lira', 3)]);
    const bandit = cast.encounter.combatants.o1!;
    expect(bandit.conditions.map((state) => [state.id, state.sourceId])).toEqual([['charmed', 'zehra']]);
    expect(mayHarm(cast.encounter, bandit, cast.encounter.combatants.zehra!)).toBe('Bandit is Charmed by Zehra and cannot harm them');
    expect(mayHarm(cast.encounter, bandit, cast.encounter.combatants.lira!)).toBeUndefined();
    // On its turn it goes for the one it may strike, however near the charmer stands.
    const turn = autoTurn(turnOf(cast.encounter, 'o1'), d20s([10, 10, 10]));
    const struck = eventsOf(turn.events, 'attack').map((event) => event.targetId);
    expect(struck.length).toBeGreaterThan(0);
    expect(new Set(struck)).toEqual(new Set(['lira']));
    expect(() => act(turnOf(cast.encounter, 'o1'), { type: 'attack', actorId: 'o1', targetId: 'zehra', weapon: bandit.attacks![0]!.name }, d20s([10]))).toThrow(/Charmed by Zehra/);
  });

  it('leaves one who is charmed by every enemy with its guard up', () => {
    const cast = charmedBy([hero('zehra', 3)]);
    const turn = autoTurn(turnOf(cast.encounter, 'o1'), d20s([10]));
    expect(eventsOf(turn.events, 'attack')).toEqual([]);
    expect(turn.encounter.combatants.o1!.effects.map((state) => state.id)).toContain('dodge');
    expect(turn.encounter.over).toBeFalsy();
  });

  it('ends when the creature is hurt', () => {
    const cast = charmedBy([hero('zehra', 3), hero('lira', 3)]);
    const hurt = act(turnOf(cast.encounter, 'lira'), { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'javelin' }, d20s([19], 1));
    expect(eventsOf(hurt.events, 'attack')[0]).toMatchObject({ hit: true });
    expect(hurt.encounter.combatants.o1!.conditions).toEqual([]);
  });

  it('holds a character too: the one who charmed it is no target of its attacks or its spells', () => {
    const enc = arena([pc(hero('tavi', 3)), pc(hero('lira', 3)), monster('bandit', 'o1', 'near'), monster('bandit', 'o2', 'near')]);
    for (const id of ['tavi', 'lira']) enc.combatants[id]!.conditions.push({ id: 'charmed', source: 'Charm', sourceId: 'o1' });
    expect(() => act(enc, { type: 'cast', actorId: 'tavi', spell: 'fire-bolt', targets: ['o1'] }, d20s([10]))).toThrow(/Charmed by Bandit/);
    const bolts = turnOptions(enc, 'tavi').spells.find((spell) => spell.spell === 'fire-bolt')!.targets;
    expect([bolts.includes('o1'), bolts.includes('o2')]).toEqual([false, true]);
    const lira = turnOf(enc, 'lira');
    expect(() => act(lira, { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'greatsword' }, d20s([10]))).toThrow(/Charmed by Bandit/);
    expect(turnOptions(lira, 'lira').attacks.flatMap((attack) => attack.targets.map((target) => target.id))).not.toContain('o1');
    expect(eventsOf(act(lira, { type: 'attack', actorId: 'lira', targetId: 'o2', weapon: 'greatsword' }, d20s([10], 1)).events, 'attack')).toHaveLength(1);
    // An area asks nobody: Burning Hands catches the charmer with the rest.
    const burnt = act(enc, { type: 'cast', actorId: 'tavi', spell: 'burning-hands', targets: ['o1', 'o2'] }, d20s([2, 2], 1));
    expect(eventsOf(burnt.events, 'damage').map((event) => event.targetId)).toContain('o1');
  });
});

describe('Frightened', () => {
  const scared = (c: Combatant, of: string): Combatant => ({ ...c, conditions: [...c.conditions, { id: 'frightened', source: 'a roar', sourceId: of }] });
  const lira = () => scared(pc(hero('lira', 5)), 'o');
  const ogre = () => monster('ogre', 'o', 'near');
  /** How far Lira would be from the Ogre on that square. */
  const from = (enc: ReturnType<typeof field>, x: number, y: number): number => {
    const moved = structuredClone(enc);
    moved.combatants.lira!.at = { x, y };
    return distanceFeet(moved, who(moved, 'lira'), who(moved, 'o'));
  };

  it('will not step nearer to the source of its fear, and is free to back off or go round', () => {
    const enc = field([on(lira(), 3, 4), on(ogre(), 8, 4)]);
    const now = distanceFeet(enc, who(enc, 'lira'), who(enc, 'o'));
    expect(now).toBe(25);
    const steps = turnOptions(enc, 'lira').steps!;
    expect(steps.length).toBeGreaterThan(10);
    expect(steps.every(([x, y]) => from(enc, x, y) >= now)).toBe(true);
    // Away and sideways are open; a step closer is not, nor is walking up to strike.
    expect(steps.map(([x, y]) => `${x},${y}`)).toEqual(expect.arrayContaining(['2,4', '3,2', '3,6']));
    expect(act(enc, walkTo('lira', 2, 4)).encounter.combatants.lira!.at).toEqual({ x: 2, y: 4 });
    expect(() => act(enc, walkTo('lira', 4, 4))).toThrow();
    expect(() => act(enc, { type: 'move', actorId: 'lira', toward: 'o' })).toThrow();
    expect(() => act(enc, hit('lira', 'o', 'greatsword'), d20s([10, 10]))).toThrow(/too far to reach/);
    // Without the fear the same squares are hers to take.
    const calm = field([on(pc(hero('lira', 5)), 3, 4), on(ogre(), 8, 4)]);
    expect(turnOptions(calm, 'lira').steps!.some(([x, y]) => from(calm, x, y) < now)).toBe(true);
    // Beside the Ogre already, she can still strike it, with Disadvantage.
    const beside = field([on(lira(), 7, 4), on(ogre(), 8, 4)]);
    expect(eventsOf(act(beside, hit('lira', 'o', 'greatsword'), d20s([10, 12])).events, 'attack')[0]!.roll).toMatchObject({ mode: 'disadvantage', disadvantage: ['Frightened'] });
  });

  it('gives Disadvantage only while the source is in line of sight, and keeps the distance either way', () => {
    const goblin = () => on(monster('goblin-warrior', 'g', 'near'), 3, 5);
    const roll = (enc: ReturnType<typeof field>) => eventsOf(act(enc, hit('lira', 'g', 'greatsword'), d20s([10, 12])).events, 'attack')[0]!.roll;
    const open = field([on(lira(), 3, 4), on(ogre(), 8, 4), goblin()]);
    expect(roll(open)).toMatchObject({ mode: 'disadvantage', disadvantage: ['Frightened'] });
    // A wall between them: nothing to see, so nothing shakes the hand; the feet still will not go nearer.
    const walled = field([on(lira(), 3, 4), on(ogre(), 8, 4), goblin()], wall());
    expect(roll(walled)).toMatchObject({ mode: 'normal', disadvantage: [] });
    expect(turnOptions(walled, 'lira').steps!.every(([x, y]) => from(walled, x, y) >= 25)).toBe(true);
    // Once the source is dead, nothing holds her back.
    const gone = structuredClone(open);
    gone.combatants.o!.dead = true;
    gone.combatants.o!.hp = 0;
    expect(roll(gone)).toMatchObject({ mode: 'normal', disadvantage: [] });
    expect(turnOptions(gone, 'lira').steps!.some(([x, y]) => from(open, x, y) < 25)).toBe(true);
  });

  it('turns a creature nobody plays to another enemy, and never toward the one it fears', () => {
    const feared = field([on(pc(hero('lira', 5)), 3, 4), on(pc(hero('maren', 5)), 3, 12), on(scared(monster('wolf', 'o', 'near'), 'lira'), 10, 4)]);
    const before = distanceFeet(feared, who(feared, 'o'), who(feared, 'lira'));
    const turn = autoTurn(turnOf(feared, 'o'), d20s([10, 10, 10, 10], 3));
    expect(distanceFeet(turn.encounter, who(turn.encounter, 'o'), who(turn.encounter, 'lira'))).toBeGreaterThanOrEqual(before);
    expect(eventsOf(turn.events, 'attack').every((event) => event.targetId === 'maren')).toBe(true);
    expect(distanceFeet(turn.encounter, who(turn.encounter, 'o'), who(turn.encounter, 'maren'))).toBeLessThan(distanceFeet(feared, who(feared, 'o'), who(feared, 'maren')));
  });
});

describe('Knocking Out', () => {
  const lira = () => on(pc(hero('lira', 5)), 3, 4);
  const bandit = (id: string, x: number, y: number) => on(monster('bandit', id, 'near'), x, y);
  const spare = (targetId: string, weapon = 'greatsword') => hit('lira', targetId, weapon, { nonlethal: true });

  it('leaves a creature a melee attack would drop at 1 Hit Point, Unconscious and out of the fight', () => {
    const enc = field([lira(), bandit('b1', 4, 4), bandit('b2', 3, 5)]);
    // 2d6 at 6 each is more than a Bandit has.
    const step = act(enc, spare('b1'), d20s([15], 6));
    const b1 = who(step.encounter, 'b1');
    expect(b1).toMatchObject({ hp: 1, dead: false, subdued: true });
    expect(b1.conditions).toEqual([{ id: 'unconscious', source: KNOCKED_OUT }, { id: 'prone', source: KNOCKED_OUT }]);
    expect(eventsOf(step.events, 'damage')[0]).toMatchObject({ targetId: 'b1', hp: 1 });
    expect(eventsOf(step.events, 'knocked_out')).toEqual([{ type: 'knocked_out', combatantId: 'b1' }]);
    expect(eventsOf(step.events, 'death')).toEqual([]);
    // It is no longer somebody to fight: not a target, and its turn passes by itself.
    expect(isActive(b1)).toBe(false);
    expect(turnOptions(step.encounter, 'lira').attacks.flatMap((attack) => attack.targets.map((target) => target.id))).not.toContain('b1');
    expect(step.encounter.over).toBeUndefined();
    expect(currentId(act(step.encounter, { type: 'end_turn', actorId: 'lira' }).encounter)).toBe('b2');
    // A blow that was not meant to spare kills it: Advantage against the Unconscious, and a Critical Hit from 5 feet.
    const ended = act(step.encounter, hit('lira', 'b1', 'greatsword'), d20s([15, 15], 6));
    expect(who(ended.encounter, 'b1')).toMatchObject({ hp: 0, dead: true });
    // Without the choice the first blow would have killed.
    expect(who(act(enc, hit('lira', 'b1', 'greatsword'), d20s([15], 6)).encounter, 'b1').dead).toBe(true);
  });

  it('wins the fight when every enemy lies knocked out, with their Experience Points', () => {
    const enc = field([lira(), bandit('b1', 4, 4)]);
    const step = act(enc, spare('b1'), d20s([15], 6));
    expect(step.encounter.over).toEqual({ winner: 'party', xp: who(enc, 'b1').xp, spared: ['b1'] });
    expect(eventsOf(step.events, 'combat_end')).toEqual([{ type: 'combat_end', winner: 'party', xp: who(enc, 'b1').xp, spared: ['b1'] }]);
    // A fight that ends in deaths names nobody.
    expect(act(enc, hit('lira', 'b1', 'greatsword'), d20s([15], 6)).encounter.over).toEqual({ winner: 'party', xp: who(enc, 'b1').xp });
  });

  it('is for melee attacks only', () => {
    const far = field([lira(), bandit('b1', 9, 4), bandit('b2', 4, 4)]);
    expect(() => act(far, spare('b1', 'shortbow'), d20s([15], 6))).toThrow(/Only a melee attack can knock a creature out/);
    expect(() => act(far, hit('lira', 'b2', 'javelin', { nonlethal: true, thrown: true }), d20s([15], 6))).toThrow(/Only a melee attack/);
    // An Unarmed Strike spares as well as a blade does.
    const weak = field([lira(), bandit('b1', 4, 4), bandit('b2', 3, 5)]);
    who(weak, 'b1').hp = 2;
    expect(who(act(weak, spare('b1', 'unarmed'), d20s([15])).encounter, 'b1')).toMatchObject({ hp: 1, subdued: true });
  });

  it('ends when the creature regains Hit Points', () => {
    const enc = field([lira(), bandit('b1', 4, 4), bandit('b2', 3, 5)]);
    const ctx: Ctx = { enc: act(enc, spare('b1'), d20s([15], 6)).encounter, rng: noDice, events: [] };
    const b1 = who(ctx.enc, 'b1');
    expect(heal(ctx, b1, 4, { source: 'Cure Wounds' })).toBe(4);
    expect(b1).toMatchObject({ hp: 5 });
    expect(b1.subdued).toBeUndefined();
    expect(b1.conditions.map((state) => state.id)).toEqual(['prone']);
    expect(isActive(b1)).toBe(true);
  });

  it('kills a creature that cannot be Unconscious, as any blow would', () => {
    const shadow = on(monster('shadow', 's', 'near'), 4, 4);
    expect(shadow.conditionImmunities).toContain('unconscious');
    const enc = field([lira(), { ...shadow, hp: 3 }]);
    const step = act(enc, spare('s'), d20s([15], 6));
    expect(who(step.encounter, 's')).toMatchObject({ hp: 0, dead: true });
    expect(step.encounter.over).toEqual({ winner: 'party', xp: shadow.xp });
  });
});

describe('Crawling', () => {
  const down = (c: Combatant): Combatant => ({ ...c, conditions: [...c.conditions, { id: 'prone', source: 'a shove' }] });
  const lira = () => on(down(pc(hero('lira', 5))), 3, 4);
  const ogre = () => on(monster('ogre', 'o', 'far'), 12, 4);
  const cost = (enc: ReturnType<typeof field>, x: number, y: number): number | undefined => turnOptions(enc, 'lira').steps!.find(([sx, sy]) => sx === x && sy === y)?.[2];

  it('lets a Prone creature move, every foot at the price of two', () => {
    const enc = field([lira(), ogre()]);
    expect(who(enc, 'lira').turn.movement).toBe(30);
    // 30 feet of movement crawl 15 feet of ground.
    expect([cost(enc, 4, 4), cost(enc, 5, 4), cost(enc, 6, 4), cost(enc, 7, 4)]).toEqual([10, 20, 30, undefined]);
    const crawled = act(enc, walkTo('lira', 5, 4));
    expect(who(crawled.encounter, 'lira')).toMatchObject({ at: { x: 5, y: 4 }, turn: { movement: 10 } });
    expect(who(crawled.encounter, 'lira').conditions.map((state) => state.id)).toContain('prone');
    expect(() => act(crawled.encounter, walkTo('lira', 7, 4))).toThrow();
    // On her feet the same squares cost half as much; standing up takes half her Speed first.
    const stood = act(enc, { type: 'stand', actorId: 'lira' }).encounter;
    expect(who(stood, 'lira').turn.movement).toBe(15);
    expect([cost(stood, 4, 4), cost(stood, 6, 4)]).toEqual([5, 15]);
    expect(turnOptions(enc, 'lira').canStand).toBe(true);
  });

  it('reaches a foe to strike it from the ground, with Disadvantage', () => {
    const enc = field([lira(), on(monster('ogre', 'o', 'near'), 5, 4)]);
    const step = act(enc, hit('lira', 'o', 'greatsword'), d20s([12, 15], 3));
    expect(who(step.encounter, 'lira')).toMatchObject({ at: { x: 4, y: 4 }, turn: { movement: 20 } });
    expect(eventsOf(step.events, 'attack')[0]!.roll).toMatchObject({ mode: 'disadvantage' });
  });

  it('goes nowhere with a Speed of 0', () => {
    const held = field([{ ...lira(), conditions: [...lira().conditions, { id: 'grappled', source: 'a net' }] }, ogre()]);
    expect(turnOptions(held, 'lira').steps ?? []).toEqual([]);
    expect(() => act(held, walkTo('lira', 4, 4))).toThrow(/cannot get to that square/);
  });
});
