import {
  addCondition,
  applyCombatant,
  applyCommand,
  autoTurn,
  characterCombatant,
  companionBodies,
  companionViews,
  dismiss,
  fixedRng,
  followersOf,
  freeEncounter,
  kill,
  longRest,
  outsideCasts,
  seededRng,
  shove,
  spirit,
  startEncounter,
  turnOptions,
  type Character,
  type CombatEvent,
  type Combatant,
  type Ctx,
  type Encounter,
  type Rng,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { buildSystemPrompt } from '../gm/prompt.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { combatView } from '../combat-view.ts';
import { field, ground, on, passTo, who } from './board-helpers.ts';
import { ZONES, act, cast, code, content, d20s, eventsOf, hero, ids, knowing, monster, noDice, parts, pc, use, type HeroId, type Step } from './helpers.ts';

/** The same fight after something the rules do outside a command. */
function after(enc: Encounter, run: (ctx: Ctx) => void, rng: Rng = noDice): Step {
  const encounter = structuredClone(enc);
  const events: CombatEvent[] = [];
  run({ enc: encounter, rng, events });
  return { encounter, events };
}

const goblin = (id: string, x: number, y: number): Combatant => on(monster('goblin-warrior', id, 'far'), x, y);
const beside = (enc: Encounter, master: string): Combatant[] => followersOf(enc, who(enc, master));
/** What the fight leaves in the character's record. */
const kept = (character: Character, enc: Encounter): Character => applyCombatant(character, who(enc, character.id), beside(enc, character.id));
/** A fight this character walks into with the creatures at its side: it stands at 2, 6 and acts first, a goblin stands at `x`, 6. */
function fightOf(character: Character, x = 10, dice = [20, 1, 1, 1]): Step {
  const fighter = on(characterCombatant(character, content, 'near'), 2, 6);
  return startEncounter({ zones: ZONES, combatants: [fighter, ...companionBodies(fighter, content), goblin('g1', x, 6)], board: ground() }, fixedRng(dice));
}

describe('Find Steed', () => {
  const aldric = hero('aldric', 5);
  /** Aldric acts first, with a goblin 40 feet east of him. */
  const road = (): Encounter => field([on(pc(aldric), 2, 6), goblin('g1', 10, 6)]);
  const steed = (enc: Encounter): Combatant => beside(enc, 'aldric')[0]!;
  const mounted = (choice = 'fiend'): Step => act(road(), cast('aldric', 'find-steed', { slotLevel: 2, choice, at: { x: 3, y: 6 } }));

  it('calls an Otherworldly Steed of the kind its caster chooses, which no Concentration holds', () => {
    expect(turnOptions(road(), 'aldric').spells.find((spell) => spell.spell === 'find-steed')).toMatchObject({ choices: ['celestial', 'fey', 'fiend'], calls: { feet: 30, sight: true }, concentration: false, narrative: false });
    const called = mounted();
    expect(steed(called.encounter)).toMatchObject({ id: 'aldric-otherworldly-steed', name: 'Otherworldly Steed', size: 'large', creatureType: 'fiend', ac: 12, hp: 25, speed: 60, masterId: 'aldric', side: 'party', companion: 'steed', summoned: {}, xp: 0 });
    expect(steed(called.encounter).attacks).toMatchObject([{ name: 'Otherworldly Slam', attackBonus: 5, damage: [{ dice: '1d8+2', type: 'necrotic' }] }]);
    expect(who(called.encounter, 'aldric')).toMatchObject({ companions: [{ kind: 'steed', form: 'fiend', level: 2 }] });
    expect(who(called.encounter, 'aldric').concentration).toBeUndefined();
    expect(eventsOf(called.events, 'summon')).toEqual([{ type: 'summon', combatantId: 'aldric', creatureId: 'aldric-otherworldly-steed' }]);
    // The first kind when none is named; each kind strikes with its own damage.
    expect(steed(act(road(), cast('aldric', 'find-steed', { slotLevel: 2 })).encounter)).toMatchObject({ creatureType: 'celestial', attacks: [{ damage: [{ type: 'radiant' }] }] });
    expect(steed(mounted('fey').encounter).attacks![0]!.damage[0]!.type).toBe('psychic');
  });

  it('grows with the slot, flies from a level 4 slot on, and never strikes twice', () => {
    const by = { attack: 7, dc: 15, proficiency: 4 };
    expect(spirit('find-steed', 'fey', 4, by)).toMatchObject({ armorClass: 14, hitPoints: 45, speed: 60, fly: 60, proficiencyBonus: 4, attacks: [{ attackBonus: 7, damage: [{ dice: '1d8+4', type: 'psychic' }] }] });
    expect(spirit('find-steed', 'fey', 4, by)!.multiattack).toBeUndefined();
    expect(spirit('find-steed', 'celestial', 3, by)).toMatchObject({ armorClass: 13, hitPoints: 35 });
    expect(spirit('find-steed', 'celestial', 3, by)!.fly).toBeUndefined();
    expect(spirit('find-steed', 'horse', 3, by)).toBeUndefined();
  });

  it('plays right after its caster: a slam, and a Fiend\'s Fell Glare once', () => {
    const turn = autoTurn(act(mounted().encounter, { type: 'end_turn', actorId: 'aldric' }).encounter, d20s([15, 2], 3));
    expect(eventsOf(turn.events, 'attack')).toMatchObject([{ attackerId: 'aldric-otherworldly-steed', targetId: 'g1', attack: 'Otherworldly Slam', hit: true }]);
    expect(eventsOf(turn.events, 'feature').map((event) => event.feature)).toEqual(['Fell Glare']);
    expect(who(turn.encounter, 'g1').conditions).toMatchObject([{ id: 'frightened', sourceId: 'aldric-otherworldly-steed' }]);
    const again = autoTurn(passTo(turn.encounter, 'aldric-otherworldly-steed').encounter, d20s([2, 2], 3));
    expect(eventsOf(again.events, 'feature')).toEqual([]);
  });

  it('gives way to the steed a new casting calls', () => {
    const later = passTo(mounted().encounter, 'aldric').encounter;
    const anew = act(later, cast('aldric', 'find-steed', { slotLevel: 2, choice: 'fey' }));
    expect(eventsOf(anew.events, 'vanish')).toEqual([{ type: 'vanish', combatantId: 'aldric-otherworldly-steed' }]);
    expect(beside(anew.encounter, 'aldric').map((c) => [c.id, c.creatureType])).toEqual([['aldric-otherworldly-steed-2', 'fey']]);
    expect(who(anew.encounter, 'aldric').companions).toEqual([{ kind: 'steed', form: 'fey', level: 2 }]);
  });

  it('is gone for good at 0 Hit Points, and when its caster dies', () => {
    const called = mounted().encounter;
    const slain = after(called, (ctx) => kill(ctx, ctx.enc.combatants['aldric-otherworldly-steed']!));
    expect(eventsOf(slain.events, 'death')).toHaveLength(1);
    expect(who(slain.encounter, 'aldric-otherworldly-steed').gone).toBe(true);
    expect(who(slain.encounter, 'aldric').companions).toEqual([]);
    expect(kept(aldric, slain.encounter).companions).toBeUndefined();
    const orphaned = after(called, (ctx) => kill(ctx, ctx.enc.combatants.aldric!));
    expect(eventsOf(orphaned.events, 'vanish')).toEqual([{ type: 'vanish', combatantId: 'aldric-otherworldly-steed' }]);
    expect(kept(aldric, orphaned.encounter).companions).toBeUndefined();
  });

  it('stays with its caster from fight to fight, with the Hit Points it has left, until a Long Rest mends it', () => {
    const hurt = structuredClone(mounted().encounter);
    hurt.combatants['aldric-otherworldly-steed']!.hp = 11;
    const rider = kept(aldric, hurt);
    expect(rider.companions).toEqual([{ kind: 'steed', form: 'fiend', level: 2, hp: 11 }]);
    expect(kept(aldric, mounted().encounter).companions).toEqual([{ kind: 'steed', form: 'fiend', level: 2 }]);
    expect(companionViews(rider, content)).toEqual([{ kind: 'steed', form: 'fiend', level: 2, name: 'Otherworldly Steed', hp: 11, hpMax: 25 }]);
    // The next fight: the steed rolls no Initiative of its own and plays right after its master.
    const next = fightOf(rider, 10, [5, 15]);
    expect(next.encounter.order).toEqual(['g1', 'aldric', 'aldric-otherworldly-steed']);
    expect(next.encounter.initiative['aldric-otherworldly-steed']).toBe(next.encounter.initiative.aldric);
    expect(eventsOf(next.events, 'combat_start')[0]!.order.map((entry) => entry.id)).toEqual(['g1', 'aldric', 'aldric-otherworldly-steed']);
    expect(who(next.encounter, 'aldric-otherworldly-steed')).toMatchObject({ hp: 11, hpMax: 25, masterId: 'aldric', companion: 'steed', creatureType: 'fiend' });
    expect(who(next.encounter, 'aldric-otherworldly-steed').at).toBeDefined();
    expect(longRest(rider, content, noDice).character.companions).toEqual([{ kind: 'steed', form: 'fiend', level: 2 }]);
  });

  it('is called outside a fight too: into the record, to be there when the next fight starts', () => {
    const camp = freeEncounter([characterCombatant(aldric, content, 'here')]);
    expect(outsideCasts(camp, 'aldric').find((entry) => entry.spell === 'find-steed')).toMatchObject({ choices: ['celestial', 'fey', 'fiend'] });
    const called = applyCommand(camp, cast('aldric', 'find-steed', { slotLevel: 2, choice: 'fey' }), noDice);
    expect(beside(called.encounter, 'aldric')).toEqual([]);
    expect(kept(aldric, called.encounter).companions).toEqual([{ kind: 'steed', form: 'fey', level: 2 }]);
    expect(eventsOf(called.events, 'spell')[0]).toMatchObject({ narrative: false });
  });
});

describe('Find Familiar', () => {
  const tavi = knowing(hero('tavi', 3), 'find-familiar');
  const withOwl: Character = { ...tavi, companions: [{ kind: 'familiar', form: 'owl' }] };
  const owl = (enc: Encounter): Combatant => beside(enc, 'tavi')[0]!;

  it('takes an hour: outside a fight it is a Ritual that burns 10 gp of incense, and in a fight it is not on offer', () => {
    const camp = freeEncounter([characterCombatant(tavi, content, 'here')]);
    expect(outsideCasts(camp, 'tavi').find((entry) => entry.spell === 'find-familiar')).toMatchObject({ ritual: true, free: true, choices: ['owl', 'bat', 'cat', 'frog', 'hawk', 'lizard', 'octopus', 'rat', 'raven', 'spider', 'weasel'] });
    const made = applyCommand(camp, cast('tavi', 'find-familiar', { free: true, choice: 'cat' }), noDice);
    const keeper = kept(tavi, made.encounter);
    expect(keeper.companions).toEqual([{ kind: 'familiar', form: 'cat' }]);
    expect(keeper.gp).toBe(tavi.gp - 10);
    expect(keeper.slotsUsed.every((used) => used === 0)).toBe(true);
    expect(companionViews(keeper, content)).toEqual([{ kind: 'familiar', form: 'cat', name: 'Cat', hp: 2, hpMax: 2 }]);
    // Cast again, it gives the familiar a new form; an owl when none is named.
    const again = applyCommand(freeEncounter([characterCombatant(keeper, content, 'here')]), cast('tavi', 'find-familiar', { free: true }), noDice);
    expect(kept(keeper, again.encounter).companions).toEqual([{ kind: 'familiar', form: 'owl' }]);
    expect(code(() => applyCommand(camp, cast('tavi', 'find-familiar', { free: true, choice: 'dragon' }), noDice))).toBe('invalid-choice');
    expect(turnOptions(fightOf(tavi).encounter, 'tavi').spells.map((spell) => spell.spell)).not.toContain('find-familiar');
  });

  it('comes into its master\'s fights as a spirit in the Beast\'s form that cannot attack', () => {
    const started = fightOf(withOwl);
    expect(started.encounter.order).toEqual(['tavi', 'tavi-owl', 'g1']);
    expect(owl(started.encounter)).toMatchObject({ name: 'Owl', creatureType: 'fey', hp: 1, attacks: [], masterId: 'tavi', side: 'party', companion: 'familiar', flies: true, xp: 0 });
    expect(owl(started.encounter).multiattack).toBeUndefined();
    expect(turnOptions(act(started.encounter, { type: 'end_turn', actorId: 'tavi' }).encounter, 'tavi-owl').attacks).toEqual([]);
  });

  it('distracts an enemy for whoever strikes next, and an owl flies back untouched', () => {
    const started = fightOf(withOwl, 6).encounter;
    const turn = autoTurn(act(started, { type: 'end_turn', actorId: 'tavi' }).encounter, d20s([15, 15], 3));
    expect(eventsOf(turn.events, 'help')).toEqual([{ type: 'help', combatantId: 'tavi-owl', targetId: 'g1', how: 'distract' }]);
    expect(who(turn.encounter, 'g1').effects).toMatchObject([{ id: 'helped', sourceId: 'tavi-owl' }]);
    expect(eventsOf(turn.events, 'attack')).toEqual([]);
    // Flyby: no Opportunity Attack on its way back to Tavi's side.
    expect(owl(turn.encounter).at).toEqual(owl(started).at);
    // A cat has to stay where it helped.
    const cat = fightOf({ ...tavi, companions: [{ kind: 'familiar', form: 'cat' }] }, 6).encounter;
    const stays = autoTurn(act(cat, { type: 'end_turn', actorId: 'tavi' }).encounter, d20s([15, 15], 3));
    expect(eventsOf(stays.events, 'help')).toHaveLength(1);
    expect(Math.abs(beside(stays.encounter, 'tavi')[0]!.at!.x - 6)).toBe(1);
  });

  it('is gone at 0 Hit Points until the spell is cast again', () => {
    const started = fightOf(withOwl).encounter;
    const slain = after(started, (ctx) => kill(ctx, ctx.enc.combatants['tavi-owl']!));
    expect(who(slain.encounter, 'tavi-owl')).toMatchObject({ gone: true, dead: true });
    expect(kept(withOwl, slain.encounter).companions).toBeUndefined();
    expect(kept(withOwl, started).companions).toEqual([{ kind: 'familiar', form: 'owl' }]);
    // Its master's death does not send it away.
    const orphaned = after(started, (ctx) => kill(ctx, ctx.enc.combatants.tavi!));
    expect(who(orphaned.encounter, 'tavi-owl').gone).toBeUndefined();
  });

  it('carries its master\'s touch to a friend within 100 feet, with its Reaction, and never an attack', () => {
    const maren: Character = { ...knowing(hero('maren', 3), 'cure-wounds', 'inflict-wounds'), companions: [{ kind: 'familiar', form: 'cat' }] };
    const healer = on(characterCombatant(maren, content, 'near'), 2, 6);
    const [familiar] = companionBodies(healer, content);
    const hurt = { ...on(pc(hero('doran', 3)), 10, 2), hp: 5 };
    const other = { ...on(pc(hero('lira', 3)), 10, 4), hp: 5 };
    const enc = startEncounter({ zones: ZONES, combatants: [healer, on(familiar!, 10, 3), hurt, other, goblin('g1', 11, 3)], board: ground() }, fixedRng([20, 1, 1, 1, 1, 1])).encounter;
    const cure = turnOptions(enc, 'maren').spells.find((spell) => spell.spell === 'cure-wounds')!;
    expect(cure.targets).toEqual(expect.arrayContaining(['maren', 'doran', 'lira']));
    expect(turnOptions(enc, 'maren').spells.find((spell) => spell.spell === 'inflict-wounds')!.targets).not.toContain('g1');
    const healed = act(enc, cast('maren', 'cure-wounds', { slotLevel: 1, targets: ['doran'] }), d20s([], 4));
    expect(who(healed.encounter, 'doran').hp).toBeGreaterThan(5);
    expect(who(healed.encounter, 'maren-cat').reactionUsed).toBe(true);
    // One touch a round: the Reaction is spent.
    expect(turnOptions(healed.encounter, 'maren').spells.find((spell) => spell.spell === 'cure-wounds')?.targets ?? []).not.toContain('lira');
    expect(code(() => act(enc, cast('maren', 'inflict-wounds', { slotLevel: 1, targets: ['g1'] })))).toBe('out-of-range');
    // Without a familiar the friend is out of reach.
    const alone = startEncounter({ zones: ZONES, combatants: [on(characterCombatant({ ...maren, companions: [] }, content, 'near'), 2, 6), hurt, goblin('g1', 11, 3)], board: ground() }, fixedRng([20, 5, 1])).encounter;
    expect(code(() => act(alone, cast('maren', 'cure-wounds', { slotLevel: 1, targets: ['doran'] })))).toBe('out-of-range');
  });
});

describe('Primal Companion', () => {
  const me = 'nira-beast';
  const ogre = (id: string, x: number, y: number): Combatant => on(monster('ogre', id, 'far'), x, y);
  /** The Ranger at 2, 6 with its beast south of it; it acts first, and two ogres stand 30 feet east unless others are named. */
  function hunt(level: number, id: HeroId = me, foes: Combatant[] = [ogre('o1', 8, 6), ogre('o2', 8, 9)]): Encounter {
    const ranger = on(characterCombatant(hero(id, level), content, 'near'), 2, 6);
    return field([ranger, ...companionBodies(ranger, content).map((beast) => on(beast, 2, 7)), ...foes]);
  }
  const beastOf = (enc: Encounter, id: string = me): Combatant => beside(enc, id)[0]!;
  const strikes = (enc: Encounter, id: string = me) => turnOptions(enc, id).features.filter((feature) => feature.feature === 'beasts-strike');

  it('is a creature of its own at the Ranger\'s side, with the numbers the Ranger gives it', () => {
    const enc = hunt(5);
    // Wisdom +2 and Proficiency Bonus 3: Armor Class 13 + 2, 5 Hit Points and 5 more for each Ranger level, the Ranger's spell attack.
    expect(beastOf(enc)).toMatchObject({ id: 'nira-beast-beast-of-the-land', name: 'Beast of the Land', creatureType: 'beast', size: 'medium', ac: 15, hp: 30, hpMax: 30, speed: 40, side: 'party', masterId: me, companion: 'primal', xp: 0 });
    expect(beastOf(enc).attacks).toMatchObject([{ name: "Beast's Strike", attackBonus: 5, damage: [{ dice: '1d8+4', type: 'bludgeoning' }] }]);
    // Primal Bond: the Ranger's Proficiency Bonus on every saving throw.
    expect(beastOf(enc).saveBonuses).toMatchObject({ str: 5, dex: 5, con: 5, int: 2, wis: 5, cha: 3 });
    expect(enc.order).toEqual([me, 'nira-beast-beast-of-the-land', 'o1', 'o2']);
    // The engine's rule for what barely walks: it gets about by its Swim Speed wherever it is.
    expect(beastOf(hunt(3, 'nira-sea'), 'nira-sea')).toMatchObject({ name: 'Beast of the Sea', hp: 20, speed: 60, swims: true });
    expect(beastOf(hunt(3, 'nira-sky'), 'nira-sky')).toMatchObject({ name: 'Beast of the Sky', size: 'small', hp: 16, flies: true });
    expect(companionViews(hero(me, 5), content)).toEqual([{ kind: 'primal', form: 'land', name: 'Beast of the Land', hp: 30, hpMax: 30 }]);
    expect(companionViews(hero('nira', 5), content)).toEqual([]);
  });

  it('strikes at its Ranger\'s word, for a Bonus Action or in place of an attack, running there on its own movement', () => {
    const enc = hunt(5);
    expect(strikes(enc)).toMatchObject([
      { cost: 'bonus', targets: ['o1', 'o2'], maxTargets: 1 },
      { cost: 'action', targets: ['o1', 'o2'], maxTargets: 1, choices: ['attack'] },
    ]);
    // A run of 25 feet at the ogre: the Beast of the Land's Charge.
    const first = act(enc, use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15], 3));
    expect(eventsOf(first.events, 'move')).toMatchObject([{ combatantId: 'nira-beast-beast-of-the-land' }]);
    expect(eventsOf(first.events, 'attack')[0]).toMatchObject({ attackerId: 'nira-beast-beast-of-the-land', targetId: 'o1', attack: "Beast's Strike", roll: { modifier: 5, total: 20 } });
    expect(parts(first)).toEqual(["Beast's Strike 1d8+4 bludgeoning", "Beast's Strike 1d6 bludgeoning"]);
    expect(ids(who(first.encounter, 'o1').conditions)).toContain('prone');
    expect(who(first.encounter, me).turn).toMatchObject({ bonusUsed: true, actions: 1 });
    expect(who(first.encounter, me).at).toEqual({ x: 2, y: 6 });
    expect(beastOf(first.encounter).turn).toMatchObject({ actions: 0, movement: 15 });
    // In place of one attack of the Attack action as well.
    const second = act(first.encounter, use(me, 'beasts-strike', { targets: ['o1'], choice: 'attack' }), d20s([15, 15], 3));
    expect(eventsOf(second.events, 'attack')).toHaveLength(1);
    expect(who(second.encounter, me).turn).toMatchObject({ actions: 0, attacksLeft: 1 });
    expect(strikes(second.encounter)).toMatchObject([{ cost: 'action' }]);
    expect(code(() => act(enc, use(me, 'beasts-strike', { targets: ['o1'], choice: 'bite' }), noDice))).toBe('invalid-choice');
    expect(code(() => act(enc, use(me, 'beasts-strike'), noDice))).toBe('no-target');
    expect(code(() => act(hunt(5, 'nira'), use('nira', 'beasts-strike', { targets: ['o1'] }), noDice))).toBe('no-feature');
    // Too far for the beast to get to this turn.
    const far = hunt(5, me, [ogre('o1', 12, 6)]);
    expect(strikes(far)).toEqual([]);
    expect(code(() => act(far, use(me, 'beasts-strike', { targets: ['o1'] }), noDice))).toBe('out-of-range');
  });

  it('keeps its guard up when no word comes, has its turn anew with each turn of its Ranger, and fights as it sees fit when the Ranger is down', () => {
    const enc = hunt(5);
    // Left to itself: it Dodges at its place in the order, right after its master.
    const idle = autoTurn(act(enc, { type: 'end_turn', actorId: me }).encounter, noDice);
    expect(eventsOf(idle.events, 'attack')).toEqual([]);
    expect(eventsOf(idle.events, 'move')).toEqual([]);
    expect(ids(beastOf(idle.encounter).effects)).toContain('dodge');
    // Bidden: what it did in its master's turn was its turn.
    const bidden = act(enc, use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15], 3)).encounter;
    const spent = autoTurn(act(bidden, { type: 'end_turn', actorId: me }).encounter, noDice);
    expect(eventsOf(spent.events, 'attack')).toEqual([]);
    expect(ids(beastOf(spent.encounter).effects)).not.toContain('dodge');
    // The next turn of its master gives it its movement and its action back.
    const round = passTo(spent.encounter, me).encounter;
    expect(beastOf(round).turn).toMatchObject({ actions: 1, movement: 40 });
    expect(strikes(round)[0]).toMatchObject({ cost: 'bonus', targets: ['o1', 'o2'] });
    // With its master Incapacitated it is bound to no word.
    const alone = structuredClone(act(enc, { type: 'end_turn', actorId: me }).encounter);
    alone.combatants[me]!.conditions.push({ id: 'incapacitated', source: 'test' });
    const free = autoTurn(alone, d20s([15, 15], 3));
    expect(eventsOf(free.events, 'attack')).toMatchObject([{ attackerId: 'nira-beast-beast-of-the-land', attack: "Beast's Strike" }]);
  });

  it('the Beast of the Sea holds one creature at a time, and the Beast of the Sky flies', () => {
    const shore = hunt(3, 'nira-sea', [ogre('o1', 3, 7), ogre('o2', 0, 8)]);
    expect(strikes(shore, 'nira-sea')[0]).toMatchObject({ targets: ['o1', 'o2'] });
    const sea = act(shore, use('nira-sea', 'beasts-strike', { targets: ['o1'] }), d20s([15], 3));
    expect(parts(sea)).toEqual(["Beast's Strike 1d6+4 bludgeoning"]);
    expect(who(sea.encounter, 'o1').conditions.find((state) => state.id === 'grappled')).toMatchObject({ sourceId: 'nira-sea-beast-of-the-sea', escapeDc: 12 });
    const other = act(passTo(sea.encounter, 'nira-sea').encounter, use('nira-sea', 'beasts-strike', { targets: ['o2'] }), d20s([15], 3)).encounter;
    expect(ids(who(other, 'o1').conditions)).not.toContain('grappled');
    expect(ids(who(other, 'o2').conditions)).toContain('grappled');
    // 60 feet on the wing.
    const sky = hunt(3, 'nira-sky', [ogre('o1', 12, 6)]);
    expect(strikes(sky, 'nira-sky')[0]).toMatchObject({ targets: ['o1'] });
    expect(parts(act(sky, use('nira-sky', 'beasts-strike', { targets: ['o1'] }), d20s([15], 3)))).toEqual(["Beast's Strike 1d4+5 slashing"]);
  });

  it('Exceptional Training turns the damage to Force, and Bestial Fury strikes twice', () => {
    const tough = (level: number): Encounter => {
      const enc = structuredClone(hunt(level, me, [ogre('o1', 3, 7)]));
      enc.combatants.o1!.resistances = ['bludgeoning', 'piercing', 'slashing'];
      return enc;
    };
    expect(parts(act(tough(3), use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15], 3)))).toEqual(["Beast's Strike 1d8+4 bludgeoning"]);
    expect(parts(act(tough(7), use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15], 3)))).toEqual(["Beast's Strike 1d8+4 force"]);

    const enc = hunt(11, me, [ogre('o1', 3, 7), ogre('o2', 0, 8)]);
    expect(strikes(enc)[0]).toMatchObject({ maxTargets: 2 });
    const marked = act(enc, cast(me, 'hunters-mark', { targets: ['o1'], free: true }), noDice).encounter;
    const fury = act(passTo(marked, me).encounter, use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15, 15, 15], 3));
    // Two strikes at the quarry: Hunter's Mark's damage rides on the first hit only.
    expect(eventsOf(fury.events, 'attack')).toHaveLength(2);
    expect(parts(fury, 0).slice(1)).toEqual(['Bestial Fury 1d6 force']);
    expect(parts(fury, 1)).toHaveLength(1);
    const split = act(enc, use(me, 'beasts-strike', { targets: ['o1', 'o2'] }), d20s([15, 15], 3));
    expect(eventsOf(split.events, 'damage').map((event) => event.targetId)).toEqual(['o1', 'o2']);
  });

  it('carries its wounds from fight to fight, and one that died is back after a Long Rest', () => {
    const ranger = hero(me, 5);
    const hurt = structuredClone(hunt(5));
    hurt.combatants['nira-beast-beast-of-the-land']!.hp = 12;
    const worn = kept(ranger, hurt);
    expect(worn.companions).toEqual([{ kind: 'primal', form: 'land', hp: 12 }]);
    expect(companionBodies(characterCombatant(worn, content, 'near'), content)[0]).toMatchObject({ hp: 12, hpMax: 30 });
    const slain = after(hunt(5), (ctx) => kill(ctx, ctx.enc.combatants['nira-beast-beast-of-the-land']!));
    expect(eventsOf(slain.events, 'death')).toHaveLength(1);
    expect(strikes(slain.encounter)).toEqual([]);
    expect(code(() => act(slain.encounter, use(me, 'beasts-strike', { targets: ['o1'] }), noDice))).toBe('no-companion');
    const bereft = kept(ranger, slain.encounter);
    expect(bereft.companions).toEqual([{ kind: 'primal', form: 'land', hp: 0 }]);
    expect(companionBodies(characterCombatant(bereft, content, 'near'), content)).toEqual([]);
    expect(companionViews(bereft, content)).toMatchObject([{ hp: 0, hpMax: 30 }]);
    const rested = longRest(bereft, content, noDice).character;
    expect(rested.companions).toEqual([{ kind: 'primal', form: 'land' }]);
    expect(companionBodies(characterCombatant(rested, content, 'near'), content)).toHaveLength(1);
    // Another beast chosen after the rest is a new one.
    const changed: Character = { ...worn, build: { ...worn.build, companion: 'sky' } };
    expect(characterCombatant(changed, content, 'near').companions).toEqual([{ kind: 'primal', form: 'sky' }]);
  });
});

