import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import {
  READY_TRIGGERS,
  JOINING_METAMAGIC,
  MAX_LEVEL,
  COMPONENT_ITEMS,
  COMPONENT_POUCH,
  RestError,
  RuleError,
  aimOf,
  applyCombatant,
  autoTurn,
  canStand,
  cellsOf,
  changePreparedSpells,
  companionBodies,
  characterCheck,
  characterCombatant,
  characterView,
  currentId,
  feetBetween,
  fixedRng,
  flying,
  forCasting,
  footprint,
  freeEncounter,
  isActive,
  landings,
  levelUp,
  levelUpChoices,
  longRest,
  makeBoard,
  pointFeet,
  regionAt,
  seededRng,
  shapeOrigin,
  shortRest,
  startEncounter,
  turnOptions,
  validateBuild,
  type Aim,
  type AreaOption,
  type BrutalStrike,
  type Cell,
  type CharacterBuild,
  type Character,
  type CombatCommand,
  type Combatant,
  type Encounter,
  type Leap,
  type Light,
  type MetamagicId,
  type Rng,
} from '@dnd/rules-engine';
import { allMonsters } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { ZONES, act, arena, choicesAt, content, d20s, eventsOf, foe, hero, melee, monster, pc, turnOf, type HeroId } from './helpers.ts';

const code = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof RuleError || error instanceof RestError) return error.code;
    throw error;
  }
  return 'no error';
};

const ids = (list: ReadonlyArray<{ id: string }>): string[] => list.map((entry) => entry.id);
const swing = (targetId: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}): CombatCommand => ({
  type: 'attack',
  actorId: 'lira',
  targetId,
  weapon: 'greatsword',
  ...extra,
});

describe('levels 4 to 12', () => {
  it('takes all four classes to level 12', () => {
    const lira = characterView(hero('lira', 12), content);
    expect(lira.sheet.abilities).toMatchObject({ str: 20, con: 18 }); // two Ability Score Improvements and Grappler
    expect(lira.hpMax).toBe(124); // 10 + 11 x 6, CON 4 per level
    expect(lira.sheet.attacksPerAction).toBe(3);
    expect(lira.sheet.fightingStyles).toEqual(['defense', 'great-weapon-fighting']);
    expect(lira.resources).toMatchObject({ 'second-wind': 4, 'action-surge': 1, indomitable: 1 });

    const doran = characterView(hero('doran', 12), content);
    expect(doran.sheet.sneakAttackDice).toBe(6);
    expect(doran.sheet.skillExpertise).toEqual(expect.arrayContaining(['stealth', 'perception', 'acrobatics', 'deception']));
    expect(doran.sheet.features).toEqual(expect.arrayContaining(['evasion', 'reliable-talent', 'supreme-sneak', 'improved-cunning-strike']));

    const maren = characterView(hero('maren', 12), content);
    expect(maren.slots).toEqual([4, 3, 3, 3, 2, 1]);
    expect(maren.resources).toMatchObject({ 'channel-divinity': 3, 'divine-intervention': 1 });
    // Life Domain spells are always prepared, on top of the 16 the Cleric chooses.
    expect(maren.sheet.spells.map((spell) => spell.index)).toEqual(expect.arrayContaining(['revivify', 'death-ward', 'mass-cure-wounds', 'heal']));

    const tavi = characterView(hero('tavi', 12), content);
    expect(tavi.sheet.spellcasting).toMatchObject({ saveDc: 17, attackBonus: 9 }); // INT 20, Proficiency Bonus 4
    expect(tavi.sheet.spellbook).toHaveLength(34);
    expect(tavi.xp).toBe(100000);
  });

  it('asks for a feat, a Fighting Style, Expertise and Blessed Strikes at the right levels', () => {
    expect(levelUpChoices(hero('lira', 3).build)).toEqual(['feats', 'weaponMasteries']);
    expect(levelUpChoices(hero('lira', 6).build)).toEqual(['additionalFightingStyle']);
    expect(levelUpChoices(hero('doran', 5).build)).toEqual(['expertise']);
    expect(levelUpChoices(hero('maren', 6).build)).toEqual(['blessedStrikes', 'preparedSpells']);
    expect(levelUpChoices(hero('tavi', 3).build)).toEqual(['feats', 'cantrips', 'spellbook', 'preparedSpells']);
  });

  it('checks the feat taken at a level', () => {
    const lira = hero('lira', 3);
    const issues = (feat: NonNullable<CharacterBuild['feats']>[number]): string[] =>
      validateBuild({ ...lira.build, ...choicesAt('lira', 4), level: 4, feats: [feat] }, content).map((issue) => issue.field);
    expect(issues({ id: 'ability-score-improvement', increases: { str: 2 } })).toEqual([]);
    expect(issues({ id: 'ability-score-improvement', increases: { str: 1, dex: 1 } })).toEqual([]);
    expect(issues({ id: 'ability-score-improvement', increases: { str: 3 } })).toEqual(['feats']);
    expect(issues({ id: 'ability-score-improvement', increases: { str: 1 } })).toEqual(['feats']);
    expect(issues({ id: 'grappler', ability: 'str' })).toEqual([]);
    expect(issues({ id: 'alert' })).toEqual(['feats']); // Lira already has Alert from being Human
    expect(() => levelUp(lira, { weaponMasteries: choicesAt('lira', 4).weaponMasteries! }, content)).toThrow(/feat/i);
    // No ability goes above 20.
    const strong = hero('lira', 7);
    expect(validateBuild({ ...strong.build, ...choicesAt('lira', 8), level: 8, feats: [...strong.build.feats!, { id: 'ability-score-improvement', increases: { str: 2 } }] }, content).map((issue) => issue.field)).toEqual(['feats']);
  });
});

