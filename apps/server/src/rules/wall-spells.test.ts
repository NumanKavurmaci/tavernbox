import { lastingAreas, turnOptions, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, passTo, who } from './board-helpers.ts';
import { act, cast, code, d20s, eventsOf, foe, hero, hit, knowing, monster, pc, turnOf } from './helpers.ts';

/**
 * Stage 4, wave 3: the walls spells raise on the battle map
 * (`Encounter.barriers`). The map reads them as its own walls: one answer to
 * walking, cover, areas and sight.
 */

const column = (x: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => ({ x, y: from + index }));
/** Whom the creature can shoot at from where it stands. */
const shotsOf = (enc: Encounter, id: string): string[] => [...new Set(turnOptions(enc, id).attacks.flatMap((option) => option.targets.filter((target) => target.how === 'ranged').map((target) => target.id)))];

describe('a wall raised by a spell', () => {
  /** A Wizard and an archer on the left, two Ogres on the right, and the wall to be raised between them on column 6. */
  const table = (...spells: string[]): Encounter =>
    field([on(pc(knowing(hero('tavi', 11), ...spells)), 2, 6), on(pc(hero('nira', 11)), 2, 4), on(monster('ogre', 'o1', 'far'), 9, 6), on(monster('ogre', 'o2', 'far'), 9, 3)]);
  const raise = (spell: string, slotLevel: number, enc = table(spell), d20: number[] = []) => act(enc, cast('tavi', spell, { slotLevel, at: { x: 6.5, y: 2.5 }, toward: { x: 6.5, y: 11.5 } }), d20s(d20, 3));

  it('Wall of Force: nobody walks through it, nothing strikes through it, and the eye passes', () => {
    const open = table('wall-of-force');
    const raised = raise('wall-of-force', 5);
    const enc = raised.encounter;
    expect(enc.barriers).toMatchObject([{ spell: 'wall-of-force', kind: 'force', casterId: 'tavi', firm: true }]);
    expect(who(enc, 'tavi').concentration).toBe('wall-of-force');
    // The archer had the Ogres in its sights, and has neither now; it still sees them.
    expect(shotsOf(turnOf(open, 'nira'), 'nira')).toEqual(['o1', 'o2']);
    expect(shotsOf(turnOf(enc, 'nira'), 'nira')).toEqual([]);
    // An Ogre's walk ends on its own side of the wall, unless it goes around the end of it.
    const wall = new Set(enc.barriers![0]!.cells.map((cell) => `${cell.x},${cell.y}`));
    const steps = turnOptions(turnOf(enc, 'o1'), 'o1').steps ?? [];
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.some(([x, y]) => wall.has(`${x},${y}`))).toBe(false);
    expect(lastingAreas(enc)).toMatchObject([{ source: 'wall-of-force', wall: 'force', who: 'all' }]);
  });

  it('is cut short where it would part the map in two, and comes down with the caster\'s Concentration', () => {
    const enc = field([on(pc(knowing(hero('tavi', 11), 'wall-of-force', 'hold-person')), 2, 6), on(pc(knowing(hero('kaan', 11), 'wall-of-stone')), 2, 4), on(monster('ogre', 'o1', 'far'), 9, 6)]);
    const first = raise('wall-of-force', 5, enc).encounter;
    expect(first.barriers![0]!.cells).toEqual(column(6, 2, 12));
    // The Sorcerer would close the two squares that are left: the wall takes one, so that there is still a way around.
    const second = act(turnOf(first, 'kaan'), cast('kaan', 'wall-of-stone', { slotLevel: 5, at: { x: 6.5, y: 0.5 }, toward: { x: 6.5, y: 11.5 } })).encounter;
    expect(second.barriers!.map((barrier) => barrier.cells.length)).toEqual([11, 1]);
    expect(second.barriers![1]!.cells).toEqual([{ x: 6, y: 0 }]);
    const gone = act(passTo(second, 'tavi').encounter, cast('tavi', 'hold-person', { slotLevel: 2, targets: ['kaan'] }), d20s([19]));
    expect(gone.encounter.barriers).toMatchObject([{ spell: 'wall-of-stone' }]);
  });

  it('moves whoever stands where it rises to the nearest square beside it', () => {
    const enc = table('wall-of-stone');
    who(enc, 'o2').at = { x: 6, y: 3 };
    const raised = raise('wall-of-stone', 5, enc).encounter;
    expect(raised.barriers![0]).toMatchObject({ kind: 'solid' });
    const { x, y } = who(raised, 'o2').at!;
    expect(raised.barriers![0]!.cells.some((cell) => cell.x >= x && cell.x <= x + 1 && cell.y >= y && cell.y <= y + 1)).toBe(false);
  });

  it('Wall of Stone hides what is behind it, and Dispel Magic takes it down; a Wall of Force stays', () => {
    const enc = field([on(pc(knowing(hero('tavi', 11), 'wall-of-stone', 'wall-of-force')), 2, 6), on(monster('ogre', 'o1', 'far'), 9, 6), on(foe(knowing(hero('maren', 9), 'dispel-magic')), 10, 4)]);
    const stone = raise('wall-of-stone', 5, enc).encounter;
    expect(turnOptions(passTo(stone, 'maren').encounter, 'maren').spells.find((option) => option.spell === 'dispel-magic')?.targets ?? []).not.toContain('tavi');
    // From beside the Wizard the Cleric sees it and ends the wall with a slot of the 5th level.
    const near = passTo(stone, 'maren').encounter;
    who(near, 'maren').at = { x: 3, y: 6 };
    const ended = act(near, cast('maren', 'dispel-magic', { slotLevel: 5, targets: ['tavi'] }));
    expect([ended.encounter.barriers, who(ended.encounter, 'tavi').concentration]).toEqual([undefined, undefined]);
    const force = passTo(raise('wall-of-force', 5, enc).encounter, 'maren').encounter;
    who(force, 'maren').at = { x: 3, y: 6 };
    const kept = act(force, cast('maren', 'dispel-magic', { slotLevel: 5, targets: ['tavi'] }));
    expect(kept.encounter.barriers).toHaveLength(1);
  });

  it('Wall of Ice: 10d6 Cold for whoever stands where it rises, half on a Dexterity save', () => {
    const enc = table('wall-of-ice');
    who(enc, 'o2').at = { x: 6, y: 3 };
    const raised = raise('wall-of-ice', 6, enc, [2]);
    expect(eventsOf(raised.events, 'save')).toMatchObject([{ combatantId: 'o2', ability: 'dex', success: false }]);
    const frost = eventsOf(raised.events, 'damage');
    expect(frost).toMatchObject([{ targetId: 'o2', parts: [{ type: 'cold' }] }]);
    expect(frost[0]!.parts[0]!.dice).toMatch(/^10d6/);
    expect(raised.encounter.barriers![0]).toMatchObject({ spell: 'wall-of-ice', kind: 'solid' });
  });

  it('Wind Wall: 4d8 Bludgeoning where it rises; after that arrows do not pass it, and feet and spells do', () => {
    const enc = field([on(pc(knowing(hero('yaren', 7), 'wind-wall')), 2, 6), on(pc(hero('nira', 7)), 2, 4), on(pc(hero('tavi', 7)), 2, 8), on(monster('ogre', 'o1', 'far'), 9, 6), on(monster('ogre', 'o2', 'far'), 6, 3)]);
    const raised = act(enc, cast('yaren', 'wind-wall', { slotLevel: 3, at: { x: 6.5, y: 1.5 }, toward: { x: 6.5, y: 11.5 } }), d20s([2], 3));
    expect(eventsOf(raised.events, 'damage')).toMatchObject([{ targetId: 'o2', amount: 12, parts: [{ dice: '4d8', type: 'bludgeoning' }] }]);
    const wind = raised.encounter;
    expect(wind.barriers![0]).toMatchObject({ kind: 'wind' });
    expect(wind.barriers![0]!.cells).toHaveLength(10);
    expect(who(wind, 'o2').at).toEqual({ x: 6, y: 3 });
    // The Ranger's arrows reach no Ogre behind the wind; the Wizard's Fire Bolt does.
    expect(shotsOf(turnOf(wind, 'nira'), 'nira')).not.toContain('o1');
    expect(code(() => act(turnOf(wind, 'nira'), hit('nira', 'o1', 'longbow'), d20s([15], 4)))).toBe('no-clear-path');
    expect(turnOptions(turnOf(wind, 'tavi'), 'tavi').spells.find((option) => option.spell === 'fire-bolt')!.targets).toContain('o1');
    expect(code(() => act(turnOf(wind, 'tavi'), cast('tavi', 'fire-bolt', { targets: ['o1'] }), d20s([15], 4)))).toBe('no error');
  });
});

