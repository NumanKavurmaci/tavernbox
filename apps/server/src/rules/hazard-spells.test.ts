import { GUARDIAN_DAMAGE, distanceFeet, turnOptions, type CombatEvent, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, passTo, square, walkTo, who } from './board-helpers.ts';
import { act, cast, d20s, eventsOf, foe, hero, hit, knowing, monster, pc } from './helpers.ts';

/**
 * Stage 4, wave 2: spells that lay something harmful on the map or strike
 * across it. They share the lasting-area code (`Hazard`), so each test names
 * the one thing its spell adds to it.
 */

const captain = (id: string, x: number, y: number): Combatant => on(monster('hobgoblin-captain', id, x < 7 ? 'near' : 'far'), x, y);
const dealt = (events: readonly CombatEvent[]): string[] => eventsOf(events, 'damage').map((event) => `${event.targetId} ${event.source} ${event.parts.map((part) => `${part.dice} ${part.type}`).join(' + ')}`);
const saves = (events: readonly CombatEvent[]): string[] => eventsOf(events, 'save').map((event) => `${event.combatantId} ${event.ability} ${event.success ? 'saved' : 'failed'}`);
const conditions = (enc: Encounter, id: string): string[] => who(enc, id).conditions.map((state) => state.id);
const stepCost = (enc: Encounter, id: string, x: number, y: number): number | undefined => turnOptions(enc, id).steps?.find(([sx, sy]) => sx === x && sy === y)?.[2];

describe('Spike Growth', () => {
  /** Thorns around 9, 6; a captain west of them and one far to the north. */
  const thorns = (): Encounter => {
    const enc = field([on(pc(knowing(hero('yaren', 5), 'spike-growth')), 1, 6), captain('h1', 4, 6), captain('h2', 12, 0)]);
    return act(enc, cast('yaren', 'spike-growth', { slotLevel: 2, at: { x: 9.5, y: 6.5 } })).encounter;
  };

  it('is cast without a save and makes its ground Difficult Terrain', () => {
    const enc = thorns();
    expect(enc.hazards![0]).toMatchObject({ spell: 'spike-growth', dice: '2d4', type: 'piercing', who: 'all', perStep: true, rough: true });
    expect(who(enc, 'yaren').concentration).toBe('spike-growth');
    const his = passTo(enc, 'h1').encounter;
    // Open ground costs 5 feet a square, a square of thorns 10: the nearest one, and the next by way of open ground beside it.
    expect([stepCost(his, 'h1', 3, 6), stepCost(his, 'h1', 5, 6), stepCost(his, 'h1', 6, 6)]).toEqual([5, 10, 15]);
  });

  it('cuts for 2d4 at every square a creature walks or is pushed through, and not at the end of a turn', () => {
    const his = passTo(thorns(), 'h1');
    expect(dealt(his.events)).toEqual([]);
    const walked = act(his.encounter, walkTo('h1', 7, 6), d20s([], 2));
    expect(square(walked.encounter, 'h1')).toEqual({ x: 7, y: 6 });
    expect(dealt(walked.events)).toEqual(['h1 Spike Growth 2d4 piercing', 'h1 Spike Growth 2d4 piercing']);
    expect(saves(walked.events)).toEqual([]);
    // Standing still among them costs nothing.
    expect(dealt(passTo(walked.encounter, 'h1').events)).toEqual([]);
    // What flies passes over them.
    const winged = thorns();
    who(winged, 'h1').flies = true;
    expect(dealt(act(passTo(winged, 'h1').encounter, walkTo('h1', 7, 6)).events)).toEqual([]);
  });
});

