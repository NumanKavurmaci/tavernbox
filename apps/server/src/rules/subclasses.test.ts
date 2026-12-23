import {
  RuleError,
  WILD_SURGES,
  applyCombatant,
  characterCheck,
  armorClassOf,
  changeRestChoices,
  characterView,
  fixedRng,
  levelUp,
  levelUpChoices,
  engagePair,
  lastingAreas,
  longRest,
  resistsType,
  sharedRestBenefits,
  shortRest,
  turnOptions,
  validateBuild,
  wildSurge,
  type AutoReaction,
  type CombatCommand,
  type Combatant,
  type Encounter,
  type ManeuverId,
  type Rng,
} from '@dnd/rules-engine';
import { wildMagicSurgeTable } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { act, arena, cast, code, content, d20s, engaged, eventsOf, featuresOf, foe, hero, hit, ids, melee, monster, noDice, parts, pc, pit, saveOf, stand, swing, turnOf, use, used, without, type HeroId, type Step } from './helpers.ts';



describe('choosing a subclass', () => {
  it('asks for it at level 3 and falls back on the first one', () => {
    expect(levelUpChoices(hero('korg', 2).build)).toContain('subclassId');
    expect(characterView(hero('korg', 3), content).sheet.subclassId).toBe('path-of-the-berserker');
    expect(characterView(hero('korg-zealot', 3), content).sheet).toMatchObject({ subclassId: 'path-of-the-zealot', subclassName: 'Path of the Zealot' });
    // Before level 3 there is no subclass and none of its features.
    expect(characterView(hero('korg-zealot', 2), content).sheet.subclassId).toBeUndefined();
  });
});

describe('Path of the Wild Heart', () => {
  it('picks an animal each time the Rage begins', () => {
    const enc = pit('korg-wild-heart', 3, ['lira']);
    const me = 'korg-wild-heart';
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'rage')).toMatchObject({ choices: ['bear', 'eagle', 'wolf'] });
    expect(code(() => act(enc, use(me, 'rage', { choice: 'owl' }), noDice))).toBe('invalid-choice');

    // Bear: Resistance to everything but Force, Necrotic, Psychic and Radiant.
    const bear = act(enc, use(me, 'rage', { choice: 'bear' }), noDice).encounter;
    expect(resistsType(bear.combatants[me]!, 'fire')).toBe(true);
    expect(resistsType(bear.combatants[me]!, 'psychic')).toBe(false);
    expect(turnOptions(bear, me).features.find((feature) => feature.feature === 'rage')?.choices).toBeUndefined();

    // Eagle: Dash and Disengage ride on the Bonus Action, now and on later turns.
    const before = enc.combatants[me]!.turn.movement;
    const eagle = act(enc, use(me, 'rage', { choice: 'eagle' }), noDice).encounter;
    expect(eagle.combatants[me]!.turn.movement).toBeGreaterThan(before);
    expect(ids(eagle.combatants[me]!.effects)).toContain('disengage');
    expect(resistsType(eagle.combatants[me]!, 'fire')).toBe(false);
    const later = turnOf(act(eagle, { type: 'end_turn', actorId: me }, d20s([10, 10, 10, 10])).encounter, me);
    expect(featuresOf(later, me)).toContain('rage-of-the-wilds');
    expect(act(later, use(me, 'rage-of-the-wilds'), noDice).encounter.combatants[me]!.turn).toMatchObject({ bonusUsed: true });

    // Wolf: allies have Advantage against the enemies next to the Barbarian.
    let wolf = act(enc, use(me, 'rage', { choice: 'wolf' }), noDice).encounter;
    wolf = act(wolf, hit(me, 'o1', 'greataxe'), d20s([12], 3)).encounter;
    wolf = turnOf(act(wolf, { type: 'end_turn', actorId: me }, noDice).encounter, 'lira');
    const strike = act(wolf, hit('lira', 'o1', 'greatsword'), d20s([12, 5], 3));
    expect(eventsOf(strike.events, 'attack')[0]!.roll.advantage).toContain('Rage of the Wilds');
    const elsewhere = act(wolf, hit('lira', 'o2', 'greatsword'), d20s([12], 3));
    expect(eventsOf(elsewhere.events, 'attack')[0]!.roll.advantage).not.toContain('Rage of the Wilds');
  });
});

describe('Path of the Zealot', () => {
  const me = 'korg-zealot';

  it('burns the first hit of each turn with Divine Fury', () => {
    const raging = act(pit(me, 6), use(me, 'rage'), noDice).encounter;
    const first = act(raging, hit(me, 'o1', 'greataxe'), d20s([12], 3));
    expect(parts(first)).toEqual(['Greataxe 1d12+6 slashing', 'Divine Fury 1d6+3 necrotic']);
    const second = act(first.encounter, hit(me, 'o1', 'greataxe'), d20s([12], 3));
    expect(parts(second)).toEqual(['Greataxe 1d12+6 slashing']);
    // Not without the Rage.
    expect(parts(act(pit(me, 6), hit(me, 'o1', 'greataxe'), d20s([12], 3)))).toEqual(['Greataxe 1d12+4 slashing']);
  });

  it('heals itself with Warrior of the Gods dice', () => {
    const enc = pit(me, 6);
    expect(enc.combatants[me]!.resources).toMatchObject({ 'warrior-of-the-gods': 5 });
    // Unhurt, there is nothing to heal.
    expect(featuresOf(enc, me)).not.toContain('warrior-of-the-gods');
    enc.combatants[me]!.hp = 10;
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'warrior-of-the-gods')).toMatchObject({ cost: 'bonus', uses: 5, choices: ['1', '2', '3', '4', '5'] });
    const healed = act(enc, use(me, 'warrior-of-the-gods', { choice: '3' }), d20s([], 7));
    expect(healed.encounter.combatants[me]).toMatchObject({ hp: 31, resources: { 'warrior-of-the-gods': 2 }, turn: { bonusUsed: true } });
    expect(code(() => act(healed.encounter, use(me, 'warrior-of-the-gods', { choice: '3' }), noDice))).toBe('invalid-choice');
  });

  it('rerolls one failed save per Rage with Fanatical Focus', () => {
    const calm = arena([foe(hero('maren', 5)), pc(hero(me, 6), 'far')]);
    // Hold Person asks for a Wisdom save. Without the Rage a 5 simply fails.
    const held = act(calm, { type: 'cast', actorId: 'maren', spell: 'hold-person', targets: [me] }, d20s([5]));
    expect(eventsOf(held.events, 'save').map((event) => event.success)).toEqual([false]);

    let enc = arena([pc(hero(me, 6), 'far'), foe(hero('maren', 5))]);
    enc = turnOf(act(enc, use(me, 'rage'), noDice).encounter, 'maren');
    const again = act(enc, { type: 'cast', actorId: 'maren', spell: 'hold-person', targets: [me] }, d20s([5, 13]));
    expect(used(again)).toEqual(['fanatical-focus']);
    // The second roll adds the Rage Damage: 13 + 1 Wisdom + 2.
    expect(eventsOf(again.events, 'save').map((event) => [event.roll?.total, event.success])).toEqual([[6, false], [16, true]]);
    // Once per Rage: an attack keeps the Rage going, and the next failed save stands.
    let next = turnOf(act(again.encounter, { type: 'end_turn', actorId: 'maren' }, noDice).encounter, me);
    next = act(next, hit(me, 'maren', 'greataxe'), d20s([12, 10, 10], 3)).encounter;
    next = turnOf(act(next, { type: 'end_turn', actorId: me }, noDice).encounter, 'maren');
    expect(ids(next.combatants[me]!.effects)).toContain('rage');
    const once = act(next, { type: 'cast', actorId: 'maren', spell: 'hold-person', targets: [me] }, d20s([5]));
    expect(used(once)).toEqual([]);
    expect(eventsOf(once.events, 'save').map((event) => event.success)).toEqual([false]);
  });

  it('rouses its allies with Zealous Presence', () => {
    const enc = pit(me, 10, ['lira']);
    expect(featuresOf(enc, me)).toContain('zealous-presence');
    const roused = act(enc, use(me, 'zealous-presence'), noDice);
    expect(eventsOf(roused.events, 'feature')[0]).toMatchObject({ feature: 'zealous-presence', targets: ['lira'] });
    expect(roused.encounter.combatants[me]!.resources).toMatchObject({ 'zealous-presence': 0, rage: 4 });
    const lira = turnOf(act(roused.encounter, { type: 'end_turn', actorId: me }, noDice).encounter, 'lira');
    const strike = act(lira, hit('lira', 'o1', 'greatsword'), d20s([12, 5], 3));
    expect(eventsOf(strike.events, 'attack')[0]!.roll.advantage).toContain('Zealous Presence');
    // With the use gone, a use of Rage pays for another.
    const back = turnOf(lira, me);
    expect(ids(back.combatants.lira!.effects)).not.toContain('zealous-presence');
    expect(act(back, use(me, 'zealous-presence'), noDice).encounter.combatants[me]!.resources).toMatchObject({ 'zealous-presence': 0, rage: 3 });
  });
});

describe('Light Domain', () => {
  const me = 'maren-light';

  it('keeps its domain spells prepared and burns its enemies with Radiance of the Dawn', () => {
    const view = characterView(hero(me, 5), content);
    expect(view.sheet.spells.filter((spell) => spell.source === 'subclass').map((spell) => spell.index)).toEqual([
      'burning-hands',
      'faerie-fire',
      'scorching-ray',
      'see-invisibility',
      'daylight',
      'fireball',
    ]);
    const enc = arena([pc(hero(me, 5)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'near'), monster('ogre', 'o3', 'far')]);
    expect(featuresOf(enc, me)).toContain('radiance-of-the-dawn');
    // 2d10 + 5 Radiant damage, a Constitution save for half: one ogre fails, one succeeds. Allies and the far ogre are left out.
    const dawn = act(enc, use(me, 'radiance-of-the-dawn'), d20s([2, 18], 6));
    expect(eventsOf(dawn.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['o1', 17], ['o2', 8]]);
    expect(dawn.encounter.combatants[me]).toMatchObject({ resources: { 'channel-divinity': 1 }, turn: { actions: 0 } });
  });

  it('dazzles an attacker with Warding Flare', () => {
    let enc = arena([monster('ogre', 'o1', 'near'), pc(hero(me, 6)), pc(hero('lira', 6))]);
    expect(enc.combatants[me]!.resources).toMatchObject({ 'warding-flare': 4 });
    // The ogre attacks the Fighter: the Cleric's Reaction gives the roll Disadvantage and, from level 6, the target Temporary Hit Points.
    const flared = act(enc, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: 'Greatclub' }, d20s([15, 3], 4));
    expect(used(flared)).toEqual(['warding-flare']);
    expect(eventsOf(flared.events, 'attack')[0]).toMatchObject({ hit: false, roll: { disadvantage: ['Warding Flare'] } });
    expect(flared.encounter.combatants).toMatchObject({ [me]: { reactionUsed: true, resources: { 'warding-flare': 3 } }, lira: { tempHp: 12 } });
    // Switched off, the roll is a plain one.
    enc = structuredClone(enc);
    enc.combatants[me]!.settings = { ...enc.combatants[me]!.settings!, reactions: { 'warding-flare': false } };
    const plain = act(enc, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: 'Greatclub' }, d20s([15], 4));
    expect(eventsOf(plain.events, 'attack')[0]).toMatchObject({ hit: true, roll: { disadvantage: [] } });
  });
});

describe('War Domain', () => {
  const me = 'maren-war';

  it('attacks as a Bonus Action with War Priest', () => {
    const enc = pit(me, 5);
    const bonus = turnOptions(enc, me).attacks.filter((attack) => attack.bonus);
    expect(bonus.map((attack) => attack.weapon)).toContain('mace');
    const struck = act(enc, hit(me, 'o1', 'mace', { bonus: true }), d20s([12], 3));
    expect(used(struck)).toContain('war-priest');
    expect(struck.encounter.combatants[me]).toMatchObject({ resources: { 'war-priest': 3 }, turn: { bonusUsed: true, actions: 1 } });
    expect(code(() => act(struck.encounter, hit(me, 'o1', 'mace', { bonus: true }), d20s([12])))).toBe('no-bonus-action');
  });

  it('turns a near miss into a hit with Guided Strike', () => {
    const enc = pit(me, 5, ['lira']);
    // The Cleric's own miss by 10 or less: Channel Divinity, no Reaction.
    const own = act(enc, hit(me, 'o1', 'mace'), d20s([2], 3));
    expect(used(own)).toEqual(['guided-strike']);
    expect(eventsOf(own.events, 'attack')[0]).toMatchObject({ hit: true, roll: { extra: [{ label: 'Guided Strike', value: 10 }] } });
    expect(own.encounter.combatants[me]).toMatchObject({ resources: { 'channel-divinity': 1 }, reactionUsed: false });
    // An ally's miss costs the Reaction as well.
    const lira = turnOf(act(enc, { type: 'end_turn', actorId: me }, noDice).encounter, 'lira');
    const helped = act(lira, hit('lira', 'o1', 'greatsword'), d20s([2], 3));
    expect(eventsOf(helped.events, 'attack')[0]).toMatchObject({ hit: true });
    expect(helped.encounter.combatants[me]).toMatchObject({ resources: { 'channel-divinity': 1 }, reactionUsed: true });
    // A natural 1 stays a miss.
    expect(used(act(enc, hit(me, 'o1', 'mace'), d20s([1])))).toEqual([]);
  });

  it("casts Shield of Faith without a slot or Concentration through War God's Blessing", () => {
    const enc = pit(me, 6, ['lira']);
    const option = turnOptions(enc, me).spells.find((spell) => spell.spell === 'shield-of-faith')!;
    expect(option).toMatchObject({ free: true });
    const slots = [...enc.combatants[me]!.slots!];
    const blessed = act(enc, { type: 'cast', actorId: me, spell: 'shield-of-faith', targets: ['lira'], free: true }, noDice);
    expect(blessed.encounter.combatants[me]).toMatchObject({ slots, resources: { 'channel-divinity': 2 } });
    expect(blessed.encounter.combatants[me]!.concentration).toBeUndefined();
    expect(ids(blessed.encounter.combatants.lira!.effects)).toContain('shield-of-faith');
    // Before level 6 the domain's spells take a slot.
    expect(code(() => act(pit(me, 5, ['lira']), { type: 'cast', actorId: me, spell: 'spiritual-weapon', targets: ['o1'], free: true }, noDice))).toBe('no-free-cast');
  });
});

describe('Oath of Vengeance', () => {
  const me = 'aldric-vengeance';

  it('swears a Vow of Enmity that follows the Paladin to the next enemy', () => {
    const enc = pit(me, 3);
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'vow-of-enmity')).toMatchObject({ cost: 'free', targets: ['o1', 'o2'], maxTargets: 1 });
    const sworn = act(enc, use(me, 'vow-of-enmity', { targets: ['o1'] }), noDice).encounter;
    expect(sworn.combatants[me]).toMatchObject({ resources: { 'channel-divinity': 1 }, turn: { actions: 1 } });
    const strike = act(sworn, hit(me, 'o1', 'longsword'), d20s([12, 5], 3));
    expect(eventsOf(strike.events, 'attack')[0]!.roll.advantage).toEqual(['Vow of Enmity']);
    expect(eventsOf(act(sworn, hit(me, 'o2', 'longsword'), d20s([12], 3)).events, 'attack')[0]!.roll.advantage).toEqual([]);
    // The sworn enemy dies: the vow moves to the other ogre.
    sworn.combatants.o1!.hp = 1;
    const killed = act(sworn, hit(me, 'o1', 'longsword'), d20s([12, 5], 3)).encounter;
    expect(killed.combatants.o1!.dead).toBe(true);
    expect(killed.combatants.o2!.effects).toContainEqual({ id: 'vow-of-enmity', sourceId: me });
  });

  it('stops a fleeing enemy with Relentless Avenger', () => {
    let enc = arena([pc(hero(me, 7)), monster('ogre', 'o1', 'near')]);
    enc = act(enc, hit(me, 'o1', 'longsword'), d20s([12], 3)).encounter;
    enc = turnOf(act(enc, { type: 'end_turn', actorId: me }, noDice).encounter, 'o1');
    // The ogre walks away: the Opportunity Attack hits and its Speed is 0 for the rest of the turn.
    const fled = act(enc, { type: 'move', actorId: 'o1', to: { x: 9, y: 6 } }, d20s([15], 3));
    expect(eventsOf(fled.events, 'attack')[0]).toMatchObject({ opportunity: true, hit: true });
    expect(fled.encounter.combatants.o1).toMatchObject({ zone: 'near' });
    expect(ids(fled.encounter.combatants.o1!.effects)).toContain('halted');
    expect(ids(turnOf(act(fled.encounter, { type: 'end_turn', actorId: 'o1' }, noDice).encounter, 'o1').combatants.o1!.effects)).not.toContain('halted');
  });
});

