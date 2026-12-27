import {
  RuleError,
  characterView,
  currentId,
  engagePair,
  fixedRng,
  levelUp,
  levelUpChoices,
  startEncounter,
  turnOptions,
  validateBuild,
  type Character,
  type CombatCommand,
  type Encounter,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { describeCombatEvents } from '../describe.ts';
import { act, arena, choicesAt, content, d20s, eventsOf, foe, hero, melee, monster, pc, TEST_BUILDS, turnOf, ZONES, plain } from './helpers.ts';

const code = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof RuleError) return error.code;
    throw error;
  }
  return 'no error';
};

type Attack = Extract<CombatCommand, { type: 'attack' }>;
const ids = (list: ReadonlyArray<{ id: string }>): string[] => list.map((entry) => entry.id);
const attackBy =
  (actorId: string, weapon: string) =>
  (targetId: string, extra: Partial<Attack> = {}): CombatCommand => ({ type: 'attack', actorId, targetId, weapon, ...extra });
const parts = (step: { events: Parameters<typeof eventsOf>[0] }, n = 0): string[] =>
  eventsOf(step.events, 'damage')[n]!.parts.map((part) => `${part.label} ${part.dice} ${part.type}`);
const club = (targetId: string): CombatCommand => ({ type: 'attack', actorId: 'o1', targetId, weapon: 'Greatclub' });
/** The same character under another id, to stand on the other side. */
const rival = (character: Character): Character => ({ ...character, id: 'rival' });

describe('the four classes at level 12', () => {
  it('builds a Barbarian, a Monk, a Paladin and a Ranger from level 1 to 12', () => {
    for (const id of ['korg', 'suna', 'aldric', 'nira'] as const) expect(validateBuild(TEST_BUILDS[id], content), id).toEqual([]);

    const korg = characterView(hero('korg', 12), content);
    expect(korg.hpMax).toBe(149); // 12 + 11 x 7, CON 18 and Dwarven Toughness: 5 per level
    expect(korg.armorClass).toBe(15); // Unarmored Defense: 10 + DEX 1 + CON 4
    expect(korg.speed).toBe(40); // Fast Movement
    expect(korg.sheet).toMatchObject({ attacksPerAction: 2, rageDamage: 3 });
    expect(korg.resources).toMatchObject({ rage: 5, 'relentless-rage': 5 });
    expect(korg.sheet.features).toEqual(expect.arrayContaining(['brutal-strike', 'retaliation', 'mindless-rage', 'feral-instinct']));

    const suna = characterView(hero('suna', 12), content);
    expect(suna.armorClass).toBe(18); // 10 + DEX 5 + WIS 3
    expect(suna.speed).toBe(55); // Wood Elf 35, Unarmored Movement 20
    expect(suna.sheet.martialArtsDie).toBe(10);
    expect(suna.resources).toMatchObject({ focus: 12, 'uncanny-metabolism': 1, 'wholeness-of-body': 3 });
    expect(suna.attacks.find((attack) => attack.weapon === 'unarmed')).toMatchObject({ attackBonus: 9, damageDice: '1d10', damageModifier: 5 });

    const aldric = characterView(hero('aldric', 12), content);
    expect(aldric.armorClass).toBe(19); // Chain Mail 16, Shield 2, Defense 1
    expect(aldric.slots).toEqual([4, 3, 3]);
    expect(aldric.resources).toMatchObject({ 'lay-on-hands': 60, 'channel-divinity': 3, 'free-cast:divine-smite': 1 });
    // Divine Smite, Find Steed and the Oath of Devotion spells are always prepared, on top of the 10 chosen.
    expect(aldric.sheet.spells.map((spell) => spell.index)).toEqual(expect.arrayContaining(['divine-smite', 'find-steed', 'shield-of-faith', 'aid', 'dispel-magic']));
    expect(aldric.sheet.spells).toHaveLength(18);

    const nira = characterView(hero('nira', 12), content);
    expect(nira.slots).toEqual([4, 3, 3]);
    expect(nira.speed).toBe(40); // Roving
    expect(nira.resources).toMatchObject({ 'free-cast:hunters-mark': 4, tireless: 3 });
    expect(nira.sheet).toMatchObject({ huntersPrey: 'colossus-slayer', defensiveTactics: 'escape-the-horde' });
    expect(nira.sheet.skillExpertise).toEqual(expect.arrayContaining(['stealth', 'perception', 'survival']));
    expect(nira.attacks.find((attack) => attack.weapon === 'longbow')!.attackBonus).toBe(11); // DEX 5, Proficiency 4, Archery 2
  });

  it('asks for the choices each class makes on the way', () => {
    expect(levelUpChoices(hero('korg', 2).build)).toEqual(['subclassId', 'primalSkill']);
    expect(levelUpChoices(hero('korg', 3).build)).toEqual(['feats', 'weaponMasteries']);
    expect(levelUpChoices(hero('suna', 3).build)).toEqual(['feats']);
    expect(levelUpChoices(hero('aldric', 1).build)).toEqual(['fightingStyle', 'preparedSpells']);
    expect(levelUpChoices(hero('nira', 1).build)).toEqual(['expertise', 'fightingStyle', 'preparedSpells']);
    expect(levelUpChoices(hero('nira', 2).build)).toEqual(['subclassId', 'huntersPrey', 'preparedSpells']);
    // The other choices follow the subclass picked: a Gloom Stalker has no Hunter's Prey.
    expect(levelUpChoices({ ...hero('nira', 2).build, subclassId: 'gloom-stalker' })).toEqual(['subclassId', 'preparedSpells']);
    expect(levelUpChoices(hero('nira', 6).build)).toEqual(['defensiveTactics', 'preparedSpells']);
    expect(levelUpChoices(hero('nira', 8).build)).toEqual(['expertise', 'preparedSpells']);
    // A choice made too early, or one left out, is refused.
    const fields = (id: 'korg' | 'nira', level: number, change: object): string[] =>
      validateBuild({ ...hero(id, level).build, ...change }, content).map((issue) => issue.field);
    expect(fields('korg', 2, { primalSkill: 'nature' })).toEqual(['primalSkill']);
    expect(fields('korg', 3, { primalSkill: 'perception' })).toEqual(['primalSkill']); // already proficient
    expect(fields('nira', 3, { huntersPrey: undefined })).toEqual(['huntersPrey']);
    expect(fields('nira', 3, { defensiveTactics: 'escape-the-horde' })).toEqual(['defensiveTactics']);
  });
});

