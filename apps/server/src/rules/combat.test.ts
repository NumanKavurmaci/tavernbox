import {
  RuleError,
  applyCombatant,
  autoTurn,
  currentId,
  freeEncounter,
  seededRng,
  startEncounter,
  turnOptions,
  type Encounter,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { describeCombatEvents } from '../describe.ts';
import { ZONES, act, arena, content, d20s, engaged, eventsOf, hero, melee, monster, noDice, pc, turnOf, plain } from './helpers.ts';

const code = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof RuleError) return error.code;
    throw error;
  }
  return 'no error';
};

describe('turns', () => {
  it('follows Initiative and refuses commands out of turn', () => {
    const enc = arena([pc(hero('doran')), monster('goblin-warrior', 'g1', 'far')]);
    expect(enc.order).toEqual(['doran', 'g1']);
    expect(currentId(enc)).toBe('doran');
    expect(code(() => act(enc, { type: 'attack', actorId: 'g1', targetId: 'doran', weapon: 'Scimitar' }))).toBe('not-your-turn');
    const next = act(enc, { type: 'end_turn', actorId: 'doran' });
    expect(currentId(next.encounter)).toBe('g1');
    expect(eventsOf(next.events, 'turn_start')[0]).toMatchObject({ combatantId: 'g1', round: 1 });
    expect(currentId(turnOf(next.encounter, 'doran'))).toBe('doran');
  });

  it('gives one action per turn', () => {
    const enc = arena([pc(hero('doran')), monster('ogre', 'o1', 'far')]);
    const shot = act(enc, { type: 'attack', actorId: 'doran', targetId: 'o1', weapon: 'shortbow' }, [2]);
    expect(code(() => act(shot.encounter, { type: 'attack', actorId: 'doran', targetId: 'o1', weapon: 'shortbow' }, [2]))).toBe('no-action');
  });
});

