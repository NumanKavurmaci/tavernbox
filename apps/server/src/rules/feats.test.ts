import {
  EPIC_BOONS,
  EPIC_BOON_LEVEL,
  GENERAL_FEATS,
  GENERAL_FEAT_DEFS,
  ORIGIN_FEATS,
  FIGHTING_STYLES,
  characterView,
  currentId,
  fixedRng,
  sharedRestBenefits,
  turnOptions,
  validateBuild,
  type Character,
  type CharacterBuild,
  type Encounter,
  type LevelFeat,
} from '@dnd/rules-engine';
import { allFeats } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { act, arena, cast, code, content, custom, d20s, engaged, eventsOf, featuresOf, foe, hero, hit, melee, monster, parts, pc, saveOf, stand, swing, turnOf, use, used, without } from './helpers.ts';

/** The problems a level 12 sample character's build has once its feats are these. */
const problems = (base: Parameters<typeof custom>[0], feats: LevelFeat[], changes: Partial<CharacterBuild> = {}): string[] => {
  const build = hero(base, 12).build;
  return validateBuild({ ...build, ...changes, feats: build.feats!.map((own, slot) => feats[slot] ?? own) }, content).map((issue) => issue.code);
};
const sheetOf = (...args: Parameters<typeof custom>) => characterView(custom(...args), content).sheet;

describe('feats: the data and the engine agree', () => {
  it('knows every feat in the data', () => {
    const known = new Set<string>([...ORIGIN_FEATS, ...GENERAL_FEATS, ...EPIC_BOONS, ...FIGHTING_STYLES]);
    const feats = allFeats();
    expect(feats.map((feat) => feat.index).filter((index) => !known.has(index))).toEqual([]);
    expect(feats).toHaveLength(55);
    // Epic Boons are the feats of level 19, and the engine marks the same twelve.
    const boons = feats.filter((feat) => feat.type === 'epic-boon');
    expect(boons.map((feat) => feat.index).sort()).toEqual([...EPIC_BOONS].sort());
    expect(boons.every((feat) => feat.minLevel === EPIC_BOON_LEVEL && GENERAL_FEAT_DEFS[feat.index as keyof typeof GENERAL_FEAT_DEFS].epic)).toBe(true);
  });

  it('asks for the abilities and prerequisites the data lists', () => {
    for (const feat of allFeats()) {
      if (feat.type !== 'general' || !feat.abilityIncrease) continue;
      const def = GENERAL_FEAT_DEFS[feat.index as keyof typeof GENERAL_FEAT_DEFS];
      expect(def, feat.index).toBeDefined();
      expect([...def.abilities].sort(), feat.index).toEqual([...(feat.abilityIncrease ?? [])].sort());
      expect([...(def.minimum ?? [])].sort(), feat.index).toEqual([...(feat.minimumScore?.anyOf ?? [])].sort());
      expect(def.requires?.replace(/s$/, ''), feat.index).toBe(feat.requires?.replace(/s$/, ''));
      expect(def.magic?.schools, feat.index).toEqual(feat.spellChoice?.schools);
    }
  });
});

