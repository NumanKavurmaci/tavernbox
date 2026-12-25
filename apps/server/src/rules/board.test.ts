import {
  RollExchange,
  RuleError,
  adjacent,
  applyCommand,
  autoTurn,
  closeCost,
  currentId,
  distanceFeet,
  fixedRng,
  startEncounter,
  turnOptions,
  walkable,
  within,
  type Board,
  type Cell,
  type CombatCommand,
  type CombatEvent,
  type Combatant,
  type Encounter,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { describeCombatEvents, seenEvents } from '../describe.ts';
import { ZONES, act, arena, d20s, eventsOf, foe, hero, hit, monster, noDice, pc, turnOf } from './helpers.ts';
import { field, ground, hill, kinds, moves, on, square, terrain, walkTo, wall, who } from './board-helpers.ts';

/** Lira as a level 8 Fighter with Sentinel, fighting for the other side. */
const sentinel = (x: number, y: number): Combatant => on(foe(hero('lira-polearm', 8), 'near'), x, y);

describe('where a fight on a board begins', () => {
  it('lines each side up along the middle of its zone, a 30-foot walk apart', () => {
    const enc = field([pc(hero('lira')), pc(hero('doran')), monster('ogre', 'o1', 'far'), monster('goblin-warrior', 'g1', 'far')]);
    expect(square(enc, 'lira')).toEqual({ x: 3, y: 6 });
    expect(square(enc, 'doran')).toEqual({ x: 3, y: 4 });
    // The ogre is Large: its space is two squares by two.
    expect(square(enc, 'o1')).toEqual({ x: 10, y: 5 });
    expect(who(enc, 'o1').zone).toBe('far');
    expect(distanceFeet(enc, who(enc, 'lira'), who(enc, 'o1'))).toBe(35);
    expect(closeCost(enc, who(enc, 'lira'), who(enc, 'o1'))).toBe(30);
  });

  it('sets two sides that share a zone 15 feet apart', () => {
    const enc = field([pc(hero('lira')), pc(hero('doran')), monster('goblin-warrior', 'g1', 'near'), monster('goblin-warrior', 'g2', 'near')]);
    expect(distanceFeet(enc, who(enc, 'lira'), who(enc, 'g1'))).toBe(15);
    expect(closeCost(enc, who(enc, 'lira'), who(enc, 'g1'))).toBe(10);
    expect(new Set(['lira', 'doran', 'g1', 'g2'].map((id) => `${square(enc, id).x},${square(enc, id).y}`)).size).toBe(4);
  });

  it('keeps the square a combatant comes with', () => {
    const enc = field([on(pc(hero('lira')), 12, 1), monster('goblin-warrior', 'g1', 'far')]);
    expect(square(enc, 'lira')).toEqual({ x: 12, y: 1 });
    // The zone follows the square.
    expect(who(enc, 'lira').zone).toBe('far');
  });
});

describe('distance on a board', () => {
  it('is the straight line between two creatures, 5 feet for neighbours, corners included', () => {
    const enc = field([on(pc(hero('lira')), 2, 2), on(pc(hero('doran')), 3, 3), on(monster('goblin-warrior', 'g1', 'near'), 2, 5), on(monster('goblin-warrior', 'g2', 'near'), 5, 6)]);
    const [lira, doran, g1, g2] = ['lira', 'doran', 'g1', 'g2'].map((id) => who(enc, id)) as [Combatant, Combatant, Combatant, Combatant];
    expect(distanceFeet(enc, lira, doran)).toBe(5);
    expect(adjacent(enc, lira, doran)).toBe(true);
    expect(distanceFeet(enc, lira, g1)).toBe(15);
    expect(adjacent(enc, lira, g1)).toBe(false);
    // Three squares across and four down: 25 feet, as a circle would have it.
    expect(distanceFeet(enc, lira, g2)).toBe(25);
    expect(within(enc, lira, g2, 25)).toBe(true);
    expect(within(enc, lira, g2, 20)).toBe(false);
  });

  it('measures from the edge of a Large creature', () => {
    const enc = field([on(pc(hero('lira')), 7, 7), on(monster('ogre', 'o1', 'far'), 8, 5)]);
    expect(distanceFeet(enc, who(enc, 'lira'), who(enc, 'o1'))).toBe(5);
    expect(adjacent(enc, who(enc, 'o1'), who(enc, 'lira'))).toBe(true);
  });
});

describe('walking on a board', () => {
  it('goes to a square, pays for the way and tells it square by square', () => {
    const enc = field([on(pc(hero('lira')), 2, 6), on(monster('goblin-warrior', 'g1', 'far'), 12, 1)]);
    const step = act(enc, walkTo('lira', 5, 6));
    expect(square(step.encounter, 'lira')).toEqual({ x: 5, y: 6 });
    expect(who(step.encounter, 'lira').turn.movement).toBe(15);
    expect(moves(step.events)).toEqual([{ type: 'move', combatantId: 'lira', from: 'near', to: 'near', how: 'walk', at: { x: 5, y: 6 }, path: [{ x: 3, y: 6 }, { x: 4, y: 6 }, { x: 5, y: 6 }] }]);
    // Across the border the zone changes with the square.
    const across = act(step.encounter, walkTo('lira', 8, 6));
    expect(who(across.encounter, 'lira').zone).toBe('far');
    expect(moves(across.events)[0]).toMatchObject({ from: 'near', to: 'far' });
    expect(who(across.encounter, 'lira').turn.movement).toBe(0);
  });

  it('offers the squares within this turn\'s movement', () => {
    const enc = field([on(pc(hero('lira')), 2, 6), on(pc(hero('doran')), 3, 6), on(monster('goblin-warrior', 'g1', 'near'), 2, 4)]);
    const options = turnOptions(enc, 'lira');
    const steps = options.steps!;
    expect(steps[0]![2]).toBe(5);
    expect(Math.max(...steps.map(([, , feet]) => feet))).toBe(30);
    const has = (x: number, y: number): boolean => steps.some(([sx, sy]) => sx === x && sy === y);
    expect(has(2, 5)).toBe(true);
    // Not where it stands, not on an ally and not on an enemy; past the ally it can go.
    expect(has(2, 6)).toBe(false);
    expect(has(3, 6)).toBe(false);
    expect(has(2, 4)).toBe(false);
    expect(has(4, 6)).toBe(true);
    expect(() => act(enc, walkTo('lira', 3, 6))).toThrow(RuleError);
    expect(() => act(enc, walkTo('lira', 13, 6))).toThrow(RuleError);
  });

  it('passes through an ally in a corridor and is stopped by an enemy there', () => {
    // One row of open ground between two walls, from the third column to the tenth.
    const rows = Array.from({ length: 13 }, (_, y) => (y === 6 ? '.'.repeat(14) : `..${'#'.repeat(8)}....`));
    const friend = field([on(pc(hero('lira')), 1, 6), on(pc(hero('doran')), 3, 6), on(monster('goblin-warrior', 'g1', 'far'), 13, 0)], ground(rows));
    const past = walkable(friend, who(friend, 'lira')).filter(([x, y]) => y === 6 && x > 1).map(([x]) => x);
    expect(past).toEqual([2, 4, 5, 6, 7]);
    const blocked = field([on(pc(hero('lira')), 1, 6), on(monster('goblin-warrior', 'g1', 'near'), 3, 6)], ground(rows));
    expect(walkable(blocked, who(blocked, 'lira')).filter(([x, y]) => y === 6 && x > 1).map(([x]) => x)).toEqual([2]);
  });

  it('keeps a Large creature off the squares its space would share with another', () => {
    const enc = field([on(monster('ogre', 'o1', 'far'), 8, 5), on(pc(hero('lira')), 5, 6)]);
    const steps = walkable(enc, who(enc, 'o1'));
    const has = (x: number, y: number): boolean => steps.some(([sx, sy]) => sx === x && sy === y);
    // With its top-left square on 4,5 or 5,6 the ogre would stand on Lira.
    expect(has(6, 5)).toBe(true);
    expect(has(4, 5)).toBe(false);
    expect(has(5, 6)).toBe(false);
    expect(has(4, 6)).toBe(false);
    const moved = act(enc, walkTo('o1', 6, 5));
    expect(adjacent(moved.encounter, who(moved.encounter, 'o1'), who(moved.encounter, 'lira'))).toBe(true);
    expect(who(moved.encounter, 'o1').zone).toBe('near');
  });

  it('drags a grappled creature along at double the cost', () => {
    const enc = structuredClone(field([on(pc(hero('lira')), 4, 6), on(monster('goblin-warrior', 'g1', 'near'), 5, 6)]));
    who(enc, 'g1').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'lira', escapeDc: 13 });
    const step = act(enc, walkTo('lira', 2, 6));
    expect(who(step.encounter, 'lira').turn.movement).toBe(10);
    expect(square(step.encounter, 'g1')).toEqual({ x: 3, y: 6 });
    expect(eventsOf(step.events, 'attack')).toEqual([]);
    expect(who(step.encounter, 'g1').conditions.some((state) => state.id === 'grappled')).toBe(true);
  });

});