describe('Oath of the Ancients', () => {
  const me = 'aldric-ancients';

  it("binds its enemies with Nature's Wrath", () => {
    const enc = pit(me, 3);
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'natures-wrath')).toMatchObject({ cost: 'action', targets: ['o1', 'o2'] });
    // Strength save against the spell save DC: one ogre fails, the other holds.
    const bound = act(enc, use(me, 'natures-wrath', { targets: ['o1', 'o2'] }), d20s([2, 18]));
    expect(ids(bound.encounter.combatants.o1!.conditions)).toContain('restrained');
    expect(ids(bound.encounter.combatants.o2!.conditions)).not.toContain('restrained');
    expect(bound.encounter.combatants[me]).toMatchObject({ resources: { 'channel-divinity': 1 }, turn: { actions: 0 } });
    expect(code(() => act(enc, use(me, 'natures-wrath', { targets: [me] }), noDice))).toBe('invalid-target');
  });

  it('halves Necrotic, Psychic and Radiant damage in its Aura of Warding', () => {
    const drain = (level: number): number => {
      const enc = arena([monster('specter', 's1', 'near'), pc(hero(me, level)), pc(hero('lira', level))]);
      const step = act(enc, { type: 'attack', actorId: 's1', targetId: 'lira', weapon: 'Life Drain' }, d20s([18], 4));
      return eventsOf(step.events, 'damage')[0]!.amount;
    };
    expect(drain(7)).toBe(Math.floor(drain(6) / 2));
  });
});

describe('Gloom Stalker', () => {
  const me = 'nira-gloom';

  it('is quick off the mark and steady of mind', () => {
    const base = characterView(hero('nira', 7), content).sheet;
    const sheet = characterView(hero(me, 7), content).sheet;
    expect(sheet.initiativeBonus).toBe(base.initiativeBonus + sheet.abilityModifiers.wis);
    expect(sheet.savingThrowProficiencies).toEqual(['str', 'dex', 'wis']);
    expect(sheet.savingThrows.wis).toBe(base.savingThrows.wis + sheet.proficiencyBonus);
    expect(sheet.spells.filter((spell) => spell.source === 'subclass').map((spell) => spell.index)).toEqual(['disguise-self', 'rope-trick']);
    // Ambusher's Leap: 10 feet more on the first turn only.
    const enc = pit(me, 3);
    expect(enc.combatants[me]!.turn.movement).toBe(enc.combatants[me]!.speed + 10);
    const round2 = turnOf(act(enc, { type: 'end_turn', actorId: me }, noDice).encounter, me);
    expect(round2.combatants[me]!.turn.movement).toBe(round2.combatants[me]!.speed);
  });

  it('adds a Dreadful Strike to a weapon hit once per turn', () => {
    const enc = pit(me, 5);
    expect(turnOptions(enc, me).attacks.find((attack) => attack.weapon === 'longbow')).toMatchObject({ dreadful: ['strike'] });
    const struck = act(enc, hit(me, 'o1', 'longbow', { dreadful: 'strike' }), d20s([12], 3));
    expect(parts(struck)).toContain('Dreadful Strike 2d6 psychic');
    expect(struck.encounter.combatants[me]!.resources).toMatchObject({ 'dread-ambusher': 1 });
    expect(turnOptions(struck.encounter, me).attacks.find((attack) => attack.weapon === 'longbow')!.dreadful).toBeUndefined();
    expect(code(() => act(struck.encounter, hit(me, 'o1', 'longbow', { dreadful: 'strike' }), d20s([12])))).toBe('once-per-turn');
    // A miss keeps the use.
    expect(act(enc, hit(me, 'o1', 'longbow', { dreadful: 'strike' }), d20s([1])).encounter.combatants[me]!.resources).toMatchObject({ 'dread-ambusher': 2 });
    expect(code(() => act(enc, hit(me, 'o1', 'longbow', { dreadful: 'mass-fear' }), d20s([12])))).toBe('no-feature');
  });

  it("spreads fear or strikes again with Stalker's Flurry", () => {
    const enc = pit(me, 11);
    expect(turnOptions(enc, me).attacks.find((attack) => attack.weapon === 'longbow')).toMatchObject({ dreadful: ['strike', 'sudden-strike', 'mass-fear'] });
    // Mass Fear: the target and those around it save on Wisdom or are Frightened.
    const fear = act(enc, hit(me, 'o1', 'longbow', { dreadful: 'mass-fear' }), d20s([12, 2, 18], 3));
    expect(parts(fear)).toContain('Dreadful Strike 2d8 psychic');
    expect(ids(fear.encounter.combatants.o1!.conditions)).toContain('frightened');
    expect(ids(fear.encounter.combatants.o2!.conditions)).not.toContain('frightened');
    // Sudden Strike: one more attack with the same weapon, at the other ogre.
    const sudden = act(enc, hit(me, 'o1', 'longbow', { dreadful: 'sudden-strike' }), d20s([12], 3));
    const follow = turnOptions(sudden.encounter, me).attacks.find((attack) => attack.sudden)!;
    expect(follow).toMatchObject({ weapon: 'longbow', targets: [{ id: 'o2' }] });
    const left = sudden.encounter.combatants[me]!.turn.attacksLeft;
    const second = act(sudden.encounter, hit(me, 'o2', 'longbow', { sudden: true }), d20s([12], 3));
    expect(second.encounter.combatants[me]!.turn).toMatchObject({ attacksLeft: left });
    expect(turnOptions(second.encounter, me).attacks.some((attack) => attack.sudden)).toBe(false);
    expect(code(() => act(sudden.encounter, hit(me, 'o1', 'longbow', { sudden: true }), d20s([12])))).toBe('invalid-target');
  });
});

describe('Assassin', () => {
  const me = 'doran-assassin';

  it('strikes first and hardest in the first round', () => {
    const sheet = characterView(hero(me, 3), content).sheet;
    expect(sheet.tools).toEqual(expect.arrayContaining(['disguise-kit', 'poisoners-kit']));
    const enc = pit(me, 3);
    // Against a creature that has not taken a turn: Advantage, so a Sneak Attack, with the Rogue's level added.
    const opening = act(enc, hit(me, 'o1', 'shortbow'), d20s([12, 5], 3));
    expect(eventsOf(opening.events, 'attack')[0]!.roll.advantage).toEqual(['Assassinate']);
    expect(parts(opening)).toEqual(['Shortbow 1d6+3 piercing', 'Sneak Attack 2d6 piercing', 'Assassinate 3 piercing']);
    // In round 2 the ogres have acted.
    const later = turnOf(act(enc, { type: 'end_turn', actorId: me }, noDice).encounter, me);
    expect(eventsOf(act(later, hit(me, 'o1', 'shortbow'), d20s([12], 3)).events, 'attack')[0]!.roll.advantage).toEqual([]);
  });

  it('keeps moving while it takes a Steady Aim, from level 9', () => {
    const aim = (level: number): Encounter => act(pit(me, level), use(me, 'steady-aim'), noDice).encounter;
    expect(aim(8).combatants[me]!.turn.movement).toBe(0);
    const roving = aim(9);
    expect(roving.combatants[me]!.turn.movement).toBeGreaterThan(0);
    // The aim still gives Advantage, alone: the first round is over for nobody yet, so use round 2.
    const round2 = turnOf(act(pit(me, 9), { type: 'end_turn', actorId: me }, noDice).encounter, me);
    const aimed = act(round2, use(me, 'steady-aim'), noDice).encounter;
    expect(eventsOf(act(aimed, hit(me, 'o1', 'shortbow'), d20s([12, 5], 3)).events, 'attack')[0]!.roll.advantage).toEqual(['Steady Aim']);
  });
});

/* ------------------------------------------------------------------ */
/* The second batch: Battle Master, Eldritch Knight, Arcane Trickster,  */
/* College of Valor, College of Glamour, Warrior of Shadow, Elements    */
/* ------------------------------------------------------------------ */

const maneuver = (actorId: string, id: ManeuverId, extra: Partial<Extract<CombatCommand, { type: 'feature' }>> = {}): CombatCommand => use(actorId, 'maneuver', { maneuver: id, ...extra });
const dice = (enc: Encounter, id: string): number => enc.combatants[id]!.resources!['superiority-dice']!;
/** A Battle Master with maneuvers of the test's choosing. */
const tactician = (maneuvers: ManeuverId[]): Combatant =>
  pc(levelUp(hero('lira', 2), { subclassId: 'battle-master', maneuvers, bonusSkills: ['history'], bonusTools: ['smiths-tools'] }, content));

describe('Battle Master', () => {
  const me = 'lira-battle-master';

  it('learns maneuvers, a skill and a tool, and more maneuvers and dice later', () => {
    const view = characterView(hero(me, 3), content);
    expect(view.sheet).toMatchObject({ maneuvers: ['precision-attack', 'riposte', 'trip-attack'], superiorityDie: 8 });
    expect(view.sheet.resourcesMax['superiority-dice']).toBe(4);
    expect(view.sheet.tools).toContain('smiths-tools');
    expect(view.sheet.skillProficiencies).toContain('history');
    const later = characterView(hero(me, 10), content).sheet;
    expect(later).toMatchObject({ superiorityDie: 10 });
    expect([later.maneuvers.length, later.resourcesMax['superiority-dice']]).toEqual([7, 5]);

    expect(levelUpChoices({ ...hero('lira', 2).build, subclassId: 'battle-master' })).toEqual(expect.arrayContaining(['maneuvers', 'bonusSkills', 'bonusTools']));
    expect(levelUpChoices(hero(me, 6).build)).toContain('maneuvers');
    expect(levelUpChoices(hero(me, 7).build)).not.toContain('maneuvers');
    const build = hero(me, 3).build;
    const codes = (change: Partial<typeof build>): string[] => validateBuild({ ...build, ...change }, content).map((issue) => issue.code);
    expect(codes({ maneuvers: ['riposte'] })).toContain('maneuvers');
    expect(codes({ maneuvers: ['riposte', 'riposte', 'parry'] })).toContain('maneuvers');
    expect(codes({ bonusSkills: ['arcana'] })).toContain('student-of-war');
    expect(codes({ bonusTools: ['lute'] })).toContain('student-of-war');
    expect(validateBuild({ ...hero('lira', 3).build, maneuvers: ['riposte'] }, content).map((issue) => issue.code)).toContain('maneuvers-unused');
  });

  it('spends a die on a hit for Trip Attack and only on a near miss for Precision Attack', () => {
    const enc = pit(me, 3);
    expect(turnOptions(enc, me).attacks[0]!.maneuvers).toEqual(['precision-attack', 'trip-attack']);
    const trip = act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'trip-attack' }), d20s([15, 2], 3));
    expect(parts(trip)).toContain('Trip Attack 1d8 slashing');
    expect(ids(trip.encounter.combatants['o1']!.conditions)).toContain('prone');
    expect(dice(trip.encounter, me)).toBe(3);
    const stands = act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'trip-attack' }), d20s([15, 19], 3));
    expect(ids(stands.encounter.combatants['o1']!.conditions)).not.toContain('prone');
    const miss = act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'trip-attack' }), d20s([2], 3));
    expect([dice(miss.encounter, me), used(miss)]).toEqual([4, []]);

    // An Ogre's Armor Class is 11: a 4 on the die comes to 9 or 10, and the d8 turns it into a hit.
    const precise = act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'precision-attack' }), d20s([4], 3));
    expect(eventsOf(precise.events, 'attack')[0]).toMatchObject({ hit: true });
    expect([dice(precise.encounter, me), used(precise)]).toEqual([3, ['precision-attack']]);
    const clean = act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'precision-attack' }), d20s([15], 3));
    expect([dice(clean.encounter, me), used(clean)]).toEqual([4, []]);
    const fumble = act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'precision-attack' }), d20s([1], 3));
    expect(dice(fumble.encounter, me)).toBe(4);

    expect(code(() => act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'parry' }), d20s([15])))).toBe('no-feature');
    expect(code(() => act(enc, hit(me, 'o1', 'unarmed', { maneuver: 'trip-attack', unarmed: 'grapple' }), d20s([15])))).toBe('not-unarmed');
    expect(code(() => act(pit('lira', 3), hit('lira', 'o1', 'greatsword', { maneuver: 'trip-attack' }), d20s([15])))).toBe('no-feature');
  });

  it('answers a melee miss with a Riposte, unless the player turned it off', () => {
    let enc = turnOf(act(pit(me, 3), hit(me, 'o1', 'greatsword'), d20s([15], 3)).encounter, 'o1');
    const riposte = act(enc, swing(enc, 'o1', me), d20s([2, 15], 3));
    expect(used(riposte)).toEqual(['riposte']);
    expect(parts(riposte)).toContain('Riposte 1d8 slashing');
    expect(riposte.encounter.combatants[me]).toMatchObject({ reactionUsed: true });
    expect(dice(riposte.encounter, me)).toBe(3);
    // The Reaction is gone: the next miss goes unanswered.
    const next = turnOf(riposte.encounter, 'o2');
    expect(used(act(next, swing(next, 'o2', me), d20s([2], 3)))).toEqual([]);

    enc = structuredClone(enc);
    enc.combatants[me]!.settings = { ...enc.combatants[me]!.settings!, reactions: { riposte: false } };
    expect(used(act(enc, swing(enc, 'o1', me), d20s([2], 3)))).toEqual([]);
  });

  it("orders an ally's attack, frightens, sweeps and rallies", () => {
    const enc = act(pit(me, 10, ['doran']), hit(me, 'o1', 'greatsword'), d20s([15], 3)).encounter;
    const order = turnOptions(enc, me).features.find((feature) => feature.maneuver === 'commanders-strike');
    expect(order).toMatchObject({ feature: 'maneuver', cost: 'action', ally: 'doran', maxTargets: 1 });
    expect(order!.targets).toEqual(expect.arrayContaining(['o1', 'o2']));
    const struck = act(enc, maneuver(me, 'commanders-strike', { targets: ['doran', 'o1'] }), d20s([15], 3));
    expect(eventsOf(struck.events, 'attack')[0]).toMatchObject({ attackerId: 'doran', targetId: 'o1' });
    expect(parts(struck)).toContain("Commander's Strike 1d10 piercing");
    expect(struck.encounter.combatants['doran']).toMatchObject({ reactionUsed: true });
    expect([struck.encounter.combatants[me]!.turn.attacksLeft, dice(struck.encounter, me)]).toEqual([0, 4]);
    expect(code(() => act(struck.encounter, maneuver(me, 'commanders-strike', { targets: ['doran', 'o1'] }), d20s([15])))).toBe('no-reaction');
    expect(code(() => act(enc, maneuver(me, 'commanders-strike', { targets: ['o1', 'o2'] }), d20s([15])))).toBe('invalid-target');

    const menace = act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'menacing-attack' }), d20s([15, 2], 3));
    expect(menace.encounter.combatants['o1']!.conditions.find((state) => state.id === 'frightened')).toMatchObject({ sourceId: me });

    expect(turnOptions(enc, me).attacks[0]!.sweepTargets).toMatchObject({ o1: ['o2'] });
    const sweep = act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'sweeping-attack', maneuverTarget: 'o2' }), d20s([15], 3));
    expect(eventsOf(sweep.events, 'damage').map((event) => event.targetId)).toEqual(['o1', 'o2']);
    expect(parts(sweep, 0)).not.toContain('Sweeping Attack 1d10 slashing');
    expect(parts(sweep, 1)).toEqual(['Sweeping Attack 1d10 slashing']);
    expect(code(() => act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'sweeping-attack' }), d20s([15])))).toBe('no-target');
    expect(code(() => act(enc, hit(me, 'o1', 'greatsword', { maneuver: 'sweeping-attack', maneuverTarget: 'doran' }), d20s([15])))).toBe('invalid-target');

    const rally = act(enc, maneuver(me, 'rally', { targets: ['doran'] }), d20s([], 3));
    expect(rally.encounter.combatants['doran']!.tempHp).toBe(3 + 5);
    expect(rally.encounter.combatants[me]!.turn).toMatchObject({ bonusUsed: true });
    expect(code(() => act(enc, maneuver(me, 'evasive-footwork'), d20s([], 3)))).toBe('no-feature');
  });

  it('feints, lunges, dodges, swaps places and parries', () => {
    const tac = 'lira-tactician';
    const enc = pit(tac, 7, ['doran']);
    const feint = act(enc, maneuver(tac, 'feinting-attack', { targets: ['o1'] }), noDice);
    expect(ids(feint.encounter.combatants['o1']!.effects)).toContain('feinted');
    expect(feint.encounter.combatants[tac]!.turn).toMatchObject({ bonusUsed: true });
    const follow = act(feint.encounter, hit(tac, 'o1', 'greatsword'), d20s([15, 3], 3));
    expect(eventsOf(follow.events, 'attack')[0]!.roll.advantage).toContain('Feinting Attack');
    expect(parts(follow)).toContain('Feinting Attack 1d8 slashing');
    expect(ids(follow.encounter.combatants['o1']!.effects)).not.toContain('feinted');
    expect(dice(follow.encounter, tac)).toBe(4);

    const lunge = act(enc, maneuver(tac, 'lunging-attack'), noDice);
    expect(lunge.encounter.combatants[tac]!.turn.movement).toBe(enc.combatants[tac]!.turn.movement * 2);
    const thrust = act(lunge.encounter, hit(tac, 'o1', 'greatsword'), d20s([15], 3));
    expect(parts(thrust)).toContain('Lunging Attack 1d8 slashing');
    expect(parts(act(thrust.encounter, hit(tac, 'o1', 'greatsword'), d20s([15], 3)))).not.toContain('Lunging Attack 1d8 slashing');

    const before = armorClassOf(enc.combatants[tac]!);
    const dodge = act(enc, maneuver(tac, 'evasive-footwork'), d20s([], 3)).encounter;
    expect(armorClassOf(dodge.combatants[tac]!)).toBe(before + 3);
    expect(ids(dodge.combatants[tac]!.effects)).toContain('disengage');

    // Lira stands next to an Ogre; Doran takes her place and the bonus to Armor Class.
    const engaged = act(enc, hit(tac, 'o1', 'greatsword'), d20s([15], 3)).encounter;
    expect(turnOptions(engaged, tac).features.find((feature) => feature.maneuver === 'bait-and-switch')).toMatchObject({ cost: 'free', targets: ['doran'], choices: ['self', 'ally'] });
    const swap = act(engaged, maneuver(tac, 'bait-and-switch', { targets: ['doran'], choice: 'ally' }), d20s([], 3)).encounter;
    expect([melee(swap, tac), melee(swap, 'doran'), melee(swap, 'o1')]).toEqual([[], ['o1'], ['doran']]);
    expect(armorClassOf(swap.combatants['doran']!)).toBe(armorClassOf(enc.combatants['doran']!) + 3);
    expect(swap.combatants[tac]!.turn.movement).toBe(engaged.combatants[tac]!.turn.movement - 5);

    // Parry: the d8 and her Strength modifier come off a melee hit.
    const foes = turnOf(engaged, 'o1');
    const plain = structuredClone(foes);
    plain.combatants[tac]!.settings = { ...plain.combatants[tac]!.settings!, reactions: { parry: false } };
    const full = act(plain, swing(plain, 'o1', tac), d20s([15], 3));
    const parried = act(foes, swing(foes, 'o1', tac), d20s([15], 3));
    expect(used(parried)).toEqual(['parry']);
    const taken = (step: Step): number => foes.combatants[tac]!.hp - step.encounter.combatants[tac]!.hp;
    expect(taken(parried)).toBe(taken(full) - 3 - 5);
    expect(parried.encounter.combatants[tac]).toMatchObject({ reactionUsed: true });
  });

  it('goads, lets an ally slip away, distracts, pushes and disarms', () => {
    const tac = 'lira-tactician';
    const enc = pit(tac, 10, ['doran']);
    // Doran stands next to the first Ogre already.
    stand(enc, 'doran', 4, 7);
    const goad = act(enc, hit(tac, 'o1', 'greatsword', { maneuver: 'goading-attack' }), d20s([15, 2], 3)).encounter;
    const ogre = turnOf(goad, 'o1');
    expect(eventsOf(act(ogre, swing(ogre, 'o1', 'doran'), d20s([15, 15], 3)).events, 'attack')[0]!.roll.disadvantage).toContain('Goading Attack');
    expect(eventsOf(act(ogre, swing(ogre, 'o1', tac), d20s([15], 3)).events, 'attack')[0]!.roll.disadvantage).not.toContain('Goading Attack');

    // Doran is in melee with the second Ogre; Lira's hit lets him step away with his Reaction.
    let pinned = structuredClone(enc);
    engagePair(pinned, pinned.combatants.o2!, pinned.combatants.doran!);
    const free = act(pinned, hit(tac, 'o1', 'greatsword', { maneuver: 'maneuvering-attack', maneuverTarget: 'doran' }), d20s([15], 3));
    expect(parts(free)).toContain('Maneuvering Attack 1d10 slashing');
    expect(melee(free.encounter, 'doran')).toEqual([]);
    expect(free.encounter.combatants['doran']!.reactionUsed).toBe(true);
    expect(code(() => act(pinned, hit(tac, 'o1', 'greatsword', { maneuver: 'maneuvering-attack', maneuverTarget: 'o2' }), d20s([15])))).toBe('invalid-target');

    pinned = arena([tactician(['distracting-strike', 'pushing-attack', 'disarming-attack']), pc(hero('doran', 3)), monster('ogre', 'o1', 'near')]);
    const distract = act(pinned, hit('lira', 'o1', 'greatsword', { maneuver: 'distracting-strike' }), d20s([15], 3)).encounter;
    const ally = turnOf(distract, 'doran');
    const stab = act(ally, hit('doran', 'o1', 'shortsword'), d20s([15, 3], 3));
    expect(eventsOf(stab.events, 'attack')[0]!.roll.advantage).toContain('Distracting Strike');
    expect(ids(stab.encounter.combatants['o1']!.effects)).not.toContain('distracted');

    const push = act(pinned, hit('lira', 'o1', 'greatsword', { maneuver: 'pushing-attack' }), d20s([15, 2], 3));
    expect(melee(push.encounter, 'lira')).toEqual([]);
    const held = act(pinned, hit('lira', 'o1', 'greatsword', { maneuver: 'pushing-attack' }), d20s([15, 19], 3));
    expect(melee(held.encounter, 'lira')).toEqual(['o1']);
    const disarm = act(pinned, hit('lira', 'o1', 'greatsword', { maneuver: 'disarming-attack' }), d20s([15, 2], 3));
    expect(eventsOf(disarm.events, 'save')[0]).toMatchObject({ ability: 'str', success: false });
  });
});