describe('Barbarian', () => {
  const axe = attackBy('korg', 'greataxe');
  const rage: CombatCommand = { type: 'feature', actorId: 'korg', feature: 'rage' };
  const brawl = (level: number): Encounter => arena([pc(hero('korg', level)), monster('ogre', 'o1', 'near')]);

  it('rages: more damage with Strength, half damage from weapons, and it ends without an attack', () => {
    const raged = act(brawl(1), rage);
    expect(raged.encounter.combatants.korg).toMatchObject({ resources: { rage: 1 }, turn: { bonusUsed: true } });
    expect(ids(raged.encounter.combatants.korg!.effects)).toContain('rage');
    // +5 to hit; Greataxe 1d12 + STR 3 + Rage Damage 2.
    const hit = act(raged.encounter, axe('o1'), d20s([15], 6));
    expect(parts(hit)).toEqual(['Greataxe 1d12+5 slashing']);
    expect(eventsOf(hit.events, 'damage')[0]!.amount).toBe(11);
    // The Ogre's Greatclub: 2d8 + 4 Bludgeoning, halved.
    const blow = act(turnOf(hit.encounter, 'o1'), club('korg'), d20s([15], 8));
    expect(eventsOf(blow.events, 'damage')[0]).toMatchObject({ rolled: 20, amount: 10, adjustments: ['resistance'] });

    // Round 2 without an attack or a Bonus Action spent on it: the Rage ends with the turn.
    const second = turnOf(blow.encounter, 'korg');
    expect(ids(second.combatants.korg!.effects)).toContain('rage');
    const idle = turnOf(act(second, { type: 'end_turn', actorId: 'korg' }).encounter, 'korg');
    expect(ids(idle.combatants.korg!.effects)).not.toContain('rage');
    // An attack roll against an enemy keeps it going for another round, and so does the Bonus Action.
    const kept = turnOf(act(second, axe('o1'), d20s([2])).encounter, 'o1');
    expect(ids(kept.combatants.korg!.effects)).toContain('rage');
    const extended = act(second, rage);
    expect(extended.encounter.combatants.korg!.resources).toMatchObject({ rage: 1 });
    expect(ids(turnOf(extended.encounter, 'o1').combatants.korg!.effects)).toContain('rage');
  });

  it('keeps raging round after round on attack rolls alone, even when every one of them misses', () => {
    let enc = act(act(brawl(1), rage).encounter, axe('o1'), d20s([1])).encounter;
    for (let round = 0; round < 4; round += 1) {
      enc = turnOf(enc, 'o1');
      expect(ids(enc.combatants.korg!.effects)).toContain('rage');
      const missed = act(turnOf(enc, 'korg'), axe('o1'), d20s([1]));
      expect(eventsOf(missed.events, 'attack')[0]!.hit).toBe(false);
      enc = missed.encounter;
    }
    expect(enc.combatants.korg!.resources).toMatchObject({ rage: 1 });
  });

  it('tells a Rage that begins from one that is kept going', () => {
    const begun = act(brawl(1), rage);
    expect(describeCombatEvents(begun.events, begun.encounter)[0]).toBe('Korg Rage kullanıyor.');
    const kept = act(turnOf(turnOf(begun.encounter, 'o1'), 'korg'), rage);
    expect(describeCombatEvents(kept.events, kept.encounter)).toEqual(["Korg Bonus Aksiyonuyla Rage'i sürdürüyor."]);
    expect(describeCombatEvents(kept.events, kept.encounter, 'en')).toEqual(['Korg keeps the Rage going with a Bonus Action.']);
  });

  it('attacks recklessly: Advantage for the Barbarian, and for everyone attacking it', () => {
    const enc = brawl(5);
    expect(turnOptions(enc, 'korg').attacks.find((attack) => attack.weapon === 'greataxe')).toMatchObject({ reckless: true });
    const first = act(enc, axe('o1', { reckless: true }), d20s([4, 15]));
    expect(eventsOf(first.events, 'attack')[0]!.roll).toMatchObject({ mode: 'advantage', natural: 15 });
    // The second attack of the turn is reckless too; it is no longer a choice.
    expect(turnOptions(first.encounter, 'korg').attacks.find((attack) => attack.weapon === 'greataxe')!.reckless).toBeUndefined();
    const second = act(first.encounter, axe('o1'), d20s([4, 15]));
    expect(eventsOf(second.events, 'attack')[0]!.roll.mode).toBe('advantage');
    const back = act(turnOf(second.encounter, 'o1'), club('korg'), d20s([3, 15]));
    expect(eventsOf(back.events, 'attack')[0]!.roll.mode).toBe('advantage');
    // It lasts until the start of the Barbarian's next turn.
    expect(ids(turnOf(back.encounter, 'korg').combatants.korg!.effects)).not.toContain('reckless');

    const plain = act(enc, axe('o1'), d20s([15]));
    expect(code(() => act(plain.encounter, axe('o1', { reckless: true }), d20s([15])))).toBe('not-first-attack');
    expect(code(() => act(arena([pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]), { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'greatsword', reckless: true }, d20s([15])))).toBe('no-feature');
  });

  it('has Advantage on Dexterity saving throws from level 2 (Danger Sense)', () => {
    const burn = (level: number) =>
      act(arena([foe(hero('tavi', 2), 'near'), pc(hero('korg', level))]), { type: 'cast', actorId: 'tavi', spell: 'burning-hands', targets: ['korg'] }, d20s([5, 16], 3));
    expect(eventsOf(burn(1).events, 'save')[0]!.roll).toMatchObject({ mode: 'normal', natural: 5 });
    expect(eventsOf(burn(2).events, 'save')[0]!.roll).toMatchObject({ mode: 'advantage', natural: 16 });
  });

  it('rolls Initiative with Advantage and leaps forward as it rages at level 7', () => {
    // d20s in order: Korg 3 and 18, the Ogre 10. Korg has DEX +1.
    const start = startEncounter({ zones: ZONES, combatants: [pc(hero('korg', 7)), monster('ogre', 'o1', 'near')], board: plain() }, fixedRng([3, 18, 10]));
    expect(eventsOf(start.events, 'combat_start')[0]!.order[0]).toMatchObject({ id: 'korg', natural: 18, initiative: 19 });
    expect(start.encounter.combatants.korg!.turn.movement).toBe(40);
    // Instinctive Pounce: half the Speed on top.
    expect(act(start.encounter, rage).encounter.combatants.korg!.turn.movement).toBe(60);
  });

  it('adds Frenzy dice to the first reckless hit of a raging Berserker', () => {
    const raged = act(brawl(5), rage).encounter;
    // STR 19: Greataxe 1d12 + 4 + Rage Damage 2. Frenzy is Rage Damage d6s.
    const first = act(raged, axe('o1', { reckless: true }), d20s([10, 12], 4));
    expect(parts(first)).toEqual(['Greataxe 1d12+6 slashing', 'Frenzy 2d6 slashing']);
    const second = act(first.encounter, axe('o1'), d20s([10, 12], 4));
    expect(parts(second)).toEqual(['Greataxe 1d12+6 slashing']);
    // Without Reckless Attack there is no Frenzy.
    expect(parts(act(raged, axe('o1'), d20s([12], 4)))).toEqual(['Greataxe 1d12+6 slashing']);
  });

  it('cannot be Frightened while raging from level 6 (Mindless Rage)', () => {
    const paladin = rival(hero('aldric', 9));
    const enc = arena([pc(hero('korg', 6)), foe(paladin, 'near')]);
    enc.combatants.korg!.conditions.push({ id: 'frightened', source: 'test' });
    const raged = act(enc, rage);
    expect(ids(raged.encounter.combatants.korg!.conditions)).not.toContain('frightened');
    // Abjure Foes: Korg fails the Wisdom save and still is not Frightened.
    const abjure = act(turnOf(raged.encounter, 'rival'), { type: 'feature', actorId: 'rival', feature: 'abjure-foes', targets: ['korg'] }, d20s([2]));
    expect(eventsOf(abjure.events, 'save')[0]).toMatchObject({ combatantId: 'korg', success: false });
    expect(ids(abjure.encounter.combatants.korg!.conditions)).not.toContain('frightened');
    expect(ids(abjure.encounter.combatants.korg!.effects)).not.toContain('abjured');
  });

  it('gives up Advantage for a Brutal Strike at level 9', () => {
    const enc = brawl(9);
    expect(turnOptions(enc, 'korg').attacks.find((attack) => attack.weapon === 'greataxe')).toMatchObject({
      reckless: true,
      brutal: ['forceful', 'hamstring'],
      brutalTargets: ['o1'],
    });
    expect(code(() => act(enc, axe('o1', { brutal: 'hamstring' }), d20s([12])))).toBe('not-reckless');
    // One d20: the Advantage of Reckless Attack is what pays for the strike. STR 20: 1d12 + 5.
    const blow = act(enc, axe('o1', { reckless: true, brutal: 'hamstring' }), d20s([12], 5));
    expect(eventsOf(blow.events, 'attack')[0]!.roll).toMatchObject({ mode: 'normal', natural: 12 });
    expect(parts(blow)).toEqual(['Greataxe 1d12+5 slashing', 'Brutal Strike 1d10 slashing']);
    expect(ids(blow.encounter.combatants.o1!.effects)).toContain('hamstrung');
    expect(code(() => act(blow.encounter, axe('o1', { brutal: 'forceful' }), d20s([12])))).toBe('once-per-turn');
    expect(turnOptions(blow.encounter, 'korg').attacks.find((attack) => attack.weapon === 'greataxe')!.brutal).toBeUndefined();
    // The other attack of the turn keeps its Advantage.
    expect(eventsOf(act(blow.encounter, axe('o1'), d20s([3, 12])).events, 'attack')[0]!.roll.mode).toBe('advantage');

    // Forceful Blow pushes the target away and lets the Barbarian follow without Opportunity Attacks.
    const shove = act(enc, axe('o1', { reckless: true, brutal: 'forceful' }), d20s([12], 5));
    expect(melee(shove.encounter, 'korg')).toEqual([]);
    expect(shove.encounter.combatants.korg).toMatchObject({ turn: { movement: 40 - 5 + 20 } });
    expect(ids(shove.encounter.combatants.korg!.effects)).toContain('disengage');
    // A Prone attacker has Disadvantage, which rules a Brutal Strike out.
    const prone = brawl(9);
    prone.combatants.korg!.conditions.push({ id: 'prone', source: 'test' });
    engagePair(prone, prone.combatants.korg!, prone.combatants.o1!);
    expect(turnOptions(prone, 'korg').attacks.find((attack) => attack.weapon === 'greataxe')!.brutalTargets).toEqual([]);
    expect(code(() => act(prone, axe('o1', { reckless: true, brutal: 'hamstring' }), d20s([12, 12])))).toBe('disadvantage');
  });

  it('strikes back at a creature that hurts it at level 10 (Retaliation)', () => {
    const struck = (settings: { autoRetaliation?: boolean }) => {
      const korg = hero('korg', 10);
      korg.settings = { ...korg.settings, ...settings };
      const enc = turnOf(arena([pc(korg), monster('ogre', 'o1', 'near')]), 'o1');
      return act(enc, club('korg'), d20s([15, 12], 4));
    };
    const answered = struck({});
    expect(eventsOf(answered.events, 'feature').map((event) => event.feature)).toEqual(['retaliation']);
    expect(eventsOf(answered.events, 'attack').map((event) => event.attackerId)).toEqual(['o1', 'korg']);
    expect(answered.encounter.combatants.korg!.reactionUsed).toBe(true);
    expect(eventsOf(struck({ autoRetaliation: false }).events, 'attack')).toHaveLength(1);
  });

  it('stays on its feet through a killing blow at level 11 (Relentless Rage)', () => {
    const felled = (usesLeft: number) => {
      const korg = hero('korg', 11);
      korg.settings = { ...korg.settings, autoRetaliation: false };
      const enc = act(arena([pc(korg), monster('ogre', 'o1', 'near')]), rage).encounter;
      enc.combatants.korg!.hp = 5;
      enc.combatants.korg!.resources!['relentless-rage'] = usesLeft;
      // The Ogre hits for 20, halved to 10. CON save +7: a 5 makes 12.
      return act(turnOf(enc, 'o1'), club('korg'), d20s([15, 5], 8));
    };
    const first = felled(5);
    expect(eventsOf(first.events, 'save')[0]).toMatchObject({ ability: 'con', dc: 10, success: true });
    expect(first.encounter.combatants.korg).toMatchObject({ hp: 22, resources: { 'relentless-rage': 4 } }); // twice the Barbarian level
    // The DC goes up by 5 each time until a rest.
    const second = felled(4);
    expect(eventsOf(second.events, 'save')[0]).toMatchObject({ dc: 15, success: false });
    expect(second.encounter.combatants.korg!.hp).toBe(0);
    expect(ids(second.encounter.combatants.korg!.conditions)).toContain('unconscious');
    expect(ids(second.encounter.combatants.korg!.effects)).not.toContain('rage');
  });
});