describe('weapon attacks', () => {
  it('rolls to hit, applies damage and ends the fight when the last enemy falls', () => {
    let enc = arena([pc(hero('doran')), monster('goblin-warrior', 'g1', 'far')]);
    // d20 15 + 5 against AC 15, then 1d6 (4) + 3.
    const first = act(enc, { type: 'attack', actorId: 'doran', targetId: 'g1', weapon: 'shortbow' }, [15, 4]);
    const attack = eventsOf(first.events, 'attack')[0]!;
    expect(attack).toMatchObject({ hit: true, critical: false, kind: 'ranged', armorClass: 15 });
    expect(attack.roll.total).toBe(20);
    expect(eventsOf(first.events, 'damage')[0]).toMatchObject({ amount: 7, hp: 3 });
    // Vex (Weapon Mastery): the next attack against the goblin has Advantage, which allows Sneak Attack.
    expect(first.encounter.combatants.g1!.effects.map((effect) => effect.id)).toContain('vexed');

    enc = turnOf(act(first.encounter, { type: 'end_turn', actorId: 'doran' }).encounter, 'doran');
    const second = act(enc, { type: 'attack', actorId: 'doran', targetId: 'g1', weapon: 'shortbow' }, [3, 12, 2, 5]);
    const again = eventsOf(second.events, 'attack')[0]!;
    expect(again.roll).toMatchObject({ mode: 'advantage', natural: 12 });
    expect(eventsOf(second.events, 'damage')[0]!.parts.map((part) => part.label)).toEqual(['Shortbow', 'Sneak Attack']);
    expect(second.encounter.combatants.g1!.dead).toBe(true);
    expect(second.encounter.over).toEqual({ winner: 'party', xp: 50 });
    expect(eventsOf(second.events, 'combat_end')).toHaveLength(1);
    expect(code(() => act(second.encounter, { type: 'end_turn', actorId: 'doran' }))).toBe('combat-over');
  });

  it('allows Sneak Attack when an ally stands next to the target', () => {
    let enc = arena([pc(hero('lira')), pc(hero('doran')), monster('goblin-warrior', 'g1', 'near')]);
    enc = act(enc, { type: 'move', actorId: 'lira', toward: 'g1' }).encounter;
    expect(melee(enc, 'g1')).toEqual(['lira']);
    enc = turnOf(enc, 'doran');
    const shot = act(enc, { type: 'attack', actorId: 'doran', targetId: 'g1', weapon: 'shortbow' }, [15, 4, 6]);
    expect(eventsOf(shot.events, 'damage')[0]).toMatchObject({ amount: 13 });
    expect(shot.encounter.combatants.g1!.dead).toBe(true);
  });

  it('doubles damage against a vulnerability and misses on a low roll', () => {
    const enc = arena([pc(hero('maren')), monster('skeleton', 's1', 'near')]);
    const miss = act(enc, { type: 'attack', actorId: 'maren', targetId: 's1', weapon: 'mace' }, [5]);
    expect(eventsOf(miss.events, 'attack')[0]).toMatchObject({ hit: false });
    expect(eventsOf(miss.events, 'damage')).toHaveLength(0);
    // Mace 1d6 (4) + 1 Bludgeoning, doubled against a Skeleton.
    const hit = act(enc, { type: 'attack', actorId: 'maren', targetId: 's1', weapon: 'mace' }, [15, 4]);
    expect(eventsOf(hit.events, 'damage')[0]).toMatchObject({ rolled: 5, amount: 10, adjustments: ['vulnerability'], hp: 3 });
    expect(melee(hit.encounter, 'maren')).toEqual(['s1']);
  });

  it('needs the target in reach for a melee weapon', () => {
    const enc = arena([pc(hero('maren')), monster('skeleton', 's1', 'far')]);
    expect(code(() => act(enc, { type: 'attack', actorId: 'maren', targetId: 's1', weapon: 'mace' }, [15, 4]))).toBe('out-of-reach');
    const moved = act(enc, { type: 'move', actorId: 'maren', to: { x: 9, y: 6 } });
    // Six squares to the far side of the field: the whole of her Speed.
    expect(moved.encounter.combatants.maren).toMatchObject({ zone: 'far', at: { x: 9, y: 6 } });
    expect(moved.encounter.combatants.maren!.turn.movement).toBe(0);
  });

  it('provokes an Opportunity Attack when leaving melee, unless the creature Disengages', () => {
    let enc = arena([pc(hero('maren')), monster('skeleton', 's1', 'near')]);
    enc = act(enc, { type: 'move', actorId: 'maren', toward: 's1' }).encounter;
    // The Skeleton's Shortsword: d20 18 + 5, then 1d6 (3) + 3.
    const leave = act(enc, { type: 'move', actorId: 'maren', to: { x: 9, y: 6 } }, [18, 3]);
    expect(eventsOf(leave.events, 'attack')[0]).toMatchObject({ attackerId: 's1', opportunity: true, hit: true });
    expect(leave.encounter.combatants.maren).toMatchObject({ hp: 5, zone: 'far' });
    expect(melee(leave.encounter, 'maren')).toEqual([]);
    expect(leave.encounter.combatants.s1!.reactionUsed).toBe(true);

    const careful = act(enc, { type: 'action', actorId: 'maren', action: 'disengage' });
    const away = act(careful.encounter, { type: 'move', actorId: 'maren', to: { x: 9, y: 6 } });
    expect(eventsOf(away.events, 'attack')).toHaveLength(0);
    expect(away.encounter.combatants.maren).toMatchObject({ hp: 11, zone: 'far' });
  });
});