const spellNames = (enc: Encounter, id: string): string[] => turnOptions(enc, id).spells.map((spell) => spell.spell);

describe('Eldritch Knight', () => {
  const me = 'lira-eldritch';

  it('casts Wizard spells with Intelligence, a third as fast as a Wizard', () => {
    const sheet = characterView(hero(me, 3), content).sheet;
    expect(sheet.spellcasting).toMatchObject({ ability: 'int', slotsMax: [2] });
    expect(sheet.spells.filter((spell) => spell.source === 'class').map((spell) => spell.index).sort()).toEqual(['fire-bolt', 'magic-missile', 'ray-of-frost', 'shield', 'burning-hands'].sort());
    expect(characterView(hero(me, 7), content).sheet.spellcasting).toMatchObject({ slotsMax: [4, 2] });
    expect(characterView(hero('lira', 7), content).sheet.spellcasting).toBeUndefined();
    expect(levelUpChoices({ ...hero('lira', 2).build, subclassId: 'eldritch-knight' })).toEqual(expect.arrayContaining(['cantrips', 'preparedSpells']));
    const build = hero(me, 3).build;
    const codes = (change: Partial<typeof build>): string[] => validateBuild({ ...build, ...change }, content).map((issue) => issue.code);
    expect(codes({ preparedSpells: ['shield', 'magic-missile', 'cure-wounds'] })).not.toEqual([]);
    expect(codes({ preparedSpells: ['shield', 'magic-missile', 'misty-step'] })).not.toEqual([]);
    expect(codes({ cantrips: ['fire-bolt'] })).not.toEqual([]);
  });

  it('War Magic gives one attack of the Attack action to a cantrip', () => {
    const enc = pit(me, 7);
    // The cantrip first: it opens the Attack action and leaves the other attack.
    const bolt = act(enc, cast(me, 'fire-bolt', { targets: ['o1'] }), d20s([15], 3)).encounter;
    expect(bolt.combatants[me]!.turn).toMatchObject({ actions: 0, attacksLeft: 1 });
    expect(spellNames(bolt, me)).not.toContain('fire-bolt');
    expect(code(() => act(bolt, cast(me, 'ray-of-frost', { targets: ['o1'] }), d20s([15])))).toBe('no-action');
    expect(act(bolt, hit(me, 'o1', 'greatsword'), d20s([15], 3)).encounter.combatants[me]!.turn.attacksLeft).toBe(0);

    // Or the weapon first, and the cantrip in place of the second attack.
    const swung = act(enc, hit(me, 'o1', 'greatsword'), d20s([15], 3)).encounter;
    expect(spellNames(swung, me)).toEqual(expect.arrayContaining(['fire-bolt', 'ray-of-frost']));
    expect(spellNames(swung, me)).not.toContain('burning-hands');
    expect(act(swung, cast(me, 'ray-of-frost', { targets: ['o1'] }), d20s([15, 15], 3)).encounter.combatants[me]!.turn.attacksLeft).toBe(0);

    // Without War Magic a cantrip is the whole action.
    const young = pit(me, 5);
    expect(act(young, cast(me, 'fire-bolt', { targets: ['o1'] }), d20s([15], 3)).encounter.combatants[me]!.turn).toMatchObject({ actions: 0, attacksLeft: 0 });
    expect(spellNames(act(young, hit(me, 'o1', 'greatsword'), d20s([15], 3)).encounter, me)).not.toContain('fire-bolt');
  });

  it('Eldritch Strike weakens the next save against one of her spells', () => {
    // The second Ogre stands on her other side, where a Cone at one of them misses the other.
    const start = pit(me, 10);
    stand(start, 'o2', 1, 8);
    let enc = act(start, hit(me, 'o1', 'greatsword'), d20s([15], 3)).encounter;
    expect(ids(enc.combatants['o1']!.effects)).toContain('eldritch-strike');
    enc = act(enc, use(me, 'action-surge'), noDice).encounter;
    const burn = act(enc, cast(me, 'burning-hands', { targets: ['o1'], slotLevel: 1 }), d20s([15, 3], 3));
    expect(saveOf(burn).roll!.disadvantage).toContain('Eldritch Strike');
    expect(ids(burn.encounter.combatants['o1']!.effects)).not.toContain('eldritch-strike');
    // The other Ogre was not struck.
    const other = act(enc, cast(me, 'burning-hands', { targets: ['o2'], slotLevel: 1 }), d20s([15], 3));
    expect(saveOf(other).roll!.disadvantage).not.toContain('Eldritch Strike');
  });
});

describe('Arcane Trickster', () => {
  const me = 'doran-trickster';

  it('learns Mage Hand and Wizard spells, and ambushes with them from hiding', () => {
    const sheet = characterView(hero(me, 3), content).sheet;
    expect(sheet.spellcasting).toMatchObject({ ability: 'int', slotsMax: [2] });
    expect(sheet.spells.map((spell) => spell.index)).toEqual(expect.arrayContaining(['mage-hand', 'fire-bolt', 'minor-illusion', 'shield', 'magic-missile', 'burning-hands']));
    expect(validateBuild({ ...hero(me, 3).build, cantrips: ['mage-hand', 'fire-bolt'] }, content)).not.toEqual([]);

    const hidden = (level: number): Encounter => {
      const rogue = pc(hero(me, level));
      rogue.conditions.push({ id: 'invisible', source: 'hidden' });
      return arena([rogue, monster('ogre', 'o1', 'near')]);
    };
    const ambush = act(hidden(9), cast(me, 'burning-hands', { targets: ['o1'], slotLevel: 1 }), d20s([15, 3], 3));
    expect(saveOf(ambush).roll!.disadvantage).toContain('Magical Ambush');
    expect(saveOf(act(hidden(8), cast(me, 'burning-hands', { targets: ['o1'], slotLevel: 1 }), d20s([15], 3))).roll!.disadvantage).not.toContain('Magical Ambush');
    expect(saveOf(act(pit(me, 9), cast(me, 'burning-hands', { targets: ['o1'], slotLevel: 1 }), d20s([15], 3))).roll!.disadvantage).not.toContain('Magical Ambush');
  });
});

describe('College of Valor', () => {
  const me = 'melis-valor';

  it('trains with armor and weapons, and attacks twice or swaps an attack for a cantrip', () => {
    const sheet = characterView(hero(me, 3), content).sheet;
    expect(sheet.armorTraining).toEqual(expect.arrayContaining(['light', 'medium', 'shield']));
    expect(sheet.weaponTraining).toContain('martial');
    expect(characterView(hero('melis', 3), content).sheet.armorTraining).not.toContain('medium');

    const enc = pit(me, 6);
    const stab = act(enc, hit(me, 'o1', 'dagger'), d20s([15], 3)).encounter;
    expect(stab.combatants[me]!.turn.attacksLeft).toBe(1);
    expect(spellNames(stab, me)).toContain('vicious-mockery');
    expect(act(stab, cast(me, 'vicious-mockery', { targets: ['o1'] }), d20s([15], 3)).encounter.combatants[me]!.turn.attacksLeft).toBe(0);
    expect(act(pit('melis', 6), hit('melis', 'o1', 'dagger'), d20s([15], 3)).encounter.combatants['melis']!.turn.attacksLeft).toBe(0);
  });

  it('Combat Inspiration adds the die to damage, or to Armor Class against a hit', () => {
    const enc = act(pit(me, 3, ['lira']), use(me, 'bardic-inspiration', { targets: ['lira'] }), noDice).encounter;
    const lira = turnOf(enc, 'lira');
    expect(turnOptions(lira, 'lira').attacks[0]).toMatchObject({ inspired: true });
    const blow = act(lira, hit('lira', 'o1', 'greatsword', { inspired: true }), d20s([15], 3));
    expect(parts(blow)).toContain('Combat Inspiration 1d6 slashing');
    expect(used(blow)).toContain('combat-inspiration');
    expect(ids(blow.encounter.combatants['lira']!.effects)).not.toContain('inspired');
    // Kept for later when the attack misses by more than the die could mend.
    expect(ids(act(lira, hit('lira', 'o1', 'greatsword', { inspired: true }), d20s([1], 3)).encounter.combatants['lira']!.effects)).toContain('inspired');
    // A die from another college does not do this.
    const lore = turnOf(act(pit('melis', 3, ['lira']), use('melis', 'bardic-inspiration', { targets: ['lira'] }), noDice).encounter, 'lira');
    expect(turnOptions(lore, 'lira').attacks[0]!.inspired).toBeUndefined();
    expect(code(() => act(lore, hit('lira', 'o1', 'greatsword', { inspired: true }), d20s([15])))).toBe('no-feature');

    // Defense: an attack that hits by less than the die misses instead.
    const ogre = turnOf(act(lira, hit('lira', 'o1', 'greatsword'), d20s([15], 3)).encounter, 'o1');
    const exact = armorClassOf(ogre.combatants['lira']!) - ogre.combatants['o1']!.attacks![0]!.attackBonus;
    const turned = act(ogre, swing(ogre, 'o1', 'lira'), d20s([exact], 3));
    expect(eventsOf(turned.events, 'attack')[0]).toMatchObject({ hit: false });
    expect(used(turned)).toContain('combat-inspiration');
    expect(turned.encounter.combatants['lira']).toMatchObject({ reactionUsed: true });
    expect(ids(turned.encounter.combatants['lira']!.effects)).not.toContain('inspired');
    // A hit the die cannot turn is left alone.
    const heavy = act(ogre, swing(ogre, 'o1', 'lira'), d20s([19], 3));
    expect(eventsOf(heavy.events, 'attack')[0]).toMatchObject({ hit: true });
    expect(ids(heavy.encounter.combatants['lira']!.effects)).toContain('inspired');
  });
});