describe('Opportunity Attacks on a board', () => {
  it('are drawn by leaving reach, not by moving around inside it', () => {
    const enc = field([on(pc(hero('lira', 5)), 5, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6)]);
    const around = act(enc, walkTo('lira', 5, 5));
    expect(eventsOf(around.events, 'attack')).toEqual([]);
    // Two diagonal steps: after the first Lira is still next to the goblin, the second takes her away.
    const away = act(enc, walkTo('lira', 7, 4), d20s([2]));
    expect(kinds(away.events).filter((kind) => kind === 'move' || kind === 'attack')).toEqual(['move', 'attack', 'move']);
    expect(moves(away.events).map((event) => event.path)).toEqual([[{ x: 6, y: 5 }], [{ x: 7, y: 4 }]]);
    expect(eventsOf(away.events, 'attack')[0]).toMatchObject({ attackerId: 'g1', targetId: 'lira', opportunity: true, hit: false });
    expect(square(away.encounter, 'lira')).toEqual({ x: 7, y: 4 });
    expect(who(away.encounter, 'g1').reactionUsed).toBe(true);
  });

  it('stop a creature in the square it was leaving when Sentinel hits', () => {
    const enc = field([on(pc(hero('doran', 5)), 5, 6), sentinel(6, 6)]);
    const step = act(enc, walkTo('doran', 2, 6), d20s([19], 3));
    expect(eventsOf(step.events, 'attack')[0]).toMatchObject({ attackerId: 'lira-polearm', attack: 'Glaive', opportunity: true, hit: true });
    // The glaive reaches 10 feet: the first step stays inside its reach, and the strike comes as Doran leaves the second square.
    expect(moves(step.events).map((event) => event.path)).toEqual([[{ x: 4, y: 6 }]]);
    expect(square(step.encounter, 'doran')).toEqual({ x: 4, y: 6 });
    expect(who(step.encounter, 'doran').turn.movement).toBe(25);
    // It cannot walk on this turn.
    expect(() => act(step.encounter, walkTo('doran', 4, 6))).toThrow(RuleError);
  });

  it('leave a creature that is stopped on an ally\'s square on the nearest free one', () => {
    // Doran's way west leads through Maren's square, still within the Sentinel's reach; the next step would leave it.
    const enc = field([on(pc(hero('doran', 5)), 5, 4), on(pc(hero('maren', 5)), 4, 4), sentinel(5, 5)]);
    const step = act(enc, walkTo('doran', 2, 4), d20s([19], 3));
    const doran = square(step.encounter, 'doran');
    expect(doran).not.toEqual({ x: 2, y: 4 });
    expect(doran).not.toEqual(square(step.encounter, 'maren'));
    expect(Math.max(Math.abs(doran.x - 4), Math.abs(doran.y - 4))).toBe(1);
    // The walk is told up to the square he ended on.
    expect(moves(step.events).at(-1)!.at).toEqual(doran);
    expect(kinds(step.events).indexOf('move')).toBeLessThan(kinds(step.events).indexOf('attack'));
  });
});

