import {
  LIGHT_SOURCES,
  applyCombatant,
  applyCommand,
  autoTurn,
  canHideAt,
  concealedFrom,
  fixedRng,
  inShadow,
  inSunlight,
  lastingAreas,
  lightAt,
  lightRows,
  obscuredAt,
  outOfSight,
  placedLights,
  sees,
  senseFeet,
  startEncounter,
  stealthOf,
  turnOptions,
  type Combatant,
  type Encounter,
  type Light,
} from '@dnd/rules-engine';
import { findEquipment } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { describeCombatEvents, seenEvents } from '../describe.ts';
import { ground, on, passTo, walkTo, who } from './board-helpers.ts';
import { ZONES, act, arena, cast, code, custom, d20s, eventsOf, hero, hit, knowing, monster, pc, turnOf } from './helpers.ts';

/**
 * Lights, and what hides a place from the eye and the ear: the Torch in a
 * pack, the lights of spells, fog, the Darkness of a spell and Silence
 * (combat/sight.ts, `Hazard.veil`, `Encounter.lights`).
 */

/** A fight on the test board in the given light. The first combatant acts first. */
function night(combatants: Combatant[], light: Light = 'dark'): Encounter {
  const faces = [...combatants.map((_, index) => (index === 0 ? 20 : 1)), ...combatants.map(() => 1)];
  return startEncounter({ zones: ZONES, combatants, board: ground(), light }, fixedRng(faces)).encounter;
}

const lira = () => pc(hero('lira', 5));
const goblin = (id: string) => monster('goblin-warrior', id, 'near');
const ogre = (id = 'o') => monster('ogre', id, 'near');
const lights = (enc: Encounter, ...ids: string[]): Light[] => ids.map((id) => lightAt(enc, who(enc, id)));
const item = (actorId: string, index: string) => ({ type: 'item' as const, actorId, item: index });
const spells = (enc: Encounter, id: string): string[] => turnOptions(enc, id).spells.map((spell) => spell.spell);
/** The same creature's next turn. */
const round = (enc: Encounter, id: string): Encounter => passTo(enc, id).encounter;
/** The middle of a square, where a Sphere is aimed. */
const mid = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5 });

describe('a light in the pack', () => {
  const dark = () => night([on(lira(), 2, 6), on(pc(hero('korg', 5)), 2, 8), on(goblin('a'), 6, 6), on(goblin('b'), 10, 6), on(goblin('c'), 12, 6)]);

  it('burns from the start for whoever cannot see in the dark, and nobody else', () => {
    const enc = dark();
    expect(enc.lights).toEqual([{ source: 'dungeoneer-pack', name: 'Torch', bright: 20, dim: 20, carriedBy: 'lira' }]);
    // 20 feet of Bright Light, 20 more of Dim Light, and the dark beyond.
    expect(lights(enc, 'lira', 'a', 'b', 'c')).toEqual(['bright', 'bright', 'dim', 'dark']);
    expect(night([on(lira(), 2, 6), on(goblin('a'), 6, 6)], 'dim').lights).toBeUndefined();
    expect(night([on(lira(), 2, 6), on(goblin('a'), 6, 6)], 'bright').lights).toBeUndefined();
  });

  it('goes where its bearer goes', () => {
    const moved = act(dark(), walkTo('lira', 4, 6)).encounter;
    expect(lights(moved, 'a', 'b', 'c')).toEqual(['bright', 'dim', 'dim']);
  });

  it('is put out and lit with a Bonus Action', () => {
    const enc = dark();
    expect(turnOptions(enc, 'lira').items).toContainEqual({ item: 'dungeoneer-pack', name: 'Torch', count: 1, cost: 'bonus', lit: true });
    const out = act(enc, item('lira', 'dungeoneer-pack'));
    expect(eventsOf(out.events, 'item')[0]).toMatchObject({ name: 'Torch', lit: false });
    expect(describeCombatEvents(out.events, out.encounter, 'en')).toEqual(['Lira puts out the Torch.']);
    expect(out.encounter.lights).toBeUndefined();
    expect(lights(out.encounter, 'lira', 'a')).toEqual(['dark', 'dark']);
    // The Bonus Action is spent: the Torch waits for the next turn.
    expect(turnOptions(out.encounter, 'lira').items.some((option) => option.item === 'dungeoneer-pack')).toBe(false);
    expect(code(() => act(out.encounter, item('lira', 'dungeoneer-pack')))).toBe('no-bonus-action');
    // A Dwarf sees in the dark and carried its Torch unlit.
    const korgs = turnOf(out.encounter, 'korg');
    expect(turnOptions(korgs, 'korg').items).toContainEqual({ item: 'explorers-pack', name: 'Torch', count: 1, cost: 'bonus', lit: false });
    const lit = act(korgs, item('korg', 'explorers-pack'));
    expect(eventsOf(lit.events, 'item')[0]).toMatchObject({ lit: true });
    expect(describeCombatEvents(lit.events, lit.encounter, 'tr')).toEqual(['Korg Torch yakıyor.']);
    expect(lit.encounter.lights).toEqual([{ source: 'explorers-pack', name: 'Torch', bright: 20, dim: 20, carriedBy: 'korg' }]);
  });

  it('is nothing to use where the light is good', () => {
    const enc = night([on(lira(), 2, 6), on(goblin('a'), 6, 6)], 'bright');
    expect(turnOptions(enc, 'lira').items.some((option) => option.item === 'dungeoneer-pack')).toBe(false);
    expect(code(() => act(enc, item('lira', 'dungeoneer-pack')))).toBe('unknown-item');
  });

  it('shows the enemy it reaches and leaves the rest unseen', () => {
    const enc = dark();
    const [l, a, b, c] = ['lira', 'a', 'b', 'c'].map((id) => who(enc, id)) as [Combatant, Combatant, Combatant, Combatant];
    expect([sees(enc, l, a), sees(enc, l, b), sees(enc, l, c)]).toEqual([true, true, false]);
    expect([obscuredAt(enc, l, a), obscuredAt(enc, l, b), obscuredAt(enc, l, c)]).toEqual(['none', 'lightly', 'heavily']);
    // A wall between a light and a creature keeps the light from it.
    const walled = startEncounter({ zones: ZONES, combatants: [on(lira(), 4, 4), on(goblin('a'), 6, 4)], board: { ...ground(), ground: ground().ground.map((row, y) => (y >= 3 && y <= 5 ? `${row.slice(0, 5)}#${row.slice(6)}` : row)) }, light: 'dark' }, fixedRng([20, 1, 1, 1])).encounter;
    expect(lights(walled, 'a')).toEqual(['dark']);
  });

  it('is in every pack the rule data packs one in', () => {
    for (const [index, glow] of Object.entries(LIGHT_SOURCES)) {
      const thing = findEquipment(index);
      expect(thing, index).toBeDefined();
      if (!thing!.contents) continue;
      const packed = thing!.contents.map((entry) => LIGHT_SOURCES[entry.index]).filter((entry) => entry !== undefined);
      expect(packed.map((entry) => entry.name), index).toContain(glow.name);
      // The pack stands for the light in it that reaches farthest.
      expect(Math.max(...packed.map((entry) => entry.bright + entry.dim)), index).toBe(glow.bright + glow.dim);
    }
  });
});