describe('fighter features', () => {
  it('heals with Second Wind and attacks twice with Action Surge', () => {
    const lira = hero('lira', 3);
    lira.hp = 5;
    let enc = arena([pc(lira), monster('ogre', 'o1', 'near')]);
    const wind = act(enc, { type: 'feature', actorId: 'lira', feature: 'second-wind' }, [6]);
    expect(wind.encounter.combatants.lira).toMatchObject({ hp: 14, resources: { 'second-wind': 1 } });
    expect(code(() => act(wind.encounter, { type: 'feature', actorId: 'lira', feature: 'second-wind' }, [6]))).toBe('no-bonus-action');

    // Savage Attacker rolls the Greatsword's 2d6 twice and keeps the better total.
    const first = act(wind.encounter, { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'greatsword' }, [10, 3, 4, 5, 6]);
    expect(eventsOf(first.events, 'damage')[0]).toMatchObject({ amount: 14, hp: 54 });
    expect(code(() => act(first.encounter, { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'greatsword' }, [10]))).toBe('no-action');

    enc = act(first.encounter, { type: 'feature', actorId: 'lira', feature: 'action-surge' }).encounter;
    // A miss with a mastered Greatsword still deals the ability modifier (Graze).
    const second = act(enc, { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'greatsword' }, [2]);
    expect(eventsOf(second.events, 'attack')[0]).toMatchObject({ hit: false });
    expect(second.encounter.combatants.o1!.hp).toBe(51);
    expect(code(() => act(second.encounter, { type: 'feature', actorId: 'lira', feature: 'action-surge' }))).toBe('once-per-turn');
  });

  it('scores a Critical Hit on 19 as a Champion', () => {
    const enc = arena([pc(hero('lira', 3)), monster('ogre', 'o1', 'near')]);
    const crit = act(enc, { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'flail' }, [19, 1, 1, 1, 1]);
    expect(eventsOf(crit.events, 'attack')[0]).toMatchObject({ hit: true, critical: true });
    expect(eventsOf(crit.events, 'damage')[0]!.parts[0]!.rolls).toHaveLength(2);
  });
});

