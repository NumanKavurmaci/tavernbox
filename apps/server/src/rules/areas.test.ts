import { RollExchange, RuleError, SPELLS, applyCommand, autoTurn, currentId, shapeCells, turnOptions, type Cell, type CombatCommand, type CombatEvent, type Combatant, type Encounter } from '@dnd/rules-engine';
import { findSpell } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { field, ground, hill, on, square, terrain, walkTo } from './board-helpers.ts';
import { act, d20s, eventsOf, hero, monster, pc, turnOf } from './helpers.ts';

/**
 * Areas on a battle map: a spell, a breath or a burst is laid on the squares
 * its shape covers as it is aimed, and works on whoever stands there, friend
 * or foe.
 */

const cast = (actorId: string, spell: string, slotLevel: number, more: Partial<Extract<CombatCommand, { type: 'cast' }>> = {}): CombatCommand => ({ type: 'cast', actorId, spell, slotLevel, ...more });
const code = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof RuleError) return error.code;
    throw error;
  }
  return 'accepted';
};
const saves = (events: Parameters<typeof eventsOf>[0]): string[] => eventsOf(events, 'save').map((event) => event.combatantId);
const hurt = (events: Parameters<typeof eventsOf>[0]): string[] => eventsOf(events, 'damage').map((event) => event.targetId);
const spellOf = (enc: Encounter, actorId: string, spell: string) => turnOptions(enc, actorId).spells.find((option) => option.spell === spell)!;
const goblin = (id: string, x: number, y: number): Combatant => on(monster('goblin-warrior', id, x < 7 ? 'near' : 'far'), x, y);
const has = (cells: readonly Cell[], x: number, y: number): boolean => cells.some((cell) => cell.x === x && cell.y === y);
/** Ends turns until it is this combatant's, with dice for whatever happens on the way: every d20 an 18, every other die a 1. */
function passTo(encounter: Encounter, id: string): { encounter: Encounter; events: CombatEvent[] } {
  let enc = encounter;
  const events: CombatEvent[] = [];
  do {
    const ended = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(Array.from({ length: 8 }, () => 18), 1));
    enc = ended.encounter;
    events.push(...ended.events);
  } while (currentId(enc) !== id);
  return { encounter: enc, events };
}