describe('feats on the character sheet', () => {
  it('raises the chosen ability by one, up to 20', () => {
    const sheet = sheetOf('lira', 12, { feats: [{ id: 'great-weapon-master', ability: 'str' }] });
    expect(sheet.abilities.str).toBe(19);
    expect(sheet.feats).toContain('great-weapon-master');
    expect(sheet.featAbilities['great-weapon-master']).toBe('str');
    expect(problems('lira', [{ id: 'great-weapon-master', ability: 'dex' }])).toContain('feat-ability');
    // Tavi's Intelligence is 20 with both increases: a third one has nowhere to go.
    expect(problems('tavi', [...hero('tavi', 12).build.feats!.slice(0, 2), { id: 'telekinetic', ability: 'int' }])).toContain('asi-cap');
  });

  it('checks prerequisites and repeats', () => {
    expect(problems('tavi', [{ id: 'great-weapon-master', ability: 'str' }])).toContain('feat-prerequisite');
    expect(problems('doran', [{ id: 'shield-master', ability: 'str' }])).toContain('feat-prerequisite');
    expect(problems('doran', [{ id: 'heavy-armor-master', ability: 'con' }])).toContain('feat-prerequisite');
    expect(problems('lira', [{ id: 'war-caster', ability: 'int' }])).toContain('feat-prerequisite');
    expect(problems('lira', [{ id: 'sentinel', ability: 'str' }, { id: 'sentinel', ability: 'str' }])).toContain('feat-repeat');
    expect(problems('tavi', [{ id: 'elemental-adept', ability: 'int', damageType: 'fire' }, { id: 'elemental-adept', ability: 'int', damageType: 'fire' }])).toContain('feat-damage-type');
    expect(problems('tavi', [{ id: 'elemental-adept', ability: 'int', damageType: 'fire' }, { id: 'elemental-adept', ability: 'int', damageType: 'cold' }])).toEqual([]);
    expect(problems('lira', [{ id: 'heavy-armor-master', ability: 'con' }, { id: 'shield-master', ability: 'str' }])).toEqual([]);
  });

  it('gives Tough, Speedy, Resilient and Skill Expert their numbers', () => {
    const plain = characterView(hero('lira', 12), content).sheet;
    const tough = sheetOf('lira', 12, { build: { humanFeat: { id: 'tough' } } });
    expect(tough.hpMax).toBe(plain.hpMax + 24);
    const quick = sheetOf('doran', 12, { feats: [{ id: 'speedy', ability: 'dex' }, { id: 'resilient', ability: 'wis' }, { id: 'skill-expert', ability: 'cha', skill: 'arcana', expertise: 'arcana' }] });
    const doran = characterView(hero('doran', 12), content).sheet;
    expect(quick.speed).toBe(doran.speed + 10);
    expect(doran.savingThrowProficiencies).not.toContain('wis');
    expect(quick.savingThrowProficiencies).toContain('wis');
    // Wisdom 10 became 11: the modifier is the same, the Proficiency Bonus is new.
    expect(quick.savingThrows.wis).toBe(doran.savingThrows.wis + quick.proficiencyBonus);
    expect(quick.skillProficiencies).toContain('arcana');
    expect(quick.skillExpertise).toContain('arcana');
    expect(problems('doran', [{ id: 'skill-expert', ability: 'cha', skill: 'stealth', expertise: 'stealth' }])).toContain('feat-skill');
    expect(problems('doran', [{ id: 'skill-expert', ability: 'cha', skill: 'arcana', expertise: 'history' }])).toContain('feat-expertise');
    expect(problems('doran', [{ id: 'resilient', ability: 'dex' }])).toContain('feat-ability');
  });

  it('teaches the spells of Fey-Touched, Shadow-Touched and Telekinetic', () => {
    const sheet = sheetOf('lira', 12, { feats: [{ id: 'fey-touched', ability: 'wis', spell: 'bless' }, { id: 'telekinetic', ability: 'int' }] });
    const spell = (index: string) => sheet.spells.find((known) => known.index === index);
    expect(spell('misty-step')).toMatchObject({ ability: 'wis', freeCast: 'free-cast:misty-step', source: 'feat' });
    expect(spell('bless')).toMatchObject({ ability: 'wis', freeCast: 'free-cast:bless' });
    expect(spell('mage-hand')).toMatchObject({ ability: 'int' });
    expect(sheet.resourcesMax['free-cast:misty-step']).toBe(1);
    expect(problems('lira', [{ id: 'fey-touched', ability: 'wis', spell: 'fireball' }])).toContain('feat-spell');
    expect(problems('lira', [{ id: 'shadow-touched', ability: 'cha', spell: 'bless' }])).toContain('feat-spell');
    expect(problems('lira', [{ id: 'shadow-touched', ability: 'cha', spell: 'false-life' }])).toEqual([]);
  });

  it('gives a Musician three instruments', () => {
    const sheet = sheetOf('lira', 12, { build: { humanFeat: { id: 'musician', instruments: ['lute', 'flute', 'drum'] } } });
    expect(sheet.tools).toEqual(expect.arrayContaining(['lute', 'flute', 'drum']));
    const build = hero('lira', 1).build;
    const bad = validateBuild({ ...build, humanFeat: { id: 'musician', instruments: ['lute', 'lute', 'drum'] } }, content).map((issue) => issue.code);
    expect(bad).toContain('musician-instruments');
  });
});

/* ------------------------------------------------------------------ */
/* In a fight                                                         */
/* ------------------------------------------------------------------ */

/** A fight the first character opens, with ogres in the same zone. */
const ring = (heroes: Character[], ogres = 2): Encounter => arena([...heroes.map((one) => pc(one)), ...Array.from({ length: ogres }, (_, n) => monster('ogre', `o${n + 1}`, 'near'))]);
/** Ends turns, with every die showing this face, until it is the creature's turn again. */
const comesTo = (enc: Encounter, id: string, face: number): Encounter => {
  let next = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s([], face)).encounter;
  while (currentId(next) !== id) next = act(next, { type: 'end_turn', actorId: currentId(next)! }, d20s([], face)).encounter;
  return next;
};
const attackOf = (step: { events: Parameters<typeof eventsOf>[0] }, n = 0) => eventsOf(step.events, 'attack')[n]!;
const left = (enc: Encounter, id: string, resource: string): number => enc.combatants[id]!.resources![resource]!;
const hp = (enc: Encounter, id: string): number => enc.combatants[id]!.hp;