describe('the step up to a target', () => {
  it('is a walk to the nearest square within reach, paid from the movement', () => {
    const enc = field([on(pc(hero('lira', 5)), 2, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6), on(monster('goblin-warrior', 'g2', 'far'), 13, 6)]);
    const options = turnOptions(enc, 'lira');
    const sword = options.attacks.find((attack) => attack.weapon === 'greatsword')!;
    // The goblin 55 feet off is out of this turn's reach.
    expect(sword.targets.map((target) => target.id)).toEqual(['g1']);
    const step = act(enc, hit('lira', 'g1', 'greatsword'), d20s([15], 3));
    expect(kinds(step.events).slice(0, 3)).toEqual(['move', 'engage', 'attack']);
    expect(distanceFeet(step.encounter, who(step.encounter, 'lira'), who(step.encounter, 'g1'))).toBe(5);
    expect(who(step.encounter, 'lira').turn.movement).toBe(15);
    expect(() => act(enc, hit('lira', 'g2', 'greatsword'))).toThrow(RuleError);
  });

  it('tells which squares of a walk draw an Opportunity Attack, and from whom', () => {
    const enc = field([on(pc(hero('lira', 5)), 5, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6)]);
    const { risks = [] } = turnOptions(enc, 'lira', { risks: true });
    const riskAt = (x: number, y: number) => risks.find((risk) => risk[0] === x && risk[1] === y)?.[2];
    // Around the goblin she stays within its reach; three squares off she has left it.
    expect(riskAt(5, 5)).toBeUndefined();
    expect(riskAt(2, 6)).toEqual(['g1']);
    // A goblin whose Reaction is spent strikes nobody.
    const spent = structuredClone(enc);
    who(spent, 'g1').reactionUsed = true;
    expect(turnOptions(spent, 'lira', { risks: true }).risks).toBeUndefined();
    // Nobody but a screen asks.
    expect(turnOptions(enc, 'lira').risks).toBeUndefined();
  });

  it('costs no action when an Opportunity Attack cuts it short', () => {
    const enc = field([on(pc(hero('doran', 5)), 5, 4), sentinel(5, 5), on(monster('goblin-warrior', 'g1', 'near'), 1, 4)]);
    const before = who(enc, 'doran').turn;
    const step = act(enc, hit('doran', 'g1', 'dagger'), d20s([19], 3));
    // The Sentinel strikes as Doran leaves the 10 feet its glaive reaches, two squares into his walk, and he stays there with his action unspent.
    expect(eventsOf(step.events, 'attack').map((event) => event.attackerId)).toEqual(['lira-polearm']);
    expect(square(step.encounter, 'doran')).toEqual({ x: 3, y: 4 });
    expect(kinds(step.events).slice(0, 2)).toEqual(['move', 'attack']);
    expect(who(step.encounter, 'doran').turn.movement).toBe(20);
    expect(who(step.encounter, 'doran').turn.actions).toBe(before.actions);
    expect(who(step.encounter, 'doran').turn.attacksLeft).toBe(before.attacksLeft);
    expect(currentId(step.encounter)).toBe('doran');
  });

  it('takes the way that draws fewer Opportunity Attacks when two cost the same', () => {
    // The target is straight below; the squares next to it on the left are as near as the one above it, and only that one keeps Lira by the goblin at her side.
    const enc = field([on(pc(hero('lira', 5)), 5, 3), on(monster('goblin-warrior', 'g1', 'near'), 6, 4), on(monster('zombie', 'z1', 'near'), 5, 6)]);
    const step = act(enc, hit('lira', 'z1', 'greatsword'), d20s([15], 3));
    expect(eventsOf(step.events, 'attack').map((event) => event.attackerId)).toEqual(['lira']);
    expect(adjacent(step.encounter, who(step.encounter, 'lira'), who(step.encounter, 'g1'))).toBe(true);
  });
});