describe('what the table is shown of a fight in the dark', () => {
  const blinded = (c: Combatant): Combatant => ({ ...c, conditions: [...c.conditions, { id: 'blinded', source: 'a spell' }] });
  const dark = () => night([on(lira(), 2, 6), on(goblin('a'), 6, 6), on(goblin('b'), 13, 2)]);
  const seen = (enc: Encounter, id: string) => combatView(enc).combatants.find((one) => one.id === id)!;

  it('tells the light of every square, and nothing where the light is good', () => {
    const enc = dark();
    const rows = lightRows(enc)!;
    expect(rows).toHaveLength(13);
    // The Torch: 20 feet of Bright Light around its bearer, 20 feet of Dim Light beyond, then the dark.
    expect(rows[6]).toBe('00000001111222');
    // It shines as far to one side as to the other.
    expect(lightRows(night([on(lira(), 7, 6), on(goblin('a'), 9, 6)]))![6]).toBe('11100000000011');
    expect(lightRows(night([on(lira(), 2, 6), on(goblin('a'), 6, 6)], 'dim'))).toEqual(Array.from({ length: 13 }, () => '1'.repeat(14)));
    expect(lightRows(night([on(lira(), 2, 6), on(goblin('a'), 6, 6)], 'bright'))).toBeUndefined();
    expect(combatView(enc)).toMatchObject({ light: 'dark', lit: rows });
    expect(combatView(night([on(lira(), 2, 6), on(goblin('a'), 6, 6)], 'bright'))).not.toHaveProperty('light');
    expect(combatView(night([on(lira(), 2, 6), on(goblin('a'), 6, 6)], 'bright'))).not.toHaveProperty('lit');
  });

  it('tells where each light is, and says at the start who lit one', () => {
    const enc = dark();
    const torch = { source: 'dungeoneer-pack', name: 'Torch', bright: 20, dim: 20, at: { x: 2.5, y: 6.5 }, carriedBy: 'lira' };
    expect(placedLights(enc)).toEqual([torch]);
    expect(combatView(enc).lights).toEqual([torch]);
    expect(combatView(act(enc, item('lira', 'dungeoneer-pack')).encounter)).not.toHaveProperty('lights');
    const started = startEncounter({ zones: ZONES, combatants: [on(lira(), 2, 6), on(pc(hero('korg', 5)), 2, 8), on(goblin('a'), 6, 6)], board: ground(), light: 'dark' }, fixedRng([20, 1, 1, 1, 1, 1]));
    expect(eventsOf(started.events, 'item')).toEqual([{ type: 'item', combatantId: 'lira', item: 'dungeoneer-pack', name: 'Torch', targets: [], lit: true }]);
    expect(describeCombatEvents(started.events, started.encounter, 'en')).toContain('Lira lights a Torch.');
  });

  it('does not tell where an enemy is that nobody of the party can make out', () => {
    const enc = dark();
    expect([outOfSight(enc, who(enc, 'a')), outOfSight(enc, who(enc, 'b')), outOfSight(enc, who(enc, 'lira'))]).toEqual([false, true, false]);
    expect(seen(enc, 'a')).toMatchObject({ at: { x: 6, y: 6 }, feet: 20 });
    expect(seen(enc, 'a')).not.toHaveProperty('unseen');
    expect(seen(enc, 'b')).toMatchObject({ unseen: true, engaged: [], health: 'healthy' });
    expect(seen(enc, 'b')).not.toHaveProperty('at');
    expect(seen(enc, 'b')).not.toHaveProperty('feet');
    // One pair of eyes is enough: the Dwarf sees in the dark, and the whole party is told.
    const withDwarf = night([on(lira(), 2, 6), on(pc(hero('korg', 5)), 2, 8), on(goblin('b'), 13, 2)]);
    expect(seen(withDwarf, 'b')).toMatchObject({ at: { x: 13, y: 2 } });
    // The way it went in the dark stays in the dark; the way of one in the light is told.
    const hers = turnOf(enc, 'b');
    const crept = act(hers, walkTo('b', 12, 3));
    expect(eventsOf(crept.events, 'move')[0]).toHaveProperty('path');
    expect(seenEvents(crept.events, crept.encounter).find((event) => event.type === 'move')).not.toHaveProperty('path');
    const his = act(turnOf(enc, 'a'), walkTo('a', 5, 6));
    expect(seenEvents(his.events, his.encounter).find((event) => event.type === 'move')).toHaveProperty('path');
  });

  it('still tells where an enemy is that went behind a wall, or that a blinded party only hears', () => {
    const blind = night([on(blinded(lira()), 2, 6), on(goblin('a'), 6, 6)]);
    expect(sees(blind, who(blind, 'lira'), who(blind, 'a'))).toBe(false);
    expect(seen(blind, 'a')).toMatchObject({ at: { x: 6, y: 6 } });
    const walled = startEncounter({ zones: ZONES, combatants: [on(lira(), 4, 4), on(goblin('a'), 6, 4)], board: { ...ground(), ground: ground().ground.map((row) => `${row.slice(0, 5)}#${row.slice(6)}`) } }, fixedRng([20, 1, 1, 1])).encounter;
    expect(sees(walled, who(walled, 'lira'), who(walled, 'a'))).toBe(false);
    expect(seen(walled, 'a')).toMatchObject({ at: { x: 6, y: 4 } });
    // An Invisible enemy is in the fight, and nobody knows where.
    const unseen = arena([lira(), { ...ogre(), conditions: [{ id: 'invisible', source: 'invisibility' }] }]);
    expect(seen(unseen, 'o')).toMatchObject({ unseen: true });
    expect(seen(unseen, 'lira')).toHaveProperty('at');
  });
});