describe('spells', () => {
  it('casts Magic Missile: three darts that always hit, and a slot is spent', () => {
    const enc = arena([pc(hero('tavi')), monster('goblin-warrior', 'g1', 'far')]);
    const cast = act(enc, { type: 'cast', actorId: 'tavi', spell: 'magic-missile', targets: ['g1', 'g1', 'g1'] }, [1, 2, 3]);
    expect(eventsOf(cast.events, 'spell')[0]).toMatchObject({ spell: 'magic-missile', slotLevel: 1, narrative: false });
    expect(cast.encounter.combatants.g1!.hp).toBe(1);
    expect(cast.encounter.combatants.tavi!.slots).toEqual([1]);
    expect(eventsOf(cast.events, 'attack')).toHaveLength(0);
  });

  it('casts a cantrip with a spell attack without spending a slot', () => {
    const enc = arena([pc(hero('tavi')), monster('goblin-warrior', 'g1', 'far')]);
    const cast = act(enc, { type: 'cast', actorId: 'tavi', spell: 'fire-bolt', targets: ['g1'] }, [12, 7]);
    expect(eventsOf(cast.events, 'attack')[0]!.roll.total).toBe(17); // d20 12 + INT 3 + PB 2
    expect(eventsOf(cast.events, 'damage')[0]).toMatchObject({ amount: 7 });
    expect(cast.encounter.combatants.tavi!.slots).toEqual([2]);
  });

  it('casts Shield as a Reaction when it turns a hit into a miss', () => {
    const enc = arena([monster('goblin-warrior', 'g1', 'near'), pc(hero('tavi'))]);
    // d20 10 + 4 = 14 hits AC 12, but not AC 17.
    const hit = act(enc, { type: 'attack', actorId: 'g1', targetId: 'tavi', weapon: 'Scimitar' }, [10]);
    expect(eventsOf(hit.events, 'attack')[0]).toMatchObject({ hit: false, armorClass: 17 });
    expect(hit.encounter.combatants.tavi).toMatchObject({ hp: 8, slots: [1], reactionUsed: true });
    expect(eventsOf(hit.events, 'spell')[0]).toMatchObject({ casterId: 'tavi', spell: 'shield' });
  });

  it('halves area damage on a successful save', () => {
    const enc = arena([pc(hero('tavi', 2)), monster('goblin-warrior', 'g1', 'near'), monster('goblin-warrior', 'g2', 'near')]);
    const cast = act(enc, { type: 'cast', actorId: 'tavi', spell: 'burning-hands', targets: ['g1', 'g2'] }, [2, 3, 4, 5, 15]);
    const saves = eventsOf(cast.events, 'save');
    expect(saves.map((save) => save.success)).toEqual([false, true]);
    expect(saves[0]).toMatchObject({ ability: 'dex', dc: 13 });
    expect(cast.encounter.combatants.g1!.hp).toBe(1); // 3d6 = 9
    expect(cast.encounter.combatants.g2!.hp).toBe(6); // half, rounded down
  });

  it('keeps Bless while concentrating and loses it on a failed save', () => {
    let enc = arena([pc(hero('maren')), pc(hero('doran')), monster('goblin-warrior', 'g1', 'near')]);
    const bless = act(enc, { type: 'cast', actorId: 'maren', spell: 'bless', targets: ['maren', 'doran'] });
    expect(bless.encounter.combatants.maren!.concentration).toBe('bless');
    expect(bless.encounter.combatants.doran!.effects.map((effect) => effect.id)).toContain('bless');

    enc = turnOf(bless.encounter, 'doran');
    // Bless adds 1d4 to the attack roll: d20 9 + 5 + 4 = 18.
    const shot = act(enc, { type: 'attack', actorId: 'doran', targetId: 'g1', weapon: 'shortbow' }, [9, 4, 1]);
    expect(eventsOf(shot.events, 'attack')[0]!.roll).toMatchObject({ total: 18, extra: [{ label: 'Bless', value: 4 }] });

    enc = turnOf(shot.encounter, 'g1');
    // Scimitar hits Maren (d20 15, 1d6 3 + 2); her Constitution save is d20 2 + 2 + Bless 1 against DC 10.
    const hurt = act(enc, { type: 'attack', actorId: 'g1', targetId: 'maren', weapon: 'Scimitar' }, [15, 3, 2, 1]);
    expect(eventsOf(hurt.events, 'concentration')[0]).toMatchObject({ combatantId: 'maren', kept: false });
    expect(hurt.encounter.combatants.maren!.concentration).toBeUndefined();
    expect(hurt.encounter.combatants.doran!.effects).toEqual([]);
  });

  it('refuses a spell the character has not prepared, and a second slot in one turn', () => {
    const enc = arena([pc(hero('maren')), monster('goblin-warrior', 'g1', 'near')]);
    expect(code(() => act(enc, { type: 'cast', actorId: 'maren', spell: 'fire-bolt', targets: ['g1'] }, [10, 5]))).toBe('unknown-spell');
    const word = act(enc, { type: 'cast', actorId: 'maren', spell: 'healing-word', targets: ['maren'] }, [1, 1]);
    expect(word.encounter.combatants.maren!.turn).toMatchObject({ bonusUsed: true, actions: 1, slotSpent: true });
    expect(code(() => act(word.encounter, { type: 'cast', actorId: 'maren', spell: 'guiding-bolt', targets: ['g1'] }, [10]))).toBe('one-slot-per-turn');
  });

  it('casts a spell without engine mechanics as narrative: the slot is spent and the GM decides', () => {
    const maren = hero('maren');
    maren.build.preparedSpells = ['bless', 'cure-wounds', 'healing-word', 'detect-magic'];
    const enc = arena([pc(maren), monster('goblin-warrior', 'g1', 'near')]);
    const cast = act(enc, { type: 'cast', actorId: 'maren', spell: 'detect-magic' });
    expect(eventsOf(cast.events, 'spell')[0]).toMatchObject({ narrative: true, slotLevel: 1 });
    expect(cast.encounter.combatants.maren!.slots).toEqual([1]);
  });

  it('Toll the Dead rolls d12s against a hurt creature; Word of Radiance burns the creatures next to the caster', () => {
    const maren = hero('maren');
    maren.build.cantrips = ['toll-the-dead', 'word-of-radiance', 'guidance'];
    const enc = arena([pc(maren), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'near')]);
    const toll = (at: Encounter, faces: number[]) => act(at, { type: 'cast', actorId: 'maren', spell: 'toll-the-dead', targets: ['o1'] }, d20s(faces, 12));
    expect(eventsOf(toll(enc, [2]).events, 'damage')[0]!.parts[0]).toMatchObject({ dice: '1d8', type: 'necrotic' });
    expect(eventsOf(toll(enc, [19]).events, 'damage')).toEqual([]);
    const hurt = structuredClone(enc);
    hurt.combatants.o1!.hp -= 1;
    expect(eventsOf(toll(hurt, [2]).events, 'damage')[0]).toMatchObject({ amount: 12, parts: [{ dice: '1d12' }] });

    const radiance = (at: Encounter, targets: string[], faces: number[]) => act(at, { type: 'cast', actorId: 'maren', spell: 'word-of-radiance', targets }, d20s(faces, 4));
    // Nobody stands next to her yet.
    expect(turnOptions(enc, 'maren').spells.find((spell) => spell.spell === 'word-of-radiance')!.targets).toEqual([]);
    expect(code(() => radiance(enc, ['o1'], [2]))).toBe('out-of-range');
    const close = engaged(enc, 'maren', 'o1');
    expect(turnOptions(close, 'maren').spells.find((spell) => spell.spell === 'word-of-radiance')!.targets).toEqual(['o1']);
    expect(eventsOf(radiance(close, ['o1'], [2]).events, 'damage')[0]).toMatchObject({ targetId: 'o1', amount: 4, parts: [{ dice: '1d6', type: 'radiant' }] });
    expect(eventsOf(radiance(close, ['o1'], [19]).events, 'damage')).toEqual([]);
    expect(code(() => radiance(close, ['o1', 'o2'], [2, 2]))).toBe('out-of-range');
  });
});