describe('College of Glamour', () => {
  const me = 'melis-glamour';

  it('Mantle of Inspiration shields allies with Temporary Hit Points', () => {
    const enc = pit(me, 3, ['lira', 'doran']);
    const option = turnOptions(enc, me).features.find((feature) => feature.feature === 'mantle-of-inspiration')!;
    expect(option).toMatchObject({ cost: 'bonus', uses: 3 });
    expect(option.targets).toEqual(['lira', 'doran']);
    const mantle = act(enc, use(me, 'mantle-of-inspiration', { targets: ['lira', 'doran'] }), d20s([], 4)).encounter;
    expect([mantle.combatants['lira']!.tempHp, mantle.combatants['doran']!.tempHp]).toEqual([8, 8]);
    expect(mantle.combatants[me]!.resources!['bardic-inspiration']).toBe(2);
    expect(mantle.combatants[me]!.turn).toMatchObject({ bonusUsed: true });
    expect(code(() => act(enc, use(me, 'mantle-of-inspiration', { targets: [me] }), d20s([], 4)))).toBe('invalid-target');
    expect(code(() => act(enc, use(me, 'mantle-of-inspiration', { targets: ['o1'] }), d20s([], 4)))).toBe('invalid-target');
  });

  it('Beguiling Magic follows an Enchantment or Illusion spell cast with a slot', () => {
    const enc = pit(me, 3);
    expect(featuresOf(enc, me)).not.toContain('beguiling-magic');
    expect(code(() => act(enc, use(me, 'beguiling-magic', { targets: ['o2'], choice: 'frightened' }), d20s([2])))).toBe('wrong-time');
    // Vicious Mockery is an Enchantment cantrip: no slot, no Beguiling Magic.
    expect(featuresOf(act(enc, cast(me, 'vicious-mockery', { targets: ['o1'] }), d20s([15], 3)).encounter, me)).not.toContain('beguiling-magic');
    const laugh = act(enc, cast(me, 'hideous-laughter', { targets: ['o1'], slotLevel: 1 }), d20s([15], 3)).encounter;
    expect(turnOptions(laugh, me).features.find((feature) => feature.feature === 'beguiling-magic')).toMatchObject({ cost: 'free', uses: 1, choices: ['charmed', 'frightened'] });
    const fear = act(laugh, use(me, 'beguiling-magic', { targets: ['o2'], choice: 'frightened' }), d20s([2], 3));
    expect(fear.encounter.combatants['o2']!.conditions.find((state) => state.id === 'frightened')).toMatchObject({ sourceId: me, save: { ability: 'wis' } });
    expect(fear.encounter.combatants[me]!.resources).toMatchObject({ 'beguiling-magic': 0, 'bardic-inspiration': 3 });
    expect(featuresOf(fear.encounter, me)).not.toContain('beguiling-magic');
    expect(code(() => act(laugh, use(me, 'beguiling-magic', { targets: ['o2'], choice: 'stunned' }), d20s([2])))).toBe('invalid-choice');

    // Once it is used up, a use of Bardic Inspiration pays for it.
    const spent = structuredClone(laugh);
    spent.combatants[me]!.resources!['beguiling-magic'] = 0;
    const charm = act(spent, use(me, 'beguiling-magic', { targets: ['o2'], choice: 'charmed' }), d20s([2], 3));
    expect(ids(charm.encounter.combatants['o2']!.conditions)).toContain('charmed');
    expect(charm.encounter.combatants[me]!.resources!['bardic-inspiration']).toBe(2);
  });

  it('Mantle of Majesty casts Command with the Bonus Action, turn after turn', () => {
    const enc = pit(me, 6);
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'mantle-of-majesty')).toMatchObject({ cost: 'bonus', uses: 1, maxTargets: 1, choices: ['halt', 'grovel', 'flee', 'approach', 'drop'] });
    const first = act(enc, use(me, 'mantle-of-majesty', { targets: ['o1'], choice: 'grovel' }), d20s([2], 3));
    expect(first.encounter.combatants[me]).toMatchObject({ concentration: 'mantle-of-majesty', slots: enc.combatants[me]!.slots });
    expect(first.encounter.combatants[me]!.resources!['mantle-of-majesty']).toBe(0);
    expect(ids(first.encounter.combatants['o1']!.conditions)).toEqual(expect.arrayContaining(['prone', 'incapacitated']));
    // While it lasts, the next turns need neither the use nor a slot.
    const again = turnOf(act(first.encounter, { type: 'end_turn', actorId: me }, noDice).encounter, me);
    const second = act(again, use(me, 'mantle-of-majesty', { targets: ['o2'], choice: 'halt' }), d20s([19], 3));
    expect(saveOf(second)).toMatchObject({ success: true });
    expect(second.encounter.combatants[me]!.slots).toEqual(enc.combatants[me]!.slots);

    // A creature she has charmed fails the save without a roll.
    const charmed = structuredClone(enc);
    charmed.combatants['o1']!.conditions.push({ id: 'charmed', source: 'charm-person', sourceId: me });
    expect(saveOf(act(charmed, use(me, 'mantle-of-majesty', { targets: ['o1'], choice: 'halt' }), noDice))).toMatchObject({ automatic: true, success: false });

    // Used up: a level 3 slot brings it back.
    const spent = structuredClone(enc);
    spent.combatants[me]!.resources!['mantle-of-majesty'] = 0;
    const paid = act(spent, use(me, 'mantle-of-majesty', { targets: ['o1'], choice: 'halt' }), d20s([2], 3)).encounter;
    expect(paid.combatants[me]!.slots![2]).toBe(enc.combatants[me]!.slots![2]! - 1);
    spent.combatants[me]!.slots = [4, 3, 0];
    expect(code(() => act(spent, use(me, 'mantle-of-majesty', { targets: ['o1'], choice: 'halt' }), d20s([2])))).toBe('no-uses');
    expect(featuresOf(spent, me)).not.toContain('mantle-of-majesty');
  });
});

describe('Warrior of Shadow', () => {
  const me = 'suna-shadow';
  const dark = (level: number, canHide: boolean): Encounter =>
    arena([pc(hero(me, level)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'far')], { canHide });

  it('knows Minor Illusion and casts Darkness with a Focus Point', () => {
    const spells = characterView(hero(me, 3), content).sheet.spells;
    expect(spells.find((spell) => spell.index === 'minor-illusion')).toMatchObject({ ability: 'wis' });
    expect(spells.find((spell) => spell.index === 'darkness')).toMatchObject({ freeCast: 'focus' });
    expect(characterView(hero('suna', 3), content).sheet.spells.map((spell) => spell.index)).not.toContain('darkness');
  });

  it('Shadow Step teleports through the dark and gives Advantage on the next melee attack', () => {
    expect(featuresOf(dark(6, false), me)).not.toContain('shadow-step');
    expect(code(() => act(dark(6, false), use(me, 'shadow-step', { at: { x: 10, y: 5 } }), noDice))).toBe('no-shadows');
    const enc = dark(6, true);
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'shadow-step')).toMatchObject({ cost: 'bonus', teleport: { feet: 60, sight: true } });
    // 35 feet through the dark, to a square two short of the far ogre.
    const step = act(enc, use(me, 'shadow-step', { at: { x: 10, y: 5 } }), noDice).encounter;
    expect(step.combatants[me]!.zone).toBe('far');
    expect(melee(step, me)).toEqual([]);
    expect(step.combatants[me]!.turn).toMatchObject({ bonusUsed: true, movement: enc.combatants[me]!.turn.movement });
    const blow = act(step, hit(me, 'o2', 'unarmed'), d20s([15, 3], 3));
    expect(eventsOf(blow.events, 'attack')[0]!.roll.advantage).toContain('Shadow Step');
    expect(eventsOf(act(blow.encounter, hit(me, 'o2', 'unarmed'), d20s([15], 3)).events, 'attack')[0]!.roll.advantage).not.toContain('Shadow Step');
    expect(code(() => act(enc, use(me, 'shadow-step', { at: { x: 10, y: 5 }, choice: 'focus' }), noDice))).toBe('no-feature');
  });

  it('Improved Shadow Step needs no shadows and ends in an Unarmed Strike', () => {
    const enc = dark(11, false);
    const options = turnOptions(enc, me).features.filter((feature) => feature.feature === 'shadow-step');
    expect(options).toEqual(expect.arrayContaining([expect.objectContaining({ choices: ['focus'], teleport: { feet: 60, sight: true }, targets: ['o1', 'o2'], maxTargets: 1 })]));
    const step = act(enc, use(me, 'shadow-step', { at: { x: 11, y: 6 }, choice: 'focus', targets: ['o2'] }), d20s([15, 3], 3));
    expect(step.encounter.combatants[me]!.zone).toBe('far');
    expect(melee(step.encounter, me)).toEqual(['o2']);
    expect(step.encounter.combatants[me]!.resources!['focus']).toBe(enc.combatants[me]!.resources!['focus']! - 1);
    expect(eventsOf(step.events, 'attack')[0]).toMatchObject({ attackerId: me, targetId: 'o2', hit: true });
    expect(eventsOf(step.events, 'attack')[0]!.roll.advantage).toContain('Shadow Step');
    expect(code(() => act(enc, use(me, 'shadow-step', { at: { x: 11, y: 6 }, choice: 'focus', targets: ['o1'] }), d20s([15])))).toBe('invalid-target');
  });
});

describe('Warrior of the Elements', () => {
  const me = 'suna-elements';

  it('Elemental Attunement lengthens the reach of Unarmed Strikes and moves what they hit', () => {
    const enc = pit(me, 3);
    expect(characterView(hero(me, 3), content).sheet.spells.map((spell) => spell.index)).toContain('elementalism');
    expect(turnOptions(enc, me).attacks.find((attack) => attack.weapon === 'unarmed')!.elemental).toBeUndefined();
    expect(code(() => act(enc, hit(me, 'o1', 'unarmed', { elemental: 'away' }), d20s([15])))).toBe('no-feature');
    const attuned = act(enc, use(me, 'elemental-attunement'), noDice).encounter;
    expect(ids(attuned.combatants[me]!.effects)).toContain('elemental-attunement');
    expect(attuned.combatants[me]!.resources!['focus']).toBe(2);
    expect(featuresOf(attuned, me)).not.toContain('elemental-attunement');
    expect(turnOptions(attuned, me).attacks.find((attack) => attack.weapon === 'unarmed')).toMatchObject({ elemental: ['toward', 'away'] });
    expect(code(() => act(attuned, hit(me, 'o1', 'spear', { elemental: 'away' }), d20s([15])))).toBe('no-feature');

    // The strike lands from 15 feet away, without a step up to the Ogre.
    const pull = act(attuned, hit(me, 'o1', 'unarmed', { elemental: 'toward' }), d20s([15, 2], 3));
    expect(pull.encounter.combatants[me]!.turn.movement).toBe(attuned.combatants[me]!.turn.movement);
    expect(melee(pull.encounter, me)).toEqual(['o1']);
    const stay = act(attuned, hit(me, 'o1', 'unarmed', { elemental: 'toward' }), d20s([15, 19], 3));
    expect(melee(stay.encounter, me)).toEqual([]);
    // Next to it, a failed save throws the Ogre back.
    const push = act(pull.encounter, hit(me, 'o1', 'unarmed', { bonus: true, elemental: 'away' }), d20s([15, 2], 3));
    expect(melee(push.encounter, me)).toEqual([]);
  });

  it('Elemental Burst costs 2 Focus Points and burns a zone', () => {
    expect(featuresOf(pit(me, 5), me)).not.toContain('elemental-burst');
    const enc = pit(me, 6);
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'elemental-burst')).toMatchObject({ cost: 'action', targets: [me, 'o1', 'o2'], area: { shape: { kind: 'sphere', feet: 20 }, range: 120, origin: 'point', who: 'all' }, choices: ['acid', 'cold', 'fire', 'lightning', 'thunder'] });
    const burst = act(enc, use(me, 'elemental-burst', { targets: ['o1', 'o2'], choice: 'fire' }), d20s([2, 19], 3));
    expect(eventsOf(burst.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['o1', 9], ['o2', 4]]);
    expect(parts(burst)).toEqual(['Elemental Burst 3d8 fire']);
    expect(burst.encounter.combatants[me]!.resources!['focus']).toBe(4);
    expect(burst.encounter.combatants[me]!.turn.actions).toBe(0);
    expect(code(() => act(enc, use(me, 'elemental-burst', { targets: ['o1'], choice: 'poison' }), d20s([2])))).toBe('invalid-choice');
  });
});

/* ------------------------------------------------------------------ */
/* The third batch: Moon, Sea, Clockwork, Archfey, Great Old One        */
/* ------------------------------------------------------------------ */


describe('Circle of the Moon', () => {
  const me = 'yaren-moon';

  it('takes stronger forms, with its own Armor Class, more Temporary Hit Points and the spells of the circle', () => {
    const forms = (id: HeroId): string[] => ['brown-bear', ...hero(id, 3).build.wildShapeForms!.slice(1)];
    const codes = (id: HeroId): string[] => validateBuild({ ...hero(id, 3).build, wildShapeForms: forms(id) }, content).map((issue) => issue.code);
    expect(codes('yaren')).toContain('wild-shape-form');
    expect(codes(me)).toEqual([]);

    const enc = pit(me, 6);
    const form = enc.combatants[me]!.forms![0]!;
    const shaped = act(enc, use(me, 'wild-shape', { choice: form.index }), noDice).encounter;
    const druid = shaped.combatants[me]!;
    expect(druid.tempHp).toBe(18);
    expect(druid.ac).toBe(Math.max(form.armorClass, 13 + Math.floor((enc.combatants[me]!.abilities.wis - 10) / 2)));
    // Improved Circle Forms: the Wisdom modifier joins Constitution saves.
    const land = act(pit('yaren', 6), use('yaren', 'wild-shape', { choice: form.index }), noDice).encounter.combatants['yaren']!;
    expect(druid.saveBonuses.con).toBeGreaterThan(land.saveBonuses.con);
    expect(land.tempHp).toBe(6);

    // In Beast form only the circle's spells can be cast.
    expect(spellNames(shaped, me)).toEqual(expect.arrayContaining(['cure-wounds', 'moonbeam']));
    expect(spellNames(shaped, me)).not.toContain('produce-flame');
    expect(code(() => act(shaped, cast(me, 'produce-flame', { targets: ['o1'] }), d20s([15])))).toBe('wild-shaped');
    expect(eventsOf(act(shaped, cast(me, 'cure-wounds', { targets: [me], slotLevel: 1 }), d20s([], 3)).events, 'spell')[0]).toMatchObject({ spell: 'cure-wounds' });
    expect(spellNames(act(pit('yaren', 6), use('yaren', 'wild-shape', { choice: form.index }), noDice).encounter, 'yaren')).toEqual([]);
  });

  it('Moonlight Step teleports and gives Advantage on the next attack', () => {
    const enc = pit(me, 10);
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'moonlight-step')).toMatchObject({ cost: 'bonus', uses: enc.combatants[me]!.resources!['moonlight-step'], teleport: { feet: 30, sight: true } });
    const step = act(enc, use(me, 'moonlight-step', { at: { x: 9, y: 6 } }), noDice).encounter;
    expect(step.combatants[me]).toMatchObject({ zone: 'far' });
    expect(step.combatants[me]!.resources!['moonlight-step']).toBe(enc.combatants[me]!.resources!['moonlight-step']! - 1);
    const wisp = act(step, cast(me, 'starry-wisp', { targets: ['o1'] }), d20s([15, 3], 3));
    expect(eventsOf(wisp.events, 'attack')[0]!.roll.advantage).toContain('Moonlight Step');
    expect(ids(wisp.encounter.combatants[me]!.effects)).not.toContain('moonlight-step');

    // Out of uses, a spell slot of level 2 or higher pays.
    const spent = structuredClone(enc);
    spent.combatants[me]!.resources!['moonlight-step'] = 0;
    const paid = act(spent, use(me, 'moonlight-step', { at: { x: 9, y: 6 } }), noDice).encounter;
    expect(paid.combatants[me]!.slots![1]).toBe(enc.combatants[me]!.slots![1]! - 1);
    spent.combatants[me]!.slots = [4];
    expect(code(() => act(spent, use(me, 'moonlight-step', { at: { x: 9, y: 6 } }), noDice))).toBe('no-uses');
    expect(featuresOf(spent, me)).not.toContain('moonlight-step');
  });
});

describe('Circle of the Sea', () => {
  const me = 'yaren-sea';

  it('Wrath of the Sea chills and pushes a creature in the spray, turn after turn', () => {
    const far = pit(me, 3);
    expect(turnOptions(far, me).features.find((feature) => feature.feature === 'wrath-of-the-sea')).toMatchObject({ cost: 'bonus', uses: 2 });
    expect(code(() => act(far, use(me, 'wrath-of-the-sea', { targets: ['o1'] }), d20s([2], 3)))).toBe('out-of-range');
    // Nobody in reach yet: the spray rises all the same.
    const risen = act(far, use(me, 'wrath-of-the-sea'), noDice).encounter;
    expect(ids(risen.combatants[me]!.effects)).toContain('wrath-of-the-sea');
    expect(risen.combatants[me]!.resources!['wild-shape']).toBe(1);

    const enc = engaged(far, me, 'o1');
    const wave = act(enc, use(me, 'wrath-of-the-sea', { targets: ['o1'] }), d20s([2], 3));
    expect(parts(wave)[0]).toMatch(/^Wrath of the Sea \dd6 cold$/);
    expect(melee(wave.encounter, me)).toEqual([]);
    expect(eventsOf(act(enc, use(me, 'wrath-of-the-sea', { targets: ['o1'] }), d20s([19], 3)).events, 'damage')).toEqual([]);

    // Later turns: the Bonus Action alone, no further use of Wild Shape.
    const later = engaged(turnOf(act(wave.encounter, { type: 'end_turn', actorId: me }, noDice).encounter, me), me, 'o2');
    expect(turnOptions(later, me).features.find((feature) => feature.feature === 'wrath-of-the-sea')).toMatchObject({ targets: ['o2'] });
    const again = act(later, use(me, 'wrath-of-the-sea', { targets: ['o2'] }), d20s([2], 3)).encounter;
    expect(again.combatants[me]!.resources!['wild-shape']).toBe(1);
    expect(code(() => act(later, use(me, 'wrath-of-the-sea'), noDice))).toBe('no-target');
  });

  it('reaches the whole zone with Aquatic Affinity, and Stormborn resists the storm', () => {
    const wide = act(pit(me, 6), use(me, 'wrath-of-the-sea', { targets: ['o1'] }), d20s([2], 3));
    expect(eventsOf(wide.events, 'damage')).toHaveLength(1);
    const calm = pit(me, 10);
    expect(resistsType(calm.combatants[me]!, 'lightning')).toBe(false);
    const storm = act(calm, use(me, 'wrath-of-the-sea'), noDice).encounter.combatants[me]!;
    expect(['cold', 'lightning', 'thunder', 'fire'].map((type) => resistsType(storm, type as 'cold'))).toEqual([true, true, true, false]);
  });
});