describe('Monk', () => {
  const fist = attackBy('suna', 'unarmed');
  const spar = (level: number): Encounter => arena([pc(hero('suna', level)), monster('ogre', 'o1', 'near')]);

  it('fights unarmed with Dexterity and strikes again as a Bonus Action (Martial Arts)', () => {
    const enc = spar(1);
    expect(characterView(hero('suna', 1), content)).toMatchObject({ armorClass: 15 }); // 10 + DEX 3 + WIS 2
    // +5 to hit, 1d6 + 3 Bludgeoning.
    const first = act(enc, fist('o1'), d20s([10], 4));
    expect(parts(first)).toEqual(['Unarmed Strike 1d6+3 bludgeoning']);
    const bonus = turnOptions(first.encounter, 'suna').attacks.find((attack) => attack.bonus);
    expect(bonus).toMatchObject({ weapon: 'unarmed', bonus: true });
    expect(bonus!.flurry).toBeUndefined(); // no Focus Points at level 1
    const second = act(first.encounter, fist('o1', { bonus: true }), d20s([10], 4));
    expect(second.encounter.combatants.suna!.turn).toMatchObject({ bonusUsed: true, actions: 0 });
    expect(code(() => act(second.encounter, fist('o1', { bonus: true }), d20s([10])))).toBe('no-bonus-action');
    expect(code(() => act(enc, { type: 'attack', actorId: 'suna', targetId: 'o1', weapon: 'dagger', bonus: true }, d20s([10])))).toBe('no-feature');
    // Armor takes Martial Arts away.
    const armored = spar(1);
    armored.combatants.suna!.armored = true;
    expect(code(() => act(armored, fist('o1', { bonus: true }), d20s([10])))).toBe('no-feature');
  });

  it('spends Focus Points on Flurry of Blows, Patient Defense and Step of the Wind', () => {
    const enc = spar(2);
    const flurry = act(enc, fist('o1', { bonus: true, flurry: true }), d20s([10], 4));
    expect(flurry.encounter.combatants.suna).toMatchObject({ resources: { focus: 1 }, turn: { bonusUsed: true, flurryLeft: 1 } });
    // The second strike of the flurry needs no Bonus Action of its own.
    const again = act(flurry.encounter, fist('o1', { bonus: true }), d20s([10], 4));
    expect(again.encounter.combatants.suna!.turn.flurryLeft).toBe(0);
    expect(code(() => act(again.encounter, fist('o1', { bonus: true }), d20s([10])))).toBe('no-bonus-action');
    expect(again.encounter.combatants.suna!.turn.actions).toBe(1); // the Attack action is still there

    const guard = act(enc, { type: 'feature', actorId: 'suna', feature: 'patient-defense' });
    expect(guard.encounter.combatants.suna!.resources).toMatchObject({ focus: 1 });
    expect(ids(guard.encounter.combatants.suna!.effects)).toEqual(expect.arrayContaining(['dodge', 'disengage']));
    // Disengage and Dash as a Bonus Action cost nothing.
    const free = act(enc, { type: 'action', actorId: 'suna', action: 'disengage', bonus: true });
    expect(free.encounter.combatants.suna).toMatchObject({ resources: { focus: 2 }, turn: { bonusUsed: true } });
    // Speed 45: Wood Elf 35 and Unarmored Movement 10.
    const wind = act(enc, { type: 'feature', actorId: 'suna', feature: 'step-of-the-wind' });
    expect(wind.encounter.combatants.suna!.turn.movement).toBe(90);
    expect(ids(wind.encounter.combatants.suna!.effects)).toContain('disengage');
    expect(turnOptions(enc, 'suna').features.map((feature) => feature.feature)).toEqual(expect.arrayContaining(['patient-defense', 'step-of-the-wind']));
  });

  it('gets its Focus Points back when Initiative is rolled, once per Long Rest (Uncanny Metabolism)', () => {
    const suna = hero('suna', 2);
    suna.resourcesUsed.focus = 2;
    suna.hp = 5;
    // Initiative 20 and 1, then the Martial Arts die: 4 + Monk level 2.
    const start = startEncounter({ zones: ZONES, combatants: [pc(suna), monster('ogre', 'o1', 'near')], board: plain() }, fixedRng([20, 1, 4]));
    expect(start.encounter.combatants.suna).toMatchObject({ hp: 11, resources: { focus: 2, 'uncanny-metabolism': 0 } });
    const fresh = startEncounter({ zones: ZONES, combatants: [pc(hero('suna', 2)), monster('ogre', 'o1', 'near')], board: plain() }, fixedRng([20, 1]));
    expect(fresh.encounter.combatants.suna!.resources).toMatchObject({ focus: 2, 'uncanny-metabolism': 1 });
  });

  it('deflects a hit and sends it back (Deflect Attacks)', () => {
    const struck = (settings: { autoDeflectAttacks?: boolean }) => {
      const suna = hero('suna', 3);
      suna.settings = { ...suna.settings, ...settings };
      const enc = turnOf(arena([pc(suna), monster('goblin-warrior', 'g1', 'near')]), 'g1');
      // Scimitar 1d6 + 2: 6. Deflect: d10 3 + DEX 3 + level 3 takes 9 off. The Goblin fails DEX save DC 12 and takes 2d6 + 3.
      return act(enc, { type: 'attack', actorId: 'g1', targetId: 'suna', weapon: 'Scimitar' }, fixedRng([15, 4, 3, 2, 3, 4]));
    };
    const deflected = struck({});
    // The blow sent back lands before the one that was deflected is settled.
    const [returned, taken] = eventsOf(deflected.events, 'damage');
    expect(taken).toMatchObject({ targetId: 'suna', rolled: 6, amount: 0, adjustments: ['reduced'] });
    expect(eventsOf(deflected.events, 'save')[0]).toMatchObject({ combatantId: 'g1', ability: 'dex', dc: 12, success: false });
    expect(returned).toMatchObject({ targetId: 'g1', amount: 10, source: 'Deflect Attacks' });
    expect(returned!.parts[0]).toMatchObject({ dice: '2d6+3', type: 'slashing' });
    expect(deflected.encounter.combatants.suna).toMatchObject({ reactionUsed: true, resources: { focus: 2 } });
    expect(deflected.encounter.combatants.g1!.dead).toBe(true);

    const taken2 = act(turnOf(arena([pc({ ...hero('suna', 3), settings: { ...hero('suna', 3).settings, autoDeflectAttacks: false } }), monster('goblin-warrior', 'g1', 'near')]), 'g1'), { type: 'attack', actorId: 'g1', targetId: 'suna', weapon: 'Scimitar' }, fixedRng([15, 4]));
    expect(eventsOf(taken2.events, 'damage')[0]).toMatchObject({ amount: 6, adjustments: [] });
  });

  it('stuns with a Stunning Strike at level 5, or staggers a creature that saves', () => {
    const enc = spar(5);
    expect(turnOptions(enc, 'suna').attacks.find((attack) => attack.weapon === 'unarmed' && !attack.bonus)).toMatchObject({ stunning: true });
    // DC 8 + WIS 2 + Proficiency 3. The Ogre has CON +3.
    const stunned = act(enc, fist('o1', { stunning: true }), d20s([10, 3], 4));
    expect(eventsOf(stunned.events, 'save')[0]).toMatchObject({ ability: 'con', dc: 13, success: false });
    expect(ids(stunned.encounter.combatants.o1!.conditions)).toContain('stunned');
    expect(stunned.encounter.combatants.suna!.resources).toMatchObject({ focus: 4 });
    expect(code(() => act(stunned.encounter, fist('o1', { stunning: true }), d20s([10, 3])))).toBe('once-per-turn');
    // Stunned until the start of the Monk's next turn: the Ogre loses its turn in between.
    const after = act(stunned.encounter, { type: 'end_turn', actorId: 'suna' });
    expect(eventsOf(after.events, 'turn_start').map((event) => event.combatantId)).toEqual(['o1', 'suna']);
    expect(ids(after.encounter.combatants.o1!.conditions)).not.toContain('stunned');

    // A miss costs nothing.
    expect(act(enc, fist('o1', { stunning: true }), d20s([2])).encounter.combatants.suna!.resources).toMatchObject({ focus: 5 });
    // On a successful save the next attack against the creature has Advantage and its Speed is halved.
    const staggered = act(enc, fist('o1', { stunning: true }), d20s([10, 15], 4));
    expect(ids(staggered.encounter.combatants.o1!.effects)).toContain('staggered');
    const next = act(staggered.encounter, fist('o1'), d20s([3, 10], 4));
    expect(eventsOf(next.events, 'attack')[0]!.roll.mode).toBe('advantage');
    expect(eventsOf(act(next.encounter, fist('o1', { bonus: true }), d20s([10], 4)).events, 'attack')[0]!.roll.mode).toBe('normal');
    expect(turnOptions(turnOf(staggered.encounter, 'o1'), 'o1').movement).toBe(20);
  });

  it('heals itself and strikes with Force from level 6', () => {
    const enc = spar(6);
    enc.combatants.suna!.hp = 10;
    // Wholeness of Body: Martial Arts die 5 + WIS 2.
    const healed = act(enc, { type: 'feature', actorId: 'suna', feature: 'wholeness-of-body' }, d20s([], 5));
    expect(healed.encounter.combatants.suna).toMatchObject({ hp: 17, resources: { 'wholeness-of-body': 1 }, turn: { bonusUsed: true } });
    // Empowered Strikes: Force when the target shrugs off Bludgeoning.
    expect(parts(act(enc, fist('o1'), d20s([10], 4)))).toEqual(['Unarmed Strike 1d8+4 bludgeoning']);
    enc.combatants.o1!.resistances = ['bludgeoning'];
    const force = act(enc, fist('o1'), d20s([10], 4));
    expect(parts(force)).toEqual(['Unarmed Strike 1d8+4 force']);
    expect(eventsOf(force.events, 'damage')[0]).toMatchObject({ amount: 8, adjustments: [] });
  });

  it('strikes three times in a flurry and shakes off conditions at level 10', () => {
    const enc = spar(10);
    const flurry = act(enc, fist('o1', { bonus: true, flurry: true }), d20s([10], 4));
    expect(flurry.encounter.combatants.suna!.turn.flurryLeft).toBe(2);
    // Heightened Focus: Patient Defense also gives two rolls of the Martial Arts die in Temporary Hit Points.
    const guard = act(enc, { type: 'feature', actorId: 'suna', feature: 'patient-defense' }, d20s([], 5));
    expect(guard.encounter.combatants.suna!.tempHp).toBe(10);
    // Self-Restoration: one of Charmed, Frightened and Poisoned goes at the end of each turn.
    enc.combatants.suna!.conditions.push({ id: 'poisoned', source: 'test' }, { id: 'frightened', source: 'test' });
    const rested = act(enc, { type: 'end_turn', actorId: 'suna' });
    expect(rested.encounter.combatants.suna!.conditions).toHaveLength(1);
  });

  it('topples, pushes or addles with the Open Hand Technique', () => {
    const enc = spar(3);
    const flurry = (technique: 'addle' | 'push' | 'topple', save: number) =>
      act(enc, fist('o1', { bonus: true, flurry: true, technique }), d20s([10, save], 4));
    expect(turnOptions(enc, 'suna').attacks.find((attack) => attack.bonus)).toMatchObject({ flurry: true, techniques: ['addle', 'push', 'topple'] });
    // DC 12. The Ogre has DEX -1 and STR +4.
    const toppled = flurry('topple', 5);
    expect(eventsOf(toppled.events, 'save')[0]).toMatchObject({ ability: 'dex', dc: 12, success: false });
    expect(ids(toppled.encounter.combatants.o1!.conditions)).toContain('prone');
    const pushed = flurry('push', 5);
    expect(eventsOf(pushed.events, 'save')[0]).toMatchObject({ ability: 'str', success: false });
    expect(melee(pushed.encounter, 'suna')).toEqual([]);
    expect(melee(flurry('push', 15).encounter, 'suna')).toEqual(['o1']);
    const addled = act(enc, fist('o1', { bonus: true, flurry: true, technique: 'addle' }), d20s([10], 4));
    expect(ids(addled.encounter.combatants.o1!.effects)).toContain('no-opportunity');
    // Only a Flurry of Blows strike carries a technique.
    expect(code(() => act(enc, fist('o1', { technique: 'topple' }), d20s([10, 5])))).toBe('not-flurry');
    expect(code(() => act(enc, fist('o1', { bonus: true, technique: 'topple' }), d20s([10, 5])))).toBe('not-flurry');
    expect(code(() => act(spar(2), fist('o1', { bonus: true, flurry: true, technique: 'topple' }), d20s([10, 5])))).toBe('no-feature');
  });

  it('dashes along with any other Bonus Action at level 11 (Fleet Step)', () => {
    const enc = spar(11);
    expect(enc.combatants.suna!.turn.movement).toBe(55);
    // 5 feet to close in, then a Dash worth of movement with the Bonus Action strike.
    const strike = act(enc, fist('o1', { bonus: true }), d20s([10], 4));
    expect(strike.encounter.combatants.suna!.turn.movement).toBe(55 - 5 + 55);
    // Step of the Wind is its own Dash, not two.
    expect(act(enc, { type: 'feature', actorId: 'suna', feature: 'step-of-the-wind' }).encounter.combatants.suna!.turn.movement).toBe(110);
  });
});