describe('Mounts', () => {
  const me = 'aldric-rider';
  const steedId = 'aldric-rider-otherworldly-steed';
  /** Aldric at 2, 6 acts first, his Large steed on the four squares east of him, and whoever else is named. */
  function stable(foes: Combatant[] = [goblin('g1', 12, 2)], level = 5): Encounter {
    const rider = on(characterCombatant(hero('aldric-rider', level), content, 'near'), 2, 6);
    return field([rider, ...companionBodies(rider, content).map((steed) => on(steed, 3, 6)), ...foes]);
  }
  const up = (enc: Encounter): Step => act(enc, { type: 'mount', actorId: me, targetId: steedId });
  const riding = (foes?: Combatant[]): Encounter => up(stable(foes)).encounter;
  const steedOf = (enc: Encounter): Combatant => who(enc, steedId);
  const seatSaves = (events: CombatEvent[]) => eventsOf(events, 'save').filter((save) => save.source === 'Mount');

  it('gets on a creature of its own that is a size larger and within 5 feet, for half its Speed, and off again for as much', () => {
    const enc = stable();
    expect(turnOptions(enc, me)).toMatchObject({ mounts: [steedId], movement: 30 });
    expect(turnOptions(enc, me).riding).toBeUndefined();
    const mounted = up(enc);
    expect(mounted.events).toEqual([{ type: 'mount', combatantId: me, mountId: steedId }]);
    // The rider is where its mount is, on all four of its squares.
    expect(who(mounted.encounter, me)).toMatchObject({ at: { x: 3, y: 6 }, riding: { on: steedId, size: 'large' }, turn: { movement: 15 } });
    expect(who(mounted.encounter, me).zone).toBe(steedOf(mounted.encounter).zone);
    // What the rider can walk now is what the mount can: 60 feet, and the mount's action is the rider's to give.
    const options = turnOptions(mounted.encounter, me);
    expect(options).toMatchObject({ movement: 60, movementMax: 60, riding: { on: steedId, actions: ['dash', 'disengage', 'dodge'], dismount: true } });
    expect(options.mounts).toBeUndefined();
    expect(combatView(mounted.encounter).combatants.find((c) => c.id === me)).toMatchObject({ riding: steedId, at: { x: 3, y: 6 } });
    // Off again: onto the nearest free square beside the mount.
    const off = act(mounted.encounter, { type: 'dismount', actorId: me });
    expect(off.events).toEqual([{ type: 'dismount', combatantId: me, mountId: steedId, at: who(off.encounter, me).at }]);
    expect(who(off.encounter, me).riding).toBeUndefined();
    expect(who(off.encounter, me).turn.movement).toBe(0);
    expect(turnOptions(off.encounter, me).mounts).toBeUndefined();
    expect(combatView(off.encounter).combatants.find((c) => c.id === me)).not.toHaveProperty('riding');
    expect(code(() => act(off.encounter, { type: 'dismount', actorId: me }))).toBe('not-mounted');
    expect(code(() => up(off.encounter))).toBe('no-movement');
    // Not a creature of its own, not one that is too far, not one that is no larger.
    expect(code(() => act(enc, { type: 'mount', actorId: me, targetId: 'g1' }))).toBe('invalid-target');
    const far = field([on(characterCombatant(hero('aldric-rider', 5), content, 'near'), 2, 6), on(companionBodies(characterCombatant(hero('aldric-rider', 5), content, 'near'), content)[0]!, 6, 6), goblin('g1', 12, 2)]);
    expect(turnOptions(far, me).mounts).toBeUndefined();
    expect(code(() => up(far))).toBe('invalid-target');
    const owl = fightOf({ ...hero('tavi', 5), companions: [{ kind: 'familiar', form: 'owl' }] }).encounter;
    expect(turnOptions(owl, 'tavi').mounts).toBeUndefined();
  });

  it('goes where its mount goes: on the mount\'s movement, into a melee from the saddle, with the mount drawing the Opportunity Attacks', () => {
    const enc = riding([goblin('g1', 5, 5), goblin('g2', 11, 6)]);
    // Away from the goblin beside the steed: it strikes at the steed, and the rider rides on.
    const ridden = act(enc, { type: 'move', actorId: me, to: { x: 7, y: 9 } }, d20s([2]));
    expect(eventsOf(ridden.events, 'move').map((move) => move.combatantId)).toEqual([steedId, steedId]);
    expect(eventsOf(ridden.events, 'attack')).toMatchObject([{ attackerId: 'g1', targetId: steedId, opportunity: true }]);
    expect(who(ridden.encounter, me)).toMatchObject({ at: { x: 7, y: 9 }, riding: { on: steedId }, turn: { movement: 15 } });
    expect(steedOf(ridden.encounter)).toMatchObject({ at: { x: 7, y: 9 }, turn: { movement: 40 } });
    // A melee attack at a goblin 15 feet off: the steed carries its rider there.
    expect(turnOptions(ridden.encounter, me).attacks.find((attack) => attack.weapon === 'longsword')?.targets.map((target) => target.id)).toContain('g2');
    const struck = act(ridden.encounter, { type: 'attack', actorId: me, targetId: 'g2', weapon: 'longsword' }, d20s([15], 3));
    expect(eventsOf(struck.events, 'move')).toMatchObject([{ combatantId: steedId }]);
    expect(eventsOf(struck.events, 'attack')).toMatchObject([{ attackerId: me, targetId: 'g2', hit: true }]);
    expect(who(struck.encounter, me).at).toEqual(steedOf(struck.encounter).at);
    // With the mount's Disengage nobody strikes as it leaves.
    const careful = act(enc, { type: 'action', actorId: me, action: 'disengage', mount: true });
    expect(careful.events).toMatchObject([{ type: 'action', combatantId: steedId, action: 'disengage' }, { type: 'effect', targetId: steedId, effect: 'disengage' }]);
    expect(eventsOf(act(careful.encounter, { type: 'move', actorId: me, to: { x: 7, y: 9 } }).events, 'attack')).toEqual([]);
  });

  it('gives its mount\'s action to Dash, Disengage or Dodge, and the mount does nothing else of its own', () => {
    const enc = riding([goblin('g1', 5, 5)]);
    const dashed = act(enc, { type: 'action', actorId: me, action: 'dash', mount: true });
    expect(steedOf(dashed.encounter).turn).toMatchObject({ movement: 120, actions: 0 });
    expect(who(dashed.encounter, me).turn.actions).toBe(1);
    expect(turnOptions(dashed.encounter, me)).toMatchObject({ movement: 120, riding: { actions: [] } });
    expect(code(() => act(dashed.encounter, { type: 'action', actorId: me, action: 'dodge', mount: true }))).toBe('no-action');
    expect(code(() => act(enc, { type: 'action', actorId: me, action: 'hide', mount: true }))).toBe('invalid-option');
    expect(code(() => act(stable(), { type: 'action', actorId: me, action: 'dash', mount: true }))).toBe('not-mounted');
    // At its own place in the order the steed keeps its guard up: no step, no slam, though a goblin stands beside it.
    const own = autoTurn(passTo(enc, steedId).encounter, noDice);
    expect(own.events.filter((event) => event.type === 'action' || event.type === 'attack' || event.type === 'move')).toMatchObject([{ type: 'action', combatantId: steedId, action: 'dodge' }]);
    // One that Dashed has no action left for it.
    expect(autoTurn(passTo(dashed.encounter, steedId).encounter, noDice).events.filter((event) => event.type === 'action')).toEqual([]);
    // With the rider's next turn the mount has its movement and its action anew.
    const next = passTo(act(dashed.encounter, { type: 'move', actorId: me, to: { x: 10, y: 9 } }, d20s([2])).encounter, me, 2);
    expect(steedOf(next.encounter).turn).toMatchObject({ movement: 60, actions: 1, shared: true });
    expect(who(next.encounter, me).riding).toBeDefined();
  });

  it('has one turn of its mount a round, however often it gets on', () => {
    const enc = riding();
    const there = act(enc, { type: 'move', actorId: me, to: { x: 9, y: 6 } });
    expect(steedOf(there.encounter).turn.movement).toBe(30);
    const off = act(there.encounter, { type: 'dismount', actorId: me });
    // A Dash gives the rider the feet to get on once more; the steed has what it had.
    const again = up(act(off.encounter, { type: 'action', actorId: me, action: 'dash' }).encounter);
    expect(steedOf(again.encounter).turn).toMatchObject({ movement: 30, shared: true });
    // A steed that was not ridden has its own turn, and is not given a second one by a rider who gets on after it.
    const walked = stable([goblin('g1', 8, 6)]);
    const own = autoTurn(passTo(walked, steedId).encounter, d20s([2, 2, 2, 2]));
    expect(eventsOf(own.events, 'move')).toMatchObject([{ combatantId: steedId }]);
    const late = up(act(passTo(own.encounter, me).encounter, { type: 'move', actorId: me, toward: steedId }).encounter);
    expect(steedOf(late.encounter).turn).toMatchObject({ movement: 60, shared: true });
    // At its own place after that it has what its rider left it, not a turn anew.
    const spent = passTo(act(late.encounter, { type: 'move', actorId: me, to: { x: 9, y: 9 } }, d20s([2, 2])).encounter, steedId);
    expect(steedOf(spent.encounter).turn.movement).toBeLessThan(60);
  });

  it('is thrown when its mount is knocked Prone or moved against its will, unless a DC 10 Dexterity save holds', () => {
    const enc = riding();
    const prone = (id: string, d20: number): Step => after(enc, (ctx) => addCondition(ctx, ctx.enc.combatants[id]!, { id: 'prone', source: 'test' }), d20s([d20]));
    // The mount goes down and the rider with it: off, Prone, on a square beside it.
    const thrown = prone(steedId, 4);
    expect(seatSaves(thrown.events)).toMatchObject([{ combatantId: me, ability: 'dex', dc: 10, success: false }]);
    expect(eventsOf(thrown.events, 'dismount')).toMatchObject([{ combatantId: me, mountId: steedId, fell: true }]);
    expect(ids(who(thrown.encounter, me).conditions)).toContain('prone');
    expect(who(thrown.encounter, me).riding).toBeUndefined();
    expect(who(thrown.encounter, me).at).not.toEqual(steedOf(thrown.encounter).at);
    expect(combatView(thrown.encounter).combatants.find((c) => c.id === me)!.engaged).toContain(steedId);
    // The rider keeps its seat on a mount that lies Prone, and the mount gets up when its rider's next turn begins.
    const held = prone(steedId, 15);
    expect(seatSaves(held.events)).toMatchObject([{ success: true }]);
    expect(who(held.encounter, me).riding).toBeDefined();
    expect(ids(steedOf(held.encounter).conditions)).toContain('prone');
    const risen = passTo(held.encounter, me);
    expect(ids(steedOf(risen.encounter).conditions)).not.toContain('prone');
    expect(steedOf(risen.encounter).turn.movement).toBe(30);
    // What would knock the rider Prone: it keeps its seat and its feet, or falls.
    const kept = prone(me, 15);
    expect(who(kept.encounter, me).riding).toBeDefined();
    expect(ids(who(kept.encounter, me).conditions)).not.toContain('prone');
    const fell = prone(me, 4);
    expect(eventsOf(fell.events, 'dismount')).toMatchObject([{ combatantId: me }]);
    expect(ids(who(fell.encounter, me).conditions)).toContain('prone');
    expect(ids(steedOf(fell.encounter).conditions)).not.toContain('prone');
    // A push of the mount is a jolt of the same kind; the rider goes with a mount that holds it.
    const pushed = (d20: number): Step => after(enc, (ctx) => shove(ctx, ctx.enc.combatants[steedId]!, { x: 2.5, y: 7 }, 10), d20s([d20]));
    expect(steedOf(pushed(15).encounter).at).toEqual({ x: 5, y: 6 });
    expect(who(pushed(15).encounter, me)).toMatchObject({ at: { x: 5, y: 6 }, riding: { on: steedId } });
    expect(eventsOf(pushed(4).events, 'dismount')).toMatchObject([{ combatantId: me, fell: true }]);
    // A push of the rider takes it out of the saddle and leaves the mount where it is.
    const swept = after(enc, (ctx) => shove(ctx, ctx.enc.combatants[me]!, { x: 2.5, y: 7 }, 10));
    expect(who(swept.encounter, me).riding).toBeUndefined();
    expect(steedOf(swept.encounter).at).toEqual({ x: 3, y: 6 });
    expect(eventsOf(swept.events, 'dismount')).toMatchObject([{ combatantId: me, mountId: steedId }]);
  });

  it('stands on the ground when its mount dies or is gone, and falls from the saddle when it drops itself', () => {
    const enc = riding();
    const dead = after(enc, (ctx) => kill(ctx, ctx.enc.combatants[steedId]!), d20s([15]));
    expect(seatSaves(dead.events)).toMatchObject([{ success: true }]);
    expect(eventsOf(dead.events, 'dismount')).toEqual([{ type: 'dismount', combatantId: me, mountId: steedId, at: who(dead.encounter, me).at }]);
    expect(who(dead.encounter, me).riding).toBeUndefined();
    expect(ids(who(dead.encounter, me).conditions)).not.toContain('prone');
    expect(ids(who(after(enc, (ctx) => kill(ctx, ctx.enc.combatants[steedId]!), d20s([3])).encounter, me).conditions)).toContain('prone');
    // An ogre's club takes the rider to 0 Hit Points: Unconscious, it cannot hold on.
    const hurt = structuredClone(enc);
    hurt.combatants[me]!.hp = 1;
    hurt.combatants.o1 = on(monster('ogre', 'o1', 'far'), 5, 6);
    const down = after(hurt, (ctx) => addCondition(ctx, ctx.enc.combatants[me]!, { id: 'unconscious', source: 'dying' }) && addCondition(ctx, ctx.enc.combatants[me]!, { id: 'prone', source: 'dying' }));
    expect(seatSaves(down.events)).toMatchObject([{ success: false, automatic: true }]);
    expect(who(down.encounter, me).riding).toBeUndefined();
    // A steed that vanishes sets its rider down with no save at all.
    const gone = after(enc, (ctx) => dismiss(ctx, ctx.enc.combatants[steedId]!));
    expect(seatSaves(gone.events)).toEqual([]);
    expect(eventsOf(gone.events, 'dismount')).toMatchObject([{ combatantId: me, mountId: steedId }]);
    expect(who(gone.encounter, me).riding).toBeUndefined();
  });
});