describe('the lights of spells', () => {
  const tavi = () => pc(custom('tavi', 5, { cantrips: ['light', 'dancing-lights'], prepared: [[1, 'fog-cloud'], [3, 'darkvision'], [3, 'see-invisibility'], [5, 'dispel-magic']] }));

  it('Light shines from the creature touched, Dancing Lights dimly where they hover', () => {
    const enc = night([on(tavi(), 2, 6), on(pc(hero('korg', 5)), 3, 6), on(goblin('a'), 7, 6), on(goblin('b'), 12, 2)]);
    expect(enc.lights, 'an Elf and a Dwarf carry no lit Torch').toBeUndefined();
    const touched = act(enc, cast('tavi', 'light', { targets: ['korg'] })).encounter;
    expect(touched.lights).toEqual([{ source: 'light', name: 'Light', bright: 20, dim: 20, carriedBy: 'korg', casterId: 'tavi', castLevel: 0 }]);
    expect(lights(touched, 'korg', 'a', 'b')).toEqual(['bright', 'bright', 'dark']);
    // Cast again, the first light goes out.
    const again = act(round(touched, 'tavi'), cast('tavi', 'light', { targets: ['tavi'] })).encounter;
    expect(again.lights!.map((light) => light.carriedBy)).toEqual(['tavi']);
    const hover = act(round(again, 'tavi'), cast('tavi', 'dancing-lights', { at: mid(12, 2) })).encounter;
    expect(lights(hover, 'b')).toEqual(['dim']);
    expect(who(hover, 'tavi').concentration).toBe('dancing-lights');
    const kept = act(round(hover, 'tavi'), cast('tavi', 'darkvision', { targets: ['tavi'], slotLevel: 2 })).encounter;
    expect(who(kept, 'tavi').concentration, 'Darkvision asks for none').toBe('dancing-lights');
    // They go out with the Concentration that holds them; the Light of the cantrip needs none.
    const fogged = act(round(hover, 'tavi'), cast('tavi', 'fog-cloud', { at: mid(7, 6), slotLevel: 1 })).encounter;
    expect(fogged.lights!.map((light) => light.source)).toEqual(['light']);
  });

  it('Dispel Magic puts out the light of the caster it is cast on', () => {
    const enc = night([on(tavi(), 2, 6), on(ogre(), 6, 6)]);
    const lit: Encounter = { ...enc, lights: [{ source: 'light', name: 'Light', bright: 20, dim: 20, carriedBy: 'o', casterId: 'o', castLevel: 0 }] };
    expect(lights(lit, 'tavi')).toEqual(['bright']);
    expect(act(lit, cast('tavi', 'dispel-magic', { targets: ['o'], slotLevel: 3 })).encounter.lights).toBeUndefined();
  });

  it('Darkvision lends 150 feet of it, and outlasts the fight', () => {
    const enc = night([on(tavi(), 2, 6), on(pc({ ...hero('lira', 5), inventory: [] }), 3, 6), on(goblin('a'), 12, 6)]);
    const [l, a] = [who(enc, 'lira'), who(enc, 'a')];
    expect([senseFeet(l, 'darkvision'), obscuredAt(enc, l, a)]).toEqual([0, 'heavily']);
    const given = act(enc, cast('tavi', 'darkvision', { targets: ['lira'], slotLevel: 2 })).encounter;
    expect([senseFeet(who(given, 'lira'), 'darkvision'), obscuredAt(given, who(given, 'lira'), who(given, 'a'))]).toEqual([150, 'lightly']);
    const after = applyCombatant(hero('lira', 5), who(given, 'lira'));
    expect(after.longEffects).toContainEqual({ id: 'darkvision' });
    expect(senseFeet(pc(after), 'darkvision')).toBe(150);
    // With eyes for the dark, the Torch stays in the pack at the next fight.
    expect(night([on(pc(after), 2, 6), on(goblin('a'), 6, 6)]).lights).toBeUndefined();
  });

  it('See Invisibility sees whom a spell hid, not whoever hides', () => {
    const invisible = (c: Combatant): Combatant => ({ ...c, conditions: [...c.conditions, { id: 'invisible', source: 'invisibility' }] });
    const hidden = (c: Combatant): Combatant => ({ ...c, conditions: [...c.conditions, { id: 'invisible', source: 'hidden', stealth: 18 }] });
    const enc = night([on(tavi(), 2, 6), on(invisible(ogre()), 6, 6), on(hidden(goblin('a')), 6, 9)], 'bright');
    const sight = (of: Encounter) => ['o', 'a'].map((id) => sees(of, who(of, 'tavi'), who(of, id)));
    expect(sight(enc)).toEqual([false, false]);
    const seeing = act(enc, cast('tavi', 'see-invisibility', { slotLevel: 2 })).encounter;
    expect(sight(seeing)).toEqual([true, false]);
    // True Seeing does as much, and sees in any Darkness besides.
    const maren = pc(knowing(hero('maren', 11), 'true-seeing'));
    const truly = act(night([on(maren, 2, 6), on(lira(), 3, 6), on(invisible(ogre()), 12, 6)]), cast('maren', 'true-seeing', { targets: ['lira'], slotLevel: 6 })).encounter;
    expect(senseFeet(who(truly, 'lira'), 'truesight')).toBe(120);
    expect([sees(truly, who(truly, 'lira'), who(truly, 'o')), obscuredAt(truly, who(truly, 'lira'), who(truly, 'o'))]).toEqual([true, 'none']);
  });
});