describe('a Sphere on a board', () => {
  /** Tavi 30 feet west of a goblin, Lira right beside it, Doran far off in a corner. */
  const scrum = (level = 5): Encounter => field([on(pc(hero('tavi', level)), 2, 6), goblin('g1', 8, 6), on(pc(hero('lira', level)), 9, 6), on(pc(hero('doran', level)), 12, 1)]);
  const fireball = cast('tavi', 'fireball', 3, { at: { x: 9, y: 7 } });

  it('catches the Fighter next to the creature in a Fireball, and the Fighter rolls his own save', () => {
    const enc = scrum();
    expect(spellOf(enc, 'tavi', 'fireball').area).toEqual({ shape: { kind: 'sphere', feet: 20 }, range: 150, origin: 'point', who: 'all' });
    const exchange = new RollExchange();
    const dice = d20s([5, 5], 3);
    const run = () => exchange.run(dice, () => true, (rng, decisions) => applyCommand(enc, fireball, rng, decisions));
    expect(run()).toMatchObject({ done: false, request: { kind: 'save', characterId: 'lira', ability: 'dex' } });
    exchange.answer(true);
    const done = run();
    if (!done.done) throw new Error('The Fireball is still waiting');
    const { events } = done.value;
    const spell = eventsOf(events, 'spell')[0]!;
    expect(spell.targets).toEqual(['g1', 'lira']);
    // The squares it covered are told, for the screen: those of the two caught, and not Doran's corner.
    expect(has(spell.area!, 8, 6) && has(spell.area!, 9, 6)).toBe(true);
    expect(has(spell.area!, 12, 1)).toBe(false);
    expect(spell.area).toEqual(shapeCells(enc.board!, { x: 2, y: 6 }, 1, { kind: 'sphere', feet: 20 }, { at: { x: 9, y: 7 } }));
    expect(saves(events)).toEqual(['g1', 'lira']);
    // 8d6 with a 3 on every die, rolled once for both.
    expect(eventsOf(events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['g1', 24], ['lira', 24]]);
  });

  it('finds the aim that leaves the Fighter out when only the creature is named', () => {
    const blast = act(scrum(), cast('tavi', 'fireball', 3, { targets: ['g1'] }), d20s([5], 3));
    expect(eventsOf(blast.events, 'spell')[0]!.targets).toEqual(['g1']);
    expect(hurt(blast.events)).toEqual(['g1']);
    // Named together, both are caught.
    const both = act(scrum(), cast('tavi', 'fireball', 3, { targets: ['g1', 'lira'] }), d20s([5, 5], 3));
    expect(eventsOf(both.events, 'spell')[0]!.targets).toEqual(['g1', 'lira']);
  });

  it('needs a point, in range and in sight, and may land on nobody', () => {
    expect(code(() => act(scrum(), cast('tavi', 'fireball', 3), d20s([])))).toBe('no-aim');
    // Sleep reaches 60 feet: the far edge of the map is 5 feet too far.
    const long = field([on(pc(hero('tavi', 5)), 0, 6), goblin('g1', 13, 6)]);
    expect(code(() => act(long, cast('tavi', 'sleep', 1, { at: { x: 13.5, y: 6.5 }, targets: ['g1'] }), d20s([5])))).toBe('out-of-range');
    // Centred on the goblin's near corner it is 60 feet away, and still takes the goblin in.
    expect(spellOf(long, 'tavi', 'sleep').targets).toEqual(['g1']);
    expect(saves(act(long, cast('tavi', 'sleep', 1, { at: { x: 13, y: 6 }, targets: ['g1'] }), d20s([5])).events)).toEqual(['g1']);
    // A wall across the whole map: no clear path to a point behind it.
    const walled = field([on(pc(hero('tavi', 5)), 2, 6), goblin('g1', 8, 6)], terrain(Array.from({ length: 13 }, (_, y): [number, number, string] => [5, y, '#'])));
    expect(code(() => act(walled, fireball, d20s([5], 3)))).toBe('out-of-range');
    // In sight there is only Tavi herself to catch.
    expect(spellOf(walled, 'tavi', 'fireball').targets).toEqual(['tavi']);
    // On open ground with nobody there: the slot is spent on scorched grass.
    const empty = act(scrum(), cast('tavi', 'fireball', 3, { at: { x: 5, y: 12 } }), d20s([]));
    expect(eventsOf(empty.events, 'spell')[0]!.targets).toEqual([]);
    expect(empty.encounter.combatants.tavi!.slots![2]).toBe(scrum().combatants.tavi!.slots![2]! - 1);
  });

  it('stops at walls, and gives cover from the point where it bursts', () => {
    const at = (marks: Array<[number, number, string]>, target: Combatant = goblin('g1', 8, 6)) =>
      act(field([on(pc(hero('tavi', 5)), 2, 1), target], terrain(marks)), cast('tavi', 'fireball', 3, { at: { x: 5, y: 6 } }), d20s([5, 5], 3));
    // A wall between the burst and the goblin: Total Cover, and the fire does not reach it.
    expect(eventsOf(at([[7, 6, '#']]).events, 'spell')[0]!.targets).toEqual([]);
    // A crate: Half Cover, 2 more on the Dexterity save.
    const crate = eventsOf(at([[7, 6, 'o']]).events, 'save')[0]!;
    expect(crate.roll!.extra).toEqual([{ label: 'Half Cover', value: 2 }]);
    expect(crate.roll!.total).toBe(5 + 2 + 2);
    // Restrained behind the same crate: the cover and the Disadvantage both count.
    const held = eventsOf(at([[7, 6, 'o']], { ...goblin('g1', 8, 6), conditions: [{ id: 'restrained', source: 'test' }] }).events, 'save')[0]!;
    expect(held.roll).toMatchObject({ mode: 'disadvantage', extra: [{ label: 'Half Cover', value: 2 }] });
    // In the open: nothing added.
    expect(eventsOf(at([]).events, 'save')[0]!.roll!.extra).toEqual([]);
  });

  it('lets an Evoker shield her friends from her own Fireball (Sculpt Spells)', () => {
    expect(spellOf(scrum(6), 'tavi', 'fireball').area).toMatchObject({ who: 'all', spares: 4 });
    expect(spellOf(scrum(), 'tavi', 'fireball').area).not.toHaveProperty('spares');
    const blast = act(scrum(6), fireball, d20s([5], 3));
    expect(eventsOf(blast.events, 'spell')[0]!.targets).toEqual(['g1', 'lira']);
    expect(hurt(blast.events)).toEqual(['g1']);
  });

  it('works on those its caster picks among the creatures in a Sleep', () => {
    const enc = scrum();
    expect(spellOf(enc, 'tavi', 'sleep').area).toMatchObject({ shape: { kind: 'sphere', feet: 5 }, choose: 1 });
    expect(code(() => act(enc, cast('tavi', 'sleep', 1, { at: { x: 9, y: 7 } }), d20s([5])))).toBe('no-target');
    expect(code(() => act(enc, cast('tavi', 'sleep', 1, { at: { x: 9, y: 7 }, targets: ['doran'] }), d20s([5])))).toBe('out-of-range');
    // Lira stands in it too, and sleeps on.
    const slept = act(enc, cast('tavi', 'sleep', 1, { at: { x: 9, y: 7 }, targets: ['g1'] }), d20s([5]));
    expect(saves(slept.events)).toEqual(['g1']);
  });
});

