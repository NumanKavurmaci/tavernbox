import { MAX_LEVEL, SPELLS, applyCombatant, autoTurn, characterView, clocked, companionBodies, currentId, fixedRng, flying, freeEncounter, lastingAreas, levelUpChoices, longRest, spellRule, startEncounter, timePasses, turnOptions, validateBuild, type Character, type CombatCommand, type Encounter, type Rng } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { highestSpell } from '../guide.ts';
import { act, arena, cast, code, content, d20s, eventsOf, foe, hero, hit, ids, knowing, monster, parts, pc, plain, stand, swing, turnOf, use, used, withMagic, ZONES } from './helpers.ts';

/** What the classes gain from level 13 to level 16, and the spells of levels 7 and 8. */

/** Ends turns until it is this creature's: every d20 on the way shows the given face, and every other die a 1. */
const until = (encounter: Encounter, id: string, face = 3): Encounter => {
  let enc = encounter;
  for (let guard = 0; guard < 20 && currentId(enc) !== id; guard += 1) enc = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(Array(30).fill(face))).encounter;
  return enc;
};
/** The same, starting by ending the turn that is on. */
const after = (enc: Encounter, id: string, face = 3): Encounter => until(act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(Array(30).fill(face))).encounter, id, face);
const mode = (step: { events: Parameters<typeof eventsOf>[0] }, n = 0): string => eventsOf(step.events, 'attack')[n]!.roll.mode;
const carrying = (character: Character, index: string): Character => ({ ...character, inventory: [...character.inventory, { index, count: 1 }] });
const optionOf = (enc: Encounter, id: string, feature: string) => turnOptions(enc, id).features.find((option) => option.feature === feature);

