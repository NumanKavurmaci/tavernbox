import { canLand, currentId, landings, turnOptions, type Board, type CombatCommand, type CombatEvent, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { describeCombatEvents } from '../describe.ts';
import { field, ground, hill, moves, on, square, terrain, who } from './board-helpers.ts';
import { act, cast, code, custom, d20s, eventsOf, foe, hero, hit, monster, pc, use } from './helpers.ts';

/**
 * Being moved on a battle map without walking: pushed and pulled in a
 * straight line, falling off an edge, teleporting to a square, and what that
 * does to a grapple and to the areas a creature is moved into.
 */

const captain = (id: string, x: number, y: number): Combatant => on(monster('hobgoblin-captain', id, x < 7 ? 'near' : 'far'), x, y);
const push = (actorId: string, targetId: string): CombatCommand => hit(actorId, targetId, 'greatsword', { mastery: 'push' });
const conditions = (enc: Encounter, id: string): string[] => who(enc, id).conditions.map((state) => state.id);
const falls = (events: readonly CombatEvent[]): number[] => eventsOf(events, 'fall').map((event) => event.feet);
const hurtBy = (events: readonly CombatEvent[]): Array<[string, string]> => eventsOf(events, 'damage').map((event) => [event.targetId, event.source]);
/** The ground rises to the east of x = 7 by so many steps of 5 feet. */
const terrace = (steps: number): Board => ground(undefined, ground().ground.map((row) => [...row].map((_, x) => (x >= 7 ? String(steps) : '0')).join('')));
/** Ends turns until it is this combatant's: every d20 an 18, every other die a 1. */
function passTo(encounter: Encounter, id: string): Encounter {
  let enc = encounter;
  while (currentId(enc) !== id) enc = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(Array.from({ length: 8 }, () => 18), 1)).encounter;
  return enc;
}