describe('dying', () => {
  it('drops a character to 0, rolls Death Saving Throws and lets Healing Word bring them back', () => {
    const doran = hero('doran');
    doran.hp = 1;
    let enc = arena([monster('goblin-warrior', 'g1', 'near'), pc(doran), pc(hero('maren'))]);
    const blow = act(enc, { type: 'attack', actorId: 'g1', targetId: 'doran', weapon: 'Scimitar' }, [15, 3]);
    expect(eventsOf(blow.events, 'down')).toHaveLength(1);
    expect(blow.encounter.combatants.doran).toMatchObject({ hp: 0, dead: false, stable: false });
    expect(blow.encounter.combatants.doran!.conditions.map((state) => state.id)).toEqual(expect.arrayContaining(['unconscious', 'prone']));

    // Doran's turn starts with a Death Saving Throw (12: a success) and passes to Maren.
    const pass = act(blow.encounter, { type: 'end_turn', actorId: 'g1' }, [12]);
    expect(eventsOf(pass.events, 'death_save')[0]).toMatchObject({ combatantId: 'doran', result: 'success', successes: 1 });
    expect(currentId(pass.encounter)).toBe('maren');

    const word = act(pass.encounter, { type: 'cast', actorId: 'maren', spell: 'healing-word', targets: ['doran'] }, [2, 3]);
    expect(eventsOf(word.events, 'heal')[0]).toMatchObject({ targetId: 'doran', amount: 8 });
    const back = word.encounter.combatants.doran!;
    expect(back).toMatchObject({ hp: 8, deathSaves: { successes: 0, failures: 0 } });
    expect(back.conditions.map((state) => state.id)).not.toContain('unconscious');

    enc = word.encounter;
    expect(applyCombatant(doran, enc.combatants.doran!)).toMatchObject({ hp: 8, dead: false });
  });

  it('takes 2 from a Death Saving Throw for each level of Exhaustion, as from every d20 Test', () => {
    const down = (exhaustion: number) => {
      const doran = { ...hero('doran'), hp: 1, ...(exhaustion ? { exhaustion } : {}) };
      const enc = arena([monster('goblin-warrior', 'g1', 'near'), pc(doran), pc(hero('maren'))]);
      return act(enc, { type: 'attack', actorId: 'g1', targetId: 'doran', weapon: 'Scimitar' }, [15, 3]).encounter;
    };
    const save = (exhaustion: number, face: number) => eventsOf(act(down(exhaustion), { type: 'end_turn', actorId: 'g1' }, [face]).events, 'death_save')[0]!;
    // An 11 is a success for one who is rested, and a 9 for one with a level of Exhaustion.
    expect(save(0, 11)).toMatchObject({ natural: 11, result: 'success' });
    expect(save(0, 11)).not.toHaveProperty('modifier');
    expect(save(1, 11)).toMatchObject({ natural: 11, modifier: -2, result: 'failure', failures: 1 });
    expect(save(1, 12)).toMatchObject({ natural: 12, modifier: -2, result: 'success' });
    expect(save(3, 15)).toMatchObject({ modifier: -6, result: 'failure' });
    // The die's own 20 brings the character back all the same.
    expect(save(3, 20)).toMatchObject({ natural: 20, result: 'revived' });
    const told = act(down(1), { type: 'end_turn', actorId: 'g1' }, [11]);
    expect(describeCombatEvents(told.events, told.encounter, 'en').join(' ')).toContain('Death Saving Throw: d20 11 - 2, failure');
  });

  it('adds Bless, Bane and an Aura of Protection to a Death Saving Throw, the saving throw of no ability', () => {
    const down = (paladin: 'near' | 'far', ...effects: Array<'bless' | 'bane'>) => {
      const enc = arena([monster('goblin-warrior', 'g1', 'near'), pc({ ...hero('doran'), hp: 1 }), pc(hero('maren')), pc(hero('aldric', 6), paladin)]);
      const next = act(enc, { type: 'attack', actorId: 'g1', targetId: 'doran', weapon: 'Scimitar' }, [15, 3]).encounter;
      for (const id of effects) next.combatants.doran!.effects.push({ id, sourceId: 'maren' });
      return next;
    };
    const save = (enc: ReturnType<typeof down>, ...faces: number[]) => eventsOf(act(enc, { type: 'end_turn', actorId: 'g1' }, faces).events, 'death_save')[0]!;
    // The d4 of Bless is rolled after the d20: an 8 with a 2 is a 10.
    expect(save(down('far', 'bless'), 8, 2)).toMatchObject({ natural: 8, modifier: 2, result: 'success' });
    expect(save(down('far', 'bless'), 8, 1)).toMatchObject({ natural: 8, modifier: 1, result: 'failure' });
    expect(save(down('far', 'bane'), 11, 2)).toMatchObject({ natural: 11, modifier: -2, result: 'failure' });
    // Aldric's Charisma modifier is +2, for whoever lies within 10 feet of him.
    expect(save(down('near'), 8)).toMatchObject({ natural: 8, modifier: 2, result: 'success' });
    expect(save(down('far'), 8)).toMatchObject({ natural: 8, result: 'failure' });
    // The die's own 1 is two failures whatever is added to it (Doran is a Halfling: his Luck rolls the first 1 again).
    expect(save(down('near', 'bless'), 1, 1, 4)).toMatchObject({ natural: 1, modifier: 6, result: 'failure', failures: 2 });
    const told = act(down('near', 'bless'), { type: 'end_turn', actorId: 'g1' }, [6, 3]);
    expect(describeCombatEvents(told.events, told.encounter, 'en').join(' ')).toContain('Death Saving Throw: d20 6 + 5, success');
  });

  it('kills a character on the third failed Death Saving Throw and ends a fight the party has lost', () => {
    const doran = hero('doran');
    doran.hp = 1;
    let enc = arena([monster('goblin-warrior', 'g1', 'near'), pc(doran)]);
    enc = act(enc, { type: 'attack', actorId: 'g1', targetId: 'doran', weapon: 'Scimitar' }, [15, 3]).encounter;
    expect(enc.over).toEqual({ winner: 'enemy', xp: 0 });
  });

  it('kills outright when the damage left over reaches the Hit Point maximum', () => {
    const tavi = hero('tavi');
    tavi.hp = 2;
    tavi.slotsUsed = [2];
    const enc = arena([monster('ogre', 'o1', 'near'), pc(tavi), pc(hero('lira'))]);
    // Greatclub 2d8 (8 + 8) + 4 = 20: 2 to drop Tavi, 18 left over against a maximum of 8.
    const blow = act(enc, { type: 'attack', actorId: 'o1', targetId: 'tavi', weapon: 'Greatclub' }, [15, 8, 8]);
    expect(eventsOf(blow.events, 'death')).toHaveLength(1);
    expect(blow.encounter.combatants.tavi).toMatchObject({ dead: true });
  });
});