describe('fog', () => {
  const tavi = () => pc(knowing(hero('tavi', 5), 'fog-cloud', 'hold-person', 'fireball'));
  /** Tavi's Fog Cloud lies over the Ogre; Lira stands outside it, a Bat with Blindsight too. */
  const fog = () => {
    const enc = night([on(tavi(), 1, 6), on(lira(), 1, 8), on(ogre(), 9, 6), on(monster('bat', 'b', 'near'), 3, 3)], 'bright');
    return act(enc, cast('tavi', 'fog-cloud', { at: { x: 10, y: 7 }, slotLevel: 1 })).encounter;
  };

  it('hides whoever stands in it from every eye, and everything from whoever stands in it', () => {
    const enc = fog();
    expect(lastingAreas(enc)).toMatchObject([{ source: 'fog-cloud', veil: 'fog', who: 'all' }]);
    expect(lastingAreas(enc)[0]!.damageType).toBeUndefined();
    const [t, l, o, b] = ['tavi', 'lira', 'o', 'b'].map((id) => who(enc, id)) as [Combatant, Combatant, Combatant, Combatant];
    expect([sees(enc, t, o), sees(enc, o, t), sees(enc, t, l)]).toEqual([false, false, true]);
    expect([concealedFrom(enc, l, o), obscuredAt(enc, l, o), obscuredAt(enc, o, l)]).toEqual([true, 'heavily', 'heavily']);
    // Blindsight needs no eyes.
    expect(sees(enc, b, o)).toBe(true);
    // Nobody is harmed by standing in fog.
    const turn = act(turnOf(enc, 'o'), { type: 'end_turn', actorId: 'o' });
    expect(eventsOf(turn.events, 'save')).toEqual([]);
    expect(canHideAt(enc, o), 'a Heavily Obscured place is one to hide in').toBe(true);
  });

  it('stops the spell that needs a target in sight, and no area', () => {
    const enc = round(fog(), 'tavi');
    expect(code(() => act(enc, cast('tavi', 'hold-person', { targets: ['o'], slotLevel: 2 })))).toBe('unseen-target');
    expect(turnOptions(enc, 'tavi').spells.find((spell) => spell.spell === 'hold-person')!.targets).not.toContain('o');
    const burnt = act(enc, cast('tavi', 'fireball', { at: { x: 10, y: 7 }, slotLevel: 3 }), d20s([2], 3));
    expect(eventsOf(burnt.events, 'damage').map((event) => event.targetId)).toEqual(['o']);
  });

  it('leaves an attack into it neither better nor worse: nobody sees anybody', () => {
    const enc = night([on(tavi(), 1, 6), on(lira(), 8, 6), on(ogre(), 9, 6)], 'bright');
    const fogged = turnOf(act(enc, cast('tavi', 'fog-cloud', { at: { x: 10, y: 7 }, slotLevel: 1 })).encounter, 'lira');
    const roll = eventsOf(act(fogged, hit('lira', 'o', 'greatsword'), d20s([12, 12])).events, 'attack')[0]!.roll;
    expect(roll).toMatchObject({ mode: 'normal', advantage: ['unseen attacker'], disadvantage: ['unseen target'] });
  });
});