describe('Paladin', () => {
  const sword = attackBy('aldric', 'longsword');
  const duel = (level: number, foes = [monster('ogre', 'o1', 'near')]): Encounter => arena([pc(hero('aldric', level)), ...foes]);

  it('heals from the Lay on Hands pool and cures poison with it', () => {
    const enc = arena([pc(hero('aldric', 2)), pc(hero('lira', 1)), monster('ogre', 'o1', 'far')]);
    enc.combatants.lira!.hp = 3;
    expect(turnOptions(enc, 'aldric').features.find((feature) => feature.feature === 'lay-on-hands')).toMatchObject({ cost: 'bonus', uses: 10, targets: ['lira'], choices: ['heal'] });
    const some = act(enc, { type: 'feature', actorId: 'aldric', feature: 'lay-on-hands', targets: ['lira'], amounts: [4] });
    expect(some.encounter.combatants.lira!.hp).toBe(7);
    expect(some.encounter.combatants.aldric).toMatchObject({ resources: { 'lay-on-hands': 6 }, turn: { bonusUsed: true, actions: 1 } });
    // Without an amount it gives what is missing, as far as the pool goes: Lira is 9 short of her 12 Hit Points.
    const all = act(enc, { type: 'feature', actorId: 'aldric', feature: 'lay-on-hands', targets: ['lira'] });
    expect(all.encounter.combatants.lira!.hp).toBe(12);
    expect(all.encounter.combatants.aldric!.resources).toMatchObject({ 'lay-on-hands': 1 });
    expect(code(() => act(enc, { type: 'feature', actorId: 'aldric', feature: 'lay-on-hands', targets: ['lira'], amounts: [11] }))).toBe('invalid-amounts');

    enc.combatants.lira!.conditions.push({ id: 'poisoned', source: 'test' });
    const cured = act(enc, { type: 'feature', actorId: 'aldric', feature: 'lay-on-hands', targets: ['lira'], choice: 'poison' });
    expect(ids(cured.encounter.combatants.lira!.conditions)).not.toContain('poisoned');
    expect(cured.encounter.combatants.aldric!.resources).toMatchObject({ 'lay-on-hands': 5 });
  });

  it('casts Divine Smite on a hit, once without a slot', () => {
    const enc = duel(2);
    const option = turnOptions(enc, 'aldric').attacks.find((attack) => attack.weapon === 'longsword')!;
    expect(option.onHit).toMatchObject([
      { spell: 'searing-smite', name: 'Searing Smite', level: 1, slotLevels: [1], free: false, melee: true },
      { spell: 'divine-smite', name: 'Divine Smite', level: 1, slotLevels: [1], free: true, melee: true },
    ]);
    // Longsword 1d8 + 3 and 2d8 Radiant, with the Bonus Action and the casting of Paladin's Smite.
    const smite = act(enc, sword('o1', { onHit: { spell: 'divine-smite', free: true } }), d20s([15], 4));
    expect(parts(smite)).toEqual(['Longsword 1d8+3 slashing', 'Divine Smite 2d8 radiant']);
    expect(eventsOf(smite.events, 'spell')[0]).toMatchObject({ spell: 'divine-smite', slotLevel: 0, targets: ['o1'] });
    expect(smite.encounter.combatants.aldric).toMatchObject({ slots: [2], resources: { 'free-cast:divine-smite': 0 }, turn: { bonusUsed: true } });
    // A miss spends nothing.
    const miss = act(enc, sword('o1', { onHit: { spell: 'divine-smite' } }), d20s([2], 4));
    expect(miss.encounter.combatants.aldric).toMatchObject({ slots: [2], turn: { bonusUsed: false } });
    // With a slot; one more d8 against an Undead.
    const undead = act(duel(2, [monster('zombie', 'z1', 'near')]), sword('z1', { onHit: { spell: 'divine-smite' } }), d20s([15], 4));
    expect(parts(undead)).toEqual(['Longsword 1d8+3 slashing', 'Divine Smite 3d8 radiant']);
    expect(undead.encounter.combatants.aldric!.slots).toEqual([1]);

    expect(code(() => act(smite.encounter, { type: 'cast', actorId: 'aldric', spell: 'divine-smite', targets: ['o1'] }))).toBe('on-hit');
    expect(code(() => act(enc, { type: 'attack', actorId: 'aldric', targetId: 'o1', weapon: 'javelin', thrown: true, onHit: { spell: 'divine-smite' } }, d20s([15])))).toBe('wrong-attack');
    expect(code(() => act(enc, sword('o1', { onHit: { spell: 'bless' } }), d20s([15])))).toBe('unknown-spell');
    // At level 5 the second attack cannot smite again: the Bonus Action is gone. A level 2 slot adds a d8.
    const veteran = act(duel(5), sword('o1', { onHit: { spell: 'divine-smite', slotLevel: 2 } }), d20s([15], 4));
    expect(parts(veteran)[1]).toBe('Divine Smite 3d8 radiant');
    expect(veteran.encounter.combatants.aldric!.slots).toEqual([4, 1]);
    expect(code(() => act(veteran.encounter, sword('o1', { onHit: { spell: 'divine-smite', free: true } }), d20s([15])))).toBe('no-bonus-action');
    expect(turnOptions(veteran.encounter, 'aldric').attacks.find((attack) => attack.weapon === 'longsword')!.onHit).toBeUndefined();
  });

  it('sets a creature on fire with Searing Smite', () => {
    const hit = act(duel(2), sword('o1', { onHit: { spell: 'searing-smite' } }), d20s([15], 4));
    expect(parts(hit)).toEqual(['Longsword 1d8+3 slashing', 'Searing Smite 1d6 fire']);
    expect(hit.encounter.combatants.aldric!.slots).toEqual([1]);
    expect(ids(hit.encounter.combatants.o1!.effects)).toContain('searing-smite');
    // It burns again at the start of the Ogre's turn.
    const burn = act(hit.encounter, { type: 'end_turn', actorId: 'aldric' }, d20s([5], 4));
    expect(eventsOf(burn.events, 'damage')[0]).toMatchObject({ targetId: 'o1', source: 'Searing Smite', amount: 4 });
  });

  it('blesses its weapon with Channel Divinity (Sacred Weapon) and senses the unholy', () => {
    const enc = duel(3, [monster('ogre', 'o1', 'near'), monster('zombie', 'z1', 'far')]);
    expect(turnOptions(enc, 'aldric').features.find((feature) => feature.feature === 'sacred-weapon')).toMatchObject({ cost: 'free', uses: 2 });
    const blessed = act(enc, { type: 'feature', actorId: 'aldric', feature: 'sacred-weapon' });
    expect(blessed.encounter.combatants.aldric).toMatchObject({ resources: { 'channel-divinity': 1 }, turn: { actions: 1, bonusUsed: false } });
    // CHA +2 on the attack roll: +7 instead of +5.
    const hit = act(blessed.encounter, sword('o1'), d20s([10], 4));
    expect(eventsOf(hit.events, 'attack')[0]!.roll).toMatchObject({ modifier: 7, total: 17 });
    expect(parts(hit)).toEqual(['Longsword 1d8+3 slashing']);
    // Radiant when that hurts more.
    blessed.encounter.combatants.o1!.resistances = ['slashing'];
    expect(parts(act(blessed.encounter, sword('o1'), d20s([10], 4)))).toEqual(['Longsword 1d8+3 radiant']);
    expect(code(() => act(blessed.encounter, { type: 'feature', actorId: 'aldric', feature: 'sacred-weapon' }))).toBe('already-active');

    const sense = act(enc, { type: 'feature', actorId: 'aldric', feature: 'divine-sense' });
    expect(eventsOf(sense.events, 'feature')[0]).toMatchObject({ feature: 'divine-sense', targets: ['z1'] });
    expect(sense.encounter.combatants.aldric).toMatchObject({ resources: { 'channel-divinity': 1 }, turn: { bonusUsed: true } });
  });

  it('casts its own spells: Heroism, Divine Favor and Magic Weapon', () => {
    const brave = act(duel(3), { type: 'cast', actorId: 'aldric', spell: 'heroism', targets: ['aldric'] });
    expect(brave.encounter.combatants.aldric).toMatchObject({ concentration: 'heroism', slots: [2] });
    // CHA modifier in Temporary Hit Points at the start of each turn.
    expect(turnOf(turnOf(brave.encounter, 'o1'), 'aldric').combatants.aldric!.tempHp).toBe(2);

    const favored = act(duel(4), { type: 'cast', actorId: 'aldric', spell: 'divine-favor' });
    expect(favored.encounter.combatants.aldric!.turn).toMatchObject({ bonusUsed: true, actions: 1 });
    expect(parts(act(favored.encounter, sword('o1'), d20s([15], 3)))).toEqual(['Longsword 1d8+4 slashing', 'Divine Favor 1d4 radiant']);

    // Magic Weapon: +1 to hit and to damage. STR 19 at level 7.
    const enchanted = act(duel(7), { type: 'cast', actorId: 'aldric', spell: 'magic-weapon', targets: ['aldric'] });
    const hit = act(enchanted.encounter, sword('o1'), d20s([10], 4));
    expect(eventsOf(hit.events, 'attack')[0]!.roll.modifier).toBe(3 + 4 + 1);
    expect(parts(hit)).toEqual(['Longsword 1d8+5 slashing']);
  });

  it('adds its Charisma modifier to the saving throws of allies beside it from level 6 (Aura of Protection)', () => {
    const held = (zone: string) => {
      const enc = arena([foe(hero('maren', 3)), pc(hero('lira', 1)), pc(hero('aldric', 6), zone)]);
      // Hold Person, DC 13. Lira has WIS +1 and rolls a 10.
      return act(enc, { type: 'cast', actorId: 'maren', spell: 'hold-person', targets: ['lira'] }, d20s([10]));
    };
    const beside = eventsOf(held('near').events, 'save')[0]!;
    expect(beside).toMatchObject({ success: true });
    expect(beside.roll!.extra).toEqual([{ label: 'Aura of Protection', value: 2 }]);
    expect(eventsOf(held('far').events, 'save')[0]).toMatchObject({ success: false });
  });

  it('frightens foes with Abjure Foes at level 9, leaving them one thing to do per turn', () => {
    const enc = duel(9, [monster('ogre', 'o1', 'near'), monster('goblin-warrior', 'g1', 'far'), monster('goblin-warrior', 'g2', 'far')]);
    expect(turnOptions(enc, 'aldric').features.find((feature) => feature.feature === 'abjure-foes')).toMatchObject({ cost: 'action', targets: ['o1', 'g1', 'g2'], maxTargets: 2 });
    expect(code(() => act(enc, { type: 'feature', actorId: 'aldric', feature: 'abjure-foes', targets: ['o1', 'g1', 'g2'] }, d20s([5, 5, 5])))).toBe('too-many-targets');
    // Aldric walks up to the Ogre first: once it is Frightened of him, it will not close the distance itself.
    const close = act(enc, { type: 'move', actorId: 'aldric', toward: 'o1' }).encounter;
    // Spell save DC 8 + CHA 2 + Proficiency 4. The Ogre fails; the Goblin rolls a 20.
    const abjured = act(close, { type: 'feature', actorId: 'aldric', feature: 'abjure-foes', targets: ['o1', 'g1'] }, d20s([5, 20]));
    expect(eventsOf(abjured.events, 'save').map((event) => [event.combatantId, event.dc, event.success])).toEqual([['o1', 14, false], ['g1', 14, true]]);
    expect(ids(abjured.encounter.combatants.o1!.conditions)).toContain('frightened');
    expect(ids(abjured.encounter.combatants.o1!.effects)).toContain('abjured');
    expect(abjured.encounter.combatants.g1!.conditions).toEqual([]);
    expect(abjured.encounter.combatants.aldric).toMatchObject({ resources: { 'channel-divinity': 1 }, turn: { actions: 0 } });

    // On its turn the Ogre attacks, with Disadvantage for being Frightened, and then cannot move as well.
    const ogreTurn = turnOf(abjured.encounter, 'o1');
    const swing = act(ogreTurn, club('aldric'), d20s([3, 4]));
    expect(eventsOf(swing.events, 'attack')[0]!.roll.mode).toBe('disadvantage');
    expect(code(() => act(swing.encounter, { type: 'move', actorId: 'o1', to: { x: 9, y: 6 } }))).toBe('abjured');
    // Damage ends it.
    const struck = act(turnOf(swing.encounter, 'aldric'), sword('o1'), d20s([15], 4));
    expect(struck.encounter.combatants.o1!.conditions).toEqual([]);
    expect(ids(struck.encounter.combatants.o1!.effects)).not.toContain('abjured');
  });

  it('keeps itself and allies beside it from being Frightened at level 10 (Aura of Courage)', () => {
    const scared = (zone: string) => {
      const enc = arena([foe(rival(hero('aldric', 9)), 'near'), pc(hero('aldric', 10)), pc(hero('lira', 1), zone)]);
      return act(enc, { type: 'feature', actorId: 'rival', feature: 'abjure-foes', targets: ['aldric', 'lira'] }, d20s([2, 2])).encounter;
    };
    expect(scared('near').combatants.aldric!.conditions).toEqual([]);
    expect(scared('near').combatants.lira!.conditions).toEqual([]);
    expect(ids(scared('far').combatants.lira!.conditions)).toEqual(['frightened']);
  });

  it('adds Radiant damage to every melee hit at level 11 (Radiant Strikes)', () => {
    expect(parts(act(duel(11), sword('o1'), d20s([15], 4)))).toEqual(['Longsword 1d8+5 slashing', 'Radiant Strikes 1d8 radiant']);
    expect(parts(act(duel(11), { type: 'attack', actorId: 'aldric', targetId: 'o1', weapon: 'javelin', thrown: true }, d20s([15, 15], 4)))).toEqual(['Javelin 1d6+5 piercing']);
  });
});