describe('reach on a board', () => {
  const glaive = (x: number, y: number): Combatant => on(pc(hero('lira-polearm', 8)), x, y);

  it('lets a Reach weapon strike from 10 feet, and a sword only after a step', () => {
    const enc = field([glaive(2, 6), on(monster('goblin-warrior', 'g1', 'near'), 4, 6)]);
    const attacks = turnOptions(enc, 'lira-polearm').attacks;
    expect(attacks.find((attack) => attack.weapon === 'glaive')).toMatchObject({ reach: 10, targets: [{ id: 'g1', how: 'melee' }] });
    expect(attacks.find((attack) => attack.weapon === 'greatsword')).toMatchObject({ reach: 5, targets: [{ id: 'g1', how: 'melee' }] });
    const far = act(enc, hit('lira-polearm', 'g1', 'glaive'), d20s([15], 3));
    expect(moves(far.events)).toEqual([]);
    expect(eventsOf(far.events, 'attack')[0]).toMatchObject({ attack: 'Glaive', kind: 'melee', hit: true });
    const near = act(enc, hit('lira-polearm', 'g1', 'greatsword'), d20s([15], 3));
    expect(moves(near.events).map((event) => event.path)).toEqual([[{ x: 3, y: 6 }]]);
  });

  it('ends the walk up to a target as soon as the weapon reaches it', () => {
    const enc = field([glaive(2, 6), on(monster('goblin-warrior', 'g1', 'far'), 7, 6)]);
    const step = act(enc, hit('lira-polearm', 'g1', 'glaive'), d20s([15], 3));
    expect(square(step.encounter, 'lira-polearm')).toEqual({ x: 5, y: 6 });
    expect(distanceFeet(step.encounter, who(step.encounter, 'lira-polearm'), who(step.encounter, 'g1'))).toBe(10);
    expect(who(step.encounter, 'lira-polearm').turn.movement).toBe(15);
  });

  it('gives a monster the reach of its limbs: it strikes from there, and leaving it draws its Opportunity Attack', () => {
    // The troll is Large and its Rend reaches 10 feet: Lira stands one square off its side.
    const trollFirst = field([on(monster('troll', 't1', 'near'), 6, 5), on(pc(hero('lira', 5)), 4, 6)]);
    const rend = act(trollFirst, hit('t1', 'lira', 'Rend'), d20s([15], 1));
    expect(moves(rend.events)).toEqual([]);
    expect(eventsOf(rend.events, 'attack')[0]).toMatchObject({ attackerId: 't1', kind: 'melee' });

    const enc = field([on(pc(hero('lira', 5)), 4, 6), on(monster('troll', 't1', 'near'), 6, 5)]);
    // Along its side, still 10 feet off: nothing. One square further away: the troll strikes first.
    expect(eventsOf(act(enc, walkTo('lira', 4, 5)).events, 'attack')).toEqual([]);
    const away = act(enc, walkTo('lira', 3, 6), d20s([2]));
    expect(eventsOf(away.events, 'attack')[0]).toMatchObject({ attackerId: 't1', attack: 'Rend', opportunity: true });
    // A goblin's scimitar does not reach that far.
    const short = field([on(pc(hero('lira', 5)), 4, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6)]);
    expect(eventsOf(act(short, walkTo('lira', 2, 6)).events, 'attack')).toEqual([]);
  });

  it('answers a creature that walks into a polearm\'s reach with a Reactive Strike', () => {
    const enc = field([on(pc(hero('doran', 5)), 1, 6), sentinel(6, 6)]);
    const step = act(enc, walkTo('doran', 4, 6), d20s([2]));
    // Doran comes within 10 feet on his last step; the strike follows once his move is done.
    expect(kinds(step.events).filter((kind) => kind === 'move' || kind === 'feature' || kind === 'attack')).toEqual(['move', 'feature', 'attack']);
    expect(eventsOf(step.events, 'feature')[0]).toMatchObject({ combatantId: 'lira-polearm', feature: 'reactive-strike' });
    expect(eventsOf(step.events, 'attack')[0]).toMatchObject({ attackerId: 'lira-polearm', attack: 'Glaive' });
    expect(square(step.encounter, 'doran')).toEqual({ x: 4, y: 6 });
  });

  it('counts height: a creature 10 feet up is out of a sword\'s reach and within a glaive\'s', () => {
    const enc = field([glaive(6, 6), on(monster('goblin-warrior', 'g1', 'far'), 7, 6)], hill());
    expect(distanceFeet(enc, who(enc, 'lira-polearm'), who(enc, 'g1'))).toBe(10);
    const attacks = turnOptions(enc, 'lira-polearm').attacks;
    expect(attacks.find((attack) => attack.weapon === 'glaive')!.targets.map((target) => target.id)).toEqual(['g1']);
    expect(attacks.find((attack) => attack.weapon === 'greatsword')!.targets).toEqual([]);
    expect(() => act(enc, hit('lira-polearm', 'g1', 'greatsword'))).toThrow(RuleError);
    expect(eventsOf(act(enc, hit('lira-polearm', 'g1', 'glaive'), d20s([15], 3)).events, 'attack')).toHaveLength(1);
  });
});