describe('Clockwork Sorcery', () => {
  const me = 'kaan-clockwork';

  it('Restore Balance makes a roll plain: an enemy’s Advantage, a friend’s Disadvantage', () => {
    const start = pit(me, 3, ['lira']);
    start.combatants['lira']!.conditions.push({ id: 'prone', source: 'test' });
    const enc = engaged(start, 'lira', 'o1');
    // The Ogre swings at a Prone Lira with Advantage: one die is rolled, not two.
    const ogre = turnOf(enc, 'o1');
    const plain = act(ogre, swing(ogre, 'o1', 'lira'), d20s([15], 3));
    expect(used(plain)).toContain('restore-balance');
    expect(plain.encounter.combatants[me]).toMatchObject({ reactionUsed: true });
    expect(plain.encounter.combatants[me]!.resources!['restore-balance']).toBe(enc.combatants[me]!.resources!['restore-balance']! - 1);
    const off = without(ogre, me, 'restore-balance');
    expect(used(act(off, swing(off, 'o1', 'lira'), d20s([15, 15], 3)))).not.toContain('restore-balance');

    // Lira strikes back from the ground with Disadvantage: plain again.
    const lira = turnOf(enc, 'lira');
    expect(used(act(lira, hit('lira', 'o1', 'greatsword'), d20s([15], 3)))).toContain('restore-balance');
    // An enemy's Disadvantage is left alone.
    const downed = structuredClone(ogre);
    downed.combatants['o1']!.conditions.push({ id: 'prone', source: 'test' });
    downed.combatants['lira']!.conditions = [];
    expect(used(act(downed, swing(downed, 'o1', 'lira'), d20s([15, 15], 3)))).not.toContain('restore-balance');
  });

  it('Bastion of Law wards a creature with d8s that come off the damage it takes', () => {
    const enc = engaged(pit(me, 6, ['lira']), 'lira', 'o1');
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'bastion-of-law')).toMatchObject({ cost: 'action', uses: 6, choices: ['1', '2', '3', '4', '5'] });
    const warded = act(enc, use(me, 'bastion-of-law', { targets: ['lira'], choice: '3' }), noDice).encounter;
    expect(warded.combatants[me]!.resources!['sorcery-points']).toBe(3);
    expect(warded.combatants['lira']!.effects.find((e) => e.id === 'bastion-of-law')).toMatchObject({ value: 3, sourceId: me });
    expect(code(() => act(enc, use(me, 'bastion-of-law', { targets: ['lira'], choice: '6' }), noDice))).toBe('invalid-choice');
    expect(code(() => act(enc, use(me, 'bastion-of-law', { targets: ['o1'], choice: '1' }), noDice))).toBe('invalid-target');

    // The Ogre's club: 2d8 + 4 with threes on the dice is 10, and three d8s take 9 of it.
    const ogre = without(turnOf(warded, 'o1'), me, 'restore-balance');
    const blow = act(ogre, swing(ogre, 'o1', 'lira'), d20s([15], 3));
    expect(eventsOf(blow.events, 'damage')[0]).toMatchObject({ rolled: 10, amount: 1 });
    expect(ids(blow.encounter.combatants['lira']!.effects)).not.toContain('bastion-of-law');
    // A new ward ends the old one.
    const moved = act(turnOf(act(warded, { type: 'end_turn', actorId: me }, noDice).encounter, me), use(me, 'bastion-of-law', { choice: '1' }), noDice).encounter;
    expect(ids(moved.combatants['lira']!.effects)).not.toContain('bastion-of-law');
    expect(moved.combatants[me]!.effects.find((e) => e.id === 'bastion-of-law')).toMatchObject({ value: 1 });
  });
});

describe('Archfey Patron', () => {
  const me = 'zehra-archfey';
  const step = (choice: string): CombatCommand => cast(me, 'misty-step', { free: true, at: { x: 9, y: 6 }, choice });

  it('Steps of the Fey: Misty Step without a slot, with an effect of its own', () => {
    const enc = engaged(pit(me, 3), me, 'o1');
    const uses = enc.combatants[me]!.resources!['steps-of-the-fey']!;
    expect(turnOptions(enc, me).spells.find((spell) => spell.spell === 'misty-step')).toMatchObject({ free: true, choices: ['refreshing', 'taunting'] });
    const fresh = act(enc, step('refreshing'), d20s([], 4)).encounter;
    expect(fresh.combatants[me]).toMatchObject({ zone: 'far', tempHp: 4, slots: enc.combatants[me]!.slots });
    expect(melee(fresh, me)).toEqual([]);
    expect(fresh.combatants[me]!.resources!['steps-of-the-fey']).toBe(uses - 1);
    const taunt = act(enc, step('taunting'), d20s([2], 3)).encounter;
    expect(taunt.combatants['o1']!.effects.find((e) => e.id === 'goaded')).toMatchObject({ sourceId: me });
    expect(ids(act(enc, step('taunting'), d20s([19], 3)).encounter.combatants['o1']!.effects)).not.toContain('goaded');
    expect(code(() => act(enc, step('dreadful'), d20s([2], 3)))).toBe('invalid-choice');
    // Other casters get no such choice.
    expect(turnOptions(pit('zehra', 4), 'zehra').spells.find((spell) => spell.spell === 'misty-step')!.choices).toBeUndefined();
  });

  it('Misty Escape adds a vanishing and a dreadful step', () => {
    const enc = engaged(pit(me, 6), me, 'o1');
    expect(turnOptions(enc, me).spells.find((spell) => spell.spell === 'misty-step')!.choices).toEqual(['refreshing', 'taunting', 'disappearing', 'dreadful']);
    expect(ids(act(enc, step('disappearing'), noDice).encounter.combatants[me]!.conditions)).toContain('invisible');
    const dread = act(enc, step('dreadful'), d20s([2], 3));
    expect(parts(dread)).toEqual(['Dreadful Step 2d10 psychic']);
    expect(eventsOf(dread.events, 'damage')[0]).toMatchObject({ targetId: 'o1', amount: 6 });
  });

  it('Beguiling Defenses halves a heavy hit and turns it on the attacker', () => {
    const enc = pit(me, 10);
    expect(characterView(hero(me, 10), content).sheet.conditionImmunities).toContain('charmed');
    const ogre = turnOf(enc, 'o1');
    const blow = act(ogre, swing(ogre, 'o1', me), d20s([15, 2], 3));
    expect(used(blow)).toContain('beguiling-defenses');
    expect(eventsOf(blow.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['o1', 5], [me, 5]]);
    expect(blow.encounter.combatants[me]).toMatchObject({ reactionUsed: true });
    expect(blow.encounter.combatants[me]!.resources!['beguiling-defenses']).toBe(0);
    const off = without(ogre, me, 'beguiling-defenses');
    expect(used(act(off, swing(off, 'o1', me), d20s([15, 2, 2], 3)))).not.toContain('beguiling-defenses');
  });
});

describe('Great Old One Patron', () => {
  const me = 'zehra-old-one';

  it('Psychic Spells turns the damage of a spell to Psychic when that hurts more', () => {
    // Chill Touch is a touch: the Warlock stands next to its mark.
    const tomb = (id: HeroId): Encounter => engaged(arena([pc(hero(id, 3)), monster('wight', 'w1', 'near')]), id, 'w1');
    expect(parts(act(tomb(me), cast(me, 'chill-touch', { targets: ['w1'] }), d20s([15], 3)))).toEqual(['Chill Touch 1d10 psychic']);
    expect(parts(act(tomb('zehra'), cast('zehra', 'chill-touch', { targets: ['w1'] }), d20s([15], 3)))).toEqual(['Chill Touch 1d10 necrotic']);
    expect(parts(act(engaged(pit(me, 3), me, 'o1'), cast(me, 'chill-touch', { targets: ['o1'] }), d20s([15], 3)))).toEqual(['Chill Touch 1d10 necrotic']);
  });

  it('Clairvoyant Combatant rides on Awakened Mind', () => {
    expect(featuresOf(pit(me, 3), me)).not.toContain('awakened-mind');
    expect(used(act(pit(me, 3), use(me, 'awakened-mind', { targets: ['o1'] }), noDice))).toEqual(['awakened-mind']);
    const enc = pit(me, 6);
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'awakened-mind')).toMatchObject({ cost: 'bonus', uses: 1, targets: ['o1', 'o2'] });
    const bound = act(enc, use(me, 'awakened-mind', { targets: ['o1'] }), d20s([2])).encounter;
    expect(bound.combatants['o1']!.effects.find((e) => e.id === 'clairvoyant')).toMatchObject({ sourceId: me });
    expect(bound.combatants[me]!.resources!['clairvoyant-combatant']).toBe(0);
    const blast = act(bound, cast(me, 'eldritch-blast', { targets: ['o1', 'o1'] }), d20s([15, 3, 15, 3], 3));
    expect(eventsOf(blast.events, 'attack')[0]!.roll.advantage).toContain('Clairvoyant Combatant');
    const ogre = turnOf(bound, 'o1');
    expect(eventsOf(act(ogre, swing(ogre, 'o1', me), d20s([2, 15], 3)).events, 'attack')[0]!.roll.disadvantage).toContain('Clairvoyant Combatant');
    expect(ids(act(enc, use(me, 'awakened-mind', { targets: ['o1'] }), d20s([19])).encounter.combatants['o1']!.effects)).not.toContain('clairvoyant');
    // Out of uses: a Pact Magic slot pays for the next one.
    const next = turnOf(act(bound, { type: 'end_turn', actorId: me }, noDice).encounter, me);
    const paid = act(next, use(me, 'awakened-mind', { targets: ['o2'] }), d20s([2])).encounter;
    expect(paid.combatants[me]!.slots!.reduce((sum, left) => sum + left, 0)).toBe(next.combatants[me]!.slots!.reduce((sum, left) => sum + left, 0) - 1);
    expect(ids(paid.combatants['o1']!.effects)).not.toContain('clairvoyant');
  });

  it('Eldritch Hex weakens the saves of one ability; Thought Shield sends Psychic damage back', () => {
    const enc = pit(me, 10, ['lira-eldritch']);
    const hex = turnOptions(enc, me).spells.find((spell) => spell.spell === 'hex')!;
    expect(hex.choices).toEqual(['str', 'dex', 'con', 'int', 'wis', 'cha']);
    const cursed = act(enc, cast(me, 'hex', { targets: ['o1'], slotLevel: hex.slotLevels[0]!, choice: 'dex' }), noDice).encounter;
    expect(cursed.combatants['o1']!.effects.find((e) => e.id === 'hex')).toMatchObject({ choice: 'dex' });
    const lira = turnOf(cursed, 'lira-eldritch');
    expect(saveOf(act(lira, cast('lira-eldritch', 'burning-hands', { targets: ['o1'], slotLevel: 1 }), d20s([15, 3], 3))).roll!.disadvantage).toContain('Eldritch Hex');
    expect(saveOf(act(lira, cast('lira-eldritch', 'burning-hands', { targets: ['o2'], slotLevel: 1 }), d20s([15], 3))).roll!.disadvantage).not.toContain('Eldritch Hex');

    expect(characterView(hero(me, 10), content).sheet.resistances).toContain('psychic');
    const duel = arena([foe(hero('melis', 10), 'near'), pc(hero(me, 10))]);
    const mock = act(duel, cast('melis', 'vicious-mockery', { targets: [me] }), d20s([2], 4));
    const dealt = eventsOf(mock.events, 'damage');
    expect(dealt.map((event) => [event.targetId, event.source])).toEqual([[me, 'Vicious Mockery'], ['melis', 'Thought Shield']]);
    expect(dealt[1]!.amount).toBe(dealt[0]!.amount);
  });
});

describe('Beast Master', () => {
  const me = 'nira-beast';
  const strikes = (enc: Encounter, id: string) => turnOptions(enc, id).features.filter((feature) => feature.feature === 'beasts-strike');

  it('asks for a Primal Companion, which can change after a Long Rest', () => {
    expect(levelUpChoices({ ...hero('nira', 2).build, subclassId: 'beast-master' })).toEqual(expect.arrayContaining(['subclassId', 'companion']));
    expect(characterView(hero(me, 3), content).sheet).toMatchObject({ subclassId: 'beast-master', companion: 'land' });
    const { companion: _none, ...bare } = hero(me, 3).build;
    expect(validateBuild(bare, content).map((issue) => issue.code)).toEqual(['primal-companion']);
    expect(validateBuild({ ...hero('nira', 3).build, companion: 'sky' }, content).map((issue) => issue.code)).toEqual(['primal-companion-unused']);
    const rested = longRest(hero(me, 3), content, fixedRng([])).character;
    expect(rested.restChoices).toEqual(['companion', 'weaponMasteries']);
    expect(changeRestChoices(rested, content, { companion: 'sky' })).toMatchObject({ build: { companion: 'sky' } });
  });

  it("Beast's Strike uses the Ranger's spell attack modifier, as a Bonus Action or in place of an attack", () => {
    const enc = pit(me, 5);
    expect(strikes(enc, me)).toMatchObject([
      { cost: 'bonus', targets: ['o1', 'o2'], maxTargets: 1 },
      { cost: 'action', targets: ['o1', 'o2'], maxTargets: 1, choices: ['attack'] },
    ]);
    // Proficiency Bonus 3 + Wisdom 2. The Beast of the Land charges a creature it was not yet fighting.
    const first = act(enc, use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15], 3));
    expect(eventsOf(first.events, 'attack')[0]!.roll).toMatchObject({ modifier: 5, total: 20 });
    expect(parts(first)).toEqual(['Beast of the Land 1d8+4 bludgeoning', 'Charge 1d6 bludgeoning']);
    expect(eventsOf(first.events, 'damage')[0]!.amount).toBe(3 + 4 + 3);
    expect(ids(first.encounter.combatants['o1']!.conditions)).toContain('prone');
    expect(first.encounter.combatants[me]!.turn).toMatchObject({ bonusUsed: true, actions: 1 });
    // In place of one attack of the Attack action; the beast is already at that creature, so no Charge.
    const second = act(first.encounter, use(me, 'beasts-strike', { targets: ['o1'], choice: 'attack' }), d20s([15, 15], 3));
    expect(parts(second)).toEqual(['Beast of the Land 1d8+4 bludgeoning']);
    expect(second.encounter.combatants[me]!.turn).toMatchObject({ actions: 0, attacksLeft: 1 });
    expect(strikes(second.encounter, me)).toMatchObject([{ cost: 'action' }]);
    expect(parts(act(second.encounter, use(me, 'beasts-strike', { targets: ['o2'], choice: 'attack' }), d20s([15], 3)))).toHaveLength(2);
    expect(code(() => act(enc, use(me, 'beasts-strike', { targets: ['o1'], choice: 'bite' }), noDice))).toBe('invalid-choice');
    expect(code(() => act(enc, use(me, 'beasts-strike'), noDice))).toBe('no-target');
    expect(code(() => act(pit('nira', 5), use('nira', 'beasts-strike', { targets: ['o1'] }), noDice))).toBe('no-feature');
  });

  it('the Beast of the Sea holds one creature, and the Beast of the Sky reaches the next zone', () => {
    const sea = act(pit('nira-sea', 3), use('nira-sea', 'beasts-strike', { targets: ['o1'] }), d20s([15], 3));
    expect(parts(sea)).toEqual(['Beast of the Sea 1d6+4 bludgeoning']);
    expect(sea.encounter.combatants['o1']!.conditions.find((state) => state.id === 'grappled')).toMatchObject({ source: 'beasts-strike', escapeDc: 12 });
    const next = turnOf(act(sea.encounter, { type: 'end_turn', actorId: 'nira-sea' }, noDice).encounter, 'nira-sea');
    const other = act(next, use('nira-sea', 'beasts-strike', { targets: ['o2'] }), d20s([15], 3)).encounter;
    expect(ids(other.combatants['o1']!.conditions)).not.toContain('grappled');
    expect(ids(other.combatants['o2']!.conditions)).toContain('grappled');

    const far = (id: HeroId): Encounter => arena([pc(hero(id, 3)), monster('ogre', 'o1', 'far')]);
    expect(strikes(far(me), me)).toEqual([]);
    expect(code(() => act(far(me), use(me, 'beasts-strike', { targets: ['o1'] }), noDice))).toBe('out-of-range');
    expect(parts(act(far('nira-sky'), use('nira-sky', 'beasts-strike', { targets: ['o1'] }), d20s([15], 3)))).toEqual(['Beast of the Sky 1d4+5 slashing']);
  });

  it('Exceptional Training turns the damage to Force, and Bestial Fury strikes twice', () => {
    const tough = (level: number): Encounter => {
      const enc = pit(me, level);
      enc.combatants['o1']!.resistances = ['bludgeoning', 'piercing', 'slashing'];
      return enc;
    };
    expect(parts(act(tough(3), use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15], 3)))[0]).toBe('Beast of the Land 1d8+4 bludgeoning');
    expect(parts(act(tough(7), use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15], 3)))[0]).toBe('Beast of the Land 1d8+4 force');

    const enc = pit(me, 11);
    expect(strikes(enc, me)[0]).toMatchObject({ maxTargets: 2 });
    const marked = act(enc, cast(me, 'hunters-mark', { targets: ['o1'], free: true }), noDice).encounter;
    const fury = act(turnOf(act(marked, { type: 'end_turn', actorId: me }, noDice).encounter, me), use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15, 15, 15], 3));
    // Two strikes at the quarry, the second at a creature the Charge knocked Prone: Hunter's Mark's damage rides on the first hit only.
    expect(eventsOf(fury.events, 'attack')).toHaveLength(2);
    expect(parts(fury, 0)).toEqual(['Beast of the Land 1d8+4 bludgeoning', 'Charge 1d6 bludgeoning', 'Bestial Fury 1d6 force']);
    expect(parts(fury, 1)).toEqual(['Beast of the Land 1d8+4 bludgeoning']);
    const split = act(enc, use(me, 'beasts-strike', { targets: ['o1', 'o2'] }), d20s([15, 15], 3));
    expect(eventsOf(split.events, 'damage').map((event) => event.targetId)).toEqual(['o1', 'o2']);
  });
});