describe('the Darkness of a spell', () => {
  const zehra = (level = 5) => pc(knowing(hero('zehra', level), 'darkness'));
  /** Zehra's Darkness lies over the Goblin at (9, 6); Zehra, a Dwarf with Darkvision, stands outside it. */
  const dark = (others: Combatant[] = [], level = 5) => {
    const enc = night([on(zehra(level), 2, 6), on(goblin('g'), 9, 6), ...others], 'bright');
    return act(enc, cast('zehra', 'darkness', { at: mid(9, 6), slotLevel: who(enc, 'zehra').sheet!.spellcasting!.slotsMax.length })).encounter;
  };

  it('is one Darkvision does not see into, and Truesight does', () => {
    const enc = dark();
    const [z, g] = [who(enc, 'zehra'), who(enc, 'g')];
    expect(lastingAreas(enc)).toMatchObject([{ source: 'darkness', veil: 'darkness' }]);
    expect([senseFeet(z, 'darkvision'), sees(enc, z, g), sees(enc, g, z), obscuredAt(enc, z, g)]).toEqual([120, false, false, 'heavily']);
    expect(inShadow(enc, g)).toBe(true);
    expect(inShadow(enc, z)).toBe(false);
    const seer: Combatant = { ...z, effects: [...z.effects, { id: 'true-seeing', sourceId: 'zehra' }] };
    expect([sees(enc, seer, g), obscuredAt(enc, seer, g)]).toEqual([true, 'none']);
  });

  it('lets the Monk who made it with Shadow Arts see in it', () => {
    const suna = pc(hero('suna-shadow', 5));
    const enc = night([on(suna, 2, 6), on(goblin('g'), 9, 6), on(lira(), 2, 8)], 'bright');
    const made = act(enc, cast('suna-shadow', 'darkness', { at: mid(9, 6), free: true })).encounter;
    expect(lastingAreas(made)).toMatchObject([{ source: 'darkness', casterId: 'suna-shadow' }]);
    expect([sees(made, who(made, 'suna-shadow'), who(made, 'g')), sees(made, who(made, 'lira'), who(made, 'g'))]).toEqual([true, false]);
  });

  it('lets the Shadow Sorcerer see in its own, while whoever stands in it sees nobody', () => {
    const kaan = () => pc(hero('kaan-shadow', 5));
    const start = night([on(kaan(), 2, 6), on(goblin('g'), 9, 6), on(lira(), 2, 8), on(ogre(), 9, 7)], 'bright');
    const made = act(start, cast('kaan-shadow', 'darkness', { at: mid(9, 6), slotLevel: 2 })).encounter;
    const [k, g, l] = [who(made, 'kaan-shadow'), who(made, 'g'), who(made, 'lira')];
    expect([sees(made, k, g), obscuredAt(made, k, g), sees(made, l, g)]).toEqual([true, 'none', false]);
    // From the inside nobody makes out the party, nor the one beside it.
    expect([sees(made, g, k), sees(made, g, l), sees(made, g, who(made, 'o'))]).toEqual([false, false, false]);
    // One of the party sees it, so the table is told where it stands.
    expect(combatView(made).combatants.find((one) => one.id === 'g')).toMatchObject({ at: { x: 9, y: 6 } });
    const shot = eventsOf(act(turnOf(turnOf(made, 'g'), 'kaan-shadow'), cast('kaan-shadow', 'fire-bolt', { targets: ['g'] }), d20s([12, 12])).events, 'attack')[0]!.roll;
    expect(shot).toMatchObject({ mode: 'advantage', advantage: ['unseen attacker'], disadvantage: [] });
    const back = eventsOf(act(turnOf(made, 'g'), hit('g', 'kaan-shadow', 'shortbow'), d20s([2, 2])).events, 'attack')[0]!.roll;
    expect(back).toMatchObject({ mode: 'disadvantage', advantage: [], disadvantage: ['unseen target'] });
    // The Darkness of somebody else is as dark to it as to anyone.
    const others = act(night([on(zehra(), 2, 6), on(kaan(), 2, 8), on(goblin('g'), 9, 6)], 'bright'), cast('zehra', 'darkness', { at: mid(9, 6), slotLevel: 3 })).encounter;
    expect(sees(others, who(others, 'kaan-shadow'), who(others, 'g'))).toBe(false);
  });

  it('puts out the lights of cantrips it falls on, and ends with Daylight', () => {
    const tavi = pc(custom('tavi', 5, { cantrips: ['light', 'dancing-lights'] }));
    const maren = pc(knowing(hero('maren', 5), 'daylight'));
    const start = night([on(tavi, 1, 6), on(zehra(), 2, 6), on(maren, 2, 8), on(goblin('g'), 9, 6)], 'dim');
    const lit = act(start, cast('tavi', 'dancing-lights', { at: mid(9, 4) })).encounter;
    expect([lit.lights!.length, who(lit, 'tavi').concentration]).toEqual([1, 'dancing-lights']);
    const darkened = act(turnOf(lit, 'zehra'), cast('zehra', 'darkness', { at: mid(9, 6), slotLevel: 3 }));
    expect(darkened.encounter.lights).toBeUndefined();
    expect(who(darkened.encounter, 'tavi').concentration).toBeUndefined();
    expect(eventsOf(darkened.events, 'concentration')).toMatchObject([{ combatantId: 'tavi', spell: 'dancing-lights', kept: false }]);
    // Daylight, a level 3 spell, ends a Darkness cast with a slot of level 3 or lower.
    const day = act(turnOf(darkened.encounter, 'maren'), cast('maren', 'daylight', { at: mid(8, 6), slotLevel: 3 }));
    expect(day.encounter.hazards ?? []).toEqual([]);
    expect(who(day.encounter, 'zehra').concentration).toBeUndefined();
    expect(day.encounter.lights).toMatchObject([{ source: 'daylight', bright: 60, dim: 60 }]);
    expect(lights(day.encounter, 'g', 'tavi')).toEqual(['bright', 'bright']);
  });

  it('stands against Daylight when it was cast with a higher slot', () => {
    const maren = pc(knowing(hero('maren', 5), 'daylight'));
    const enc = dark([on(maren, 2, 8)], 7);
    expect(enc.hazards![0]!.castLevel).toBe(4);
    const day = act(turnOf(enc, 'maren'), cast('maren', 'daylight', { at: mid(8, 6), slotLevel: 3 })).encounter;
    expect(day.hazards!.map((hazard) => hazard.spell)).toEqual(['darkness']);
    expect(sees(day, who(day, 'maren'), who(day, 'g'))).toBe(false);
  });
});