describe('a push on a board', () => {
  it('moves the creature 10 feet straight away with the Push mastery, and says so', () => {
    const pushed = act(field([on(pc(hero('lira', 9)), 3, 6), captain('h1', 4, 6)]), push('lira', 'h1'), d20s([15], 1));
    expect(moves(pushed.events)).toEqual([{ type: 'move', combatantId: 'h1', from: 'near', to: 'near', how: 'push', at: { x: 6, y: 6 }, path: [{ x: 5, y: 6 }, { x: 6, y: 6 }] }]);
    expect(eventsOf(pushed.events, 'withdraw')).toEqual([]);
    expect(describeCombatEvents(pushed.events, pushed.encounter, 'en').some((line) => line.endsWith('is pushed 10 feet.'))).toBe(true);
    // From the corner it goes off along the diagonal.
    const aslant = act(field([on(pc(hero('lira', 9)), 3, 5), captain('h1', 4, 6)]), push('lira', 'h1'), d20s([15], 1));
    expect(square(aslant.encounter, 'h1')).toEqual({ x: 6, y: 8 });
  });

  it('stops in front of a wall and of another creature', () => {
    const walled = act(field([on(pc(hero('lira', 9)), 3, 6), captain('h1', 4, 6)], terrain([[6, 6, '#']])), push('lira', 'h1'), d20s([15], 1));
    expect(square(walled.encounter, 'h1')).toEqual({ x: 5, y: 6 });
    const crowded = act(field([on(pc(hero('lira', 9)), 3, 6), captain('h1', 4, 6), captain('h2', 5, 6)]), push('lira', 'h1'), d20s([15], 1));
    expect(square(crowded.encounter, 'h1')).toEqual({ x: 4, y: 6 });
    expect(moves(crowded.events)).toEqual([]);
  });

  it('moves a creature 5 feet with a shove, and one that is thrown back by Thunderwave 10 feet from the caster', () => {
    const shoved = act(field([on(pc(hero('lira', 9)), 3, 6), captain('h1', 4, 6)]), hit('lira', 'h1', 'unarmed', { unarmed: 'shove-push' }), d20s([2], 1));
    expect(square(shoved.encounter, 'h1')).toEqual({ x: 5, y: 6 });
    // The one in front of the Druid flies east, the one off her corner north-east; the one who saves stays.
    const enc = field([on(pc(hero('yaren', 5)), 5, 6), captain('h1', 6, 6), captain('h2', 6, 5), captain('h3', 6, 7)]);
    const wave = act(enc, cast('yaren', 'thunderwave', { slotLevel: 1, toward: { x: 9, y: 6.5 } }), d20s([2, 2, 19], 1));
    expect(eventsOf(wave.events, 'spell')[0]!.targets).toEqual(['h1', 'h2', 'h3']);
    expect(['h1', 'h2', 'h3'].map((id) => square(wave.encounter, id))).toEqual([{ x: 8, y: 6 }, { x: 8, y: 3 }, { x: 6, y: 7 }]);
  });

  it('pulls a creature toward whoever pulls it, and no further than next to it', () => {
    // The merrow's harpoon pulls 15 feet; thrown from 25 feet it is a long shot. The merrow throws it from where it stands.
    const merrow = { ...monster('merrow', 'm', 'far'), speed: 0 };
    const hooked = act(field([on(merrow, 9, 6), on(pc(hero('lira', 5)), 4, 6)]), hit('m', 'lira', 'Harpoon'), d20s([18, 18], 1));
    expect(moves(hooked.events)).toMatchObject([{ combatantId: 'lira', how: 'pull', at: { x: 7, y: 6 }, path: [{ x: 5, y: 6 }, { x: 6, y: 6 }, { x: 7, y: 6 }] }]);
    const close = act(field([on(merrow, 9, 6), on(pc(hero('lira', 5)), 5, 6)]), hit('m', 'lira', 'Harpoon'), d20s([18], 1));
    expect(square(close.encounter, 'lira')).toEqual({ x: 8, y: 6 });
    // Telekinetic: 5 feet, toward or away.
    const mind = custom('tavi', 5, { feats: [{ id: 'telekinetic', ability: 'int' }] });
    const enc = field([on(pc(mind), 2, 6), captain('h1', 6, 6)]);
    expect(square(act(enc, use('tavi', 'telekinetic-shove', { targets: ['h1'], choice: 'toward' }), d20s([2], 1)).encounter, 'h1')).toEqual({ x: 5, y: 6 });
    expect(square(act(enc, use('tavi', 'telekinetic-shove', { targets: ['h1'], choice: 'away' }), d20s([2], 1)).encounter, 'h1')).toEqual({ x: 7, y: 6 });
    // One that already stands next to her has nowhere nearer to go.
    const beside = act(field([on(pc(mind), 2, 6), captain('h1', 3, 6)]), use('tavi', 'telekinetic-shove', { targets: ['h1'], choice: 'toward' }), d20s([2], 1));
    expect(moves(beside.events)).toEqual([]);
  });
});