describe('Fighter', () => {
  it('attacks twice with one action from level 5, and three times from level 11', () => {
    const enc = arena([pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
    // +7 to hit; Greatsword 2d6 + 4, the dice rolled twice for Savage Attacker.
    const first = act(enc, swing('o1'), d20s([15]));
    expect(eventsOf(first.events, 'damage')[0]).toMatchObject({ amount: 6 });
    expect(first.encounter.combatants.lira!.turn).toMatchObject({ actions: 0, attacksLeft: 1 });
    const options = turnOptions(first.encounter, 'lira');
    expect(options.attacksLeft).toBe(1);
    expect(options.attacks.some((attack) => attack.weapon === 'greatsword' && !attack.extra)).toBe(true);
    const second = act(first.encounter, swing('o1'), d20s([15]));
    expect(code(() => act(second.encounter, swing('o1'), d20s([15])))).toBe('no-action');
    expect(turnOptions(second.encounter, 'lira').attacks).toEqual([]);

    // Action Surge gives another action, and with it two more attacks.
    let surged = act(second.encounter, { type: 'feature', actorId: 'lira', feature: 'action-surge' }).encounter;
    surged = act(surged, swing('o1'), d20s([15])).encounter;
    surged = act(surged, swing('o1'), d20s([15])).encounter;
    expect(code(() => act(surged, swing('o1'), d20s([15])))).toBe('no-action');

    let veteran = arena([pc(hero('lira', 11)), monster('ogre', 'o1', 'near')]);
    for (let n = 0; n < 3; n += 1) veteran = act(veteran, swing('o1'), d20s([15])).encounter;
    expect(code(() => act(veteran, swing('o1'), d20s([15])))).toBe('no-action');
  });

  it('moves away safely after Second Wind (Tactical Shift)', () => {
    let enc = arena([pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
    enc = act(enc, { type: 'move', actorId: 'lira', toward: 'o1' }).encounter;
    const wind = act(enc, { type: 'feature', actorId: 'lira', feature: 'second-wind' }, d20s([]));
    expect(wind.encounter.combatants.lira!.turn.movement).toBe(25 + 15);
    const { at } = wind.encounter.combatants.lira!;
    const to = (x: number, y: number): CombatCommand => ({ type: 'move', actorId: 'lira', to: { x: at!.x + x, y: at!.y + y } });
    expect(eventsOf(act(wind.encounter, to(-3, 0), d20s([])).events, 'attack')).toHaveLength(0);
    // Only the step itself is safe: 15 feet spent beside the ogre, the next ones are like any other.
    const beside = act(act(wind.encounter, to(0, 1), d20s([])).encounter, to(0, 0), d20s([])).encounter;
    const again = act(beside, to(0, 1), d20s([])).encounter;
    expect(eventsOf(act(again, to(-3, 0), d20s([1])).events, 'attack')).toHaveLength(1);
  });

  it('rerolls a failed saving throw with Indomitable, adding the Fighter level', () => {
    const fight = (settings: { autoIndomitable?: boolean }): Encounter => {
      const lira = hero('lira', 9);
      lira.settings = { ...lira.settings, ...settings };
      return arena([foe(hero('maren', 3)), pc(lira)]);
    };
    const hold: CombatCommand = { type: 'cast', actorId: 'maren', spell: 'hold-person', targets: ['lira'] };
    // WIS save +1 against DC 13: 4 fails, then 3 + 1 + 9 succeeds.
    const saved = act(fight({}), hold, d20s([4, 3]));
    expect(eventsOf(saved.events, 'save').map((event) => event.success)).toEqual([false, true]);
    expect(eventsOf(saved.events, 'feature').map((event) => event.feature)).toContain('indomitable');
    expect(saved.encounter.combatants.lira!.resources).toMatchObject({ indomitable: 0 });
    expect(saved.encounter.combatants.lira!.conditions).toEqual([]);

    const held = act(fight({ autoIndomitable: false }), hold, d20s([4]));
    expect(ids(held.encounter.combatants.lira!.conditions)).toContain('paralyzed');
    expect(held.encounter.combatants.lira!.resources).toMatchObject({ indomitable: 1 });
  });

  it('swaps a weapon mastery for Push, Sap or Slow with Tactical Master', () => {
    const veteran = arena([pc(hero('lira', 9)), monster('ogre', 'o1', 'near')]);
    const sap = act(veteran, swing('o1', { mastery: 'sap' }), d20s([15]));
    expect(ids(sap.encounter.combatants.o1!.effects)).toContain('sapped');
    expect(turnOptions(veteran, 'lira').attacks.find((attack) => attack.weapon === 'greatsword')!.masteries).toEqual(['push', 'sap', 'slow']);

    const young = arena([pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
    expect(code(() => act(young, swing('o1', { mastery: 'sap' }), d20s([15])))).toBe('no-feature');
    expect(turnOptions(young, 'lira').attacks.find((attack) => attack.weapon === 'greatsword')!.masteries).toBeUndefined();
  });

  it('starts each turn with Heroic Inspiration at level 10 and spends it on a miss', () => {
    const enc = arena([pc(hero('lira', 10)), monster('goblin-warrior', 'g1', 'near')]);
    expect(enc.combatants.lira!.heroicInspiration).toBe(1);
    // 2 + 9 misses AC 15; the reroll of 15 hits.
    const hit = act(enc, swing('g1'), d20s([2, 15]));
    expect(eventsOf(hit.events, 'feature').map((event) => event.feature)).toContain('heroic-inspiration');
    expect(hit.encounter.combatants.lira!.heroicInspiration).toBe(0);
    expect(eventsOf(hit.events, 'damage')).toHaveLength(1);
    expect(applyCombatant(hero('lira', 10), hit.encounter.combatants.lira!).heroicInspiration).toBe(0);
  });
});

describe('grappling and shoving', () => {
  const punch = (extra: Partial<Extract<CombatCommand, { type: 'attack' }>>): CombatCommand => ({
    type: 'attack',
    actorId: 'lira',
    targetId: 'g1',
    weapon: 'unarmed',
    ...extra,
  });

  it('grapples with an Unarmed Strike, drags the creature along and lets it break free', () => {
    const enc = arena([pc(hero('lira', 6)), monster('goblin-warrior', 'g1', 'near')]);
    expect(turnOptions(enc, 'lira').attacks.find((attack) => attack.weapon === 'unarmed')).toMatchObject({
      unarmedModes: ['damage', 'grapple', 'shove-push', 'shove-prone'],
      wrestleTargets: ['g1'],
    });
    // The Goblin saves against DC 8 + STR 5 + Proficiency Bonus 3.
    const grab = act(enc, punch({ unarmed: 'grapple' }), d20s([2]));
    expect(eventsOf(grab.events, 'save')[0]).toMatchObject({ dc: 16, success: false });
    expect(grab.encounter.combatants.g1!.conditions[0]).toMatchObject({ id: 'grappled', sourceId: 'lira', escapeDc: 16 });

    // Grappler's Fast Wrestler: dragging a smaller creature costs no extra movement.
    const before = grab.encounter.combatants.lira!.turn.movement;
    const drag = act(grab.encounter, { type: 'move', actorId: 'lira', to: { x: 9, y: 6 } }, d20s([]));
    // Five squares, 25 feet, and the Goblin comes along on her heels.
    expect(drag.encounter.combatants.lira).toMatchObject({ zone: 'far', turn: { movement: before - 25 } });
    expect(melee(drag.encounter, 'lira')).toEqual(['g1']);

    const goblinTurn = act(drag.encounter, { type: 'end_turn', actorId: 'lira' }).encounter;
    expect(turnOptions(goblinTurn, 'g1').canEscape).toBe(true);
    const stuck = act(goblinTurn, { type: 'escape', actorId: 'g1' }, d20s([5]));
    expect(ids(stuck.encounter.combatants.g1!.conditions)).toContain('grappled');
    const free = act(goblinTurn, { type: 'escape', actorId: 'g1' }, d20s([19]));
    expect(free.encounter.combatants.g1!.conditions).toEqual([]);
    expect(code(() => act(free.encounter, { type: 'escape', actorId: 'g1' }, d20s([19])))).toBe('not-grappled');
  });

  it('knocks a creature Prone with a shove, and refuses a weapon for it', () => {
    const enc = arena([pc(hero('lira', 5)), monster('goblin-warrior', 'g1', 'near')]);
    const shove = act(enc, punch({ unarmed: 'shove-prone' }), d20s([2]));
    expect(ids(shove.encounter.combatants.g1!.conditions)).toEqual(['prone']);
    expect(eventsOf(shove.events, 'damage')).toHaveLength(0);
    expect(code(() => act(enc, swing('g1', { unarmed: 'grapple' }), d20s([2])))).toBe('not-unarmed');
  });

  it('grapples on a damaging Unarmed Strike with the Grappler feat (Punch and Grab)', () => {
    const enc = arena([pc(hero('lira', 6)), monster('goblin-warrior', 'g1', 'near')]);
    const hit = act(enc, punch({}), d20s([15, 2]));
    expect(eventsOf(hit.events, 'damage')[0]).toMatchObject({ amount: 6 }); // 1 + STR 5
    expect(ids(hit.encounter.combatants.g1!.conditions)).toContain('grappled');
    // Once per turn: the second punch only hurts. It has Advantage against the creature Lira holds.
    const again = act(hit.encounter, punch({}), d20s([15, 15]));
    expect(eventsOf(again.events, 'attack')[0]!.roll.mode).toBe('advantage');
    expect(eventsOf(again.events, 'save')).toHaveLength(0);
  });
});

describe('Rogue', () => {
  const shot = (extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}): CombatCommand => ({
    type: 'attack',
    actorId: 'doran',
    targetId: 'o1',
    weapon: 'shortbow',
    ...extra,
  });

  function flanked(level: number): Encounter {
    let enc = arena([pc(hero('lira', 5)), pc(hero('doran', level)), monster('ogre', 'o1', 'near')]);
    enc = act(enc, { type: 'move', actorId: 'lira', toward: 'o1' }).encounter;
    return act(enc, { type: 'end_turn', actorId: 'lira' }).encounter;
  }

  it('trades a Sneak Attack die for a Cunning Strike effect', () => {
    const enc = flanked(5);
    expect(currentId(enc)).toBe('doran');
    expect(turnOptions(enc, 'doran').cunning).toEqual({ effects: ['trip', 'withdraw'], limit: 1 });
    // Sneak Attack is 3d6 at level 5; Trip costs one die. The Ogre fails DEX save DC 15.
    const trip = act(enc, shot({ cunning: ['trip'] }), d20s([15, 3]));
    const parts = eventsOf(trip.events, 'damage')[0]!.parts;
    expect(parts.map((part) => `${part.label} ${part.dice}`)).toEqual(['Shortbow 1d6+4', 'Sneak Attack 2d6']);
    expect(eventsOf(trip.events, 'save')[0]).toMatchObject({ ability: 'dex', dc: 15, success: false });
    expect(ids(trip.encounter.combatants.o1!.conditions)).toContain('prone');

    const withdraw = act(enc, shot({ cunning: ['withdraw'] }), d20s([15]));
    expect(withdraw.encounter.combatants.doran!.turn.movement).toBe(30 + 15);
    expect(ids(withdraw.encounter.combatants.doran!.effects)).toContain('disengage');

    expect(code(() => act(enc, shot({ cunning: ['poison'] }), d20s([15])))).toBe('no-kit');
    expect(code(() => act(enc, shot({ cunning: ['trip', 'withdraw'] }), d20s([15])))).toBe('too-many-effects');
    expect(code(() => act(flanked(4), shot({ cunning: ['trip'] }), d20s([15])))).toBe('no-feature');
    // Improved Cunning Strike at level 11: two effects on one Sneak Attack.
    const both = act(flanked(11), shot({ cunning: ['trip', 'withdraw'] }), d20s([15, 3]));
    expect(eventsOf(both.events, 'damage')[0]!.parts[1]).toMatchObject({ label: 'Sneak Attack', dice: '4d6' });
  });

  it('halves the damage of a hit with Uncanny Dodge, as a Reaction', () => {
    const club = content.monster('ogre')!.attacks[0]!.name;
    const hit = (settings: { autoUncannyDodge?: boolean }) => {
      const doran = hero('doran', 5);
      doran.settings = { ...doran.settings, ...settings };
      const enc = arena([monster('ogre', 'o1', 'near'), pc(doran)]);
      return act(enc, { type: 'attack', actorId: 'o1', targetId: 'doran', weapon: club }, d20s([15], 8));
    };
    const dodged = hit({});
    const full = hit({ autoUncannyDodge: false });
    const taken = eventsOf(full.events, 'damage')[0]!.amount;
    expect(eventsOf(dodged.events, 'damage')[0]).toMatchObject({ amount: Math.floor(taken / 2), adjustments: ['halved'] });
    expect(dodged.encounter.combatants.doran!.reactionUsed).toBe(true);
    expect(full.encounter.combatants.doran!.reactionUsed).toBe(false);
  });

  it('takes no damage on a successful DEX save and half on a failure with Evasion', () => {
    const fireball: CombatCommand = { type: 'cast', actorId: 'tavi', spell: 'fireball', targets: ['doran'] };
    const blast = (level: number, face: number) => act(arena([foe(hero('tavi', 5)), pc(hero('doran', level), 'near')]), fireball, d20s([face], 6));
    // Fireball 8d6 = 48 with every die on 6.
    expect(eventsOf(blast(7, 18).events, 'damage')).toHaveLength(0);
    expect(eventsOf(blast(7, 2).events, 'damage')[0]).toMatchObject({ amount: 24, adjustments: ['halved'] });
    expect(eventsOf(blast(6, 18).events, 'damage')[0]).toMatchObject({ amount: 24 });
    expect(eventsOf(blast(6, 2).events, 'damage')[0]).toMatchObject({ amount: 48 });
  });

  it('never rolls below 10 on a proficient skill with Reliable Talent', () => {
    const doran = hero('doran', 7);
    const stealth = characterView(doran, content).sheet.skills.stealth;
    const check = characterCheck(doran, content, { skill: 'stealth', dc: 15 }, fixedRng([3]));
    expect(check).toMatchObject({ natural: 3, total: 10 + stealth, success: true });
    expect(check.extra).toEqual([{ label: 'Reliable Talent', value: 7 }]);
    // Not proficient in Arcana: the die stands.
    expect(characterCheck(doran, content, { skill: 'arcana', dc: 15 }, fixedRng([3])).total).toBe(3 + characterView(doran, content).sheet.skills.arcana);
  });
});

describe('Cleric', () => {
  it('burns the Undead it turns from level 5 (Sear Undead)', () => {
    const enc = arena([pc(hero('maren', 5)), monster('skeleton', 's1', 'near')]);
    // WIS 19: four d8 of Radiant damage, here all ones, to an Undead that fails the save.
    const turn = act(enc, { type: 'feature', actorId: 'maren', feature: 'turn-undead' }, d20s([3]));
    expect(eventsOf(turn.events, 'damage')[0]).toMatchObject({ source: 'Sear Undead', amount: 4 });
    expect(ids(turn.encounter.combatants.s1!.effects)).toContain('turned');
    const resisted = act(enc, { type: 'feature', actorId: 'maren', feature: 'turn-undead' }, d20s([19]));
    expect(eventsOf(resisted.events, 'damage')).toHaveLength(0);
  });

  it('heals itself when it heals someone else with a spell slot (Blessed Healer)', () => {
    const maren = hero('maren', 6);
    const lira = hero('lira', 6);
    maren.hp -= 10;
    lira.hp = 5;
    const enc = arena([pc(maren), pc(lira), monster('ogre', 'o1', 'far')]);
    const cure = act(enc, { type: 'cast', actorId: 'maren', spell: 'cure-wounds', slotLevel: 2, targets: ['lira'] }, d20s([]));
    const heals = eventsOf(cure.events, 'heal');
    // Cure Wounds with a level 2 slot: 4d8 (all ones) + WIS 4 + Disciple of Life 4; Blessed Healer gives the Cleric 2 + 2.
    expect(heals.map((event) => [event.targetId, event.amount])).toEqual([['lira', 12], ['maren', 4]]);
  });

  it('adds Divine Strike to one weapon hit a turn from level 7', () => {
    const enc = arena([pc(hero('maren', 7)), monster('ogre', 'o1', 'near')]);
    const hit = act(enc, { type: 'attack', actorId: 'maren', targetId: 'o1', weapon: 'mace' }, d20s([15]));
    expect(eventsOf(hit.events, 'damage')[0]!.parts.map((part) => `${part.label} ${part.dice} ${part.type}`)).toEqual([
      'Mace 1d6+1 bludgeoning',
      'Divine Strike 1d8 radiant',
    ]);
  });

  it('casts any Cleric spell of level 5 or lower without a slot through Divine Intervention', () => {
    const maren = hero('maren', 10);
    const lira = hero('lira', 10);
    lira.hp = 20;
    const enc = arena([pc(maren), pc(lira), monster('ogre', 'o1', 'far')]);
    const offered = turnOptions(enc, 'maren').spells.filter((spell) => spell.divine);
    expect(offered.map((spell) => spell.spell)).toEqual(expect.arrayContaining(['mass-cure-wounds', 'flame-strike', 'bless', 'revivify']));
    expect(offered.every((spell) => spell.level >= 1 && spell.level <= 5 && spell.slotLevels.length === 0)).toBe(true);

    const pray: CombatCommand = { type: 'cast', actorId: 'maren', spell: 'mass-cure-wounds', divine: true, targets: ['lira'] };
    const cast = act(enc, pray, d20s([], 8));
    expect(cast.encounter.combatants.maren!.slots).toEqual(enc.combatants.maren!.slots);
    expect(cast.encounter.combatants.maren!.resources).toMatchObject({ 'divine-intervention': 0 });
    expect(eventsOf(cast.events, 'heal')[0]).toMatchObject({ targetId: 'lira', amount: 45 }); // 5d8 + WIS 5, no Disciple of Life without a slot
    expect(turnOptions(cast.encounter, 'maren').spells.some((spell) => spell.divine)).toBe(false);
    expect(code(() => act(act(cast.encounter, { type: 'feature', actorId: 'maren', feature: 'action-surge' }).encounter, pray, d20s([], 8)))).toBe('no-feature');

    const young = arena([pc(hero('maren', 9)), pc(lira), monster('ogre', 'o1', 'far')]);
    expect(code(() => act(young, pray, d20s([], 8)))).toBe('no-feature');
  });

  it('hurts enemies that end their turn inside Spirit Guardians', () => {
    let enc = arena([pc(hero('maren', 5)), monster('ogre', 'o1', 'near')]);
    enc = act(enc, { type: 'cast', actorId: 'maren', spell: 'spirit-guardians' }, d20s([])).encounter;
    expect(enc.combatants.maren!.concentration).toBe('spirit-guardians');
    enc = act(enc, { type: 'end_turn', actorId: 'maren' }, d20s([])).encounter;
    expect(currentId(enc)).toBe('o1');
    const end = act(enc, { type: 'end_turn', actorId: 'o1' }, d20s([3], 2));
    expect(eventsOf(end.events, 'damage')[0]).toMatchObject({ source: 'Spirit Guardians', amount: 6 }); // 3d8, all twos
    const saved = act(enc, { type: 'end_turn', actorId: 'o1' }, d20s([19], 2));
    expect(eventsOf(saved.events, 'damage')[0]).toMatchObject({ amount: 3, adjustments: ['halved'] });
  });

  it('brings a dead ally back with Revivify, during the fight only', () => {
    const lira = hero('lira', 5);
    lira.hp = 0;
    lira.dead = true;
    const maren = hero('maren', 5);
    const enc = arena([pc(maren), pc(lira), monster('ogre', 'o1', 'far')]);
    const options = turnOptions(enc, 'maren').spells.find((spell) => spell.spell === 'revivify')!;
    expect(options.targets).toEqual(['lira']);
    const raised = act(enc, { type: 'cast', actorId: 'maren', spell: 'revivify', targets: ['lira'] }, d20s([]));
    expect(raised.encounter.combatants.lira).toMatchObject({ dead: false, hp: 1 });
    expect(applyCombatant(lira, raised.encounter.combatants.lira!)).toMatchObject({ dead: false, hp: 1 });
    expect(code(() => act(enc, { type: 'cast', actorId: 'maren', spell: 'revivify', targets: ['o1'] }, d20s([])))).toBe('invalid-target');
    const later = freeEncounter([pc(maren), pc(lira)]);
    expect(code(() => act(later, { type: 'cast', actorId: 'maren', spell: 'revivify', targets: ['lira'] }, d20s([])))).toBe('too-late');
  });

  it('keeps a creature at 1 Hit Point once with Death Ward', () => {
    const lira = hero('lira', 7);
    lira.hp = 3;
    let enc = arena([pc(hero('maren', 7)), monster('ogre', 'o1', 'near'), pc(lira)]);
    enc = act(enc, { type: 'cast', actorId: 'maren', spell: 'death-ward', targets: ['lira'] }, d20s([])).encounter;
    // A lasting spell without Concentration: it goes back to the character after the fight.
    expect(applyCombatant(lira, enc.combatants.lira!).longEffects).toEqual([{ id: 'death-ward' }]);
    enc = turnOf(enc, 'o1');
    const club = content.monster('ogre')!.attacks[0]!.name;
    const hit = act(enc, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: club }, d20s([19], 8));
    expect(hit.encounter.combatants.lira).toMatchObject({ hp: 1, dead: false });
    expect(ids(hit.encounter.combatants.lira!.effects)).not.toContain('death-ward');
  });
});

describe('Wizard', () => {
  const fireball: CombatCommand = { type: 'cast', actorId: 'tavi', spell: 'fireball', targets: ['g1', 'g2', 'lira'] };
  const blastZone = (level: number): Encounter =>
    arena([pc(hero('tavi', level)), pc(hero('lira', 5), 'far'), monster('goblin-warrior', 'g1', 'far'), monster('goblin-warrior', 'g2', 'far')]);

  it('catches allies in a Fireball until Sculpt Spells keeps them out of it', () => {
    // 8d6 with every die on 1 is 8 Fire damage; both Goblins and Lira fail the save.
    const plain = act(blastZone(5), fireball, d20s([3, 3, 3]));
    expect(eventsOf(plain.events, 'damage').map((event) => `${event.targetId} ${event.amount}`).sort()).toEqual(['g1 8', 'g2 8', 'lira 8']);
    const sculpted = act(blastZone(6), fireball, d20s([3, 3]));
    expect(eventsOf(sculpted.events, 'damage').map((event) => event.targetId)).toEqual(['g1', 'g2']);
    expect(eventsOf(sculpted.events, 'save').map((event) => event.combatantId)).toEqual(['g1', 'g2']);
    expect(sculpted.encounter.combatants.tavi!.slots).toEqual([4, 3, 2]);
  });

  it('adds INT to one damage roll of an Evocation spell at level 10 (Empowered Evocation)', () => {
    const cast = act(blastZone(10), fireball, d20s([19, 19]));
    // 8 + INT 5, halved on a successful save.
    expect(eventsOf(cast.events, 'damage')[0]).toMatchObject({ rolled: 13, amount: 6 });
  });

  it('gives a Hasted ally one more attack, and leaves it helpless when the spell ends', () => {
    let enc = arena([pc(hero('tavi', 5)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
    enc = act(enc, { type: 'cast', actorId: 'tavi', spell: 'haste', targets: ['lira'] }, d20s([])).encounter;
    enc = act(enc, { type: 'end_turn', actorId: 'tavi' }, d20s([])).encounter;
    expect(currentId(enc)).toBe('lira');
    expect(turnOptions(enc, 'lira')).toMatchObject({ hasteAction: true, movement: 60 });
    enc = act(enc, swing('o1'), d20s([15])).encounter;
    enc = act(enc, swing('o1'), d20s([15])).encounter;
    expect(code(() => act(enc, swing('o1'), d20s([15])))).toBe('no-action');
    expect(turnOptions(enc, 'lira').attacks.find((attack) => attack.weapon === 'greatsword')).toMatchObject({ haste: true });
    enc = act(enc, swing('o1', { haste: true }), d20s([15])).encounter;
    expect(code(() => act(enc, swing('o1', { haste: true }), d20s([15])))).toBe('no-action');
    expect(code(() => act(enc, { type: 'action', actorId: 'lira', action: 'dash', haste: true }))).toBe('no-action');

    // The Ogre attacks AC 17 + 2; then the Wizard drops Concentration by casting another such spell.
    enc = act(enc, { type: 'end_turn', actorId: 'lira' }, d20s([])).encounter;
    const club = content.monster('ogre')!.attacks[0]!.name;
    const miss = act(enc, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: club }, d20s([12], 1));
    expect(eventsOf(miss.events, 'attack')[0]).toMatchObject({ armorClass: 19 });
    enc = act(miss.encounter, { type: 'end_turn', actorId: 'o1' }, d20s([])).encounter;
    const dropped = act(enc, { type: 'cast', actorId: 'tavi', spell: 'sleep', targets: ['o1'] }, d20s([19]));
    expect(ids(dropped.encounter.combatants.lira!.effects)).not.toContain('haste');
    expect(ids(dropped.encounter.combatants.lira!.conditions)).toContain('incapacitated');
  });

  it('leaves a Wall of Fire that burns enemies ending their turn in it', () => {
    let enc = arena([pc(hero('tavi', 8)), monster('ogre', 'o1', 'far')]);
    const cast = act(enc, { type: 'cast', actorId: 'tavi', spell: 'wall-of-fire', targets: ['o1'] }, d20s([3]));
    expect(eventsOf(cast.events, 'damage')[0]).toMatchObject({ amount: 5 }); // 5d8, all ones
    expect(cast.encounter.hazards).toHaveLength(1);
    enc = act(cast.encounter, { type: 'end_turn', actorId: 'tavi' }, d20s([])).encounter;
    const burn = act(enc, { type: 'end_turn', actorId: 'o1' }, d20s([3]));
    expect(eventsOf(burn.events, 'damage')[0]).toMatchObject({ source: 'Wall of Fire', amount: 5 });
    // Casting another Concentration spell takes the wall down.
    enc = act(burn.encounter, { type: 'cast', actorId: 'tavi', spell: 'slow', targets: ['o1'] }, d20s([19])).encounter;
    expect(enc.hazards ?? []).toEqual([]);
  });

  it('removes a creature from the fight with Banishment', () => {
    let enc = arena([pc(hero('tavi', 7)), pc(hero('lira', 7)), monster('ogre', 'o1', 'near'), monster('goblin-warrior', 'g1', 'near')]);
    enc = act(enc, { type: 'cast', actorId: 'tavi', spell: 'banishment', targets: ['o1'] }, d20s([2])).encounter;
    expect(ids(enc.combatants.o1!.effects)).toContain('banished');
    enc = act(enc, { type: 'end_turn', actorId: 'tavi' }, d20s([])).encounter;
    expect(code(() => act(enc, swing('o1'), d20s([15])))).toBe('invalid-target');
    expect(turnOptions(enc, 'lira').attacks.flatMap((attack) => attack.targets.map((target) => target.id))).not.toContain('o1');
  });

  it('offers a teleport with its reach, for the square to be picked', () => {
    const enc = arena([pc(hero('tavi', 7)), monster('ogre', 'o1', 'far')]);
    const spells = turnOptions(enc, 'tavi').spells;
    expect(spells.find((spell) => spell.spell === 'misty-step')!.teleport).toEqual({ feet: 30, sight: true });
    expect(spells.find((spell) => spell.spell === 'fireball')!.teleport).toBeUndefined();
  });
});

describe('changing prepared spells', () => {
  it('lets a Cleric change them once after a Long Rest', () => {
    const maren = hero('maren', 5);
    expect(maren.spellChange).toBeUndefined();
    expect(code(() => changePreparedSpells(maren, content, maren.build.preparedSpells!))).toBe('no-spell-change');
    const rested = longRest(maren, content).character;
    expect(rested.spellChange).toBe('all');
    expect(characterView(rested, content).spellChange).toBe('all');

    const wanted = ['healing-word', 'guiding-bolt', 'bane', 'spiritual-weapon', 'hold-person', 'inflict-wounds', 'prayer-of-healing', 'protection-from-energy', 'shield-of-faith'];
    const changed = changePreparedSpells(rested, content, wanted);
    expect(changed.build.preparedSpells).toEqual(wanted);
    expect(changed.spellChange).toBeUndefined();
    expect(code(() => changePreparedSpells(changed, content, wanted))).toBe('no-spell-change');
    // The list must still be legal: nine different Cleric spells of a level the Cleric has slots for.
    expect(code(() => changePreparedSpells(rested, content, wanted.slice(1)))).toBe('bad-prepared-spells');
    expect(code(() => changePreparedSpells(rested, content, [...wanted.slice(1), 'banishment']))).toBe('bad-prepared-spells');
    expect(longRest(hero('lira', 5), content).character.spellChange).toBeUndefined();
  });

  it('lets a Wizard swap one spell after a Short Rest from level 5 (Memorize Spell)', () => {
    const tavi = hero('tavi', 5);
    const rested = shortRest(tavi, content, fixedRng([])).character;
    expect(rested.spellChange).toBe('one');
    const prepared = tavi.build.preparedSpells!;
    const one = prepared.map((index) => (index === 'haste' ? 'lightning-bolt' : index));
    expect(changePreparedSpells(rested, content, one).build.preparedSpells).toContain('lightning-bolt');
    const two = one.map((index) => (index === 'fireball' ? 'hold-person' : index));
    expect(code(() => changePreparedSpells(rested, content, two))).toBe('one-spell');
    // Only spells from the spellbook.
    expect(code(() => changePreparedSpells(rested, content, prepared.map((index) => (index === 'haste' ? 'slow' : index))))).toBe('bad-prepared-spells');
    expect(shortRest(hero('tavi', 4), content, fixedRng([])).character.spellChange).toBeUndefined();
  });

  it('ends the chance once a spell slot is spent', () => {
    const rested = longRest(hero('tavi', 5), content).character;
    const idle = freeEncounter([pc(rested)]);
    expect(applyCombatant(rested, idle.combatants.tavi!).spellChange).toBe('all');
    const cast = act(idle, { type: 'cast', actorId: 'tavi', spell: 'mage-armor', targets: ['tavi'] }, d20s([]));
    expect(applyCombatant(rested, cast.encounter.combatants.tavi!).spellChange).toBeUndefined();
  });
});

describe('whole fights at higher levels', () => {
  /**
   * FIGHT_DIGEST=/tmp/fights.txt writes a fingerprint of how every fight ended.
   * Run it before and after a change that must leave these fights alone, and
   * compare the two files: the dice are seeded, so one changed number shows.
   * FIGHT_DIGEST_DROP=shape,distance leaves those keys out, and the same
   * words out of every list, for a change that only adds data the old fights
   * never read.
   */
  const dropped = new Set((process.env.FIGHT_DIGEST_DROP ?? '').split(',').filter(Boolean));
  const fingerprint = (label: string, encounter: Encounter): void => {
    if (!process.env.FIGHT_DIGEST) return;
    const state = JSON.stringify(encounter, (key, value: unknown) => (dropped.has(key) ? undefined : Array.isArray(value) ? value.filter((entry) => !(typeof entry === 'string' && dropped.has(entry))) : value));
    appendFileSync(process.env.FIGHT_DIGEST, `${label}: ${createHash('sha1').update(state).digest('hex')}\n`);
  };

  /** Zone names that give the map high ground, water, mud, trees and clutter in turn. */
  const BOARD_NAMES = ['Open ground', 'Rock terrace', 'Lake shore', 'Muddy field', 'Oak grove', 'Storeroom with crates', 'Upper landing'];

  /** On a board everyone stands on squares of its own, inside the map, in the zone its square lies in. A rider is on its mount's squares, and a swallowed creature on those of what swallowed it. */
  function standsWell(encounter: Encounter, when: string): void {
    const board = encounter.board!;
    const taken = new Map<string, string>();
    for (const c of Object.values(encounter.combatants)) {
      if (!c.at) expect.fail(`${c.id} has no square ${when}`);
      const mount = c.riding ? encounter.combatants[c.riding.on] : undefined;
      expect(regionAt(board, c.at, footprint((c.riding ?? c.inside)?.size ?? c.size)).id, `${c.id} ${when}`).toBe(c.zone);
      // A banished creature and a ghost that is in a body are nowhere on the map.
      if (c.dead || c.effects.some((state) => state.id === 'banished' || state.id === 'possessing')) continue;
      if (c.inside) {
        const host = encounter.combatants[c.inside.on];
        expect(host?.dead, `${c.id} is inside a dead creature ${when}`).toBe(false);
        expect(c.at, `${c.id} is not where the creature that swallowed it is ${when}`).toEqual(host!.at);
        continue;
      }
      if (c.riding) {
        expect(mount?.dead, `${c.id} rides a dead mount ${when}`).toBe(false);
        expect(c.at, `${c.id} is not where its mount is ${when}`).toEqual(mount!.at);
        continue;
      }
      expect(canStand(board, c.at, footprint(c.size), flying(c) ? { fly: true } : {}), `${c.id} cannot stand on ${c.at.x},${c.at.y} ${when}`).toBe(true);
      for (const { x, y } of cellsOf(c.at, footprint(c.size))) {
        const other = taken.get(`${x},${y}`);
        if (other) expect.fail(`${c.id} and ${other} share ${x},${y} ${when}`);
        taken.set(`${x},${y}`, c.id);
      }
      expect(c.turn.movement, `${c.id} movement ${when}`).toBeGreaterThanOrEqual(0);
    }
  }

  /** At a table with the spell components rule: with every component there is in the pack, or with none and no focus. */
  const withRule = (character: Character, bag: 'full' | 'bare'): Combatant => {
    const kept = character.inventory.filter((item) => bag === 'full' || !forCasting(item));
    const inventory = bag === 'full' ? [...kept, { index: COMPONENT_POUCH, count: 1 }, ...Object.keys(COMPONENT_ITEMS).map((index) => ({ index, count: 20 }))] : kept;
    return characterCombatant({ ...character, inventory }, content, 'near', 'party', { spellComponents: true });
  };

  /** Plays a fight in which the party picks at random among what `turnOptions` offers. */
  function runFight(seed: number, level: number, enemies: string[], members: readonly HeroId[], light?: Light, components?: 'full' | 'bare', readyAction = false): { encounter: Encounter; refused: string[] } {
    const rng: Rng = seededRng(seed);
    const pick = <T>(list: readonly T[]): T => list[rng.die(Math.max(2, list.length)) % list.length]!;
    const coin = (): boolean => rng.die(2) === 1;
    /** From level 17 a spell on creatures names any of them, and as many as it takes: below that it names the first, as it always did. */
    const wide = level >= 17;
    const among = (list: readonly string[], count: number): string[] => {
      const from = rng.die(list.length) - 1;
      return [...list.slice(from), ...list.slice(0, from)].slice(0, count);
    };
    /** A Brutal Strike effect, and from level 17 a second one that differs. */
    const brutalEffects = (effects: readonly BrutalStrike[], two: boolean): { brutal: BrutalStrike; brutalAlso?: BrutalStrike } => {
      const brutal = pick(effects);
      return { brutal, ...(two ? { brutalAlso: pick(effects.filter((effect) => effect !== brutal)) } : {}) };
    };
    const party = members.flatMap((id) => {
      const member = components ? withRule(hero(id, level), components) : pc(hero(id, level));
      return [member, ...companionBodies(member, content)];
    });
    const foes = enemies.map((index, n) => monster(index, `e${n + 1}`, n % 2 === 0 ? 'near' : 'far'));
    // The map has dice of its own, so that it does not shift those of the fight.
    const board = makeBoard({ zones: [{ id: 'near', name: BOARD_NAMES[seed % BOARD_NAMES.length]! }, { id: 'far', name: BOARD_NAMES[(seed + 3) % BOARD_NAMES.length]! }] }, seededRng(seed + 1000));
    // In the lit fights the scene is full of cover; in the others the place decides who can hide.
    let encounter = startEncounter({ zones: ZONES, combatants: [...party, ...foes], board, ...(light ? { light } : { canHide: true }), ...(readyAction ? { readyAction } : {}) }, rng).encounter;
    const refused: string[] = [];
    standsWell(encounter, 'at the start');
    for (let turns = 0; !encounter.over && turns < 400; turns += 1) {
      const id = currentId(encounter)!;
      if (encounter.combatants[id]!.side === 'enemy') {
        encounter = autoTurn(encounter, rng).encounter;
        continue;
      }
      for (let step = 0; step < 6 && !encounter.over && currentId(encounter) === id; step += 1) {
        const options = turnOptions(encounter, id);
        const commands: CombatCommand[] = [];
        const focus = encounter.combatants[id]!.resources?.['focus'] ?? 0;
        for (const attack of options.attacks) {
          for (const target of attack.targets) {
            // The riders an attack option offers, each taken half of the time.
            const flurry = attack.flurry === true && coin();
            const stunning = attack.stunning === true && focus >= (flurry ? 2 : 1) && coin();
            const harm = attack.harm === true && coin();
            const spells = (attack.onHit ?? []).filter((spell) => !spell.melee || target.how === 'melee');
            const spell = spells.length > 0 && coin() ? pick(spells) : undefined;
            const brutal = attack.brutal !== undefined && attack.brutalTargets!.includes(target.id) && coin();
            // A maneuver, with the second creature Sweeping Attack needs and Maneuvering Attack can take.
            const sweep = attack.sweepTargets?.[target.id];
            const rides = (attack.maneuvers ?? []).filter((maneuver) => maneuver !== 'sweeping-attack' || sweep !== undefined);
            const maneuver = rides.length > 0 && coin() ? pick(rides) : undefined;
            const allies = Object.values(encounter.combatants).filter((c) => c.side === 'party' && c.id !== id && isActive(c)).map((c) => c.id);
            const second = maneuver === 'sweeping-attack' ? pick(sweep!) : maneuver === 'maneuvering-attack' && allies.length > 0 ? pick(allies) : undefined;
            // Which attack of the turn this entry is.
            const kind = {
              extra: attack.extra,
              haste: attack.haste,
              ...(attack.bonus ? { bonus: true } : {}),
              ...(attack.horde ? { horde: true } : {}),
              ...(attack.sudden ? { sudden: true } : {}),
              ...(attack.hew ? { hew: true } : {}),
              ...(attack.pole ? { pole: true } : {}),
            };
            commands.push({
              type: 'attack',
              actorId: id,
              targetId: target.id,
              weapon: attack.weapon,
              ...kind,
              ...(options.cunning && options.cunning.effects.length > 0 ? { cunning: [pick(options.cunning.effects)] } : {}),
              // A magic weapon that spends charges on a hit: some of the time, as many as it takes.
              ...(attack.charges && coin() ? { charges: 1 + (rng.die(attack.charges.most) % attack.charges.most) } : {}),
              ...(attack.dreadful && coin() ? { dreadful: pick(attack.dreadful) } : {}),
              ...(attack.smite && coin() ? { smite: true } : {}),
              ...(maneuver ? { maneuver } : {}),
              ...(second ? { maneuverTarget: second } : {}),
              ...(attack.inspired && coin() ? { inspired: true } : {}),
              ...(attack.elemental && coin() ? { elemental: pick(attack.elemental) } : {}),
              ...(flurry ? { flurry: true } : {}),
              ...(stunning ? { stunning: true } : {}),
              ...(harm ? { harm: true } : {}),
              ...(attack.quivering && coin() ? { quivering: true } : {}),
              ...(attack.rend && coin() ? { rend: true } : {}),
              ...(attack.push && coin() ? { push: true } : {}),
              ...(attack.bash && coin() ? { bash: pick(attack.bash) } : {}),
              ...(attack.techniques && (flurry || !attack.flurry) && coin() ? { technique: pick(attack.techniques) } : {}),
              ...(attack.reckless && (brutal || coin()) ? { reckless: true } : {}),
              ...(brutal ? brutalEffects(attack.brutal!, attack.brutalTwo === true) : {}),
              ...(spell ? { onHit: spell.free && coin() ? { spell: spell.spell, free: true } : spell.slotLevels.length > 0 ? { spell: spell.spell, slotLevel: pick(spell.slotLevels) } : { spell: spell.spell, free: true } } : {}),
            });
            if (attack.wrestleTargets?.includes(target.id)) commands.push({ type: 'attack', actorId: id, targetId: target.id, weapon: attack.weapon, haste: attack.haste, unarmed: pick(attack.unarmedModes!) });
            if (attack.masteries) commands.push({ type: 'attack', actorId: id, targetId: target.id, weapon: attack.weapon, ...kind, mastery: pick(attack.masteries) });
          }
        }
        /** An aim for an area: at this creature, or along the map from where the actor stands. */
        const aimAt = (area: AreaOption, target?: string): Aim => {
          const from = encounter.combatants[target ?? id]!.at!;
          const how = aimOf(area.shape);
          const toward = target ? { x: from.x + 0.5, y: from.y + 0.5 } : { x: from.x + 3.5, y: from.y + 1.5 };
          return { ...(how.at ? { at: from } : {}), ...(how.toward ? { toward: how.at && target ? { x: from.x + 3.5, y: from.y + 0.5 } : toward } : {}) };
        };
        /** Behind a wall a creature's own square is no point to set an area down on: the aim is then left to the rules. */
        const walled = (area: AreaOption, target?: string): boolean => {
          const origin = target !== undefined ? shapeOrigin(area.shape, { at: encounter.combatants[target]!.at! }) : undefined;
          return origin !== undefined && typeof area.range === 'number' && pointFeet(encounter, encounter.combatants[id]!, origin, area.range) > area.range;
        };
        /** On a board a teleport lands on a square: one of those it can, `beside` this creature when it ends in a strike. */
        const landing = (leap: Leap | undefined, beside?: string): { at?: Cell } | undefined => {
          if (!leap) return {};
          const me = encounter.combatants[id]!;
          const others = Object.values(encounter.combatants).filter((c) => c.id !== id && c.at && !c.dead);
          const near = beside ? encounter.combatants[beside]! : undefined;
          const open = landings(encounter.board!, me.at!, footprint(me.size), leap, others.flatMap((c) => cellsOf(c.at!, footprint(c.size)))).filter(
            (cell) => !near || feetBetween(encounter.board!, cell, footprint(me.size), near.at!, footprint(near.size)) <= 5,
          );
          return open.length > 0 ? { at: pick(open) } : undefined;
        };
        // What a magic item casts is cast like any other spell, and names the item.
        for (const spell of [...options.spells, ...(options.itemSpells ?? [])]) {
          if (spell.narrative) continue;
          const hostile = spell.targets.filter((target) => encounter.combatants[target]!.side === 'enemy');
          const friendly = spell.targets.filter((target) => encounter.combatants[target]!.side === 'party');
          const wanted = spell.target?.type === 'creatures' && spell.target.who !== 'enemy' && friendly.length > 0 && hostile.length === 0 ? friendly : hostile.length > 0 ? hostile : friendly;
          const zone = wanted[0] ? encounter.combatants[wanted[0]]!.zone : undefined;
          // On a board an area is aimed: at one of those it could catch, or at nobody.
          const targets =
            spell.target?.type === 'area' && !spell.area
              ? wanted.filter((target) => encounter.combatants[target]!.zone === zone).slice(0, spell.target.max)
              : wide && spell.target?.type === 'creatures' && wanted.length > 1
                ? among(wanted, coin() ? spell.target.count : 1)
                : wanted.slice(0, 1);
          const aim = spell.area && (targets.length === 0 || coin()) && !walled(spell.area, targets[0]) ? aimAt(spell.area, targets[0]) : {};
          if (spell.target?.type !== 'self' && targets.length === 0 && (!spell.area || spell.area.choose)) continue;
          // Metamagic: as many options as one spell takes, those that join any other on top, while the points last.
          const metamagic: MetamagicId[] = [];
          let points = options.metamagic?.points ?? 0;
          let room = options.metamagic?.limit ?? 0;
          for (const option of spell.metamagic ?? []) {
            const cost = options.metamagic!.costs[option]!;
            const must = option === 'quickened-spell' && spell.quickenedOnly === true;
            const joins = JOINING_METAMAGIC.includes(option);
            if (cost > points || (!joins && room === 0) || (!must && !coin())) continue;
            metamagic.push(option);
            points -= cost;
            if (!joins) room -= 1;
          }
          if (spell.quickenedOnly && !metamagic.includes('quickened-spell')) continue;
          const land = landing(spell.teleport);
          if (!land) continue;
          commands.push({
            type: 'cast',
            actorId: id,
            spell: spell.spell,
            ...(spell.from
              ? { from: spell.from.key, ...(spell.slotLevels.length > 0 ? { slotLevel: pick(spell.slotLevels) } : spell.from.stored ? { slotLevel: spell.from.level } : {}) }
              : spell.divine || spell.wish ? { ...(spell.divine ? { divine: true } : {}), ...(spell.wish ? { wish: true } : {}) } : spell.slotLevels.length > 0 ? { slotLevel: pick(spell.slotLevels) } : spell.free ? { free: true } : {}),
            ...(spell.target?.type !== 'self' ? { targets } : {}),
            ...aim,
            ...(spell.choices ? { choice: pick(spell.choices) } : {}),
            ...land,
            ...(metamagic.length > 0 ? { metamagic } : {}),
            ...(metamagic.includes('transmuted-spell') ? { transmute: pick(options.metamagic!.transmute) } : {}),
          });
          // Overchannel: the same spell with its dice at their highest, from a slot of level 5 or lower.
          if (spell.overchannel) {
            commands.push({ type: 'cast', actorId: id, spell: spell.spell, slotLevel: pick(spell.slotLevels.filter((level) => level <= 5)), overchannel: true, ...(spell.target?.type !== 'self' ? { targets } : {}), ...aim, ...(spell.choices ? { choice: pick(spell.choices) } : {}), ...land });
          }
          // Tamed Surge: the same spell from a slot, with the surge its caster calls.
          if (spell.surge && !spell.quickenedOnly && coin()) {
            commands.push({ type: 'cast', actorId: id, spell: spell.spell, slotLevel: pick(spell.slotLevels), surge: pick(options.surges!), ...(spell.target?.type !== 'self' ? { targets } : {}), ...aim, ...(spell.choices ? { choice: pick(spell.choices) } : {}), ...land });
          }
        }
        // What else a magic item does: on its user, on those it picks, or over an area it aims.
        for (const power of options.powers ?? []) {
          const targets = power.area ? undefined : power.targets ? [pick(power.targets)] : undefined;
          commands.push({ type: 'item', actorId: id, item: power.item, power: power.power, ...(targets ? { targets } : {}), ...(power.area ? aimAt(power.area, power.targets?.[0]) : {}) });
        }
        // A special action of the form it is in: on one of those it reaches, or over an area it aims.
        for (const special of options.specials ?? []) {
          // A Teleport of the form lands on one of the squares it can.
          if (special.teleport) {
            const land = landing(special.teleport);
            if (land) commands.push({ type: 'special', actorId: id, action: special.action, targets: [], ...land });
            continue;
          }
          commands.push({ type: 'special', actorId: id, action: special.action, targets: special.area ? [] : [pick(special.targets)], ...(special.area ? aimAt(special.area, special.targets[0]) : {}) });
        }
        // A spell of its own cast into an item that holds spells, with a slot the item has room for.
        for (const store of options.storing ?? []) {
          const fitting = options.spells.filter((spell) => spell.level >= 1 && !spell.again && !spell.quickenedOnly && spell.slotLevels.some((level) => store.levels.includes(level)));
          if (fitting.length === 0) continue;
          const spell = pick(fitting);
          commands.push({ type: 'cast', actorId: id, spell: spell.spell, slotLevel: pick(spell.slotLevels.filter((level) => store.levels.includes(level))), into: { key: store.key, holder: store.holder } });
        }
        for (const feature of options.features) {
          // The dice are asked in this order: the targets, then the choice.
          const targets = feature.targets?.length ? { targets: [...(feature.ally ? [feature.ally] : []), ...(feature.maxTargets ? feature.targets.slice(0, feature.maxTargets) : [pick(feature.targets)])] } : {};
          const choice = feature.choices ? pick(feature.choices) : undefined;
          const area = feature.area ?? feature.areas?.[choice ?? ''];
          const land = landing(feature.teleport, feature.targets?.[0]);
          if (!land) continue;
          commands.push({
            type: 'feature',
            actorId: id,
            feature: feature.feature,
            ...(feature.maneuver ? { maneuver: feature.maneuver } : {}),
            ...targets,
            // An area on a board is aimed: at the one named of those it could catch, or at nobody.
            ...(area && !walled(area, targets.targets?.[0]) ? aimAt(area, targets.targets?.[0]) : {}),
            ...(choice !== undefined ? { choice } : {}),
            ...land,
          });
        }
        // A few of the squares in reach.
        for (let n = 0; n < 3 && options.steps?.length; n += 1) {
          const [x, y] = pick(options.steps);
          commands.push({ type: 'move', actorId: id, to: { x, y } });
        }
        for (const standard of options.standardActions) commands.push({ type: 'action', actorId: id, ...standard });
        if (options.canEscape) commands.push({ type: 'escape', actorId: id });
        if (options.canStand) commands.push({ type: 'stand', actorId: id });
        // Getting on a mount twice, so that it happens; then its three actions, and getting off.
        for (const mount of options.mounts ?? []) commands.push({ type: 'mount', actorId: id, targetId: mount }, { type: 'mount', actorId: id, targetId: mount });
        for (const action of options.riding?.actions ?? []) commands.push({ type: 'action', actorId: id, action, mount: true });
        if (options.riding?.dismount) commands.push({ type: 'dismount', actorId: id });
        // Letting go of a spell whose end does something: the bead bursts, what hung in the air falls, the prison opens.
        if (options.drops && ENDED_AT_WILL.includes(options.drops)) commands.push({ type: 'drop_concentration', actorId: id });
        if (commands.length === 0) break;
        // The Ready action, half of the time it is there.
        const held = options.ready && coin() ? pick(options.ready) : undefined;
        const command: CombatCommand = held
          ? {
              type: 'ready',
              actorId: id,
              when: pick(READY_TRIGGERS),
              ...(held.kind === 'attack'
                ? { weapon: held.weapon, ...(held.thrown ? { thrown: true } : {}) }
                : { spell: held.spell, ...(held.slotLevels.length > 0 ? { slotLevel: pick(held.slotLevels) } : {}), ...(held.choices ? { choice: pick(held.choices) } : {}) }),
            }
          : pick(commands);
        if (held) commands.push(command);
        try {
          encounter = act(encounter, command, rng).encounter;
        } catch (error) {
          if (!(error instanceof RuleError)) throw error;
          refused.push(`${id} ${JSON.stringify(command)}: ${error.code}`);
        }
        standsWell(encounter, `after ${JSON.stringify(command)}`);
      }
      if (!encounter.over && currentId(encounter) === id) encounter = act(encounter, { type: 'end_turn', actorId: id }, rng).encounter;
    }
    return { encounter, refused };
  }

  const ENDED_AT_WILL = ['delayed-blast-fireball', 'reverse-gravity', 'forcecage'];

  const LINEUPS: Array<[number, string[]]> = [
    [5, ['ogre', 'ogre', 'wight', 'ghoul', 'ghoul']],
    [8, ['troll', 'hill-giant', 'wraith', 'mummy']],
    [12, ['stone-giant', 'young-black-dragon', 'vampire-spawn', 'wraith']],
  ];

  // FUZZ_SEEDS=30 plays more fights when hunting for a rule the options and the referee disagree on.
  const SEEDS = Array.from({ length: Number(process.env.FUZZ_SEEDS ?? 2) }, (_, index) => index + 1);

  const PARTIES: ReadonlyArray<readonly HeroId[]> = [
    ['lira', 'doran', 'maren', 'tavi'],
    ['korg', 'suna', 'aldric', 'nira'],
    ['melis', 'yaren', 'kaan', 'zehra'],
    // The same characters with their other subclasses.
    ['korg-zealot', 'maren-light', 'aldric-vengeance', 'nira-gloom'],
    ['korg-wild-heart', 'maren-war', 'aldric-ancients', 'doran-assassin'],
    ['lira-battle-master', 'doran-trickster', 'melis-valor', 'suna-shadow'],
    ['lira-tactician', 'lira-eldritch', 'melis-glamour', 'suna-elements'],
    ['yaren-moon', 'kaan-clockwork', 'zehra-archfey', 'lira'],
    ['yaren-sea', 'zehra-old-one', 'korg', 'maren'],
    ['nira-beast', 'kaan-wild', 'tavi-abjurer', 'tavi-diviner'],
    ['nira-sea', 'nira-sky', 'kaan-wild', 'melis'],
    ['maren-trickery', 'kaan-shadow', 'zehra-celestial', 'tavi-illusionist'],
    ['yaren-stars', 'suna-mercy', 'doran-soulknife', 'aldric'],
    // Characters that took feats.
    ['lira-polearm', 'aldric-shield', 'nira-sharpshooter', 'tavi-adept'],
    ['doran-duelist', 'korg-crusher', 'kaan-touched', 'maren-healer'],
    ['lira-brawler', 'aldric-protector', 'melis', 'yaren'],
  ];
  // The party with magic items. It is kept apart so that the stat blocks below keep the parties they had.
  const GEARED: readonly HeroId[] = ['lira-armed', 'tavi-wands', 'doran-ringed', 'maren'];
  // The party of other species, kept apart for the same reason.
  const KINDRED: readonly HeroId[] = ['korg-aasimar', 'maren-aasimar', 'yaren-goliath', 'zehra-dragonborn'];
  // The party with the support spells of stage 4, wave 1.
  const WARDED: readonly HeroId[] = ['lira', 'maren-warden', 'tavi-shaper', 'korg'];
  // The party with the harmful areas of wave 2.
  const BLIGHTED: readonly HeroId[] = ['yaren-thorns', 'tavi-reaver', 'zehra-void', 'maren-guardian'];
  // The party with the Player's Handbook spells of wave 2 that strike.
  const STRUCK: readonly HeroId[] = ['aldric-smiter', 'nira-volley', 'zehra-frost', 'tavi-static'];
  // The party that undoes spells, changes forms and raises walls, of wave 3.
  const UNDOING: readonly HeroId[] = ['tavi-undoer', 'kaan-undoer', 'zehra-undoer', 'yaren-undoer'];
  // The party of stage 5: lights, fog, the Darkness of a spell and Silence.
  const VEILED: readonly HeroId[] = ['tavi-lamplighter', 'maren-dawn', 'yaren-mist', 'zehra-dusk'];
  // The party with the last spells the engine resolves: auras, a duel, a crown and a shell.
  const LATE: readonly HeroId[] = ['tavi-warder', 'aldric-duelist', 'maren-calm', 'yaren-shell'];
  // The party of stage 6: creatures that fight beside whoever called them.
  const CALLING: readonly HeroId[] = ['tavi-keeper', 'maren-exorcist', 'yaren-caller', 'lira'];
  // The party that brings its companions along: two familiars and a Paladin's steed.
  const ATTENDED: readonly HeroId[] = ['tavi-owl', 'zehra-cat', 'aldric-rider', 'maren-raiser'];
  const TRIED = [...PARTIES, GEARED, KINDRED, WARDED, BLIGHTED, STRUCK, UNDOING, VEILED, LATE, CALLING, ATTENDED];

  /** Where everyone stood, for a fight that did not end: the stalemate can be read off the failure. */
  const standing = (encounter: Encounter): string =>
    Object.values(encounter.combatants)
      .map((c) => `${c.id} ${c.hp}/${c.hpMax} ${c.at?.x},${c.at?.y} [${c.conditions.map((state) => state.id).join(' ')}] ${c.concentration ?? ''}`)
      .join('; ');

  /** What every fight must leave behind, however it went. */
  function endedWell(where: string, encounter: Encounter, refused: string[]): void {
    fingerprint(where, encounter);
    if (!encounter.over) expect.fail(`${where} did not end: ${standing(encounter)}`);
    expect(refused.join('\n'), where).toBe('');
    for (const c of Object.values(encounter.combatants)) {
      expect(c.hp, `${c.name}, ${where}`).toBeGreaterThanOrEqual(0);
      expect(c.hp, `${c.name}, ${where}`).toBeLessThanOrEqual(c.hpMax);
      for (const left of c.slots ?? []) expect(left, `${c.name} slots, ${where}`).toBeGreaterThanOrEqual(0);
      for (const [resource, left] of Object.entries(c.resources ?? {})) expect(left, `${c.name} ${resource}, ${where}`).toBeGreaterThanOrEqual(0);
    }
  }

  it('plays to the end with random legal choices: every offered option is accepted, and everyone keeps a square of its own', () => {
    for (const members of TRIED) {
      for (const [level, enemies] of LINEUPS) {
        for (const seed of SEEDS) {
          const { encounter, refused } = runFight(seed * 31 + level, level, enemies, members);
          endedWell(`${members.join(', ')} at level ${level}, seed ${seed}`, encounter, refused);
        }
      }
    }
  }, 60_000 + SEEDS.length * TRIED.length * 3000);

  // Levels 13 to 16, with the spells of levels 7 and 8. These fights are kept apart so that the ones above stay as they were.
  const HIGH_LINEUPS: Array<[number, string[]]> = [
    [13, ['stone-giant', 'young-black-dragon', 'vampire-spawn', 'wraith', 'bandit-captain']],
    [15, ['glabrezu', 'archmage', 'ghoul', 'ghoul', 'mage']],
    [16, ['cloud-giant', 'young-blue-dragon', 'vampire-spawn', 'bandit-captain']],
    [16, ['frost-giant', 'young-red-dragon', 'troll', 'imp', 'imp']],
  ];
  const HIGH_PARTIES: ReadonlyArray<readonly HeroId[]> = [
    ['tavi-archmage', 'maren-herald', 'kaan-storm', 'melis-word'],
    ['tavi-prism', 'yaren-quake', 'zehra-warden', 'lira'],
    ['korg', 'suna', 'aldric', 'nira'],
    ['doran', 'lira-battle-master', 'aldric-vengeance', 'zehra'],
    ['kaan-clockwork', 'zehra-archfey', 'tavi-illusionist', 'maren-trickery'],
    ['yaren-moon', 'melis-glamour', 'korg-zealot', 'nira-gloom'],
  ];

  it('plays to the end at levels 13 to 16 as well', () => {
    for (const members of HIGH_PARTIES) {
      HIGH_LINEUPS.forEach(([level, enemies], lineup) => {
        for (const seed of SEEDS) {
          const { encounter, refused } = runFight(seed * 31 + level + lineup, level, enemies, members);
          endedWell(`${members.join(', ')} at level ${level} against ${enemies[0]}, seed ${seed}`, encounter, refused);
        }
      });
    }
  }, 60_000 + SEEDS.length * HIGH_PARTIES.length * 12_000);

  // Levels 17 to 20, with the spells of level 9, the Epic Boons and the strongest stat blocks. Each party meets half of the lineups.
  const EPIC_LINEUPS: Array<[number, string[]]> = [
    [17, ['adult-red-dragon', 'archmage', 'mage']],
    [18, ['lich', 'mage', 'vampire-spawn', 'vampire-spawn']],
    [19, ['balor', 'marilith', 'mage']],
    [20, ['pit-fiend', 'archmage', 'iron-golem']],
    [20, ['solar', 'adult-blue-dragon']],
    [20, ['tarrasque']],
  ];
  const EPIC_PARTIES: ReadonlyArray<readonly HeroId[]> = [
    ['tavi', 'maren', 'kaan', 'melis'],
    ['yaren', 'zehra', 'aldric', 'nira'],
    ['lira', 'korg', 'doran', 'suna'],
    ['lira-battle-master', 'korg-zealot', 'doran-assassin', 'suna-shadow'],
    ['lira-eldritch', 'korg-wild-heart', 'doran-trickster', 'suna-elements'],
    ['doran-soulknife', 'suna-mercy', 'tavi-archmage', 'maren-herald'],
  ];

  it('plays to the end at levels 17 to 20 as well', () => {
    EPIC_PARTIES.forEach((members, party) => {
      EPIC_LINEUPS.forEach(([level, enemies], lineup) => {
        if ((party + lineup) % 2 !== 0) return;
        for (const seed of SEEDS) {
          const { encounter, refused } = runFight(seed * 31 + level + lineup, level, enemies, members);
          endedWell(`${members.join(', ')} at level ${level} against ${enemies[0]}, seed ${seed}`, encounter, refused);
        }
      });
    });
  }, 60_000 + SEEDS.length * EPIC_PARTIES.length * 20_000);

  it('plays to the end in Dim Light and in Darkness, where half the party sees nothing', () => {
    for (const light of ['dim', 'dark'] as const) {
      for (const members of [PARTIES[0]!, PARTIES[1]!, UNDOING, VEILED]) {
        for (const [level, enemies] of LINEUPS) {
          const { encounter, refused } = runFight(7 * 31 + level, level, enemies, members, light);
          endedWell(`${members.join(', ')} at level ${level}, in ${light} light`, encounter, refused);
        }
      }
    }
  }, 120_000);

  // The spell components rule: the hands, the focuses and the materials keep the options and the referee of one mind.
  it('plays to the end with the spell components rule, with a full pack and with an empty one', () => {
    const fights: Array<[number, string[], readonly HeroId[]]> = [
      ...TRIED.map((members, n): [number, string[], readonly HeroId[]] => [...LINEUPS[n % LINEUPS.length]!, members]),
      ...HIGH_PARTIES.map((members, n): [number, string[], readonly HeroId[]] => [...HIGH_LINEUPS[n % HIGH_LINEUPS.length]!, members]),
      ...EPIC_PARTIES.map((members, n): [number, string[], readonly HeroId[]] => [...EPIC_LINEUPS[n % EPIC_LINEUPS.length]!, members]),
    ];
    fights.forEach(([level, enemies, members], n) => {
      for (const bag of ['full', 'bare'] as const) {
        if (level > 12 && bag === 'bare') continue;
        for (const seed of SEEDS.slice(1)) {
          const { encounter, refused } = runFight(seed * 31 + n, level, enemies, members, undefined, bag);
          if (!encounter.over) expect.fail(`${members.join(', ')} did not end: ${standing(encounter)}`);
          expect(refused.join('\n'), `${members.join(', ')} at level ${level}, ${bag} pack, seed ${seed}`).toBe('');
          for (const c of Object.values(encounter.combatants)) {
            for (const [key, left] of Object.entries(c.kit?.bag ?? {})) expect(left, `${c.name} ${key}`).toBeGreaterThanOrEqual(0);
            expect((c.kit?.held?.length ?? 0) + (c.hasShield && c.kit ? 1 : 0), `${c.name} holds ${c.kit?.held?.join(', ')}`).toBeLessThanOrEqual(2);
          }
        }
      }
    });
  }, 60_000 + SEEDS.length * 60 * 6000);

  // The Ready action: what is held back is let go in the middle of somebody else's turn.
  it('plays to the end with the Ready action', () => {
    const fights: Array<[number, string[], readonly HeroId[]]> = [
      ...TRIED.map((members, n): [number, string[], readonly HeroId[]] => [...LINEUPS[n % LINEUPS.length]!, members]),
      ...HIGH_PARTIES.map((members, n): [number, string[], readonly HeroId[]] => [...HIGH_LINEUPS[n % HIGH_LINEUPS.length]!, members]),
      ...EPIC_PARTIES.map((members, n): [number, string[], readonly HeroId[]] => [...EPIC_LINEUPS[n % EPIC_LINEUPS.length]!, members]),
    ];
    fights.forEach(([level, enemies, members], n) => {
      for (const seed of SEEDS.slice(1)) {
        const { encounter, refused } = runFight(seed * 31 + n, level, enemies, members, undefined, n % 3 === 0 ? 'full' : undefined, true);
        if (!encounter.over) expect.fail(`${members.join(', ')} did not end: ${standing(encounter)}`);
        expect(refused.join('\n'), `${members.join(', ')} at level ${level}, seed ${seed}`).toBe('');
        for (const c of Object.values(encounter.combatants)) expect(c.readied, `${c.name} still holds something back`).toBeUndefined();
      }
    });
  }, 60_000 + SEEDS.length * 60 * 6000);

  // MONSTER_SAMPLE=1 plays every one of them; one in three keeps the everyday run short.
  it('plays stat blocks that do more than attack', () => {
    const sample = Number(process.env.MONSTER_SAMPLE ?? 3);
    const special = allMonsters().filter((entry) => entry.actions || entry.passives || entry.spellcasting || entry.legendary || entry.attacks.some((attack) => attack.effects || attack.conditional));
    expect(special.length).toBeGreaterThan(150);
    special.forEach((entry, position) => {
      if (position % sample !== 0) return;
      const level = Math.min(MAX_LEVEL, Math.max(1, Math.round(entry.challengeRating)));
      const members = PARTIES[position % PARTIES.length]!;
      const { encounter, refused } = runFight(17 + position, level, [entry.index, entry.index], members);
      endedWell(`${entry.index} against ${members.join(', ')} at level ${level}`, encounter, refused);
      // One in three of those meets the magic items too.
      if (position % (sample * 3) !== 0) return;
      const geared = runFight(17 + position, level, [entry.index, entry.index], GEARED);
      endedWell(`${entry.index} against ${GEARED.join(', ')} at level ${level}`, geared.encounter, geared.refused);
    });
  }, 400_000);
});