describe('levels 13 to 16', () => {
  describe('Fighter', () => {
    const duel = (id: Parameters<typeof hero>[0], level: number): Encounter => arena([pc(hero(id, level)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'near')]);
    const sword = (target: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}, by = 'lira'): CombatCommand => hit(by, target, 'greatsword', extra);

    it('has a second use of Indomitable and a feat at levels 14 and 16', () => {
      expect(characterView(hero('lira', 13), content).resources).toMatchObject({ indomitable: 2 });
      expect(hero('lira', 16).build.feats).toHaveLength(6);
    });

    it('has Advantage on its next attack against a creature it has missed (Studied Attacks)', () => {
      // A 1, and the 1 that Heroic Inspiration rolls in its place.
      const missed = act(duel('lira', 13), sword('o1'), d20s([1, 1]));
      expect(ids(missed.encounter.combatants.o1!.effects)).toContain('studied');
      expect(turnOptions(missed.encounter, 'lira').attacks.find((attack) => attack.weapon === 'greatsword')!.targets.find((target) => target.id === 'o1')).toMatchObject({ advantage: ['Studied Attacks'] });
      // Not against the other Ogre.
      expect(mode(act(missed.encounter, sword('o2'), d20s([15])))).toBe('normal');
      const next = act(missed.encounter, sword('o1'), d20s([3, 15]));
      expect(mode(next)).toBe('advantage');
      // The Advantage is for one attack.
      expect(ids(next.encounter.combatants.o1!.effects)).not.toContain('studied');
      expect(mode(act(next.encounter, sword('o1'), d20s([15])))).toBe('normal');
      expect(ids(act(duel('lira', 12), sword('o1'), d20s([1, 1])).encounter.combatants.o1!.effects)).not.toContain('studied');
    });

    it('scores a Critical Hit on an 18 as a Champion of level 15 (Superior Critical)', () => {
      expect(eventsOf(act(duel('lira', 15), sword('o1'), d20s([18])).events, 'attack')[0]!.critical).toBe(true);
      expect(eventsOf(act(duel('lira', 14), sword('o1'), d20s([18])).events, 'attack')[0]!.critical).toBe(false);
    });

    it('rolls a d8 for a maneuver once a turn when no Superiority Die is left (Relentless)', () => {
      const BM = 'lira-battle-master';
      const dry = (level: number): Encounter => {
        const lira = hero('lira-battle-master', level);
        lira.resourcesUsed['superiority-dice'] = characterView(lira, content).resources['superiority-dice']!;
        return arena([pc(lira), monster('ogre', 'o1', 'near')]);
      };
      const enc = dry(15);
      expect(enc.combatants[BM]!.resources).toMatchObject({ 'superiority-dice': 0 });
      const blow = act(enc, sword('o1', { maneuver: 'menacing-attack' }, BM), d20s([15, 2], 3));
      expect(parts(blow)).toContain('Menacing Attack 1d8 slashing');
      expect(blow.encounter.combatants[BM]!.resources).toMatchObject({ 'superiority-dice': 0 });
      expect(code(() => act(blow.encounter, sword('o1', { maneuver: 'menacing-attack' }, BM), d20s([15, 2], 3)))).not.toBe('no error');
      expect(code(() => act(dry(14), sword('o1', { maneuver: 'menacing-attack' }, BM), d20s([15, 2], 3)))).not.toBe('no error');
      // With dice left, the d8 still comes first and spends none; the next maneuver of the turn takes the Battle Master's own die.
      const full = arena([pc(hero('lira-battle-master', 15)), monster('stone-giant', 'o1', 'near')]);
      const dice = full.combatants[BM]!.resources!['superiority-dice']!;
      const first = act(full, sword('o1', { maneuver: 'menacing-attack' }, BM), d20s([15, 2], 3));
      expect(parts(first)).toContain('Menacing Attack 1d8 slashing');
      expect(first.encounter.combatants[BM]!.resources!['superiority-dice']).toBe(dice);
      const second = act(first.encounter, sword('o1', { maneuver: 'menacing-attack' }, BM), d20s([15, 2], 3));
      expect(parts(second)).toContain('Menacing Attack 1d10 slashing');
      expect(second.encounter.combatants[BM]!.resources!['superiority-dice']).toBe(dice - 1);
    });

    it('teleports up to 30 feet when it surges, as an Eldritch Knight of level 15 (Arcane Charge)', () => {
      const EK = 'lira-eldritch';
      const enc = duel(EK, 15);
      expect(optionOf(enc, EK, 'arcane-charge')).toBeUndefined();
      const surged = act(enc, use(EK, 'action-surge')).encounter;
      expect(optionOf(surged, EK, 'arcane-charge')).toMatchObject({ cost: 'free' });
      const from = surged.combatants[EK]!.at!;
      const charged = act(surged, use(EK, 'arcane-charge', { at: { x: from.x, y: from.y + 5 } }));
      expect(charged.encounter.combatants[EK]!.at).toEqual({ x: from.x, y: from.y + 5 });
      expect(charged.encounter.combatants[EK]!.turn.movement).toBe(surged.combatants[EK]!.turn.movement);
      expect(code(() => act(charged.encounter, use(EK, 'arcane-charge', { at: from })))).not.toBe('no error');
      expect(code(() => act(surged, use(EK, 'arcane-charge', { at: { x: from.x, y: from.y + 8 } })))).not.toBe('no error');
    });
  });

  describe('Rogue', () => {
    /** Lira next to the Ogre, so that Doran's arrow is a Sneak Attack. */
    const flanked = (doran: Character, foes = ['o1']): Encounter => {
      let enc = arena([pc(hero('lira', 5)), pc(doran), ...foes.map((id) => monster('ogre', id, 'near'))]);
      enc = act(enc, { type: 'move', actorId: 'lira', toward: 'o1' }).encounter;
      return act(enc, { type: 'end_turn', actorId: 'lira' }).encounter;
    };
    const shot = (extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}, by = 'doran'): CombatCommand => hit(by, 'o1', 'shortbow', extra);
    const sneak = (step: { events: Parameters<typeof eventsOf>[0] }): string | undefined => eventsOf(step.events, 'damage')[0]!.parts.find((part) => part.label === 'Sneak Attack')?.dice;

    it('dazes, knocks out or blinds with a Sneak Attack at level 14 (Devious Strikes)', () => {
      const enc = flanked(hero('doran', 14));
      expect(turnOptions(enc, 'doran').cunning).toEqual({ effects: ['trip', 'withdraw', 'daze', 'knock-out', 'obscure'], limit: 2, dice: 7, costs: { trip: 1, withdraw: 1, daze: 2, 'knock-out': 6, obscure: 3 } });
      expect(turnOptions(flanked(hero('doran', 13)), 'doran').cunning).toEqual({ effects: ['trip', 'withdraw'], limit: 2 });
      expect(code(() => act(flanked(hero('doran', 13)), shot({ cunning: ['daze'] }), d20s([15, 3])))).toBe('no-feature');

      // Daze costs 2d6 of the 7d6: the Ogre fails its CON save and does one thing on its next turn.
      const dazed = act(enc, shot({ cunning: ['daze'] }), d20s([15, 3]));
      expect(sneak(dazed)).toBe('5d6');
      expect(eventsOf(dazed.events, 'save')[0]).toMatchObject({ combatantId: 'o1', ability: 'con', success: false });
      expect(ids(dazed.encounter.combatants.o1!.effects)).toContain('dazed');
      const ogre = turnOf(dazed.encounter, 'o1');
      const moved = act(ogre, { type: 'move', actorId: 'o1', toward: 'doran' }).encounter;
      expect(turnOptions(moved, 'o1').attacks).toEqual([]);
      expect(ids(after(dazed.encounter, 'doran').combatants.o1!.effects)).not.toContain('dazed');

      // Knock Out costs 6d6: Unconscious for a minute, until it is hurt or makes the save at the end of a turn.
      const out = act(enc, shot({ cunning: ['knock-out'] }), d20s([15, 3]));
      expect(sneak(out)).toBe('1d6');
      expect(out.encounter.combatants.o1!.conditions).toMatchObject([{ id: 'unconscious', source: 'knock-out' }, { id: 'prone', source: 'knock-out' }]);
      const woken = act(after(out.encounter, 'lira'), hit('lira', 'o1', 'greatsword'), d20s([15, 15]));
      expect(ids(woken.encounter.combatants.o1!.conditions)).not.toContain('unconscious');
      expect(ids(after(out.encounter, 'lira').combatants.o1!.conditions)).toContain('unconscious');
      expect(ids(after(out.encounter, 'lira', 19).combatants.o1!.conditions)).not.toContain('unconscious');

      // Obscure costs 3d6: Blinded until the end of its next turn.
      const dark = act(enc, shot({ cunning: ['obscure'] }), d20s([15, 3]));
      expect(sneak(dark)).toBe('4d6');
      expect(eventsOf(dark.events, 'save')[0]).toMatchObject({ ability: 'dex', success: false });
      expect(ids(dark.encounter.combatants.o1!.conditions)).toContain('blinded');
      expect(ids(after(dark.encounter, 'o1').combatants.o1!.conditions)).toContain('blinded');
      expect(ids(after(dark.encounter, 'doran').combatants.o1!.conditions)).not.toContain('blinded');

      // Two effects, as long as the dice pay for both.
      expect(sneak(act(enc, shot({ cunning: ['daze', 'obscure'] }), d20s([15, 3, 3])))).toBe('2d6');
      expect(code(() => act(enc, shot({ cunning: ['knock-out', 'daze'] }), d20s([15, 3, 3])))).toBe('no-dice');
    });

    it('is proficient in Wisdom and Charisma saves at level 15 (Slippery Mind)', () => {
      const saves = (level: number) => characterView(hero('doran', level), content).sheet;
      // Proficiency Bonus 5 on top of the modifiers.
      expect(saves(15).savingThrows.wis - saves(15).abilityModifiers.wis).toBe(5);
      expect(saves(15).savingThrows.cha - saves(15).abilityModifiers.cha).toBe(5);
      expect(saves(14).savingThrows.wis - saves(14).abilityModifiers.wis).toBe(0);
    });

    it('attunes to a fourth magic item as a Thief of level 13, and may keep the charge it spends (Use Magic Device)', () => {
      expect(characterView(hero('doran', 13), content).attunement).toMatchObject({ limit: 4 });
      expect(characterView(hero('doran', 12), content).attunement).toMatchObject({ limit: 3 });
      expect(characterView(hero('doran-assassin', 13), content).attunement).toMatchObject({ limit: 3 });

      const WAND = 'wand-of-magic-missiles';
      const armed = (id: 'doran' | 'doran-assassin'): Encounter => arena([pc(withMagic(hero(id, 13), [{ index: WAND, count: 1 }])), monster('ogre', 'o1', 'near')]);
      const missiles = (id: string): CombatCommand => cast(id, 'magic-missile', { from: WAND, targets: ['o1', 'o1', 'o1'] });
      // The d6 comes first: on a 6 the wand keeps its charge. Then the three darts.
      const kept = act(armed('doran'), missiles('doran'), fixedRng([6, 1, 1, 1]));
      expect(used(kept)).toContain('use-magic-device');
      expect(kept.encounter.combatants.doran!.resources).toMatchObject({ 'charges:wand-of-magic-missiles': 7 });
      expect(act(armed('doran'), missiles('doran'), fixedRng([5, 1, 1, 1])).encounter.combatants.doran!.resources).toMatchObject({ 'charges:wand-of-magic-missiles': 6 });
      expect(act(armed('doran-assassin'), missiles('doran-assassin'), fixedRng([1, 1, 1])).encounter.combatants['doran-assassin']!.resources).toMatchObject({ 'charges:wand-of-magic-missiles': 6 });
    });

    it('adds poison that Resistance does not stop, as an Assassin of level 13 (Envenom Weapons)', () => {
      const enc = flanked(carrying(hero('doran-assassin', 13), 'poisoners-kit'));
      // The Ogre fails its CON save: Poisoned, and 2d6 Poison damage.
      const stung = act(enc, shot({ cunning: ['poison'] }, 'doran-assassin'), d20s([15, 15, 3]));
      expect(ids(stung.encounter.combatants.o1!.conditions)).toContain('poisoned');
      expect(eventsOf(stung.events, 'damage')[1]).toMatchObject({ targetId: 'o1', amount: 2 });
      expect(eventsOf(stung.events, 'damage')[1]!.parts[0]).toMatchObject({ dice: '2d6', type: 'poison' });
      const plainly = act(flanked(carrying(hero('doran-assassin', 12), 'poisoners-kit')), shot({ cunning: ['poison'] }, 'doran-assassin'), d20s([15, 15, 3]));
      expect(eventsOf(plainly.events, 'damage')).toHaveLength(1);
    });

    it('trips a second creature as an Arcane Trickster of level 13 (Versatile Trickster)', () => {
      const enc = flanked(hero('doran-trickster', 13), ['o1', 'o2']);
      const trip = act(enc, shot({ cunning: ['trip'] }, 'doran-trickster'), d20s([15, 3, 3]));
      expect(used(trip)).toContain('versatile-trickster');
      expect(ids(trip.encounter.combatants.o1!.conditions)).toContain('prone');
      expect(ids(trip.encounter.combatants.o2!.conditions)).toContain('prone');
      const one = act(flanked(hero('doran-trickster', 12), ['o1', 'o2']), shot({ cunning: ['trip'] }, 'doran-trickster'), d20s([15, 3]));
      expect(ids(one.encounter.combatants.o2!.conditions)).not.toContain('prone');
    });

    it('turns Invisible until it attacks, as a Soulknife of level 13 (Psychic Veil)', () => {
      const SK = 'doran-soulknife';
      const enc = arena([pc(hero(SK, 13)), monster('ogre', 'o1', 'near')]);
      expect(optionOf(enc, SK, 'psychic-veil')).toMatchObject({ cost: 'action', uses: 1 });
      const veiled = act(enc, use(SK, 'psychic-veil'));
      expect(veiled.encounter.combatants[SK]!.conditions).toMatchObject([{ id: 'invisible', source: 'psychic-veil' }]);
      expect(veiled.encounter.combatants[SK]!.resources).toMatchObject({ 'psychic-veil': 0 });
      // It lasts over the turns, and the next attack ends it.
      const later = after(veiled.encounter, SK);
      expect(ids(later.combatants[SK]!.conditions)).toContain('invisible');
      const struck = act(later, hit(SK, 'o1', 'shortbow'), d20s([3, 15]));
      expect(mode(struck)).toBe('advantage');
      expect(ids(struck.encounter.combatants[SK]!.conditions)).not.toContain('invisible');
      // Used up, it costs a Psionic Energy Die.
      const dice = struck.encounter.combatants[SK]!.resources!['psionic-dice']!;
      const again = act(after(struck.encounter, SK), use(SK, 'psychic-veil'));
      expect(again.encounter.combatants[SK]!.resources).toMatchObject({ 'psionic-dice': dice - 1 });
      expect(optionOf(arena([pc(hero('doran-soulknife', 12)), monster('ogre', 'o1', 'near')]), SK, 'psychic-veil')).toBeUndefined();
    });
  });

  describe('Barbarian', () => {
    const axe = (target: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}, by = 'korg'): CombatCommand => hit(by, target, 'greataxe', extra);
    const brawl = (id: Parameters<typeof hero>[0], level: number, others: Character[] = []): Encounter =>
      arena([pc(hero(id, level)), ...others.map((other) => pc(other)), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'near')]);

    it('staggers or opens up a creature with a Brutal Strike at level 13 (Improved Brutal Strike)', () => {
      const enc = brawl('korg', 13, [hero('lira', 5), hero('maren', 5)]);
      expect(turnOptions(enc, 'korg').attacks.find((attack) => attack.weapon === 'greataxe')!.brutal).toEqual(['forceful', 'hamstring', 'staggering', 'sundering']);
      expect(turnOptions(brawl('korg', 12), 'korg').attacks.find((attack) => attack.weapon === 'greataxe')!.brutal).toEqual(['forceful', 'hamstring']);

      // Staggering Blow: Disadvantage on the next save, and no Opportunity Attacks until Korg's next turn.
      const staggered = act(enc, axe('o1', { reckless: true, brutal: 'staggering' }), d20s([12], 5));
      expect(staggered.encounter.combatants.o1!.effects).toMatchObject([{ id: 'reeling', value: 1 }]);
      const from = staggered.encounter.combatants.korg!.at!;
      const away = act(staggered.encounter, { type: 'move', actorId: 'korg', to: { x: from.x, y: from.y + 4 } }, d20s([15, 15]));
      expect(eventsOf(away.events, 'attack').map((event) => event.attackerId)).not.toContain('o1');
      const unhurt = act(enc, axe('o1'), d20s([12], 5)).encounter;
      expect(eventsOf(act(unhurt, { type: 'move', actorId: 'korg', to: { x: from.x, y: from.y + 4 } }, d20s([15, 15])).events, 'attack').map((event) => event.attackerId)).toContain('o1');
      // Its next save: two dice, the lower counts. Then the blow is spent.
      const flame = act(until(staggered.encounter, 'maren'), cast('maren', 'sacred-flame', { targets: ['o1'] }), d20s([15, 2]));
      expect(eventsOf(flame.events, 'save')[0]!.roll).toMatchObject({ mode: 'disadvantage', disadvantage: ['Staggering Blow'], natural: 2 });
      expect(eventsOf(act(after(flame.encounter, 'maren'), cast('maren', 'sacred-flame', { targets: ['o1'] }), d20s([15])).events, 'save')[0]!.roll!.mode).toBe('normal');

      // Sundering Blow: the next attack by somebody else has + 5 to hit.
      const sundered = act(enc, axe('o1', { reckless: true, brutal: 'sundering' }), d20s([12], 5));
      expect(ids(sundered.encounter.combatants.o1!.effects)).toContain('sundered');
      const own = act(sundered.encounter, axe('o1'), d20s([3, 12]));
      expect(eventsOf(own.events, 'attack')[0]!.roll.extra).toEqual([]);
      expect(ids(own.encounter.combatants.o1!.effects)).toContain('sundered');
      const lira = until(sundered.encounter, 'lira');
      stand(lira, 'lira', lira.combatants.o1!.at!.x - 1, lira.combatants.o1!.at!.y);
      const helped = act(lira, hit('lira', 'o1', 'greatsword'), d20s([12]));
      expect(eventsOf(helped.events, 'attack')[0]!.roll.extra).toEqual([{ label: 'Sundering Blow', value: 5 }]);
      expect(ids(helped.encounter.combatants.o1!.effects)).not.toContain('sundered');
    });

    it('keeps its Rage without attacking, and has every use back at Initiative once (Persistent Rage)', () => {
      const raged = act(brawl('korg', 15), use('korg', 'rage'));
      expect(raged.encounter.combatants.korg!.effects.find((state) => state.id === 'rage')).not.toHaveProperty('until');
      // Two rounds with nothing done: still raging.
      const idle = after(after(raged.encounter, 'korg'), 'korg');
      expect(ids(idle.combatants.korg!.effects)).toContain('rage');
      expect(optionOf(idle, 'korg', 'rage')).toBeUndefined();

      const spent = hero('korg', 15);
      spent.resourcesUsed.rage = 5;
      const start = startEncounter({ zones: ZONES, combatants: [pc(spent), monster('ogre', 'o1', 'near')], board: plain() }, d20s(Array(6).fill(10)));
      expect(used(start)).toContain('persistent-rage');
      expect(start.encounter.combatants.korg!.resources).toMatchObject({ rage: 5, 'persistent-rage': 0 });
      // With a use left, nothing comes back.
      const some = hero('korg', 15);
      some.resourcesUsed.rage = 4;
      expect(startEncounter({ zones: ZONES, combatants: [pc(some), monster('ogre', 'o1', 'near')], board: plain() }, d20s(Array(6).fill(10))).encounter.combatants.korg!.resources).toMatchObject({ rage: 1, 'persistent-rage': 1 });
    });

    it('frightens the enemies within 30 feet as a Berserker of level 14 (Intimidating Presence)', () => {
      const enc = brawl('korg', 14);
      expect(optionOf(enc, 'korg', 'intimidating-presence')).toMatchObject({ cost: 'bonus', uses: 1, targets: ['o1', 'o2'] });
      // DC 8 + STR 5 + Proficiency 5. The first Ogre fails, the second saves.
      const roar = act(enc, use('korg', 'intimidating-presence'), d20s([3, 20]));
      expect(eventsOf(roar.events, 'save')[0]).toMatchObject({ combatantId: 'o1', ability: 'wis', dc: 18, success: false });
      expect(roar.encounter.combatants.o1!.conditions).toMatchObject([{ id: 'frightened', source: 'intimidating-presence' }]);
      expect(roar.encounter.combatants.o2!.conditions).toEqual([]);
      expect(roar.encounter.combatants.korg).toMatchObject({ resources: { 'intimidating-presence': 0 }, turn: { bonusUsed: true } });
      // The save is made again at the end of each of its turns.
      expect(ids(after(roar.encounter, 'korg').combatants.o1!.conditions)).toContain('frightened');
      expect(after(roar.encounter, 'korg', 20).combatants.o1!.conditions).toEqual([]);
      // The next use costs a use of Rage.
      const rages = roar.encounter.combatants.korg!.resources!.rage!;
      const again = act(after(roar.encounter, 'korg'), use('korg', 'intimidating-presence'), d20s([3, 3]));
      expect(again.encounter.combatants.korg!.resources).toMatchObject({ rage: rages - 1 });
      expect(optionOf(brawl('korg', 13), 'korg', 'intimidating-presence')).toBeUndefined();
    });

    it('takes a power of the wilds with its Rage as a Wild Heart of level 14 (Power of the Wilds)', () => {
      const WH = 'korg-wild-heart';
      const raged = act(brawl(WH, 14, [hero('lira', 5)]), use(WH, 'rage', { choice: 'bear' })).encounter;
      expect(optionOf(raged, WH, 'power-of-the-wilds')).toMatchObject({ cost: 'free', choices: ['falcon', 'lion', 'ram'] });
      expect(code(() => act(raged, use(WH, 'power-of-the-wilds', { choice: 'bear' })))).toBe('invalid-choice');

      // Ram: a melee hit knocks a Large or smaller creature Prone.
      const ram = act(raged, use(WH, 'power-of-the-wilds', { choice: 'ram' })).encounter;
      expect(optionOf(ram, WH, 'power-of-the-wilds')).toBeUndefined();
      expect(ids(act(ram, axe('o1', {}, WH), d20s([15], 5)).encounter.combatants.o1!.conditions)).toContain('prone');

      // Lion: an enemy within 5 feet of Korg has Disadvantage against anybody else.
      const lion = act(raged, use(WH, 'power-of-the-wilds', { choice: 'lion' })).encounter;
      const ogre = until(lion, 'o1');
      stand(ogre, 'lira', ogre.combatants.o1!.at!.x - 1, ogre.combatants.o1!.at!.y);
      stand(ogre, WH, ogre.combatants.o1!.at!.x - 1, ogre.combatants.o1!.at!.y + 1);
      expect(mode(act(ogre, hit('o1', 'lira', 'Greatclub'), d20s([3, 15])))).toBe('disadvantage');
      expect(mode(act(ogre, hit('o1', WH, 'Greatclub'), d20s([15])))).toBe('normal');

      // Falcon: a Fly Speed while it wears no armor.
      const falcon = act(raged, use(WH, 'power-of-the-wilds', { choice: 'falcon' })).encounter;
      expect(flying(falcon.combatants[WH]!)).toBe(true);
      expect(optionOf(act(brawl(WH, 13), use(WH, 'rage', { choice: 'bear' })).encounter, WH, 'power-of-the-wilds')).toBeUndefined();
    });

    it('takes the form of a divine warrior as a Zealot of level 14 (Rage of the Gods)', () => {
      const Z = 'korg-zealot';
      const enc = brawl(Z, 14, [hero('lira', 5)]);
      expect(optionOf(enc, Z, 'rage-of-the-gods')).toBeUndefined();
      const raged = act(enc, use(Z, 'rage')).encounter;
      expect(optionOf(raged, Z, 'rage-of-the-gods')).toMatchObject({ cost: 'free', uses: 1 });
      const form = act(raged, use(Z, 'rage-of-the-gods')).encounter;
      expect(ids(form.combatants[Z]!.effects)).toContain('rage-of-the-gods');
      expect(form.combatants[Z]!.resources).toMatchObject({ 'rage-of-the-gods': 0 });
      expect(flying(form.combatants[Z]!)).toBe(true);

      // A friend within 30 feet that would drop to 0 Hit Points has Korg's level in Hit Points instead: a Reaction and a use of Rage.
      const rages = form.combatants[Z]!.resources!.rage!;
      const ogre = until(form, 'o1');
      ogre.combatants.lira!.hp = 3;
      stand(ogre, 'lira', ogre.combatants.o1!.at!.x - 1, ogre.combatants.o1!.at!.y);
      const saved = act(ogre, hit('o1', 'lira', 'Greatclub'), d20s([19], 6));
      expect(eventsOf(saved.events, 'feature').find((event) => event.feature === 'rage-of-the-gods')).toMatchObject({ combatantId: Z, targets: ['lira'] });
      expect(saved.encounter.combatants.lira!.hp).toBe(14);
      expect(saved.encounter.combatants[Z]).toMatchObject({ reactionUsed: true, resources: { rage: rages - 1 } });
      // Taken on the turn the Rage begins only.
      expect(optionOf(after(raged, Z), Z, 'rage-of-the-gods')).toBeUndefined();
    });
  });

  describe('Monk', () => {
    it('is proficient in every save, and rolls a failed one again for 1 Focus Point (Disciplined Survivor)', () => {
      const sheet = (level: number) => characterView(hero('suna', level), content).sheet;
      for (const ability of ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const) expect(sheet(14).savingThrows[ability] - sheet(14).abilityModifiers[ability]).toBe(5);
      expect(sheet(13).savingThrows.con - sheet(13).abilityModifiers.con).toBe(0);
    });

    it('rolls a failed save again for 1 Focus Point, and deflects a hit of any damage (Disciplined Survivor, Deflect Energy)', () => {
      const facing = (level: number): Encounter => turnOf(arena([pc(hero('suna', level)), foe(knowing(hero('tavi', 5), 'hold-person'))]), 'tavi');
      // The first die fails against Tavi's DC 15, the second makes it.
      const held = act(facing(14), cast('tavi', 'hold-person', { slotLevel: 2, targets: ['suna'] }), d20s([2, 15]));
      expect(used(held)).toContain('disciplined-survivor');
      expect(eventsOf(held.events, 'save').map((event) => event.success)).toEqual([false, true]);
      expect(held.encounter.combatants.suna!.conditions).toEqual([]);
      expect(held.encounter.combatants.suna!.resources).toMatchObject({ focus: 13 });
      expect(ids(act(facing(13), cast('tavi', 'hold-person', { slotLevel: 2, targets: ['suna'] }), d20s([2])).encounter.combatants.suna!.conditions)).toContain('paralyzed');

      // Fire Bolt 2d10: 10 Fire damage, and the d10 + DEX + Monk level takes it all off.
      const bolt = act(facing(13), cast('tavi', 'fire-bolt', { targets: ['suna'] }), d20s([18, 19], 5));
      expect(used(bolt)).toContain('deflect-attacks');
      expect(eventsOf(bolt.events, 'damage')[0]).toMatchObject({ targetId: 'suna', amount: 0, adjustments: ['reduced'] });
      const burnt = act(facing(12), cast('tavi', 'fire-bolt', { targets: ['suna'] }), d20s([18], 5));
      expect(eventsOf(burnt.events, 'damage')[0]).toMatchObject({ targetId: 'suna', amount: 10, adjustments: [] });
    });

    it('starts a fight with 4 Focus Points when it has 3 or fewer (Perfect Focus)', () => {
      const tired = (level: number, used: Record<string, number>) => {
        const suna = hero('suna', level);
        Object.assign(suna.resourcesUsed, used);
        return startEncounter({ zones: ZONES, combatants: [pc(suna), monster('ogre', 'o1', 'near')], board: plain() }, d20s(Array(6).fill(10)));
      };
      // Uncanny Metabolism spent already: Perfect Focus fills in.
      const start = tired(15, { focus: 14, 'uncanny-metabolism': 1 });
      expect(used(start)).toContain('perfect-focus');
      expect(start.encounter.combatants.suna!.resources).toMatchObject({ focus: 4 });
      expect(tired(15, { focus: 10, 'uncanny-metabolism': 1 }).encounter.combatants.suna!.resources).toMatchObject({ focus: 5 });
      expect(tired(14, { focus: 13, 'uncanny-metabolism': 1 }).encounter.combatants.suna!.resources).toMatchObject({ focus: 1 });
    });
  });
  describe('Paladin', () => {
    const mace = (id: string, target: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}): CombatCommand => hit(id, target, 'longsword', extra);
    /** The Paladin, Lira beside it, and an Ogre in reach of both. */
    const stand3 = (id: Parameters<typeof hero>[0], level: number): Encounter => {
      const enc = arena([pc(hero(id, level)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
      const at = enc.combatants.o1!.at!;
      stand(enc, id, at.x - 1, at.y);
      stand(enc, 'lira', at.x - 1, at.y + 1);
      return enc;
    };

    it('has the level 4 spells of its oath always prepared at level 13, as a Gloom Stalker has Greater Invisibility', () => {
      const known = (id: Parameters<typeof hero>[0], level: number): string[] => characterView(hero(id, level), content).sheet.spells.map((spell) => spell.index);
      expect(known('aldric', 13)).toEqual(expect.arrayContaining(['freedom-of-movement', 'guardian-of-faith']));
      expect(known('aldric-vengeance', 13)).toEqual(expect.arrayContaining(['banishment', 'dimension-door']));
      expect(known('aldric-ancients', 13)).toEqual(expect.arrayContaining(['ice-storm', 'stoneskin']));
      expect(known('nira-gloom', 13)).toContain('greater-invisibility');
      expect(known('aldric-vengeance', 12)).not.toContain('banishment');
    });

    it('takes conditions off with Lay on Hands at level 14, 5 Hit Points each (Restoring Touch)', () => {
      const cursed = (level: number): Encounter => {
        const enc = stand3('aldric', level);
        enc.combatants.lira!.conditions.push({ id: 'blinded', source: 'test' }, { id: 'frightened', source: 'test' }, { id: 'poisoned', source: 'test' });
        enc.combatants.lira!.hp -= 5;
        return enc;
      };
      const enc = cursed(14);
      const pool = enc.combatants.aldric!.resources!['lay-on-hands']!;
      expect(turnOptions(enc, 'aldric').features.filter((option) => option.feature === 'lay-on-hands').map((option) => option.choices)).toEqual([['heal'], ['poison'], ['restore']]);
      const touched = act(enc, use('aldric', 'lay-on-hands', { targets: ['lira'], choice: 'restore' }));
      expect(ids(touched.encounter.combatants.lira!.conditions)).toEqual(['poisoned']);
      expect(touched.encounter.combatants.aldric!.resources).toMatchObject({ 'lay-on-hands': pool - 10 });
      expect(code(() => act(cursed(13), use('aldric', 'lay-on-hands', { targets: ['lira'], choice: 'restore' })))).toBe('invalid-choice');
      // With 5 Hit Points left in the pool, one condition goes.
      const low = cursed(14);
      low.combatants.aldric!.resources!['lay-on-hands'] = 9;
      expect(ids(act(low, use('aldric', 'lay-on-hands', { targets: ['lira'], choice: 'restore' })).encounter.combatants.lira!.conditions)).toEqual(['frightened', 'poisoned']);
    });

    it('shelters its aura when it smites, as a Paladin of Devotion of level 15 (Smite of Protection)', () => {
      const smitten = (level: number) => act(stand3('aldric', level), mace('aldric', 'o1', { onHit: { spell: 'divine-smite' } }), d20s([15], 3));
      const smite = smitten(15);
      expect(used(smite)).toContain('smite-of-protection');
      expect(ids(smite.encounter.combatants.aldric!.effects)).toContain('smite-of-protection');
      // The Ogre swings at Lira, 5 feet from Aldric: Half Cover, + 2 to her Armor Class.
      const ogre = until(smite.encounter, 'o1');
      // (Sap: the Ogre rolls twice.)
      const blow = eventsOf(act(ogre, hit('o1', 'lira', 'Greatclub'), d20s([10, 10])).events, 'attack')[0]!;
      const bare = eventsOf(act(until(smitten(14).encounter, 'o1'), hit('o1', 'lira', 'Greatclub'), d20s([10, 10])).events, 'attack')[0]!;
      expect(blow).toMatchObject({ cover: 'half', armorClass: bare.armorClass + 2 });
      expect(bare).not.toHaveProperty('cover');
      // Until Aldric's next turn starts.
      expect(ids(until(smite.encounter, 'aldric').combatants.aldric!.effects)).toContain('smite-of-protection');
      expect(ids(after(smite.encounter, 'aldric').combatants.aldric!.effects)).not.toContain('smite-of-protection');
    });

    it('answers every attack roll of the creature it swore against, as a Paladin of Vengeance of level 15 (Soul of Vengeance)', () => {
      const AV = 'aldric-vengeance';
      const sworn = (level: number): Encounter => until(act(stand3(AV, level), use(AV, 'vow-of-enmity', { targets: ['o1'] })).encounter, 'o1');
      // The Ogre misses Lira, and Aldric strikes it with his Reaction.
      const answered = act(sworn(15), hit('o1', 'lira', 'Greatclub'), d20s([2, 15, 15]));
      expect(eventsOf(answered.events, 'feature').find((event) => event.feature === 'soul-of-vengeance')).toMatchObject({ combatantId: AV, targets: ['o1'] });
      expect(eventsOf(answered.events, 'attack').map((event) => event.attackerId)).toEqual(['o1', AV]);
      expect(answered.encounter.combatants[AV]!.reactionUsed).toBe(true);
      expect(eventsOf(act(sworn(14), hit('o1', 'lira', 'Greatclub'), d20s([2])).events, 'attack')).toHaveLength(1);
    });

    it('stays on its feet once, as a Paladin of the Ancients of level 15 (Undying Sentinel)', () => {
      const AA = 'aldric-ancients';
      const dying = (level: number): Encounter => {
        const enc = until(stand3(AA, level), 'o1');
        enc.combatants[AA]!.hp = 5;
        return enc;
      };
      // 1 Hit Point instead of 0, and three times the Paladin's level on top.
      const stood = act(dying(15), hit('o1', AA, 'Greatclub'), d20s([19], 6));
      expect(used(stood)).toContain('undying-sentinel');
      expect(stood.encounter.combatants[AA]).toMatchObject({ hp: 46, resources: { 'undying-sentinel': 0 } });
      stood.encounter.combatants[AA]!.hp = 5;
      expect(act(after(stood.encounter, 'o1'), hit('o1', AA, 'Greatclub'), d20s([19], 6)).encounter.combatants[AA]!.hp).toBe(0);
      expect(act(dying(14), hit('o1', AA, 'Greatclub'), d20s([19], 6)).encounter.combatants[AA]!.hp).toBe(0);
    });
  });

  describe('Ranger', () => {
    const bow = (id: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}): CombatCommand => hit(id, 'o1', 'longbow', extra);
    const hunt = (id: Parameters<typeof hero>[0], level: number): Encounter => arena([pc(hero(id, level)), monster('ogre', 'o1', 'near')]);
    /** The Ogre's turn, with the Ranger next to it. */
    const cornered = (enc: Encounter, id: string): Encounter => {
      const ogre = until(enc, 'o1');
      stand(ogre, id, ogre.combatants.o1!.at!.x - 1, ogre.combatants.o1!.at!.y);
      return ogre;
    };

    it("keeps its Concentration on Hunter's Mark when it is hurt (Relentless Hunter)", () => {
      const marked = (level: number): Encounter => cornered(act(hunt('nira', level), cast('nira', 'hunters-mark', { targets: ['o1'] })).encounter, 'nira');
      const kept = act(marked(13), hit('o1', 'nira', 'Greatclub'), d20s([19], 4));
      expect(eventsOf(kept.events, 'save')).toEqual([]);
      expect(kept.encounter.combatants.nira!.concentration).toBe('hunters-mark');
      const tried = act(marked(12), hit('o1', 'nira', 'Greatclub'), d20s([19, 1], 4));
      expect(eventsOf(tried.events, 'save')[0]).toMatchObject({ ability: 'con', success: false });
      expect(tried.encounter.combatants.nira!.concentration).toBeUndefined();
    });

    it("turns Invisible until the end of its next turn, whatever it does (Nature's Veil)", () => {
      const enc = hunt('nira', 14);
      const uses = enc.combatants.nira!.resources!['natures-veil']!;
      expect(uses).toBeGreaterThanOrEqual(1);
      expect(optionOf(enc, 'nira', 'natures-veil')).toMatchObject({ cost: 'bonus', uses });
      const veiled = act(enc, use('nira', 'natures-veil'));
      expect(veiled.encounter.combatants.nira).toMatchObject({ conditions: [{ id: 'invisible', source: 'natures-veil' }], resources: { 'natures-veil': uses - 1 }, turn: { bonusUsed: true } });
      // An attack does not end it: Advantage for being unseen, now and on the next turn.
      const shot = act(veiled.encounter, bow('nira'), d20s([3, 15]));
      expect(mode(shot)).toBe('advantage');
      expect(ids(shot.encounter.combatants.nira!.conditions)).toContain('invisible');
      const next = after(shot.encounter, 'nira');
      expect(ids(next.combatants.nira!.conditions)).toContain('invisible');
      expect(ids(after(next, 'o1').combatants.nira!.conditions)).not.toContain('invisible');
      expect(optionOf(hunt('nira', 13), 'nira', 'natures-veil')).toBeUndefined();
    });

    it("halves the damage that hurts most with its Reaction, as a Hunter of level 15 (Superior Hunter's Defense)", () => {
      // Greatclub 2d8 + 4: 16 Bludgeoning damage.
      const struck = act(cornered(hunt('nira', 15), 'nira'), hit('o1', 'nira', 'Greatclub'), d20s([19], 6));
      expect(used(struck)).toContain('superior-hunters-defense');
      expect(eventsOf(struck.events, 'damage')[0]).toMatchObject({ rolled: 16, amount: 8, adjustments: ['resistance'] });
      expect(struck.encounter.combatants.nira).toMatchObject({ reactionUsed: true, effects: [{ id: 'hunters-defense', damageType: 'bludgeoning' }] });
      // Until the turn ends.
      expect(ids(after(struck.encounter, 'nira').combatants.nira!.effects)).not.toContain('hunters-defense');
      expect(eventsOf(act(cornered(hunt('nira', 14), 'nira'), hit('o1', 'nira', 'Greatclub'), d20s([19], 6)).events, 'damage')[0]).toMatchObject({ amount: 16 });
    });

    it('shares a spell it casts on itself with its beast, as a Beast Master of level 15 (Share Spells)', () => {
      const NB = 'nira-beast';
      const BEAST = 'nira-beast-beast-of-the-land';
      const hurt = (level: number): Encounter => {
        const nira = hero(NB, level);
        const ranger = pc({ ...nira, build: { ...nira.build, preparedSpells: nira.build.preparedSpells!.map((spell) => (spell === 'ensnaring-strike' ? 'protection-from-energy' : spell)) } });
        const enc = arena([ranger, ...companionBodies(ranger, content), monster('ogre', 'o1', 'near')]);
        enc.combatants[NB]!.hp -= 20;
        enc.combatants[BEAST]!.hp -= 20;
        return enc;
      };
      const healed = act(hurt(15), cast(NB, 'cure-wounds', { targets: [NB] }), d20s([], 4));
      expect(eventsOf(healed.events, 'heal').map((event) => event.targetId)).toEqual([NB, BEAST]);
      expect(eventsOf(act(hurt(14), cast(NB, 'cure-wounds', { targets: [NB] }), d20s([], 4)).events, 'heal').map((event) => event.targetId)).toEqual([NB]);
      // A spell it concentrates on holds on both.
      const warded = act(hurt(15), cast(NB, 'protection-from-energy', { targets: [NB], choice: 'cold' })).encounter;
      expect(warded.combatants[NB]).toMatchObject({ concentration: 'protection-from-energy', effects: [{ id: 'energy-protection', damageType: 'cold' }] });
      expect(warded.combatants[BEAST]!.effects).toMatchObject([{ id: 'energy-protection', damageType: 'cold', concentrationOf: NB }]);
      // A spell cast on somebody else is that one's alone.
      expect(eventsOf(act(hurt(15), cast(NB, 'cure-wounds', { targets: [BEAST] }), d20s([], 4)).events, 'heal').map((event) => event.targetId)).toEqual([BEAST]);
    });

    it('makes an attack against it harder with its Reaction, as a Gloom Stalker of level 15 (Shadowy Dodge)', () => {
      const NG = 'nira-gloom';
      const dodged = act(cornered(hunt(NG, 15), NG), hit('o1', NG, 'Greatclub'), d20s([19, 2]));
      expect(eventsOf(dodged.events, 'attack')[0]!.roll).toMatchObject({ mode: 'disadvantage', disadvantage: ['Shadowy Dodge'], natural: 2 });
      expect(dodged.encounter.combatants[NG]!.reactionUsed).toBe(true);
      expect(mode(act(cornered(hunt(NG, 14), NG), hit('o1', NG, 'Greatclub'), d20s([19])))).toBe('normal');
      // Switched off, the Reaction is kept.
      const kept = cornered(hunt(NG, 15), NG);
      kept.combatants[NG]!.settings = { ...kept.combatants[NG]!.settings!, reactions: { 'shadowy-dodge': false } };
      expect(mode(act(kept, hit('o1', NG, 'Greatclub'), d20s([19])))).toBe('normal');
      expect(characterView(hero(NG, 15), content).automatic.map((entry) => entry.id)).toContain('shadowy-dodge');
      expect(characterView(hero(NG, 14), content).automatic.map((entry) => entry.id)).not.toContain('shadowy-dodge');
    });
  });

  describe('Cleric', () => {
    it('strikes for 2d8 at level 14, or gives Temporary Hit Points with a cantrip (Improved Blessed Strikes)', () => {
      const fight = (level: number): Encounter => arena([pc(hero('maren', level)), monster('ogre', 'o1', 'near')]);
      expect(parts(act(fight(14), hit('maren', 'o1', 'mace'), d20s([15], 3)))).toContain('Divine Strike 2d8 radiant');
      expect(parts(act(fight(13), hit('maren', 'o1', 'mace'), d20s([15], 3)))).toContain('Divine Strike 1d8 radiant');

      // Potent Spellcasting: Sacred Flame hurts the Ogre, and the one hurt most within 60 feet has twice the Wisdom modifier in Temporary Hit Points.
      const potent = (level: number): Encounter => {
        const maren = hero('maren', level);
        maren.build.blessedStrikes = 'potent-spellcasting';
        const enc = arena([pc(maren), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
        enc.combatants.lira!.hp = 10;
        return enc;
      };
      const flame = act(potent(14), cast('maren', 'sacred-flame', { targets: ['o1'] }), d20s([2], 4));
      const wis = flame.encounter.combatants.maren!.sheet!.abilityModifiers.wis;
      expect(flame.encounter.combatants.lira!.tempHp).toBe(2 * wis);
      expect(flame.encounter.combatants.maren!.tempHp ?? 0).toBe(0);
      // A save made, no damage, no vitality.
      expect(act(potent(14), cast('maren', 'sacred-flame', { targets: ['o1'] }), d20s([20], 4)).encounter.combatants.lira!.tempHp ?? 0).toBe(0);
      expect(act(potent(13), cast('maren', 'sacred-flame', { targets: ['o1'] }), d20s([2], 4)).encounter.combatants.lira!.tempHp ?? 0).toBe(0);
    });
  });

  describe('Druid', () => {
    const grove = (id: Parameters<typeof hero>[0], level: number): Encounter => arena([pc(hero(id, level)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);

    it('strikes for 2d8 at level 15, or sends its cantrips 300 feet farther (Improved Elemental Fury)', () => {
      const staff = (level: number) => act(grove('yaren', level), hit('yaren', 'o1', 'quarterstaff'), d20s([15], 3));
      expect(parts(staff(15)).some((part) => part.startsWith('Primal Strike 2d8'))).toBe(true);
      expect(parts(staff(14)).some((part) => part.startsWith('Primal Strike 1d8'))).toBe(true);
      const reach = (level: number): number | undefined => {
        const yaren = hero('yaren', level);
        yaren.build.elementalFury = 'potent-spellcasting';
        return turnOptions(arena([pc(yaren), monster('ogre', 'o1', 'near')]), 'yaren').spells.find((spell) => spell.level === 0 && typeof spell.range === 'number' && spell.range >= 10)?.range as number | undefined;
      };
      expect(reach(15)).toBe(reach(14)! + 300);
    });

    it("sets down a Cube that shelters its side, as a Druid of the Land of level 14 (Nature's Sanctuary)", () => {
      const enc = grove('yaren', 14);
      const shapes = enc.combatants.yaren!.resources!['wild-shape']!;
      expect(optionOf(enc, 'yaren', 'natures-sanctuary')).toMatchObject({ cost: 'action', teleport: { feet: 120, sight: true } });
      // Around a free square next to Lira.
      const lira = enc.combatants.lira!.at!;
      const set = act(enc, use('yaren', 'natures-sanctuary', { at: { x: lira.x + 1, y: lira.y } }));
      expect(set.encounter.combatants.yaren).toMatchObject({ resources: { 'wild-shape': shapes - 1 }, turn: { actions: 0 } });
      expect(set.encounter.combatants.yaren!.effects.find((state) => state.id === 'natures-sanctuary')).toMatchObject({ at: { x: lira.x + 1, y: lira.y } });
      // The Ogre's javelin... its club: Lira in the Cube has Half Cover, and Resistance to Lightning damage (the ward of the temperate land).
      const ogre = until(set.encounter, 'o1');
      stand(ogre, 'o1', lira.x - 2, lira.y);
      expect(eventsOf(act(ogre, hit('o1', 'lira', 'Greatclub'), d20s([10])).events, 'attack')[0]).toMatchObject({ cover: 'half' });
      // A Bonus Action moves it 60 feet at most; then Lira stands outside.
      const moved = act(after(set.encounter, 'yaren'), use('yaren', 'natures-sanctuary', { at: { x: lira.x + 6, y: lira.y } }));
      expect(moved.encounter.combatants.yaren).toMatchObject({ resources: { 'wild-shape': shapes - 1 }, turn: { bonusUsed: true, actions: 1 } });
      const later = until(moved.encounter, 'o1');
      stand(later, 'o1', lira.x - 2, lira.y);
      expect(eventsOf(act(later, hit('o1', 'lira', 'Greatclub'), d20s([10])).events, 'attack')[0]).not.toHaveProperty('cover');
      expect(optionOf(grove('yaren', 13), 'yaren', 'natures-sanctuary')).toBeUndefined();
    });

    it('adds moonlight to a hit in Beast form, and takes a friend along, as a Druid of the Moon of level 14 (Lunar Form)', () => {
      const YM = 'yaren-moon';
      const bear = (level: number): Encounter => act(grove(YM, level), use(YM, 'wild-shape', { choice: 'brown-bear' })).encounter;
      const bite = (level: number) => {
        const enc = bear(level);
        return act(enc, hit(YM, 'o1', enc.combatants[YM]!.attacks![0]!.name), d20s([15, 15], 3));
      };
      expect(parts(bite(14)).some((part) => part.startsWith('Lunar Radiance 2d10 radiant'))).toBe(true);
      expect(parts(bite(13)).some((part) => part.startsWith('Lunar Radiance'))).toBe(false);

      // Shared Moonlight: Lira, within 10 feet, lands within 10 feet of where the Druid does.
      const enc = grove(YM, 14);
      const from = enc.combatants[YM]!.at!;
      stand(enc, 'lira', from.x, from.y + 1);
      const guests = turnOptions(enc, YM).features.filter((option) => option.feature === 'moonlight-step').map((option) => option.targets);
      expect(guests).toEqual([undefined, ['lira']]);
      const stepped = act(enc, use(YM, 'moonlight-step', { at: { x: from.x, y: from.y - 5 }, targets: ['lira'] }));
      expect(stepped.encounter.combatants[YM]!.at).toEqual({ x: from.x, y: from.y - 5 });
      const lira = stepped.encounter.combatants.lira!.at!;
      expect(Math.max(Math.abs(lira.x - from.x), Math.abs(lira.y - (from.y - 5)))).toBeLessThanOrEqual(2);
      expect(code(() => act(grove(YM, 13), use(YM, 'moonlight-step', { at: { x: from.x, y: from.y - 5 }, targets: ['lira'] })))).toBe('invalid-target');
    });

    it('puts its spray around a friend, as a Druid of the Sea of level 14 (Oceanic Gift)', () => {
      const YS = 'yaren-sea';
      const enc = grove(YS, 14);
      const shapes = enc.combatants[YS]!.resources!['wild-shape']!;
      expect(turnOptions(enc, YS).features.filter((option) => option.feature === 'wrath-of-the-sea').map((option) => option.choices)).toEqual([undefined, ['gift', 'both']]);
      const given = act(enc, use(YS, 'wrath-of-the-sea', { choice: 'gift', targets: ['lira'] }));
      expect(given.encounter.combatants[YS]!.resources).toMatchObject({ 'wild-shape': shapes - 1 });
      expect(ids(given.encounter.combatants[YS]!.effects)).not.toContain('wrath-of-the-sea');
      expect(given.encounter.combatants.lira!.effects.find((state) => state.id === 'wrath-of-the-sea')).toMatchObject({ sourceId: YS, power: 'stormborn' });
      // Lira strikes with it on her turn, against the Druid's save DC, and has the Resistances of Stormborn.
      const lira = until(given.encounter, 'lira');
      stand(lira, 'lira', lira.combatants.o1!.at!.x - 1, lira.combatants.o1!.at!.y);
      expect(optionOf(lira, 'lira', 'wrath-of-the-sea')).toMatchObject({ cost: 'bonus', targets: ['o1'] });
      const spray = act(lira, use('lira', 'wrath-of-the-sea', { targets: ['o1'] }), d20s([2], 3));
      expect(eventsOf(spray.events, 'save')[0]).toMatchObject({ combatantId: 'o1', ability: 'con', dc: lira.combatants[YS]!.sheet!.spellcasting!.saveDc, success: false });
      expect(eventsOf(spray.events, 'damage')[0]!.parts[0]).toMatchObject({ type: 'cold', label: 'Wrath of the Sea' });
      // The Druid has none of its own, and can begin another with a use of Wild Shape.
      expect(optionOf(until(spray.encounter, YS), YS, 'wrath-of-the-sea')).toMatchObject({ cost: 'bonus', uses: shapes - 1 });
      // Two uses put it around both.
      const both = act(enc, use(YS, 'wrath-of-the-sea', { choice: 'both', targets: ['lira'] }));
      expect(both.encounter.combatants[YS]!.resources).toMatchObject({ 'wild-shape': shapes - 2 });
      expect(ids(both.encounter.combatants[YS]!.effects)).toContain('wrath-of-the-sea');
      expect(ids(both.encounter.combatants.lira!.effects)).toContain('wrath-of-the-sea');
      expect(code(() => act(grove(YS, 13), use(YS, 'wrath-of-the-sea', { choice: 'gift', targets: ['lira'] })))).toBe('no-feature');
    });

    it('is partly incorporeal in its Starry Form, as a Druid of the Stars of level 14 (Full of Stars)', () => {
      const YST = 'yaren-stars';
      const starry = (level: number): Encounter => {
        const enc = until(act(grove(YST, level), use(YST, 'starry-form', { choice: 'dragon' })).encounter, 'o1');
        stand(enc, YST, enc.combatants.o1!.at!.x - 1, enc.combatants.o1!.at!.y);
        return enc;
      };
      expect(eventsOf(act(starry(14), hit('o1', YST, 'Greatclub'), d20s([19, 15], 6)).events, 'damage')[0]).toMatchObject({ rolled: 16, amount: 8, adjustments: ['resistance'] });
      expect(eventsOf(act(starry(13), hit('o1', YST, 'Greatclub'), d20s([19, 15], 6)).events, 'damage')[0]).toMatchObject({ amount: 16 });
    });
  });

  describe('Bard', () => {
    const stage = (id: Parameters<typeof hero>[0], level: number): Encounter => arena([pc(hero(id, level)), monster('ogre', 'o1', 'near')]);

    it('turns its own miss with a Bardic Inspiration die, as a Bard of Lore of level 14 (Peerless Skill)', () => {
      const armored = (level: number): Encounter => {
        const enc = stage('melis', level);
        enc.combatants.o1!.ac = 18;
        return enc;
      };
      const dice = armored(14).combatants.melis!.resources!['bardic-inspiration']!;
      const weapon = armored(14).combatants.melis!.weapons![0]!.def.index;
      // The roll misses by a little: the d10 shows 9 and turns it.
      const base = eventsOf(act(armored(13), hit('melis', 'o1', weapon), d20s([8], 9)).events, 'attack')[0]!;
      expect(base.hit).toBe(false);
      const turned = act(armored(14), hit('melis', 'o1', weapon), d20s([8], 9));
      expect(eventsOf(turned.events, 'attack')[0]).toMatchObject({ hit: true, roll: { extra: [{ label: 'Peerless Skill', value: 9 }] } });
      expect(turned.encounter.combatants.melis!.resources).toMatchObject({ 'bardic-inspiration': dice - 1 });
      // A die that does not turn it is not spent.
      const short = act(armored(14), hit('melis', 'o1', weapon), d20s([8], 1));
      expect(eventsOf(short.events, 'attack')[0]!.hit).toBe(false);
      expect(short.encounter.combatants.melis!.resources).toMatchObject({ 'bardic-inspiration': dice });
    });

    it('attacks with a weapon as a Bonus Action after a spell, as a Bard of Valor of level 14 (Battle Magic)', () => {
      const MV = 'melis-valor';
      const enc = stage(MV, 14);
      const weapon = enc.combatants[MV]!.weapons![0]!.def.index;
      const bonus = (at: Encounter) => turnOptions(at, MV).attacks.filter((attack) => attack.bonus);
      expect(bonus(enc)).toEqual([]);
      const mocked = act(enc, cast(MV, 'vicious-mockery', { targets: ['o1'] }), d20s([2], 3)).encounter;
      expect(bonus(mocked).length).toBeGreaterThan(0);
      const struck = act(mocked, hit(MV, 'o1', weapon, { bonus: true }), d20s([15], 3));
      expect(used(struck)).toContain('battle-magic');
      expect(struck.encounter.combatants[MV]!.turn.bonusUsed).toBe(true);
      expect(bonus(struck.encounter)).toEqual([]);
      const before = act(stage(MV, 13), cast(MV, 'vicious-mockery', { targets: ['o1'] }), d20s([2], 3)).encounter;
      expect(bonus(before)).toEqual([]);
    });

    it('makes the first creature to hit it on a turn save or miss, as a Bard of Glamour of level 14 (Unbreakable Majesty)', () => {
      const MG = 'melis-glamour';
      const enc = stage(MG, 14);
      expect(optionOf(enc, MG, 'unbreakable-majesty')).toMatchObject({ cost: 'bonus', uses: 1 });
      const majestic = act(enc, use(MG, 'unbreakable-majesty')).encounter;
      expect(majestic.combatants[MG]).toMatchObject({ resources: { 'unbreakable-majesty': 0 }, turn: { bonusUsed: true } });
      expect(optionOf(majestic, MG, 'unbreakable-majesty')).toBeUndefined();
      const ogre = until(majestic, 'o1');
      stand(ogre, MG, ogre.combatants.o1!.at!.x - 1, ogre.combatants.o1!.at!.y);
      // The hit, then the Ogre's Charisma save: failed, and the attack misses.
      const turnedAway = act(ogre, hit('o1', MG, 'Greatclub'), d20s([19, 2]));
      expect(eventsOf(turnedAway.events, 'save')[0]).toMatchObject({ combatantId: 'o1', ability: 'cha', success: false });
      expect(eventsOf(turnedAway.events, 'attack')[0]!.hit).toBe(false);
      // Saved, the hit stands.
      expect(eventsOf(act(ogre, hit('o1', MG, 'Greatclub'), d20s([19, 20])).events, 'attack')[0]!.hit).toBe(true);
      expect(optionOf(stage(MG, 13), MG, 'unbreakable-majesty')).toBeUndefined();
    });
  });
  describe('Sorcerer', () => {
    const duel = (id: Parameters<typeof hero>[0], level: number, shadows = false): Encounter => arena([pc(hero(id, level)), monster('ogre', 'o1', 'near')], { canHide: shadows });

    it('grows wings as a Draconic Sorcerer of level 14, once a day or for 3 Sorcery Points (Dragon Wings)', () => {
      const enc = duel('kaan', 14);
      const points = enc.combatants.kaan!.resources!['sorcery-points']!;
      expect(optionOf(enc, 'kaan', 'dragon-wings')).toMatchObject({ cost: 'bonus', uses: 1 });
      const winged = act(enc, use('kaan', 'dragon-wings')).encounter;
      expect(flying(winged.combatants.kaan!)).toBe(true);
      expect(winged.combatants.kaan).toMatchObject({ resources: { 'dragon-wings': 0, 'sorcery-points': points }, turn: { bonusUsed: true } });
      expect(turnOptions(after(winged, 'kaan'), 'kaan').movement).toBe(60);
      expect(optionOf(after(winged, 'kaan'), 'kaan', 'dragon-wings')).toBeUndefined();
      // The use spent, 3 Sorcery Points buy it back.
      const spent = duel('kaan', 14);
      spent.combatants.kaan!.resources!['dragon-wings'] = 0;
      expect(act(spent, use('kaan', 'dragon-wings')).encounter.combatants.kaan!.resources).toMatchObject({ 'dragon-wings': 0, 'sorcery-points': points - 3 });
      spent.combatants.kaan!.resources!['sorcery-points'] = 2;
      expect(optionOf(spent, 'kaan', 'dragon-wings')).toBeUndefined();
      expect(code(() => act(spent, use('kaan', 'dragon-wings')))).toBe('no-uses');
      expect(optionOf(duel('kaan', 13), 'kaan', 'dragon-wings')).toBeUndefined();
    });

    it('rolls twice on the surge table as a Wild Magic Sorcerer of level 14, and keeps the better (Controlled Chaos)', () => {
      const KW = 'kaan-wild';
      // The d20 after the spell shows 20; the d100 shows 69 (the Sorcerer is Frightened), then 33 (Resistance to all damage).
      const dice = (): Rng => {
        const d100 = [69, 33];
        return { die: (sides) => (sides === 20 ? 20 : sides === 100 ? d100.shift()! : 1) };
      };
      const surge = (level: number) => act(duel(KW, level), cast(KW, 'magic-missile', { targets: ['o1', 'o1', 'o1'], slotLevel: 1 }), dice());
      const chosen = surge(14);
      expect(eventsOf(chosen.events, 'feature').find((event) => event.feature === 'wild-magic-surge')).toMatchObject({ roll: 33 });
      expect(ids(chosen.encounter.combatants[KW]!.conditions)).not.toContain('frightened');
      const plain = surge(13);
      expect(eventsOf(plain.events, 'feature').find((event) => event.feature === 'wild-magic-surge')).toMatchObject({ roll: 69 });
      expect(ids(plain.encounter.combatants[KW]!.conditions)).toContain('frightened');
    });

    it('steadies its d20s and takes the Advantage off attacks against it, as a Clockwork Sorcerer of level 14 (Trance of Order)', () => {
      const KC = 'kaan-clockwork';
      const enc = duel(KC, 14);
      expect(optionOf(enc, KC, 'trance-of-order')).toMatchObject({ cost: 'bonus', uses: 1 });
      const calm = act(enc, use(KC, 'trance-of-order')).encounter;
      expect(calm.combatants[KC]).toMatchObject({ resources: { 'trance-of-order': 0 }, effects: [{ id: 'trance-of-order' }], turn: { bonusUsed: true } });
      // A 3 on the d20 counts as a 10.
      expect(eventsOf(act(calm, cast(KC, 'fire-bolt', { targets: ['o1'] }), d20s([3])).events, 'attack')[0]!.roll).toMatchObject({ rolls: [3], natural: 10 });
      expect(eventsOf(act(duel(KC, 14), cast(KC, 'fire-bolt', { targets: ['o1'] }), d20s([3])).events, 'attack')[0]!.roll).toMatchObject({ natural: 3 });
      // Prone, with the Ogre next to it: no Advantage for the Ogre.
      const felled = (from: Encounter): Encounter => {
        const ogre = until(from, 'o1');
        stand(ogre, KC, ogre.combatants.o1!.at!.x - 1, ogre.combatants.o1!.at!.y);
        ogre.combatants[KC]!.conditions.push({ id: 'prone', source: 'test' });
        // (Restore Balance would make the roll plain by itself.)
        ogre.combatants[KC]!.resources!['restore-balance'] = 0;
        return ogre;
      };
      expect(mode(act(felled(calm), hit('o1', KC, 'Greatclub'), d20s([10])))).toBe('normal');
      expect(mode(act(felled(duel(KC, 14)), hit('o1', KC, 'Greatclub'), d20s([10, 10])))).toBe('advantage');
      // The use spent, 5 Sorcery Points buy it back.
      const again = duel(KC, 14);
      const points = again.combatants[KC]!.resources!['sorcery-points']!;
      again.combatants[KC]!.resources!['trance-of-order'] = 0;
      expect(act(again, use(KC, 'trance-of-order')).encounter.combatants[KC]!.resources).toMatchObject({ 'sorcery-points': points - 5 });
      expect(optionOf(duel(KC, 13), KC, 'trance-of-order')).toBeUndefined();
    });

    it('steps 120 feet through the dark as a Shadow Sorcerer of level 14 (Shadow Walk)', () => {
      const KS = 'kaan-shadow';
      const enc = duel(KS, 14, true);
      const from = enc.combatants[KS]!.at!;
      expect(optionOf(enc, KS, 'shadow-walk')).toMatchObject({ cost: 'bonus', teleport: { feet: 120 } });
      const walked = act(enc, use(KS, 'shadow-walk', { at: { x: from.x, y: from.y - 6 } })).encounter;
      expect(walked.combatants[KS]).toMatchObject({ at: { x: from.x, y: from.y - 6 }, turn: { bonusUsed: true } });
      expect(optionOf(duel(KS, 14), KS, 'shadow-walk')).toBeUndefined();
      expect(code(() => act(duel(KS, 14), use(KS, 'shadow-walk', { at: { x: from.x, y: from.y - 6 } })))).toBe('no-shadows');
      expect(optionOf(duel(KS, 13, true), KS, 'shadow-walk')).toBeUndefined();
    });
  });

  describe('Warlock', () => {
    const pact = (id: Parameters<typeof hero>[0], level: number, others: Parameters<typeof arena>[0] = []): Encounter => arena([pc(hero(id, level)), ...others, monster('ogre', 'o1', 'near')]);

    it('picks a level 7 spell at level 13 and a level 8 spell at level 15, each cast once a day without a slot (Mystic Arcanum)', () => {
      const zehra = hero('zehra', 15);
      const view = characterView(zehra, content);
      expect(view.sheet.spells.filter((spell) => spell.level >= 6).map((spell) => [spell.index, spell.level, spell.freeCast])).toEqual([
        ['eyebite', 6, 'free-cast:eyebite'],
        ['finger-of-death', 7, 'free-cast:finger-of-death'],
        ['dominate-monster', 8, 'free-cast:dominate-monster'],
      ]);
      expect(view.resources).toMatchObject({ 'free-cast:finger-of-death': 1, 'free-cast:dominate-monster': 1 });
      expect(characterView(hero('zehra', 14), content).sheet.spells.map((spell) => spell.index)).not.toContain('dominate-monster');
      // The choice is asked for at levels 13 and 15, and checked.
      expect(levelUpChoices(hero('zehra', 12).build)).toContain('mysticArcana');
      // The creation screen is sent the spells to choose them from.
      expect(highestSpell('warlock')).toBe(MAX_LEVEL >= 17 ? 9 : MAX_LEVEL >= 15 ? 8 : 7);
      expect(levelUpChoices(hero('zehra', 13).build)).not.toContain('mysticArcana');
      expect(levelUpChoices(hero('zehra', 14).build)).toContain('mysticArcana');
      const fields = (arcana: string[] | undefined): string[] => validateBuild({ ...zehra.build, ...(arcana ? { mysticArcana: arcana } : { mysticArcana: undefined }) }, content).map((issue) => issue.field);
      expect(fields(['finger-of-death', 'dominate-monster'])).toEqual([]);
      expect(fields(['finger-of-death'])).toEqual(['mysticArcana']);
      expect(fields(['dominate-monster', 'finger-of-death'])).toEqual(['mysticArcana']);
      expect(fields(['finger-of-death', 'earthquake'])).toEqual(['mysticArcana']);
      expect(fields(undefined)).toEqual(['mysticArcana']);
      // In a fight it is cast without a slot, once.
      const enc = pact('zehra', 13);
      const slots = [...enc.combatants.zehra!.slots!];
      const cursed = act(enc, cast('zehra', 'finger-of-death', { targets: ['o1'], free: true }), d20s([2], 4));
      expect(cursed.encounter.combatants.zehra).toMatchObject({ slots, resources: { 'free-cast:finger-of-death': 0 } });
      expect(code(() => act(after(cursed.encounter, 'zehra'), cast('zehra', 'finger-of-death', { targets: ['o1'], free: true }), d20s([2], 4)))).toBe('no-uses');
    });

    it('sees what is hidden by magic within 30 feet with the invocation of level 15 (Witch Sight)', () => {
      const witch = (level: number): Character => {
        const zehra = hero('zehra', level);
        return { ...zehra, build: { ...zehra.build, invocations: [...zehra.build.invocations!.slice(0, -1), { id: 'witch-sight' }] } };
      };
      expect(validateBuild(witch(15).build, content)).toEqual([]);
      expect(validateBuild(witch(14).build, content).map((issue) => issue.field)).toEqual(['invocations']);
      expect(pc(witch(15)).senses).toMatchObject({ truesight: 30 });
      expect(pc(hero('zehra', 15)).senses?.truesight).toBeUndefined();
    });

    it('sends what it hits through the Lower Planes, as a Fiend Warlock of level 14 (Hurl Through Hell)', () => {
      const enc = pact('zehra', 14);
      expect(optionOf(enc, 'zehra', 'hurl-through-hell')).toMatchObject({ cost: 'free', uses: 1 });
      const called = act(enc, use('zehra', 'hurl-through-hell')).encounter;
      expect(called.combatants.zehra).toMatchObject({ resources: { 'hurl-through-hell': 1 }, turn: { actions: 1, bonusUsed: false } });
      expect(optionOf(called, 'zehra', 'hurl-through-hell')).toBeUndefined();
      // The first beam of Eldritch Blast hits: the Ogre fails its Charisma save, takes 8d10 Psychic damage and is gone.
      const blast = act(called, cast('zehra', 'eldritch-blast', { targets: ['o1', 'o1', 'o1'] }), d20s([15, 2, 2, 2], 4));
      expect(eventsOf(blast.events, 'save')[0]).toMatchObject({ combatantId: 'o1', ability: 'cha', source: 'hurl-through-hell', success: false });
      expect(eventsOf(blast.events, 'damage')[0]!.parts).toEqual(expect.arrayContaining([expect.objectContaining({ label: 'Hurl Through Hell', dice: '8d10', type: 'psychic', total: 32 })]));
      expect(blast.encounter.combatants.zehra!.resources).toMatchObject({ 'hurl-through-hell': 0 });
      expect(ids(blast.encounter.combatants.o1!.effects)).toContain('banished');
      expect(ids(blast.encounter.combatants.o1!.conditions)).toContain('incapacitated');
      // The beams after the first find nobody there; the Ogre is back when the Warlock's next turn ends.
      expect(eventsOf(blast.events, 'attack')).toHaveLength(1);
      const next = after(blast.encounter, 'zehra');
      expect(ids(next.combatants.o1!.effects)).toContain('banished');
      const back = act(next, { type: 'end_turn', actorId: 'zehra' }, d20s(Array(10).fill(3))).encounter;
      expect(ids(back.combatants.o1!.effects)).not.toContain('banished');
      expect(ids(back.combatants.o1!.conditions)).not.toContain('incapacitated');
      // A miss keeps the use, and the call stands for the turn.
      const missed = act(called, cast('zehra', 'eldritch-blast', { targets: ['o1', 'o1', 'o1'] }), d20s([1, 1, 1], 4)).encounter;
      expect(missed.combatants.zehra!.resources).toMatchObject({ 'hurl-through-hell': 1 });
      // A save made: the use is spent and the Ogre stays.
      const stayed = act(called, cast('zehra', 'eldritch-blast', { targets: ['o1', 'o1', 'o1'] }), d20s([15, 20, 2, 2], 4));
      expect(ids(stayed.encounter.combatants.o1!.effects)).not.toContain('banished');
      expect(stayed.encounter.combatants.zehra!.resources).toMatchObject({ 'hurl-through-hell': 0 });
      // The use spent, a Pact Magic slot buys it back.
      const spent = pact('zehra', 14);
      spent.combatants.zehra!.resources!['hurl-through-hell'] = 0;
      const slots = spent.combatants.zehra!.slots!.reduce((sum, count) => sum + count, 0);
      const bought = act(spent, use('zehra', 'hurl-through-hell')).encounter;
      expect(bought.combatants.zehra!.slots!.reduce((sum, count) => sum + count, 0)).toBe(slots - 1);
      expect(bought.combatants.zehra!.resources).toMatchObject({ 'hurl-through-hell': 1 });
      expect(optionOf(pact('zehra', 13), 'zehra', 'hurl-through-hell')).toBeUndefined();
    });

    it('follows an Enchantment spell with a Misty Step that costs nothing, as an Archfey Warlock of level 14 (Bewitching Magic)', () => {
      const ZA = 'zehra-archfey';
      const misty = (enc: Encounter) => turnOptions(enc, ZA).spells.find((spell) => spell.spell === 'misty-step');
      const charmed = (level: number): Encounter => act(pact(ZA, level), cast(ZA, 'hold-monster', { targets: ['o1'] }), d20s([20])).encounter;
      const enc = charmed(14);
      const steps = enc.combatants[ZA]!.resources!['steps-of-the-fey']!;
      expect(misty(enc)).toMatchObject({ free: true, costless: true, slotLevels: [] });
      const from = enc.combatants[ZA]!.at!;
      const stepped = act(enc, cast(ZA, 'misty-step', { free: true, at: { x: from.x, y: from.y - 4 } }), d20s([10], 3)).encounter;
      expect(stepped.combatants[ZA]).toMatchObject({ at: { x: from.x, y: from.y - 4 }, resources: { 'steps-of-the-fey': steps }, turn: { bonusUsed: false } });
      // Once: the next one is the Bonus Action and the use it always was.
      expect(misty(stepped)).not.toHaveProperty('costless');
      expect(misty(charmed(13))).not.toHaveProperty('costless');
      expect(misty(pact(ZA, 14))).not.toHaveProperty('costless');
    });

    it('calls an Aberration that needs no Concentration, as a Great Old One Warlock of level 14 (Create Thrall)', () => {
      const ZO = 'zehra-old-one';
      const thrallOf = (enc: Encounter) => Object.values(enc.combatants).find((c) => c.masterId === ZO)!;
      const called = (level: number): Encounter => act(pact(ZO, level), cast(ZO, 'summon-aberration', { choice: 'beholderkin' })).encounter;
      const enc = called(14);
      const cha = enc.combatants[ZO]!.sheet!.abilityModifiers.cha;
      expect(enc.combatants[ZO]!.concentration).toBeUndefined();
      expect(thrallOf(enc)).toMatchObject({ tempHp: 14 + cha });
      expect(thrallOf(enc).summoned).not.toHaveProperty('concentrationOf');
      expect(called(13).combatants[ZO]!.concentration).toBe('summon-aberration');
      // Its first hit each turn on a creature under the Warlock's Hex adds the Hex's d6, as Psychic damage.
      const hexed = act(after(enc, ZO), cast(ZO, 'hex', { targets: ['o1'], choice: 'str' })).encounter;
      expect(hexed.combatants[ZO]!.concentration).toBe('hex');
      const turn = until(hexed, thrallOf(hexed).id);
      const ray = act(turn, hit(thrallOf(turn).id, 'o1', thrallOf(turn).attacks![0]!.name), d20s([15], 3));
      expect(parts(ray).some((part) => part.startsWith('Create Thrall 1d6 psychic'))).toBe(true);
    });

    it('raises whoever is about to make a Death Saving Throw, as a Celestial Warlock of level 14 (Searing Vengeance)', () => {
      const ZC = 'zehra-celestial';
      const fallen = (level: number): Encounter => {
        const enc = pact(ZC, level, [pc(hero('lira', 5))]);
        const lira = enc.combatants.lira!;
        stand(enc, 'lira', enc.combatants.o1!.at!.x - 1, enc.combatants.o1!.at!.y);
        lira.hp = 0;
        lira.conditions.push({ id: 'unconscious', source: 'dying' }, { id: 'prone', source: 'dying' });
        return enc;
      };
      const enc = fallen(14);
      const cha = enc.combatants[ZC]!.sheet!.abilityModifiers.cha;
      const ogre = enc.combatants.o1!.hp;
      const turn = act(enc, { type: 'end_turn', actorId: ZC }, d20s([], 4));
      expect(eventsOf(turn.events, 'feature').find((event) => event.feature === 'searing-vengeance')).toMatchObject({ combatantId: ZC, targets: ['lira'] });
      expect(eventsOf(turn.events, 'death_save')).toEqual([]);
      const lira = turn.encounter.combatants.lira!;
      expect(lira.hp).toBe(Math.floor(lira.hpMax / 2));
      expect(ids(lira.conditions)).toEqual([]);
      // 2d8 + Charisma, with every die showing 4; Blinded until the turn ends.
      expect(turn.encounter.combatants.o1!.hp).toBe(ogre - 8 - cha);
      expect(ids(turn.encounter.combatants.o1!.conditions)).toContain('blinded');
      expect(turn.encounter.combatants[ZC]!.resources).toMatchObject({ 'searing-vengeance': 0 });
      expect(ids(after(turn.encounter, 'o1').combatants.o1!.conditions)).not.toContain('blinded');
      expect(eventsOf(act(fallen(13), { type: 'end_turn', actorId: ZC }, d20s([12], 4)).events, 'death_save')).toHaveLength(1);
    });
  });

  describe('Wizard', () => {
    const study = (id: Parameters<typeof hero>[0], level: number, others: Parameters<typeof arena>[0] = []): Encounter => arena([pc(hero(id, level)), ...others, monster('ogre', 'o1', 'near')]);

    it('deals the most its spell can, as an Evoker of level 14, and is burned for it from the second time on (Overchannel)', () => {
      const bolt = (enc: Encounter) => turnOptions(enc, 'tavi').spells.find((spell) => spell.spell === 'scorching-ray');
      const enc = study('tavi', 14);
      expect(bolt(enc)).toMatchObject({ overchannel: {} });
      expect(turnOptions(enc, 'tavi').spells.find((spell) => spell.spell === 'fire-bolt')).not.toHaveProperty('overchannel');
      expect(bolt(study('tavi', 13))).not.toHaveProperty('overchannel');
      // Three rays of 2d6, each die a 6. The first time costs nothing.
      const hp = enc.combatants.tavi!.hp;
      const first = act(enc, cast('tavi', 'scorching-ray', { targets: ['o1', 'o1', 'o1'], slotLevel: 2, overchannel: true }), d20s([15, 15, 15], 2));
      expect(used(first)).toContain('overchannel');
      // (Empowered Evocation adds the Intelligence modifier to one of them.)
      expect(eventsOf(first.events, 'damage').map((event) => event.rolled)).toEqual([12 + enc.combatants.tavi!.sheet!.abilityModifiers.int, 12, 12]);
      expect(first.encounter.combatants.tavi).toMatchObject({ hp, resources: { overchannel: 4 } });
      // The second time: 2d12 Necrotic damage for each level of the slot, with every die showing 2.
      const second = after(first.encounter, 'tavi');
      expect(bolt(second)).toMatchObject({ overchannel: { backlash: '2d12' } });
      const burned = act(second, cast('tavi', 'scorching-ray', { targets: ['o1', 'o1', 'o1'], slotLevel: 2, overchannel: true }), d20s([15, 15, 15], 2));
      expect(eventsOf(burned.events, 'damage').at(-1)).toMatchObject({ targetId: 'tavi', rolled: 8, amount: 8, parts: [{ label: 'Overchannel', dice: '4d12', type: 'necrotic' }] });
      expect(burned.encounter.combatants.tavi!.resources).toMatchObject({ overchannel: 3 });
      // Not a cantrip, and not a slot above level 5.
      expect(code(() => act(study('tavi', 14), cast('tavi', 'fire-bolt', { targets: ['o1'], overchannel: true }), d20s([15])))).toBe('invalid-overchannel');
      expect(code(() => act(study('tavi', 14), cast('tavi', 'scorching-ray', { targets: ['o1', 'o1', 'o1', 'o1', 'o1', 'o1', 'o1'], slotLevel: 6, overchannel: true }), d20s([15])))).toBe('invalid-overchannel');
      expect(code(() => act(study('tavi', 13), cast('tavi', 'scorching-ray', { targets: ['o1', 'o1', 'o1'], slotLevel: 2, overchannel: true }), d20s([15])))).toBe('invalid-overchannel');
    });

    it('shrugs off spells as an Abjurer of level 14 (Spell Resistance)', () => {
      const TA = 'tavi-abjurer';
      const burned = (level: number) => {
        const enc = arena([pc(hero(TA, level)), foe(hero('kaan', 5))]);
        enc.combatants[TA]!.resources!['arcane-ward'] = 0;
        return act(until(enc, 'kaan'), cast('kaan', 'fire-bolt', { targets: [TA] }), d20s([19], 5));
      };
      expect(eventsOf(burned(14).events, 'damage')[0]).toMatchObject({ adjustments: ['resistance'] });
      expect(eventsOf(burned(13).events, 'damage')[0]).toMatchObject({ adjustments: [] });
      // And Advantage on the save against one.
      const held = (level: number) => {
        const enc = until(arena([pc(hero(TA, level)), foe(hero('kaan', 5))]), 'kaan');
        // (Its Counterspell would undo the spell before it came to a save.)
        enc.combatants[TA]!.settings = { ...enc.combatants[TA]!.settings!, reactions: { counterspell: false } };
        return act(enc, cast('kaan', 'hold-person', { targets: [TA] }), d20s([3, 15]));
      };
      expect(eventsOf(held(14).events, 'save')[0]!.roll).toMatchObject({ mode: 'advantage', advantage: ['Spell Resistance'] });
      expect(eventsOf(held(13).events, 'save')[0]!.roll).toMatchObject({ mode: 'normal' });
    });

    it('foretells three rolls as a Diviner of level 14 (Greater Portent)', () => {
      expect(longRest(hero('tavi-diviner', 14), content, fixedRng([7, 13, 19])).character.portent).toEqual([7, 13, 19]);
      expect(longRest(hero('tavi-diviner', 13), content, fixedRng([7, 13])).character.portent).toEqual([7, 13]);
    });
  });

  describe('spells of level 7', () => {
    const WIZ = 'tavi-illusionist';
    const CLERIC = 'maren-war';
    const wizard = (...spells: string[]): Character => knowing(hero(WIZ, 13), ...spells);
    const cleric = (...spells: string[]): Character => knowing(hero(CLERIC, 13), ...spells);
    const effectsOf = (enc: Encounter, id: string): string[] => ids(enc.combatants[id]!.effects);
    const conditionsOf = (enc: Encounter, id: string): string[] => ids(enc.combatants[id]!.conditions);

    it('kills with Finger of Death, and a Humanoid it kills is a Zombie of the caster for good', () => {
      const enc = arena([pc(wizard('finger-of-death')), monster('ogre', 'o1', 'near'), monster('bandit', 'b1', 'near')]);
      // 7d8 + 30 with every die a 1, and half of it on a save.
      const failed = act(enc, cast(WIZ, 'finger-of-death', { targets: ['o1'] }), d20s([1]));
      expect(eventsOf(failed.events, 'damage')[0]).toMatchObject({ targetId: 'o1', rolled: 37, parts: [{ dice: '7d8+30', type: 'necrotic' }] });
      expect(eventsOf(act(enc, cast(WIZ, 'finger-of-death', { targets: ['o1'] }), d20s([20])).events, 'damage')[0]).toMatchObject({ amount: 18 });
      expect(failed.encounter.combatants[WIZ]!.companions ?? []).toEqual([]);
      const risen = act(enc, cast(WIZ, 'finger-of-death', { targets: ['b1'] }), d20s([1])).encounter;
      expect(risen.combatants.b1!.dead).toBe(true);
      expect(risen.combatants[WIZ]!.companions).toEqual([{ kind: 'undead', form: 'zombie', nth: 1 }]);
    });

    it('burns a block 30 feet on a side with Fire Storm', () => {
      const enc = arena([pc(cleric('fire-storm')), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
      expect(turnOptions(enc, CLERIC).spells.find((spell) => spell.spell === 'fire-storm')).toMatchObject({ area: { shape: { kind: 'cube', feet: 30 } } });
      const storm = act(enc, cast(CLERIC, 'fire-storm', { targets: ['o1', 'o2'] }), d20s([1, 20], 2));
      expect(eventsOf(storm.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['o1', 14], ['o2', 7]]);
      expect(parts(storm)).toEqual(['Fire Storm 7d10 fire']);
    });

    it('lets a Delayed Blast Fireball grow, and bursts it when its caster lets go of it', () => {
      const enc = arena([pc(wizard('delayed-blast-fireball')), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
      const set = act(enc, cast(WIZ, 'delayed-blast-fireball', { at: { x: 13, y: 7 } }), d20s([]));
      // Nobody is hurt yet: the bead waits on its square.
      expect(eventsOf(set.events, 'damage')).toEqual([]);
      expect(set.encounter.combatants[WIZ]!.effects.find((state) => state.id === 'delayed-blast-fireball')).toMatchObject({ at: { x: 13, y: 7 }, value: 12 });
      expect(turnOptions(set.encounter, WIZ)).toMatchObject({ drops: 'delayed-blast-fireball' });
      // A d6 more for each turn of its caster that ends.
      const later = after(set.encounter, WIZ);
      expect(later.combatants[WIZ]!.effects.find((state) => state.id === 'delayed-blast-fireball')).toMatchObject({ value: 13 });
      const burst = act(later, { type: 'drop_concentration', actorId: WIZ }, d20s([1, 20]));
      expect(eventsOf(burst.events, 'spell')[0]).toMatchObject({ spell: 'delayed-blast-fireball', burst: true, targets: ['o1', 'o2'] });
      expect(eventsOf(burst.events, 'concentration')).toEqual([{ type: 'concentration', combatantId: WIZ, spell: 'delayed-blast-fireball', kept: false, dropped: true }]);
      expect(eventsOf(burst.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['o1', 13], ['o2', 6]]);
      expect(parts(burst)).toEqual(['Delayed Blast Fireball 13d6 fire']);
      expect(effectsOf(burst.encounter, WIZ)).not.toContain('delayed-blast-fireball');
      expect(turnOptions(burst.encounter, WIZ)).not.toHaveProperty('drops');
      expect(code(() => act(burst.encounter, { type: 'drop_concentration', actorId: WIZ }))).toBe('no-concentration');
      // Losing Concentration to another spell bursts it as well.
      const other = act(set.encounter, { type: 'drop_concentration', actorId: WIZ }, d20s([1, 1]));
      expect(parts(other)).toEqual(['Delayed Blast Fireball 12d6 fire']);
    });

    it('strikes each creature in the Cone of a Prismatic Spray with a ray of its own', () => {
      const enc = arena([pc(wizard('prismatic-spray')), monster('ogre', 'o1', 'near')]);
      const spray = (...faces: number[]) => act(enc, cast(WIZ, 'prismatic-spray', { targets: ['o1'] }), fixedRng(faces));
      const twelve = Array<number>(12).fill(2);
      // A failed save and the red ray: 12d6 Fire damage.
      expect(parts(spray(1, 1, ...twelve))).toEqual(['Prismatic Spray 12d6 fire']);
      // A save halves the blue one.
      expect(eventsOf(spray(20, 5, ...twelve).events, 'damage')[0]).toMatchObject({ amount: 12, parts: [{ type: 'cold' }] });
      // An 8 is two rays: orange and yellow here.
      const two = spray(1, 8, 2, 3, ...twelve, ...twelve);
      expect(eventsOf(two.events, 'damage').map((event) => event.parts[0]!.type)).toEqual(['acid', 'lightning']);
      // Indigo holds the creature, and it turns to stone at the next failed save.
      const held = spray(1, 6).encounter;
      expect(held.combatants.o1!.conditions.find((state) => state.id === 'restrained')).toMatchObject({ source: 'prismatic-spray', becomes: 'petrified' });
      expect(conditionsOf(spray(20, 6).encounter, 'o1')).toEqual([]);
      // Violet blinds it until the caster's next turn starts; then it saves, or is gone to another plane.
      const blind = spray(1, 7).encounter;
      expect(conditionsOf(blind, 'o1')).toContain('blinded');
      const gone = after(blind, WIZ, 3);
      expect(gone.combatants.o1).toMatchObject({ dead: true, gone: true });
      const stayed = after(blind, WIZ, 20);
      expect(stayed.combatants.o1!.dead).toBe(false);
      expect(conditionsOf(stayed, 'o1')).not.toContain('blinded');
      expect(effectsOf(stayed, 'o1')).not.toContain('prismatic-spray');
    });

    it('speaks a Divine Word that does more the fewer Hit Points an enemy has left', () => {
      const word = (hp: number, face = 1) => {
        const enc = arena([pc(cleric('divine-word')), monster('ogre', 'o1', 'near')]);
        enc.combatants.o1!.hp = hp;
        return act(enc, cast(CLERIC, 'divine-word', { targets: ['o1'] }), d20s([face])).encounter;
      };
      expect(conditionsOf(word(68), 'o1')).toEqual([]);
      expect(conditionsOf(word(45), 'o1')).toEqual(['deafened']);
      expect(conditionsOf(word(35), 'o1')).toEqual(['deafened', 'blinded']);
      expect(conditionsOf(word(25), 'o1')).toEqual(['deafened', 'blinded', 'stunned']);
      expect(word(20).combatants.o1!.dead).toBe(true);
      expect(word(20, 20).combatants.o1).toMatchObject({ dead: false, conditions: [] });
      // A Bonus Action, and a Fiend that fails goes back to where it came from whatever Hit Points it has.
      const enc = arena([pc(cleric('divine-word')), monster('imp', 'i1', 'near'), monster('ogre', 'o1', 'near')]);
      expect(turnOptions(enc, CLERIC).spells.find((spell) => spell.spell === 'divine-word')).toMatchObject({ time: 'bonus' });
      // (The Imp's Magic Resistance rolls two d20s.)
      const sent = act(enc, cast(CLERIC, 'divine-word', { targets: ['i1', 'o1'] }), d20s([1, 1, 1]));
      expect(sent.encounter.combatants.i1).toMatchObject({ dead: true, gone: true });
      expect(eventsOf(sent.events, 'vanish')).toMatchObject([{ combatantId: 'i1' }]);
    });

    it('shuts creatures in a Forcecage: behind bars where they stand, or in a box nothing passes', () => {
      const enc = arena([pc(wizard('forcecage', 'dispel-magic')), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
      const caged = act(enc, cast(WIZ, 'forcecage', { targets: ['o1', 'o2'], choice: 'cage' }), d20s([]));
      expect(eventsOf(caged.events, 'save')).toEqual([]);
      for (const id of ['o1', 'o2']) expect(caged.encounter.combatants[id]!.effects.find((state) => state.id === 'forcecage')).toMatchObject({ choice: 'cage' });
      // Behind the bars it goes nowhere, and everything else still reaches it.
      const ogreTurn = until(caged.encounter, 'o1');
      expect(turnOptions(ogreTurn, 'o1')).toMatchObject({ canAct: true, movement: 0 });
      const next = until(ogreTurn, WIZ);
      expect(code(() => act(next, cast(WIZ, 'fire-bolt', { targets: ['o1'] }), d20s([15])))).toBe('no error');
      // Dispel Magic does not open it; letting go of the spell does.
      expect(effectsOf(act(next, cast(WIZ, 'dispel-magic', { targets: ['o1'], slotLevel: 6 }), d20s([])).encounter, 'o1')).toContain('forcecage');
      expect(effectsOf(act(next, { type: 'drop_concentration', actorId: WIZ }).encounter, 'o1')).not.toContain('forcecage');
      // The box is 10 feet on a side: one Ogre fills it, and nothing reaches in. The screen is told of the smaller area.
      expect(turnOptions(enc, WIZ).spells.find((spell) => spell.spell === 'forcecage')!.area).toMatchObject({ shape: { kind: 'cube', feet: 20 }, shapeOf: { box: { kind: 'cube', feet: 10 } } });
      const box = act(enc, cast(WIZ, 'forcecage', { at: { x: 12, y: 6 }, choice: 'box' }), d20s([]));
      expect(eventsOf(box.events, 'spell')[0]).toMatchObject({ targets: ['o1'] });
      expect(eventsOf(box.events, 'spell')[0]!.area).toHaveLength(4);
      const boxed = box.encounter;
      expect(effectsOf(boxed, 'o1')).toContain('forcecage');
      expect(conditionsOf(boxed, 'o1')).toContain('incapacitated');
      expect(effectsOf(boxed, 'o2')).not.toContain('forcecage');
      expect(code(() => act(after(boxed, WIZ), cast(WIZ, 'fire-bolt', { targets: ['o1'] }), d20s([15])))).toBe('invalid-target');
    });

    it('lets magic carry a creature out of a Forcecage only on a Charisma save', () => {
      const enc = arena([pc(wizard('forcecage')), foe(knowing(hero('zehra', 13), 'misty-step'))]);
      const caged = until(act(enc, cast(WIZ, 'forcecage', { targets: ['zehra'], choice: 'cage' }), d20s([])).encounter, 'zehra');
      const at = caged.combatants.zehra!.at!;
      const step = cast('zehra', 'misty-step', { at: { x: at.x - 3, y: at.y } });
      const kept = act(caged, step, d20s([1], 1));
      expect(kept.encounter.combatants.zehra).toMatchObject({ at });
      expect(effectsOf(kept.encounter, 'zehra')).toContain('forcecage');
      const out = act(caged, step, d20s([20], 1));
      expect(out.encounter.combatants.zehra).toMatchObject({ at: { x: at.x - 3, y: at.y } });
      expect(effectsOf(out.encounter, 'zehra')).not.toContain('forcecage');
      // With nobody left in it, the cage is no longer held.
      expect(out.encounter.combatants[WIZ]!.concentration).toBeUndefined();
    });

    it('lifts what it catches 100 feet with Reverse Gravity, and drops it when the spell ends', () => {
      const enc = arena([pc(wizard('reverse-gravity')), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
      const lifted = act(enc, cast(WIZ, 'reverse-gravity', { at: { x: 17, y: 7 } }), d20s([1, 20]));
      expect(lifted.encounter.combatants.o1!.effects.find((state) => state.id === 'reverse-gravity')).toMatchObject({ value: 100 });
      // A save holds on to something.
      expect(effectsOf(lifted.encounter, 'o2')).not.toContain('reverse-gravity');
      expect(effectsOf(lifted.encounter, WIZ)).not.toContain('reverse-gravity');
      expect(turnOptions(until(lifted.encounter, 'o1'), 'o1')).toMatchObject({ movement: 0 });
      const dropped = act(until(lifted.encounter, WIZ), { type: 'drop_concentration', actorId: WIZ }, d20s([], 1));
      expect(eventsOf(dropped.events, 'fall')).toMatchObject([{ combatantId: 'o1', feet: 100 }]);
      expect(eventsOf(dropped.events, 'damage')[0]).toMatchObject({ targetId: 'o1', amount: 10, parts: [{ dice: '10d6', type: 'bludgeoning' }] });
      expect(conditionsOf(dropped.encounter, 'o1')).toContain('prone');
    });

    it('strikes with an Arcane Sword when it appears, and with a Bonus Action on later turns', () => {
      const enc = arena([pc(wizard('arcane-sword')), monster('ogre', 'o1', 'far')]);
      const int = enc.combatants[WIZ]!.sheet!.abilityModifiers.int;
      const first = act(enc, cast(WIZ, 'arcane-sword', { targets: ['o1'] }), d20s([15], 2));
      expect(eventsOf(first.events, 'damage')[0]).toMatchObject({ targetId: 'o1', rolled: 8 + int, parts: [{ dice: `4d12+${int}`, type: 'force' }] });
      expect(first.encounter.combatants[WIZ]!.concentration).toBe('arcane-sword');
      expect(turnOptions(first.encounter, WIZ).spells.find((spell) => spell.spell === 'arcane-sword')).toBeUndefined();
      const later = after(first.encounter, WIZ);
      expect(turnOptions(later, WIZ).spells.find((spell) => spell.spell === 'arcane-sword')).toMatchObject({ time: 'bonus', again: true });
      const second = act(later, cast(WIZ, 'arcane-sword', { targets: ['o1'] }), d20s([15], 2));
      expect(eventsOf(second.events, 'spell')[0]).toMatchObject({ slotLevel: 0 });
      expect(second.encounter.combatants[WIZ]!.turn).toMatchObject({ actions: 1, bonusUsed: true });
      expect(second.encounter.combatants[WIZ]!.slots![6]).toBe(first.encounter.combatants[WIZ]!.slots![6]);
    });

    it('heals its friends and sears its enemies in the pillar of Conjure Celestial', () => {
      const lira = hero('lira', 13);
      lira.hp = 20;
      const enc = arena([pc(cleric('conjure-celestial')), pc(lira), monster('ogre', 'o1', 'near')]);
      const wis = enc.combatants[CLERIC]!.sheet!.abilityModifiers.wis;
      const at = enc.combatants.lira!.at!;
      stand(enc, 'o1', at.x + 1, at.y);
      const pillar = act(enc, cast(CLERIC, 'conjure-celestial', { at: { x: at.x + 1, y: at.y + 1 } }), d20s([1], 2));
      expect(eventsOf(pillar.events, 'heal')[0]).toMatchObject({ targetId: 'lira', amount: 8 + wis });
      expect(eventsOf(pillar.events, 'damage')[0]).toMatchObject({ targetId: 'o1', amount: 12, parts: [{ dice: '6d12', type: 'radiant' }] });
      // Whoever ends a turn in it meets its light again.
      const liraTurn = until(pillar.encounter, 'lira');
      const healed = act(liraTurn, { type: 'end_turn', actorId: 'lira' }, d20s([], 2));
      expect(eventsOf(healed.events, 'heal')[0]).toMatchObject({ targetId: 'lira', amount: 8 + wis, source: 'Conjure Celestial' });
      const ogreTurn = until(healed.encounter, 'o1');
      const seared = act(ogreTurn, { type: 'end_turn', actorId: 'o1' }, d20s([20], 2));
      expect(eventsOf(seared.events, 'damage')[0]).toMatchObject({ targetId: 'o1', amount: 6 });
    });

    it('gives back Hit Points for an hour with Regenerate: turn by turn in a fight, ten a minute between fights', () => {
      const lira = hero('lira', 13);
      const hpMax = characterView(lira, content).hpMax;
      lira.hp = 10;
      const free = freeEncounter([pc(cleric('regenerate')), pc(lira)]);
      expect(code(() => act(arena([pc(cleric('regenerate')), pc(lira), monster('ogre', 'o1', 'far')]), cast(CLERIC, 'regenerate', { targets: ['lira'] })))).toBe('too-slow');
      // 4d8 + 15 at once.
      const done = act(free, cast(CLERIC, 'regenerate', { targets: ['lira'] }), d20s([], 2));
      expect(eventsOf(done.events, 'heal')[0]).toMatchObject({ targetId: 'lira', amount: 23 });
      const kept = applyCombatant(lira, done.encounter.combatants.lira!);
      expect(kept).toMatchObject({ hp: 33, longEffects: [{ id: 'regenerate' }] });
      // By the clock: an hour from when it is set, ten Hit Points for each minute that passes.
      const set = clocked(kept, 100);
      expect(set.longEffects).toEqual([{ id: 'regenerate', endsAt: 160 }]);
      const soon = timePasses(set, 103, content);
      expect(soon).toMatchObject({ hp: 63, longEffects: [{ id: 'regenerate', endsAt: 160, counted: 103 }] });
      expect(timePasses(soon, 103, content).hp).toBe(63);
      expect(timePasses(soon, 300, content)).toMatchObject({ hp: hpMax, longEffects: [] });
      // In a fight: 1 Hit Point as each of its turns starts, and the minutes counted so far come back out with it.
      const fight = arena([pc(soon), monster('ogre', 'o1', 'far')]);
      expect(fight.combatants.lira!.hp).toBe(64);
      const next = after(fight, 'lira');
      expect(next.combatants.lira!.hp).toBe(65);
      expect(applyCombatant(soon, next.combatants.lira!).longEffects).toEqual([{ id: 'regenerate', endsAt: 160, counted: 103 }]);
    });

    it('brings the dead back whole with Resurrection', () => {
      const lira = hero('lira', 13);
      const hpMax = characterView(lira, content).hpMax;
      lira.hp = 0;
      lira.dead = true;
      const free = freeEncounter([pc(cleric('resurrection')), pc(lira)]);
      const raised = act(free, cast(CLERIC, 'resurrection', { targets: ['lira'] }), d20s([]));
      expect(applyCombatant(lira, raised.encounter.combatants.lira!)).toMatchObject({ dead: false, hp: hpMax });
    });

    it('shares 120 Temporary Hit Points among those it names with Power Word Fortify', () => {
      const enc = arena([pc(cleric('power-word-fortify')), pc(hero('lira', 13)), pc(hero('doran', 13)), monster('ogre', 'o1', 'far')]);
      const word = act(enc, cast(CLERIC, 'power-word-fortify', { targets: [CLERIC, 'lira', 'doran'] }), d20s([]));
      for (const id of [CLERIC, 'lira', 'doran']) expect(word.encounter.combatants[id]!.tempHp).toBe(40);
    });

    it('leaves the spells of the story to the GM, with their rule in a line', () => {
      for (const index of ['etherealness', 'magnificent-mansion', 'mirage-arcane', 'plane-shift', 'project-image', 'sequester', 'simulacrum', 'symbol', 'teleport']) {
        expect(spellRule(content.spell(index)!)).toMatch(/^[A-Z][A-Za-z' ]+( \(.+\))?: [A-Z].*\.$/);
        expect(SPELLS).not.toHaveProperty(index);
      }
      expect(spellRule(content.spell('sequester')!)).toMatch(/^Sequester \(Until dispelled, Material components worth 5000 GP, consumed\): /);
      const enc = arena([pc(wizard('teleport')), monster('ogre', 'o1', 'far')]);
      expect(eventsOf(act(enc, cast(WIZ, 'teleport'), d20s([])).events, 'spell')[0]).toMatchObject({ narrative: true, slotLevel: 7 });
    });
  });

  describe('spells of level 8', () => {
    const WIZ = 'tavi-illusionist';
    const CLERIC = 'maren-war';
    const wizard = (...spells: string[]): Character => knowing(hero(WIZ, 15), ...spells);
    const cleric = (...spells: string[]): Character => knowing(hero(CLERIC, 15), ...spells);
    const effectsOf = (enc: Encounter, id: string): string[] => ids(enc.combatants[id]!.effects);
    const conditionsOf = (enc: Encounter, id: string): string[] => ids(enc.combatants[id]!.conditions);

    it('turns a creature of any kind on its friends with Dominate Monster', () => {
      const enc = arena([pc(wizard('dominate-monster')), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
      // In a fight the save is made with Advantage: both dice low.
      const step = act(enc, cast(WIZ, 'dominate-monster', { targets: ['o1'] }), d20s([2, 3]));
      expect(step.encounter.combatants.o1).toMatchObject({ side: 'party', masterId: WIZ, swayed: { by: WIZ, from: 'enemy', source: 'dominate-monster' } });
      expect(step.encounter.combatants[WIZ]!.concentration).toBe('dominate-monster');
      expect(act(enc, cast(WIZ, 'dominate-monster', { targets: ['o1'] }), d20s([2, 20])).encounter.combatants.o1!.side).toBe('enemy');
    });

    it('stuns a creature of 150 Hit Points or fewer with Power Word Stun, and stops a greater one where it stands', () => {
      const enc = arena([pc(wizard('power-word-stun')), monster('ogre', 'o1', 'far'), monster('bandit', 'b1', 'far')]);
      const word = act(enc, cast(WIZ, 'power-word-stun', { targets: ['o1'] }), d20s([]));
      // No save when the word is spoken.
      expect(eventsOf(word.events, 'save')).toEqual([]);
      expect(conditionsOf(word.encounter, 'o1')).toContain('stunned');
      // A Constitution save at the end of each of its turns ends it.
      expect(conditionsOf(after(word.encounter, WIZ, 1), 'o1')).toContain('stunned');
      expect(conditionsOf(after(word.encounter, WIZ, 20), 'o1')).not.toContain('stunned');
      // A Fire Giant has 162 Hit Points: its Speed is 0 until the caster's next turn.
      const giant = arena([pc(wizard('power-word-stun')), monster('fire-giant', 'g1', 'far')]);
      const held = act(giant, cast(WIZ, 'power-word-stun', { targets: ['g1'] }), d20s([]));
      expect(conditionsOf(held.encounter, 'g1')).not.toContain('stunned');
      expect(effectsOf(held.encounter, 'g1')).toContain('halted');
      const moved = autoTurn(turnOf(held.encounter, 'g1'), d20s(Array(12).fill(2)));
      expect(eventsOf(moved.events, 'move')).toEqual([]);
      expect(effectsOf(after(held.encounter, WIZ, 2), 'g1')).not.toContain('halted');
    });

    it('loses a creature in a Maze until it finds the way out', () => {
      const enc = arena([pc(wizard('maze')), monster('bandit', 'b1', 'far'), monster('bandit', 'b2', 'far')]);
      const lost = act(enc, cast(WIZ, 'maze', { targets: ['b1'] }), d20s([]));
      expect(eventsOf(lost.events, 'save')).toEqual([]);
      expect(effectsOf(lost.encounter, 'b1')).toContain('banished');
      expect(conditionsOf(lost.encounter, 'b1')).toContain('incapacitated');
      // An Intelligence (Investigation) check against 20 at the start of each of its turns: a Bandit needs the 20.
      const still = after(lost.encounter, WIZ, 19);
      expect(effectsOf(still, 'b1')).toContain('banished');
      expect(still.combatants[WIZ]!.concentration).toBe('maze');
      const out = after(lost.encounter, WIZ, 20);
      expect(effectsOf(out, 'b1')).not.toContain('banished');
      expect(conditionsOf(out, 'b1')).not.toContain('incapacitated');
      expect(out.combatants[WIZ]!.concentration).toBeUndefined();
    });

    it('shatters a mind with Befuddlement: whoever fails the save casts no more spells', () => {
      const enc = arena([pc(wizard('befuddlement')), foe(knowing(hero('zehra', 13), 'misty-step'))]);
      const blast = act(enc, cast(WIZ, 'befuddlement', { targets: ['zehra'] }), d20s([1, 1], 2));
      expect(eventsOf(blast.events, 'damage')[0]).toMatchObject({ targetId: 'zehra', rolled: 20, parts: [{ dice: '10d12', type: 'psychic' }] });
      expect(effectsOf(blast.encounter, 'zehra')).toContain('befuddled');
      const turn = turnOf(blast.encounter, 'zehra');
      expect(turnOptions(turn, 'zehra').spells).toEqual([]);
      expect(code(() => act(turn, cast('zehra', 'eldritch-blast', { targets: [WIZ, WIZ, WIZ] }), d20s([10, 10, 10])))).toBe('befuddled');
      // A save halves the damage and keeps the mind whole.
      const saved = act(enc, cast(WIZ, 'befuddlement', { targets: ['zehra'] }), d20s([20, 20], 2));
      expect(eventsOf(saved.events, 'damage')[0]).toMatchObject({ amount: 10 });
      expect(effectsOf(saved.encounter, 'zehra')).not.toContain('befuddled');
    });

    it('mends a shattered mind with Heal or with Greater Restoration', () => {
      const addled = (): Encounter => {
        const enc = arena([pc(knowing(hero('maren', 15), 'heal', 'greater-restoration')), pc(hero('tavi', 15)), monster('ogre', 'o1', 'far')]);
        enc.combatants.tavi!.effects.push({ id: 'befuddled', sourceId: 'o1' });
        enc.combatants.tavi!.hp = 10;
        return enc;
      };
      expect(turnOptions(addled(), 'maren').spells.find((spell) => spell.spell === 'greater-restoration')!.choices).toContain('befuddlement');
      for (const spell of [cast('maren', 'heal', { targets: ['tavi'] }), cast('maren', 'greater-restoration', { targets: ['tavi'], choice: 'befuddlement' }), cast('maren', 'greater-restoration', { targets: ['tavi'] })]) {
        const mended = act(addled(), spell, d20s([]));
        expect(effectsOf(mended.encounter, 'tavi')).not.toContain('befuddled');
        expect(eventsOf(mended.events, 'effect')).toContainEqual({ type: 'effect', targetId: 'tavi', effect: 'befuddled', added: false });
      }
      // Asked for something else, the spell leaves the mind as it is.
      const tired = addled();
      tired.combatants.tavi!.exhaustion = 1;
      expect(effectsOf(act(tired, cast('maren', 'greater-restoration', { targets: ['tavi'], choice: 'exhaustion' }), d20s([])).encounter, 'tavi')).toContain('befuddled');
    });

    it('adds what a Disciple of Life adds to the Hit Points of a Heal', () => {
      const hurt = (healer: Parameters<typeof hero>[0]): Encounter => {
        const enc = arena([pc(knowing(hero(healer, 15), 'heal')), pc(hero('lira', 15)), monster('ogre', 'o1', 'far')]);
        enc.combatants.lira!.hp = 1;
        return enc;
      };
      // 70 Hit Points, and 2 + the slot's level for a Life Domain Cleric: 78 with a level 6 slot, 89 with a level 7 slot.
      expect(eventsOf(act(hurt('maren'), cast('maren', 'heal', { targets: ['lira'] }), d20s([])).events, 'heal')[0]).toMatchObject({ targetId: 'lira', amount: 78 });
      expect(eventsOf(act(hurt('maren'), cast('maren', 'heal', { targets: ['lira'], slotLevel: 7 }), d20s([])).events, 'heal')[0]).toMatchObject({ amount: 89 });
      expect(eventsOf(act(hurt(CLERIC), cast(CLERIC, 'heal', { targets: ['lira'] }), d20s([])).events, 'heal')[0]).toMatchObject({ amount: 70 });
    });

    it('shakes the ground under the enemies with Earthquake, and opens fissures under them', () => {
      const enc = arena([pc(cleric('earthquake')), pc(hero('lira', 15)), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
      enc.combatants.o1!.concentration = 'bless';
      expect(turnOptions(enc, CLERIC).spells.find((spell) => spell.spell === 'earthquake')).toMatchObject({ area: { shape: { kind: 'sphere', feet: 100 } } });
      // The damage the rule data lists is what structures take: the preview shows the save alone.
      expect(turnOptions(enc, CLERIC).spells.find((spell) => spell.spell === 'earthquake')!.rolls).toEqual({ 8: { save: { ability: 'dex', dc: enc.combatants[CLERIC]!.sheet!.spellcasting!.saveDc } } });
      // Two Dexterity saves, a d6 for the fissures, then for the one fissure a d10 for its depth, a save and the dice of the fall.
      const quake = act(enc, cast(CLERIC, 'earthquake', { at: { x: 12, y: 7 } }), fixedRng([1, 20, 1, 3, 1, 2, 2, 2]));
      expect(eventsOf(quake.events, 'spell')[0]!.targets).toEqual(['o1', 'o2']);
      expect(conditionsOf(quake.encounter, 'o1')).toContain('prone');
      expect(quake.encounter.combatants.o1!.concentration).toBeUndefined();
      expect(conditionsOf(quake.encounter, 'o2')).not.toContain('prone');
      expect(eventsOf(quake.events, 'fall')).toEqual([{ type: 'fall', combatantId: 'o1', feet: 30 }]);
      expect(eventsOf(quake.events, 'damage')[0]).toMatchObject({ targetId: 'o1', rolled: 6 });
      expect(quake.encounter.hazards).toMatchObject([{ spell: 'earthquake', who: 'enemies', rough: true, quake: true, causes: 'prone' }]);
      // Whoever ends a turn on the shaking ground saves again.
      expect(conditionsOf(after(quake.encounter, CLERIC, 1), 'o2')).toContain('prone');
    });

    it('burns and blinds with Sunburst', () => {
      const enc = arena([pc(cleric('sunburst')), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
      const sun = act(enc, cast(CLERIC, 'sunburst', { at: { x: 19, y: 7 } }), d20s([1, 20], 2));
      expect(eventsOf(sun.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['o1', 24], ['o2', 12]]);
      expect(parts(sun)).toEqual(['Sunburst 12d6 radiant']);
      expect(sun.encounter.combatants.o1!.conditions.find((state) => state.id === 'blinded')).toMatchObject({ source: 'sunburst', save: { ability: 'con' } });
      expect(conditionsOf(sun.encounter, 'o2')).not.toContain('blinded');
      // A Constitution save at the end of each of its turns ends the blindness.
      expect(conditionsOf(after(sun.encounter, CLERIC, 20), 'o1')).not.toContain('blinded');
      expect(conditionsOf(after(sun.encounter, CLERIC, 1), 'o1')).toContain('blinded');
    });

    it('leaves a cloud of embers that burns and hides with Incendiary Cloud', () => {
      const enc = arena([pc(wizard('incendiary-cloud')), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'far')]);
      const cloud = act(enc, cast(WIZ, 'incendiary-cloud', { at: { x: 12, y: 7 } }), d20s([1, 20], 2));
      expect(eventsOf(cloud.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['o1', 20], ['o2', 10]]);
      expect(cloud.encounter.hazards).toMatchObject([{ spell: 'incendiary-cloud', dice: '10d8', type: 'fire', who: 'all', veil: 'fog' }]);
      expect(lastingAreas(cloud.encounter)).toMatchObject([{ source: 'incendiary-cloud', damageType: 'fire', veil: 'fog' }]);
      expect(cloud.encounter.combatants[WIZ]!.concentration).toBe('incendiary-cloud');
    });

    it('lets no spell be cast or land within 10 feet of the caster of an Antimagic Field', () => {
      const enc = arena([pc(cleric('antimagic-field')), pc(wizard('dispel-magic')), monster('ogre', 'o1', 'near')]);
      stand(enc, WIZ, 10, 12);
      stand(enc, 'o1', 3, 5);
      const field = act(enc, cast(CLERIC, 'antimagic-field'), d20s([])).encounter;
      expect(effectsOf(field, CLERIC)).toContain('antimagic-field');
      expect(lastingAreas(field)).toMatchObject([{ source: 'antimagic-field', name: 'Antimagic Field', casterId: CLERIC, who: 'all' }]);
      // Its own caster casts nothing more while it lasts, and can let go of it.
      const next = after(field, CLERIC);
      expect(turnOptions(next, CLERIC)).toMatchObject({ spells: [], drops: 'antimagic-field' });
      expect(code(() => act(next, cast(CLERIC, 'sacred-flame', { targets: ['o1'] }), d20s([1])))).toBe('antimagic');
      // From outside, a spell does nothing to whoever stands in it, and Dispel Magic does not end it.
      const wizardTurn = turnOf(field, WIZ);
      const bolt = act(wizardTurn, cast(WIZ, 'fire-bolt', { targets: ['o1'] }), d20s([15]));
      expect(eventsOf(bolt.events, 'spell')).toHaveLength(1);
      expect(eventsOf(bolt.events, 'attack')).toEqual([]);
      const undone = act(wizardTurn, cast(WIZ, 'dispel-magic', { targets: [CLERIC] }), d20s([20])).encounter;
      expect(effectsOf(undone, CLERIC)).toContain('antimagic-field');
      // Inside it the Wizard casts nothing either.
      stand(wizardTurn, WIZ, 2, 6);
      expect(code(() => act(wizardTurn, cast(WIZ, 'fire-bolt', { targets: ['o1'] }), d20s([15])))).toBe('antimagic');
      // Once it is dropped, magic works again.
      const open = act(next, { type: 'drop_concentration', actorId: CLERIC }).encounter;
      expect(lastingAreas(open)).toEqual([]);
      expect(eventsOf(act(open, cast(CLERIC, 'sacred-flame', { targets: ['o1'] }), d20s([1])).events, 'damage')).toHaveLength(1);
    });

    it('sets aside the spells on whoever stands in an Antimagic Field, and gives them back outside it', () => {
      const lira = withMagic(carrying(hero('lira', 15), 'potion-of-healing'), [{ index: 'ring-of-protection', count: 1 }]);
      const enc = arena([pc(cleric('antimagic-field')), pc({ ...lira, hp: 20 }), monster('ogre', 'o1', 'far')]);
      stand(enc, CLERIC, 3, 7);
      stand(enc, 'lira', 4, 7);
      stand(enc, 'o1', 5, 7);
      enc.combatants.lira!.effects.push({ id: 'bless', sourceId: CLERIC, origin: { spell: 'bless', level: 1 }, until: { at: 'end', of: CLERIC, turns: 3 } }, { id: 'reckless' });
      enc.combatants.lira!.conditions.push({ id: 'restrained', source: 'web', origin: { spell: 'web', level: 2 } });
      const armor = (state: Encounter): number => eventsOf(act(turnOf(state, 'o1'), hit('o1', 'lira', 'Greatclub'), d20s([10, 10])).events, 'attack')[0]!.armorClass;
      const worn = armor(enc);
      const laid = act(enc, cast(CLERIC, 'antimagic-field'), d20s([]));
      const field = laid.encounter;
      expect(field.combatants.lira).toMatchObject({ nulled: true, muted: { effects: [{ id: 'bless' }], conditions: [{ id: 'restrained' }] } });
      // What no spell laid on her stays, and everyone in the field is told that they stand in it.
      expect(effectsOf(field, 'lira')).toEqual(['reckless']);
      expect(conditionsOf(field, 'lira')).toEqual([]);
      expect(eventsOf(laid.events, 'effect').map((event) => [event.targetId, event.effect, event.added])).toEqual([[CLERIC, 'antimagic-field', true], ['lira', 'antimagic-field', true], ['o1', 'antimagic-field', true]]);
      // Her Ring of Protection adds nothing there, and a potion does nothing for her.
      expect(armor(field)).toBe(worn - 1);
      const hers = turnOf(field, 'lira');
      expect(turnOptions(hers, 'lira').items.map((option) => option.item)).not.toContain('potion-of-healing');
      expect(code(() => act(hers, { type: 'item', actorId: 'lira', item: 'potion-of-healing' }))).toBe('invalid-target');
      // The time of what waits runs on: the Bless is over after three of the Cleric's turns.
      expect(after(after(field, CLERIC), CLERIC).combatants.lira!.muted!.effects).toHaveLength(1);
      expect(after(after(after(field, CLERIC), CLERIC), CLERIC).combatants.lira!.muted!.effects).toEqual([]);
      // Outside the field she has everything back as it was.
      const walked = structuredClone(field);
      stand(walked, 'lira', 15, 12);
      const left = act(walked, { type: 'end_turn', actorId: CLERIC }, d20s(Array(30).fill(3)));
      expect(left.encounter.combatants.lira).not.toHaveProperty('nulled');
      expect(left.encounter.combatants.lira).not.toHaveProperty('muted');
      expect(effectsOf(left.encounter, 'lira')).toEqual(['reckless', 'bless']);
      expect(conditionsOf(left.encounter, 'lira')).toEqual(['restrained']);
      expect(eventsOf(left.events, 'effect')).toContainEqual({ type: 'effect', targetId: 'lira', effect: 'antimagic-field', added: false });
      expect(armor(left.encounter)).toBe(worn);
      // When the field ends, it ends for everyone in it.
      const dropped = act(after(laid.encounter, CLERIC), { type: 'drop_concentration', actorId: CLERIC });
      expect(eventsOf(dropped.events, 'effect').map((event) => [event.targetId, event.added])).toEqual([[CLERIC, false], ['lira', false], ['o1', false]]);
      expect(effectsOf(dropped.encounter, 'lira')).toEqual(['reckless', 'bless']);
    });

    it('has no place in an Antimagic Field for a creature a spell called, or for a teleport', () => {
      const enc = arena([pc(cleric('antimagic-field')), pc(knowing(hero('yaren', 15), 'summon-beast', 'misty-step')), monster('ogre', 'o1', 'far')]);
      stand(enc, CLERIC, 3, 7);
      stand(enc, 'yaren', 8, 7);
      stand(enc, 'o1', 18, 7);
      const field = turnOf(act(enc, cast(CLERIC, 'antimagic-field'), d20s([])).encounter, 'yaren');
      // Nobody teleports into the field.
      expect(code(() => act(field, cast('yaren', 'misty-step', { at: { x: 5, y: 7 } })))).toBe('out-of-range');
      expect(eventsOf(act(field, cast('yaren', 'misty-step', { at: { x: 6, y: 7 } })).events, 'move')).toHaveLength(1);
      const called = act(field, cast('yaren', 'summon-beast', { slotLevel: 2, choice: 'land' })).encounter;
      const SPIRIT = 'yaren-bestial-spirit';
      // The spirit walks into the field and is gone while the field is on it: the spell goes on.
      stand(called, SPIRIT, 4, 8);
      const gone = act(called, { type: 'end_turn', actorId: 'yaren' }, d20s(Array(30).fill(3)));
      expect(gone.encounter.combatants[SPIRIT]).toMatchObject({ nulled: true });
      expect(effectsOf(gone.encounter, SPIRIT)).toContain('banished');
      expect(conditionsOf(gone.encounter, SPIRIT)).toContain('incapacitated');
      expect(gone.encounter.combatants.yaren!.concentration).toBe('summon-beast');
      // Nobody teleports out of the field either.
      const inside = turnOf(structuredClone(called), 'yaren');
      stand(inside, 'yaren', 4, 6);
      const held = act(inside, { type: 'end_turn', actorId: 'yaren' }, d20s(Array(30).fill(3))).encounter;
      expect(held.combatants.yaren).toMatchObject({ nulled: true });
      // The field moves off it, and the spirit is back.
      const back = structuredClone(gone.encounter);
      stand(back, CLERIC, 3, 1);
      const returned = act(back, { type: 'end_turn', actorId: currentId(back)! }, d20s(Array(30).fill(3)));
      expect(returned.encounter.combatants[SPIRIT]).not.toHaveProperty('nulled');
      expect(effectsOf(returned.encounter, SPIRIT)).not.toContain('banished');
      expect(conditionsOf(returned.encounter, SPIRIT)).not.toContain('incapacitated');
    });

    it('guards the caster and its friends within 30 feet with a Holy Aura', () => {
      const enc = arena([pc(cleric('holy-aura')), pc(hero('lira', 15)), monster('ghoul', 'g1', 'near'), monster('ogre', 'o1', 'near')]);
      stand(enc, 'g1', 3, 6);
      stand(enc, CLERIC, 3, 7);
      stand(enc, 'o1', 4, 7);
      const aura = act(enc, cast(CLERIC, 'holy-aura'), d20s([])).encounter;
      expect(effectsOf(aura, CLERIC)).toContain('holy-aura');
      // An Undead strikes the Cleric: the attack has Disadvantage, the Cleric's save against the claws has Advantage,
      // and the Ghoul saves against the light, or is Blinded until the end of its next turn.
      const claw = act(turnOf(aura, 'g1'), hit('g1', CLERIC, 'Claw'), d20s([19, 19, 2, 15, 15, 15, 15, 15, 15]));
      expect(eventsOf(claw.events, 'attack')[0]!.roll).toMatchObject({ mode: 'disadvantage', disadvantage: ['Holy Aura'] });
      const saves = eventsOf(claw.events, 'save');
      expect(saves.find((event) => event.combatantId === CLERIC)!.roll).toMatchObject({ mode: 'advantage', advantage: ['Holy Aura'] });
      expect(saves.find((event) => event.combatantId === 'g1')).toMatchObject({ success: false });
      expect(claw.encounter.combatants.g1!.conditions.find((state) => state.id === 'blinded')).toMatchObject({ source: 'holy-aura' });
      // A Giant that strikes is not blinded, and it has Disadvantage against the Fighter in the aura as well.
      const club = act(turnOf(aura, 'o1'), swing(aura, 'o1', CLERIC), d20s([19, 19, 15, 15, 15, 15]));
      expect(eventsOf(club.events, 'save').filter((event) => event.combatantId === 'o1')).toEqual([]);
      expect(conditionsOf(club.encounter, 'o1')).not.toContain('blinded');
    });

    it('closes a mind to Psychic damage and to charms for a day with Mind Blank', () => {
      const lira = hero('lira', 15);
      const enc = arena([pc(wizard('mind-blank')), pc(lira), foe(knowing(hero('zehra', 13), 'charm-person'))]);
      stand(enc, 'zehra', 6, 6);
      const warded = act(enc, cast(WIZ, 'mind-blank', { targets: ['lira'] }), d20s([])).encounter;
      expect(effectsOf(warded, 'lira')).toContain('mind-blank');
      const charm = act(turnOf(warded, 'zehra'), cast('zehra', 'charm-person', { targets: ['lira'] }), d20s([2, 2, 2, 2]));
      expect(conditionsOf(charm.encounter, 'lira')).not.toContain('charmed');
      // It outlasts the fight: a day on the clock.
      const kept = applyCombatant(lira, warded.combatants.lira!);
      expect(kept.longEffects).toEqual([{ id: 'mind-blank' }]);
      expect(clocked(kept, 100).longEffects).toEqual([{ id: 'mind-blank', endsAt: 100 + 24 * 60 }]);
    });

    it('leaves the spells of the story to the GM, with their rule in a line', () => {
      for (const index of ['animal-shapes', 'antipathy-sympathy', 'clone', 'control-weather', 'demiplane', 'glibness', 'telepathy', 'tsunami']) {
        expect(spellRule(content.spell(index)!)).toMatch(/^[A-Z][A-Za-z'/ ]+( \(.+\))?: [A-Z].*\.$/);
        expect(SPELLS).not.toHaveProperty(index);
      }
      const enc = arena([pc(wizard('demiplane')), monster('ogre', 'o1', 'far')]);
      expect(eventsOf(act(enc, cast(WIZ, 'demiplane'), d20s([])).events, 'spell')[0]).toMatchObject({ narrative: true, slotLevel: 8 });
    });
  });
});