describe('Origin feats in a fight', () => {
  it('Lucky: a Luck Point is Advantage on the next roll, or a second d20 for an attacker', () => {
    const enc = ring([custom('lira', 5, { build: { humanFeat: { id: 'lucky' } } })]);
    expect(left(enc, 'lira', 'luck-points')).toBe(3);
    expect(featuresOf(enc, 'lira')).toContain('lucky');
    const primed = act(enc, use('lira', 'lucky'));
    expect(left(primed.encounter, 'lira', 'luck-points')).toBe(2);
    expect(code(() => act(primed.encounter, use('lira', 'lucky')))).toBe('already-active');
    const attack = act(primed.encounter, hit('lira', 'o1', 'greatsword'), d20s([2, 15], 3));
    expect(attackOf(attack)).toMatchObject({ hit: true, roll: { mode: 'advantage', rolls: [2, 15] } });
    expect(attackOf(attack).roll.advantage).toContain('Lucky');
    // The point is spent on that one roll.
    const second = act(attack.encounter, hit('lira', 'o1', 'greatsword'), d20s([15], 3));
    expect(attackOf(second).roll.mode).toBe('normal');

    // An ogre's hit is rolled again and the lower d20 stands.
    const ogre = turnOf(enc, 'o1');
    const spoiled = act(ogre, swing(ogre, 'o1', 'lira'), d20s([15, 2], 3));
    expect(attackOf(spoiled)).toMatchObject({ hit: false });
    expect(used(spoiled)).toContain('lucky');
    expect(left(spoiled.encounter, 'lira', 'luck-points')).toBe(2);
    // A miss costs nothing, and the player can keep the points.
    expect(left(act(ogre, swing(ogre, 'o1', 'lira'), d20s([2], 3)).encounter, 'lira', 'luck-points')).toBe(3);
    const kept = without(ogre, 'lira', 'lucky');
    expect(attackOf(act(kept, swing(kept, 'o1', 'lira'), d20s([15], 3))).hit).toBe(true);
  });

  it("Healer: Battle Medic spends an ally's Hit Die, and healing dice reroll a 1", () => {
    const medic = custom('maren', 5, { feats: [{ id: 'healer' }], gear: ['healers-kit'] });
    const enc = ring([medic, hero('lira', 5)]);
    enc.combatants.lira!.hp = 10;
    expect(featuresOf(enc, 'maren')).toContain('battle-medic');
    // Lira's d10 shows 6, plus the medic's Proficiency Bonus.
    const tended = act(enc, use('maren', 'battle-medic', { targets: ['lira'] }), d20s([], 6));
    expect(eventsOf(tended.events, 'heal')[0]).toMatchObject({ targetId: 'lira', amount: 9 });
    expect(tended.encounter.combatants.lira!.hitDice).toBe(4);
    expect(tended.encounter.combatants.maren!.turn.actions).toBe(0);
    // Cure Wounds: the first d8 shows a 1 and is rolled again.
    const cured = act(enc, cast('maren', 'cure-wounds', { targets: ['lira'] }), fixedRng([1, 5, 4]));
    // 5 + 4, Wisdom 3, Disciple of Life 3.
    expect(eventsOf(cured.events, 'heal')[0]!.amount).toBe(15);
    const spent = structuredClone(enc);
    spent.combatants.lira!.hitDice = 0;
    expect(code(() => act(spent, use('maren', 'battle-medic', { targets: ['lira'] })))).toBe('no-uses');
    const noKit = ring([custom('maren', 5, { feats: [{ id: 'healer' }] }), hero('lira', 5)]);
    expect(code(() => act(noKit, use('maren', 'battle-medic', { targets: ['lira'] })))).toBe('no-item');
    expect(featuresOf(noKit, 'maren')).not.toContain('battle-medic');
  });

  it('Tavern Brawler: a d4 Unarmed Strike that can push once a turn', () => {
    const enc = ring([custom('lira', 5, { build: { humanFeat: { id: 'tavern-brawler' } } })]);
    const punch = act(enc, hit('lira', 'o1', 'unarmed', { push: true }), d20s([15], 3));
    expect(parts(punch)).toEqual(['Unarmed Strike 1d4+4 bludgeoning']);
    expect(melee(punch.encounter, 'o1')).toEqual([]);
    expect(code(() => act(punch.encounter, hit('lira', 'o2', 'unarmed', { push: true }), d20s([15], 3)))).toBe('once-per-turn');
    expect(code(() => act(enc, hit('lira', 'o1', 'greatsword', { push: true }), d20s([15], 3)))).toBe('no-feature');
    // A 1 on the d4 is rolled again.
    expect(eventsOf(act(enc, hit('lira', 'o1', 'unarmed'), fixedRng([15, 1, 3])).events, 'damage')[0]!.parts[0]!.rolls).toEqual([3]);
    const offered = turnOptions(enc, 'lira').attacks.find((attack) => attack.weapon === 'unarmed')!;
    expect(offered.push).toBe(true);
  });
});