describe('Black Tentacles', () => {
  const grasp = (d20: number[]) => {
    const enc = field([on(pc(knowing(hero('tavi', 7), 'black-tentacles')), 1, 6), captain('h1', 8, 6), captain('h2', 9, 6)]);
    return act(enc, cast('tavi', 'black-tentacles', { slotLevel: 4, at: { x: 8, y: 5 } }), d20s(d20, 3));
  };

  it('crushes and holds whoever fails the Strength save, and lets the others be', () => {
    const cast_ = grasp([2, 19]);
    expect(saves(cast_.events)).toEqual(['h1 str failed', 'h2 str saved']);
    expect(dealt(cast_.events)).toEqual(['h1 Black Tentacles 3d6 bludgeoning']);
    expect([conditions(cast_.encounter, 'h1'), conditions(cast_.encounter, 'h2')]).toEqual([['restrained'], []]);
    expect(cast_.encounter.hazards![0]).toMatchObject({ save: 'str', dice: '3d6', saveNegates: true, causes: 'restrained', grinds: true, rough: true });
  });

  it('goes on crushing the creature it holds at the end of each of its turns', () => {
    const held = grasp([2, 19]).encounter;
    // The end of the captain's turn: the escape and the tentacles each ask for a Strength save.
    const ended = act(passTo(held, 'h1', 2, 3).encounter, { type: 'end_turn', actorId: 'h1' }, d20s([2, 2], 3));
    expect(dealt(ended.events)).toEqual(['h1 Black Tentacles 3d6 bludgeoning']);
    expect(conditions(ended.encounter, 'h1')).toEqual(['restrained']);
    // The spell ends with its caster's Concentration, and so does the hold.
    who(ended.encounter, 'tavi').hp = 1;
    const broken = act(passTo(ended.encounter, 'h2').encounter, hit('h2', 'tavi', 'Longbow'), d20s([19, 2], 6));
    expect(broken.encounter.hazards ?? []).toEqual([]);
    expect(conditions(broken.encounter, 'h1')).toEqual([]);
  });
});

describe('Hunger of Hadar', () => {
  it('freezes whoever starts a turn in it, and burns with acid whoever ends one there and fails the save', () => {
    const enc = field([on(pc(knowing(hero('zehra', 5), 'hunger-of-hadar')), 1, 6), captain('h1', 9, 6)]);
    const cast_ = act(enc, cast('zehra', 'hunger-of-hadar', { slotLevel: 3, at: { x: 9.5, y: 6.5 } }));
    expect(dealt(cast_.events)).toEqual([]);
    expect(cast_.encounter.hazards![0]).toMatchObject({ dice: '2d6', type: 'acid', chill: { dice: '2d6', type: 'cold' }, rough: true });
    const starts = passTo(cast_.encounter, 'h1');
    expect(dealt(starts.events)).toEqual(['h1 Hunger of Hadar 2d6 cold']);
    expect(saves(starts.events)).toEqual([]);
    const ends = act(starts.encounter, { type: 'end_turn', actorId: 'h1' }, d20s([2], 3));
    expect(saves(ends.events)).toEqual(['h1 dex failed']);
    expect(dealt(ends.events)).toEqual(['h1 Hunger of Hadar 2d6 acid']);
    // A save at the end of the turn means no acid at all.
    expect(dealt(act(starts.encounter, { type: 'end_turn', actorId: 'h1' }, d20s([19], 3)).events)).toEqual([]);
  });
});

describe('Guardian of Faith', () => {
  const guarded = (): Encounter => {
    const enc = field([on(pc(knowing(hero('maren', 7), 'guardian-of-faith')), 3, 6), captain('h1', 6, 6), on(pc(hero('lira', 7)), 5, 5)]);
    return act(enc, cast('maren', 'guardian-of-faith', { slotLevel: 4, at: { x: 5.5, y: 6.5 } })).encounter;
  };

  it('burns the enemies that start a turn within 10 feet of it for 20, or 10 on a save, and no friend', () => {
    const enc = guarded();
    expect(who(enc, 'maren').concentration).toBeUndefined();
    expect(enc.hazards![0]).toMatchObject({ who: 'enemies', dice: '20', type: 'radiant', atStart: true, budget: GUARDIAN_DAMAGE });
    const failed = passTo(enc, 'h1', 2);
    expect(eventsOf(failed.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['h1', 20]]);
    expect(failed.encounter.hazards![0]!.budget).toBe(40);
    const saved = passTo(enc, 'h1', 19);
    expect(eventsOf(saved.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['h1', 10]]);
    // Lira stands in it the whole round and is never asked.
    expect(saves(passTo(failed.encounter, 'maren', 2).events).filter((line) => line.startsWith('lira'))).toEqual([]);
  });

  it('is gone once it has dealt 60 damage', () => {
    let enc = guarded();
    who(enc, 'h1').hp = who(enc, 'h1').hpMax = 200;
    for (let round = 0; round < 3; round++) enc = passTo(passTo(enc, 'h1', 2).encounter, 'maren', 2).encounter;
    expect(enc.hazards ?? []).toEqual([]);
    expect(who(enc, 'h1').hp).toBe(140);
  });
});