describe('Wild Magic Sorcery', () => {
  const me = 'kaan-wild';
  /** d20s in order, one d100, and `other` on every other die. */
  const wild = (faces: readonly number[], d100: number, other = 3): Rng => {
    let index = 0;
    return { die: (sides) => (sides === 20 ? (faces[index++] ?? 10) : sides === 100 ? d100 : Math.min(other, sides)) };
  };
  const surge = (d100: number, level = 3) => act(pit(me, level), cast(me, 'magic-missile', { targets: ['o1', 'o1', 'o1'], slotLevel: 1 }), wild([20], d100));

  it('keeps the same table as the rules data', () => {
    expect(wildMagicSurgeTable().map((row) => row.index)).toEqual([...WILD_SURGES]);
    for (const row of wildMagicSurgeTable()) expect([wildSurge(row.min), wildSurge(row.max)]).toEqual([row.index, row.index]);
  });

  it('a Sorcerer spell cast with a slot can set off a surge, once per turn', () => {
    const quiet = act(pit(me, 3), cast(me, 'magic-missile', { targets: ['o1', 'o1', 'o1'], slotLevel: 1 }), wild([19], 90));
    expect(used(quiet)).not.toContain('wild-magic-surge');
    expect(used(act(pit(me, 3), cast(me, 'fire-bolt', { targets: ['o1'] }), wild([15, 20], 90)))).not.toContain('wild-magic-surge');
    expect(used(act(pit('kaan', 3), cast('kaan', 'magic-missile', { targets: ['o1', 'o1', 'o1'], slotLevel: 1 }), wild([20], 90)))).not.toContain('wild-magic-surge');

    // 89-92: up to three creatures within 30 feet take 4d10 Lightning damage.
    const storm = surge(90);
    expect(eventsOf(storm.events, 'feature').find((event) => event.feature === 'wild-magic-surge')).toMatchObject({ roll: 90 });
    expect(eventsOf(storm.events, 'damage').filter((event) => event.source === 'Wild Magic Surge').map((event) => [event.targetId, event.amount])).toEqual([['o1', 12], ['o2', 12]]);
    // 85-88: 1d10 Necrotic damage each, and the Sorcerer regains what was dealt.
    const hurt = pit(me, 3);
    hurt.combatants[me]!.hp = 5;
    const drain = act(hurt, cast(me, 'magic-missile', { targets: ['o1', 'o1', 'o1'], slotLevel: 1 }), wild([20], 86));
    expect(drain.encounter.combatants[me]!.hp).toBe(5 + 3 + 3);
    // 33-36 Resistance to all damage, 49-52 +2 Armor Class, 53-56 one more action, 69-72 Frightened.
    expect(resistsType(surge(33).encounter.combatants[me]!, 'thunder')).toBe(true);
    expect(armorClassOf(surge(49).encounter.combatants[me]!)).toBe(armorClassOf(pit(me, 3).combatants[me]!) + 2);
    expect(surge(53).encounter.combatants[me]!.turn.actions).toBe(1);
    expect(ids(surge(70).encounter.combatants[me]!.conditions)).toContain('frightened');
    // The others are for the Game Master to tell: the roll is in the log, nothing else changes.
    expect(eventsOf(surge(3).events, 'feature').at(-1)).toMatchObject({ feature: 'wild-magic-surge', roll: 3 });
  });

  it('Tides of Chaos gives Advantage once and comes back with a surge', () => {
    const enc = pit(me, 3);
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'tides-of-chaos')).toMatchObject({ cost: 'free', uses: 1 });
    const tide = act(enc, use(me, 'tides-of-chaos'), noDice).encounter;
    expect(featuresOf(tide, me)).not.toContain('tides-of-chaos');
    expect(code(() => act(tide, use(me, 'tides-of-chaos'), noDice))).toBe('no-uses');
    const bolt = act(tide, cast(me, 'fire-bolt', { targets: ['o1'] }), wild([3, 15], 90));
    expect(eventsOf(bolt.events, 'attack')[0]!.roll).toMatchObject({ advantage: ['Tides of Chaos'], natural: 15 });
    expect(ids(bolt.encounter.combatants[me]!.effects)).not.toContain('tides-of-chaos');
    // The next Sorcerer spell cast with a slot surges without the d20 and gives Tides of Chaos back.
    const next = turnOf(act(bolt.encounter, { type: 'end_turn', actorId: me }, noDice).encounter, me);
    const missile = act(next, cast(me, 'magic-missile', { targets: ['o1', 'o1', 'o1'], slotLevel: 1 }), wild([], 3));
    expect(eventsOf(missile.events, 'feature').at(-1)).toMatchObject({ feature: 'wild-magic-surge', roll: 3 });
    expect(missile.encounter.combatants[me]!.resources!['tides-of-chaos']).toBe(1);
    // On a saving throw as well.
    const duel = arena([pc(hero(me, 3)), foe(hero('tavi', 3), 'near')]);
    const braced = turnOf(act(act(duel, use(me, 'tides-of-chaos'), noDice).encounter, { type: 'end_turn', actorId: me }, noDice).encounter, 'tavi');
    expect(saveOf(act(braced, cast('tavi', 'burning-hands', { targets: [me], slotLevel: 1 }), d20s([3, 15], 3))).roll!.advantage).toContain('Tides of Chaos');
  });

  it('Bend Luck takes a d4 off an attack that barely hit a friend', () => {
    const enc = turnOf(pit(me, 6, ['lira']), 'o1');
    // The ogre rolls 17 against Armor Class 17; the d4 shows 3.
    const bent = act(enc, swing(enc, 'o1', 'lira'), d20s([11], 3));
    expect(used(bent)).toEqual(['bend-luck']);
    expect(eventsOf(bent.events, 'attack')[0]).toMatchObject({ hit: false, roll: { total: 14, extra: [{ label: 'Bend Luck', value: -3 }] } });
    expect(bent.encounter.combatants[me]).toMatchObject({ reactionUsed: true, resources: { 'sorcery-points': 5 } });
    // Not when the die could not turn the hit, not without the feature, not when it is switched off.
    expect(used(act(enc, swing(enc, 'o1', 'lira'), d20s([14], 3)))).toEqual([]);
    const young = turnOf(pit(me, 5, ['lira']), 'o1');
    expect(used(act(young, swing(young, 'o1', 'lira'), d20s([11], 3)))).toEqual([]);
    const off = without(enc, me, 'bend-luck');
    expect(used(act(off, swing(off, 'o1', 'lira'), d20s([11], 3)))).toEqual([]);
  });
});

describe('Abjurer and Diviner', () => {
  const abjurer = 'tavi-abjurer';
  const diviner = 'tavi-diviner';
  const ward = (enc: Encounter): number => enc.combatants[abjurer]!.resources!['arcane-ward']!;

  it('a Savant feature asks for spells of its school in the spellbook', () => {
    expect(validateBuild({ ...hero('tavi', 3).build, subclassId: 'diviner' }, content).map((issue) => issue.code)).toEqual(['divination-savant']);
    for (const id of [abjurer, diviner] as const) expect(validateBuild(hero(id, 12).build, content)).toEqual([]);
    const sheet = characterView(hero(abjurer, 10), content).sheet;
    expect(sheet.spells.filter((spell) => spell.source === 'subclass').map((spell) => spell.index)).toEqual(['counterspell', 'dispel-magic']);
    // Twice the Wizard level + the Intelligence modifier.
    expect(characterView(hero(abjurer, 3), content).sheet.resourcesMax['arcane-ward']).toBe(9);
  });

  it('the Arcane Ward takes damage first and is mended with spell slots', () => {
    const enc = turnOf(pit(abjurer, 3), 'o1');
    // 2d8 + 4 with threes: 10 damage, 9 of it into the ward.
    const blow = act(enc, swing(enc, 'o1', abjurer), d20s([15], 3));
    expect(used(blow)).toEqual(['arcane-ward']);
    expect(eventsOf(blow.events, 'damage')[0]).toMatchObject({ amount: 1, adjustments: ['reduced'] });
    expect(ward(blow.encounter)).toBe(0);
    const second = turnOf(blow.encounter, 'o2');
    expect(used(act(second, swing(second, 'o2', abjurer), d20s([15], 3)))).toEqual([]);

    const mine = turnOf(blow.encounter, abjurer);
    expect(turnOptions(mine, abjurer).features.find((feature) => feature.feature === 'arcane-ward')).toMatchObject({ cost: 'bonus', choices: ['1', '2'] });
    const mended = act(mine, use(abjurer, 'arcane-ward', { choice: '2' }), noDice).encounter;
    expect([ward(mended), mended.combatants[abjurer]!.slots, mended.combatants[abjurer]!.turn.bonusUsed]).toEqual([4, [4, 1], true]);
    // An Abjuration spell cast with a slot does the same.
    expect(ward(act(mended, cast(abjurer, 'mage-armor', { targets: [abjurer], slotLevel: 1 }), noDice).encounter)).toBe(6);
    expect(ward(act(mended, cast(abjurer, 'magic-missile', { targets: ['o1', 'o1', 'o1'], slotLevel: 1 }), d20s([], 3)).encounter)).toBe(4);
    expect(code(() => act(mine, use(abjurer, 'arcane-ward', { choice: '3' }), noDice))).toBe('no-slot');
    expect(code(() => act(pit(abjurer, 3), use(abjurer, 'arcane-ward', { choice: '1' }), noDice))).toBe('invalid-choice');
    expect(featuresOf(pit(abjurer, 3), abjurer)).not.toContain('arcane-ward');
  });

  it('Projected Ward lends the ward to a friend within 30 feet', () => {
    const enc = turnOf(pit(abjurer, 6, ['lira']), 'o1');
    const blow = act(enc, swing(enc, 'o1', 'lira'), d20s([15], 3));
    expect(eventsOf(blow.events, 'feature').map((event) => [event.feature, event.targets])).toEqual([['projected-ward', ['lira']]]);
    expect(eventsOf(blow.events, 'damage')[0]!.amount).toBe(0);
    expect([ward(blow.encounter), blow.encounter.combatants[abjurer]!.reactionUsed]).toEqual([16 - 10, true]);
    // One Reaction a round, and not before level 6 or when it is switched off.
    const second = turnOf(blow.encounter, 'o2');
    expect(used(act(second, swing(second, 'o2', 'lira'), d20s([15], 3)))).toEqual([]);
    const young = turnOf(pit(abjurer, 5, ['lira']), 'o1');
    expect(used(act(young, swing(young, 'o1', 'lira'), d20s([15], 3)))).toEqual([]);
    const off = without(enc, abjurer, 'projected-ward');
    expect(eventsOf(act(off, swing(off, 'o1', 'lira'), d20s([15], 3)).events, 'damage')[0]!.amount).toBe(10);
  });

  it('Portent: two d20s after a Long Rest, each replacing one roll', () => {
    expect(longRest(hero(diviner, 3), content, fixedRng([7, 13])).character.portent).toEqual([7, 13]);
    expect(longRest(hero('tavi', 3), content, fixedRng([])).character.portent).toBeUndefined();

    const enc = pit(diviner, 3, ['lira']);
    expect(turnOptions(enc, diviner).features.find((feature) => feature.feature === 'portent')).toMatchObject({
      cost: 'free',
      uses: 2,
      targets: [diviner, 'lira', 'o1', 'o2'],
      choices: ['4', '17'],
    });
    expect(code(() => act(enc, use(diviner, 'portent', { targets: ['o1'], choice: '9' }), noDice))).toBe('invalid-choice');
    // The ogre's next d20 is a 4: no die is rolled for its attack.
    const doomed = act(enc, use(diviner, 'portent', { targets: ['o1'], choice: '4' }), noDice);
    expect(eventsOf(doomed.events, 'feature')[0]).toMatchObject({ feature: 'portent', targets: ['o1'], roll: 4 });
    expect(doomed.encounter.combatants[diviner]!.portent).toEqual([17]);
    expect(featuresOf(doomed.encounter, diviner)).not.toContain('portent');
    expect(code(() => act(doomed.encounter, use(diviner, 'portent', { choice: '17' }), noDice))).toBe('once-per-turn');
    const ogre = turnOf(doomed.encounter, 'o1');
    const miss = act(ogre, swing(ogre, 'o1', diviner), noDice);
    expect(eventsOf(miss.events, 'attack')[0]).toMatchObject({ hit: false, roll: { mode: 'normal', rolls: [4], natural: 4 } });
    expect(ids(miss.encounter.combatants['o1']!.effects)).not.toContain('portent');
    // A saving throw the same way; the creature beside it rolls its own.
    const burned = act(doomed.encounter, cast(diviner, 'burning-hands', { targets: ['o1', 'o2'], slotLevel: 1 }), d20s([15], 3));
    expect(eventsOf(burned.events, 'save').map((event) => event.roll!.natural)).toEqual([4, 15]);
    // Its own attack roll, and what is left goes back to the character.
    const sure = act(act(enc, use(diviner, 'portent', { choice: '17' }), noDice).encounter, cast(diviner, 'fire-bolt', { targets: ['o1'] }), d20s([], 3));
    expect(eventsOf(sure.events, 'attack')[0]!.roll.natural).toBe(17);
    expect(applyCombatant(hero(diviner, 3), sure.encounter.combatants[diviner]!).portent).toEqual([4]);
    // Unused, it is gone when the Diviner's next turn starts.
    const later = turnOf(act(doomed.encounter, { type: 'end_turn', actorId: diviner }, noDice).encounter, 'lira');
    expect(ids(turnOf(act(later, { type: 'end_turn', actorId: 'lira' }, noDice).encounter, diviner).combatants['o1']!.effects)).not.toContain('portent');
  });

  it('Expert Divination gives back a lower slot for a Divination spell', () => {
    const enc = pit(diviner, 6);
    const spent = turnOf(act(act(enc, cast(diviner, 'magic-missile', { targets: ['o1', 'o1', 'o1'], slotLevel: 1 }), d20s([], 3)).encounter, { type: 'end_turn', actorId: diviner }, noDice).encounter, diviner);
    expect(spent.combatants[diviner]!.slots).toEqual([3, 3, 3]);
    const seen = act(spent, cast(diviner, 'detect-magic', { slotLevel: 2 }), noDice);
    expect(used(seen)).toContain('expert-divination');
    expect(seen.encounter.combatants[diviner]!.slots).toEqual([4, 2, 3]);
    // Nothing to give back, a level 1 slot, another school, or a Wizard below level 6.
    expect(used(act(enc, cast(diviner, 'detect-magic', { slotLevel: 2 }), noDice))).not.toContain('expert-divination');
    expect(act(spent, cast(diviner, 'detect-magic', { slotLevel: 1 }), noDice).encounter.combatants[diviner]!.slots).toEqual([2, 3, 3]);
    expect(act(spent, cast(diviner, 'misty-step', { slotLevel: 2, at: { x: 9, y: 6 } }), noDice).encounter.combatants[diviner]!.slots).toEqual([3, 2, 3]);
  });
});