describe('Ranger', () => {
  const bow = attackBy('nira', 'longbow');
  const mark = (targetId: string, free = true): CombatCommand => ({ type: 'cast', actorId: 'nira', spell: 'hunters-mark', targets: [targetId], ...(free ? { free: true } : {}) });
  const hunt = (level: number, nira = hero('nira', level)): Encounter =>
    arena([pc(nira), monster('goblin-warrior', 'g1', 'far'), monster('goblin-warrior', 'g2', 'far'), monster('ogre', 'o1', 'far')]);

  it("marks its quarry with Hunter's Mark and moves the mark when the quarry dies", () => {
    const enc = hunt(1);
    expect(turnOptions(enc, 'nira').spells.find((spell) => spell.spell === 'hunters-mark')).toMatchObject({ free: true, slotLevels: [1] });
    const marked = act(enc, mark('g1'));
    expect(marked.encounter.combatants.nira).toMatchObject({ concentration: 'hunters-mark', slots: [2], resources: { 'free-cast:hunters-mark': 1 }, turn: { bonusUsed: true } });
    // Longbow 1d8 + 3 and 1d6 Force: 11 damage kills the Goblin Warrior.
    const shot = act(marked.encounter, bow('g1'), d20s([15], 4));
    expect(parts(shot)).toEqual(['Longbow 1d8+3 piercing', "Hunter's Mark 1d6 force"]);
    expect(shot.encounter.combatants.g1!.dead).toBe(true);
    expect(ids(shot.encounter.combatants.nira!.effects)).toContain('mark-free');
    // Next turn the mark moves to the Ogre for a Bonus Action, with no slot and no free casting spent.
    const next = turnOf(act(shot.encounter, { type: 'end_turn', actorId: 'nira' }).encounter, 'nira');
    expect(turnOptions(next, 'nira').spells.find((spell) => spell.spell === 'hunters-mark')).toMatchObject({ targets: ['g2', 'o1'] });
    const moved = act(next, mark('o1', false));
    expect(moved.encounter.combatants.nira).toMatchObject({ concentration: 'hunters-mark', slots: [2], resources: { 'free-cast:hunters-mark': 1 }, turn: { bonusUsed: true } });
    expect(ids(moved.encounter.combatants.o1!.effects)).toContain('hunters-mark');
    expect(ids(moved.encounter.combatants.nira!.effects)).not.toContain('mark-free');
    // The damage is for the Ranger's own attacks against the marked creature only.
    expect(parts(act(moved.encounter, bow('g2'), d20s([15], 4)))).toEqual(['Longbow 1d8+3 piercing']);
  });

  it('binds a creature with Ensnaring Strike', () => {
    const enc = hunt(1);
    expect(turnOptions(enc, 'nira').attacks.find((attack) => attack.weapon === 'longbow')!.onHit).toMatchObject([
      { spell: 'ensnaring-strike', name: 'Ensnaring Strike', level: 1, slotLevels: [1], free: false, melee: false },
    ]);
    // Spell save DC 8 + WIS 2 + Proficiency 2. The Goblin Warrior has STR -1.
    const snared = act(enc, bow('g1', { onHit: { spell: 'ensnaring-strike' } }), d20s([15, 5], 1));
    expect(eventsOf(snared.events, 'save')[0]).toMatchObject({ ability: 'str', dc: 12, success: false });
    expect(ids(snared.encounter.combatants.g1!.conditions)).toContain('restrained');
    expect(snared.encounter.combatants.nira).toMatchObject({ concentration: 'ensnaring-strike', slots: [1], turn: { bonusUsed: true } });
    // The vines cut at the start of its turn.
    const cut = act(snared.encounter, { type: 'end_turn', actorId: 'nira' }, d20s([20], 3));
    expect(eventsOf(cut.events, 'damage')[0]).toMatchObject({ targetId: 'g1', amount: 3 });
    // A Large creature saves with Advantage; a save ends the spell at once.
    const big = act(enc, bow('o1', { onHit: { spell: 'ensnaring-strike' } }), d20s([15, 2, 18], 1));
    expect(eventsOf(big.events, 'save')[0]!.roll).toMatchObject({ mode: 'advantage', natural: 18 });
    expect(big.encounter.combatants.nira!.concentration).toBeUndefined();
  });

  it('hits a wounded creature harder once per turn (Colossus Slayer)', () => {
    const enc = hunt(5);
    // The Ogre is unhurt for the first arrow and hurt for the second. Archery: +9 to hit.
    const first = act(enc, bow('o1'), d20s([10], 4));
    expect(eventsOf(first.events, 'attack')[0]!.roll.modifier).toBe(9);
    expect(parts(first)).toEqual(['Longbow 1d8+4 piercing']);
    const second = act(first.encounter, bow('o1'), d20s([10], 4));
    expect(parts(second)).toEqual(['Longbow 1d8+4 piercing', 'Colossus Slayer 1d8 piercing']);
    const nextTurn = turnOf(act(second.encounter, { type: 'end_turn', actorId: 'nira' }, d20s([1, 1, 1, 1, 1, 1])).encounter, 'nira');
    const third = act(nextTurn, bow('o1'), d20s([10], 4));
    expect(parts(third)).toEqual(['Longbow 1d8+4 piercing', 'Colossus Slayer 1d8 piercing']);
    expect(parts(act(third.encounter, bow('o1'), d20s([10], 4)))).toEqual(['Longbow 1d8+4 piercing']);
  });

  it('shoots a second creature beside the first (Horde Breaker)', () => {
    const nira = levelUp(hero('nira', 2), { ...choicesAt('nira', 3), huntersPrey: 'horde-breaker' }, content);
    const enc = hunt(3, nira);
    expect(turnOptions(enc, 'nira').attacks.some((attack) => attack.horde)).toBe(false);
    const first = act(enc, bow('g1'), d20s([2]));
    // The second Goblin stands within 5 feet of the first; the Ogre is a square too far.
    expect(turnOptions(first.encounter, 'nira').attacks.find((attack) => attack.horde)).toMatchObject({ weapon: 'longbow', targets: [{ id: 'g2' }] });
    expect(turnOptions(first.encounter, 'nira').attacks.find((attack) => attack.horde)!.targets).toHaveLength(1);
    expect(code(() => act(first.encounter, bow('g1', { horde: true }), d20s([15])))).toBe('invalid-target');
    const second = act(first.encounter, bow('g2', { horde: true }), d20s([15], 4));
    expect(eventsOf(second.events, 'attack')).toHaveLength(1);
    expect(code(() => act(second.encounter, bow('o1', { horde: true }), d20s([15])))).toBe('once-per-turn');
    expect(code(() => act(enc, bow('g1', { horde: true }), d20s([15])))).toBe('no-first-attack');
    expect(code(() => act(hunt(3), bow('g1', { horde: true }), d20s([15])))).toBe('no-feature');
  });

  it('slips away from Opportunity Attacks, or makes a second hit harder to land (Defensive Tactics)', () => {
    const enc = arena([pc(hero('nira', 7)), monster('ogre', 'o1', 'near')]);
    engagePair(enc, enc.combatants.o1!, enc.combatants.nira!);
    // Escape the Horde: the Ogre's Opportunity Attack has Disadvantage.
    const away = act(enc, { type: 'move', actorId: 'nira', to: { x: 3, y: 2 } }, d20s([15, 3]));
    expect(eventsOf(away.events, 'attack')[0]).toMatchObject({ opportunity: true, hit: false });
    expect(eventsOf(away.events, 'attack')[0]!.roll.mode).toBe('disadvantage');

    // Multiattack Defense: after a hit, the attacker's other attacks this turn have Disadvantage.
    const nira = levelUp(hero('nira', 6), { ...choicesAt('nira', 7), defensiveTactics: 'multiattack-defense' }, content);
    const duel = arena([foe(rival(hero('lira', 5)), 'near'), pc(nira)]);
    const blade: CombatCommand = { type: 'attack', actorId: 'rival', targetId: 'nira', weapon: 'greatsword' };
    const first = act(duel, blade, d20s([18], 1));
    expect(eventsOf(first.events, 'attack')[0]).toMatchObject({ hit: true });
    expect(eventsOf(first.events, 'attack')[0]!.roll.mode).toBe('normal');
    expect(eventsOf(act(first.encounter, blade, d20s([18, 2], 1)).events, 'attack')[0]!.roll.mode).toBe('disadvantage');
  });

  it('casts Barkskin, Longstrider and Entangle', () => {
    const enc = arena([pc(hero('nira', 5)), monster('ogre', 'o1', 'near'), monster('goblin-warrior', 'g1', 'far'), monster('goblin-warrior', 'g2', 'far')]);
    // Barkskin: Armor Class 17 instead of Studded Leather with DEX 4.
    const bark = act(enc, { type: 'cast', actorId: 'nira', spell: 'barkskin', targets: ['nira'] });
    expect(bark.encounter.combatants.nira!.turn).toMatchObject({ bonusUsed: true, actions: 1 });
    expect(eventsOf(act(turnOf(enc, 'o1'), club('nira'), d20s([2])).events, 'attack')[0]!.armorClass).toBe(16);
    expect(eventsOf(act(turnOf(bark.encounter, 'o1'), club('nira'), d20s([2])).events, 'attack')[0]!.armorClass).toBe(17);

    const stride = act(enc, { type: 'cast', actorId: 'nira', spell: 'longstrider', targets: ['nira'] });
    expect(turnOf(turnOf(stride.encounter, 'o1'), 'nira').combatants.nira!.turn.movement).toBe(40);

    // Entangle: spell save DC 13. One Goblin fails its Strength save, the other makes it.
    const vines = act(enc, { type: 'cast', actorId: 'nira', spell: 'entangle', targets: ['g1', 'g2'] }, d20s([5, 19]));
    expect(ids(vines.encounter.combatants.g1!.conditions)).toEqual(['restrained']);
    expect(vines.encounter.combatants.g2!.conditions).toEqual([]);
    expect(vines.encounter.combatants.nira!.concentration).toBe('entangle');
  });

  it('shakes off weariness with Tireless at level 10', () => {
    const enc = arena([pc(hero('nira', 10)), monster('ogre', 'o1', 'far')]);
    // 1d8 + WIS 2 Temporary Hit Points for an action.
    const rested = act(enc, { type: 'feature', actorId: 'nira', feature: 'tireless' }, d20s([], 5));
    expect(rested.encounter.combatants.nira).toMatchObject({ tempHp: 7, resources: { tireless: 1 }, turn: { actions: 0 } });
  });

  it("lets Hunter's Mark hurt a second creature at level 11 (Superior Hunter's Prey)", () => {
    const marked = act(hunt(11), mark('o1')).encounter;
    const shot = act(marked, bow('o1'), d20s([10], 4));
    const [, splash] = eventsOf(shot.events, 'damage');
    expect(splash).toMatchObject({ source: "Hunter's Mark", amount: 4 });
    expect(['g1', 'g2']).toContain(splash!.targetId);
    // Once per turn.
    expect(eventsOf(act(shot.encounter, bow('o1'), d20s([10], 4)).events, 'damage')).toHaveLength(1);
  });
});
