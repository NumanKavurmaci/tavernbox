import { MAX_LEVEL, SPELLS, seededRng, TAMED_SURGES, applyCombatant, changeRestChoices, characterView, clocked, currentId, flying, freeEncounter, lastingAreas, levelUpChoices, longRest, shortRest, spellRule, startEncounter, turnOptions, validateBuild, type Character, type CharacterBuild, type CombatCommand, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { describeCombatEvents } from '../describe.ts';
import { ZONES, act, arena, cast, code, content, custom, d20s, engaged, eventsOf, foe, hero, hit, ids, knowing, monster, noDice, parts, pc, plain, saveOf, stand, turnOf, use, used, without } from './helpers.ts';

/** What the classes gain from level 17 to level 20. */

/** Ends turns until it is this creature's: every d20 on the way shows the given face, and every other die a 1. */
const until = (encounter: Encounter, id: string, face = 3): Encounter => {
  let enc = encounter;
  for (let guard = 0; guard < 20 && currentId(enc) !== id; guard += 1) enc = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(Array(30).fill(face))).encounter;
  return enc;
};
/** The same, starting by ending the turn that is on. */
const after = (enc: Encounter, id: string, face = 3): Encounter => until(act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(Array(30).fill(face))).encounter, id, face);
const mode = (step: { events: Parameters<typeof eventsOf>[0] }, n = 0): string => eventsOf(step.events, 'attack')[n]!.roll.mode;
const optionOf = (enc: Encounter, id: string, feature: string) => turnOptions(enc, id).features.find((option) => option.feature === feature);
const sheetOf = (id: Parameters<typeof hero>[0], level: number) => characterView(hero(id, level), content).sheet;
const dying = { hp: 0, conditions: [{ id: 'unconscious', source: 'dying' }, { id: 'prone', source: 'dying' }], deathSaves: { successes: 0, failures: 0 } };