describe('cover on a board', () => {
  const bow = (enc: Encounter, face: number) => eventsOf(act(enc, hit('doran', 'g1', 'shortbow'), d20s([face], 1)).events, 'attack')[0]!;
  const target = (enc: Encounter, actorId: string, weapon: string) => turnOptions(enc, actorId).attacks.find((attack) => attack.weapon === weapon)!.targets.find((entry) => entry.id === 'g1');
  /** Doran with his bow, a goblin 20 feet to the east, and whatever else stands on the map. */
  const range = (board: Board, ...others: Combatant[]): Encounter => field([on(pc(hero('doran', 5)), 2, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6), ...others], board);

  it('gives Half Cover behind a crate: 2 more to beat', () => {
    // Doran adds 7: an 8 on the die is 15, the goblin's Armor Class.
    expect(bow(range(ground()), 8)).toMatchObject({ armorClass: 15, hit: true });
    expect(bow(range(ground()), 8)).not.toHaveProperty('cover');
    const crate = range(terrain([[4, 6, 'o']]));
    expect(target(crate, 'doran', 'shortbow')).toMatchObject({ how: 'ranged', cover: 'half' });
    expect(bow(crate, 8)).toMatchObject({ armorClass: 17, cover: 'half', hit: false });
    expect(bow(crate, 10)).toMatchObject({ armorClass: 17, cover: 'half', hit: true });
    // A crate the archer stands right behind is leaned over.
    expect(target(range(terrain([[3, 6, 'o']])), 'doran', 'shortbow')).not.toHaveProperty('cover');
  });

  it('gives Half Cover behind another creature, but not between two that stand next to each other', () => {
    const behind = range(ground(), on(pc(hero('lira', 5)), 4, 6));
    expect(target(behind, 'doran', 'shortbow')).toMatchObject({ cover: 'half' });
    expect(bow(behind, 8)).toMatchObject({ armorClass: 17, cover: 'half', hit: false });
    // Lira next to both of them: Doran's dagger finds the goblin beside him all the same.
    const scrum = field([on(pc(hero('doran', 5)), 5, 5), on(monster('goblin-warrior', 'g1', 'near'), 6, 6), on(pc(hero('lira', 5)), 5, 6), on(pc(hero('maren', 5)), 6, 5)]);
    expect(target(scrum, 'doran', 'dagger')).not.toHaveProperty('cover');
    expect(eventsOf(act(scrum, hit('doran', 'g1', 'dagger'), d20s([8], 1)).events, 'attack')[0]).toMatchObject({ armorClass: 15, hit: true });
  });

  it('gives Three-Quarters Cover at the corner of a wall: 5 more to beat', () => {
    const enc = field([on(pc(hero('doran', 5)), 2, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 5)], wall());
    expect(target(enc, 'doran', 'shortbow')).toMatchObject({ cover: 'three-quarters' });
    expect(bow(enc, 12)).toMatchObject({ armorClass: 20, cover: 'three-quarters', hit: false });
    expect(bow(enc, 13)).toMatchObject({ armorClass: 20, hit: true });
  });

  it('lets nothing be aimed at a creature behind Total Cover, from either side', () => {
    const enc = field([on(pc(hero('doran', 5)), 2, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 4), on(pc(hero('tavi', 5)), 2, 5)], wall());
    expect(target(enc, 'doran', 'shortbow')).toBeUndefined();
    expect(() => act(enc, hit('doran', 'g1', 'shortbow'), d20s([15], 1))).toThrow(/Total Cover/);
    // The goblin is 20 feet from Tavi: in range of every one of these, and out of sight.
    const tavi = turnOf(enc, 'tavi');
    const spells = turnOptions(tavi, 'tavi').spells;
    for (const spell of ['fire-bolt', 'magic-missile', 'burning-hands']) {
      expect(spells.find((entry) => entry.spell === spell)!.targets, spell).not.toContain('g1');
      expect(() => act(tavi, { type: 'cast', actorId: 'tavi', spell, targets: ['g1'] }), spell).toThrow(RuleError);
    }
    // The goblin sees as little of them.
    const goblin = turnOf(enc, 'g1');
    expect(turnOptions(goblin, 'g1').attacks.find((attack) => attack.weapon === 'Shortbow')!.targets.map((entry) => entry.id)).toEqual([]);
  });

  it('walks around the wall to strike in melee', () => {
    const enc = field([on(pc(hero('lira', 5)), 4, 4), on(monster('goblin-warrior', 'g1', 'near'), 6, 4)], wall());
    // 10 feet apart with the wall between them: the way round is longer.
    expect(closeCost(enc, who(enc, 'lira'), who(enc, 'g1'))).toBeGreaterThan(10);
    const step = act(enc, hit('lira', 'g1', 'greatsword'), d20s([15], 1));
    expect(eventsOf(step.events, 'attack')).toHaveLength(1);
    expect(adjacent(step.encounter, who(step.encounter, 'lira'), who(step.encounter, 'g1'))).toBe(true);
    expect(moves(step.events)[0]!.path!.some((cell) => cell.x === 5)).toBe(true);
  });

  it('is ignored by a Sharpshooter\'s bow, short of Total Cover', () => {
    const enc = field([on(pc(hero('nira-sharpshooter', 8)), 2, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 5)], wall());
    expect(target(enc, 'nira-sharpshooter', 'longbow')).not.toHaveProperty('cover');
    const shot = eventsOf(act(enc, hit('nira-sharpshooter', 'g1', 'longbow'), d20s([8], 1)).events, 'attack')[0]!;
    expect(shot).toMatchObject({ armorClass: 15, hit: true });
    expect(shot).not.toHaveProperty('cover');
    // A thrown dagger is a ranged attack with a weapon as well.
    expect(target(enc, 'nira-sharpshooter', 'dagger')).not.toHaveProperty('cover');
    const hidden = field([on(pc(hero('nira-sharpshooter', 8)), 2, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 4)], wall());
    expect(target(hidden, 'nira-sharpshooter', 'longbow')).toBeUndefined();
  });

  it('throws a weapon that can be thrown at whoever is out of its reach, and walks nowhere', () => {
    const far = field([on(pc(hero('nira-sharpshooter', 8)), 2, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6)], ground());
    expect(target(far, 'nira-sharpshooter', 'dagger')).toMatchObject({ how: 'ranged' });
    const near = field([on(pc(hero('nira-sharpshooter', 8)), 2, 6), on(monster('goblin-warrior', 'g1', 'near'), 3, 6)], ground());
    expect(target(near, 'nira-sharpshooter', 'dagger')).toMatchObject({ how: 'melee' });
  });

  it('adds to a Dexterity save against what starts from a creature', () => {
    const saved = (enc: Encounter, actorId: string, spell: string, face: number) =>
      eventsOf(act(turnOf(enc, actorId), { type: 'cast', actorId, spell, targets: ['g1'] }, d20s([face], 1)).events, 'save')[0]!;
    // Burning Hands from Tavi, 15 feet off; the goblin adds 2 to the save, and the crate in front of it 2 more.
    const casters = (board: Board): Encounter => field([on(pc(hero('doran', 5)), 2, 2), on(monster('goblin-warrior', 'g1', 'near'), 5, 6), on(pc(hero('tavi', 5)), 2, 6), on(pc(hero('maren', 5)), 2, 7)], board);
    const open = saved(casters(ground()), 'tavi', 'burning-hands', 11);
    expect(open).toMatchObject({ ability: 'dex', success: false });
    const crate = saved(casters(terrain([[4, 6, 'o']])), 'tavi', 'burning-hands', 11);
    expect(crate).toMatchObject({ ability: 'dex', dc: open.dc, success: true });
    expect(crate.roll!.extra).toContainEqual({ label: 'Half Cover', value: 2 });
    expect(crate.roll!.total).toBe(open.roll!.total + 2);
    // Sacred Flame comes down on its target: the crate does not help.
    const flame = saved(casters(terrain([[4, 6, 'o'], [4, 7, 'o']])), 'maren', 'sacred-flame', 11);
    expect(flame.roll!.extra).toEqual([]);
  });

  it('is named in the log', () => {
    const enc = range(terrain([[4, 6, 'o']]));
    const shot = act(enc, hit('doran', 'g1', 'shortbow'), d20s([10], 1));
    expect(describeCombatEvents(shot.events, shot.encounter, 'en')[0]).toMatch(/^Doran attacks Goblin Warrior with Shortbow: d20 10 \+ 7 = 17, Half Cover, hit\.$/);
    expect(describeCombatEvents(shot.events, shot.encounter, 'tr')[0]).toMatch(/Yarım Siper, isabet\.$/);
  });
});