describe('cleric features', () => {
  it('shares out Preserve Life among the wounded', () => {
    const doran = hero('doran');
    doran.hp = 1;
    const enc = arena([pc(hero('maren', 3)), pc(doran), monster('goblin-warrior', 'g1', 'far')]);
    const heal = act(enc, { type: 'feature', actorId: 'maren', feature: 'preserve-life', targets: ['doran'], amounts: [4] });
    expect(heal.encounter.combatants.doran!.hp).toBe(5);
    expect(heal.encounter.combatants.maren!.resources).toMatchObject({ 'channel-divinity': 1 });
  });
});

describe('outside combat', () => {
  it('casts Cure Wounds in a turn-less encounter and writes the result back', () => {
    const maren = hero('maren');
    const doran = hero('doran');
    doran.hp = 2;
    const free = freeEncounter([pc(maren), pc(doran)]);
    const cast = act(free, { type: 'cast', actorId: 'maren', spell: 'cure-wounds', targets: ['doran'] }, [3, 2]);
    expect(applyCombatant(doran, cast.encounter.combatants.doran!).hp).toBe(10); // 2 + 2d8 (5) + WIS 3
    expect(applyCombatant(maren, cast.encounter.combatants.maren!).slotsUsed).toEqual([1]);
    expect(code(() => act(free, { type: 'end_turn', actorId: 'maren' }))).toBe('not-in-combat');
  });
});