describe('a fall on a board', () => {
  /** Lira up on the terrace pushes the captain off its western edge. */
  const edge = (board: Board): Encounter => field([on(pc(hero('lira', 9)), 8, 6), captain('h1', 7, 6)], board);

  it('deals 1d6 Bludgeoning damage for every 10 feet and leaves the creature Prone', () => {
    const off = act(edge(hill()), push('lira', 'h1'), d20s([15], 1));
    // The fall ends the push: it lands at the foot of the terrace.
    expect(square(off.encounter, 'h1')).toEqual({ x: 6, y: 6 });
    expect(falls(off.events)).toEqual([10]);
    expect(eventsOf(off.events, 'damage')[1]).toMatchObject({ targetId: 'h1', source: 'Fall', parts: [{ dice: '1d6', type: 'bludgeoning' }] });
    expect(conditions(off.encounter, 'h1')).toEqual(['prone']);
    expect(describeCombatEvents(off.events, off.encounter, 'en')).toContain('Hobgoblin Captain falls 10 feet.');
    expect(eventsOf(act(edge(terrace(4)), push('lira', 'h1'), d20s([15], 1)).events, 'damage')[1]!.parts[0]!.dice).toBe('2d6');
  });

  it('does nothing from 5 feet, and nobody is pushed up a rise', () => {
    const low = act(edge(terrace(1)), push('lira', 'h1'), d20s([15], 1));
    expect(falls(low.events)).toEqual([5]);
    expect(hurtBy(low.events)).toEqual([['h1', 'Greatsword']]);
    expect(conditions(low.encounter, 'h1')).toEqual([]);
    const up = act(field([on(pc(hero('lira', 9)), 5, 6), captain('h1', 6, 6)], hill()), push('lira', 'h1'), d20s([15], 1));
    expect(square(up.encounter, 'h1')).toEqual({ x: 6, y: 6 });
    expect(falls(up.events)).toEqual([]);
  });

  it('lets a Monk break the fall with a Reaction (Slow Fall)', () => {
    // A Thunderwave throws her off the terrace: 1d6 for the fall, less 5 for each of her five levels.
    const enc = field([on(foe(hero('yaren', 5)), 8, 6), on(pc(hero('suna', 5)), 7, 6)], hill());
    const off = act(enc, cast('yaren', 'thunderwave', { slotLevel: 1, toward: { x: 5, y: 6.5 } }), d20s([2], 6));
    expect(falls(off.events)).toEqual([10]);
    expect(eventsOf(off.events, 'feature').map((event) => event.feature)).toContain('slow-fall');
    expect(hurtBy(off.events)).toEqual([['suna', 'Thunderwave']]);
    expect(conditions(off.encounter, 'suna')).toEqual([]);
    expect(who(off.encounter, 'suna').reactionUsed).toBe(true);
  });
});

describe('a teleport on a board', () => {
  /** Yaren with a captain beside her, a wall to the east and a goblin beyond the reach of the spell. */
  const glade = (): Encounter => field([on(pc(hero('yaren', 5)), 3, 6), captain('h1', 4, 6), captain('h2', 12, 6)], terrain([[8, 5, '#'], [8, 6, '#'], [8, 7, '#']]));
  const step = (x: number, y: number): CombatCommand => cast('yaren', 'misty-step', { slotLevel: 2, at: { x, y } });

  it('sets the caster of Misty Step down on the square she picks, and nobody strikes at her as she goes', () => {
    const enc = glade();
    expect(turnOptions(enc, 'yaren').spells.find((spell) => spell.spell === 'misty-step')!.teleport).toEqual({ feet: 30, sight: true });
    const gone = act(enc, step(7, 2), d20s([]));
    expect(moves(gone.events)).toEqual([{ type: 'move', combatantId: 'yaren', from: 'near', to: 'far', how: 'teleport', at: { x: 7, y: 2 }, path: [{ x: 7, y: 2 }] }]);
    expect(eventsOf(gone.events, 'attack')).toEqual([]);
    // A point inside the square names it too.
    expect(square(act(enc, step(7.5, 2.5), d20s([])).encounter, 'yaren')).toEqual({ x: 7, y: 2 });
    // Inside one part of the map the log says that she teleports, not where to.
    const near = act(enc, step(1, 2), d20s([]));
    expect(describeCombatEvents(near.events, near.encounter, 'en')).toContain('Yaren teleports.');
  });

  it('needs a free square within 30 feet that the caster can see', () => {
    const enc = glade();
    expect(code(() => act(enc, step(4, 6), d20s([])))).toBe('out-of-range');
    expect(code(() => act(enc, step(10, 6), d20s([])))).toBe('out-of-range');
    expect(code(() => act(enc, step(9, 6), d20s([])))).toBe('out-of-range');
    expect(code(() => act(enc, step(8, 6), d20s([])))).toBe('out-of-range');
    // The same squares the screen is given to draw.
    const taken = [square(enc, 'h1'), square(enc, 'h2')];
    const open = landings(enc.board!, square(enc, 'yaren'), 1, { feet: 30, sight: true }, taken);
    const allowed = (x: number, y: number): boolean => open.some((cell) => cell.x === x && cell.y === y);
    expect([allowed(7, 2), allowed(4, 6), allowed(10, 6), allowed(9, 6), allowed(8, 6), allowed(8, 2)]).toEqual([true, false, false, false, false, true]);
    // Dimension Door needs no sight: the square behind the wall is as good as any.
    expect(canLand(enc.board!, square(enc, 'yaren'), 1, { x: 9, y: 6 }, { feet: 500, sight: false }, taken)).toBe(true);
  });

  it('has to be told the square to land on', () => {
    expect(code(() => act(glade(), cast('yaren', 'misty-step', { slotLevel: 2 }), d20s([])))).toBe('no-aim');
  });
});