describe('Fighting Style feats', () => {
  it('Dueling adds 2 to a one-handed weapon, Thrown Weapon Fighting to a thrown one', () => {
    const duelist = ring([custom('aldric', 5, { build: { fightingStyle: 'dueling' } })]);
    expect(parts(act(duelist, hit('aldric', 'o1', 'longsword'), d20s([15], 3)))).toEqual(['Longsword 1d8+6 slashing']);
    // Two hands on the sword give the bigger die and lose the bonus.
    const unshielded = ring([custom('aldric', 5, { build: { fightingStyle: 'dueling' }, equipped: { shield: false } })]);
    expect(parts(act(unshielded, hit('aldric', 'o1', 'longsword', { twoHanded: true }), d20s([15], 3)))).toEqual(['Longsword 1d10+4 slashing']);
    const thrower = arena([pc(custom('lira', 5, { build: { fightingStyle: 'thrown-weapon-fighting' } })), monster('ogre', 'o1', 'far')]);
    // Beyond 30 feet a javelin is thrown with Disadvantage.
    expect(parts(act(thrower, hit('lira', 'o1', 'javelin'), d20s([15, 15], 3)))).toEqual(['Javelin 1d6+6 piercing']);
    const close = ring([custom('lira', 5, { build: { fightingStyle: 'thrown-weapon-fighting' } })]);
    expect(parts(act(close, hit('lira', 'o1', 'javelin'), d20s([15], 3)))).toEqual(['Javelin 1d6+4 piercing']);
  });

  it('Unarmed Fighting: a d8 strike, a d6 behind a Shield, and 1d4 to a grappled creature each turn', () => {
    const brawler = custom('lira', 5, { build: { fightingStyle: 'unarmed-fighting' } });
    const enc = ring([brawler]);
    expect(parts(act(enc, hit('lira', 'o1', 'unarmed'), d20s([15], 3)))).toEqual(['Unarmed Strike 1d8+4 bludgeoning']);
    const shielded = ring([custom('lira', 5, { build: { fightingStyle: 'unarmed-fighting' }, gear: ['shield'], equipped: { shield: true } })]);
    expect(parts(act(shielded, hit('lira', 'o1', 'unarmed'), d20s([15], 3)))).toEqual(['Unarmed Strike 1d6+4 bludgeoning']);
    // The ogre fails its save against the grapple; on Lira's next turn it takes 1d4.
    const held = act(enc, hit('lira', 'o1', 'unarmed', { unarmed: 'grapple' }), d20s([2], 3));
    expect(held.encounter.combatants.o1!.conditions.map((entry) => entry.id)).toContain('grappled');
    const before = hp(held.encounter, 'o1');
    expect(hp(comesTo(held.encounter, 'lira', 3), 'o1')).toBe(before - 3);
  });

  it('Protection: a friend beside with a Shield turns the attack into a roll with Disadvantage', () => {
    const guard = custom('aldric', 5, { build: { fightingStyle: 'protection' } });
    const enc = turnOf(engaged(engaged(ring([guard, hero('tavi', 5)]), 'o1', 'tavi'), 'o1', 'aldric'), 'o1');
    const blocked = act(enc, swing(enc, 'o1', 'tavi'), d20s([15, 2], 3));
    expect(attackOf(blocked)).toMatchObject({ hit: false, roll: { mode: 'disadvantage' } });
    expect(used(blocked)).toContain('protection');
    expect(blocked.encounter.combatants.aldric!.reactionUsed).toBe(true);
    // The Reaction is spent, yet the Paladin keeps shielding the Wizard until its own turn.
    const o2 = engaged(turnOf(blocked.encounter, 'o2'), 'o2', 'tavi');
    expect(attackOf(act(o2, swing(o2, 'o2', 'tavi'), d20s([15, 2], 3))).roll.mode).toBe('disadvantage');
    // Not for itself, and not when the player turned it off.
    expect(attackOf(act(enc, swing(enc, 'o1', 'aldric'), d20s([2], 3))).roll.mode).toBe('normal');
    const off = without(enc, 'aldric', 'protection');
    expect(attackOf(act(off, swing(off, 'o1', 'tavi'), d20s([15], 3))).roll.mode).toBe('normal');
  });

  it('Interception: a friend beside takes 1d10 + Proficiency Bonus off the damage', () => {
    const guard = custom('lira', 5, { build: { fightingStyle: 'interception' } });
    const enc = turnOf(engaged(engaged(ring([guard, hero('tavi', 5)]), 'o1', 'tavi'), 'o1', 'lira'), 'o1');
    const before = hp(enc, 'tavi');
    // The club deals 2d8+4 with threes: 10; the d10 shows 3 and takes 3 + 3 off.
    const struck = act(enc, swing(enc, 'o1', 'tavi'), d20s([15], 3));
    expect(used(struck)).toContain('interception');
    expect(hp(struck.encounter, 'tavi')).toBe(before - 4);
    expect(struck.encounter.combatants.lira!.reactionUsed).toBe(true);
    const off = without(enc, 'lira', 'interception');
    expect(hp(act(off, swing(off, 'o1', 'tavi'), d20s([15], 3)).encounter, 'tavi')).toBe(before - 10);
  });
});