describe('Wild Companion', () => {
  const yaren = hero('yaren', 3);
  const glade = (): Encounter => field([on(pc(yaren), 2, 6), goblin('g1', 10, 6)]);

  it('calls a familiar for a use of Wild Shape, there at once and gone after the Druid\'s next Long Rest', () => {
    const offer = turnOptions(glade(), 'yaren').features.find((feature) => feature.feature === 'wild-companion')!;
    expect(offer).toMatchObject({ cost: 'action', uses: 2, choices: ['owl', 'bat', 'cat', 'frog', 'hawk', 'lizard', 'octopus', 'rat', 'raven', 'spider', 'weasel'] });
    const called = act(glade(), use('yaren', 'wild-companion', { choice: 'hawk' }));
    expect(eventsOf(called.events, 'summon')).toEqual([{ type: 'summon', combatantId: 'yaren', creatureId: 'yaren-hawk' }]);
    expect(beside(called.encounter, 'yaren')).toMatchObject([{ id: 'yaren-hawk', creatureType: 'fey', attacks: [], companion: 'familiar', masterId: 'yaren' }]);
    expect(who(called.encounter, 'yaren')).toMatchObject({ resources: { 'wild-shape': 1 }, turn: { actions: 0 }, companions: [{ kind: 'familiar', form: 'hawk', untilRest: true }] });
    expect(called.encounter.order).toEqual(['yaren', 'yaren-hawk', 'g1']);
    // An owl when no form is named; a form it cannot take is refused.
    expect(beside(act(glade(), use('yaren', 'wild-companion')).encounter, 'yaren')[0]!.id).toBe('yaren-owl');
    expect(code(() => act(glade(), use('yaren', 'wild-companion', { choice: 'wolf' })))).toBe('invalid-choice');
    const druid = kept(yaren, called.encounter);
    expect(druid.companions).toEqual([{ kind: 'familiar', form: 'hawk', untilRest: true }]);
    expect(longRest(druid, content, noDice).character.companions).toBeUndefined();
    // Between fights it goes into the record, to be there when the next fight starts.
    const camp = applyCommand(freeEncounter([characterCombatant(yaren, content, 'here')]), use('yaren', 'wild-companion', { choice: 'cat' }), noDice);
    expect(beside(camp.encounter, 'yaren')).toEqual([]);
    expect(kept(yaren, camp.encounter).companions).toEqual([{ kind: 'familiar', form: 'cat', untilRest: true }]);
  });
});