describe('Silence', () => {
  /** Maren's Silence lies over Kaan and the Ogre next to him; Maren and Tavi stand outside it. */
  const silent = () => {
    const kaan = pc(knowing(hero('kaan', 5), 'hypnotic-pattern'));
    const enc = night([on(pc(knowing(hero('maren', 5), 'silence')), 1, 6), on(kaan, 9, 6), on(pc(knowing(hero('tavi', 5), 'shatter')), 1, 8), on(ogre(), 10, 6)], 'bright');
    enc.combatants.kaan!.sheet!.metamagic = ['subtle-spell', 'quickened-spell'];
    return act(enc, cast('maren', 'silence', { at: { x: 10, y: 7 }, slotLevel: 2 })).encounter;
  };

  it('lets no spell be spoken in it', () => {
    const enc = turnOf(silent(), 'kaan');
    expect(lastingAreas(enc)).toMatchObject([{ source: 'silence', veil: 'silence' }]);
    expect(code(() => act(enc, cast('kaan', 'fire-bolt', { targets: ['o'] })))).toBe('silenced');
    expect(spells(enc, 'kaan')).not.toContain('fire-bolt');
    // Hypnotic Pattern has no Verbal component.
    expect(spells(enc, 'kaan')).toContain('hypnotic-pattern');
    expect(code(() => act(enc, cast('kaan', 'hypnotic-pattern', { at: { x: 11, y: 7 }, slotLevel: 3 }), d20s([2], 1)))).toBe('no error');
    // Subtle Spell casts without the words.
    const subtle = act(enc, cast('kaan', 'fire-bolt', { targets: ['o'], metamagic: ['subtle-spell'] }), d20s([15, 15], 4));
    expect(eventsOf(subtle.events, 'attack')).toHaveLength(1);
    // Outside it the words carry.
    expect(spells(turnOf(enc, 'tavi'), 'tavi')).toContain('fire-bolt');
  });

  it('keeps Thunder damage out', () => {
    const enc = turnOf(silent(), 'tavi');
    const boom = act(enc, cast('tavi', 'shatter', { at: { x: 11, y: 7 }, slotLevel: 2 }), d20s([2, 2], 4));
    const dealt = eventsOf(boom.events, 'damage');
    expect(dealt.map((event) => [event.targetId, event.amount])).toEqual(expect.arrayContaining([['o', 0]]));
    expect(dealt.every((event) => event.amount === 0)).toBe(true);
  });

  it('keeps a monster that casts from its spells', () => {
    const enc = night([on(pc(knowing(hero('maren', 5), 'silence')), 1, 6), on(monster('mage', 'm', 'near'), 10, 6)], 'bright');
    // The Mage tries to undo the casting with Counterspell; Maren's Constitution save holds.
    const hushed = turnOf(act(enc, cast('maren', 'silence', { at: { x: 10, y: 7 }, slotLevel: 2 }), d20s([19])).encounter, 'm');
    expect(lastingAreas(hushed)).toMatchObject([{ source: 'silence' }]);
    const dice = () => d20s(Array.from({ length: 12 }, () => 10), 3);
    expect(eventsOf(autoTurn(hushed, dice()).events, 'spell')).toEqual([]);
    // Where it can speak, it casts.
    expect(eventsOf(autoTurn(turnOf(enc, 'm'), dice()).events, 'spell').length).toBeGreaterThan(0);
  });
});