describe('General feats with a weapon', () => {
  it('Great Weapon Master: the Proficiency Bonus on a Heavy hit, and Hew after a Critical Hit or a kill', () => {
    const enc = ring([custom('lira', 5, { feats: [{ id: 'great-weapon-master', ability: 'str' }] })]);
    const blow = act(enc, hit('lira', 'o1', 'greatsword'), d20s([15], 3));
    expect(parts(blow)).toEqual(['Greatsword 2d6+7 slashing']);
    expect(code(() => act(blow.encounter, hit('lira', 'o1', 'greatsword', { hew: true }), d20s([15], 3)))).toBe('no-first-attack');
    expect(turnOptions(blow.encounter, 'lira').attacks.some((attack) => attack.hew)).toBe(false);
    const crit = act(enc, hit('lira', 'o1', 'greatsword'), d20s([20], 3));
    expect(turnOptions(crit.encounter, 'lira').attacks.find((attack) => attack.hew)).toMatchObject({ weapon: 'greatsword', damage: '2d6+4' });
    // Hew is a Bonus Action, so it lacks the damage the Attack action adds.
    const hew = act(crit.encounter, hit('lira', 'o1', 'greatsword', { hew: true }), d20s([15], 3));
    expect(used(hew)).toContain('hew');
    expect(parts(hew)).toEqual(['Greatsword 2d6+4 slashing']);
    expect(hew.encounter.combatants.lira!.turn.bonusUsed).toBe(true);
    expect(code(() => act(hew.encounter, hit('lira', 'o1', 'greatsword', { hew: true }), d20s([15], 3)))).not.toBe('no error');
    // A kill opens it too.
    const weak = structuredClone(enc);
    weak.combatants.o1!.hp = 5;
    const kill = act(weak, hit('lira', 'o1', 'greatsword'), d20s([15], 3));
    expect(kill.encounter.combatants.lira!.turn.hew).toBe('greatsword');
    // A javelin is not Heavy.
    expect(parts(act(enc, hit('lira', 'o1', 'javelin'), d20s([15], 3)))).toEqual(['Javelin 1d6+4 piercing']);
  });

  it('Polearm Master: a Bonus Action strike with the butt, and a strike at whoever walks up', () => {
    const lancer = custom('lira', 5, { feats: [{ id: 'polearm-master', ability: 'str' }], gear: ['glaive'] });
    const enc = ring([lancer]);
    expect(code(() => act(enc, hit('lira', 'o1', 'glaive', { pole: true }), d20s([15], 3)))).toBe('no-first-attack');
    const first = act(enc, hit('lira', 'o1', 'glaive'), d20s([15], 3));
    expect(turnOptions(first.encounter, 'lira').attacks.find((attack) => attack.pole)).toMatchObject({ weapon: 'glaive', damage: '1d4+4', damageType: 'bludgeoning' });
    const butt = act(first.encounter, hit('lira', 'o1', 'glaive', { pole: true }), d20s([15], 3));
    expect(used(butt)).toContain('pole-strike');
    expect(parts(butt)).toEqual(['Glaive 1d4+4 bludgeoning']);
    // A greatsword earns no Pole Strike.
    const sword = act(enc, hit('lira', 'o1', 'greatsword'), d20s([15], 3));
    expect(code(() => act(sword.encounter, hit('lira', 'o1', 'greatsword', { pole: true }), d20s([15], 3)))).toBe('no-first-attack');

    // An ogre that walks up to her is struck first... after its own attack is rolled.
    const open = turnOf(ring([lancer], 1), 'o1');
    // From 20 feet away it comes into the 10-foot reach of her glaive.
    stand(open, 'o1', 7, 6);
    const charge = act(open, swing(open, 'o1', 'lira'), d20s([2, 15], 3));
    expect(used(charge)).toContain('reactive-strike');
    expect(attackOf(charge, 1)).toMatchObject({ attackerId: 'lira', targetId: 'o1', attack: 'Glaive', hit: true });
    expect(charge.encounter.combatants.lira!.reactionUsed).toBe(true);
    const off = without(open, 'lira', 'reactive-strike');
    expect(eventsOf(act(off, swing(off, 'o1', 'lira'), d20s([2], 3)).events, 'attack')).toHaveLength(1);
  });

  it('Sentinel: strikes the creature that hits a friend, stops it, and ignores Disengage', () => {
    const sentinel = custom('lira', 5, { feats: [{ id: 'sentinel', ability: 'str' }] });
    const enc = turnOf(engaged(engaged(ring([sentinel, hero('tavi', 5)], 1), 'o1', 'tavi'), 'o1', 'lira'), 'o1');
    const guarded = act(enc, swing(enc, 'o1', 'tavi'), d20s([15, 15], 3));
    expect(used(guarded)).toContain('sentinel');
    expect(attackOf(guarded, 1)).toMatchObject({ attackerId: 'lira', targetId: 'o1', opportunity: true, hit: true });
    expect(guarded.encounter.combatants.o1!.effects.map((effect) => effect.id)).toContain('halted');
    // Not when the ogre hits her, or misses the Wizard.
    expect(eventsOf(act(enc, swing(enc, 'o1', 'lira'), d20s([15], 3)).events, 'attack')).toHaveLength(1);
    expect(eventsOf(act(enc, swing(enc, 'o1', 'tavi'), d20s([2], 3)).events, 'attack')).toHaveLength(1);

    const careful = act(enc, { type: 'action', actorId: 'o1', action: 'disengage' });
    const away = act(careful.encounter, { type: 'move', actorId: 'o1', to: { x: 9, y: 6 } }, d20s([15], 3));
    expect(attackOf(away)).toMatchObject({ attackerId: 'lira', opportunity: true });
    // Tavi has no such training: the ogre disengaged from it.
    expect(eventsOf(away.events, 'attack')).toHaveLength(1);
  });

  it('Sharpshooter and Crossbow Expert shoot in melee and at long range without Disadvantage', () => {
    const archer = custom('nira', 5, { feats: [{ id: 'sharpshooter', ability: 'dex' }], gear: ['hand-crossbow'] });
    const melee = engaged(ring([archer], 1), 'nira', 'o1');
    expect(attackOf(act(melee, hit('nira', 'o1', 'longbow'), d20s([15], 3))).roll.mode).toBe('normal');
    const plain = engaged(ring([custom('nira', 5, { gear: ['hand-crossbow'] })], 1), 'nira', 'o1');
    expect(attackOf(act(plain, hit('nira', 'o1', 'longbow'), d20s([15, 15], 3))).roll.mode).toBe('disadvantage');
    // A hand crossbow's normal range is 30 feet: the far zone is long range.
    const far = arena([pc(archer), monster('ogre', 'o1', 'far')]);
    expect(attackOf(act(far, hit('nira', 'o1', 'hand-crossbow'), d20s([15], 3))).roll.mode).toBe('normal');
    const plainFar = arena([pc(custom('nira', 5, { gear: ['hand-crossbow'] })), monster('ogre', 'o1', 'far')]);
    expect(attackOf(act(plainFar, hit('nira', 'o1', 'hand-crossbow'), d20s([15, 15], 3))).roll.mode).toBe('disadvantage');

    const expert = custom('nira', 5, { feats: [{ id: 'crossbow-expert', ability: 'dex' }], gear: ['hand-crossbow'] });
    const close = engaged(ring([expert], 1), 'nira', 'o1');
    expect(attackOf(act(close, hit('nira', 'o1', 'hand-crossbow'), d20s([15], 3))).roll.mode).toBe('normal');
    // The extra attack of the Light property keeps the Dexterity modifier with a hand crossbow.
    const first = act(close, hit('nira', 'o1', 'shortsword'), d20s([15], 3));
    // (The shortsword's Vex gives the next attack Advantage.)
    expect(parts(act(first.encounter, hit('nira', 'o1', 'hand-crossbow', { extra: true }), d20s([15, 15], 3)))[0]).toBe('Hand Crossbow 1d6+4 piercing');
    const firstPlain = act(plain, hit('nira', 'o1', 'shortsword'), d20s([15], 3));
    expect(parts(act(firstPlain.encounter, hit('nira', 'o1', 'hand-crossbow', { extra: true }), d20s([15, 15], 3)))[0]).toBe('Hand Crossbow 1d6 piercing');
  });

  it('Dual Wielder: the extra attack can use any one-handed Melee weapon', () => {
    const twin = custom('doran', 4, { feats: [{ id: 'dual-wielder', ability: 'dex' }], gear: ['rapier'] });
    const enc = ring([twin], 1);
    const first = act(enc, hit('doran', 'o1', 'shortsword'), d20s([15], 3));
    const second = act(first.encounter, hit('doran', 'o1', 'rapier', { extra: true }), d20s([15], 3));
    expect(parts(second)).toEqual(['Rapier 1d8 piercing']);
    expect(turnOptions(first.encounter, 'doran').attacks.some((attack) => attack.extra && attack.weapon === 'rapier')).toBe(true);
    const plain = ring([custom('doran', 4, { gear: ['rapier'] })], 1);
    const plainFirst = act(plain, hit('doran', 'o1', 'shortsword'), d20s([15], 3));
    expect(code(() => act(plainFirst.encounter, hit('doran', 'o1', 'rapier', { extra: true }), d20s([15], 3)))).not.toBe('no error');
    expect(turnOptions(plainFirst.encounter, 'doran').attacks.some((attack) => attack.extra && attack.weapon === 'rapier')).toBe(false);
  });

  it('Defensive Duelist: the Proficiency Bonus on Armor Class when that turns a melee hit', () => {
    const duelist = custom('doran', 4, { feats: [{ id: 'defensive-duelist', ability: 'dex' }] });
    const enc = turnOf(ring([duelist]), 'o1');
    const ac = enc.combatants.doran!.ac;
    const face = ac - 6;
    // The club's total equals the Armor Class: the parry lifts it by 2.
    const parried = act(enc, swing(enc, 'o1', 'doran'), d20s([face], 3));
    expect(attackOf(parried)).toMatchObject({ hit: false, armorClass: ac + 2 });
    expect(used(parried)).toContain('defensive-duelist');
    expect(parried.encounter.combatants.doran!.reactionUsed).toBe(true);
    // The bonus lasts against the next ogre, with no Reaction left.
    const next = turnOf(parried.encounter, 'o2');
    expect(attackOf(act(next, swing(next, 'o2', 'doran'), d20s([face + 1], 3)))).toMatchObject({ hit: false, armorClass: ac + 2 });
    // A blow too good to parry does not waste the Reaction.
    const clean = act(enc, swing(enc, 'o1', 'doran'), d20s([face + 2], 3));
    expect(attackOf(clean).hit).toBe(true);
    expect(clean.encounter.combatants.doran!.reactionUsed).toBe(false);
  });

  it('Shield Master: a bash after a hit, and no damage on a Dexterity save made', () => {
    const basher = custom('aldric', 5, { feats: [{ id: 'shield-master', ability: 'str' }] });
    const enc = ring([basher]);
    expect(turnOptions(enc, 'aldric').attacks.find((attack) => attack.weapon === 'longsword' && !attack.extra)!.bash).toEqual(['push', 'prone']);
    const down = act(enc, hit('aldric', 'o1', 'longsword', { bash: 'prone' }), d20s([15, 2], 3));
    expect(used(down)).toContain('shield-bash');
    expect(saveOf(down)).toMatchObject({ ability: 'str', dc: 15, success: false });
    expect(down.encounter.combatants.o1!.conditions.map((entry) => entry.id)).toContain('prone');
    const back = act(enc, hit('aldric', 'o1', 'longsword', { bash: 'push' }), d20s([15, 2], 3));
    expect(melee(back.encounter, 'o1')).toEqual([]);
    expect(melee(act(enc, hit('aldric', 'o1', 'longsword', { bash: 'push' }), d20s([15, 19], 3)).encounter, 'o1')).toEqual(['aldric']);
    expect(code(() => act(down.encounter, hit('aldric', 'o2', 'longsword', { bash: 'prone' }), d20s([15, 2], 3)))).toBe('once-per-turn');
    expect(code(() => act(ring([hero('aldric', 5)]), hit('aldric', 'o1', 'longsword', { bash: 'prone' }), d20s([15, 2], 3)))).toBe('no-feature');

    // Burning Hands: the save made, the Shield takes the half that is left.
    const fire = arena([foe(hero('tavi', 5), 'near'), pc(basher)]);
    const before = hp(fire, 'aldric');
    const saved = act(fire, cast('tavi', 'burning-hands', { targets: ['aldric'] }), d20s([19], 3));
    expect(used(saved)).toContain('interpose-shield');
    expect(hp(saved.encounter, 'aldric')).toBe(before);
    expect(saved.encounter.combatants.aldric!.reactionUsed).toBe(true);
    expect(hp(act(fire, cast('tavi', 'burning-hands', { targets: ['aldric'] }), d20s([2], 3)).encounter, 'aldric')).toBe(before - 9);
  });

  it('Crusher, Piercer and Slasher', () => {
    const crusher = custom('korg', 5, { feats: [{ id: 'crusher', ability: 'str' }], gear: ['maul'] });
    const enc = ring([crusher]);
    const shoved = act(enc, hit('korg', 'o1', 'maul', { push: true }), d20s([15], 3));
    expect(melee(shoved.encounter, 'o1')).toEqual([]);
    expect(code(() => act(enc, hit('korg', 'o1', 'greataxe', { push: true }), d20s([15], 3)))).toBe('no-feature');
    // A Critical Hit leaves the ogre open: attacks against it have Advantage.
    const crit = act(enc, hit('korg', 'o1', 'maul'), d20s([20], 3));
    expect(crit.encounter.combatants.o1!.effects.map((effect) => effect.id)).toContain('crusher');
    expect(attackOf(act(crit.encounter, hit('korg', 'o1', 'maul'), d20s([2, 15], 3))).roll.advantage).toContain('Crusher');

    const piercer = custom('nira', 5, { feats: [{ id: 'piercer', ability: 'dex' }] });
    const shot = arena([pc(piercer), monster('ogre', 'o1', 'near')]);
    // The d8 shows 2 and is rolled again: 7.
    const pierced = act(shot, hit('nira', 'o1', 'longbow'), fixedRng([15, 2, 7]));
    expect(eventsOf(pierced.events, 'damage')[0]!.parts[0]).toMatchObject({ rolls: [7], total: 7 + 4 });
    // A 6 stays, and so does a low die on the second hit of the turn.
    expect(eventsOf(act(shot, hit('nira', 'o1', 'longbow'), fixedRng([15, 6])).events, 'damage')[0]!.parts[0]!.rolls).toEqual([6]);
    expect(eventsOf(act(pierced.encounter, hit('nira', 'o1', 'longbow'), fixedRng([15, 2, 5])).events, 'damage')[0]!.parts[0]!.rolls).toEqual([2]);
    // A Critical Hit rolls one more die.
    expect(parts(act(shot, hit('nira', 'o1', 'longbow'), d20s([20], 6)))).toContain('Piercer 1d8 piercing');

    const slasher = custom('aldric', 5, { feats: [{ id: 'slasher', ability: 'str' }] });
    const cut = act(ring([slasher]), hit('aldric', 'o1', 'longsword'), d20s([15], 3));
    expect(cut.encounter.combatants.o1!.effects.map((effect) => effect.id)).toContain('hobbled');
    expect(cut.encounter.combatants.o1!.effects.map((effect) => effect.id)).not.toContain('slasher');
    const deep = act(ring([slasher]), hit('aldric', 'o1', 'longsword'), d20s([20], 3));
    expect(deep.encounter.combatants.o1!.effects.map((effect) => effect.id)).toEqual(expect.arrayContaining(['hobbled', 'slasher']));
    const ogre = turnOf(deep.encounter, 'o1');
    expect(attackOf(act(ogre, swing(ogre, 'o1', 'aldric'), d20s([15, 15], 3))).roll.disadvantage).toContain('Slasher');
  });

  it('Heavy Armor Master takes the Proficiency Bonus off a weapon blow', () => {
    const enc = turnOf(ring([custom('lira', 5, { feats: [{ id: 'heavy-armor-master', ability: 'con' }] })]), 'o1');
    const before = hp(enc, 'lira');
    expect(hp(act(enc, swing(enc, 'o1', 'lira'), d20s([15], 3)).encounter, 'lira')).toBe(before - 7);
  });

  it('Speedy: Opportunity Attacks against the character have Disadvantage', () => {
    const enc = engaged(ring([custom('doran', 4, { feats: [{ id: 'speedy', ability: 'dex' }] })], 1), 'doran', 'o1');
    const away = act(enc, { type: 'move', actorId: 'doran', to: { x: 3, y: 1 } }, d20s([15, 2], 3));
    expect(attackOf(away)).toMatchObject({ opportunity: true, hit: false, roll: { mode: 'disadvantage' } });
  });
});