describe('areas that start from their caster on a board', () => {
  it('burns whoever stands in the Cone of Burning Hands, and nobody behind the caster', () => {
    const enc = field([on(pc(hero('tavi', 5)), 2, 6), goblin('g1', 3, 6), on(pc(hero('lira', 5)), 5, 7), goblin('g2', 1, 6), goblin('g3', 6, 6)]);
    expect(spellOf(enc, 'tavi', 'burning-hands').area).toEqual({ shape: { kind: 'cone', feet: 15 }, range: 0, origin: 'self', who: 'all' });
    const east = act(enc, cast('tavi', 'burning-hands', 1, { toward: { x: 6, y: 6.5 } }), d20s([5, 5], 3));
    // 15 feet: the goblin in front and Lira at its far edge; the one behind Tavi and the one 20 feet off are out of it.
    expect(eventsOf(east.events, 'spell')[0]!.targets).toEqual(['g1', 'lira']);
    expect(hurt(east.events)).toEqual(['g1', 'lira']);
    const west = act(enc, cast('tavi', 'burning-hands', 1, { toward: { x: 0, y: 6.5 } }), d20s([5], 3));
    expect(eventsOf(west.events, 'spell')[0]!.targets).toEqual(['g2']);
    // A Cone needs a direction; a point alone is not one.
    expect(code(() => act(enc, cast('tavi', 'burning-hands', 1, { at: { x: 6, y: 6 } }), d20s([])))).toBe('no-aim');
  });

  it('runs a Lightning Bolt through everyone in its Line', () => {
    const enc = field([on(pc(hero('kaan', 9)), 1, 6), goblin('g1', 4, 6), on(pc(hero('lira', 9)), 8, 6), goblin('g2', 12, 6), goblin('g3', 8, 4)]);
    expect(spellOf(enc, 'kaan', 'lightning-bolt').area).toMatchObject({ range: 0, origin: 'self' });
    const bolt = act(enc, cast('kaan', 'lightning-bolt', 3, { toward: { x: 13, y: 6.5 } }), d20s([5, 18, 5], 1));
    expect(eventsOf(bolt.events, 'spell')[0]!.targets).toEqual(['g1', 'lira', 'g2']);
    // Those further along stand behind the ones in front: Half Cover on their saves.
    expect(eventsOf(bolt.events, 'save').map((event) => event.roll!.extra.length)).toEqual([0, 1, 1]);
  });

  it('lays the Cube of a Thunderwave against the side it is aimed from', () => {
    const enc = field([on(pc(hero('yaren', 5)), 5, 6), goblin('g1', 6, 6), on(pc(hero('lira', 5)), 8, 7), goblin('g2', 4, 6), goblin('g3', 9, 6)]);
    const wave = act(enc, cast('yaren', 'thunderwave', 1, { toward: { x: 9, y: 6.5 } }), d20s([5, 5], 3));
    const spell = eventsOf(wave.events, 'spell')[0]!;
    // Three squares by three, east of Yaren.
    expect(spell.area).toHaveLength(9);
    expect(has(spell.area!, 6, 5) && has(spell.area!, 8, 7)).toBe(true);
    expect(spell.targets).toEqual(['g1', 'lira']);
  });
});