describe('levels 17 to 20', () => {
  describe('Fighter', () => {
    const duel = (id: Parameters<typeof hero>[0], level: number): Encounter => arena([pc(hero(id, level)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'near')]);
    const sword = (target: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}, by = 'lira'): CombatCommand => hit(by, target, 'greatsword', extra);

    it('surges twice from level 17, has a third Indomitable, and attacks four times at level 20', () => {
      expect(characterView(hero('lira', 17), content).resources).toMatchObject({ 'action-surge': 2, indomitable: 3 });
      expect(characterView(hero('lira', 16), content).resources).toMatchObject({ 'action-surge': 1, indomitable: 2 });
      expect(sheetOf('lira', 20).attacksPerAction).toBe(4);
      expect(sheetOf('lira', 19).attacksPerAction).toBe(3);
      let enc = duel('lira', 20);
      for (let n = 0; n < 4; n += 1) enc = act(enc, sword('o1'), d20s([2, 2])).encounter;
      expect(enc.combatants.lira!.turn).toMatchObject({ actions: 0, attacksLeft: 0 });
    });

    it('defies death and rallies when Bloodied as a Champion of level 18 (Survivor)', () => {
      const fallen = (level: number): Encounter => {
        const enc = arena([pc(hero('maren', 5)), pc(hero('lira', level)), monster('ogre', 'o1', 'far')]);
        Object.assign(enc.combatants.lira!, structuredClone(dying));
        return enc;
      };
      // Two dice, the higher counts; an 18 is a 20, and Lira is on her feet with 1 Hit Point.
      const up = act(fallen(18), { type: 'end_turn', actorId: 'maren' }, d20s([4, 18]));
      expect(eventsOf(up.events, 'death_save')[0]).toMatchObject({ combatantId: 'lira', natural: 20, result: 'revived' });
      expect(up.encounter.combatants.lira!.hp).toBe(1);
      expect(eventsOf(act(fallen(17), { type: 'end_turn', actorId: 'maren' }, d20s([18])).events, 'death_save')[0]).toMatchObject({ natural: 18, result: 'success' });

      // Heroic Rally: 5 + her Constitution modifier back at the start of a turn she is Bloodied in.
      const hurt = (level: number): Encounter => {
        const enc = arena([pc(hero('maren', 5)), pc(hero('lira', level)), monster('ogre', 'o1', 'far')]);
        enc.combatants.lira!.hp = 40;
        return enc;
      };
      const con = sheetOf('lira', 18).abilityModifiers.con;
      expect(act(hurt(18), { type: 'end_turn', actorId: 'maren' }).encounter.combatants.lira!.hp).toBe(45 + con);
      expect(act(hurt(17), { type: 'end_turn', actorId: 'maren' }).encounter.combatants.lira!.hp).toBe(40);
      const whole = arena([pc(hero('maren', 5)), pc(hero('lira', 18)), monster('ogre', 'o1', 'far')]);
      const full = whole.combatants.lira!.hp;
      expect(act(whole, { type: 'end_turn', actorId: 'maren' }).encounter.combatants.lira!.hp).toBe(full);
    });

    it('rolls a d12 for its maneuvers as a Battle Master of level 18', () => {
      const BM = 'lira-battle-master';
      // The d8 of Relentless has been used this turn.
      const spent = (enc: Encounter): Encounter => {
        enc.combatants[BM]!.turn.once.push('relentless');
        return enc;
      };
      const blow = (level: number) => parts(act(spent(duel(BM, level)), sword('o1', { maneuver: 'menacing-attack' }, BM), d20s([15, 2], 3)));
      expect(blow(18)).toContain('Menacing Attack 1d12 slashing');
      expect(blow(17)).toContain('Menacing Attack 1d10 slashing');
    });

    it('casts a spell of level 1 or 2 in place of two attacks as an Eldritch Knight of level 18 (Improved War Magic)', () => {
      const EK = 'lira-eldritch';
      const missile = cast(EK, 'magic-missile', { slotLevel: 1, targets: ['o1'] });
      // The spell opens the Attack action: one attack of the three is left.
      const opened = act(duel(EK, 18), missile, d20s([], 2));
      expect(opened.encounter.combatants[EK]!.turn).toMatchObject({ actions: 0, attacksLeft: 1 });
      expect(act(opened.encounter, sword('o1', {}, EK), d20s([15])).encounter.combatants[EK]!.turn.attacksLeft).toBe(0);
      // After one attack the two that are left go to the spell.
      const struck = act(duel(EK, 18), sword('o1', {}, EK), d20s([15]));
      expect(turnOptions(struck.encounter, EK).spells.map((spell) => spell.spell)).toContain('magic-missile');
      const closed = act(struck.encounter, missile, d20s([], 2));
      expect(closed.encounter.combatants[EK]!.turn).toMatchObject({ actions: 0, attacksLeft: 0 });
      // With one attack left there is no room for it, and at level 17 the spell takes the action.
      const two = act(struck.encounter, sword('o1', {}, EK), d20s([15]));
      expect(code(() => act(two.encounter, missile, d20s([], 2)))).toBe('no-action');
      expect(turnOptions(two.encounter, EK).spells.map((spell) => spell.spell)).not.toContain('magic-missile');
      expect(act(duel(EK, 17), missile, d20s([], 2)).encounter.combatants[EK]!.turn).toMatchObject({ actions: 0, attacksLeft: 0 });
    });
  });

  describe('Barbarian', () => {
    const axe = (target: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}): CombatCommand => hit('korg', target, 'greataxe', extra);
    const brawl = (level: number): Encounter => arena([pc(hero('korg', level)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'near')]);

    it('adds 2d10 and two effects with a Brutal Strike at level 17', () => {
      const enc = brawl(17);
      expect(turnOptions(enc, 'korg').attacks.find((attack) => attack.weapon === 'greataxe')).toMatchObject({ brutalTwo: true });
      expect(turnOptions(brawl(16), 'korg').attacks.find((attack) => attack.weapon === 'greataxe')!.brutalTwo).toBeUndefined();
      const blow = act(enc, axe('o1', { reckless: true, brutal: 'staggering', brutalAlso: 'sundering' }), d20s([12], 5));
      expect(parts(blow)).toContain('Brutal Strike 2d10 slashing');
      expect(ids(blow.encounter.combatants.o1!.effects)).toEqual(expect.arrayContaining(['reeling', 'sundered']));
      expect(code(() => act(enc, axe('o1', { reckless: true, brutal: 'staggering', brutalAlso: 'staggering' }), d20s([12], 5)))).toBe('invalid-choice');
      expect(code(() => act(brawl(16), axe('o1', { reckless: true, brutal: 'staggering', brutalAlso: 'sundering' }), d20s([12], 5)))).toBe('no-feature');
      expect(parts(act(brawl(16), axe('o1', { reckless: true, brutal: 'staggering' }), d20s([12], 5)))).toContain('Brutal Strike 1d10 slashing');
    });

    it('counts its Strength score when a Strength save falls below it at level 18 (Indomitable Might)', () => {
      const tangled = (level: number) => {
        const enc = turnOf(arena([pc(hero('korg', level)), foe(knowing(hero('yaren', 5), 'entangle'))]), 'yaren');
        return act(enc, cast('yaren', 'entangle', { slotLevel: 1, targets: ['korg'] }), d20s([1]));
      };
      const score = sheetOf('korg', 18).abilities.str;
      const held = tangled(18);
      expect(eventsOf(held.events, 'save')[0]).toMatchObject({ combatantId: 'korg', ability: 'str', success: true, roll: { natural: 1, total: score } });
      expect(held.encounter.combatants.korg!.conditions).toEqual([]);
      expect(ids(tangled(17).encounter.combatants.korg!.conditions)).toContain('restrained');
    });

    it('has 4 more Strength and Constitution at level 20, up to 25 (Primal Champion)', () => {
      const before = sheetOf('korg', 19).abilities;
      const after20 = sheetOf('korg', 20).abilities;
      expect(after20.str).toBe(Math.min(25, before.str + 4));
      expect(after20.con).toBe(Math.min(25, before.con + 4));
      expect(after20.dex).toBe(before.dex);
    });
  });

  describe('Rogue', () => {
    /** Lira next to the Ogre, so that Doran's attack is a Sneak Attack. */
    const flanked = (doran: Parameters<typeof hero>[0], level: number): Encounter => {
      let enc = arena([pc(hero('lira', 5)), pc(hero(doran, level)), monster('ogre', 'o1', 'near')]);
      enc = act(enc, { type: 'move', actorId: 'lira', toward: 'o1' }).encounter;
      return act(enc, { type: 'end_turn', actorId: 'lira' }, d20s([3, 3])).encounter;
    };

    it('gives no attack Advantage against it at level 18 (Elusive)', () => {
      const down = (level: number): Encounter => {
        const enc = arena([monster('ogre', 'o1', 'near'), pc(hero('doran', level))]);
        enc.combatants.doran!.conditions.push({ id: 'prone', source: 'test' });
        stand(enc, 'doran', enc.combatants.o1!.at!.x + 2, enc.combatants.o1!.at!.y);
        return enc;
      };
      expect(mode(act(down(18), hit('o1', 'doran', 'Greatclub'), d20s([2])))).toBe('normal');
      expect(mode(act(down(17), hit('o1', 'doran', 'Greatclub'), d20s([2, 2])))).toBe('advantage');
    });

    it('turns a miss into a 20 once between rests at level 20 (Stroke of Luck)', () => {
      const enc = flanked('doran', 20);
      // (A halfling rolls a 1 again: two of them.)
      const lucky = act(enc, hit('doran', 'o1', 'shortbow'), d20s([1, 1]));
      expect(used(lucky)).toContain('stroke-of-luck');
      expect(eventsOf(lucky.events, 'attack')[0]).toMatchObject({ hit: true, critical: true });
      expect(lucky.encounter.combatants.doran!.resources).toMatchObject({ 'stroke-of-luck': 0 });
      const unlucky = act(flanked('doran', 19), hit('doran', 'o1', 'shortbow'), d20s([1, 1]));
      expect(eventsOf(unlucky.events, 'attack')[0]!.hit).toBe(false);
      // A failed save as well.
      const held = (level: number) => {
        const facing = turnOf(arena([pc(hero('doran', level)), foe(knowing(hero('tavi', 5), 'hold-person'))]), 'tavi');
        return act(facing, cast('tavi', 'hold-person', { slotLevel: 2, targets: ['doran'] }), d20s([2]));
      };
      expect(held(20).encounter.combatants.doran!.conditions).toEqual([]);
      expect(used(held(20))).toContain('stroke-of-luck');
      expect(ids(held(19).encounter.combatants.doran!.conditions)).toContain('paralyzed');
    });

    it('takes two turns in the first round as a Thief of level 17 (Thief\'s Reflexes)', () => {
      const starts = (level: number): string[] => {
        let enc = arena([pc(hero('doran', level)), pc(hero('lira', 5)), monster('ogre', 'o1', 'far')]);
        const order: string[] = [currentId(enc)!];
        for (let n = 0; n < 6; n += 1) {
          enc = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(Array(10).fill(3))).encounter;
          order.push(`${currentId(enc)}@${enc.round}`);
        }
        return order;
      };
      // Doran rolled a 20 and the others a 1: his second turn, ten lower, still comes before theirs. In the second round he has one.
      expect(starts(17)).toEqual(['doran', 'doran@1', 'lira@1', 'o1@1', 'doran@2', 'lira@2', 'o1@2']);
      expect(starts(16)).toEqual(['doran', 'lira@1', 'o1@1', 'doran@2', 'lira@2', 'o1@2', 'doran@3']);
    });

    it('doubles the damage of a Sneak Attack in the first round as an Assassin of level 17 (Death Strike)', () => {
      const A = 'doran-assassin';
      // (Assassinate: two dice for the attack in the first round.)
      const struck = act(flanked(A, 17), hit(A, 'o1', 'shortbow'), d20s([15, 15, 3], 2));
      expect(eventsOf(struck.events, 'save')[0]).toMatchObject({ combatantId: 'o1', ability: 'con', success: false });
      const all = eventsOf(struck.events, 'damage')[0]!.parts;
      const doubled = all.filter((part) => part.label === 'Death Strike');
      expect(doubled.length).toBe(all.length / 2);
      expect(doubled.reduce((sum, part) => sum + part.total, 0) * 2).toBe(all.reduce((sum, part) => sum + part.total, 0));
      // The Ogre makes its save; and at level 16 nobody asks.
      const saved = act(flanked(A, 17), hit(A, 'o1', 'shortbow'), d20s([15, 15, 19], 2));
      expect(eventsOf(saved.events, 'damage')[0]!.parts.map((part) => part.label)).not.toContain('Death Strike');
      expect(eventsOf(act(flanked(A, 16), hit(A, 'o1', 'shortbow'), d20s([15, 15], 2)).events, 'save')).toEqual([]);
    });

    it('stuns with the Sneak Attack of a Psychic Blade as a Soulknife of level 17 (Rend Mind)', () => {
      const SK = 'doran-soulknife';
      const blade = (extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}): CombatCommand => hit(SK, 'o1', 'psychic-blade', extra);
      const enc = flanked(SK, 17);
      expect(turnOptions(enc, SK).attacks.find((attack) => attack.weapon === 'psychic-blade')).toMatchObject({ rend: true });
      expect(turnOptions(flanked(SK, 16), SK).attacks.find((attack) => attack.weapon === 'psychic-blade')!.rend).toBeUndefined();
      const rent = act(enc, blade({ rend: true }), d20s([15, 3], 2));
      expect(used(rent)).toContain('rend-mind');
      expect(rent.encounter.combatants.o1!.conditions).toMatchObject([{ id: 'stunned', source: 'rend-mind', save: { ability: 'wis' } }]);
      expect(rent.encounter.combatants[SK]!.resources).toMatchObject({ 'rend-mind': 0 });
      // Spent: three Psionic Energy Dice bring it back.
      const dice = rent.encounter.combatants[SK]!.resources!['psionic-dice']!;
      const again = act(after(rent.encounter, SK, 2), blade({ rend: true }), d20s([15, 15, 3], 2));
      expect(used(again)).toContain('rend-mind');
      expect(again.encounter.combatants[SK]!.resources).toMatchObject({ 'psionic-dice': dice - 3 });
      expect(code(() => act(flanked(SK, 16), blade({ rend: true }), d20s([15, 3], 2)))).toBe('no-feature');
      expect(code(() => act(enc, hit(SK, 'o1', 'shortbow', { rend: true }), d20s([15, 3], 2)))).toBe('not-psychic-blade');
    });

    it('turns a spell aside and takes it as an Arcane Trickster of level 17 (Spell Thief)', () => {
      const AT = 'doran-trickster';
      const facing = (level: number): Encounter => turnOf(arena([pc(hero(AT, level)), foe(knowing(hero('tavi', 5), 'hold-person'))]), 'tavi');
      // Tavi fails the Intelligence save: the spell does nothing, Doran has it, and she does not.
      const stolen = act(facing(17), cast('tavi', 'hold-person', { slotLevel: 2, targets: [AT] }), d20s([2]));
      expect(used(stolen)).toContain('spell-thief');
      expect(eventsOf(stolen.events, 'save')[0]).toMatchObject({ combatantId: 'tavi', ability: 'int', success: false });
      expect(stolen.encounter.combatants[AT]!.conditions).toEqual([]);
      expect(stolen.encounter.combatants[AT]!.resources).toMatchObject({ 'spell-thief': 0 });
      expect(stolen.encounter.combatants[AT]!.reactionUsed).toBe(true);
      expect(stolen.encounter.combatants[AT]!.sheet!.spells.map((spell) => spell.index)).toContain('hold-person');
      expect(stolen.encounter.combatants.tavi!.sheet!.spells.map((spell) => spell.index)).not.toContain('hold-person');
      expect(turnOptions(turnOf(stolen.encounter, AT), AT).spells.map((spell) => spell.spell)).toContain('hold-person');
      // She makes the save, and the spell works as it would.
      const kept = act(facing(17), cast('tavi', 'hold-person', { slotLevel: 2, targets: [AT] }), d20s([19, 2]));
      expect(ids(kept.encounter.combatants[AT]!.conditions)).toContain('paralyzed');
      expect(kept.encounter.combatants[AT]!.resources).toMatchObject({ 'spell-thief': 1 });
      expect(used(act(facing(16), cast('tavi', 'hold-person', { slotLevel: 2, targets: [AT] }), d20s([2])))).not.toContain('spell-thief');
    });
  });

  describe('Monk', () => {
    const fist = (by: string, target: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}): CombatCommand => hit(by, target, 'unarmed', extra);
    const dojo = (id: Parameters<typeof hero>[0], level: number, others: Parameters<typeof pc>[0][] = []): Encounter =>
      arena([pc(hero(id, level)), ...others.map((other) => pc(other)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'near')]);

    it('resists all damage but Force for 3 Focus Points at level 18 (Superior Defense)', () => {
      const enc = dojo('suna', 18);
      expect(optionOf(enc, 'suna', 'superior-defense')).toMatchObject({ cost: 'free', uses: 18 });
      expect(optionOf(dojo('suna', 17), 'suna', 'superior-defense')).toBeUndefined();
      const braced = act(enc, use('suna', 'superior-defense'));
      expect(braced.encounter.combatants.suna!.resources).toMatchObject({ focus: 15 });
      expect(ids(braced.encounter.combatants.suna!.effects)).toContain('superior-defense');
      expect(optionOf(braced.encounter, 'suna', 'superior-defense')).toBeUndefined();
      // The blow is halved before Deflect Attacks takes its share (the Ogre makes the save against what is sent back).
      const clubbed = (enc: Encounter) => eventsOf(act(until(act(enc, { type: 'move', actorId: 'suna', toward: 'o1' }).encounter, 'o1'), hit('o1', 'suna', 'Greatclub'), d20s([19, 19], 4)).events, 'damage')[0]!;
      expect(clubbed(braced.encounter).adjustments).toContain('resistance');
      expect(clubbed(enc).adjustments).not.toContain('resistance');
    });

    it('has 4 more Dexterity and Wisdom at level 20, up to 25 (Body and Mind)', () => {
      const before = sheetOf('suna', 19).abilities;
      const after20 = sheetOf('suna', 20).abilities;
      expect(after20.dex).toBe(Math.min(25, before.dex + 4));
      expect(after20.wis).toBe(Math.min(25, before.wis + 4));
      expect(after20.str).toBe(before.str);
    });

    it('sets lethal vibrations going and ends them as a Warrior of the Open Hand of level 17 (Quivering Palm)', () => {
      const enc = act(dojo('suna', 17), { type: 'move', actorId: 'suna', toward: 'o1' }).encounter;
      expect(turnOptions(enc, 'suna').attacks.find((attack) => attack.weapon === 'unarmed' && !attack.bonus)).toMatchObject({ quivering: true });
      expect(turnOptions(act(dojo('suna', 16), { type: 'move', actorId: 'suna', toward: 'o1' }).encounter, 'suna').attacks.find((attack) => attack.weapon === 'unarmed')!.quivering).toBeUndefined();
      const set = act(enc, fist('suna', 'o1', { quivering: true }), d20s([15], 3));
      expect(used(set)).toContain('quivering-palm');
      expect(set.encounter.combatants.suna!.resources).toMatchObject({ focus: 13 });
      expect(ids(set.encounter.combatants.o1!.effects)).toContain('quivering-palm');
      // In place of the second attack: 10d12 Force, half on a Constitution save.
      expect(optionOf(set.encounter, 'suna', 'quivering-palm')).toMatchObject({ targets: ['o1'] });
      const ended = act(set.encounter, use('suna', 'quivering-palm', { choice: 'attack' }), d20s([3], 6));
      expect(ended.encounter.combatants.suna!.turn).toMatchObject({ attacksLeft: 0 });
      expect(eventsOf(ended.events, 'damage')[0]).toMatchObject({ targetId: 'o1', amount: 60 });
      expect(ids(ended.encounter.combatants.o1!.effects)).not.toContain('quivering-palm');
      const halved = act(set.encounter, use('suna', 'quivering-palm', { choice: 'attack' }), d20s([19], 6));
      expect(eventsOf(halved.events, 'damage')[0]).toMatchObject({ targetId: 'o1', amount: 30 });
      expect(code(() => act(ended.encounter, use('suna', 'quivering-palm')))).toBe('no-target');
      expect(code(() => act(act(dojo('suna', 16), { type: 'move', actorId: 'suna', toward: 'o1' }).encounter, fist('suna', 'o1', { quivering: true }), d20s([15], 3)))).toBe('no-feature');
    });

    it('wraps itself in shadow as a Warrior of Shadow of level 17 (Cloak of Shadows)', () => {
      const S = 'suna-shadow';
      const dark = (level: number): Encounter => ({ ...dojo(S, level), light: 'dark' });
      expect(optionOf(dojo(S, 17), S, 'cloak-of-shadows')).toBeUndefined();
      expect(code(() => act(dojo(S, 17), use(S, 'cloak-of-shadows')))).toBe('no-shadow');
      expect(optionOf(dark(16), S, 'cloak-of-shadows')).toBeUndefined();
      expect(optionOf(dark(17), S, 'cloak-of-shadows')).toMatchObject({ cost: 'action' });
      const cloaked = act(dark(17), use(S, 'cloak-of-shadows'));
      expect(cloaked.encounter.combatants[S]!.resources).toMatchObject({ focus: 14 });
      expect(cloaked.encounter.combatants[S]!.conditions).toMatchObject([{ id: 'invisible', source: 'cloak-of-shadows' }]);
      // Flurry of Blows asks for no Focus Point, and a blow does not end the cloak.
      const near = act(cloaked.encounter, { type: 'move', actorId: S, toward: 'o1' }).encounter;
      const flurry = act(near, fist(S, 'o1', { bonus: true, flurry: true }), d20s([15, 15], 3));
      expect(flurry.encounter.combatants[S]!.resources).toMatchObject({ focus: 14 });
      expect(ids(flurry.encounter.combatants[S]!.conditions)).toContain('invisible');
      // It ends with a turn that ends in Bright Light.
      const { light: _dark, ...day } = flurry.encounter;
      const lit = act(day, { type: 'end_turn', actorId: S }, d20s(Array(10).fill(3)));
      expect(ids(lit.encounter.combatants[S]!.effects)).not.toContain('cloak-of-shadows');
      expect(ids(lit.encounter.combatants[S]!.conditions)).not.toContain('invisible');
      expect(ids(act(flurry.encounter, { type: 'end_turn', actorId: S }, d20s(Array(10).fill(3))).encounter.combatants[S]!.conditions)).toContain('invisible');
    });

    it('brings the dead back as a Warrior of Mercy of level 17 (Hand of Ultimate Mercy)', () => {
      const M = 'suna-mercy';
      const wake = (level: number): Encounter => {
        const enc = dojo(M, level, [hero('lira', 5)]);
        Object.assign(enc.combatants.lira!, { hp: 0, dead: true, conditions: [{ id: 'unconscious', source: 'dying' }, { id: 'poisoned', source: 'test' }] });
        stand(enc, 'lira', enc.combatants[M]!.at!.x, enc.combatants[M]!.at!.y + 1);
        return enc;
      };
      expect(optionOf(wake(17), M, 'hand-of-ultimate-mercy')).toMatchObject({ cost: 'action', uses: 1, targets: ['lira'] });
      expect(optionOf(wake(16), M, 'hand-of-ultimate-mercy')).toBeUndefined();
      const wis = sheetOf(M, 17).abilityModifiers.wis;
      const raised = act(wake(17), use(M, 'hand-of-ultimate-mercy', { targets: ['lira'] }), d20s([], 5));
      expect(raised.encounter.combatants.lira).toMatchObject({ dead: false, hp: 20 + wis, conditions: [] });
      expect(raised.encounter.combatants[M]!.resources).toMatchObject({ focus: 12, 'hand-of-ultimate-mercy': 0 });
      expect(raised.encounter.combatants[M]!.turn.actions).toBe(0);
      expect(optionOf(raised.encounter, M, 'hand-of-ultimate-mercy')).toBeUndefined();
      expect(code(() => act(wake(17), use(M, 'hand-of-ultimate-mercy', { targets: ['o1'] })))).toBe('invalid-target');
    });

    it('masters the elements as a Warrior of the Elements of level 17 (Elemental Epitome)', () => {
      const E = 'suna-elements';
      const attuned = (level: number): Encounter => act(dojo(E, level), use(E, 'elemental-attunement')).encounter;
      const enc = attuned(17);
      // Resistance to Fire, until the Monk picks another of the five; once on a turn.
      expect(enc.combatants[E]!.effects).toMatchObject([{ id: 'elemental-attunement', damageType: 'fire' }]);
      expect(attuned(16).combatants[E]!.effects[0]!.damageType).toBeUndefined();
      expect(optionOf(enc, E, 'elemental-epitome')).toMatchObject({ cost: 'free', choices: ['acid', 'cold', 'lightning', 'thunder'] });
      const cold = act(enc, use(E, 'elemental-epitome', { choice: 'cold' }));
      expect(cold.encounter.combatants[E]!.effects).toMatchObject([{ id: 'elemental-attunement', damageType: 'cold' }]);
      expect(optionOf(cold.encounter, E, 'elemental-epitome')).toBeUndefined();
      expect(code(() => act(cold.encounter, use(E, 'elemental-epitome', { choice: 'acid' })))).toBe('once-per-turn');
      expect(code(() => act(attuned(16), use(E, 'elemental-epitome', { choice: 'acid' })))).toBe('no-feature');

      // Destructive Stride: Step of the Wind gives 20 feet more, and whoever the Monk comes next to takes a Martial Arts die.
      const speed = enc.combatants[E]!.turn.movement;
      const wind = act(enc, use(E, 'step-of-the-wind'));
      expect(wind.encounter.combatants[E]!.turn.movement).toBe(speed * 2 + 20);
      expect(act(attuned(16), use(E, 'step-of-the-wind')).encounter.combatants[E]!.turn.movement).toBe(speed * 2);
      const strode = act(wind.encounter, { type: 'move', actorId: E, toward: 'o1' }, d20s([], 4));
      const lash = eventsOf(strode.events, 'damage').filter((event) => event.source === 'Destructive Stride');
      expect(lash.map((event) => event.targetId)).toEqual(['o1']);
      expect(lash[0]!.parts.map((part) => part.dice)).toEqual(['1d12']);
      // Once a turn for each creature.
      const from = strode.encounter.combatants[E]!.at!;
      const back = act(strode.encounter, { type: 'move', actorId: E, to: { x: from.x - 1, y: from.y } }, d20s([], 4));
      expect(eventsOf(back.events, 'damage').filter((event) => event.source === 'Destructive Stride')).toEqual([]);

      // Empowered Strikes: one Martial Arts die more on an Unarmed Strike, once a turn.
      const near = act(enc, { type: 'move', actorId: E, toward: 'o1' }).encounter;
      const first = act(near, fist(E, 'o1'), d20s([15], 3));
      expect(parts(first).some((part) => part.startsWith('Empowered Strikes 1d12'))).toBe(true);
      expect(parts(act(first.encounter, fist(E, 'o1'), d20s([15], 3))).some((part) => part.startsWith('Empowered Strikes'))).toBe(false);
      const plainNear = act(attuned(16), { type: 'move', actorId: E, toward: 'o1' }).encounter;
      expect(parts(act(plainNear, fist(E, 'o1'), d20s([15], 3))).some((part) => part.startsWith('Empowered Strikes'))).toBe(false);
    });
  });

  describe('Paladin', () => {
    /** The Paladin with an Ogre in its reach, and Lira 20 feet away from the Paladin. */
    const field = (id: Parameters<typeof hero>[0], level: number, enemy = 'ogre'): Encounter => {
      const enc = arena([pc(hero(id, level)), pc(hero('lira', 5)), monster(enemy, 'o1', 'near')]);
      const at = enc.combatants.o1!.at!;
      stand(enc, id, at.x - 1, at.y);
      stand(enc, 'lira', at.x - 1, at.y + 4);
      return enc;
    };

    it('spreads its auras to 30 feet at level 18 (Aura Expansion)', () => {
      const held = (level: number) => {
        const enc = arena([foe(hero('maren', 3)), pc(hero('lira', 1)), pc(hero('aldric', level))]);
        const at = enc.combatants.lira!.at!;
        stand(enc, 'aldric', at.x, at.y + 4);
        return saveOf(act(enc, cast('maren', 'hold-person', { targets: ['lira'] }), d20s([5])));
      };
      expect(held(18).roll!.extra).toEqual([{ label: 'Aura of Protection', value: sheetOf('aldric', 18).abilityModifiers.cha }]);
      expect(held(17).roll!.extra ?? []).toEqual([]);
    });

    it('fills its aura with sunlight that burns its enemies as a Paladin of Devotion of level 20 (Holy Nimbus)', () => {
      const enc = field('aldric', 20);
      expect(optionOf(enc, 'aldric', 'holy-nimbus')).toEqual({ feature: 'holy-nimbus', cost: 'bonus', uses: 1 });
      expect(optionOf(field('aldric', 19), 'aldric', 'holy-nimbus')).toBeUndefined();
      expect(code(() => act(field('aldric', 19), use('aldric', 'holy-nimbus')))).toBe('no-feature');
      const lit = act(enc, use('aldric', 'holy-nimbus'));
      expect(lit.encounter.combatants.aldric).toMatchObject({ turn: { bonusUsed: true }, resources: { 'holy-nimbus': 0 } });
      expect(ids(lit.encounter.combatants.aldric!.effects)).toContain('holy-nimbus');
      expect(lit.encounter.lights).toEqual([{ source: 'holy-nimbus', name: 'Holy Nimbus', bright: 30, dim: 0, carriedBy: 'aldric', sun: true }]);
      expect(code(() => act(turnOf(lit.encounter, 'aldric'), use('aldric', 'holy-nimbus')))).toBe('running');
      // The Ogre starts its turn in the aura: the Charisma modifier plus the Proficiency Bonus, Radiant.
      const sheet = sheetOf('aldric', 20);
      const burned = until(lit.encounter, 'o1');
      expect(burned.combatants.o1!.hp).toBe(burned.combatants.o1!.hpMax - sheet.abilityModifiers.cha - sheet.proficiencyBonus);
      expect(until(enc, 'o1').combatants.o1!.hp).toBe(enc.combatants.o1!.hpMax);

      // Used up, it comes back for a spell slot of level 5.
      const spent = field('aldric', 20);
      spent.combatants.aldric!.resources!['holy-nimbus'] = 0;
      const slots = spent.combatants.aldric!.slots![4]!;
      expect(optionOf(spent, 'aldric', 'holy-nimbus')).toMatchObject({ uses: 0 });
      expect(act(spent, use('aldric', 'holy-nimbus')).encounter.combatants.aldric!.slots![4]).toBe(slots - 1);
      spent.combatants.aldric!.slots![4] = 0;
      expect(optionOf(spent, 'aldric', 'holy-nimbus')).toBeUndefined();
      expect(code(() => act(spent, use('aldric', 'holy-nimbus')))).toBe('no-uses');
    });

    it('saves with Advantage against what Fiends and Undead force on it under the Holy Nimbus', () => {
      const clawed = (nimbus: boolean) => {
        const enc = field('aldric', 20, 'ghoul');
        const lit = nimbus ? act(enc, use('aldric', 'holy-nimbus')).encounter : enc;
        return saveOf(act(until(lit, 'o1'), hit('o1', 'aldric', 'Claw'), d20s([19, 12, 12])));
      };
      expect(clawed(true).roll!.advantage).toContain('Holy Nimbus');
      expect(clawed(false).roll!.advantage).not.toContain('Holy Nimbus');
    });

    it('grows wings and frightens those who start their turn in its aura as a Paladin of Vengeance of level 20 (Avenging Angel)', () => {
      const AV = 'aldric-vengeance';
      const enc = field(AV, 20);
      expect(optionOf(enc, AV, 'avenging-angel')).toEqual({ feature: 'avenging-angel', cost: 'bonus', uses: 1 });
      expect(optionOf(field(AV, 19), AV, 'avenging-angel')).toBeUndefined();
      const winged = act(enc, use(AV, 'avenging-angel')).encounter;
      expect(winged.combatants[AV]).toMatchObject({ turn: { bonusUsed: true }, resources: { 'avenging-angel': 0 } });
      expect(flying(winged.combatants[AV]!)).toBe(true);
      // The Ogre fails its Wisdom save as its turn starts.
      const scared = until(winged, 'o1', 2);
      expect(scared.combatants.o1!.conditions.find((state) => state.id === 'frightened')).toMatchObject({ source: 'avenging-angel', sourceId: AV, endsOnDamage: true });
      expect(until(winged, 'o1', 20).combatants.o1!.conditions).toEqual([]);
      // Attack rolls against it have Advantage, and the first hit ends its fright.
      const blow = act(until(scared, AV, 20), hit(AV, 'o1', 'longsword'), d20s([15, 15], 3));
      expect(eventsOf(blow.events, 'attack')[0]!.roll.advantage).toContain('Avenging Angel');
      expect(ids(blow.encounter.combatants.o1!.conditions)).not.toContain('frightened');
    });

    it('mends, casts swiftly and bears down on saves as a Paladin of the Ancients of level 20 (Elder Champion)', () => {
      const AA = 'aldric-ancients';
      const enc = field(AA, 20);
      enc.combatants[AA]!.hp -= 40;
      const hp = enc.combatants[AA]!.hp;
      expect(optionOf(enc, AA, 'elder-champion')).toEqual({ feature: 'elder-champion', cost: 'bonus', uses: 1 });
      expect(optionOf(field(AA, 19), AA, 'elder-champion')).toBeUndefined();
      // Before it: Command takes the action.
      const slow = act(enc, cast(AA, 'command', { targets: ['o1'], choice: 'halt' }), d20s([10]));
      expect(slow.encounter.combatants[AA]!.turn).toMatchObject({ actions: 0, bonusUsed: false });
      expect(saveOf(slow).roll!.disadvantage).not.toContain('Elder Champion');
      const elder = act(enc, use(AA, 'elder-champion')).encounter;
      // 10 Hit Points as each of its turns starts; his Boon of Fortitude adds his Constitution modifier.
      const next = after(elder, AA);
      expect(next.combatants[AA]!.hp).toBe(hp + 10 + sheetOf(AA, 20).abilityModifiers.con);
      // Swift Spells: the same spell takes the Bonus Action, and the Ogre saves with Disadvantage.
      expect(turnOptions(next, AA).spells.find((spell) => spell.spell === 'command')).toMatchObject({ time: 'bonus' });
      const swift = act(next, cast(AA, 'command', { targets: ['o1'], choice: 'halt' }), d20s([10, 10]));
      expect(swift.encounter.combatants[AA]!.turn).toMatchObject({ actions: 1, bonusUsed: true });
      expect(saveOf(swift).roll!.disadvantage).toContain('Elder Champion');
      // Its Channel Divinity as well.
      expect(saveOf(act(swift.encounter, use(AA, 'natures-wrath', { targets: ['o1'] }), d20s([10, 10]))).roll!.disadvantage).toContain('Elder Champion');
      // A minute, not ten.
      expect(elder.combatants[AA]!.effects.find((state) => state.id === 'elder-champion')!.until).toMatchObject({ turns: 10 });
    });
  });

  describe('Ranger', () => {
    const hunt = (level: number): Encounter => act(arena([pc(hero('nira', level)), monster('ogre', 'o1', 'near')]), cast('nira', 'hunters-mark', { targets: ['o1'] })).encounter;
    const shot = (level: number) => act(hunt(level), hit('nira', 'o1', 'longbow'), d20s([15, 15], 3));

    it("has Advantage against the creature under its Hunter's Mark at level 17 (Precise Hunter), and a d10 for the mark at level 20 (Foe Slayer)", () => {
      expect(eventsOf(shot(17).events, 'attack')[0]!.roll.advantage).toContain('Precise Hunter');
      expect(eventsOf(shot(16).events, 'attack')[0]!.roll.advantage).not.toContain('Precise Hunter');
      expect(parts(shot(20))).toContain("Hunter's Mark 1d10 force");
      expect(parts(shot(19))).toContain("Hunter's Mark 1d6 force");
    });

    it('has Blindsight out to 30 feet at level 18 (Feral Senses)', () => {
      expect(pc(hero('nira', 18)).senses).toMatchObject({ blindsight: 30 });
      expect(pc(hero('nira', 17)).senses?.blindsight).toBeUndefined();
    });
  });

  describe('Cleric', () => {
    const temple = (id: Parameters<typeof hero>[0], level: number): Encounter => {
      const enc = arena([pc(hero(id, level)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
      const at = enc.combatants.o1!.at!;
      stand(enc, id, at.x - 1, at.y);
      stand(enc, 'lira', at.x - 1, at.y + 1);
      return enc;
    };

    it('has Greater Divine Intervention on its sheet at level 20', () => {
      expect(sheetOf('maren', 20).features).toContain('greater-divine-intervention');
      expect(sheetOf('maren', 19).features).not.toContain('greater-divine-intervention');
    });

    it('heals with the highest number of each die as a Life Domain Cleric of level 17 (Supreme Healing)', () => {
      const healed = (level: number): number => {
        const enc = temple('maren', level);
        enc.combatants.lira!.hp = 1;
        return act(enc, cast('maren', 'cure-wounds', { slotLevel: 1, targets: ['lira'] }), d20s([], 1)).encounter.combatants.lira!.hp;
      };
      // 2d8: 16 in place of the 2 the dice show.
      expect(healed(17) - healed(16)).toBe(14);
      // Divine Spark, a Channel Divinity: 3d8 at level 17, 24 in place of 3.
      const sparked = (level: number): number => {
        const enc = temple('maren', level);
        enc.combatants.lira!.hp = 1;
        return act(enc, use('maren', 'divine-spark', { targets: ['lira'], choice: 'heal' }), d20s([], 1)).encounter.combatants.lira!.hp;
      };
      expect(sparked(17) - sparked(16)).toBe(21);
    });

    it('shines as a Light Domain Cleric of level 17, and its foes save badly against fire and radiance (Corona of Light)', () => {
      const ML = 'maren-light';
      const enc = temple(ML, 17);
      const uses = enc.combatants[ML]!.resources!['corona-of-light']!;
      expect(uses).toBe(sheetOf(ML, 17).abilityModifiers.wis);
      expect(optionOf(enc, ML, 'corona-of-light')).toEqual({ feature: 'corona-of-light', cost: 'action', uses });
      expect(optionOf(temple(ML, 16), ML, 'corona-of-light')).toBeUndefined();
      const lit = act(enc, use(ML, 'corona-of-light')).encounter;
      expect(lit.combatants[ML]).toMatchObject({ turn: { actions: 0 }, resources: { 'corona-of-light': uses - 1 } });
      expect(lit.lights).toEqual([{ source: 'corona-of-light', name: 'Corona of Light', bright: 60, dim: 30, carriedBy: ML, sun: true }]);
      const next = after(lit, ML);
      expect(saveOf(act(next, cast(ML, 'sacred-flame', { targets: ['o1'] }), d20s([10, 10], 3))).roll!.disadvantage).toContain('Corona of Light');
      expect(saveOf(act(next, use(ML, 'radiance-of-the-dawn'), d20s([10, 10], 3))).roll!.disadvantage).toContain('Corona of Light');
      expect(saveOf(act(next, cast(ML, 'bane', { targets: ['o1'] }), d20s([10, 10]))).roll!.disadvantage).not.toContain('Corona of Light');
      expect(saveOf(act(after(enc, ML), cast(ML, 'sacred-flame', { targets: ['o1'] }), d20s([10, 10], 3))).roll!.disadvantage).not.toContain('Corona of Light');
      // A minute, and the light goes out with it.
      let later = lit;
      for (let turn = 0; turn < 10; turn += 1) later = after(later, ML);
      expect(ids(later.combatants[ML]!.effects)).not.toContain('corona-of-light');
      expect(later.lights ?? []).toEqual([]);
    });

    it('resists weapons as a War Domain Cleric of level 17 (Avatar of Battle)', () => {
      const struck = (level: number) => eventsOf(act(until(temple('maren-war', level), 'o1'), hit('o1', 'maren-war', 'Greatclub'), d20s([19, 19], 4)).events, 'damage')[0]!;
      expect(struck(17).adjustments).toContain('resistance');
      expect(struck(16).adjustments ?? []).not.toContain('resistance');
    });

    it('shares its distraction and heals as the illusion ends, as a Trickery Domain Cleric of level 17 (Improved Duplicity)', () => {
      const MT = 'maren-trickery';
      const doubled = (level: number): Encounter => {
        const enc = temple(MT, level);
        const at = enc.combatants.o1!.at!;
        // The Cleric steps back, and the illusion stands where it stood: next to the Ogre and to Lira.
        stand(enc, MT, at.x - 5, at.y);
        enc.combatants.lira!.hp = 10;
        return act(enc, use(MT, 'invoke-duplicity', { at: { x: at.x - 1, y: at.y } })).encounter;
      };
      const chop = (level: number) => eventsOf(act(until(doubled(level), 'lira'), hit('lira', 'o1', 'greatsword'), d20s([12, 12], 3)).events, 'attack')[0]!.roll.advantage;
      expect(chop(17)).toContain('Improved Duplicity');
      expect(chop(16)).toEqual([]);
      // The Cleric itself, from where it is.
      const far = until(until(doubled(17), 'lira'), MT);
      expect(eventsOf(act(far, cast(MT, 'guiding-bolt', { slotLevel: 1, targets: ['o1'] }), d20s([12, 12], 3)).events, 'attack')[0]!.roll.advantage).toContain('Improved Duplicity');
      // A minute after it was made the illusion ends, and Lira, hurt worst beside it, has the Cleric's level in Hit Points back.
      const ending = (level: number): Encounter => {
        const enc = doubled(level);
        const state = enc.combatants[MT]!.effects.find((effect) => effect.id === 'invoke-duplicity')!;
        expect(state.until).toMatchObject({ turns: 10 });
        state.until!.turns = 1;
        return after(enc, MT);
      };
      expect(ids(ending(17).combatants[MT]!.effects)).not.toContain('invoke-duplicity');
      expect(ending(17).combatants.lira!.hp).toBe(27);
      expect(ending(16).combatants.lira!.hp).toBe(10);
    });
  });

  describe('Druid', () => {
    const grove = (level: number): Encounter => {
      const enc = arena([pc(hero('yaren', level)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
      enc.combatants.lira!.hp = 10;
      return enc;
    };

    it('casts spells in a Beast form at level 18 (Beast Spells)', () => {
      const shaped = (level: number): Encounter => after(act(grove(level), use('yaren', 'wild-shape', { choice: 'brown-bear' })).encounter, 'yaren');
      const word = cast('yaren', 'healing-word', { slotLevel: 1, targets: ['lira'] });
      const spoken = act(shaped(18), word, d20s([], 2));
      expect(spoken.encounter.combatants.lira!.hp).toBeGreaterThan(10);
      expect(spoken.encounter.combatants.yaren!.form).toMatchObject({ index: 'brown-bear' });
      expect(code(() => act(shaped(17), word, d20s([], 2)))).toBe('wild-shaped');
      // Not one that needs a costly component.
      const costly = knowing(hero('yaren', 18), 'revivify');
      const camp = arena([pc(costly), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
      const bear = after(act(camp, use('yaren', 'wild-shape', { choice: 'brown-bear' })).encounter, 'yaren');
      expect(code(() => act(bear, cast('yaren', 'revivify', { slotLevel: 3, targets: ['lira'] })))).toBe('wild-shaped');
    });

    it('has a use of Wild Shape as Initiative is rolled, and turns uses into a spell slot, at level 20 (Archdruid)', () => {
      const begun = (level: number, left: number) => {
        const yaren = hero('yaren', level);
        yaren.resourcesUsed['wild-shape'] = characterView(yaren, content).resources['wild-shape']! - left;
        return startEncounter({ zones: ZONES, combatants: [pc(yaren), monster('ogre', 'o1', 'near')], board: plain() }, d20s(Array(6).fill(10)));
      };
      expect(used(begun(20, 0))).toContain('archdruid');
      expect(begun(20, 0).encounter.combatants.yaren!.resources).toMatchObject({ 'wild-shape': 1 });
      expect(used(begun(20, 1))).not.toContain('archdruid');
      expect(begun(19, 0).encounter.combatants.yaren!.resources).toMatchObject({ 'wild-shape': 0 });

      // Nature Magician: two uses make a slot of level 4, once per Long Rest and without an action.
      const enc = grove(20);
      const shapes = enc.combatants.yaren!.resources!['wild-shape']!;
      const slots = [...enc.combatants.yaren!.slots!];
      expect(optionOf(enc, 'yaren', 'nature-magician')).toEqual({ feature: 'nature-magician', cost: 'free', uses: 1, choices: Array.from({ length: shapes }, (_, index) => String(index + 1)) });
      const made = act(enc, use('yaren', 'nature-magician', { choice: '2' })).encounter;
      expect(made.combatants.yaren).toMatchObject({ turn: { actions: 1, bonusUsed: false }, resources: { 'wild-shape': shapes - 2, 'nature-magician': 0 } });
      expect(made.combatants.yaren!.slots).toEqual(slots.map((left, index) => (index === 3 ? left + 1 : left)));
      expect(optionOf(made, 'yaren', 'nature-magician')).toBeUndefined();
      expect(code(() => act(made, use('yaren', 'nature-magician', { choice: '1' })))).toBe('no-uses');
      expect(code(() => act(enc, use('yaren', 'nature-magician', { choice: String(shapes + 1) })))).toBe('invalid-choice');
      expect(optionOf(grove(19), 'yaren', 'nature-magician')).toBeUndefined();
      expect(code(() => act(grove(19), use('yaren', 'nature-magician', { choice: '1' })))).toBe('no-feature');
    });
  });

  describe('Bard', () => {
    it('has two uses of Bardic Inspiration as Initiative is rolled at level 18 (Superior Inspiration)', () => {
      const begun = (level: number, left: number) => {
        const melis = hero('melis', level);
        melis.resourcesUsed['bardic-inspiration'] = characterView(melis, content).resources['bardic-inspiration']! - left;
        return startEncounter({ zones: ZONES, combatants: [pc(melis), monster('ogre', 'o1', 'near')], board: plain() }, d20s(Array(6).fill(10)));
      };
      expect(used(begun(18, 0))).toContain('superior-inspiration');
      expect(begun(18, 0).encounter.combatants.melis!.resources).toMatchObject({ 'bardic-inspiration': 2 });
      expect(begun(18, 1).encounter.combatants.melis!.resources).toMatchObject({ 'bardic-inspiration': 2 });
      expect(used(begun(18, 2))).not.toContain('superior-inspiration');
      expect(begun(17, 0).encounter.combatants.melis!.resources).toMatchObject({ 'bardic-inspiration': 0 });
    });

    it('has Words of Creation on its sheet at level 20', () => {
      expect(sheetOf('melis', 20).features).toContain('words-of-creation');
      expect(sheetOf('melis', 19).features).not.toContain('words-of-creation');
    });
  });

  describe('Sorcerer', () => {
    /** The Sorcerer, Lira next to it, and two Ogres. */
    const duel = (id: Parameters<typeof hero>[0], level: number, friend = 5): Encounter => {
      const enc = arena([pc(hero(id, level)), pc(hero('lira', friend)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'near')]);
      const at = enc.combatants[id]!.at!;
      stand(enc, 'lira', at.x, at.y + 1);
      return enc;
    };
    const spellOf = (enc: Encounter, id: string, spell: string) => turnOptions(enc, id).spells.find((option) => option.spell === spell);
    const points = (enc: Encounter, id: string): number => enc.combatants[id]!.resources!['sorcery-points']!;

    it('uses one Metamagic option on each of its turns for nothing while Innate Sorcery is active, at level 20 (Arcane Apotheosis)', () => {
      const awake = (level: number): Encounter => after(act(duel('kaan', level), use('kaan', 'innate-sorcery')).encounter, 'kaan');
      const enc = awake(20);
      const had = points(enc, 'kaan');
      expect(turnOptions(enc, 'kaan').metamagic).toMatchObject({ free: true });
      expect(turnOptions(awake(19), 'kaan').metamagic).not.toHaveProperty('free');
      expect(turnOptions(duel('kaan', 20), 'kaan').metamagic).not.toHaveProperty('free');
      // A Quickened Fire Bolt costs nothing; the Distant Ray of Frost after it costs its point.
      const quick = act(enc, cast('kaan', 'fire-bolt', { targets: ['o1'], metamagic: ['quickened-spell'] }), d20s([15, 15, 15], 3));
      expect(quick.encounter.combatants.kaan!.turn).toMatchObject({ bonusUsed: true, actions: 1 });
      expect(points(quick.encounter, 'kaan')).toBe(had);
      expect(turnOptions(quick.encounter, 'kaan').metamagic).not.toHaveProperty('free');
      const held = act(quick.encounter, cast('kaan', 'ray-of-frost', { targets: ['o1'], metamagic: ['distant-spell'] }), d20s([15, 15, 15], 3));
      expect(points(held.encounter, 'kaan')).toBe(had - 1);
      // On the next turn one is free again: Heightened Spell, paid when the save is rolled.
      const again = after(held.encounter, 'kaan');
      expect(points(act(again, cast('kaan', 'hold-monster', { targets: ['o2'], metamagic: ['heightened-spell'] }), d20s([10, 10, 10, 10])).encounter, 'kaan')).toBe(had - 1);
      // At level 19 the Quickened Spell costs 2 points.
      const paid = awake(19);
      expect(points(act(paid, cast('kaan', 'fire-bolt', { targets: ['o1'], metamagic: ['quickened-spell'] }), d20s([15, 15, 15], 3)).encounter, 'kaan')).toBe(points(paid, 'kaan') - 2);
      // With no Sorcery Points left the options are still offered, for one spell.
      const dry = awake(20);
      dry.combatants.kaan!.resources!['sorcery-points'] = 0;
      expect(spellOf(dry, 'kaan', 'fire-bolt')!.metamagic).toContain('quickened-spell');
      const free = act(dry, cast('kaan', 'fire-bolt', { targets: ['o1'], metamagic: ['quickened-spell'] }), d20s([15, 15, 15], 3));
      expect(points(free.encounter, 'kaan')).toBe(0);
      expect(code(() => act(free.encounter, cast('kaan', 'ray-of-frost', { targets: ['o1'], metamagic: ['distant-spell'] }), d20s([15, 15, 15], 3)))).toBe('no-points');
    });

    it('calls its dragon without a component, and once a day without a slot or Concentration, as a Draconic Sorcerer of level 18 (Dragon Companion)', () => {
      const known = (level: number) => characterView(hero('kaan', level), content).sheet.spells.find((spell) => spell.index === 'summon-dragon')!;
      expect(known(18)).toMatchObject({ freeCast: 'free-cast:summon-dragon', freeUnbound: true });
      expect(known(18)).not.toHaveProperty('components');
      expect(known(17)).toHaveProperty('components');
      expect(known(17)).not.toHaveProperty('freeCast');
      const enc = duel('kaan', 18);
      const slots = [...enc.combatants.kaan!.slots!];
      expect(spellOf(enc, 'kaan', 'summon-dragon')).toMatchObject({ free: true });
      const called = act(enc, cast('kaan', 'summon-dragon', { free: true, choice: 'fire' }));
      expect(called.encounter.combatants.kaan).toMatchObject({ slots, resources: { 'free-cast:summon-dragon': 0 } });
      expect(called.encounter.combatants.kaan!.concentration).toBeUndefined();
      expect(Object.values(called.encounter.combatants).filter((c) => c.masterId === 'kaan')).toHaveLength(1);
      // With a slot it is the spell as written: its caster concentrates.
      expect(act(enc, cast('kaan', 'summon-dragon', { slotLevel: 5, choice: 'fire' })).encounter.combatants.kaan!.concentration).toBe('summon-dragon');
    });

    it('takes on a form of shadow with its Innate Sorcery as a Shadow Sorcerer of level 18 (Umbral Form)', () => {
      const KS = 'kaan-shadow';
      const enc = duel(KS, 18);
      expect(optionOf(enc, KS, 'umbral-form')).toBeUndefined();
      expect(code(() => act(enc, use(KS, 'umbral-form')))).toBe('no-effect');
      const awake = act(enc, use(KS, 'innate-sorcery')).encounter;
      expect(optionOf(awake, KS, 'umbral-form')).toEqual({ feature: 'umbral-form', cost: 'free', uses: 1 });
      const dim = act(awake, use(KS, 'umbral-form')).encounter;
      expect(dim.combatants[KS]).toMatchObject({ turn: { actions: 1 }, resources: { 'umbral-form': 0 } });
      expect(ids(dim.combatants[KS]!.effects)).toContain('umbral-form');
      expect(code(() => act(dim, use(KS, 'umbral-form')))).toBe('running');
      // The Ogre's club: Resistance.
      const ogre = until(dim, 'o1');
      stand(ogre, KS, ogre.combatants.o1!.at!.x - 1, ogre.combatants.o1!.at!.y);
      expect(eventsOf(act(ogre, hit('o1', KS, 'Greatclub'), d20s([19, 19], 4)).events, 'damage')[0]!.adjustments).toContain('resistance');
      // It ends with the Innate Sorcery, a minute on.
      let later = dim;
      for (let turn = 0; turn < 10; turn += 1) later = after(later, KS);
      expect(ids(later.combatants[KS]!.effects)).not.toContain('innate-sorcery');
      expect(ids(later.combatants[KS]!.effects)).not.toContain('umbral-form');
      // Used up, it costs 6 Sorcery Points.
      const spent = structuredClone(awake);
      spent.combatants[KS]!.resources!['umbral-form'] = 0;
      expect(optionOf(spent, KS, 'umbral-form')).toMatchObject({ uses: 0 });
      expect(points(act(spent, use(KS, 'umbral-form')).encounter, KS)).toBe(points(spent, KS) - 6);
      expect(optionOf(act(duel(KS, 17), use(KS, 'innate-sorcery')).encounter, KS, 'umbral-form')).toBeUndefined();
    });

    it('chooses the surge of a spell once a day as a Wild Magic Sorcerer of level 18 (Tamed Surge)', () => {
      const KW = 'kaan-wild';
      const enc = duel(KW, 18);
      expect(turnOptions(enc, KW).surges).toEqual(TAMED_SURGES);
      expect(TAMED_SURGES).toHaveLength(24);
      expect(TAMED_SURGES).not.toContain('lucky-restoration');
      expect(turnOptions(duel(KW, 17), KW)).not.toHaveProperty('surges');
      // The spells it can ride on say so: Sorcerer spells cast with a slot.
      expect(spellOf(enc, KW, 'magic-missile')).toMatchObject({ surge: true });
      expect(spellOf(enc, KW, 'fire-bolt')).not.toHaveProperty('surge');
      expect(spellOf(duel(KW, 17), KW, 'magic-missile')).not.toHaveProperty('surge');
      const missile = (surge: (typeof TAMED_SURGES)[number] | 'lucky-restoration', extra: object = { slotLevel: 1 }) => cast(KW, 'magic-missile', { targets: ['o1', 'o1', 'o1'], ...extra, surge });
      const tamed = act(enc, missile('resist-all'), d20s([], 2));
      // The ninth row of the table: its first face is 33.
      expect(eventsOf(tamed.events, 'feature').find((event) => event.feature === 'tamed-surge')).toMatchObject({ combatantId: KW, roll: 33 });
      expect(used(tamed)).not.toContain('wild-magic-surge');
      // The log tells the row that was picked, as it tells a row that was rolled.
      expect(describeCombatEvents(tamed.events, tamed.encounter, 'en').find((line) => line.includes('Tamed Surge'))).toMatch(/^Kaan picks from the table with Tamed Surge: .*Resistance/);
      expect(ids(tamed.encounter.combatants[KW]!.effects)).toContain('surge-resistance');
      expect(tamed.encounter.combatants[KW]!.resources).toMatchObject({ 'tamed-surge': 0 });
      expect(turnOptions(tamed.encounter, KW)).not.toHaveProperty('surges');
      expect(code(() => act(after(tamed.encounter, KW), missile('resist-all'), d20s([], 2)))).toBe('invalid-surge');
      expect(code(() => act(enc, missile('lucky-restoration'), d20s([], 2)))).toBe('invalid-surge');
      expect(code(() => act(enc, cast(KW, 'fire-bolt', { targets: ['o1'], surge: 'resist-all' }), d20s([15], 2)))).toBe('invalid-surge');
      expect(code(() => act(duel(KW, 17), missile('resist-all'), d20s([], 2)))).toBe('invalid-surge');
    });

    it('calls spirits of order that heal and end spells as a Clockwork Sorcerer of level 18 (Clockwork Cavalcade)', () => {
      const KC = 'kaan-clockwork';
      const hurt = (level: number): Encounter => {
        const enc = duel(KC, level, 20);
        enc.combatants.lira!.hp = 1;
        enc.combatants[KC]!.hp -= 30;
        // A spell of level 2 holds Lira, and one of level 7 blinds her.
        enc.combatants.lira!.conditions.push({ id: 'paralyzed', source: 'hold-person', sourceId: 'o1', origin: { spell: 'hold-person', level: 2 } }, { id: 'blinded', source: 'prismatic-spray', sourceId: 'o1', origin: { spell: 'prismatic-spray', level: 7 } });
        return enc;
      };
      const enc = hurt(18);
      expect(optionOf(enc, KC, 'clockwork-cavalcade')).toEqual({ feature: 'clockwork-cavalcade', cost: 'action', uses: 1, targets: ['lira'], range: 30 });
      expect(optionOf(hurt(17), KC, 'clockwork-cavalcade')).toBeUndefined();
      const called = act(enc, use(KC, 'clockwork-cavalcade', { targets: ['lira'] }));
      // 100 Hit Points, to the one hurt worst first: all of them go to Lira.
      expect(called.encounter.combatants.lira!.hp).toBe(101);
      expect(called.encounter.combatants[KC]!.hp).toBe(enc.combatants[KC]!.hp);
      expect(ids(called.encounter.combatants.lira!.conditions)).toEqual(['blinded']);
      expect(called.encounter.combatants[KC]).toMatchObject({ turn: { actions: 0 }, resources: { 'clockwork-cavalcade': 0 } });
      // Without a creature named, nothing is dispelled.
      expect(ids(act(enc, use(KC, 'clockwork-cavalcade')).encounter.combatants.lira!.conditions)).toEqual(['paralyzed', 'blinded']);
      // Used up, it costs 7 Sorcery Points.
      const next = after(called.encounter, KC);
      next.combatants[KC]!.hp -= 5;
      expect(optionOf(next, KC, 'clockwork-cavalcade')).toMatchObject({ uses: 0 });
      expect(points(act(next, use(KC, 'clockwork-cavalcade')).encounter, KC)).toBe(points(next, KC) - 7);
    });
  });

  describe('Warlock', () => {
    it('has every Pact Magic slot back from Magical Cunning at level 20 (Eldritch Master), and a level 9 arcanum from level 17', () => {
      const rite = (level: number): number[] => {
        const zehra = hero('zehra', level);
        zehra.slotsUsed = [0, 0, 0, 0, 4];
        return act(freeEncounter([pc(zehra)]), use('zehra', 'magical-cunning')).encounter.combatants.zehra!.slots!;
      };
      expect(rite(20)).toEqual([0, 0, 0, 0, 4]);
      expect(rite(19)).toEqual([0, 0, 0, 0, 2]);
      const spells = (level: number) => characterView(hero('zehra', level), content).sheet.spells;
      expect(spells(17).find((spell) => spell.index === 'power-word-kill')).toMatchObject({ level: 9, freeCast: 'free-cast:power-word-kill' });
      expect(spells(16).map((spell) => spell.index)).not.toContain('power-word-kill');
      expect(levelUpChoices(hero('zehra', 16).build)).toContain('mysticArcana');
    });
  });

  describe('Wizard', () => {
    const study = (level: number): Encounter => arena([pc(hero('tavi', level)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'near')]);
    const spellOf = (enc: Encounter, spell: string) => turnOptions(enc, 'tavi').spells.find((option) => option.spell === spell);
    const codes = (build: object, level: number): string[] => validateBuild({ ...hero('tavi', level).build, ...build }, content).map((issue) => issue.code);

    it('casts a level 1 and a level 2 spell of its book at will from level 18 (Spell Mastery)', () => {
      const known = (level: number, index: string) => characterView(hero('tavi', level), content).sheet.spells.find((spell) => spell.index === index)!;
      expect(known(18, 'magic-missile')).toMatchObject({ atWill: 'any' });
      expect(known(18, 'scorching-ray')).toMatchObject({ atWill: 'any' });
      expect(known(17, 'magic-missile')).not.toHaveProperty('atWill');
      const enc = study(18);
      const slots = [...enc.combatants.tavi!.slots!];
      expect(spellOf(enc, 'magic-missile')).toMatchObject({ free: true });
      const darts = act(enc, cast('tavi', 'magic-missile', { free: true, targets: ['o1', 'o1', 'o1'] }), d20s([], 2));
      expect(eventsOf(darts.events, 'damage')).toHaveLength(3);
      expect(darts.encounter.combatants.tavi!.slots).toEqual(slots);
      // Again on the next turn, and the other one after it.
      const next = after(darts.encounter, 'tavi');
      expect(act(next, cast('tavi', 'scorching-ray', { free: true, targets: ['o1', 'o1', 'o1'] }), d20s([15, 15, 15], 2)).encounter.combatants.tavi!.slots).toEqual(slots);
      // A higher level asks for the slot.
      expect(act(enc, cast('tavi', 'magic-missile', { slotLevel: 3, targets: ['o1', 'o1', 'o1', 'o1', 'o1'] }), d20s([], 2)).encounter.combatants.tavi!.slots![2]).toBe(slots[2]! - 1);

      // A Long Rest replaces one of the two with another spell of the book of the same level, and not both.
      const tavi = hero('tavi', 18);
      const other = (level: number, not: string): string =>
        tavi.build.spellbook!.find((index) => index !== not && content.spell(index)?.level === level && content.spell(index)?.castingTime === 'action')!;
      expect(() => changeRestChoices(tavi, content, { spellMastery: [other(1, 'magic-missile'), 'scorching-ray'] })).toThrow(/after a rest/);
      const rested = longRest(tavi, content).character;
      expect(rested.restChoices).toContain('spellMastery');
      expect(longRest(hero('tavi', 17), content).character.restChoices ?? []).not.toContain('spellMastery');
      expect(() => changeRestChoices(rested, content, { spellMastery: [other(1, 'magic-missile'), other(2, 'scorching-ray')] })).toThrow(/one Spell Mastery spell/);
      expect(() => changeRestChoices(rested, content, { spellMastery: ['magic-missile', other(1, 'magic-missile')] })).toThrow(/level 1 spell and a level 2 spell/);
      const studied = changeRestChoices(rested, content, { spellMastery: [other(1, 'magic-missile'), 'scorching-ray'] });
      const sheet = characterView(studied, content).sheet;
      expect(sheet.spells.find((spell) => spell.index === other(1, 'magic-missile'))).toMatchObject({ atWill: 'any' });
      expect(sheet.spells.find((spell) => spell.index === 'magic-missile') ?? {}).not.toHaveProperty('atWill');
      expect(studied.restChoices ?? []).not.toContain('spellMastery');

      // The choice comes at level 18 and is checked: a level 1 and a level 2 spell of the book that take an action.
      expect(levelUpChoices(hero('tavi', 17).build)).toContain('spellMastery');
      expect(levelUpChoices(hero('tavi', 18).build)).not.toContain('spellMastery');
      expect(codes({}, 18)).toEqual([]);
      expect(codes({ spellMastery: ['shield', 'scorching-ray'] }, 18)).toEqual(['spell-mastery']);
      expect(codes({ spellMastery: ['scorching-ray', 'magic-missile'] }, 18)).toEqual(['spell-mastery']);
      expect(codes({ spellMastery: ['magic-missile', 'web'] }, 18)).toEqual(['spell-mastery']);
      expect(codes({ spellMastery: undefined }, 18)).toEqual(['spell-mastery']);
      expect(codes({ spellMastery: ['magic-missile', 'scorching-ray'] }, 17)).toEqual(['spell-mastery-unused']);
    });

    it('casts each of two level 3 spells once between rests without a slot at level 20 (Signature Spells)', () => {
      const view = characterView(hero('tavi', 20), content);
      expect(view.sheet.spells.find((spell) => spell.index === 'fireball')).toMatchObject({ freeCast: 'signature-spell-1' });
      expect(view.sheet.spells.find((spell) => spell.index === 'haste')).toMatchObject({ freeCast: 'signature-spell-2' });
      expect(view.resources).toMatchObject({ 'signature-spell-1': 1, 'signature-spell-2': 1 });
      const enc = study(20);
      const slots = [...enc.combatants.tavi!.slots!];
      expect(spellOf(enc, 'haste')).toMatchObject({ free: true });
      const quick = act(enc, cast('tavi', 'haste', { free: true, targets: ['tavi'] }));
      expect(quick.encounter.combatants.tavi).toMatchObject({ slots, resources: { 'signature-spell-2': 0, 'signature-spell-1': 1 } });
      expect(spellOf(after(quick.encounter, 'tavi'), 'haste')).toMatchObject({ free: false });
      expect(code(() => act(after(quick.encounter, 'tavi'), cast('tavi', 'haste', { free: true, targets: ['tavi'] })))).toBe('no-uses');
      // A Short Rest brings the casting back.
      const tired = applyCombatant(hero('tavi', 20), quick.encounter.combatants.tavi!);
      expect(tired.resourcesUsed['signature-spell-2']).toBe(1);
      expect(shortRest(tired, content, noDice).character.resourcesUsed['signature-spell-2'] ?? 0).toBe(0);

      expect(levelUpChoices(hero('tavi', 19).build)).toContain('signatureSpells');
      expect(codes({ signatureSpells: ['fireball', 'fireball'] }, 20)).toEqual(['signature-spells']);
      expect(codes({ signatureSpells: ['fireball', 'banishment'] }, 20)).toEqual(['signature-spells']);
      expect(codes({ signatureSpells: ['fireball', 'counterspell'] }, 20)).toEqual(['signature-spells']);
      expect(codes({ signatureSpells: ['fireball', 'haste'] }, 19)).toEqual(['signature-spells-unused']);
    });
  });

  describe('Epic Boons', () => {
    type Boon = NonNullable<CharacterBuild['feats']>[number];
    /** The problems of a sample character whose last feat is this one. */
    const codes = (base: Parameters<typeof custom>[0], feat: Boon, level = 19): string[] => {
      const build = hero(base, level).build;
      return validateBuild({ ...build, feats: [...build.feats!.slice(0, -1), feat] }, content).map((issue) => issue.code);
    };
    /** A sample character of level 19 with this boon in place of its own. */
    const blessed = (base: Parameters<typeof custom>[0], feat: Boon, level = 19): Character => {
      const feats: Boon[] = [];
      feats[hero(base, level).build.feats!.length - 1] = feat;
      return custom(base, level, { feats });
    };

    it('come with the feat of level 19, and take an ability score past 20', () => {
      for (const id of ['lira', 'doran', 'tavi', 'zehra'] as const) expect(levelUpChoices(hero(id, 18).build), id).toContain('feats');
      expect(sheetOf('lira', 19).feats).toContain('boon-of-combat-prowess');
      // Tavi's Intelligence is 20 from level 8 on: the boon makes it 21, which no other feat does.
      expect(sheetOf('tavi', 18).abilities.int).toBe(20);
      expect(sheetOf('tavi', 19).abilities.int).toBe(21);
      expect(sheetOf('tavi', 19).featAbilities['boon-of-spell-recall']).toBe('int');
      expect(codes('tavi', { id: 'telekinetic', ability: 'int' })).toEqual(['asi-cap']);
      expect(codes('tavi', { id: 'ability-score-improvement', increases: { int: 1, con: 1 } })).toEqual(['asi-cap']);
      expect(codes('tavi', { id: 'ability-score-improvement', increases: { con: 2 } })).toEqual([]);
      // A boon is for the feat of level 19, and asks what its text asks.
      expect(codes('lira', { id: 'boon-of-combat-prowess', ability: 'str' }, 16)).toEqual(['feat-prerequisite']);
      expect(codes('korg', { id: 'boon-of-irresistible-offense', ability: 'con' })).toEqual(['feat-ability']);
      expect(codes('lira', { id: 'boon-of-spell-recall', ability: 'int' })).toEqual(['feat-prerequisite']);
      expect(codes('zehra', { id: 'boon-of-energy-resistance', ability: 'cha', damageTypes: ['cold'] })).toEqual(['feat-damage-type']);
      expect(codes('zehra', { id: 'boon-of-energy-resistance', ability: 'cha', damageTypes: ['cold', 'cold'] })).toEqual(['feat-damage-type']);
      expect(codes('zehra', { id: 'boon-of-energy-resistance', ability: 'cha', damageTypes: ['cold', 'force' as 'fire'] })).toEqual(['feat-damage-type']);
      expect(codes('melis', { id: 'boon-of-skill', ability: 'cha', expertise: 'performance' })).toEqual(['feat-expertise']);
      for (const id of ['lira', 'doran', 'maren', 'tavi', 'korg', 'suna', 'aldric', 'nira', 'melis', 'yaren', 'kaan', 'zehra'] as const) {
        expect(validateBuild(hero(id, 19).build, content), id).toEqual([]);
      }
    });

    it('turns a miss into a hit once until its next turn starts (Combat Prowess, Peerless Aim)', () => {
      const enc = arena([pc(hero('lira', 19)), monster('ogre', 'o1', 'near')]);
      // (A Champion spends her Heroic Inspiration on the miss first: the second 1 is that reroll.)
      const first = act(enc, hit('lira', 'o1', 'greatsword'), d20s([1, 1]));
      expect(used(first)).toContain('peerless-aim');
      expect(eventsOf(first.events, 'attack')[0]).toMatchObject({ hit: true, critical: false });
      expect(eventsOf(first.events, 'damage')).toHaveLength(1);
      const second = act(first.encounter, hit('lira', 'o1', 'greatsword'), d20s([1]));
      expect(used(second)).not.toContain('peerless-aim');
      expect(eventsOf(second.events, 'attack')[0]).toMatchObject({ hit: false });
      // Her next turn brings it back.
      // (Studied Attacks gives her Advantage after the miss: two dice, and two more for the Heroic Inspiration.)
      const again = act(after(second.encounter, 'lira'), hit('lira', 'o1', 'greatsword'), d20s([1, 1, 1, 1]));
      expect(eventsOf(again.events, 'attack')[0]).toMatchObject({ hit: true });
      expect(used(act(arena([pc(hero('lira', 18)), monster('ogre', 'o1', 'near')]), hit('lira', 'o1', 'greatsword'), d20s([1, 1])))).not.toContain('peerless-aim');
    });

    it('teleports up to 30 feet after the Attack action or a spell that takes an action (Dimensional Travel, Blink Steps)', () => {
      const enc = arena([pc(hero('kaan', 19)), monster('ogre', 'o1', 'far')]);
      expect(optionOf(enc, 'kaan', 'blink-steps')).toBeUndefined();
      expect(code(() => act(enc, use('kaan', 'blink-steps', { at: enc.combatants.kaan!.at! })))).toBe('no-effect');
      const cast1 = act(enc, cast('kaan', 'fire-bolt', { targets: ['o1'] }), d20s([15, 15], 2)).encounter;
      expect(optionOf(cast1, 'kaan', 'blink-steps')).toMatchObject({ cost: 'free', teleport: { feet: 30, sight: true } });
      const from = cast1.combatants.kaan!.at!;
      expect(code(() => act(cast1, use('kaan', 'blink-steps', { at: { x: from.x, y: from.y + 8 } })))).not.toBe('no error');
      const blinked = act(cast1, use('kaan', 'blink-steps', { at: { x: from.x, y: from.y + 6 } }));
      expect(blinked.encounter.combatants.kaan!.at).toEqual({ x: from.x, y: from.y + 6 });
      expect(blinked.encounter.combatants.kaan!.turn.movement).toBe(cast1.combatants.kaan!.turn.movement);
      expect(optionOf(blinked.encounter, 'kaan', 'blink-steps')).toBeUndefined();
      expect(code(() => act(blinked.encounter, use('kaan', 'blink-steps', { at: from })))).toBe('no-effect');
      // The Attack action opens it as well.
      const armed = arena([pc(blessed('lira', { id: 'boon-of-dimensional-travel', ability: 'str' })), monster('ogre', 'o1', 'near')]);
      expect(optionOf(act(armed, hit('lira', 'o1', 'greatsword'), d20s([15])).encounter, 'lira', 'blink-steps')).toBeDefined();
      expect(optionOf(act(armed, { type: 'action', actorId: 'lira', action: 'dodge' }).encounter, 'lira', 'blink-steps')).toBeUndefined();
    });

    it('takes 2d4 off an attack roll that hits by a little, once a fight (Fate, Improve Fate)', () => {
      const enc = arena([pc(hero('maren', 19)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
      expect(enc.combatants.maren!.resources).toMatchObject({ 'improve-fate': 1 });
      const ogres = until(enc, 'o1');
      // The Ogre's +6 meets Lira's Armor Class exactly: two 2s on the d4s turn the blow.
      const face = ogres.combatants.lira!.ac - 6;
      const turned = act(ogres, hit('o1', 'lira', 'Greatclub'), d20s([face], 2));
      expect(used(turned)).toContain('improve-fate');
      expect(eventsOf(turned.events, 'attack')[0]).toMatchObject({ hit: false, roll: { total: face + 6 - 4 } });
      expect(turned.encounter.combatants.maren).toMatchObject({ reactionUsed: false, resources: { 'improve-fate': 0 } });
      const next = act(after(turned.encounter, 'o1'), hit('o1', 'lira', 'Greatclub'), d20s([face], 2));
      expect(eventsOf(next.events, 'attack')[0]).toMatchObject({ hit: true });
      // A blow that lands by more than the dice are likely to take is left alone; so is every blow when it is switched off.
      expect(used(act(ogres, hit('o1', 'lira', 'Greatclub'), d20s([face + 5], 2)))).not.toContain('improve-fate');
      expect(used(act(without(ogres, 'maren', 'improve-fate'), hit('o1', 'lira', 'Greatclub'), d20s([face], 2)))).not.toContain('improve-fate');
      // Rolling Initiative or a Short Rest brings it back.
      const spent = applyCombatant(hero('maren', 19), turned.encounter.combatants.maren!);
      expect(spent.resourcesUsed['improve-fate']).toBe(1);
      expect(arena([pc(spent), monster('ogre', 'o1', 'near')]).combatants.maren!.resources).toMatchObject({ 'improve-fate': 1 });
      expect(shortRest(spent, content, noDice).character.resourcesUsed['improve-fate'] ?? 0).toBe(0);
    });

    it('cuts through Resistance and strikes harder on a 20 (Irresistible Offense)', () => {
      const pit = (level: number): Encounter => {
        const enc = arena([pc(hero('korg', level)), monster('ogre', 'o1', 'near')]);
        enc.combatants.o1!.resistances = ['slashing'];
        return enc;
      };
      const axe = (level: number, face: number) => act(pit(level), hit('korg', 'o1', 'greataxe'), d20s([face], 3));
      expect(eventsOf(axe(19, 15).events, 'damage')[0]!.adjustments).not.toContain('resistance');
      expect(eventsOf(axe(18, 15).events, 'damage')[0]!.adjustments).toContain('resistance');
      // Overwhelming Strike: the Strength score the boon raised, as Slashing damage.
      const str = sheetOf('korg', 19).abilities.str;
      expect(str).toBe(sheetOf('korg', 18).abilities.str + 1);
      expect(parts(axe(19, 20))).toContain(`Overwhelming Strike ${str} slashing`);
      expect(parts(axe(19, 19)).join()).not.toContain('Overwhelming Strike');
      expect(parts(axe(18, 20)).join()).not.toContain('Overwhelming Strike');
    });

    it('keeps a slot of level 1 to 4 when a d4 shows its level (Spell Recall, Free Casting)', () => {
      const enc = arena([pc(hero('tavi', 19)), monster('ogre', 'o1', 'far')]);
      const slots = [...enc.combatants.tavi!.slots!];
      const missiles = (slotLevel: number, die: number) => act(enc, cast('tavi', 'magic-missile', { slotLevel, targets: Array(slotLevel + 2).fill('o1') }), d20s([], die));
      const kept = missiles(1, 1);
      expect(used(kept)).toContain('free-casting');
      expect(kept.encounter.combatants.tavi!.slots).toEqual(slots);
      const gone = missiles(1, 2);
      expect(used(gone)).not.toContain('free-casting');
      expect(gone.encounter.combatants.tavi!.slots![0]).toBe(slots[0]! - 1);
      expect(missiles(3, 3).encounter.combatants.tavi!.slots).toEqual(slots);
      // A slot of level 5 is never kept, and nobody without the boon rolls the die.
      expect(missiles(5, 4).encounter.combatants.tavi!.slots![4]).toBe(slots[4]! - 1);
      const plainer = arena([pc(hero('tavi', 18)), monster('ogre', 'o1', 'far')]);
      expect(act(plainer, cast('tavi', 'magic-missile', { slotLevel: 1, targets: ['o1', 'o1', 'o1'] }), d20s([], 1)).encounter.combatants.tavi!.slots![0]).toBe(plainer.combatants.tavi!.slots![0]! - 1);
    });

    it('hides in Dim Light until it acts, and shrugs off half of what hurts it there (Night Spirit)', () => {
      const bright = arena([pc(hero('doran', 19)), monster('ogre', 'o1', 'near')]);
      const dim: Encounter = { ...bright, light: 'dim' };
      expect(optionOf(bright, 'doran', 'merge-with-shadows')).toBeUndefined();
      expect(code(() => act(bright, use('doran', 'merge-with-shadows')))).toBe('no-shadows');
      expect(optionOf(dim, 'doran', 'merge-with-shadows')).toMatchObject({ cost: 'bonus' });
      const merged = act(dim, use('doran', 'merge-with-shadows')).encounter;
      expect(merged.combatants.doran!.conditions.map((state) => `${state.id} ${state.source}`)).toContain('invisible merge-with-shadows');
      expect(merged.combatants.doran!.turn.bonusUsed).toBe(true);
      expect(optionOf(merged, 'doran', 'merge-with-shadows')).toBeUndefined();
      // The attack that ends it is still made unseen; after it the shadows are gone.
      const stab = act(merged, hit('doran', 'o1', 'shortsword'), d20s([12, 12], 2));
      expect(mode(stab)).toBe('advantage');
      expect(ids(stab.encounter.combatants.doran!.conditions)).not.toContain('invisible');
      expect(ids(stab.encounter.combatants.doran!.effects)).not.toContain('merge-with-shadows');
      // It outlasts the turn, and a Reaction ends it: Uncanny Dodge against the Ogre's club.
      const waiting = until(merged, 'o1');
      expect(ids(waiting.combatants.doran!.conditions)).toContain('invisible');
      const clubbed = act(waiting, hit('o1', 'doran', 'Greatclub'), d20s([19, 19], 8));
      expect(used(clubbed)).toContain('uncanny-dodge');
      expect(ids(clubbed.encounter.combatants.doran!.conditions)).not.toContain('invisible');
      // Shadowy Form: Resistance in Dim Light or Darkness, not in Bright Light, and never to Radiant damage.
      const blow = (enc: Encounter) => eventsOf(act(until(enc, 'o1'), hit('o1', 'doran', 'Greatclub'), d20s([19, 19], 4)).events, 'damage')[0]!;
      expect(blow(dim).adjustments).toContain('resistance');
      expect(blow(bright).adjustments).not.toContain('resistance');
    });

    it('sees truly out to 60 feet (Truesight)', () => {
      expect(pc(hero('nira', 19)).senses).toMatchObject({ truesight: 60 });
      expect(pc(hero('nira', 18)).senses?.truesight).toBeUndefined();
    });

    it('resists two kinds of energy and sends one back at an enemy with its Reaction (Energy Resistance)', () => {
      expect(sheetOf('zehra', 19).resistances).toEqual(expect.arrayContaining(['cold', 'lightning']));
      expect(sheetOf('zehra', 19).energyResistances).toEqual(['cold', 'lightning']);
      expect(sheetOf('zehra', 18).energyResistances).toBeUndefined();
      const enc = arena([foe(hero('tavi', 5)), pc(hero('zehra', 19))]);
      const hp = enc.combatants.tavi!.hp;
      // Ray of Frost hits; Tavi fails the Dexterity save against what comes back: 2d12 + her Constitution modifier, Cold.
      const frost = act(enc, cast('tavi', 'ray-of-frost', { targets: ['zehra'] }), d20s([15, 2], 3));
      expect(used(frost)).toContain('energy-redirection');
      expect(eventsOf(frost.events, 'damage')[0]!.adjustments).toContain('resistance');
      expect(parts(frost, 1)).toEqual(['Energy Redirection 2d12+' + sheetOf('zehra', 19).abilityModifiers.con + ' cold']);
      expect(frost.encounter.combatants.tavi!.hp).toBe(hp - 6 - sheetOf('zehra', 19).abilityModifiers.con);
      expect(frost.encounter.combatants.zehra!.reactionUsed).toBe(true);
      // A save made sends nothing; Fire is not one of the two kinds; switched off, nothing is sent.
      const dodged = act(enc, cast('tavi', 'ray-of-frost', { targets: ['zehra'] }), d20s([15, 19], 3));
      expect(used(dodged)).toContain('energy-redirection');
      expect(dodged.encounter.combatants.tavi!.hp).toBe(hp);
      expect(used(act(enc, cast('tavi', 'fire-bolt', { targets: ['zehra'] }), d20s([15, 2], 3)))).not.toContain('energy-redirection');
      expect(used(act(without(enc, 'zehra', 'energy-redirection'), cast('tavi', 'ray-of-frost', { targets: ['zehra'] }), d20s([15, 2], 3)))).not.toContain('energy-redirection');
    });

    it('takes two other kinds of energy after a Long Rest (Energy Resistance)', () => {
      // (The same rest lets a Wizard study its book: see Spell Mastery.)
      const zehra = hero('zehra', 19);
      expect(() => changeRestChoices(zehra, content, { energyResistances: ['fire', 'acid'] })).toThrow(/after a rest/);
      expect(shortRest(zehra, content, noDice).character.restChoices ?? []).not.toContain('energyResistances');
      const rested = longRest(zehra, content).character;
      expect(rested.restChoices).toContain('energyResistances');
      expect(longRest(hero('zehra', 18), content).character.restChoices ?? []).not.toContain('energyResistances');
      // Two of the Boon's list, and not one twice.
      for (const types of [['fire'], ['fire', 'fire'], ['fire', 'force']]) expect(() => changeRestChoices(rested, content, { energyResistances: types as ['fire'] })).toThrow(/choose 2 different types/);
      const changed = changeRestChoices(rested, content, { energyResistances: ['fire', 'acid'] });
      const sheet = characterView(changed, content).sheet;
      expect(sheet.energyResistances).toEqual(['fire', 'acid']);
      expect(sheet.resistances).toEqual(expect.arrayContaining(['fire', 'acid']));
      expect(sheet.resistances).not.toContain('lightning');
      expect(changed.restChoices ?? []).not.toContain('energyResistances');
      expect(() => changeRestChoices(changed, content, { energyResistances: ['cold', 'acid'] })).toThrow(/after a rest/);
      // Energy Redirection answers the new kinds, and no longer the old ones.
      const enc = arena([foe(hero('tavi', 5)), pc(changed)]);
      expect(used(act(enc, cast('tavi', 'fire-bolt', { targets: ['zehra'] }), d20s([15, 2], 3)))).toContain('energy-redirection');
      expect(used(act(enc, cast('tavi', 'ray-of-frost', { targets: ['zehra'] }), d20s([15, 2], 3)))).not.toContain('energy-redirection');
      // The next Long Rest opens the choice again; the types without the Boon are an error of the build.
      expect(longRest(changed, content).character.restChoices).toContain('energyResistances');
      expect(validateBuild({ ...hero('zehra', 18).build, energyResistances: ['fire', 'acid'] }, content).map((issue) => issue.code)).toContain('energy-resistance-unused');
    });

    it('has the table change those kinds after a Long Rest, and says so in the log', () => {
      const save = unsavedParty();
      const log = new EventLog(save);
      const game = new Game({ log, rng: seededRng(4), store: new GameStore(save), language: 'en' });
      const id = game.createCharacter(hero('zehra', 19).build).id;
      expect(() => game.restChoice(id, { energyResistances: ['fire', 'acid'] })).toThrow(/after a rest/);
      const told = game.longRest().join(' ');
      expect(told).not.toContain('Boon of Energy Resistance');
      expect(game.views()[0]!.restChoices).toContain('energyResistances');
      game.restChoice(id, { energyResistances: ['fire', 'acid'] });
      expect(game.views()[0]!.sheet.energyResistances).toEqual(['fire', 'acid']);
      expect(game.views()[0]!.restChoices ?? []).not.toContain('energyResistances');
      expect(JSON.stringify(log.recent(1)[0])).toContain('Boon of Energy Resistance: Fire, Acid');
    });

    it('has 40 more Hit Points and gains its Constitution modifier with healing, once a round (Fortitude)', () => {
      const other = blessed('aldric', { id: 'boon-of-truesight', ability: 'con' });
      expect(sheetOf('aldric', 19).hpMax).toBe(characterView(other, content).sheet.hpMax + 40);
      const con = sheetOf('aldric', 19).abilityModifiers.con;
      const enc = arena([pc(hero('aldric', 19)), pc(hero('maren', 9)), monster('ogre', 'o1', 'far')]);
      enc.combatants.aldric!.hp -= 100;
      const hp = enc.combatants.aldric!.hp;
      const touched = act(enc, use('aldric', 'lay-on-hands', { targets: ['aldric'], amounts: [10] }));
      expect(touched.encounter.combatants.aldric!.hp).toBe(hp + 10 + con);
      // Maren's Cure Wounds in the same round adds nothing more; after his next turn starts it does again.
      const cured = act(until(touched.encounter, 'maren'), cast('maren', 'cure-wounds', { targets: ['aldric'] }), d20s([], 2));
      const dice = eventsOf(cured.events, 'heal')[0]!.amount;
      const later = act(after(after(cured.encounter, 'aldric'), 'maren'), cast('maren', 'cure-wounds', { targets: ['aldric'] }), d20s([], 2));
      expect(eventsOf(later.events, 'heal')[0]!.amount).toBe(dice + con);
    });

    it('stays up at 1 Hit Point once a day, and heals from a pool of ten d10s (Recovery)', () => {
      expect(characterView(hero('yaren', 19), content).resources).toMatchObject({ 'last-stand': 1, 'recover-vitality': 10 });
      const enc = arena([pc(hero('yaren', 19)), monster('ogre', 'o1', 'near')]);
      const half = Math.floor(enc.combatants.yaren!.hpMax / 2);
      enc.combatants.yaren!.hp = 5;
      const stood = act(until(enc, 'o1'), hit('o1', 'yaren', 'Greatclub'), d20s([19], 4));
      expect(used(stood)).toContain('last-stand');
      expect(stood.encounter.combatants.yaren).toMatchObject({ hp: 1 + half, resources: { 'last-stand': 0 } });
      expect(ids(stood.encounter.combatants.yaren!.conditions)).not.toContain('unconscious');
      const again = structuredClone(stood.encounter);
      again.combatants.yaren!.hp = 5;
      expect(act(after(again, 'o1'), hit('o1', 'yaren', 'Greatclub'), d20s([19], 4)).encounter.combatants.yaren!.hp).toBe(0);
      // Recover Vitality: a Bonus Action, as many of the d10s as she asks for.
      const hurt = until(stood.encounter, 'yaren');
      expect(optionOf(hurt, 'yaren', 'recover-vitality')).toMatchObject({ cost: 'bonus', uses: 10, choices: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] });
      const better = act(hurt, use('yaren', 'recover-vitality', { choice: '3' }), d20s([], 4));
      expect(better.encounter.combatants.yaren).toMatchObject({ hp: hurt.combatants.yaren!.hp + 12, resources: { 'recover-vitality': 7 } });
      expect(better.encounter.combatants.yaren!.turn.bonusUsed).toBe(true);
      expect(code(() => act(hurt, use('yaren', 'recover-vitality', { choice: '11' })))).toBe('invalid-choice');
      expect(optionOf(arena([pc(hero('yaren', 19)), monster('ogre', 'o1', 'near')]), 'yaren', 'recover-vitality')).toBeUndefined();
    });

    it('is proficient in every skill, with Expertise in one more (Skill)', () => {
      const sheet = sheetOf('melis', 19);
      expect(sheet.skillProficiencies).toHaveLength(18);
      expect(sheet.skillExpertise).toContain('medicine');
      expect(sheetOf('melis', 18).skillProficiencies.length).toBeLessThan(18);
    });

    it('is 30 feet faster, and slips a grapple with a Disengage as a Bonus Action (Speed)', () => {
      expect(sheetOf('suna', 19).speed).toBe(sheetOf('suna', 18).speed + 30);
      const enc = engaged(arena([pc(blessed('lira', { id: 'boon-of-speed', ability: 'str' })), monster('ogre', 'o1', 'near')]), 'lira', 'o1');
      enc.combatants.lira!.conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 14 });
      expect(turnOptions(enc, 'lira').standardActions).toContainEqual({ action: 'disengage', bonus: true });
      const free = act(enc, { type: 'action', actorId: 'lira', action: 'disengage', bonus: true });
      expect(ids(free.encounter.combatants.lira!.conditions)).not.toContain('grappled');
      expect(free.encounter.combatants.lira!.turn).toMatchObject({ bonusUsed: true, actions: 1 });
      // The action itself does not end a grapple.
      expect(ids(act(enc, { type: 'action', actorId: 'lira', action: 'disengage' }).encounter.combatants.lira!.conditions)).toContain('grappled');
      expect(turnOptions(arena([pc(hero('lira', 19)), monster('ogre', 'o1', 'near')]), 'lira').standardActions).not.toContainEqual({ action: 'disengage', bonus: true });
    });
  });

  describe('spells of level 9', () => {
    const WIZ = 'tavi-illusionist';
    const CLERIC = 'maren-war';
    const wizard = (...spells: string[]): Character => knowing(hero(WIZ, 17), ...spells);
    const cleric = (...spells: string[]): Character => knowing(hero(CLERIC, 17), ...spells);
    const effectsOf = (enc: Encounter, id: string): string[] => ids(enc.combatants[id]!.effects);
    const conditionsOf = (enc: Encounter, id: string): string[] => ids(enc.combatants[id]!.conditions);
    const hpOf = (enc: Encounter, ...who: string[]): number[] => who.map((id) => enc.combatants[id]!.hp);
    const optionFor = (enc: Encounter, id: string, spell: string) => turnOptions(enc, id).spells.find((option) => option.spell === spell)!;

    it('brings down a Meteor Swarm: fire and stone in a 40-foot Sphere', () => {
      const enc = arena([pc(wizard('meteor-swarm')), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
      expect(optionFor(enc, WIZ, 'meteor-swarm')).toMatchObject({
        area: { shape: { kind: 'sphere', feet: 40 } },
        rolls: { 9: { save: { ability: 'dex', half: true }, damage: [{ dice: '20d6', type: 'fire' }, { dice: '20d6', type: 'bludgeoning' }] } },
      });
      const swarm = act(enc, cast(WIZ, 'meteor-swarm', { at: { x: 19, y: 7 } }), d20s([1, 20], 2));
      expect(parts(swarm)).toEqual(['Meteor Swarm 20d6 fire', 'Meteor Swarm 20d6 bludgeoning']);
      // 68 Hit Points: the Ogre that fails takes 80, the other 40.
      expect(swarm.encounter.combatants.o1).toMatchObject({ hp: 0, dead: true });
      expect(hpOf(swarm.encounter, 'o2')).toEqual([28]);
    });

    it('kills a creature of 100 Hit Points or fewer with Power Word Kill, and hurts a greater one', () => {
      const enc = arena([pc(wizard('power-word-kill')), monster('ogre', 'o1', 'far'), monster('fire-giant', 'g1', 'far')]);
      const word = act(enc, cast(WIZ, 'power-word-kill', { targets: ['o1'] }), d20s([]));
      expect(eventsOf(word.events, 'save')).toEqual([]);
      expect(word.encounter.combatants.o1).toMatchObject({ hp: 0, dead: true });
      // A Fire Giant has 162 Hit Points: 12d12 Psychic damage.
      const hurt = act(enc, cast(WIZ, 'power-word-kill', { targets: ['g1'] }), d20s([], 2));
      expect(parts(hurt)).toEqual(['Power Word Kill 12d12 psychic']);
      expect(hpOf(hurt.encounter, 'g1')).toEqual([162 - 24]);
      // Death Ward turns the death aside, and is spent.
      const warded = structuredClone(enc);
      warded.combatants.o1!.effects.push({ id: 'death-ward' });
      const spared = act(warded, cast(WIZ, 'power-word-kill', { targets: ['o1'] }), d20s([]));
      expect(spared.encounter.combatants.o1).toMatchObject({ hp: 68 });
      expect(spared.encounter.combatants.o1!.dead).toBeFalsy();
      expect(effectsOf(spared.encounter, 'o1')).not.toContain('death-ward');
    });

    it('gives every Hit Point back with Power Word Heal, ends five conditions and lets the creature stand', () => {
      const enc = arena([pc(cleric('power-word-heal')), pc(hero('lira', 17)), monster('ogre', 'o1', 'far')]);
      Object.assign(enc.combatants.lira!, structuredClone(dying));
      enc.combatants.lira!.conditions.push({ id: 'poisoned', source: 'test' }, { id: 'frightened', source: 'test', sourceId: 'o1' }, { id: 'blinded', source: 'test' });
      const word = act(enc, cast(CLERIC, 'power-word-heal', { targets: ['lira'] }), d20s([]));
      const lira = word.encounter.combatants.lira!;
      expect(lira).toMatchObject({ hp: lira.hpMax, reactionUsed: true });
      // On its feet with its Reaction; what the word does not end stays.
      expect(ids(lira.conditions)).toEqual(['blinded']);
      // No Reaction left: healed all the same, and still Prone.
      enc.combatants.lira!.reactionUsed = true;
      const spent = act(enc, cast(CLERIC, 'power-word-heal', { targets: ['lira'] }), d20s([])).encounter.combatants.lira!;
      expect(spent.hp).toBe(spent.hpMax);
      expect(ids(spent.conditions)).toEqual(['prone', 'blinded']);
    });

    it('shares 700 Hit Points out with Mass Heal, to the worst hurt first', () => {
      const party = [pc(cleric('mass-heal')), pc(hero('lira', 17)), pc(hero('korg', 17)), pc(hero('aldric', 17)), pc(hero('suna', 17)), pc(hero('doran', 17))];
      const enc = arena([...party, monster('ogre', 'o1', 'far')]);
      const hurt = ['lira', 'korg', 'aldric', 'suna', 'doran'];
      for (const id of hurt) enc.combatants[id]!.hp = 1;
      enc.combatants.doran!.hp = 2;
      enc.combatants.lira!.conditions.push({ id: 'blinded', source: 'test' }, { id: 'charmed', source: 'test', sourceId: 'o1' });
      const missing = hurt.reduce((sum, id) => sum + enc.combatants[id]!.hpMax - enc.combatants[id]!.hp, 0);
      expect(missing).toBeGreaterThan(700);
      const mass = act(enc, cast(CLERIC, 'mass-heal', { targets: hurt }), d20s([]));
      expect(eventsOf(mass.events, 'heal').reduce((sum, event) => sum + event.amount, 0)).toBe(700);
      // Whoever had the largest share of its Hit Points left comes last, and gets what remains.
      expect(eventsOf(mass.events, 'heal').at(-1)!.targetId).toBe('doran');
      for (const id of ['lira', 'korg', 'aldric', 'suna']) expect(mass.encounter.combatants[id]!.hp).toBe(mass.encounter.combatants[id]!.hpMax);
      expect(ids(mass.encounter.combatants.lira!.conditions)).toEqual(['charmed']);
    });

    it('fills the minds of enemies with Weird: Frightened, and hurt again at each failed save', () => {
      const enc = arena([pc(wizard('weird')), pc(hero('lira', 17)), monster('fire-giant', 'g1', 'far'), monster('fire-giant', 'g2', 'far')]);
      stand(enc, 'lira', 11, 7);
      const weird = act(enc, cast(WIZ, 'weird', { at: { x: 12, y: 7 } }), d20s([1, 20], 2));
      // The caster's own side in the Sphere is left alone.
      expect(eventsOf(weird.events, 'spell')[0]!.targets).toEqual(['g1', 'g2']);
      expect(eventsOf(weird.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['g1', 20], ['g2', 10]]);
      expect(weird.encounter.combatants.g1!.conditions.find((state) => state.id === 'frightened')).toMatchObject({ source: 'weird', concentrationOf: WIZ, save: { ability: 'wis' }, failing: { dice: '5d10', type: 'psychic' } });
      expect(conditionsOf(weird.encounter, 'g2')).not.toContain('frightened');
      expect(weird.encounter.combatants[WIZ]!.concentration).toBe('weird');
      // The save again as its turn ends: 5d10 more on a failure, and the spell is over for it on a success.
      const failed = act(turnOf(weird.encounter, 'g1'), { type: 'end_turn', actorId: 'g1' }, d20s([1], 2));
      expect(parts(failed)).toEqual(['Weird 5d10 psychic']);
      expect(hpOf(failed.encounter, 'g1')).toEqual([162 - 20 - 10]);
      expect(conditionsOf(failed.encounter, 'g1')).toContain('frightened');
      const shaken = act(turnOf(weird.encounter, 'g1'), { type: 'end_turn', actorId: 'g1' }, d20s([20], 2));
      expect(eventsOf(shaken.events, 'damage')).toEqual([]);
      expect(conditionsOf(shaken.encounter, 'g1')).not.toContain('frightened');
    });

    it('calls a Storm of Vengeance over the enemy: thunder, acid, lightning, hail and freezing rain, turn after turn', () => {
      const DRUID = 'yaren';
      const enc = arena([pc(knowing(hero(DRUID, 17), 'storm-of-vengeance')), pc(hero('lira', 17)), monster('fire-giant', 'g1', 'far'), monster('fire-giant', 'g2', 'far')]);
      const storm = act(enc, cast(DRUID, 'storm-of-vengeance'), d20s([1, 20], 2));
      // As the cloud appears: a Constitution save, 2d6 Thunder damage and Deafened on a failure.
      expect(eventsOf(storm.events, 'save').map((event) => [event.combatantId, event.ability, event.success])).toEqual([['g1', 'con', false], ['g2', 'con', true]]);
      expect(parts(storm)).toEqual(['Storm of Vengeance 2d6 thunder']);
      expect(hpOf(storm.encounter, 'g1', 'g2')).toEqual([158, 162]);
      expect(conditionsOf(storm.encounter, 'g1')).toContain('deafened');
      expect(conditionsOf(storm.encounter, 'g2')).not.toContain('deafened');
      expect(storm.encounter.combatants[DRUID]).toMatchObject({ concentration: 'storm-of-vengeance', effects: [{ id: 'storm-of-vengeance', value: 1 }] });
      // The giants stand where they are, so that nothing but the storm changes their Hit Points.
      for (const id of ['g1', 'g2']) storm.encounter.combatants[id]!.conditions.push({ id: 'incapacitated', source: 'test' });
      // Turn 2: 4d6 Acid damage, no save. Every die that is not a d20 shows a 1.
      const second = after(storm.encounter, DRUID);
      expect(hpOf(second, 'g1', 'g2')).toEqual([154, 158]);
      // Turn 3: lightning, 10d6, half on a Dexterity save (a 3 fails it).
      const third = after(second, DRUID);
      expect(hpOf(third, 'g1', 'g2')).toEqual([144, 148]);
      // Turn 4: 2d6 Bludgeoning damage. From turn 5: 1d6 Cold damage.
      const fourth = after(third, DRUID);
      expect(hpOf(fourth, 'g1', 'g2')).toEqual([142, 146]);
      const fifth = after(fourth, DRUID);
      expect(hpOf(fifth, 'g1', 'g2')).toEqual([141, 145]);
      expect(hpOf(after(fifth, DRUID), 'g1', 'g2')).toEqual([140, 144]);
      // The caster's own side stands clear of it.
      expect(hpOf(fifth, 'lira')).toEqual([fifth.combatants.lira!.hpMax]);
      // It ends with the caster's Concentration, and the deafness with it.
      const ended = act(turnOf(fifth, DRUID), cast(DRUID, 'moonbeam', { at: { x: 12, y: 7 } }), d20s(Array(4).fill(20))).encounter;
      expect(effectsOf(ended, DRUID)).not.toContain('storm-of-vengeance');
      expect(conditionsOf(ended, 'g1')).not.toContain('deafened');
    });

    it('sees what is coming with Foresight: Advantage on every D20 Test and Disadvantage for whoever attacks', () => {
      const lira = hero('lira', 17);
      const free = freeEncounter([pc(wizard('foresight')), pc(lira), pc(hero('korg', 17))]);
      const seen = act(free, cast(WIZ, 'foresight', { targets: ['lira'] }), d20s([])).encounter;
      expect(effectsOf(seen, 'lira')).toContain('foresight');
      // Cast again, it leaves the creature it was on.
      seen.combatants[WIZ]!.slots![8] = 1;
      const moved = act(seen, cast(WIZ, 'foresight', { targets: ['korg'] }), d20s([])).encounter;
      expect(effectsOf(moved, 'lira')).not.toContain('foresight');
      expect(effectsOf(moved, 'korg')).toContain('foresight');
      // Eight hours on the clock.
      const kept = applyCombatant(lira, seen.combatants.lira!);
      expect(kept.longEffects).toEqual([{ id: 'foresight' }]);
      expect(clocked(kept, 100).longEffects).toEqual([{ id: 'foresight', endsAt: 100 + 8 * 60 }]);
      // In the fight that follows: its attacks and saves with Advantage, the attacks against it with Disadvantage.
      const enc = arena([pc(kept), foe(knowing(hero('zehra', 13), 'hold-person')), monster('ogre', 'o1', 'near')]);
      const swing = act(enc, hit('lira', 'o1', 'greatsword'), d20s([2, 3]));
      expect(eventsOf(swing.events, 'attack')[0]!.roll).toMatchObject({ mode: 'advantage', advantage: ['Foresight'] });
      const club = act(turnOf(enc, 'o1'), { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: 'greatclub' } as CombatCommand, d20s([2, 3]));
      expect(eventsOf(club.events, 'attack')[0]!.roll).toMatchObject({ mode: 'disadvantage', disadvantage: ['Foresight'] });
      const hold = act(turnOf(enc, 'zehra'), cast('zehra', 'hold-person', { targets: ['lira'] }), d20s(Array(6).fill(2)));
      expect(eventsOf(hold.events, 'save')[0]!.roll).toMatchObject({ mode: 'advantage', advantage: ['Foresight'] });
    });

    it('brings back any of the dead with True Resurrection, and leaves the spells of the story to the GM', () => {
      const lira = hero('lira', 17);
      const free = freeEncounter([pc(cleric('true-resurrection')), pc(lira)]);
      Object.assign(free.combatants.lira!, { hp: 0, dead: true });
      free.combatants[CLERIC]!.gp = 25000;
      const raised = act(free, cast(CLERIC, 'true-resurrection', { targets: ['lira'] }), d20s([])).encounter.combatants.lira!;
      expect(raised).toMatchObject({ hp: raised.hpMax });
      expect(raised.dead).toBeFalsy();
      for (const index of ['astral-projection', 'gate', 'imprisonment']) {
        expect(spellRule(content.spell(index)!)).toMatch(/^[A-Z][A-Za-z'/ ]+( \(.+\))?: [A-Z].*\.$/);
        expect(SPELLS).not.toHaveProperty(index);
      }
    });
  });

  describe('Time Stop and Prismatic Wall', () => {
    const WIZ = 'tavi-illusionist';
    const wizard = (...spells: string[]): Character => knowing(hero(WIZ, 17), ...spells);
    const effectsOf = (enc: Encounter, id: string): string[] => ids(enc.combatants[id]!.effects);
    const conditionsOf = (enc: Encounter, id: string): string[] => ids(enc.combatants[id]!.conditions);
    const end = (enc: Encounter, faces: number[] = []) => act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(faces));

    it('takes turns in a row with Time Stop, while nobody else can answer', () => {
      const enc = arena([pc(wizard('time-stop')), monster('ogre', 'o1', 'far')]);
      engaged(enc, 'o1', WIZ);
      // 1d4 + 1 turns: the d4 shows a 1.
      const stopped = act(enc, cast(WIZ, 'time-stop'), d20s([]));
      expect(stopped.encounter.combatants[WIZ]!.effects.find((state) => state.id === 'time-stop')).toMatchObject({ value: 2 });
      expect(effectsOf(stopped.encounter, 'o1')).toContain('time-stopped');
      // The screen is told how many turns in a row are still to come.
      const ahead = (of: Encounter) => Object.fromEntries(combatView(of).combatants.map((one) => [one.id, one.turnsAhead]));
      expect(ahead(stopped.encounter)).toEqual({ [WIZ]: 2, o1: undefined });
      // Walking away from the Ogre draws no Opportunity Attack.
      const away = act(stopped.encounter, { type: 'move', actorId: WIZ, to: { x: 3, y: 1 } }, d20s([]));
      expect(eventsOf(away.events, 'attack')).toEqual([]);
      // Two more turns of its own, and then the Ogre's.
      const first = end(away.encounter);
      expect(currentId(first.encounter)).toBe(WIZ);
      expect(eventsOf(first.events, 'turn_start').map((event) => event.combatantId)).toEqual([WIZ]);
      expect(first.encounter.combatants[WIZ]!.turn).toMatchObject({ actions: 1 });
      const second = end(first.encounter);
      expect(currentId(second.encounter)).toBe(WIZ);
      expect(effectsOf(second.encounter, 'o1')).toContain('time-stopped');
      const over = end(second.encounter, Array(6).fill(2));
      expect(currentId(over.encounter)).toBe('o1');
      expect(effectsOf(over.encounter, WIZ)).not.toContain('time-stop');
      expect(effectsOf(over.encounter, 'o1')).not.toContain('time-stopped');
      expect(over.encounter.extraTurns).toBeUndefined();
      expect(ahead(first.encounter)).toEqual({ [WIZ]: 1, o1: undefined });
      expect(ahead(second.encounter)).toEqual({ [WIZ]: undefined, o1: undefined });
    });

    it('ends Time Stop when what the caster does is about another creature', () => {
      const enc = arena([pc(wizard('time-stop', 'blur')), pc(hero('lira', 17)), monster('ogre', 'o1', 'far')]);
      const stopped = end(act(enc, cast(WIZ, 'time-stop'), d20s([], 4)).encounter).encounter;
      expect(stopped.combatants[WIZ]!.effects.find((state) => state.id === 'time-stop')).toMatchObject({ value: 4 });
      // A spell on itself leaves time standing.
      const blurred = act(stopped, cast(WIZ, 'blur'), d20s([])).encounter;
      expect(effectsOf(blurred, WIZ)).toEqual(expect.arrayContaining(['time-stop', 'blur']));
      // A Fire Bolt at the Ogre: time moves again, and the turns that were left are gone.
      const bolt = act(stopped, cast(WIZ, 'fire-bolt', { targets: ['o1'] }), d20s([2, 2]));
      expect(effectsOf(bolt.encounter, WIZ)).not.toContain('time-stop');
      expect(effectsOf(bolt.encounter, 'o1')).not.toContain('time-stopped');
      expect(bolt.encounter.extraTurns).toBeUndefined();
      expect(currentId(end(bolt.encounter, Array(6).fill(2)).encounter)).not.toBe(WIZ);
    });

    it('gives a legendary creature no Legendary Action while time stands', () => {
      const field = (): Encounter => arena([pc(wizard('time-stop')), monster('adult-red-dragon', 'd1', 'far')]);
      // Without the spell the dragon answers the end of the Wizard's turn.
      expect(eventsOf(end(field(), Array(12).fill(2)).events, 'turn_start').map((event) => event.combatantId)).toEqual(['d1']);
      const stopped = act(field(), cast(WIZ, 'time-stop'), d20s([]));
      const next = end(stopped.encounter, []);
      expect(next.events.filter((event) => 'combatantId' in event && event.combatantId === 'd1')).toEqual([]);
      expect(next.encounter.combatants.d1!.resources).toEqual(stopped.encounter.combatants.d1!.resources);
    });

    describe('Prismatic Wall', () => {
      const raised = (...others: Parameters<typeof arena>[0]): Encounter => {
        const enc = arena([pc(wizard('prismatic-wall')), pc(hero('lira', 17)), monster('ogre', 'o1', 'far'), ...others]);
        stand(enc, 'o1', 14, 6);
        return act(enc, cast(WIZ, 'prismatic-wall', { choice: 'wall', at: { x: 8, y: 0 }, toward: { x: 8.5, y: 13 } }), d20s([])).encounter;
      };
      const wallOf = (enc: Encounter) => enc.hazards!.find((hazard) => hazard.layers !== undefined)!;
      /** The damage of each layer, in the order it was dealt. */
      const burns = (step: { events: Parameters<typeof eventsOf>[0] }): string[] => eventsOf(step.events, 'damage').map((event) => event.parts.map((part) => `${part.dice} ${part.type}`).join());

      it('raises seven layers nobody sees through, with a glare around them, for ten minutes and without Concentration', () => {
        // The preview names every colour that burns, not the first of them alone.
        const before = arena([pc(wizard('prismatic-wall')), monster('ogre', 'o1', 'far')]);
        const offered = turnOptions(before, WIZ).spells.find((option) => option.spell === 'prismatic-wall')!;
        expect(offered.rolls![9]!.damage).toEqual(['fire', 'acid', 'lightning', 'poison', 'cold'].map((type) => ({ dice: '12d6', type })));
        const enc = raised();
        expect(enc.barriers).toMatchObject([{ spell: 'prismatic-wall', kind: 'prismatic', firm: true }]);
        expect(enc.barriers![0]!.cells.every((cell) => cell.x === 8)).toBe(true);
        expect(enc.hazards).toMatchObject([
          { spell: 'prismatic-wall', who: 'enemies', layers: 0, save: 'dex', dice: '12d6', until: { turns: 100 } },
          { spell: 'prismatic-wall', who: 'enemies', causes: 'blinded', save: 'con', atStart: true, until: { turns: 100 } },
        ]);
        expect(wallOf(enc).cells).toEqual(enc.barriers![0]!.cells);
        // The glare reaches 20 feet from the wall on both sides, and no farther.
        const glare = enc.hazards![1]!.cells;
        expect([...new Set(glare.map((cell) => cell.x))].sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 9, 10, 11, 12]);
        expect(enc.lights).toMatchObject([{ source: 'prismatic-wall', bright: 100, dim: 100 }]);
        expect(enc.combatants[WIZ]!.concentration).toBeUndefined();
        expect(lastingAreas(enc).filter((area) => area.source === 'prismatic-wall').map((area) => [area.wall, area.layers, area.who])).toEqual([[undefined, 0, 'enemies'], [undefined, undefined, 'enemies'], ['prismatic', undefined, 'all']]);
        // Neither side sees the other through it.
        expect(turnOptions(enc, WIZ).spells.find((spell) => spell.spell === 'hold-monster')?.targets ?? []).not.toContain('o1');
      });

      it('sends an enemy that walks through it through every layer, and lets its own side pass', () => {
        const enc = raised();
        // The caster's friend walks through and back unharmed.
        const friend = act(turnOf(enc, 'lira'), { type: 'move', actorId: 'lira', to: { x: 9, y: 7 } }, d20s([]));
        expect(friend.events.filter((event) => event.type === 'save' || event.type === 'damage')).toEqual([]);
        // The Ogre: seven Dexterity saves, all failed, the last of them Restrained by the one before. Every die that is not a d20 shows a 2.
        const ogre = turnOf(enc, 'o1');
        ogre.combatants.o1!.hpMax = 500;
        ogre.combatants.o1!.hp = 500;
        const through = act(ogre, { type: 'move', actorId: 'o1', to: { x: 8, y: 6 } }, d20s(Array(8).fill(1), 2));
        expect(eventsOf(through.events, 'save').map((event) => event.ability)).toEqual(Array(7).fill('dex'));
        expect(eventsOf(through.events, 'save').map((event) => event.roll?.mode)).toEqual([...Array(6).fill('normal'), 'disadvantage']);
        expect(burns(through)).toEqual(['fire', 'acid', 'lightning', 'poison', 'cold'].map((type) => `12d6 ${type}`));
        expect(through.encounter.combatants.o1!.hp).toBe(500 - 5 * 24);
        expect(through.encounter.combatants.o1!.conditions.find((state) => state.id === 'restrained')).toMatchObject({ source: 'prismatic-wall', save: { ability: 'con' }, becomes: 'petrified' });
        expect(conditionsOf(through.encounter, 'o1')).toContain('blinded');
        expect(effectsOf(through.encounter, 'o1')).toContain('prismatic-spray');
        // Saves made: half the damage of the five, and nothing of the last two.
        const lucky = act(ogre, { type: 'move', actorId: 'o1', to: { x: 8, y: 6 } }, d20s(Array(7).fill(20), 2));
        expect(lucky.encounter.combatants.o1!.hp).toBe(500 - 5 * 12);
        expect(conditionsOf(lucky.encounter, 'o1')).toEqual([]);
      });

      it('blinds an enemy that starts its turn within 20 feet of it', () => {
        const enc = raised();
        stand(enc, 'o1', 11, 6);
        const dazzled = until(enc, 'o1', 1);
        expect(dazzled.combatants.o1!.conditions.find((state) => state.id === 'blinded')).toMatchObject({ source: 'prismatic-wall', until: { turns: 10 } });
        expect(conditionsOf(until(enc, 'o1', 20), 'o1')).not.toContain('blinded');
        expect(conditionsOf(until(enc, 'lira', 1), 'lira')).not.toContain('blinded');
      });

      it('loses its layers in order, each to what it yields to', () => {
        const mage = foe(knowing(hero('tavi', 13), 'cone-of-cold', 'fireball', 'dispel-magic'));
        const enc = until(raised(mage), 'tavi', 20);
        stand(enc, 'tavi', 10, 6);
        enc.combatants.tavi!.conditions = [];
        const cone = (other: number) => act(enc, cast('tavi', 'cone-of-cold', { toward: { x: 3, y: 6.5 } }), d20s(Array(8).fill(10), other));
        // Fire first does nothing: the red layer yields to Cold damage, 25 of it at once.
        const burnt = act(enc, cast('tavi', 'fireball', { at: { x: 8, y: 6 } }), d20s(Array(8).fill(10), 6));
        expect(wallOf(burnt.encounter).layers).toBe(0);
        expect(wallOf(cone(1).encounter).layers).toBe(0);
        const frozen = cone(4);
        expect(wallOf(frozen.encounter).layers).toBe(1);
        expect(eventsOf(frozen.events, 'feature').filter((event) => event.feature === 'prismatic-wall')).toMatchObject([{ combatantId: 'tavi', targets: [WIZ], roll: 1 }]);
        expect(describeCombatEvents(frozen.events, frozen.encounter, 'en').join(' ')).toContain('brings down the red layer of the Prismatic Wall');
        // With the red layer down, whoever walks through meets six.
        const ogre = turnOf(frozen.encounter, 'o1');
        ogre.combatants.o1!.hpMax = 500;
        ogre.combatants.o1!.hp = 500;
        ogre.combatants.o1!.conditions = [];
        const through = act(ogre, { type: 'move', actorId: 'o1', to: { x: 8, y: 6 } }, d20s(Array(7).fill(1), 2));
        expect(burns(through)).toEqual(['acid', 'lightning', 'poison', 'cold'].map((type) => `12d6 ${type}`));
        // Dispel Magic, cast near it, does nothing to it while another layer stands, and ends it when only the violet one is left.
        enc.combatants.o1!.concentration = 'bless';
        const dispelled = act(enc, cast('tavi', 'dispel-magic', { targets: ['o1'], slotLevel: 7 }), d20s(Array(4).fill(20)));
        expect(wallOf(dispelled.encounter)).toMatchObject({ layers: 0 });
        expect(dispelled.encounter.barriers).toHaveLength(1);
        wallOf(enc).layers = 6;
        const ended = act(enc, cast('tavi', 'dispel-magic', { targets: ['o1'] }), d20s(Array(4).fill(20)));
        expect(ended.encounter.hazards ?? []).toEqual([]);
        expect(ended.encounter.barriers).toBeUndefined();
        expect(ended.encounter.lights).toBeUndefined();
        expect(describeCombatEvents(ended.events, ended.encounter, 'en').join(' ')).toContain('brings down the violet layer of the Prismatic Wall, and the wall is gone');
      });

      it('closes into a globe whose shell is the wall', () => {
        const enc = arena([pc(wizard('prismatic-wall')), pc(hero('lira', 17)), monster('ogre', 'o1', 'far')]);
        stand(enc, 'o1', 16, 6);
        const globe = act(enc, cast(WIZ, 'prismatic-wall', { choice: 'globe', at: { x: 4, y: 7 } }), d20s([])).encounter;
        const cells = wallOf(globe).cells;
        const has = (x: number, y: number): boolean => cells.some((cell) => cell.x === x && cell.y === y);
        // The middle is open, the rim is the wall, and it stands on no square a creature is on.
        expect(has(4, 7)).toBe(false);
        expect(has(1, 7) || has(0, 7)).toBe(true);
        expect(cells.some((cell) => cell.x === 3 && (cell.y === 6 || cell.y === 7))).toBe(false);
      });
    });
  });

  describe('Shapechange and True Polymorph', () => {
    const WIZ = 'tavi-illusionist';
    const DRAGON = content.monster('adult-red-dragon')!;
    const shaper = (...spells: string[]): Character => knowing(hero(WIZ, 17), ...spells);
    const field = (...spells: string[]): Encounter => {
      const enc = arena([pc(shaper(...spells)), pc(hero('lira', 17)), monster('ogre', 'o1', 'far'), monster('fire-giant', 'g1', 'far')]);
      // The jade circlet of Shapechange has its price.
      enc.combatants[WIZ]!.gp = 2000;
      stand(enc, 'o1', 8, 4);
      stand(enc, 'g1', 8, 8);
      return enc;
    };
    const specialKeys = (enc: Encounter, id: string): string[] => Object.keys(enc.combatants[id]!.resources ?? {}).filter((key) => key.startsWith('special:'));

    it('gives the caster a dragon\'s body with Shapechange, and leaves it its mind, its Hit Points and its spells', () => {
      const enc = field('shapechange');
      const own = structuredClone(enc.combatants[WIZ]!);
      const option = turnOptions(enc, WIZ).spells.find((spell) => spell.spell === 'shapechange')!;
      expect(option.choices).toEqual(expect.arrayContaining(['rat', 'tyrannosaurus-rex', 'troll', 'adult-red-dragon']));
      // Its Challenge Rating is above the caster's level.
      expect(option.choices).not.toContain('pit-fiend');
      const shaped = act(enc, cast(WIZ, 'shapechange', { choice: 'adult-red-dragon' }), d20s([])).encounter;
      const dragon = shaped.combatants[WIZ]!;
      expect(dragon.form).toMatchObject({ index: 'adult-red-dragon', name: 'Adult Red Dragon', spell: 'shapechange' });
      expect(dragon).toMatchObject({ size: 'huge', ac: DRAGON.armorClass, flies: true, tempHp: DRAGON.hitPoints, hp: own.hp, hpMax: own.hpMax, concentration: 'shapechange' });
      expect(dragon.abilities).toMatchObject({ str: DRAGON.abilities.str, con: DRAGON.abilities.con, int: own.abilities.int, wis: own.abilities.wis, cha: own.abilities.cha });
      // Its own saving throw proficiencies stay, where they are better than the dragon's.
      expect(dragon.saveBonuses.int).toBe(own.saveBonuses.int);
      expect(dragon.saveBonuses.con).toBeGreaterThan(own.saveBonuses.con);
      expect(dragon.immunities).toEqual(['fire']);
      expect(dragon.actions?.map((action) => action.name)).toEqual(['Fire Breath']);
      expect(dragon.passives).toBeUndefined();
      expect(dragon.legendary).toBeUndefined();
      expect(dragon.spellcasting).toBeUndefined();
      expect(specialKeys(shaped, WIZ)).toEqual(['special:Fire Breath']);
      expect(ids(dragon.effects)).toContain('shapechange');
      // The spells are still its own to cast, and the dragon's attacks are its attacks.
      const next = after(shaped, WIZ);
      const options = turnOptions(next, WIZ);
      expect(options.spells.map((spell) => spell.spell)).toContain('fire-bolt');
      expect(options.attacks.map((attack) => attack.weapon)).toEqual(DRAGON.attacks.map((attack) => attack.name));
      expect(code(() => act(next, cast(WIZ, 'fire-bolt', { targets: ['o1'] }), d20s([2])))).toBe('no error');
    });

    it('offers the breath of the form as a special action, with its Recharge', () => {
      const enc = act(field('shapechange'), cast(WIZ, 'shapechange', { choice: 'adult-red-dragon' }), d20s([])).encounter;
      const turn = after(enc, WIZ);
      /** A round on, with this face on every die that is not a d20. */
      const round = (from: Encounter, other: number): Encounter => {
        let now = from;
        do now = act(now, { type: 'end_turn', actorId: currentId(now)! }, d20s(Array(30).fill(3), other)).encounter;
        while (currentId(now) !== WIZ);
        return now;
      };
      const breath = DRAGON.actions!.find((action) => action.name === 'Fire Breath')!;
      const special = turnOptions(turn, WIZ).specials!;
      expect(special).toMatchObject([{ action: 'Fire Breath', cost: 'action', area: { shape: breath.target.shape, origin: 'self' }, rolls: { save: { ...breath.save, half: true }, damage: [{ type: 'fire' }] } }]);
      expect(special[0]!.targets).toEqual(expect.arrayContaining(['o1', 'g1']));
      expect(special[0]!.targets).not.toContain('lira');
      stand(turn, WIZ, 5, 6);
      stand(turn, 'o1', 9, 6);
      const burnt = act(turn, { type: 'special', actorId: WIZ, action: 'Fire Breath', targets: [], toward: { x: 12, y: 7 } }, d20s([1, 1], 3));
      expect(eventsOf(burnt.events, 'feature')).toMatchObject([{ combatantId: WIZ, feature: 'Fire Breath' }]);
      expect(eventsOf(burnt.events, 'damage').some((event) => event.targetId === 'o1' && event.parts[0]!.type === 'fire')).toBe(true);
      expect(burnt.encounter.combatants[WIZ]!.turn.actions).toBe(0);
      expect(burnt.encounter.combatants[WIZ]!.resources!['special:Fire Breath']).toBe(0);
      expect(turnOptions(burnt.encounter, WIZ).specials).toBeUndefined();
      expect(code(() => act(burnt.encounter, { type: 'special', actorId: WIZ, action: 'Fire Breath', targets: [], toward: { x: 12, y: 7 } }, d20s([1])))).toBeDefined();
      // A 5 or a 6 at the start of its turn brings the breath back.
      expect(round(burnt.encounter, 4).combatants[WIZ]!.resources!['special:Fire Breath']).toBe(0);
      const again = round(burnt.encounter, 5);
      expect(again.combatants[WIZ]!.resources!['special:Fire Breath']).toBe(1);
      expect(turnOptions(again, WIZ).specials?.map((special) => special.action)).toEqual(['Fire Breath']);
    });

    it('takes another form with an action while Shapechange runs, and is itself again when it ends', () => {
      const enc = field('shapechange');
      const own = structuredClone(enc.combatants[WIZ]!);
      // A form above the caster's level is refused, and costs nothing.
      expect(code(() => act(enc, cast(WIZ, 'shapechange', { choice: 'pit-fiend' }), d20s([])))).toBe('invalid-choice');
      const shaped = act(enc, cast(WIZ, 'shapechange', { choice: 'adult-red-dragon' }), d20s([])).encounter;
      const turn = after(shaped, WIZ);
      turn.combatants[WIZ]!.tempHp = 100;
      const slots = [...turn.combatants[WIZ]!.slots!];
      expect(turnOptions(turn, WIZ).spells.find((spell) => spell.spell === 'shapechange')).toMatchObject({ again: true });
      const giant = act(turn, cast(WIZ, 'shapechange', { choice: 'storm-giant' }), d20s([])).encounter;
      expect(giant.combatants[WIZ]).toMatchObject({ form: { index: 'storm-giant', spell: 'shapechange' }, tempHp: 100, concentration: 'shapechange', slots });
      expect(giant.combatants[WIZ]!.turn.actions).toBe(0);
      expect(giant.combatants[WIZ]!.actions?.map((action) => action.name)).toEqual(['Lightning Storm']);
      expect(specialKeys(giant, WIZ)).toEqual(['special:Lightning Storm']);
      expect(giant.combatants[WIZ]!.effects.filter((state) => state.id === 'shapechange')).toHaveLength(1);
      // Concentration let go: its own body, with nothing of the form left on it.
      const back = act(giant, { type: 'drop_concentration', actorId: WIZ }, d20s([])).encounter.combatants[WIZ]!;
      expect(back.form).toBeUndefined();
      expect(back).toMatchObject({ size: own.size, ac: own.ac, speed: own.speed, tempHp: 0, abilities: own.abilities, saveBonuses: own.saveBonuses, resistances: own.resistances, immunities: own.immunities });
      expect(back.actions).toBeUndefined();
      expect(back.attacks).toBeUndefined();
      expect(Object.keys(back.resources ?? {}).filter((key) => key.startsWith('special:'))).toEqual([]);
      expect(ids(back.effects)).not.toContain('shapechange');
    });

    it('turns an enemy that fails its save into the weakest thing with True Polymorph, for as long as the caster concentrates', () => {
      const enc = field('true-polymorph');
      const rat = content.monster('rat')!;
      const turned = act(enc, cast(WIZ, 'true-polymorph', { targets: ['o1'], choice: 'rat' }), d20s([1]));
      const ogre = turned.encounter.combatants.o1!;
      expect(ogre).toMatchObject({ form: { index: 'rat', spell: 'true-polymorph' }, size: rat.size, ac: rat.armorClass, tempHp: rat.hitPoints, hp: 68 });
      expect(ogre.abilities).toEqual(rat.abilities);
      expect(ogre.attacks?.map((attack) => attack.name)).toEqual(rat.attacks.map((attack) => attack.name));
      // Unlike Polymorph, the form stays when the Temporary Hit Points are gone.
      const hurt = act(turnOf(turned.encounter, 'lira'), hit('lira', 'o1', 'greatsword'), d20s([20, 20, 20], 6));
      expect(hurt.encounter.combatants.o1!).toMatchObject({ tempHp: 0, form: { index: 'rat' } });
      expect(hurt.encounter.combatants.o1!.hp).toBeLessThan(68);
      const freed = act(turned.encounter, { type: 'drop_concentration', actorId: WIZ }, d20s([])).encounter.combatants.o1!;
      expect(freed.form).toBeUndefined();
      expect(freed).toMatchObject({ size: 'large', ac: 11, hp: 68 });
      // A save made: nothing happens, and the slot is gone.
      const saved = act(enc, cast(WIZ, 'true-polymorph', { targets: ['g1'], choice: 'rat' }), d20s([20]));
      expect(saved.encounter.combatants.g1!.form).toBeUndefined();
      // A form above the target's Challenge Rating is not to be had.
      expect(code(() => act(enc, cast(WIZ, 'true-polymorph', { targets: ['o1'], choice: 'adult-red-dragon' }), d20s([1])))).toBe('invalid-choice');
    });

    it('turns a friend into a dragon whole: the dragon\'s mind, its breath, and nothing of the Fighter', () => {
      const enc = field('true-polymorph');
      expect(turnOptions(turnOf(enc, 'lira'), 'lira').features.map((option) => option.feature)).toContain('action-surge');
      const turned = act(enc, cast(WIZ, 'true-polymorph', { targets: ['lira'], choice: 'adult-red-dragon' }), d20s([])).encounter;
      const lira = turned.combatants.lira!;
      expect(eventsOf(act(enc, cast(WIZ, 'true-polymorph', { targets: ['lira'], choice: 'adult-red-dragon' }), d20s([])).events, 'save')).toEqual([]);
      expect(lira).toMatchObject({ form: { index: 'adult-red-dragon', spell: 'true-polymorph' }, tempHp: DRAGON.hitPoints, abilities: DRAGON.abilities, immunities: ['fire'] });
      const options = turnOptions(turnOf(turned, 'lira'), 'lira');
      expect(options.features).toEqual([]);
      expect(options.spells).toEqual([]);
      expect(options.specials?.map((special) => special.action)).toEqual(['Fire Breath']);
      expect(options.attacks.map((attack) => attack.weapon)).toEqual(DRAGON.attacks.map((attack) => attack.name));
      // The dragon's attacks, as many as its Multiattack has.
      const bitten = act(turnOf(turned, 'lira'), hit('lira', 'o1', DRAGON.attacks[0]!.name), d20s([15], 3));
      expect(bitten.encounter.combatants.lira!.turn.attacksLeft).toBe(DRAGON.multiattack!.reduce((total, entry) => total + entry.count, 0) - 1);
    });

    it('puts the special actions of a creature aside while it is something else', () => {
      const enc = arena([pc(shaper('true-polymorph')), monster('young-red-dragon', 'd1', 'far')]);
      stand(enc, 'd1', 7, 6);
      enc.combatants.d1!.resources = { ...enc.combatants.d1!.resources, 'special:Fire Breath': 0 };
      const turned = act(enc, cast(WIZ, 'true-polymorph', { targets: ['d1'], choice: 'troll' }), d20s([1])).encounter;
      expect(turned.combatants.d1!).toMatchObject({ form: { index: 'troll', uses: { 'special:Fire Breath': 0 } }, passives: { regeneration: { amount: 15 } } });
      expect(turned.combatants.d1!.actions).toBeUndefined();
      expect(specialKeys(turned, 'd1')).toEqual([]);
      const freed = act(turned, { type: 'drop_concentration', actorId: WIZ }, d20s([])).encounter.combatants.d1!;
      expect(freed.actions?.map((action) => action.name)).toEqual(['Fire Breath']);
      expect(freed.resources).toMatchObject({ 'special:Fire Breath': 0 });
      expect(freed.passives?.regeneration).toBeUndefined();
    });
  });

  describe('Words of Creation', () => {
    const BARD = 'melis';

    it('keeps the two Power Words prepared for a Bard of level 20', () => {
      const words = (level: number): string[] => characterView(hero(BARD, level), content).sheet.spells.filter((spell) => spell.index.startsWith('power-word-') && spell.level === 9).map((spell) => spell.index);
      expect(words(20)).toEqual(['power-word-heal', 'power-word-kill']);
      expect(words(19)).toEqual([]);
    });

    it('speaks a Power Word to a second creature within 10 feet of the first', () => {
      const enc = arena([pc(hero(BARD, 20)), pc(hero('lira', 17)), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far'), monster('ogre', 'o3', 'far')]);
      stand(enc, BARD, 6, 6);
      stand(enc, 'o2', 12, 8);
      stand(enc, 'o3', 16, 6);
      expect(turnOptions(enc, BARD).spells.find((option) => option.spell === 'power-word-kill')!.target).toMatchObject({ type: 'creatures', count: 2 });
      const both = act(enc, cast(BARD, 'power-word-kill', { targets: ['o1', 'o2'] }), d20s([]));
      expect(eventsOf(both.events, 'death').map((event) => event.combatantId)).toEqual(['o1', 'o2']);
      // Farther than 10 feet from the first: the word does not reach the second.
      const one = act(enc, cast(BARD, 'power-word-kill', { targets: ['o1', 'o3'] }), d20s([]));
      expect(eventsOf(one.events, 'death').map((event) => event.combatantId)).toEqual(['o1']);
      // Another caster's word is for one creature.
      const plain = arena([pc(knowing(hero('tavi-illusionist', 17), 'power-word-kill')), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
      expect(code(() => act(plain, cast('tavi-illusionist', 'power-word-kill', { targets: ['o1', 'o2'] }), d20s([])))).toBe('too-many-targets');
    });
  });

  describe('Wish and Greater Divine Intervention', () => {
    const WIZ = 'tavi-illusionist';
    const wisher = (): Character => knowing(hero(WIZ, 17), 'wish');
    const wishes = (enc: Encounter, id: string) => turnOptions(enc, id).spells.filter((spell) => spell.wish);
    const told = (step: { events: Parameters<typeof eventsOf>[0] }) => step.events.flatMap((event) => (event.type === 'feature' ? [[event.feature, event.roll]] : event.type === 'spell' ? [[event.spell, event.slotLevel]] : []));

    it('duplicates a spell of level 8 or lower with Wish: for its slot of level 9, without the components', () => {
      const enc = arena([pc(wisher()), pc(hero('lira', 17)), monster('ogre', 'o1', 'far')]);
      const offered = wishes(enc, WIZ);
      // Every spell the engine resolves, of any class, from level 1 to 8; not Wish itself, and nothing cast as a Reaction.
      expect(offered.length).toBeGreaterThan(150);
      expect(offered.every((spell) => spell.level >= 1 && spell.level <= 8 && spell.time === 'action' && spell.slotLevels.length === 0 && !spell.divine && !spell.metamagic)).toBe(true);
      expect(offered.map((spell) => spell.spell)).toEqual(expect.arrayContaining(['cure-wounds', 'fireball', 'stoneskin', 'power-word-stun']));
      expect(offered.some((spell) => ['wish', 'shield', 'counterspell', 'meteor-swarm'].includes(spell.spell))).toBe(false);
      const { gp, slots } = enc.combatants[WIZ]!;
      // The offer says what the spell rolls, cast without a slot at its own level.
      expect(turnOptions(enc, WIZ).spells.find((spell) => spell.wish && spell.spell === 'fireball')!.rolls).toMatchObject({ 0: { save: { ability: 'dex', half: true }, damage: [{ dice: '8d6', type: 'fire' }] } });
      // Stoneskin asks for diamond dust worth 100 GP, and a Wizard does not have it in its book: a Wish asks for neither.
      const skin = act(enc, cast(WIZ, 'stoneskin', { wish: true, targets: ['lira'] }), d20s([]));
      expect(skin.encounter.combatants[WIZ]).toMatchObject({ gp, slots: slots!.map((left, index) => (index === 8 ? left - 1 : left)) });
      expect(ids(skin.encounter.combatants.lira!.effects)).toContain('stoneskin');
      expect(told(skin)).toEqual([['wish', undefined], ['stoneskin', 0]]);
      expect(describeCombatEvents(skin.events, skin.encounter, 'en').slice(0, 2)).toEqual(['Tavi uses Wish.', expect.stringMatching(/^Tavi casts Stoneskin/)]);
      // The slot is gone, and the offer with it.
      const later = after(skin.encounter, WIZ);
      expect(wishes(later, WIZ)).toEqual([]);
      expect(code(() => act(later, cast(WIZ, 'fireball', { wish: true, targets: ['o1'] }), d20s([10])))).toBe('no-wish');
    });

    it('casts the duplicated spell as it is, and only what a Wish can duplicate', () => {
      const enc = arena([pc(wisher()), pc(hero('lira', 17)), monster('ogre', 'o1', 'far')]);
      // A Fireball of level 3, whatever the slot of the Wish is.
      const ball = act(enc, cast(WIZ, 'fireball', { wish: true, targets: ['o1'] }), d20s([2]));
      expect(parts(ball)).toEqual(['Fireball 8d6 fire']);
      expect(code(() => act(enc, cast(WIZ, 'meteor-swarm', { wish: true, targets: ['o1'] }), d20s([2])))).toBe('unknown-spell');
      expect(code(() => act(enc, cast(WIZ, 'wish', { wish: true }), d20s([])))).toBe('unknown-spell');
      // Without the spell prepared there is nothing to wish with.
      const plain = arena([pc(hero(WIZ, 17)), monster('ogre', 'o1', 'far')]);
      expect(wishes(plain, WIZ)).toEqual([]);
      expect(code(() => act(plain, cast(WIZ, 'fireball', { wish: true, targets: ['o1'] }), d20s([2])))).toBe('no-wish');
      // Metamagic shapes a Sorcerer's own spells, not what a Wish brings.
      const sorcerer = arena([pc(knowing(hero('kaan', 17), 'wish')), monster('ogre', 'o1', 'far')]);
      expect(wishes(sorcerer, 'kaan').length).toBe(wishes(enc, WIZ).length);
      expect(code(() => act(sorcerer, cast('kaan', 'fireball', { wish: true, targets: ['o1'], metamagic: ['distant-spell'] }), d20s([2])))).toBe('invalid-metamagic');
      // A spell that runs on keeps its action: Call Lightning's later bolts, with nothing prepared and no slot.
      const storm = act(enc, cast(WIZ, 'call-lightning', { wish: true, targets: ['o1'] }), d20s([2]));
      expect(ids(storm.encounter.combatants[WIZ]!.effects)).toContain('call-lightning');
      const next = after(storm.encounter, WIZ);
      expect(turnOptions(next, WIZ).spells.find((spell) => spell.spell === 'call-lightning')).toMatchObject({ again: true, slotLevels: [] });
      const { slots } = next.combatants[WIZ]!;
      const bolt = act(next, cast(WIZ, 'call-lightning', { targets: ['o1'] }), d20s([2]));
      expect(parts(bolt)).toEqual(['Call Lightning 3d10 lightning']);
      expect(bolt.encounter.combatants[WIZ]!.slots).toEqual(slots);
      // Any other wish is told: the spell itself is the Game Master's.
      expect(spellRule(content.spell('wish')!)).toMatch(/^Wish: The caster speaks a wish aloud/);
    });

    it('accepts every spell a Wish offers', () => {
      const enc = engaged(arena([pc(wisher()), pc(hero('lira', 17)), monster('ogre', 'o1', 'far'), monster('fire-giant', 'g1', 'far')]), 'o1', WIZ);
      const refused: string[] = [];
      let tried = 0;
      for (const option of wishes(enc, WIZ)) {
        // One that lands on a square of the caster's choosing is left to the fights played with random choices.
        const targets = option.target?.type === 'self' ? undefined : option.targets.slice(0, 1);
        if (option.teleport || option.calls || targets?.length === 0) continue;
        tried += 1;
        const error = code(() => act(enc, cast(WIZ, option.spell, { wish: true, ...(targets ? { targets } : {}), ...(option.choices?.length ? { choice: option.choices[0]! } : {}) }), d20s(Array(300).fill(10), 2)));
        if (error !== 'no error') refused.push(`${option.spell}: ${error}`);
      }
      expect(refused).toEqual([]);
      expect(tried).toBeGreaterThan(150);
    });

    it('casts that Wish through Divine Intervention as a Cleric of level 20, and waits 2d4 Long Rests for the next prayer', () => {
      const maren = hero('maren', 20);
      const enc = arena([pc(maren), pc(hero('lira', 17)), monster('ogre', 'o1', 'far')]);
      const offered = wishes(enc, 'maren');
      // What the prayer gives by itself is not asked of a Wish.
      expect(offered.every((spell) => spell.divine)).toBe(true);
      expect(offered.map((spell) => spell.spell)).toEqual(expect.arrayContaining(['fireball', 'power-word-stun']));
      expect(offered.some((spell) => spell.spell === 'cure-wounds')).toBe(false);
      expect(wishes(arena([pc(hero('maren', 19)), monster('ogre', 'o1', 'far')]), 'maren')).toEqual([]);
      const { slots } = enc.combatants.maren!;
      // 2d4: each die shows a 3.
      const ball = act(enc, cast('maren', 'fireball', { divine: true, wish: true, targets: ['o1'] }), d20s([2], 3));
      expect(ball.encounter.combatants.maren).toMatchObject({ slots, resources: { 'divine-intervention': 0 }, waits: { 'divine-intervention': 6 } });
      expect(told(ball)).toEqual([['divine-intervention', undefined], ['greater-divine-intervention', 6], ['fireball', 0]]);
      expect(describeCombatEvents(ball.events, ball.encounter, 'en')).toContain('Divine Intervention will not answer Maren again for 6 Long Rests.');
      expect(turnOptions(after(ball.encounter, 'maren'), 'maren').spells.some((spell) => spell.divine || spell.wish)).toBe(false);
      // Five Long Rests leave the prayer spent, and the sixth brings it back.
      let cleric = applyCombatant(maren, ball.encounter.combatants.maren!);
      expect(cleric.waits).toEqual({ 'divine-intervention': 6 });
      for (let rests = 1; rests <= 5; rests += 1) {
        const rested = longRest(cleric, content, noDice);
        cleric = rested.character;
        expect(rested.resourcesRecovered).not.toHaveProperty('divine-intervention');
        expect(characterView(cleric, content)).toMatchObject({ resources: { 'divine-intervention': 0 }, waits: { 'divine-intervention': 6 - rests } });
      }
      const back = longRest(cleric, content, noDice);
      expect(back.resourcesRecovered).toMatchObject({ 'divine-intervention': 1 });
      expect(back.character.waits).toBeUndefined();
      expect(characterView(back.character, content).resources).toMatchObject({ 'divine-intervention': 1 });
      // A prayer for a Cleric spell is back after one Long Rest, as ever.
      const cure = act(enc, cast('maren', 'cure-wounds', { divine: true, targets: ['lira'] }), d20s([]));
      expect(cure.encounter.combatants.maren!.waits).toBeUndefined();
      expect(turnOptions(enc, 'maren').spells.find((spell) => spell.divine && !spell.wish && spell.spell === 'cure-wounds')!.rolls).toMatchObject({ 0: { healing: expect.stringMatching(/^2d8\+\d$/) } });
      expect(code(() => act(arena([pc(hero('maren', 19)), monster('ogre', 'o1', 'far')]), cast('maren', 'fireball', { divine: true, wish: true, targets: ['o1'] }), d20s([2])))).toBe('no-wish');
    });

    it('shows that wait on the sheet while the fight still goes on', () => {
      const save = unsavedParty();
      const game = new Game({ log: new EventLog(save), rng: seededRng(4), store: new GameStore(save), language: 'en' });
      const id = game.createCharacter(hero('maren', 20).build).id;
      game.startCombat({ monsters: [{ monster: 'ogre' }] });
      while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
      expect(game.views()[0]).not.toHaveProperty('waits');
      const inner = game as unknown as { encounter: Encounter };
      inner.encounter = structuredClone(inner.encounter);
      Object.assign(inner.encounter.combatants[id]!, { waits: { 'divine-intervention': 5 } });
      expect(game.views()[0]).toMatchObject({ waits: { 'divine-intervention': 5 } });
    });
  });
});