describe('high ground on a board', () => {
  it('gives a ranged attack Advantage from 10 feet above and Disadvantage from below', () => {
    const enc = field([on(pc(hero('doran', 5)), 9, 6), on(monster('goblin-warrior', 'g1', 'near'), 3, 6), on(pc(hero('tavi', 5)), 9, 5)], hill());
    const aim = turnOptions(enc, 'doran').attacks.find((attack) => attack.weapon === 'shortbow')!.targets[0]!;
    expect(aim).toMatchObject({ id: 'g1', mode: 'advantage', advantage: ['high ground'] });
    expect(aim).not.toHaveProperty('disadvantage');
    const down = eventsOf(act(enc, hit('doran', 'g1', 'shortbow'), d20s([4, 15], 1)).events, 'attack')[0]!;
    expect(down.roll).toMatchObject({ mode: 'advantage', natural: 15, advantage: ['high ground'] });
    // A spell attack gains as much.
    const bolt = eventsOf(act(turnOf(enc, 'tavi'), { type: 'cast', actorId: 'tavi', spell: 'fire-bolt', targets: ['g1'] }, d20s([4, 15], 1)).events, 'attack')[0]!;
    expect(bolt.roll).toMatchObject({ mode: 'advantage', advantage: ['high ground'] });
    // The goblin shoots back uphill.
    const goblin = turnOf(enc, 'g1');
    expect(turnOptions(goblin, 'g1').attacks.find((attack) => attack.weapon === 'Shortbow')!.targets.find((entry) => entry.id === 'doran')).toMatchObject({ mode: 'disadvantage', disadvantage: ['low ground'] });
    const up = eventsOf(act(goblin, hit('g1', 'doran', 'Shortbow'), d20s([15, 4], 1)).events, 'attack')[0]!;
    expect(up.roll).toMatchObject({ mode: 'disadvantage', natural: 4, disadvantage: ['low ground'] });
  });

  it('is left out at a table that plays without it', () => {
    const enc: Encounter = { ...field([on(pc(hero('doran', 5)), 9, 6), on(monster('goblin-warrior', 'g1', 'near'), 3, 6)], hill()), levelGround: true };
    expect(turnOptions(enc, 'doran').attacks.find((attack) => attack.weapon === 'shortbow')!.targets[0]).not.toHaveProperty('mode');
    expect(eventsOf(act(enc, hit('doran', 'g1', 'shortbow'), d20s([4, 15], 1)).events, 'attack')[0]!.roll).toMatchObject({ mode: 'normal', natural: 4 });
    const goblin = turnOf(enc, 'g1');
    expect(turnOptions(goblin, 'g1').attacks.find((attack) => attack.weapon === 'Shortbow')!.targets.find((entry) => entry.id === 'doran')).not.toHaveProperty('mode');
  });

  it('does nothing for a melee attack or on level ground', () => {
    const level = field([on(pc(hero('doran', 5)), 2, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6)]);
    expect(turnOptions(level, 'doran').attacks.find((attack) => attack.weapon === 'shortbow')!.targets[0]).not.toHaveProperty('mode');
    const reach = field([on(pc(hero('lira-polearm', 8)), 7, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6)], hill());
    const glaive = eventsOf(act(reach, hit('lira-polearm', 'g1', 'glaive'), d20s([15], 3)).events, 'attack')[0]!;
    expect(glaive.roll.mode).toBe('normal');
  });
});

