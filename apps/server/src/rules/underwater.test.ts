import { applyCombatant, seededRng, turnOptions, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { buildGmTools } from '../gm/tools.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { act, arena, cast, code, d20s, eventsOf, hero, hit, knowing, monster, pc, stand, turnOf } from './helpers.ts';

/**
 * A fight under water: weapons are impeded, Fire damage is halved, and
 * whoever cannot breathe there holds its breath and then suffocates.
 */

/** A fight on the sea bed. */
const sea = (combatants: Combatant[]): Encounter => arena(combatants, { underwater: true });
/** One whose breath lasts the least there is: half a minute, five turns. */
const short = (c: Combatant): Combatant => ({ ...c, abilities: { ...c.abilities, con: 8 } });
/** A round of the fight: back to the same creature's turn. */
const round = (enc: Encounter, id: string): Encounter => turnOf(act(enc, { type: 'end_turn', actorId: id }).encounter, id);
const targetOf = (enc: Encounter, weapon: string, id: string, actor = 'aldric') => turnOptions(enc, actor).attacks.find((attack) => attack.weapon === weapon)!.targets.find((target) => target.id === id);

describe('Underwater combat', () => {
  /** Aldric with a goblin next to him and another 45 feet off. */
  const duel = (make: typeof arena): Encounter => {
    const enc = make([pc(hero('aldric', 5)), monster('goblin-warrior', 'g1', 'near'), monster('goblin-warrior', 'g2', 'far')]);
    stand(enc, 'g1', 4, 6);
    return enc;
  };

  it('gives Disadvantage to a melee weapon that does not pierce, in the hand of one without a Swim Speed', () => {
    const enc = duel(sea);
    expect(targetOf(enc, 'longsword', 'g1')).toMatchObject({ mode: 'disadvantage', disadvantage: ['underwater'] });
    expect(targetOf(enc, 'spear', 'g1')).toEqual({ id: 'g1', how: 'melee', longRange: false });
    // On land the Longsword strikes as it always does.
    expect(targetOf(duel(arena), 'longsword', 'g1')).toEqual({ id: 'g1', how: 'melee', longRange: false });
    // The roll itself is made with two d20s, and the lower one counts.
    const blow = act(enc, hit('aldric', 'g1', 'longsword'), d20s([18, 3]));
    expect(eventsOf(blow.events, 'attack')[0]).toMatchObject({ hit: false, roll: { mode: 'disadvantage', natural: 3, disadvantage: ['underwater'] } });
    // Whoever swims is at home there.
    const swimmer = duel(sea);
    swimmer.combatants.aldric!.swims = true;
    expect(targetOf(swimmer, 'longsword', 'g1')).toEqual({ id: 'g1', how: 'melee', longRange: false });
  });

  it('slows every shot of a weapon, and lets none carry beyond its normal range', () => {
    /** Doran with a goblin 45 feet off: within the Shortbow's 80, beyond the Dagger's 20. */
    const shot = (make: typeof arena): Encounter => make([pc(hero('doran', 5)), monster('goblin-warrior', 'g2', 'far')]);
    const enc = shot(sea);
    expect(targetOf(enc, 'shortbow', 'g2', 'doran')).toMatchObject({ how: 'ranged', longRange: false, mode: 'disadvantage', disadvantage: ['underwater'] });
    expect(targetOf(enc, 'dagger', 'g2', 'doran')).toBeUndefined();
    expect(code(() => act(enc, hit('doran', 'g2', 'dagger', { thrown: true }), d20s([15])))).toBe('out-of-range');
    // On land the bow shoots straight, and the Dagger is thrown that far at long range.
    expect(targetOf(shot(arena), 'shortbow', 'g2', 'doran')).toEqual({ id: 'g2', how: 'ranged', longRange: false });
    expect(targetOf(shot(arena), 'dagger', 'g2', 'doran')).toMatchObject({ how: 'ranged', longRange: true, disadvantage: ['long range'] });
  });

  it('halves Fire damage', () => {
    const burn = (make: typeof arena): number => {
      const enc = make([pc(hero('tavi', 5)), monster('ogre', 'o1', 'far')]);
      return eventsOf(act(enc, cast('tavi', 'fireball', { slotLevel: 3, targets: ['o1'] }), d20s([1], 3)).events, 'damage')[0]!.amount;
    };
    expect(burn(arena)).toBe(24);
    expect(burn(sea)).toBe(12);
  });
});

describe('Suffocating', () => {
  const dive = (): Encounter => sea([short(pc(hero('doran', 5))), pc(knowing(hero('tavi', 5), 'water-breathing')), monster('skeleton', 's1', 'far'), monster('goblin-warrior', 'g1', 'far')]);
  const breath = (enc: Encounter, id: string): number | undefined => combatView(enc).combatants.find((c) => c.id === id)!.breath;

  it('counts the turns of held breath, and then gives a level of Exhaustion as each turn ends', () => {
    let enc = dive();
    // Constitution 8: half a minute. Tavi, with 14, holds his for three minutes.
    expect([breath(enc, 'doran'), breath(enc, 'tavi')]).toEqual([5, 30]);
    // What the players see is their own breath: a monster's is its own business, and a Skeleton has none to hold.
    expect([breath(enc, 'g1'), breath(enc, 's1')]).toEqual([undefined, undefined]);
    for (let turn = 0; turn < 5; turn += 1) enc = round(enc, 'doran');
    expect(breath(enc, 'doran')).toBe(0);
    expect(enc.combatants.doran!.exhaustion).toBeUndefined();
    const choking = act(enc, { type: 'end_turn', actorId: 'doran' });
    expect(eventsOf(choking.events, 'exhaustion')).toEqual([{ type: 'exhaustion', combatantId: 'doran', level: 1, from: 'suffocation' }]);
    enc = round(turnOf(choking.encounter, 'doran'), 'doran');
    expect(enc.combatants.doran!.exhaustion).toBe(2);
    // The Goblin has held its breath for seven turns of its ten; the Skeleton does not breathe.
    expect([enc.combatants.g1!.breath, enc.combatants.s1!.breath]).toEqual([7, undefined]);
    // Out of the water it breathes again: nothing of it is left after the fight.
    expect(applyCombatant(hero('doran', 5), enc.combatants.doran!).exhaustion).toBeUndefined();
  });

  it('ends with Water Breathing, which takes the Exhaustion of suffocating away again', () => {
    let enc = dive();
    for (let turn = 0; turn < 7; turn += 1) enc = round(enc, 'doran');
    expect(enc.combatants.doran!.exhaustion).toBe(2);
    const spell = act(turnOf(enc, 'tavi'), cast('tavi', 'water-breathing', { slotLevel: 3, targets: ['doran', 'tavi'] }));
    expect(eventsOf(spell.events, 'exhaustion')).toEqual([{ type: 'exhaustion', combatantId: 'doran', level: 0 }]);
    enc = round(turnOf(spell.encounter, 'doran'), 'doran');
    expect(enc.combatants.doran!.exhaustion).toBeUndefined();
    expect([breath(enc, 'doran'), breath(enc, 'tavi')]).toEqual([undefined, undefined]);
    // The spell lasts a day: it is on the character after the fight.
    expect(applyCombatant(hero('doran', 5), enc.combatants.doran!).longEffects).toEqual([{ id: 'water-breathing' }]);
  });

  it('ends with a Potion of Water Breathing as well', () => {
    const doran = hero('doran', 5);
    const enc = sea([short(pc({ ...doran, inventory: [...doran.inventory, { index: 'potion-of-water-breathing', count: 1 }] })), monster('goblin-warrior', 'g1', 'far')]);
    const drunk = act(enc, { type: 'item', actorId: 'doran', item: 'potion-of-water-breathing' });
    expect(breath(drunk.encounter, 'doran')).toBeUndefined();
    expect(drunk.encounter.combatants.doran!.effects.map((effect) => effect.id)).toContain('water-breathing');
  });

  it('is no matter on land', () => {
    let enc = arena([short(pc(hero('doran', 5))), monster('goblin-warrior', 'g1', 'far')]);
    for (let turn = 0; turn < 8; turn += 1) enc = round(enc, 'doran');
    expect(enc.combatants.doran!.exhaustion).toBeUndefined();
    expect(combatView(enc).underwater).toBeUndefined();
    expect(combatView(sea([pc(hero('doran', 5)), monster('goblin-warrior', 'g1', 'far')])).underwater).toBe(true);
  });
});

describe('a fight under water at the table', () => {
  it('begins with the word of the Game Master, and the screen and the brief say so', async () => {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(3), store: new GameStore(save), seedParty: true, language: 'en' });
    const start = buildGmTools(game).find((entry) => entry.name === 'start_combat')!;
    await start.handler({ monsters: [{ monster: 'goblin-warrior' }], underwater: true } as never, {} as never);
    const fight = game.combatView()!;
    expect(fight.underwater).toBe(true);
    // Everyone of the party holds its breath: none of the four has a Swim Speed.
    expect(fight.combatants.filter((c) => c.side === 'party').every((c) => c.breath !== undefined)).toBe(true);
    expect(game.combatBrief()).toMatch(/^Round 1\. Zones: .*\. The fight is under water\.\n/);
  });

  it("begins by itself where the scenario's map says the place is under water", () => {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(3), store: new GameStore(save), seedParty: true, language: 'en' });
    game.startScenario('only-way-is-down');
    game.startScenarioEncounter('ambardaki-kiskac');
    expect(game.combatView()!.underwater).toBe(true);
  });
});