describe('Animate Dead and Create Undead', () => {
  const tavi = knowing(hero('tavi', 9), 'animate-dead');
  const camp = (character: Character, limit?: number): Encounter => freeEncounter([characterCombatant(character, content, 'here')], limit);
  const raised = (character: Character, slotLevel: number, choice?: string, limit?: number): Character =>
    kept(character, applyCommand(camp(character, limit), cast(character.id, character.id === 'tavi' ? 'animate-dead' : 'create-undead', { slotLevel, ...(choice ? { choice } : {}) }), noDice).encounter);
  const undead = (form: string, nth: number, more: object = {}) => ({ kind: 'undead', form, nth, untilRest: true, ...more });

  it('takes a minute, so never a fight: a slot of level 3 raises one Skeleton or Zombie, and each level above two more', () => {
    expect(outsideCasts(camp(tavi), 'tavi').find((entry) => entry.spell === 'animate-dead')).toMatchObject({ slotLevels: [3, 4, 5], choices: ['skeleton', 'zombie'] });
    expect(turnOptions(fightOf(tavi).encounter, 'tavi').spells.map((spell) => spell.spell)).not.toContain('animate-dead');
    const one = raised(tavi, 3);
    expect(one.companions).toEqual([undead('skeleton', 1)]);
    expect(one.slotsUsed[2]).toBe(1);
    const more = raised(one, 4, 'zombie');
    expect(more.companions).toEqual([undead('skeleton', 1), undead('zombie', 2), undead('zombie', 3), undead('zombie', 4)]);
    expect(companionViews(more, content)).toMatchObject([{ name: 'Skeleton', hp: 13, hpMax: 13 }, { name: 'Zombie' }, { name: 'Zombie 2' }, { name: 'Zombie 3' }]);
    expect(code(() => raised(tavi, 3, 'ghoul'))).toBe('invalid-choice');
    // The table's limit on the creatures one character keeps: as many as there is room for, and none past it.
    expect(raised(one, 5, 'skeleton', 4).companions).toHaveLength(4);
    expect(code(() => raised(more, 3, 'skeleton', 4))).toBe('too-many');
    expect(raised(more, 3, 'skeleton').companions).toHaveLength(5);
  });

  it('brings its undead into the caster\'s fights as the monsters they are, each on the party\'s side and worth no XP', () => {
    const horde = raised(raised(tavi, 3), 4, 'zombie');
    const fight = fightOf(horde, 6);
    expect(beside(fight.encounter, 'tavi').map((c) => [c.id, c.name, c.creatureType, c.side, c.xp, c.companion, c.nth])).toEqual([
      ['tavi-skeleton', 'Skeleton', 'undead', 'party', 0, 'undead', 1],
      ['tavi-zombie', 'Zombie', 'undead', 'party', 0, 'undead', 2],
      ['tavi-zombie-2', 'Zombie 2', 'undead', 'party', 0, 'undead', 3],
      ['tavi-zombie-3', 'Zombie 3', 'undead', 'party', 0, 'undead', 4],
    ]);
    expect(fight.encounter.order).toEqual(['tavi', 'tavi-skeleton', 'tavi-zombie', 'tavi-zombie-2', 'tavi-zombie-3', 'g1']);
    // The server plays them: a Skeleton goes at the goblin with what its stat block gives it.
    const turn = autoTurn(passTo(fight.encounter, 'tavi-skeleton').encounter, d20s([15], 3));
    expect(eventsOf(turn.events, 'attack')[0]).toMatchObject({ attackerId: 'tavi-skeleton', targetId: 'g1' });
    // One that is destroyed is gone from the record, and only that one; the wounds of another are kept.
    const hurt = after(fight.encounter, (ctx) => {
      kill(ctx, ctx.enc.combatants['tavi-zombie-2']!);
      ctx.enc.combatants['tavi-zombie']!.hp = 5;
    });
    expect(kept(horde, hurt.encounter).companions).toEqual([undead('skeleton', 1), undead('zombie', 2, { hp: 5 }), undead('zombie', 4)]);
    // Raised after that, the next one takes a number nobody has.
    expect(raised(kept(horde, hurt.encounter), 3).companions?.map((entry) => entry.nth)).toEqual([1, 2, 4, 5]);
  });

  it('holds them until the caster\'s next Long Rest, and for a day more each time the spell is cast again to keep them', () => {
    const horde = raised(raised(tavi, 3), 4, 'zombie');
    expect(longRest(horde, content, noDice).character.companions).toBeUndefined();
    expect(outsideCasts(camp(horde), 'tavi').find((entry) => entry.spell === 'animate-dead')!.choices).toEqual(['skeleton', 'zombie', 'renew']);
    // A level 3 slot holds four; with five, one is left to the night.
    const five = raised(horde, 3, 'skeleton');
    const held = raised(five, 3, 'renew');
    expect(held.companions?.map((entry) => entry.renewed === true)).toEqual([true, true, true, true, false]);
    expect(held.slotsUsed[2]).toBe(five.slotsUsed[2]! + 1);
    const morning = longRest(held, content, noDice).character;
    expect(morning.companions).toEqual([undead('skeleton', 1), undead('zombie', 2), undead('zombie', 3), undead('zombie', 4)]);
    expect(longRest(morning, content, noDice).character.companions).toBeUndefined();
    // Cast again for the one that is left, and then there is nothing more to hold.
    const all = raised(held, 4, 'renew');
    expect(all.companions?.every((entry) => entry.renewed)).toBe(true);
    expect(code(() => raised(all, 4, 'renew'))).toBe('nothing-to-renew');
    // With no undead of the spell the choice is not there at all.
    expect(code(() => raised(tavi, 3, 'renew'))).toBe('invalid-choice');
    // A familiar is not one of them: it stays as it was.
    const owl = longRest({ ...horde, companions: [{ kind: 'familiar', form: 'owl' }, ...horde.companions!] }, content, noDice).character;
    expect(owl.companions).toEqual([{ kind: 'familiar', form: 'owl' }]);
  });

  it('Create Undead raises three Ghouls from a level 6 slot, and holds three', () => {
    const maren = knowing(hero('maren', 11), 'create-undead');
    expect(outsideCasts(camp(maren), 'maren').find((entry) => entry.spell === 'create-undead')).toMatchObject({ slotLevels: [6], choices: ['ghoul'] });
    const pack = raised(maren, 6);
    expect(pack.companions).toEqual([undead('ghoul', 1), undead('ghoul', 2), undead('ghoul', 3)]);
    expect(beside(fightOf(pack).encounter, 'maren').map((c) => c.name)).toEqual(['Ghoul', 'Ghoul 2', 'Ghoul 3']);
    expect(code(() => raised(maren, 6, 'mummy'))).toBe('invalid-choice');
    // The undead of the other spell are not its to hold.
    const mixed: Character = { ...pack, companions: [...pack.companions!, { kind: 'undead', form: 'skeleton', nth: 4, untilRest: true }] };
    const rested = longRest({ ...mixed, slotsUsed: mixed.slotsUsed.map(() => 0) }, content, noDice).character;
    expect(rested.companions).toBeUndefined();
    const again = longRest(raised({ ...mixed, slotsUsed: mixed.slotsUsed.map(() => 0) }, 6, 'renew'), content, noDice).character;
    expect(again.companions).toEqual([undead('ghoul', 1), undead('ghoul', 2), undead('ghoul', 3)]);
  });
});