describe('Steel Wind Strike', () => {
  it('strikes up to five creatures within 30 feet with a melee spell attack each, and sets the caster down next to one', () => {
    const enc = field([on(pc(knowing(hero('tavi', 9), 'steel-wind-strike')), 3, 6), captain('h1', 7, 6), captain('h2', 8, 3), captain('h3', 6, 10)]);
    const struck = act(enc, cast('tavi', 'steel-wind-strike', { slotLevel: 5, targets: ['h1', 'h2', 'h3'] }), d20s([18, 2, 18], 5));
    expect(eventsOf(struck.events, 'attack').map((event) => [event.targetId, event.hit])).toEqual([['h1', true], ['h2', false], ['h3', true]]);
    expect(dealt(struck.events)).toEqual(['h1 Steel Wind Strike 6d10 force', 'h3 Steel Wind Strike 6d10 force']);
    // No walk up to anyone, no Opportunity Attack: the Wizard is simply there.
    expect(distanceFeet(struck.encounter, who(struck.encounter, 'tavi'), who(struck.encounter, 'h1'))).toBe(5);
    expect(eventsOf(struck.events, 'attack').every((event) => event.attackerId === 'tavi')).toBe(true);
  });
});

describe('Gust of Wind', () => {
  it('blows whoever fails the Strength save 15 feet down the line, at the casting and at the end of each turn in it', () => {
    const enc = field([on(pc(knowing(hero('yaren', 5), 'gust-of-wind')), 2, 6), captain('h1', 3, 6), captain('h2', 5, 6)]);
    const blown = act(enc, cast('yaren', 'gust-of-wind', { slotLevel: 2, toward: { x: 12, y: 6.5 } }), d20s([2, 19], 1));
    expect(saves(blown.events)).toEqual(['h1 str failed', 'h2 str saved']);
    // The first captain stops in front of the second.
    expect([square(blown.encounter, 'h1'), square(blown.encounter, 'h2')]).toEqual([{ x: 4, y: 6 }, { x: 5, y: 6 }]);
    expect(blown.encounter.hazards![0]).toMatchObject({ spell: 'gust-of-wind', causes: 'push', dice: '' });
    // The second ends its turn in the wind and is blown now.
    const later = act(passTo(blown.encounter, 'h2').encounter, { type: 'end_turn', actorId: 'h2' }, d20s([2], 1));
    expect(square(later.encounter, 'h2')).toEqual({ x: 8, y: 6 });
    expect(dealt(later.events)).toEqual([]);
  });
});

describe("Crusader's Mantle", () => {
  it('adds 1d4 Radiant to the weapon hits of the caster and of the allies within 30 feet of it', () => {
    const enc = field([on(pc(knowing(hero('aldric', 9), 'crusaders-mantle')), 3, 6), on(pc(hero('lira', 9)), 4, 5), captain('h1', 5, 5), on(foe(hero('korg', 9)), 5, 6), on(pc(hero('nira', 9)), 12, 12), captain('h2', 13, 12)]);
    const mantled = act(enc, cast('aldric', 'crusaders-mantle', { slotLevel: 3 })).encounter;
    expect(who(mantled, 'aldric').concentration).toBe('crusaders-mantle');
    const radiant = (events: readonly CombatEvent[]) => eventsOf(events, 'damage').flatMap((event) => event.parts.filter((part) => part.label === "Crusader's Mantle").map((part) => `${part.dice} ${part.type}`));
    const blade = (id: string) => who(mantled, id).weapons!.find((carried) => !carried.def.ranged)!.def.index;
    expect(radiant(act(passTo(mantled, 'lira').encounter, hit('lira', 'h1', blade('lira')), d20s([18], 2)).events)).toEqual(['1d4 radiant']);
    // The enemy next to the Paladin gets nothing from it, and neither does the Ranger 45 feet away.
    expect(radiant(act(passTo(mantled, 'korg').encounter, hit('korg', 'lira', blade('korg')), d20s([18], 2)).events)).toEqual([]);
    expect(radiant(act(passTo(mantled, 'nira').encounter, hit('nira', 'h2', blade('nira')), d20s([18], 2)).events)).toEqual([]);
  });
});

describe('Difficult Terrain of older spells', () => {
  it('slows whoever walks through a Web', () => {
    const enc = field([on(pc(knowing(hero('tavi', 5), 'web')), 1, 6), captain('h1', 4, 6)]);
    const webbed = act(enc, cast('tavi', 'web', { slotLevel: 2, at: { x: 8, y: 5 } }), d20s([19], 1)).encounter;
    const his = passTo(webbed, 'h1').encounter;
    expect([stepCost(his, 'h1', 5, 6), stepCost(his, 'h1', 6, 6), stepCost(his, 'h1', 7, 6), stepCost(his, 'h1', 8, 6)]).toEqual([5, 10, 15, 25]);
  });
});