describe('Resilient Sphere', () => {
  const table = (): Encounter => field([on(pc(knowing(hero('tavi', 9), 'resilient-sphere')), 2, 6), on(pc(hero('lira', 7)), 3, 6), on(monster('ogre', 'o1', 'far'), 5, 6), on(monster('ogre', 'o2', 'far'), 5, 3)]);
  const shut = (target: string, d20: number[] = []) => act(table(), cast('tavi', 'resilient-sphere', { slotLevel: 4, targets: [target] }), d20s(d20));

  it('shuts in an enemy that fails a Dexterity save: it does nothing, and nothing reaches it', () => {
    expect(who(shut('o1', [19]).encounter, 'o1').effects).toEqual([]);
    const enc = shut('o1', [2]).encounter;
    expect([who(enc, 'o1').effects.map((state) => state.id), who(enc, 'o1').conditions.map((state) => state.id), who(enc, 'o1').at]).toEqual([['resilient-sphere'], ['incapacitated'], { x: 5, y: 6 }]);
    const lira = turnOf(enc, 'lira');
    expect(turnOptions(lira, 'lira').attacks.flatMap((option) => option.targets.map((target) => target.id))).not.toContain('o1');
    expect(code(() => act(lira, hit('lira', 'o1', turnOptions(lira, 'lira').attacks[0]!.weapon), d20s([15], 4)))).toBe('invalid-target');
    // A Fireball of the same Wizard would end its Concentration; another caster's burns the other Ogre only.
    const duel = field([on(pc(knowing(hero('tavi', 7), 'resilient-sphere')), 2, 6), on(pc(hero('kaan', 7)), 2, 8), on(monster('ogre', 'o1', 'far'), 5, 6), on(monster('ogre', 'o2', 'far'), 5, 3)]);
    const sealed = turnOf(act(duel, cast('tavi', 'resilient-sphere', { slotLevel: 4, targets: ['o1'] }), d20s([2])).encounter, 'kaan');
    const burned = act(sealed, cast('kaan', 'fireball', { slotLevel: 3, at: { x: 8, y: 5 } }), d20s([2], 3));
    expect(eventsOf(burned.events, 'damage').map((event) => event.targetId)).toEqual(['o2']);
  });

  it('shuts in a friend with no save, and opens when the caster\'s Concentration ends', () => {
    const enc = shut('lira').encounter;
    expect(who(enc, 'lira').effects.map((state) => state.id)).toEqual(['resilient-sphere']);
    const ogre = turnOf(enc, 'o1');
    expect(code(() => act(ogre, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: who(ogre, 'o1').attacks![0]!.name }, d20s([15], 4)))).toBe('invalid-target');
    const other = act(passTo(enc, 'tavi').encounter, cast('tavi', 'resilient-sphere', { slotLevel: 4, targets: ['o1'] }), d20s([2]));
    expect([who(other.encounter, 'lira').effects, who(other.encounter, 'lira').conditions]).toEqual([[], []]);
  });

  it('holds nothing larger than Large', () => {
    const enc = field([on(pc(knowing(hero('tavi', 7), 'resilient-sphere')), 2, 6), on(monster('young-red-dragon', 'd1', 'far'), 6, 5), on(monster('giant-ape', 'a1', 'far'), 6, 9)]);
    expect(turnOptions(enc, 'tavi').spells.find((option) => option.spell === 'resilient-sphere')!.targets).toEqual(['tavi', 'd1']);
  });
});