describe('a class feature that teleports on a board', () => {
  it('takes a Warrior of Shadow 60 feet to a square next to the enemy the step ends on', () => {
    const me = 'suna-shadow';
    const enc = field([on(pc(hero(me, 11)), 1, 6), captain('h1', 11, 6), captain('h2', 11, 1)]);
    const offered = turnOptions(enc, me).features.filter((feature) => feature.feature === 'shadow-step' && feature.teleport);
    expect(offered).toEqual([expect.objectContaining({ choices: ['focus'], teleport: { feet: 60, sight: true }, targets: ['h1', 'h2'], maxTargets: 1 })]);
    const step = act(enc, use(me, 'shadow-step', { at: { x: 10, y: 6 }, choice: 'focus', targets: ['h1'] }), d20s([15, 3], 3));
    expect(square(step.encounter, me)).toEqual({ x: 10, y: 6 });
    expect(eventsOf(step.events, 'attack')[0]).toMatchObject({ attackerId: me, targetId: 'h1', hit: true });
    // The strike is for an enemy next to where the step ends.
    expect(code(() => act(enc, use(me, 'shadow-step', { at: { x: 10, y: 6 }, choice: 'focus', targets: ['h2'] }), d20s([15, 3], 3)))).toBe('invalid-target');
    expect(code(() => act(enc, use(me, 'shadow-step', { at: { x: 13, y: 12 }, choice: 'focus' }), d20s([])))).toBe('out-of-range');
  });
});

describe('a grapple on a board', () => {
  it('ends when the creature is pushed out of the grip, or teleports out of it', () => {
    const enc = field([on(pc(hero('lira', 9)), 3, 6), captain('h1', 4, 6), on(pc(hero('suna', 5)), 4, 5)]);
    who(enc, 'h1').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'suna', escapeDc: 13 });
    const pushed = act(enc, push('lira', 'h1'), d20s([15], 1));
    expect(conditions(pushed.encounter, 'h1')).toEqual([]);
    const held = field([on(pc(hero('yaren', 5)), 3, 6), captain('h1', 4, 6)]);
    who(held, 'yaren').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'h1', escapeDc: 13 });
    expect(conditions(act(held, cast('yaren', 'misty-step', { slotLevel: 2, at: { x: 8, y: 6 } }), d20s([])).encounter, 'yaren')).toEqual([]);
  });

  it('holds at the length of a monster\'s reach: a bugbear grabs from 10 feet and pulls nobody in', () => {
    const grabbed = act(field([on(monster('bugbear-warrior', 'b', 'near'), 2, 6), on(pc(hero('lira', 5)), 4, 6)]), hit('b', 'lira', 'Grab'), d20s([18], 1));
    expect(conditions(grabbed.encounter, 'lira')).toEqual(['grappled']);
    expect(square(grabbed.encounter, 'lira')).toEqual({ x: 4, y: 6 });
    expect(moves(grabbed.events)).toEqual([]);
    // And it holds on while she stays within those 10 feet.
    const far = field([on(pc(hero('doran', 9)), 5, 6), on(monster('bugbear-warrior', 'b', 'near'), 2, 6), on(pc(hero('lira', 5)), 4, 6)]);
    who(far, 'lira').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'b', escapeDc: 12 });
    expect(conditions(act(far, { type: 'end_turn', actorId: 'doran' }, d20s([18], 1)).encounter, 'lira')).toContain('grappled');
  });
});