describe('areas that stay on a board', () => {
  /** Tavi, a goblin where the wall will stand, another in the same zone away from it, and Lira west of it. */
  const yard = (): Encounter => field([on(pc(hero('tavi', 9)), 2, 6), goblin('g1', 8, 4), goblin('g2', 11, 9), on(pc(hero('lira', 9)), 6, 6)]);
  const wall = cast('tavi', 'wall-of-fire', 4, { at: { x: 8, y: 2 }, toward: { x: 8.5, y: 12 } });

  it('stands a Wall of Fire on its squares: it burns those on them and nobody else in the zone', () => {
    // 5d8 with a 1 on every die: the goblin lives to burn again.
    const lit = act(yard(), wall, d20s([5], 1));
    expect(eventsOf(lit.events, 'spell')[0]!.targets).toEqual(['g1']);
    expect(lit.encounter.hazards![0]).toMatchObject({ spell: 'wall-of-fire', who: 'all', cells: Array.from({ length: 11 }, (_, n) => ({ x: 8, y: 2 + n })) });
    // A round of ended turns: the goblin that stays in the wall burns again, the one away from it and Lira do not.
    const round = passTo(lit.encounter, 'tavi');
    expect(saves(round.events)).toEqual(['g1']);
    expect(eventsOf(round.events, 'damage')[0]).toMatchObject({ targetId: 'g1', source: 'Wall of Fire' });
  });

  it('burns a friend who walks through the wall, once', () => {
    const lit = act(yard(), wall, d20s([5], 1));
    const through = act(passTo(lit.encounter, 'lira').encounter, walkTo('lira', 10, 6), d20s([18], 3));
    expect(square(through.encounter, 'lira')).toEqual({ x: 10, y: 6 });
    expect(eventsOf(through.events, 'damage').map((event) => [event.targetId, event.source])).toEqual([['lira', 'Wall of Fire']]);
    // The walk is told up to the wall, then the fire, then the rest.
    expect(through.events.filter((event) => event.type === 'move' || event.type === 'save').map((event) => event.type)).toEqual(['move', 'save', 'move']);
    // Ending the turn beyond it costs nothing more.
    expect(saves(act(through.encounter, { type: 'end_turn', actorId: 'lira' }, d20s([5], 3)).events)).toEqual([]);
  });

  it('shows the areas that stay to the players: the wall on its squares, Spirit Guardians around its caster', () => {
    let enc = field([on(pc(hero('tavi', 9)), 2, 6), on(pc(hero('maren', 9)), 3, 9), goblin('g1', 8, 4)]);
    expect(combatView(enc)).not.toHaveProperty('areas');
    enc = act(enc, wall, d20s([5], 1)).encounter;
    enc = act(passTo(enc, 'maren').encounter, cast('maren', 'spirit-guardians', 3), d20s([])).encounter;
    const areas = combatView(enc).areas!;
    expect(areas.map(({ source, casterId, side, who, damageType, cells }) => ({ source, casterId, side, who, damageType, squares: cells.length }))).toEqual([
      { source: 'wall-of-fire', casterId: 'tavi', side: 'party', who: 'all', damageType: 'fire', squares: 11 },
      { source: 'spirit-guardians', casterId: 'maren', side: 'party', who: 'enemies', damageType: 'radiant', squares: 36 },
    ]);
    // The emanation goes where Maren goes.
    const moved = combatView(act(enc, walkTo('maren', 5, 9), d20s([])).encounter).areas![1]!;
    expect(has(moved.cells, 8, 9) && !has(areas[1]!.cells, 8, 9)).toBe(true);
  });

  it('burns anyone who walks into a Moonbeam, and lets a conjured pack tell friend from foe', () => {
    const grove = (): Encounter => field([on(pc(hero('yaren', 9)), 2, 6), goblin('g1', 8, 6), on(pc(hero('lira', 9)), 6, 6)]);
    const beam = act(grove(), cast('yaren', 'moonbeam', 2, { at: { x: 9, y: 7 } }), d20s([5], 1));
    expect(beam.encounter.hazards![0]).toMatchObject({ who: 'all', cells: [{ x: 8, y: 6 }, { x: 9, y: 6 }, { x: 8, y: 7 }, { x: 9, y: 7 }] });
    expect(saves(act(turnOf(beam.encounter, 'lira'), walkTo('lira', 9, 7), d20s([18], 3)).events)).toEqual(['lira']);
    const pack = act(grove(), cast('yaren', 'conjure-animals', 3, { at: { x: 9, y: 7 } }), d20s([5], 1));
    expect(pack.encounter.hazards![0]).toMatchObject({ who: 'enemies' });
    expect(spellOf(grove(), 'yaren', 'conjure-animals').area).toMatchObject({ who: 'enemies' });
    expect(saves(act(turnOf(pack.encounter, 'lira'), walkTo('lira', 9, 7), d20s([5], 3)).events)).toEqual([]);
  });
});