describe('lasting areas on a board', () => {
  const guardians = (c: Combatant): Combatant => ({ ...c, effects: [...c.effects, { id: 'spirit-guardians', sourceId: c.id, value: 3 }] });

  it('waits for the player whose character walks into an emanation, and goes on from there', () => {
    const enc = field([on(pc(hero('lira', 5)), 3, 6), on(guardians(foe(hero('maren', 5), 'far')), 9, 6)]);
    const exchange = new RollExchange();
    const dice = d20s([4], 2);
    const run = () => exchange.run(dice, () => true, (rng, decisions) => applyCommand(enc, walkTo('lira', 6, 6), rng, decisions));
    const asked = run();
    expect(asked).toMatchObject({ done: false, request: { kind: 'save', characterId: 'lira', ability: 'wis' } });
    exchange.answer(true);
    const done = run();
    if (!done.done) throw new Error('The walk is still waiting');
    // Lira got to her square; the walk is told before the save she made at its end.
    expect(square(done.value.encounter, 'lira')).toEqual({ x: 6, y: 6 });
    expect(kinds(done.value.events).filter((kind) => kind === 'move' || kind === 'save' || kind === 'damage')).toEqual(['move', 'save', 'damage']);
    // Deeper into it on the same turn: once a turn is enough.
    const deeper = act(done.value.encounter, walkTo('lira', 7, 6), d20s([4], 2));
    expect(eventsOf(deeper.events, 'save')).toEqual([]);
  });

  it('carries a caster\'s emanation onto the enemies it comes near, once a turn each', () => {
    const enc = field([on(guardians(pc(hero('maren', 5))), 3, 6), on(monster('goblin-warrior', 'g1', 'far'), 9, 6), on(monster('goblin-warrior', 'g2', 'far'), 9, 3)]);
    const first = act(enc, walkTo('maren', 6, 6), d20s([3], 2));
    expect(eventsOf(first.events, 'save').map((event) => event.combatantId)).toEqual(['g1']);
    const second = act(first.encounter, walkTo('maren', 7, 5), d20s([3], 2));
    expect(eventsOf(second.events, 'save').map((event) => event.combatantId)).toEqual(['g2']);
  });
});

describe('an enemy\'s turn on a board', () => {
  it('walks up to its target and strikes when it can get there', () => {
    const enc = field([on(monster('zombie', 'z1', 'far'), 7, 6), on(pc(hero('lira', 5)), 3, 6)]);
    const turn = autoTurn(enc, d20s([2], 1));
    expect(kinds(turn.events).filter((kind) => kind === 'move' || kind === 'engage' || kind === 'attack')).toEqual(['move', 'engage', 'attack']);
    expect(square(turn.encounter, 'z1')).toEqual({ x: 4, y: 6 });
    expect(currentId(turn.encounter)).toBe('lira');
  });

  it('closes the distance with its movement and a Dash when the target is too far', () => {
    const enc = field([on(monster('zombie', 'z1', 'far'), 12, 6), on(pc(hero('lira', 5)), 3, 6)]);
    const turn = autoTurn(enc, noDice);
    // 20 feet of Speed, and 20 more for the Dash: eight squares.
    expect(square(turn.encounter, 'z1')).toEqual({ x: 4, y: 6 });
    expect(eventsOf(turn.events, 'attack')).toEqual([]);
  });
});

describe('what the table sees of a fight on a board', () => {
  it('gets the map, every square, sizes, distances and Initiative', () => {
    const enc = field([on(pc(hero('lira', 5)), 2, 6), on(monster('ogre', 'o1', 'far'), 8, 5)]);
    const view = combatView(enc);
    expect(view.board).toEqual(enc.board);
    expect(view.combatants.map(({ id, at, size, feet, initiative }) => ({ id, at, size, feet, initiative }))).toEqual([
      { id: 'lira', at: { x: 2, y: 6 }, size: 'medium', feet: 0, initiative: enc.initiative.lira },
      { id: 'o1', at: { x: 8, y: 5 }, size: 'large', feet: 30, initiative: enc.initiative.o1 },
    ]);
    expect(view.options!.steps!.length).toBeGreaterThan(0);
    // The ogre's numbers are not among what is sent.
    expect(view.combatants[1]).not.toHaveProperty('hp');
  });

  it('keeps an enemy\'s Armor Class, Hit Points and bonus out of the log', () => {
    const enc = field([on(pc(hero('lira', 5)), 5, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6)]);
    const strike = act(enc, hit('lira', 'g1', 'greatsword'), d20s([15], 3));
    const seen = seenEvents(strike.events, strike.encounter);
    expect(seen.find((event) => event.type === 'attack')).not.toHaveProperty('armorClass');
    expect(seen.find((event) => event.type === 'attack')).toHaveProperty('roll');
    expect(seen.find((event) => event.type === 'damage')).not.toHaveProperty('hp');
    expect(seen.find((event) => event.type === 'damage')).not.toHaveProperty('hpMax');
    expect(describeCombatEvents(strike.events, strike.encounter, 'en')[0]).toMatch(/^Lira attacks Goblin Warrior with Greatsword: d20 15 \+ \d+ = \d+, hit\.$/);

    // The goblin's Opportunity Attack as Lira walks off: its die, her Armor Class, and no bonus.
    const away = act(enc, walkTo('lira', 3, 6), d20s([12], 1));
    const bite = seenEvents(away.events, away.encounter).find((event) => event.type === 'attack')!;
    expect(bite).not.toHaveProperty('roll');
    expect(bite).toHaveProperty('armorClass');
    expect(describeCombatEvents(away.events, away.encounter, 'en')).toContainEqual(expect.stringMatching(/^Opportunity Attack: Goblin Warrior attacks Lira with \w+: d20 12 \+ hidden bonus, AC \d+, (hit|miss)\.$/));
    // A walk inside one zone is one short line.
    expect(describeCombatEvents(away.events, away.encounter, 'en').at(-1)).toBe('Lira moves.');
  });
});