describe('Pass without Trace', () => {
  it('adds 10 to the Stealth of the caster and of the friends near it', () => {
    const yaren = pc(knowing(hero('yaren', 5), 'pass-without-trace'));
    const enc = arena([yaren, pc(hero('doran', 5)), ogre()], { canHide: true });
    const hide = (of: Encounter) => stealthOf(act(turnOf(of, 'doran'), { type: 'action', actorId: 'doran', action: 'hide' }, d20s([10])).encounter.combatants.doran!);
    const plain = hide(enc)!;
    const traceless = act(enc, cast('yaren', 'pass-without-trace', { slotLevel: 2 })).encounter;
    expect(who(traceless, 'yaren').concentration).toBe('pass-without-trace');
    expect(hide(traceless)).toBe(plain + 10);
  });
});

describe('eyes made for the dark', () => {
  const sighted = (c: Combatant): Combatant => ({ ...c, sheet: { ...c.sheet!, invocations: [...c.sheet!.invocations, { id: 'devils-sight' }] } });
  const zehra = () => pc(knowing(hero('zehra', 5), 'darkness'));
  /** Zehra's Darkness lies over whoever stands at (9, 6); Zehra stands outside it. */
  const darkened = (inIt: Combatant, others: Combatant[] = []) => {
    const enc = night([on(zehra(), 2, 6), on(inIt, 9, 6), ...others], 'bright');
    return act(enc, cast('zehra', 'darkness', { at: mid(9, 6), slotLevel: 3 })).encounter;
  };

  it("Devil's Sight sees in the dark as in Bright Light, and into the Darkness of a spell", () => {
    const enc = darkened(goblin('g'));
    const [z, g] = [who(enc, 'zehra'), who(enc, 'g')];
    expect([sees(enc, z, g), obscuredAt(enc, z, g)]).toEqual([false, 'heavily']);
    expect([sees(enc, sighted(z), g), obscuredAt(enc, sighted(z), g)]).toEqual([true, 'none']);
    // In the plain dark too, where Darkvision would leave it Dim Light.
    const cave = night([on(lira(), 2, 6), on(goblin('g'), 12, 6)]);
    expect(obscuredAt(cave, who(cave, 'lira'), who(cave, 'g'))).toBe('heavily');
    expect(obscuredAt(cave, sighted(who(cave, 'lira')), who(cave, 'g'))).toBe('none');
    expect(obscuredAt(cave, who(cave, 'g'), who(cave, 'lira'))).toBe('none');
  });

  it("lets a devil's Darkvision reach through the Darkness of a spell", () => {
    const enc = darkened(monster('bearded-devil', 'd', 'near'), [on(goblin('g'), 9, 8)]);
    const [z, d, g] = [who(enc, 'zehra'), who(enc, 'd'), who(enc, 'g')];
    expect(d.passives).toMatchObject({ unimpeded: true });
    expect([sees(enc, d, z), sees(enc, g, z), sees(enc, z, d)]).toEqual([true, false, false]);
  });

  it('Umbral Sight gives 60 feet of Darkvision and hides the Gloom Stalker in the dark from Darkvision', () => {
    const nira = () => pc(hero('nira-gloom', 5));
    expect([senseFeet(nira(), 'darkvision'), senseFeet(pc(hero('nira', 5)), 'darkvision')]).toEqual([60, 0]);
    // She sees in the dark now, and brought no light into it.
    const enc = night([on(nira(), 2, 6), on(goblin('g'), 6, 6)]);
    const [n, g] = [who(enc, 'nira-gloom'), who(enc, 'g')];
    expect(enc.lights).toBeUndefined();
    expect([senseFeet(g, 'darkvision'), sees(enc, n, g), sees(enc, g, n), concealedFrom(enc, g, n)]).toEqual([60, true, false, true]);
    expect(eventsOf(act(enc, hit('nira-gloom', 'g', 'longbow'), d20s([12, 12])).events, 'attack')[0]!.roll).toMatchObject({ advantage: ['unseen attacker'] });
    // Blindsight needs no light, and a torch beside her shows her to everyone.
    expect(sees(enc, { ...g, senses: { ...g.senses, blindsight: 30 } }, n)).toBe(true);
    const lit = night([on(nira(), 2, 6), on(lira(), 2, 7), on(goblin('g'), 6, 6)]);
    expect(sees(lit, who(lit, 'g'), who(lit, 'nira-gloom'))).toBe(true);
    // In Dim Light she is only Lightly Obscured, as anyone.
    const dusk = night([on(nira(), 2, 6), on(goblin('g'), 6, 6)], 'dim');
    expect(sees(dusk, who(dusk, 'g'), who(dusk, 'nira-gloom'))).toBe(true);
  });

  it('Eyes of the Dark gives 120 feet of Darkvision and 10 feet of Blindsight, Shadow Arts 60 feet of Darkvision', () => {
    const kaan = pc(hero('kaan-shadow', 5));
    expect([senseFeet(kaan, 'darkvision'), senseFeet(kaan, 'blindsight'), senseFeet(pc(hero('kaan', 5)), 'blindsight')]).toEqual([120, 10, 0]);
    expect(senseFeet(pc(hero('suna-shadow', 5)), 'darkvision') - senseFeet(pc(hero('suna', 5)), 'darkvision')).toBe(60);
  });

  it('Naturally Stealthy lets a Halfling hide behind someone a size larger', () => {
    const melis = () => pc(hero('melis', 5));
    const behind = night([on(melis(), 5, 6), on(lira(), 6, 6), on(goblin('g'), 10, 6)], 'bright');
    expect(who(behind, 'melis').sheet!.traits).toContain('naturally-stealthy');
    expect(canHideAt(behind, who(behind, 'melis'))).toBe(true);
    // Nobody in between, or somebody no bigger than she is.
    const apart = night([on(melis(), 5, 6), on(lira(), 6, 2), on(goblin('g'), 10, 6)], 'bright');
    expect(canHideAt(apart, who(apart, 'melis'))).toBe(false);
    const small = night([on(melis(), 5, 6), on(pc(hero('kaan', 5)), 6, 6), on(goblin('g'), 10, 6)], 'bright');
    expect(canHideAt(small, who(small, 'melis'))).toBe(false);
    // A Human behind the same back has nowhere to hide.
    const human = night([on(pc(hero('nira', 5)), 5, 6), on(lira(), 6, 6), on(goblin('g'), 10, 6)], 'bright');
    expect(canHideAt(human, who(human, 'nira'))).toBe(false);
  });

  it('Stonecunning gives a Dwarf Tremorsense, which feels where an unseen enemy stands', () => {
    const unseen = { ...ogre(), conditions: [{ id: 'invisible' as const, source: 'invisibility' }] };
    const enc = night([on(pc(hero('korg', 5)), 2, 6), on(unseen, 8, 6)], 'bright');
    expect(turnOptions(enc, 'korg').features).toContainEqual({ feature: 'stonecunning', cost: 'bonus', uses: 3 });
    expect(combatView(enc).combatants.find((one) => one.id === 'o')).toMatchObject({ unseen: true });
    const felt = act(enc, { type: 'feature', actorId: 'korg', feature: 'stonecunning' }).encounter;
    expect([senseFeet(who(felt, 'korg'), 'tremorsense'), who(felt, 'korg').resources!['stonecunning']]).toEqual([60, 2]);
    expect(combatView(felt).combatants.find((one) => one.id === 'o')).toMatchObject({ at: { x: 8, y: 6 } });
    // It still does not see the Ogre: the attack has Disadvantage.
    expect(sees(felt, who(felt, 'korg'), who(felt, 'o'))).toBe(false);
    expect(turnOptions(felt, 'korg').features.some((option) => option.feature === 'stonecunning')).toBe(false);
    expect(code(() => act(round(felt, 'korg'), { type: 'feature', actorId: 'korg', feature: 'stonecunning' }))).toBe('already-active');
    expect(turnOptions(night([on(lira(), 2, 6), on(ogre(), 8, 6)], 'bright'), 'lira').features.some((option) => option.feature === 'stonecunning')).toBe(false);
  });
});