describe('Globe of Invulnerability', () => {
  /** A Wizard of level 11 in its globe with a Fighter beside it; an enemy Sorcerer 30 feet away, and an Ogre next to the globe. */
  const table = (): Encounter =>
    field([on(pc(knowing(hero('tavi', 11), 'globe-of-invulnerability')), 2, 6), on(pc(hero('lira', 11)), 3, 6), on(foe(knowing(hero('kaan', 11), 'fireball', 'hold-person', 'chain-lightning')), 9, 6), on(monster('ogre', 'o1', 'far'), 5, 6)]);
  const globe = () => act(table(), cast('tavi', 'globe-of-invulnerability', { slotLevel: 6 })).encounter;

  it('stands where it was cast, around the caster, for as long as it concentrates', () => {
    const enc = globe();
    expect(enc.barriers).toMatchObject([{ spell: 'globe-of-invulnerability', kind: 'globe', castLevel: 6 }]);
    expect(lastingAreas(enc)).toMatchObject([{ source: 'globe-of-invulnerability', wall: 'globe' }]);
    expect(who(enc, 'tavi').concentration).toBe('globe-of-invulnerability');
    // Neither a wall to feet nor to blades: the Ogre walks in and strikes.
    const ogre = turnOf(enc, 'o1');
    expect(code(() => act(ogre, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: who(ogre, 'o1').attacks![0]!.name }, d20s([15], 4)))).toBe('no error');
  });

  it('lets no spell of level 5 or lower from outside touch those within; a spell of the 6th level passes', () => {
    const enc = turnOf(globe(), 'kaan');
    // The Fireball covers the globe and the Ogre beside it: only the Ogre burns.
    const burned = act(enc, cast('kaan', 'fireball', { slotLevel: 5, at: { x: 3.5, y: 6.5 } }), d20s([2, 2, 2], 3));
    expect(eventsOf(burned.events, 'damage').map((event) => event.targetId)).toEqual(['o1']);
    const held = act(enc, cast('kaan', 'hold-person', { slotLevel: 2, targets: ['lira'] }), d20s([2]));
    expect([eventsOf(held.events, 'save'), who(held.encounter, 'lira').conditions, who(held.encounter, 'kaan').slots![1]]).toEqual([[], [], who(enc, 'kaan').slots![1]! - 1]);
    const struck = act(enc, cast('kaan', 'chain-lightning', { slotLevel: 6, targets: ['lira'] }), d20s([2, 2, 2, 2], 3));
    expect(eventsOf(struck.events, 'damage').map((event) => event.targetId)).toContain('lira');
  });

  it('does not stop a spell cast inside it', () => {
    const enc = turnOf(globe(), 'kaan');
    who(enc, 'kaan').at = { x: 4, y: 6 };
    // The Fighter's Indomitable rolls the save again, and fails again.
    const held = act(enc, cast('kaan', 'hold-person', { slotLevel: 2, targets: ['lira'] }), d20s([2, 2, 2, 2]));
    expect(who(held.encounter, 'lira').conditions.map((state) => state.id)).toEqual(['paralyzed']);
  });
});