describe('breaths and bursts on a board', () => {
  /** A young black dragon, Lira 15 feet in front of it with a goblin of the dragon's behind her, and Doran off to one side. */
  const lair = (): Encounter => field([on(monster('young-black-dragon', 'd1', 'far'), 9, 5), on(pc(hero('lira', 9)), 6, 6), goblin('g1', 4, 6), on(pc(hero('doran', 9)), 6, 2)]);

  it('catches the dragon\'s own goblin in the Line of its breath', () => {
    const enc = lair();
    expect(enc.combatants.d1!.actions![0]).toMatchObject({ name: 'Acid Breath', target: { shape: { kind: 'line', feet: 30, width: 5, own: true } } });
    const breath = act(enc, { type: 'special', actorId: 'd1', action: 'Acid Breath', targets: ['lira'] }, d20s([5, 5, 5], 3));
    const told = eventsOf(breath.events, 'feature')[0]!;
    expect(told.targets).toEqual(['lira', 'g1']);
    expect(has(told.area!, 6, 6) && has(told.area!, 4, 6)).toBe(true);
    expect(hurt(breath.events)).toEqual(['lira', 'g1']);
  });

  it('aims a breath where it catches enemies and none of its own side', () => {
    const turn = autoTurn(lair(), d20s([5, 5, 5], 3));
    expect(eventsOf(turn.events, 'feature')[0]).toMatchObject({ feature: 'Acid Breath', targets: ['doran'] });
  });

  it('bursts the elements on a point, friend and foe alike (Elemental Burst)', () => {
    const enc = field([on(pc(hero('suna-elements', 9)), 2, 6), goblin('g1', 8, 6), on(pc(hero('lira', 9)), 9, 6)]);
    const option = turnOptions(enc, 'suna-elements').features.find((feature) => feature.feature === 'elemental-burst')!;
    expect(option).toMatchObject({ area: { shape: { kind: 'sphere', feet: 20 }, range: 120, origin: 'point', who: 'all' }, targets: ['g1', 'lira', 'suna-elements'] });
    const burst = act(enc, { type: 'feature', actorId: 'suna-elements', feature: 'elemental-burst', choice: 'fire', at: { x: 9, y: 7 } }, d20s([5, 18], 3));
    expect(eventsOf(burst.events, 'feature')[0]!.targets).toEqual(['g1', 'lira']);
    expect(eventsOf(burst.events, 'feature')[0]!.area!.length).toBeGreaterThan(40);
    expect(hurt(burst.events)).toEqual(['g1', 'lira']);
  });
});