describe('Trickery Domain', () => {
  const me = 'maren-trickery';
  const weapon = (enc: Encounter): string => turnOptions(enc, me).attacks[0]!.weapon;
  const illusion = (enc: Encounter) => enc.combatants[me]!.effects.find((e) => e.id === 'invoke-duplicity');
  const advantage = (enc: Encounter): string[] => eventsOf(act(enc, hit(me, 'o1', weapon(enc)), d20s([12, 5], 3)).events, 'attack')[0]!.roll.advantage;

  it('Invoke Duplicity: Advantage against a creature next to both the Cleric and the illusion', () => {
    // The Cleric stands west of the near ogre.
    const enc = pit(me, 3);
    stand(enc, me, 4, 6);
    const offered = (from: Encounter) => turnOptions(from, me).features.filter((feature) => feature.feature === 'invoke-duplicity');
    expect(offered(enc)).toEqual([{ feature: 'invoke-duplicity', cost: 'bonus', uses: 2, teleport: { feet: 30, sight: true } }]);
    expect(advantage(enc)).toEqual([]);
    // The illusion appears east of the ogre: both are next to it.
    const made = act(enc, use(me, 'invoke-duplicity', { at: { x: 7, y: 6 } }), noDice).encounter;
    expect(illusion(made)).toMatchObject({ at: { x: 7, y: 6 } });
    expect(made.combatants[me]).toMatchObject({ turn: { bonusUsed: true }, resources: { 'channel-divinity': 1 } });
    expect(advantage(made)).toEqual(['Invoke Duplicity']);
    expect(lastingAreas(made)).toEqual([{ source: 'invoke-duplicity', name: 'Invoke Duplicity', casterId: me, side: 'party', cells: [{ x: 7, y: 6 }], who: 'enemies' }]);
    // Moving it is a Bonus Action and costs no Channel Divinity: up to 30 feet from where it stands, and away from the ogre it gives nothing.
    const next = turnOf(act(made, { type: 'end_turn', actorId: me }, noDice).encounter, me);
    expect(offered(next)[0]!.teleport).toEqual({ feet: 30, sight: true, from: { x: 7, y: 6 } });
    expect(code(() => act(next, use(me, 'invoke-duplicity'), noDice))).toBe('no-aim');
    expect(code(() => act(next, use(me, 'invoke-duplicity', { at: { x: 7, y: 13 } }), noDice))).toBe('out-of-range');
    const moved = act(next, use(me, 'invoke-duplicity', { at: { x: 7, y: 12 } }), noDice).encounter;
    expect(illusion(moved)).toMatchObject({ at: { x: 7, y: 12 } });
    expect(moved.combatants[me]!.resources!['channel-divinity']).toBe(1);
    expect(advantage(moved)).toEqual([]);
    expect(code(() => act(enc, use(me, 'invoke-duplicity', { at: { x: 7, y: 6 }, choice: 'swap' }), noDice))).toBe('no-feature');
    expect(code(() => act(pit('maren', 3), use('maren', 'invoke-duplicity', { at: { x: 7, y: 6 } }), noDice))).toBe('no-feature');
  });

  it("Trickster's Transposition swaps the Cleric and the illusion", () => {
    const enc = pit(me, 6);
    expect(turnOptions(enc, me).features.filter((feature) => feature.feature === 'invoke-duplicity')[1]).toMatchObject({ teleport: { feet: 30, sight: true }, choices: ['swap'] });
    // The Cleric appears where the illusion was sent, and the illusion where the Cleric stood.
    const swapped = act(enc, use(me, 'invoke-duplicity', { at: { x: 9, y: 6 }, choice: 'swap' }), noDice).encounter;
    expect([swapped.combatants[me]!.at, illusion(swapped)!.at]).toEqual([{ x: 9, y: 6 }, { x: 3, y: 6 }]);
    expect(characterView(hero(me, 9), content).sheet.spells.filter((spell) => spell.source === 'subclass').map((spell) => spell.index)).toEqual(
      expect.arrayContaining(['charm-person', 'invisibility', 'hypnotic-pattern', 'confusion', 'dominate-person']),
    );
  });
});

describe('Shadow Sorcery', () => {
  const me = 'kaan-shadow';

  it('Strength of the Grave keeps the Sorcerer up on a Charisma save, once a day', () => {
    const weak = (): Encounter => {
      const enc = turnOf(pit(me, 3), 'o1');
      enc.combatants[me]!.hp = 5;
      return enc;
    };
    // 10 damage: DC 15. Charisma save +5.
    const stood = act(weak(), swing(weak(), 'o1', me), d20s([15, 10], 3));
    expect(used(stood)).toEqual(['power-of-shadow']);
    expect(saveOf(stood)).toMatchObject({ ability: 'cha', dc: 15, success: true });
    expect(stood.encounter.combatants[me]).toMatchObject({ hp: 3 + 3, resources: { 'power-of-shadow': 0 } });
    const fell = act(weak(), swing(weak(), 'o1', me), d20s([15, 9], 3));
    expect(fell.encounter.combatants[me]).toMatchObject({ hp: 0, resources: { 'power-of-shadow': 1 } });
    // Used up: the next blow that would drop it does.
    const second = turnOf(stood.encounter, 'o2');
    const again = act(second, swing(second, 'o2', me), d20s([15], 3));
    expect(used(again)).toEqual([]);
    expect(again.encounter.combatants[me]!.hp).toBe(0);
  });

  it('a beast of ill omen spoils the saves against the Sorcerer’s spells', () => {
    expect(featuresOf(pit(me, 5), me)).not.toContain('beasts-of-ill-omen');
    const enc = pit(me, 6);
    const hounded = act(enc, use(me, 'beasts-of-ill-omen', { targets: ['o1'] }), noDice).encounter;
    expect(hounded.combatants[me]).toMatchObject({ turn: { bonusUsed: true }, resources: { 'sorcery-points': 3 } });
    expect(hounded.combatants['o1']!.effects.find((e) => e.id === 'ill-omen')).toMatchObject({ sourceId: me });
    const burned = act(hounded, cast(me, 'burning-hands', { targets: ['o1', 'o2'], slotLevel: 1 }), d20s([15, 3, 15], 3));
    expect(eventsOf(burned.events, 'save').map((event) => event.roll!.disadvantage)).toEqual([['Beasts of Ill Omen'], []]);
    // The beast finds a new enemy when its quarry dies.
    hounded.combatants['o1']!.hp = 1;
    const killed = act(hounded, cast(me, 'magic-missile', { targets: ['o1', 'o1', 'o1'], slotLevel: 1 }), d20s([], 3)).encounter;
    expect(ids(killed.combatants['o2']!.effects)).toContain('ill-omen');
    // Cast again, it leaves the first creature; with no Sorcery Points left it is not offered.
    const sent = act(turnOf(act(hounded, { type: 'end_turn', actorId: me }, noDice).encounter, me), use(me, 'beasts-of-ill-omen', { targets: ['o2'] }), noDice).encounter;
    expect([ids(sent.combatants['o1']!.effects).includes('ill-omen'), ids(sent.combatants['o2']!.effects).includes('ill-omen'), sent.combatants[me]!.resources!['sorcery-points']]).toEqual([false, true, 0]);
    expect(featuresOf(turnOf(act(sent, { type: 'end_turn', actorId: me }, noDice).encounter, me), me)).not.toContain('beasts-of-ill-omen');
  });
});

describe('Celestial Patron', () => {
  const me = 'zehra-celestial';

  it('Healing Light heals from a pool of d6s as a Bonus Action', () => {
    const enc = pit(me, 3, ['lira']);
    expect(featuresOf(enc, me)).not.toContain('healing-light');
    enc.combatants['lira']!.hp = 5;
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'healing-light')).toMatchObject({ cost: 'bonus', uses: 4, targets: ['lira'], choices: ['1', '2'] });
    const healed = act(enc, use(me, 'healing-light', { targets: ['lira'], choice: '2' }), d20s([], 3)).encounter;
    expect([healed.combatants['lira']!.hp, healed.combatants[me]!.resources!['healing-light'], healed.combatants[me]!.turn.bonusUsed]).toEqual([11, 2, true]);
    expect(code(() => act(enc, use(me, 'healing-light', { targets: ['lira'], choice: '3' }), noDice))).toBe('invalid-choice');
    expect(code(() => act(enc, use(me, 'healing-light', { targets: ['o1'] }), noDice))).toBe('invalid-target');
  });

  it('Radiant Soul adds Charisma to a Radiant or Fire spell once per turn', () => {
    expect(characterView(hero(me, 6), content).sheet.resistances).toContain('radiant');
    const flame = (level: number) => eventsOf(act(pit(me, level), cast(me, 'sacred-flame', { targets: ['o1'] }), d20s([2], 3)).events, 'damage')[0]!.amount;
    // Two d8s showing threes at both levels; Charisma +3 at level 6.
    expect([flame(5), flame(6)]).toEqual([6, 9]);
    const chill = (level: number) => eventsOf(act(engaged(pit(me, level), me, 'o1'), cast(me, 'chill-touch', { targets: ['o1'] }), d20s([15], 3)).events, 'damage')[0]!.amount;
    expect(chill(6)).toBe(chill(5));
  });

  it('Celestial Resilience: Temporary Hit Points after a rest, for the Warlock and its friends', () => {
    const rested = shortRest(hero(me, 10), content, fixedRng([])).character;
    expect(rested.tempHp).toBe(10 + 4);
    expect(shortRest(hero(me, 9), content, fixedRng([])).character.tempHp).toBe(0);
    expect(longRest(hero(me, 10), content, fixedRng([])).character.tempHp).toBe(14);
    const shared = sharedRestBenefits([rested, hero('lira', 10), hero('doran', 10)], content);
    expect(shared.map((character) => [character.id, character.tempHp])).toEqual([['lira', 9], ['doran', 9]]);
    expect(sharedRestBenefits([hero('zehra', 10), hero('lira', 10)], content)).toEqual([]);
  });
});

describe('Illusionist', () => {
  const me = 'tavi-illusionist';

  it('learns Illusion spells, Minor Illusion and two summons it can cast without a slot', () => {
    expect(validateBuild({ ...hero('tavi', 3).build, subclassId: 'illusionist' }, content).map((issue) => issue.code)).toEqual(['illusion-savant']);
    expect(validateBuild(hero(me, 12).build, content)).toEqual([]);
    expect(characterView(hero(me, 3), content).sheet.spells.find((spell) => spell.index === 'minor-illusion')).toMatchObject({ source: 'subclass', level: 0 });
    const enc = pit(me, 6);
    const summoned = act(enc, cast(me, 'summon-beast', { free: true }), noDice).encounter;
    expect(summoned.combatants[me]!.slots).toEqual(enc.combatants[me]!.slots);
    expect(summoned.combatants[me]!.resources).toMatchObject({ 'free-cast:summon-beast': 0, 'free-cast:summon-fey': 1 });
    expect(code(() => act(pit(me, 5), cast(me, 'summon-beast', { free: true }), noDice))).not.toBe('no error');
  });

  it('Illusory Self turns one hit into a miss, and a spell slot readies it again', () => {
    const enc = turnOf(pit(me, 10), 'o1');
    const dodged = act(enc, swing(enc, 'o1', me), d20s([15], 3));
    expect(used(dodged)).toEqual(['illusory-self']);
    expect(eventsOf(dodged.events, 'attack')[0]).toMatchObject({ hit: false });
    expect(dodged.encounter.combatants[me]).toMatchObject({ reactionUsed: true, resources: { 'illusory-self': 0 } });
    const second = turnOf(dodged.encounter, 'o2');
    expect(eventsOf(act(second, swing(second, 'o2', me), d20s([15], 3)).events, 'attack')[0]).toMatchObject({ hit: true });
    const mine = turnOf(dodged.encounter, me);
    expect(turnOptions(mine, me).features.find((feature) => feature.feature === 'illusory-self')).toMatchObject({ cost: 'free', choices: ['2', '3', '4', '5'] });
    const ready = act(mine, use(me, 'illusory-self', { choice: '2' }), noDice).encounter;
    expect([ready.combatants[me]!.resources!['illusory-self'], ready.combatants[me]!.slots![1]]).toEqual([1, mine.combatants[me]!.slots![1]! - 1]);
    expect(code(() => act(ready, use(me, 'illusory-self', { choice: '2' }), noDice))).toBe('invalid-choice');
    expect(code(() => act(mine, use(me, 'illusory-self', { choice: '1' }), noDice))).toBe('invalid-choice');
    const off = without(enc, me, 'illusory-self');
    expect(eventsOf(act(off, swing(off, 'o1', me), d20s([15], 3)).events, 'attack')[0]).toMatchObject({ hit: true });
    expect(featuresOf(pit(me, 10), me)).not.toContain('illusory-self');
  });
});

describe('Circle of the Stars', () => {
  const me = 'yaren-stars';
  const form = (enc: Encounter) => enc.combatants[me]!.effects.find((state) => state.id === 'starry-form');
  const wisdom = (level: number): number => characterView(hero(me, level), content).sheet.abilityModifiers.wis;

  it('Star Map: Guidance and Guiding Bolt, and the bolt without a slot', () => {
    const sheet = characterView(hero(me, 3), content).sheet;
    expect(sheet.spells.filter((spell) => spell.source === 'subclass').map((spell) => spell.index)).toEqual(['guidance', 'guiding-bolt']);
    expect(sheet.resourcesMax['star-map']).toBe(3);
    const enc = pit(me, 3);
    const shot = act(enc, cast(me, 'guiding-bolt', { targets: ['o1'], free: true }), d20s([15], 3)).encounter;
    expect([shot.combatants[me]!.slots, shot.combatants[me]!.resources!['star-map']]).toEqual([enc.combatants[me]!.slots, 2]);
  });

  it('Starry Form, Archer: a shot as the form begins and as a Bonus Action after that', () => {
    const enc = pit(me, 3);
    expect(turnOptions(enc, me).features.filter((feature) => feature.feature === 'starry-form')).toEqual([
      { feature: 'starry-form', cost: 'bonus', uses: 2, choices: ['archer', 'chalice', 'dragon'], targets: ['o1', 'o2'], maxTargets: 1, range: 60 },
    ]);
    const formed = act(enc, use(me, 'starry-form', { choice: 'archer', targets: ['o1'] }), d20s([15], 3));
    expect(parts(formed)).toEqual(['Luminous Arrow 1d8+3 radiant']);
    expect(formed.encounter.combatants[me]).toMatchObject({ resources: { 'wild-shape': 1 }, turn: { bonusUsed: true } });
    expect(form(formed.encounter)).toMatchObject({ choice: 'archer' });
    expect(featuresOf(formed.encounter, me)).not.toContain('starry-form');
    // The form lasts; later shots cost the Bonus Action only.
    const later = turnOf(act(formed.encounter, { type: 'end_turn', actorId: me }, noDice).encounter, me);
    expect(turnOptions(later, me).features.filter((feature) => feature.feature === 'starry-form')).toEqual([{ feature: 'starry-form', cost: 'bonus', targets: ['o1', 'o2'], maxTargets: 1, range: 60 }]);
    const again = act(later, use(me, 'starry-form', { targets: ['o2'] }), d20s([15], 3));
    expect([eventsOf(again.events, 'damage')[0]!.amount, again.encounter.combatants[me]!.resources!['wild-shape']]).toEqual([6, 1]);
    expect(code(() => act(later, use(me, 'starry-form', { choice: 'dragon' }), noDice))).toBe('no-feature');
    expect(code(() => act(enc, use(me, 'starry-form'), noDice))).toBe('invalid-choice');
    expect(code(() => act(enc, use(me, 'starry-form', { choice: 'archer', targets: ['yaren-stars'] }), noDice))).toBe('no-target');
    expect(code(() => act(pit('yaren', 3), use('yaren', 'starry-form', { choice: 'archer' }), noDice))).toBe('no-feature');
  });

  it('Chalice: a slot spell that heals also mends the most wounded friend nearby', () => {
    const enc = pit(me, 3, ['lira', 'doran']);
    enc.combatants['lira']!.hp = 5;
    enc.combatants['doran']!.hp = 10;
    const formed = act(enc, use(me, 'starry-form', { choice: 'chalice' }), noDice).encounter;
    const healed = act(formed, cast(me, 'cure-wounds', { targets: ['doran'] }), d20s([], 3));
    // Cure Wounds: 2d8 + 3 for Doran. The Chalice: 1d8 + 3 for Lira, who is worse off.
    expect([healed.encounter.combatants['doran']!.hp, healed.encounter.combatants['lira']!.hp]).toEqual([19, 11]);
    const plain = act(enc, cast(me, 'cure-wounds', { targets: ['doran'] }), d20s([], 3)).encounter;
    expect(plain.combatants['lira']!.hp).toBe(5);
  });

  it('Dragon: a d20 of 9 or lower counts as a 10 on a Concentration save', () => {
    const struck = (choice: string) => {
      const formed = act(pit(me, 3), use(me, 'starry-form', { choice }), noDice).encounter;
      formed.combatants[me]!.concentration = 'faerie-fire';
      const enc = turnOf(formed, 'o1');
      return act(enc, swing(enc, 'o1', me), d20s([15, 3], 3));
    };
    expect([saveOf(struck('dragon')).success, struck('dragon').encounter.combatants[me]!.concentration]).toEqual([true, 'faerie-fire']);
    expect([saveOf(struck('chalice')).success, struck('chalice').encounter.combatants[me]!.concentration]).toEqual([false, undefined]);
  });

  it('Twinkling Constellations: bigger dice, and another constellation on each turn', () => {
    const formed = act(pit(me, 10), use(me, 'starry-form', { choice: 'archer', targets: ['o1'] }), d20s([15], 3));
    expect(parts(formed)).toEqual([`Luminous Arrow 2d8+${wisdom(10)} radiant`]);
    expect(turnOptions(formed.encounter, me).features.filter((feature) => feature.feature === 'starry-form')).toEqual([{ feature: 'starry-form', cost: 'free', choices: ['chalice', 'dragon'] }]);
    const turned = act(formed.encounter, use(me, 'starry-form', { choice: 'dragon' }), noDice).encounter;
    expect(form(turned)).toMatchObject({ choice: 'dragon' });
    expect(code(() => act(turned, use(me, 'starry-form', { choice: 'chalice' }), noDice))).toBe('once-per-turn');
    expect(featuresOf(turned, me)).not.toContain('starry-form');
  });

  it('Cosmic Omen: the die of the Long Rest decides between Weal and Woe', () => {
    expect(longRest(hero(me, 6), content, fixedRng([5])).character.portent).toEqual([5]);
    expect(longRest(hero(me, 5), content, fixedRng([])).character.portent).toBeUndefined();
    // Woe (an odd die): an ogre's hit by one or two becomes a miss.
    const enc = turnOf(pit(me, 6, ['lira']), 'o1');
    const armor = eventsOf(act(enc, swing(enc, 'o1', 'lira'), d20s([10], 3)).events, 'attack')[0]!.armorClass;
    const woe = act(enc, swing(enc, 'o1', 'lira'), d20s([armor - 6 + 1], 3));
    expect(used(woe)).toEqual(['cosmic-omen']);
    expect(eventsOf(woe.events, 'attack')[0]).toMatchObject({ hit: false, roll: { extra: [{ label: 'Cosmic Omen', value: -3 }] } });
    expect(woe.encounter.combatants[me]).toMatchObject({ reactionUsed: true, resources: { 'cosmic-omen': 3 } });
    const off = without(enc, me, 'cosmic-omen');
    expect(eventsOf(act(off, swing(off, 'o1', 'lira'), d20s([armor - 6 + 1], 3)).events, 'attack')[0]).toMatchObject({ hit: true });
    // Weal (an even die): a friend's near miss becomes a hit.
    const lucky = turnOf(pit(me, 6, ['lira']), 'lira');
    lucky.combatants[me]!.portent = [4];
    lucky.combatants['o1']!.ac = 20;
    const bonus = eventsOf(act(lucky, hit('lira', 'o1', 'greatsword'), d20s([10], 3)).events, 'attack')[0]!.roll.modifier;
    const weal = act(lucky, hit('lira', 'o1', 'greatsword'), d20s([20 - bonus - 2], 3));
    expect(used(weal)).toContain('cosmic-omen');
    expect(eventsOf(weal.events, 'attack')[0]).toMatchObject({ hit: true, roll: { extra: [{ label: 'Cosmic Omen', value: 3 }] } });
    expect(eventsOf(act(enc, swing(enc, 'o1', 'lira'), d20s([2], 3)).events, 'feature')).toEqual([]);
  });
});