describe('General feats with magic', () => {
  it('War Caster keeps Concentration with Advantage; Mage Slayer breaks it with Disadvantage', () => {
    const caster = custom('maren', 5, { feats: [{ id: 'war-caster', ability: 'wis' }] });
    const blessed = act(ring([caster], 1), cast('maren', 'bless', { targets: ['maren'] }), d20s([], 1));
    const ogre = turnOf(blessed.encounter, 'o1');
    const hurt = act(ogre, swing(ogre, 'o1', 'maren'), d20s([15, 2, 15], 1));
    expect(saveOf(hurt).roll).toMatchObject({ mode: 'advantage', rolls: [2, 15] });
    expect(eventsOf(hurt.events, 'concentration')[0]!.kept).toBe(true);

    const slayer = custom('lira', 5, { feats: [{ id: 'mage-slayer', ability: 'str' }] });
    const duel = arena([foe(hero('maren', 5), 'near'), pc(slayer)]);
    const focus = act(duel, cast('maren', 'bless', { targets: ['maren'] }), d20s([], 1));
    const turn = turnOf(focus.encounter, 'lira');
    const struck = act(turn, hit('lira', 'maren', 'greatsword'), d20s([15, 15, 2], 1));
    expect(saveOf(struck).roll).toMatchObject({ mode: 'disadvantage', rolls: [15, 2] });
    expect(eventsOf(struck.events, 'concentration')[0]!.kept).toBe(false);
  });

  it('Mage Slayer, Guarded Mind: one failed mental save a rest becomes a success', () => {
    const slayer = custom('lira', 5, { feats: [{ id: 'mage-slayer', ability: 'str' }] });
    const enc = arena([foe(hero('maren', 5), 'near'), pc(slayer)]);
    expect(left(enc, 'lira', 'guarded-mind')).toBe(1);
    const held = act(enc, cast('maren', 'hold-person', { targets: ['lira'] }), d20s([2], 1));
    // The roll fails, and the mind holds anyway.
    expect(saveOf(held)).toMatchObject({ ability: 'wis', success: false });
    expect(used(held)).toContain('guarded-mind');
    expect(left(held.encounter, 'lira', 'guarded-mind')).toBe(0);
    expect(held.encounter.combatants.lira!.conditions).toEqual([]);
    // The second time the mind is on its own.
    const again = structuredClone(enc);
    again.combatants.lira!.resources!['guarded-mind'] = 0;
    expect(saveOf(act(again, cast('maren', 'hold-person', { targets: ['lira'] }), d20s([2], 1))).success).toBe(false);
    const off = without(enc, 'lira', 'guarded-mind');
    expect(saveOf(act(off, cast('maren', 'hold-person', { targets: ['lira'] }), d20s([2], 1))).success).toBe(false);
  });

  it('Elemental Adept: no 1s on the dice, and Resistance does not help', () => {
    const adept = custom('tavi', 5, { feats: [{ id: 'elemental-adept', ability: 'int', damageType: 'fire' }] });
    const tough = (who: Character): Encounter => {
      const enc = ring([who], 1);
      enc.combatants.o1!.resistances = ['fire', 'cold'];
      return enc;
    };
    const before = 68;
    // Fire Bolt at level 5 is 2d10: two 1s count as 2s, and all 4 get through.
    expect(hp(act(tough(adept), cast('tavi', 'fire-bolt', { targets: ['o1'] }), d20s([15], 1)).encounter, 'o1')).toBe(before - 4);
    expect(hp(act(tough(hero('tavi', 5)), cast('tavi', 'fire-bolt', { targets: ['o1'] }), d20s([15], 1)).encounter, 'o1')).toBe(before - 1);
    // An area spell too: Burning Hands, 3d6, save failed.
    expect(hp(act(tough(adept), cast('tavi', 'burning-hands', { targets: ['o1'] }), d20s([2], 1)).encounter, 'o1')).toBe(before - 6);
    // Another element is as it was.
    expect(hp(act(tough(adept), cast('tavi', 'ray-of-frost', { targets: ['o1'] }), d20s([15], 1)).encounter, 'o1')).toBe(before - 1);
  });

  it('Telekinetic: a Bonus Action shove, toward or away', () => {
    const mind = custom('tavi', 5, { feats: [{ id: 'telekinetic', ability: 'int' }] });
    const enc = engaged(ring([mind, hero('lira', 5)], 2), 'o1', 'tavi');
    expect(featuresOf(enc, 'tavi')).toContain('telekinetic-shove');
    const away = act(enc, use('tavi', 'telekinetic-shove', { targets: ['o1'], choice: 'away' }), d20s([2], 1));
    expect(saveOf(away)).toMatchObject({ ability: 'str', success: false });
    expect(melee(away.encounter, 'o1')).toEqual([]);
    expect(away.encounter.combatants.tavi!.turn.bonusUsed).toBe(true);
    expect(melee(act(enc, use('tavi', 'telekinetic-shove', { targets: ['o1'], choice: 'away' }), d20s([19], 1)).encounter, 'o1')).toContain('tavi');
    // The other Ogre, 10 feet off with nothing in between, is drawn 5 feet nearer.
    const apart = structuredClone(enc);
    stand(apart, 'o2', 1, 3);
    const pulled = act(apart, use('tavi', 'telekinetic-shove', { targets: ['o2'], choice: 'toward' }), d20s([2], 1));
    expect(melee(pulled.encounter, 'o2')).toEqual(['tavi']);
    // A friend lets itself be moved 5 feet, with no save.
    const stuck = engaged(enc, 'o2', 'lira');
    const freed = act(stuck, use('tavi', 'telekinetic-shove', { targets: ['lira'], choice: 'away' }), d20s([], 1));
    expect(freed.encounter.combatants.lira!.at).toEqual({ x: 3, y: 8 });
    expect(eventsOf(freed.events, 'save')).toEqual([]);
    expect(code(() => act(stuck, use('tavi', 'telekinetic-shove', { targets: ['lira'], choice: 'toward' }), d20s([], 1)))).toBe('invalid-choice');
  });

  it('Fey-Touched: Misty Step and the chosen spell once a day without a slot', () => {
    const touched = custom('lira', 5, { feats: [{ id: 'fey-touched', ability: 'wis', spell: 'bless' }] });
    const enc = ring([touched], 1);
    const step = act(enc, cast('lira', 'misty-step', { at: { x: 9, y: 6 }, free: true }));
    expect(step.encounter.combatants.lira!.zone).toBe('far');
    expect(left(step.encounter, 'lira', 'free-cast:misty-step')).toBe(0);
    expect(turnOptions(step.encounter, 'lira').spells.map((spell) => spell.spell)).not.toContain('misty-step');
    expect(left(act(enc, cast('lira', 'bless', { targets: ['lira'], free: true })).encounter, 'lira', 'free-cast:bless')).toBe(0);
  });
});

describe('feats at a rest', () => {
  it('Inspiring Leader gives Temporary Hit Points, a Musician Heroic Inspiration', () => {
    const leader = custom('aldric', 5, { feats: [{ id: 'inspiring-leader', ability: 'cha' }] });
    const shared = sharedRestBenefits([leader, hero('lira', 5), hero('tavi', 5)], content);
    const bonus = 5 + characterView(leader, content).sheet.abilityModifiers.cha;
    expect(shared.map((character) => [character.id, character.tempHp])).toEqual([['aldric', bonus], ['lira', bonus], ['tavi', bonus]]);
    const bard = custom('lira', 1, { build: { humanFeat: { id: 'musician', instruments: ['lute', 'flute', 'drum'] } } });
    const played = sharedRestBenefits([bard, hero('doran', 1), hero('tavi', 1), hero('maren', 1)], content);
    // Proficiency Bonus 2: two allies, not the Musician.
    expect(played.map((character) => [character.id, character.heroicInspiration])).toEqual([['doran', 1], ['tavi', 1]]);
  });
});