describe('Jump', () => {
  /** A chasm (or anything else that is a gap) from north to south, so many squares wide, its western edge at x = 5. */
  const rift = (squares: number, letter = 'v'): Board => ground(ground().ground.map((row) => `${row.slice(0, 5)}${letter.repeat(squares)}${row.slice(5 + squares)}`));
  const cost = (enc: Encounter, id: string, x: number, y: number): number | undefined => turnOptions(enc, id).steps!.find(([sx, sy]) => sx === x && sy === y)?.[2];
  const across = (enc: Encounter, id: string, squares: number): boolean => turnOptions(enc, id).steps!.some(([x]) => x >= 5 + squares);
  const ogre = () => on(monster('ogre', 'o', 'far'), 12, 10);

  it('clears a gap as wide as the Strength score after a ten-foot run, each foot in the air a foot of movement', () => {
    // Lira at level 5: Strength 19, Speed 30. Two squares of run-up, then 15 feet of chasm and the square beyond.
    const lira = () => on(pc(hero('lira', 5)), 2, 4);
    const enc = field([lira(), ogre()], rift(3));
    expect(who(enc, 'lira').abilities.str).toBe(19);
    expect([cost(enc, 'lira', 4, 4), cost(enc, 'lira', 8, 4)]).toEqual([10, 30]);
    const leapt = act(enc, walkTo('lira', 8, 4));
    expect(who(leapt.encounter, 'lira')).toMatchObject({ at: { x: 8, y: 4 }, turn: { movement: 0 } });
    expect(moves(leapt.events)[0]!.path).toEqual([{ x: 3, y: 4 }, { x: 4, y: 4 }, { x: 8, y: 4 }]);
    // Deep water is leapt like a chasm; 20 feet are more than she clears.
    expect(across(field([lira(), ogre()], rift(3, 'w')), 'lira', 3)).toBe(true);
    expect(across(field([lira(), ogre()], rift(4)), 'lira', 4)).toBe(false);
    // What she walked earlier this turn is run-up too.
    const edge = act(enc, walkTo('lira', 4, 4)).encounter;
    expect(cost(edge, 'lira', 8, 4)).toBe(20);
  });

  it('clears half as much from a standstill', () => {
    const lira = () => on(pc(hero('lira', 5)), 4, 4);
    // 9 feet: one square of chasm, not two.
    expect(cost(field([lira(), ogre()], rift(1)), 'lira', 6, 4)).toBe(10);
    const wide = field([lira(), ogre()], rift(2));
    // No leap straight over from where she stands, which would cost 15 feet. Two squares along the edge are a
    // run-up: 10 feet of it, 10 in the air, 5 to come down.
    expect(cost(wide, 'lira', 7, 6)).toBe(25);
    expect(cost(wide, 'lira', 7, 4)).toBe(30);
  });

  it('needs free ground at the same height on the far side, and feet that are not crawling', () => {
    const lira = () => on(pc(hero('lira', 5)), 2, 4);
    // The far bank lies 10 feet higher: nobody leaps up there.
    const heights = ground().ground.map((row) => [...row].map((_, x) => (x >= 7 ? '2' : '0')).join(''));
    expect(across(field([lira(), ogre()], { ...rift(2), height5: heights }), 'lira', 2)).toBe(false);
    // A wall of crates on the far bank leaves nowhere to come down.
    const crates = rift(2);
    expect(across(field([lira(), ogre()], { ...crates, ground: crates.ground.map((row) => `${row.slice(0, 7)}o${row.slice(8)}`) }), 'lira', 2)).toBe(false);
    const prone = { ...lira(), conditions: [{ id: 'prone' as const, source: 'a shove' }] };
    expect(across(field([prone, ogre()], rift(1)), 'lira', 1)).toBe(false);
  });

  it('carries 30 feet with the Jump spell, with a run-up or without', () => {
    // Nira at level 5 stands at the edge of 25 feet of chasm: far more than her Strength clears.
    const enc = field([on(pc(hero('nira', 5)), 4, 4), ogre()], rift(5));
    expect(across(enc, 'nira', 5)).toBe(false);
    const sprung = act(enc, { type: 'cast', actorId: 'nira', spell: 'jump', targets: ['nira'] }).encounter;
    expect(who(sprung, 'nira').effects).toContainEqual(expect.objectContaining({ id: 'jump', until: { at: 'start', of: 'nira', turns: 10 } }));
    expect(who(sprung, 'nira').concentration).toBeUndefined();
    expect(across(sprung, 'nira', 5)).toBe(true);
    // 25 feet in the air and 5 to come down: each foot a foot of movement.
    expect(cost(sprung, 'nira', 10, 4)).toBe(30);
    expect(across(field([{ ...on(pc(hero('nira', 5)), 4, 4), effects: [{ id: 'jump' as const }] }, ogre()], rift(7)), 'nira', 7)).toBe(false);
  });

  it('is measured with Dexterity by a Thief, doubled by Step of the Wind, and used by monsters too', () => {
    // Suna at level 2: Strength 10, so 10 feet of gap after a run. Step of the Wind makes it 20.
    const suna = field([on(pc(hero('suna', 2)), 2, 4), ogre()], rift(3));
    expect(across(suna, 'suna', 3)).toBe(false);
    expect(across(act(suna, { type: 'feature', actorId: 'suna', feature: 'step-of-the-wind' }).encounter, 'suna', 3)).toBe(true);
    // An Ogre (Strength 19, two squares wide) comes over a 15-foot chasm to get at her.
    const hunted = field([on(monster('ogre', 'o', 'far'), 10, 4), on(pc(hero('lira', 5)), 2, 4)], rift(3));
    const charge = autoTurn(hunted, d20s([15], 6));
    expect(who(charge.encounter, 'o').at).toEqual({ x: 3, y: 4 });
    expect(eventsOf(charge.events, 'attack')).toHaveLength(1);
  });
});