describe('turn options', () => {
  it('lists what the current combatant can do', () => {
    const enc = arena([pc(hero('tavi')), monster('goblin-warrior', 'g1', 'far')]);
    const options = turnOptions(enc, 'tavi');
    expect(options.standardActions.map((entry) => entry.action)).toEqual(expect.arrayContaining(['dash', 'disengage', 'dodge']));
    const fireBolt = options.spells.find((spell) => spell.spell === 'fire-bolt');
    expect(fireBolt).toMatchObject({ level: 0, time: 'action', narrative: false });
    const missile = options.spells.find((spell) => spell.spell === 'magic-missile');
    expect(missile?.slotLevels).toEqual([1]);
    // The goblin is 45 feet away: a dagger can be thrown, a quarterstaff cannot reach.
    const dagger = options.attacks.find((attack) => attack.weapon === 'dagger');
    expect(dagger?.targets).toEqual([{ id: 'g1', how: 'ranged', longRange: true, mode: 'disadvantage', disadvantage: ['long range'] }]);
    expect(dagger).toMatchObject({ reach: 5, range: { normal: 20, long: 60 } });
    expect(options.attacks.find((attack) => attack.weapon === 'quarterstaff')?.targets).toEqual([]);
    // Her Speed takes her six squares toward it.
    expect(options.steps).toContainEqual([9, 6, 30]);
  });
});

describe('a whole fight without the GM', () => {
  function runFight(seed: number): { encounter: Encounter; turns: number } {
    const rng = seededRng(seed);
    const party = (['lira', 'doran', 'maren', 'tavi'] as const).map((id) => pc(hero(id, 3)));
    const goblins = [1, 2, 3, 4].map((n) => monster('goblin-warrior', `g${n}`, 'far'));
    let encounter = startEncounter({ zones: ZONES, combatants: [...party, ...goblins, monster('goblin-boss', 'boss', 'far')], board: plain() }, rng).encounter;
    let turns = 0;
    while (!encounter.over && turns < 300) {
      encounter = autoTurn(encounter, rng).encounter;
      turns += 1;
    }
    return { encounter, turns };
  }

  it('resolves from Initiative to the last blow with automatic turns', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { encounter, turns } = runFight(seed);
      expect(encounter.over, `seed ${seed}`).toBeDefined();
      expect(turns).toBeLessThan(300);
      const standing = (side: string) => Object.values(encounter.combatants).filter((c) => c.side === side && c.hp > 0 && !c.dead).length;
      if (encounter.over!.winner === 'party') {
        expect(standing('enemy')).toBe(0);
        expect(encounter.over!.xp).toBe(4 * 50 + 200);
      } else {
        expect(standing('party')).toBe(0);
      }
    }
  });

  it('is repeatable: the same seed gives the same fight', () => {
    expect(runFight(11).encounter).toEqual(runFight(11).encounter);
  });

  it('writes Hit Points and spent resources back to the characters', () => {
    const { encounter } = runFight(3);
    const lira = applyCombatant(hero('lira', 3), encounter.combatants.lira!);
    expect(lira.hp).toBe(encounter.combatants.lira!.dead ? 0 : encounter.combatants.lira!.hp);
    expect(lira.hp).toBeGreaterThanOrEqual(0);
    expect(content.monster('goblin-boss')?.xp).toBe(200);
  });
});