describe('sunlight', () => {
  const maren = () => pc(knowing(hero('maren', 5), 'daylight'));
  /** Maren's Daylight shines from between her and the monster at (7, 6). */
  const day = (foe: Combatant) => {
    const enc = night([on(maren(), 2, 6), on(foe, 7, 6)], 'bright');
    return { before: enc, after: act(enc, cast('maren', 'daylight', { at: mid(5, 6), slotLevel: 3 })).encounter };
  };
  const rollOf = (enc: Encounter, attacker: string, weapon: string) => eventsOf(act(turnOf(enc, attacker), hit(attacker, 'maren', weapon), d20s([12, 12])).events, 'attack')[0]!.roll;

  it('is the light of Daylight, and gives a Kobold Disadvantage on attack rolls', () => {
    const { before, after } = day(monster('kobold-warrior', 'k', 'near'));
    expect(who(before, 'k').passives).toMatchObject({ sunlight: 'sensitivity' });
    expect([inSunlight(before, who(before, 'k')), inSunlight(after, who(after, 'k'))]).toEqual([false, true]);
    expect(rollOf(before, 'k', 'Dagger').disadvantage).toEqual([]);
    expect(rollOf(after, 'k', 'Dagger').disadvantage).toEqual(['Sunlight Sensitivity']);
    // Its saving throws are as they were; a Goblin minds no sun.
    const goblins = day(goblin('k')).after;
    expect(rollOf(goblins, 'k', 'Scimitar').disadvantage).toEqual([]);
  });

  it('weakens a Shadow in every D20 Test, saving throws too', () => {
    const { before, after } = day(monster('shadow', 's', 'near'));
    expect(who(after, 's').passives).toMatchObject({ sunlight: 'weakness' });
    expect(rollOf(after, 's', 'Draining Swipe').disadvantage).toEqual(['Sunlight Weakness']);
    const saved = (enc: Encounter) => eventsOf(act(round(enc, 'maren'), cast('maren', 'sacred-flame', { targets: ['s'] }), d20s([12, 12])).events, 'save')[0]!.roll!;
    expect(saved(before).disadvantage).toEqual([]);
    expect(saved(after).disadvantage).toEqual(['Sunlight Weakness']);
  });
});
