import { readFileSync, readdirSync } from 'node:fs';
import {
  RuleError,
  adjacent,
  beside,
  clearEngagements,
  closeCost,
  distanceFeet,
  engagePair,
  freeEncounter,
  inMelee,
  neighbours,
  placeOf,
  swapPlaces,
  within,
  type Encounter,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, square } from './board-helpers.ts';
import { act, arena, hero, monster, pc } from './helpers.ts';

const who = (enc: Encounter, id: string) => enc.combatants[id]!;
/** Lira and Doran side by side, an ogre two squares off and another across the field. */
const fight = (): Encounter => arena([pc(hero('lira')), pc(hero('doran')), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'far')]);

describe('where creatures stand', () => {
  it('reads distances off the map, between the nearest squares of two creatures', () => {
    const enc = fight();
    const [lira, doran, o1, o2] = ['lira', 'doran', 'o1', 'o2'].map((id) => who(enc, id));
    expect(distanceFeet(enc, lira!, lira!)).toBe(0);
    expect(distanceFeet(enc, lira!, doran!)).toBe(5);
    expect(distanceFeet(enc, lira!, o1!)).toBe(10);
    expect(distanceFeet(enc, o1!, lira!)).toBe(10);
    expect(distanceFeet(enc, lira!, o2!)).toBe(45);
    expect(within(enc, lira!, o1!, 10)).toBe(true);
    expect(within(enc, lira!, o2!, 30)).toBe(false);
  });

  it('knows who is within 5 feet, and who of those is an enemy', () => {
    const enc = fight();
    const [lira, doran, o1] = ['lira', 'doran', 'o1'].map((id) => who(enc, id));
    expect(adjacent(enc, lira!, o1!)).toBe(false);
    expect(beside(enc, lira!, doran!)).toBe(true);
    expect(inMelee(enc, lira!)).toBe(false);
    engagePair(enc, lira!, o1!);
    expect(adjacent(enc, lira!, o1!)).toBe(true);
    expect(adjacent(enc, o1!, lira!)).toBe(true);
    expect(neighbours(enc, o1!).map((c) => c.id)).toContain('lira');
    expect(inMelee(enc, o1!)).toBe(true);
    // The dead are next to nobody.
    o1!.dead = true;
    expect(adjacent(enc, lira!, o1!)).toBe(false);
  });

  it('prices the walk up to a creature: nothing next to it, the way there otherwise, and no way on another turn', () => {
    const enc = fight();
    const [lira, doran, o1, o2] = ['lira', 'doran', 'o1', 'o2'].map((id) => who(enc, id));
    expect(closeCost(enc, lira!, o1!)).toBe(5);
    expect(closeCost(enc, lira!, o2!)).toBe(Infinity);
    expect(closeCost(enc, doran!, o1!)).toBe(Infinity);
    engagePair(enc, doran!, o1!);
    expect(closeCost(enc, doran!, o1!)).toBe(0);
  });

  it('sets creatures down next to one another, clear of their enemies, and in each other\'s place', () => {
    const enc = field([on(pc(hero('lira')), 3, 6), on(pc(hero('doran')), 2, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6)]);
    const [lira, doran, g1] = ['lira', 'doran', 'g1'].map((id) => who(enc, id));
    engagePair(enc, g1!, lira!);
    expect(square(enc, 'g1')).toEqual({ x: 4, y: 6 });
    swapPlaces(enc, lira!, doran!);
    expect([square(enc, 'lira'), square(enc, 'doran')]).toEqual([{ x: 2, y: 6 }, { x: 3, y: 6 }]);
    expect(inMelee(enc, doran!)).toBe(true);
    clearEngagements(enc, doran!);
    expect(inMelee(enc, doran!)).toBe(false);
    expect(placeOf(doran!)).toBe('near');
  });
});

describe('outside a fight', () => {
  it('has no map: everyone is a step from everyone else, and nobody walks', () => {
    const camp = freeEncounter([pc(hero('lira')), pc(hero('doran')), pc(hero('maren'))]);
    const [lira, doran, maren] = ['lira', 'doran', 'maren'].map((id) => who(camp, id));
    expect(camp.board).toBeUndefined();
    expect(distanceFeet(camp, lira!, maren!)).toBe(5);
    expect(adjacent(camp, lira!, doran!)).toBe(true);
    expect(within(camp, doran!, maren!, 5)).toBe(true);
    expect(inMelee(camp, lira!)).toBe(false);
    expect(closeCost(camp, lira!, maren!)).toBe(0);
    expect(() => act(camp, { type: 'move', actorId: 'lira', to: { x: 1, y: 1 } })).toThrow(RuleError);
  });
});

describe('the one door to positions', () => {
  const folder = new URL('../../../../packages/rules-engine/src/combat/', import.meta.url);
  /** These files hold the model itself: the fields, how a fight is set up, and the door. grid.ts is the board, which has no zones. */
  const model = ['types.ts', 'setup.ts', 'space.ts', 'grid.ts'];
  /** Every file of the folder and of the folders in it, such as `spells/damage.ts`. */
  const filesIn = (place: URL, prefix = ''): string[] =>
    readdirSync(place, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesIn(new URL(`${entry.name}/`, place), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`]));
  const rules = filesIn(folder).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && !model.includes(name));
  /** A destination a command names, or the zone a lasting area lies in: places, not where a creature stands. */
  const places = /\b(cmd|command|hazard|mechanics\??)\.zone\b/g;

  it('covers the rules of combat', () => {
    expect(rules).toEqual(expect.arrayContaining(['ai.ts', 'commands.ts', 'core.ts', 'monsters.ts', 'options.ts', 'spells/damage.ts', 'spells/helpers.ts', 'spells/targeting.ts', 'wild-magic.ts']));
  });

  it.each(rules)('%s asks space.ts where creatures stand instead of reading zones and melee lists', (name) => {
    const lines = readFileSync(new URL(name, folder), 'utf8').split('\n');
    const direct = lines.flatMap((line, index) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return [];
      const rest = line.replace(places, '');
      // Nor does anything else put a creature on a square of the board.
      return /\.zone\b|\.engaged\b|\benc\.(zones|links)\b|\.enc\.(zones|links)\b|\.at\s*=[^=]/.test(rest) ? [`${name}:${index + 1}: ${line.trim()}`] : [];
    });
    expect(direct).toEqual([]);
  });
});