describe('running away on a board', () => {
  it('sends the target of Dissonant Whispers as far from the caster as its Speed takes it, past those who strike as it leaves', () => {
    const enc = field([on(pc(hero('melis', 5)), 2, 6), captain('h1', 5, 6), on(pc(hero('lira', 5)), 5, 5)]);
    const fled = act(enc, cast('melis', 'dissonant-whispers', { slotLevel: 1, targets: ['h1'] }), d20s([2, 15], 1));
    // 30 feet of Speed: six squares along the diagonal lead furthest from the Bard.
    expect(square(fled.encounter, 'h1')).toEqual({ x: 11, y: 12 });
    expect(eventsOf(fled.events, 'attack').map((event) => [event.attackerId, event.opportunity])).toEqual([['lira', true]]);
    expect(who(fled.encounter, 'h1').reactionUsed).toBe(true);
    // One that saves stays where it is.
    expect(square(act(enc, cast('melis', 'dissonant-whispers', { slotLevel: 1, targets: ['h1'] }), d20s([19], 1)).encounter, 'h1')).toEqual({ x: 5, y: 6 });
  });
});

describe('being moved into an area that stays', () => {
  it('burns a creature pushed into a Wall of Fire, and one pushed through it', () => {
    let enc = field([on(pc(hero('tavi', 9)), 2, 2), on(pc(hero('lira', 9)), 6, 6), captain('h1', 7, 6)]);
    enc = act(enc, cast('tavi', 'wall-of-fire', { slotLevel: 4, at: { x: 8, y: 2 }, toward: { x: 8.5, y: 13 } }), d20s([], 1)).encounter;
    const into = act(passTo(enc, 'lira'), hit('lira', 'h1', 'unarmed', { unarmed: 'shove-push' }), d20s([2, 2], 1));
    expect(square(into.encounter, 'h1')).toEqual({ x: 8, y: 6 });
    expect(into.events.filter((event) => event.type === 'move' || event.type === 'damage').map((event) => (event.type === 'damage' ? event.source : event.type))).toEqual(['move', 'Wall of Fire']);
    // Ten feet: it is in the fire for a moment and comes out the other side.
    const through = act(passTo(enc, 'lira'), push('lira', 'h1'), d20s([15, 2], 1));
    expect(square(through.encounter, 'h1')).toEqual({ x: 9, y: 6 });
    expect(hurtBy(through.events)).toEqual([['h1', 'Greatsword'], ['h1', 'Wall of Fire']]);
    expect(moves(through.events).map((event) => event.at)).toEqual([{ x: 8, y: 6 }, { x: 9, y: 6 }]);
  });

  it('burns a creature that teleports into the fire', () => {
    let enc = field([on(pc(hero('tavi', 9)), 2, 2), on(pc(hero('yaren', 5)), 3, 6), captain('h1', 12, 12)]);
    enc = act(enc, cast('tavi', 'wall-of-fire', { slotLevel: 4, at: { x: 8, y: 2 }, toward: { x: 8.5, y: 13 } }), d20s([], 1)).encounter;
    const gone = act(passTo(enc, 'yaren'), cast('yaren', 'misty-step', { slotLevel: 2, at: { x: 8, y: 6 } }), d20s([2], 1));
    expect(hurtBy(gone.events)).toEqual([['yaren', 'Wall of Fire']]);
  });
});