describe('what the options say about a spell aimed at a creature', () => {
  it('names the cover and the reasons for the roll of a spell attack', () => {
    // Lira stands between Tavi and the goblin.
    const screened = field([on(pc(hero('tavi', 5)), 2, 6), goblin('g1', 8, 6), on(pc(hero('lira', 5)), 5, 6)]);
    expect(spellOf(screened, 'tavi', 'fire-bolt').sights).toEqual([{ id: 'g1', cover: 'half' }]);
    // From the hill: Advantage, and nothing to say about Lira beside her.
    const above = field([on(pc(hero('tavi', 5)), 8, 6), goblin('g1', 3, 6), on(pc(hero('lira', 5)), 8, 7)], hill());
    expect(spellOf(above, 'tavi', 'fire-bolt').sights).toEqual([{ id: 'g1', mode: 'advantage', advantage: ['high ground'] }]);
    // In the open, and for a spell that asks for no roll: nothing.
    const open = field([on(pc(hero('tavi', 5)), 2, 6), goblin('g1', 8, 6)]);
    expect(spellOf(open, 'tavi', 'fire-bolt')).not.toHaveProperty('sights');
    expect(spellOf(screened, 'tavi', 'magic-missile')).not.toHaveProperty('sights');
  });
});

describe('the shapes of the spells', () => {
  it('agree with the rule data', () => {
    // On a flat map a Cylinder is a Sphere.
    const kinds: Record<string, string> = { sphere: 'sphere', cylinder: 'sphere', cube: 'cube', cone: 'cone', line: 'line', emanation: 'emanation' };
    const checked = Object.entries(SPELLS).flatMap(([index, mechanics]) => {
      const area = findSpell(index)?.area;
      if (mechanics.target.type !== 'area' || !mechanics.target.shape || !area) return [];
      expect({ index, kind: mechanics.target.shape.kind, feet: mechanics.target.shape.feet }).toEqual({ index, kind: kinds[area.shape], feet: area.size });
      return [index];
    });
    expect(checked.length).toBeGreaterThan(30);
  });

  it('are the squares the screen draws: a 15-foot Cone, a 20-foot Cube, a 10-foot Emanation', () => {
    const board = ground();
    expect(shapeCells(board, { x: 2, y: 6 }, 1, { kind: 'cone', feet: 15 }, { toward: { x: 6, y: 6.5 } })).toEqual(expect.arrayContaining([{ x: 3, y: 6 }, { x: 5, y: 5 }, { x: 5, y: 7 }]));
    expect(shapeCells(board, { x: 2, y: 6 }, 1, { kind: 'cube', feet: 20 }, { at: { x: 6, y: 3 } })).toHaveLength(16);
    expect(shapeCells(board, { x: 6, y: 6 }, 1, { kind: 'emanation', feet: 10 }, {})).toHaveLength(20);
  });
});