describe('Warrior of Mercy', () => {
  const me = 'suna-mercy';
  const focus = (enc: Encounter): number => enc.combatants[me]!.resources!['focus']!;

  it('Implements of Mercy: Insight, Medicine and the Herbalism Kit', () => {
    const sheet = characterView(hero(me, 3), content).sheet;
    expect(sheet.skillProficiencies).toEqual(expect.arrayContaining(['insight', 'medicine']));
    expect(sheet.tools).toContain('herbalism-kit');
  });

  it('Hand of Harm: a Focus Point for Necrotic damage on an Unarmed Strike that hits, once per turn', () => {
    const enc = pit(me, 3);
    expect(turnOptions(enc, me).attacks.filter((attack) => attack.harm).map((attack) => attack.weapon)).toEqual(['unarmed', 'unarmed']);
    const struck = act(enc, hit(me, 'o1', 'unarmed', { harm: true }), d20s([15], 3));
    expect(parts(struck)).toEqual(['Unarmed Strike 1d6+3 bludgeoning', 'Hand of Harm 1d6+2 necrotic']);
    expect([focus(struck.encounter), used(struck)]).toEqual([2, ['hand-of-harm']]);
    expect(turnOptions(struck.encounter, me).attacks.some((attack) => attack.harm)).toBe(false);
    expect(code(() => act(struck.encounter, hit(me, 'o1', 'unarmed', { bonus: true, harm: true }), noDice))).toBe('once-per-turn');
    // A miss costs nothing and leaves the hand ready.
    const missed = act(enc, hit(me, 'o1', 'unarmed', { harm: true }), d20s([2], 3)).encounter;
    expect([focus(missed), missed.combatants[me]!.turn.once]).toEqual([3, []]);
    expect(code(() => act(enc, hit(me, 'o1', 'spear', { harm: true }), noDice))).toBe('not-unarmed');
    expect(code(() => act(pit('suna', 3), hit('suna', 'o1', 'unarmed', { harm: true }), noDice))).toBe('no-feature');
    // Physician's Touch: the harmed creature is Poisoned as well.
    expect(ids(struck.encounter.combatants['o1']!.conditions)).not.toContain('poisoned');
    const sick = pit(me, 6);
    expect(ids(act(sick, hit(me, 'o1', 'unarmed', { harm: true }), d20s([15], 3)).encounter.combatants['o1']!.conditions)).toContain('poisoned');
  });

  it('Hand of Healing: an action and a Focus Point, or a strike of Flurry of Blows', () => {
    const enc = pit(me, 3, ['lira']);
    expect(featuresOf(enc, me)).not.toContain('hand-of-healing');
    enc.combatants['lira']!.hp = 5;
    expect(turnOptions(enc, me).features.filter((feature) => feature.feature === 'hand-of-healing')).toEqual([
      { feature: 'hand-of-healing', cost: 'action', uses: 3, targets: ['lira'], maxTargets: 1, range: 5 },
      { feature: 'hand-of-healing', cost: 'bonus', targets: ['lira'], maxTargets: 1, choices: ['flurry'], range: 5 },
    ]);
    // A Martial Arts die showing 3, plus Wisdom +2.
    const touched = act(enc, use(me, 'hand-of-healing', { targets: ['lira'] }), d20s([], 3)).encounter;
    expect([touched.combatants['lira']!.hp, focus(touched), touched.combatants[me]!.turn.actions]).toEqual([10, 2, 0]);
    // It can open a Flurry of Blows: the flurry's Focus Point, none for the healing, and one strike is left.
    const opened = act(enc, use(me, 'hand-of-healing', { targets: ['lira'], choice: 'flurry' }), d20s([], 3)).encounter;
    expect([opened.combatants['lira']!.hp, focus(opened), opened.combatants[me]!.turn]).toMatchObject([10, 2, { bonusUsed: true, actions: 1, flurryLeft: 1 }]);
    expect(code(() => act(opened, use(me, 'hand-of-healing', { targets: ['lira'], choice: 'flurry' }), noDice))).toBe('once-per-turn');
    expect(act(opened, hit(me, 'o1', 'unarmed', { bonus: true }), d20s([15], 3)).encounter.combatants[me]!.turn.flurryLeft).toBe(0);
    // Or take the place of the second strike.
    const begun = act(enc, hit(me, 'o1', 'unarmed', { bonus: true, flurry: true }), d20s([15], 3)).encounter;
    expect(turnOptions(begun, me).features.find((feature) => feature.feature === 'hand-of-healing' && feature.choices)).toMatchObject({ cost: 'free' });
    const closed = act(begun, use(me, 'hand-of-healing', { targets: ['lira'], choice: 'flurry' }), d20s([], 3)).encounter;
    expect([closed.combatants['lira']!.hp, focus(closed), closed.combatants[me]!.turn.flurryLeft]).toEqual([10, 2, 0]);
    expect(code(() => act(enc, use(me, 'hand-of-healing', { targets: ['o1'] }), noDice))).toBe('invalid-target');
  });

  it("Physician's Touch: the healing hand ends a condition", () => {
    const enc = pit(me, 6, ['lira']);
    enc.combatants['lira']!.hp = 5;
    enc.combatants['lira']!.conditions.push({ id: 'poisoned', source: 'test' }, { id: 'stunned', source: 'test' });
    const touched = act(enc, use(me, 'hand-of-healing', { targets: ['lira'] }), d20s([], 3)).encounter;
    expect(ids(touched.combatants['lira']!.conditions)).toEqual(['poisoned']);
    const early = pit(me, 5, ['lira']);
    early.combatants['lira']!.hp = 5;
    early.combatants['lira']!.conditions.push({ id: 'poisoned', source: 'test' });
    expect(ids(act(early, use(me, 'hand-of-healing', { targets: ['lira'] }), d20s([], 3)).encounter.combatants['lira']!.conditions)).toEqual(['poisoned']);
  });

  it('Flurry of Healing and Harm: every strike of the flurry can heal, and the harm is free', () => {
    const enc = pit(me, 11, ['lira']);
    enc.combatants['lira']!.hp = 5;
    const spare = (at: Encounter): number => at.combatants[me]!.resources!['flurry-of-healing-and-harm']!;
    expect(spare(enc)).toBe(2);
    // A flurry strike with Hand of Harm: the flurry's Focus Point only.
    const harmed = act(enc, hit(me, 'o1', 'unarmed', { bonus: true, flurry: true, harm: true }), d20s([15], 3));
    expect(parts(harmed)[1]).toBe('Hand of Harm 1d10+2 necrotic');
    expect([focus(harmed.encounter), spare(harmed.encounter), harmed.encounter.combatants[me]!.turn.flurryLeft]).toEqual([10, 1, 2]);
    // The two strikes left both heal: the first as Hand of Healing always could, the second for a use.
    const one = act(harmed.encounter, use(me, 'hand-of-healing', { targets: ['lira'], choice: 'flurry' }), d20s([], 3)).encounter;
    const two = act(one, use(me, 'hand-of-healing', { targets: ['lira'], choice: 'flurry' }), d20s([], 3)).encounter;
    expect([two.combatants['lira']!.hp, focus(two), spare(one), spare(two), two.combatants[me]!.turn.flurryLeft]).toEqual([15, 10, 1, 0, 0]);
    // Outside a flurry Hand of Harm still costs its Focus Point.
    expect(focus(act(enc, hit(me, 'o1', 'unarmed', { harm: true }), d20s([15], 3)).encounter)).toBe(10);
  });
});

describe('Soulknife', () => {
  const me = 'doran-soulknife';
  const dice = (enc: Encounter): number => enc.combatants[me]!.resources!['psionic-dice']!;

  it('Psionic Power: Energy Dice that grow with the Rogue, one back on a Short Rest', () => {
    const at = (level: number) => {
      const sheet = characterView(hero(me, level), content).sheet;
      return [sheet.resourcesMax['psionic-dice'], sheet.psionicDie];
    };
    expect([at(3), at(5), at(9), at(11)]).toEqual([[4, 6], [6, 8], [8, 8], [8, 10]]);
    expect(characterView(hero('doran', 3), content).sheet.psionicDie).toBeUndefined();
    const tired = { ...hero(me, 3), resourcesUsed: { 'psionic-dice': 3 } };
    expect(shortRest(tired, content, fixedRng([])).character.resourcesUsed['psionic-dice']).toBe(2);
    expect(longRest(tired, content, fixedRng([])).character.resourcesUsed['psionic-dice'] ?? 0).toBe(0);
  });

  it('Psi-Bolstered Knack: a die on a failed check with a proficient skill, spent only if it saves the check', () => {
    const rogue = hero(me, 3);
    const stealth = characterView(rogue, content).sheet.skills.stealth;
    // A 5 on the d20; the Psionic Energy Die shows 3.
    const saved = characterCheck(rogue, content, { skill: 'stealth', dc: stealth + 5 + 2 }, d20s([5], 3));
    expect([saved.success, saved.extra, saved.character.resourcesUsed['psionic-dice']]).toEqual([true, [{ label: 'Psi-Bolstered Knack', value: 3 }], 1]);
    const short = characterCheck(rogue, content, { skill: 'stealth', dc: stealth + 5 + 5 }, d20s([5], 3));
    expect([short.success, short.character.resourcesUsed['psionic-dice'] ?? 0]).toEqual([false, 0]);
    // Too far for the die, a skill without proficiency, or a plain Rogue: no die at all.
    expect(characterCheck(rogue, content, { skill: 'stealth', dc: stealth + 5 + 7 }, d20s([5], 3)).extra).toEqual([]);
    expect(characterCheck(rogue, content, { skill: 'arcana', dc: 25 }, d20s([19], 3)).extra).toEqual([]);
    expect(characterCheck(hero('doran', 3), content, { skill: 'stealth', dc: 30 }, d20s([19], 3)).extra).toEqual([]);
  });

  it('Psychic Blades: a blade of the mind with Vex, and a second one as a Bonus Action', () => {
    const enc = pit(me, 3);
    expect(characterView(hero(me, 3), content).sheet.weaponMasteries).toContain('psychic-blade');
    expect(turnOptions(enc, me).attacks.find((attack) => attack.weapon === 'psychic-blade')).toMatchObject({ damage: '1d6+3', damageType: 'psychic', extra: false });
    expect(turnOptions(pit('doran', 3), 'doran').attacks.map((attack) => attack.weapon)).not.toContain('psychic-blade');
    const first = act(enc, hit(me, 'o1', 'psychic-blade'), d20s([15], 3));
    expect(parts(first)[0]).toBe('Psychic Blade 1d6+3 psychic');
    expect(ids(first.encounter.combatants['o1']!.effects)).toContain('vexed');
    const offers = turnOptions(first.encounter, me).attacks.filter((attack) => attack.extra).map((attack) => [attack.weapon, attack.damage]);
    expect(offers).toEqual(expect.arrayContaining([['psychic-blade', '1d4+3'], ['dagger', '1d4']]));
    // Vex gives Advantage: two d20s.
    const second = act(first.encounter, hit(me, 'o1', 'psychic-blade', { extra: true }), d20s([15, 15], 3));
    expect(parts(second)[0]).toBe('Psychic Blade 1d4+3 psychic');
    expect(second.encounter.combatants[me]!.turn.bonusUsed).toBe(true);
    // After a dagger, the blade is an ordinary second Light weapon.
    const dagger = act(enc, hit(me, 'o1', 'dagger'), d20s([15], 3)).encounter;
    expect(turnOptions(dagger, me).attacks.find((attack) => attack.extra && attack.weapon === 'psychic-blade')).toMatchObject({ damage: '1d6' });
  });

  it('Soul Blades: Homing Strikes turn a near miss, Psychic Teleportation moves the Rogue', () => {
    const guard = (): Encounter => {
      const enc = pit(me, 9);
      enc.combatants['o1']!.ac = 25;
      return enc;
    };
    const bonus = eventsOf(act(guard(), hit(me, 'o1', 'psychic-blade'), d20s([10], 3)).events, 'attack')[0]!.roll.modifier;
    // Short by 3: the d8 shows 3 and the die is spent.
    const homed = act(guard(), hit(me, 'o1', 'psychic-blade'), d20s([25 - bonus - 3], 3));
    expect(eventsOf(homed.events, 'attack')[0]).toMatchObject({ hit: true, roll: { extra: [{ label: 'Homing Strikes', value: 3 }] } });
    expect([used(homed), dice(homed.encounter)]).toEqual([['soul-blades'], 7]);
    // Short by 4: the die is rolled, falls short and is kept.
    const short = act(guard(), hit(me, 'o1', 'psychic-blade'), d20s([25 - bonus - 4], 3));
    expect([eventsOf(short.events, 'attack')[0]!.hit, dice(short.encounter)]).toEqual([false, 8]);
    // Another weapon gets no help.
    expect(eventsOf(act(guard(), hit(me, 'o1', 'dagger'), d20s([25 - bonus - 3], 3)).events, 'attack')[0]!.hit).toBe(false);

    const enc = pit(me, 9);
    expect(turnOptions(enc, me).features.find((feature) => feature.feature === 'psychic-teleportation')).toEqual({ feature: 'psychic-teleportation', cost: 'bonus', uses: 8, teleport: { feet: 40, sight: true } });
    // Five feet for each face of the d8: 30 feet away is in reach, 50 feet is not.
    const moved = act(enc, use(me, 'psychic-teleportation', { at: { x: 9, y: 6 } }), noDice).encounter;
    expect([moved.combatants[me]!.zone, dice(moved), moved.combatants[me]!.turn.bonusUsed]).toEqual(['far', 7, true]);
    expect(code(() => act(enc, use(me, 'psychic-teleportation', { at: { x: 13, y: 6 } }), noDice))).toBe('out-of-range');
    expect(featuresOf(pit(me, 8), me)).not.toContain('psychic-teleportation');
  });
});