describe('companions at the table', () => {
  function table() {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(4), store: new GameStore(save), seedParty: true, language: 'en' });
    const inner = game as unknown as { encounter: Encounter; put(character: Character): void };
    return { game, inner };
  }

  it('are cast into the record, shown on the sheet, told to the GM, brought into the fight and kept after it', () => {
    const { game, inner } = table();
    inner.put(knowing(game.character('tavi'), 'find-familiar'));
    const gp = game.character('tavi').gp;
    const report = game.command(cast('tavi', 'find-familiar', { free: true, choice: 'raven' }));
    expect(report.lines.join(' ')).toContain('Find Familiar');
    expect(game.character('tavi')).toMatchObject({ companions: [{ kind: 'familiar', form: 'raven' }], gp: gp - 10 });
    expect(game.views().find((view) => view.id === 'tavi')!.companions).toEqual([{ kind: 'familiar', form: 'raven', name: 'Raven', hp: 2, hpMax: 2 }]);
    expect(game.views().find((view) => view.id === 'lira')).not.toHaveProperty('companions');
    expect(buildSystemPrompt(game)).toContain('Companions: Raven (familiar).');
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
    const view = game.combatView()!;
    expect(view.combatants.find((c) => c.id === 'tavi-raven')).toMatchObject({ name: 'Raven', side: 'party', masterId: 'tavi' });
    expect(view.order.indexOf('tavi-raven')).toBe(view.order.indexOf('tavi') + 1);
    expect(game.speakerFor('tavi-raven')).toBe('tavi');
    // Hurt in the fight, it shows on the sheet at once, and stays so afterwards.
    inner.encounter = structuredClone(inner.encounter);
    inner.encounter.combatants['tavi-raven']!.hp = 1;
    expect(game.views().find((entry) => entry.id === 'tavi')!.companions).toMatchObject([{ hp: 1, hpMax: 2 }]);
    game.endCombat('party');
    expect(game.character('tavi').companions).toEqual([{ kind: 'familiar', form: 'raven', hp: 1 }]);
    game.longRest();
    expect(game.character('tavi').companions).toEqual([{ kind: 'familiar', form: 'raven' }]);
  });

  it('raises the dead into the record as far as the table lets one character keep creatures, and brings them to the fight', () => {
    const { game, inner } = table();
    inner.put(knowing(hero('tavi', 9), 'animate-dead'));
    game.changeSettings({ ...game.settingsView().current, controlledLimit: 4 });
    // A level 5 slot would raise five: four is what this table lets Tavi keep.
    const report = game.command(cast('tavi', 'animate-dead', { slotLevel: 5, choice: 'zombie' }));
    expect(report.lines.join(' ')).toContain('Animate Dead');
    expect(game.character('tavi').companions).toHaveLength(4);
    expect(code(() => game.command(cast('tavi', 'animate-dead', { slotLevel: 3 })))).toBe('too-many');
    expect(game.views().find((view) => view.id === 'tavi')!.companions).toMatchObject([{ kind: 'undead', name: 'Zombie' }, { name: 'Zombie 2' }, { name: 'Zombie 3' }, { name: 'Zombie 4' }]);
    expect(buildSystemPrompt(game)).toContain('Companions: Zombie (undead), Zombie 2 (undead), Zombie 3 (undead), Zombie 4 (undead).');
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
    expect(game.combatView()!.combatants.filter((c) => c.masterId === 'tavi').map((c) => c.id)).toEqual(['tavi-zombie', 'tavi-zombie-2', 'tavi-zombie-3', 'tavi-zombie-4']);
    game.endCombat('party');
    // They obey for a day from the minute the casting took: a Long Rest in it does not end that, the same hour of the next day does.
    game.longRest();
    expect(game.character('tavi').companions).toMatchObject(Array(4).fill({ kind: 'undead', endsAt: 32 * 60 }));
    game.passTime(16 * 60 - 2);
    expect(game.character('tavi').companions).toHaveLength(4);
    game.passTime(1);
    expect(game.character('tavi')).not.toHaveProperty('companions');
  });

  it('has a Beast Master\'s beast on the sheet, in the GM\'s notes and in every fight, with no spell cast for it', () => {
    const { game, inner } = table();
    inner.put({ ...hero('nira-beast', 5), id: 'tavi' });
    expect(game.views().find((view) => view.id === 'tavi')!.companions).toEqual([{ kind: 'primal', form: 'land', name: 'Beast of the Land', hp: 30, hpMax: 30 }]);
    expect(buildSystemPrompt(game)).toContain('Companions: Beast of the Land (primal).');
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    const view = game.combatView()!;
    expect(view.combatants.find((c) => c.masterId === 'tavi')).toMatchObject({ id: 'tavi-beast-of-the-land', name: 'Beast of the Land', side: 'party', ref: 'beast-of-the-land' });
    expect(view.order.indexOf('tavi-beast-of-the-land')).toBe(view.order.indexOf('tavi') + 1);
    game.endCombat('party');
    expect(game.character('tavi').companions).toEqual([{ kind: 'primal', form: 'land' }]);
  });
});
