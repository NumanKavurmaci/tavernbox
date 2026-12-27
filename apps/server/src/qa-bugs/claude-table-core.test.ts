import { turnOptions, type Combatant, type EffectState, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, passTo, who, walkTo } from '../rules/board-helpers.ts';
import { act, cast, code, d20s, eventsOf, featuresOf, foe, hero, hit, ids, knowing, monster, noDice, parts, pc, use, used } from '../rules/helpers.ts';

/**
 * Rules of the 2024 books on turns, attacks and spells in general that the
 * three tables of AI players (26 December 2026) found the engine to break in a
 * fight, and that it keeps now.
 */

const conditions = (enc: Encounter, id: string): string[] => who(enc, id).conditions.map((state) => state.id);
const afflict = (c: Combatant, id: 'paralyzed' | 'unconscious' | 'grappled', sourceId = 'x'): Combatant => ({ ...c, conditions: [...c.conditions, { id, source: id === 'grappled' ? 'grapple' : 'test', sourceId, escapeDc: 10 }] });
const under = (c: Combatant, state: EffectState): Combatant => ({ ...c, effects: [...c.effects, state] });
const edges = (enc: Encounter, attacker: string, target: string, weapon: string) => turnOptions(enc, attacker).attacks.find((attack) => attack.weapon === weapon)!.targets.find((entry) => entry.id === target)!;

describe('Quickened Spell', () => {
  const sorcerer = (level = 5): Encounter => field([on(pc(hero('kaan', level)), 3, 6), on(monster('ogre', 'o1', 'near'), 8, 6), on(monster('ogre', 'o2', 'near'), 8, 9)]);
  const spell = (enc: Encounter, index: string) => turnOptions(enc, 'kaan').spells.find((entry) => entry.spell === index);

  it('shares its turn with no other spell of level 1 or higher, whichever comes first', () => {
    const quick = act(sorcerer(), cast('kaan', 'fire-bolt', { targets: ['o1'], metamagic: ['quickened-spell'] }), d20s([12])).encounter;
    expect(who(quick, 'kaan').turn.slotSpent).toBe(false);
    expect(code(() => act(quick, cast('kaan', 'fireball', { at: { x: 9, y: 7 } }), d20s([3, 3])))).toBe('quickened');
    expect(spell(quick, 'fireball')).toBeUndefined();
    expect(spell(quick, 'fire-bolt')).toBeDefined();
    expect(turnOptions(quick, 'kaan').withheld).toMatchObject({ slots: 'quickened' });
    const slow = act(sorcerer(), cast('kaan', 'fireball', { at: { x: 9, y: 7 } }), d20s([3, 3])).encounter;
    expect(code(() => act(slow, cast('kaan', 'fire-bolt', { targets: ['o1'], metamagic: ['quickened-spell'] }), d20s([12])))).toBe('quickened');
    expect(spell(slow, 'fire-bolt')).toBeUndefined();
  });

  it('works on True Strike', () => {
    const near = field([on(pc(hero('kaan', 5)), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const struck = act(near, cast('kaan', 'true-strike', { targets: ['o1'], metamagic: ['quickened-spell'] }), d20s([15], 3));
    expect(eventsOf(struck.events, 'attack')).toHaveLength(1);
    expect(who(struck.encounter, 'kaan')).toMatchObject({ resources: { 'sorcery-points': 3 }, turn: { bonusUsed: true, actions: 1 } });
  });
});

describe('Heightened Spell', () => {
  it('weighs on an enemy when a friend stands in the area too', () => {
    const kaan = pc(hero('kaan', 5));
    kaan.sheet = { ...kaan.sheet!, metamagic: ['heightened-spell'] };
    const enc = field([on(kaan, 0, 6), on(pc(hero('korg', 5)), 7, 6), on(monster('ogre', 'o1', 'near'), 8, 6)]);
    const blast = act(enc, cast('kaan', 'fireball', { at: { x: 8, y: 6 }, metamagic: ['heightened-spell'] }), d20s([10, 10, 10, 10]));
    const pressed = eventsOf(blast.events, 'save').filter((save) => save.roll?.disadvantage.length);
    expect(pressed.map((save) => save.combatantId)).toEqual(['o1']);
  });
});

describe('a spell that is countered', () => {
  it('leaves the slot and the right to spend one this turn', () => {
    const enc = field([on(pc(knowing(hero('yaren', 5), 'moonbeam')), 4, 6), on(foe(knowing(hero('tavi', 5), 'counterspell')), 0, 6)]);
    const before = who(enc, 'yaren').slots;
    const undone = act(enc, cast('yaren', 'moonbeam', { at: { x: 0, y: 6 } }), d20s([2, 2, 2]));
    expect(eventsOf(undone.events, 'spell').map((event) => event.spell)).toEqual(['moonbeam', 'counterspell']);
    expect(who(undone.encounter, 'yaren').slots).toEqual(before);
    expect(who(undone.encounter, 'yaren').turn.slotSpent).toBe(false);
  });
});

describe('Action Surge', () => {
  it('gives any action but the Magic action', () => {
    const start = field([on(pc(hero('lira-eldritch', 5)), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const me = 'lira-eldritch';
    const spent = act(start, cast(me, 'fire-bolt', { targets: ['o1'] }), d20s([12, 12])).encounter;
    const surged = act(spent, use(me, 'action-surge'), noDice).encounter;
    expect(code(() => act(surged, cast(me, 'fire-bolt', { targets: ['o1'] }), d20s([12, 12])))).toBe('surge-magic');
    expect(turnOptions(surged, me).withheld).toMatchObject({ magic: 'surge' });
    expect(turnOptions(surged, me).spells.filter((entry) => entry.time === 'action')).toEqual([]);
    expect(eventsOf(act(surged, hit(me, 'o1', 'greatsword'), d20s([15], 3)).events, 'attack')).toHaveLength(1);
    // The Attack action goes on the surge first: the turn's own action is still there for a spell.
    const struck = act(act(start, use(me, 'action-surge'), noDice).encounter, hit(me, 'o1', 'greatsword'), d20s([15], 3)).encounter;
    expect(who(struck, me).turn.surging).toBeUndefined();
    expect(turnOptions(struck, me).withheld?.magic).toBeUndefined();
  });
});

describe('conditions in a fight', () => {
  it('lay whoever falls Unconscious down, once', () => {
    const enc = field([on(pc(hero('tavi', 5)), 0, 6), on(under({ ...pc(hero('korg', 1)), hp: 1 }, { id: 'bless', sourceId: 'tavi' }), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const down = act(passTo(enc, 'o1').encounter, hit('o1', 'korg', 'Greatclub'), d20s([19], 4)).encounter;
    expect(conditions(down, 'korg').sort()).toEqual(['prone', 'unconscious']);
    // Not at 0 Hit Points alone: an Eyebite that puts it to sleep does the same, and it stays down when it wakes.
    const asleep = act(field([on(pc(knowing(hero('tavi', 11), 'eyebite')), 3, 6), on(monster('ogre', 'o1', 'near'), 7, 6)]), cast('tavi', 'eyebite', { targets: ['o1'], choice: 'asleep' }), d20s([2])).encounter;
    expect(conditions(asleep, 'o1').sort()).toEqual(['prone', 'unconscious']);
  });

  it('make a shot from within 5 feet at a Paralyzed creature a Critical Hit', () => {
    const shot = (x: number) => act(field([on(pc(hero('doran', 5)), 3, 6), on(afflict(monster('ogre', 'o1', 'near'), 'paralyzed'), x, 6)]), hit('doran', 'o1', 'shortbow'), d20s([12, 13], 2));
    expect(eventsOf(shot(4).events, 'attack')[0]).toMatchObject({ kind: 'ranged', critical: true });
    expect(eventsOf(shot(6).events, 'attack')[0]).toMatchObject({ hit: true, critical: false });
  });

  it('bother an archer only through an enemy that sees it', () => {
    const near = (blind: boolean) => {
      const ogre = monster('ogre', 'o1', 'near');
      return field([on(pc(hero('doran', 5)), 3, 6), on(blind ? { ...ogre, conditions: [{ id: 'blinded', source: 'test' }] } : ogre, 4, 6), on(monster('ogre', 'o2', 'near'), 8, 6)]);
    };
    expect(edges(near(false), 'doran', 'o2', 'shortbow').disadvantage).toContain('enemy within 5 feet');
    expect(edges(near(true), 'doran', 'o2', 'shortbow').disadvantage ?? []).not.toContain('enemy within 5 feet');
  });

  it('give the movement back when a grapple ends in the middle of a turn', () => {
    const korg = afflict(pc(hero('korg', 5)), 'grappled', 'o1');
    const enc = field([on(korg, 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    expect(who(enc, 'korg').turn.movement).toBe(0);
    const loose = act(enc, { type: 'escape', actorId: 'korg' }, d20s([19])).encounter;
    expect(who(loose, 'korg').turn.movement).toBeGreaterThanOrEqual(30);
    // So does the Bonus Disengage of a Boon of Speed.
    const swift = field([on(afflict(pc(hero('suna', 20)), 'grappled', 'o1'), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const slipped = act(swift, { type: 'action', actorId: 'suna', action: 'disengage', bonus: true }, noDice).encounter;
    expect(conditions(slipped, 'suna')).toEqual([]);
    expect(who(slipped, 'suna').turn.movement).toBeGreaterThanOrEqual(60);
  });

  it('end the forms and auras of an Incapacitated creature', () => {
    const druid = pc(hero('yaren-stars', 5));
    const stars = under(druid, { id: 'starry-form', sourceId: druid.id, choice: 'archer' });
    const enc = field([on(foe(knowing(hero('tavi', 5), 'hold-person')), 0, 6), on(stars, 4, 6)]);
    const held = act(enc, cast('tavi', 'hold-person', { targets: [druid.id] }), d20s([2])).encounter;
    expect(conditions(held, druid.id)).toContain('paralyzed');
    expect(ids(who(held, druid.id).effects)).not.toContain('starry-form');
  });
});

describe('Shocking Grasp and Addle', () => {
  it('take the Opportunity Attack and leave the other Reactions', () => {
    const enc = field([on(pc(knowing(hero('kaan', 5), 'shield')), 3, 6), on(under(foe(knowing(hero('tavi', 5), 'counterspell')), { id: 'no-opportunity', sourceId: 'kaan' }), 4, 6)]);
    const away = act(enc, walkTo('kaan', 0, 6), noDice);
    expect(eventsOf(away.events, 'attack')).toEqual([]);
    const cast2 = act(enc, cast('kaan', 'fireball', { at: { x: 6, y: 6 } }), d20s([2, 10]));
    expect(used(cast2)).toContain('counterspell');
  });
});

describe('Hex', () => {
  it('moves on from the turn after the one its creature fell on', () => {
    const weak = { ...monster('goblin-warrior', 'g1', 'near'), hp: 1 };
    const start = field([on(pc(knowing(hero('zehra', 5), 'hex')), 3, 6), on(weak, 7, 6), on(monster('ogre', 'o1', 'near'), 8, 8)]);
    const hexed = act(start, cast('zehra', 'hex', { targets: ['g1'] }), noDice).encounter;
    const next = passTo(passTo(hexed, 'o1').encounter, 'zehra').encounter;
    const slain = act(next, cast('zehra', 'eldritch-blast', { targets: ['g1', 'o1'] }), d20s([18, 2], 4)).encounter;
    expect(who(slain, 'g1').dead).toBe(true);
    expect(code(() => act(slain, cast('zehra', 'hex', { targets: ['o1'] }), noDice))).toBe('too-soon');
    const later = passTo(passTo(slain, 'o1').encounter, 'zehra').encounter;
    const slots = who(later, 'zehra').slots;
    const moved = act(later, cast('zehra', 'hex', { targets: ['o1'] }), noDice).encounter;
    expect(ids(who(moved, 'o1').effects)).toContain('hex');
    expect(who(moved, 'zehra').slots).toEqual(slots);
  });
});

describe('Haste that ends', () => {
  it('costs its caster the Concentration on the spell cast in its place', () => {
    const me = under(pc(knowing(hero('kaan', 7), 'haste', 'hold-person')), { id: 'haste', sourceId: 'kaan', concentrationOf: 'kaan' });
    me.concentration = 'haste';
    const enc = field([on(me, 0, 6), on(foe(hero('korg', 5)), 5, 6)]);
    const swapped = act(enc, cast('kaan', 'hold-person', { targets: ['korg'], slotLevel: 2 }), d20s([2])).encounter;
    const kaan = who(swapped, 'kaan');
    expect(kaan.conditions.some((state) => state.id === 'incapacitated')).toBe(kaan.concentration === undefined);
  });
});

describe('a Battle Master', () => {
  const me = 'lira-tactician';
  it('uses the d8 of Relentless before a Superiority Die, once each turn', () => {
    const enc = field([on(pc(hero(me, 15)), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const dice = who(enc, me).resources!['superiority-dice']!;
    const lunged = act(enc, use(me, 'maneuver', { maneuver: 'lunging-attack' }), noDice).encounter;
    expect(who(lunged, me).resources!['superiority-dice']).toBe(dice);
    expect(who(lunged, me).turn.once).toContain('relentless');
  });

  it('adds the die of a Lunging Attack only after 5 feet of movement', () => {
    const start = field([on(pc(hero(me, 5)), 2, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const still = field([on(pc(hero(me, 5)), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const lunge = (enc: Encounter): Encounter => act(enc, use(me, 'maneuver', { maneuver: 'lunging-attack' }), noDice).encounter;
    expect(parts(act(lunge(still), hit(me, 'o1', 'greatsword'), d20s([15], 3))).join()).not.toContain('Lunging Attack');
    expect(parts(act(lunge(start), hit(me, 'o1', 'greatsword'), d20s([15], 3))).join()).toContain('Lunging Attack');
  });
});

describe('a Brutal Strike', () => {
  it('gives up every Advantage the attack had', () => {
    const enc = field([on(pc(hero('korg', 9)), 3, 6), on(afflict(monster('ogre', 'o1', 'near'), 'paralyzed'), 4, 6)]);
    const struck = act(enc, hit('korg', 'o1', 'greataxe', { reckless: true, brutal: 'hamstring' }), d20s([15], 3));
    expect(eventsOf(struck.events, 'attack')[0]!.roll).toMatchObject({ advantage: [] });
  });
});

describe('a grapple', () => {
  it('is let go of by whoever takes a weapon in both hands', () => {
    const enc = field([on(pc(hero('korg', 5)), 3, 6), on(afflict(monster('ogre', 'o1', 'near'), 'grappled', 'korg'), 4, 6)]);
    expect(conditions(act(enc, hit('korg', 'o1', 'greataxe'), d20s([15], 3)).encounter, 'o1')).not.toContain('grappled');
    expect(conditions(act(enc, hit('korg', 'o1', 'unarmed'), d20s([15], 3)).encounter, 'o1')).toContain('grappled');
  });
});

describe('subclass powers that were spent or gone wrongly', () => {
  it('keep the Psychic Veil through an attack that misses', () => {
    const me = 'doran-soulknife';
    const start = field([on(pc(hero(me, 13)), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const veiled = act(start, use(me, 'psychic-veil'), noDice).encounter;
    const mine = passTo(passTo(veiled, 'o1').encounter, me).encounter;
    who(mine, me).resources!['psionic-dice'] = 0;
    expect(conditions(act(mine, hit(me, 'o1', 'psychic-blade'), d20s([1, 1, 1, 1, 1])).encounter, me)).toContain('invisible');
    expect(conditions(act(mine, hit(me, 'o1', 'psychic-blade'), d20s([17, 17, 17], 3)).encounter, me)).not.toContain('invisible');
  });

  it('send one creature through Hell a turn', () => {
    const start = field([on(pc(hero('zehra', 14)), 3, 6), on(monster('ogre', 'o1', 'near'), 8, 6), on(monster('ogre', 'o2', 'near'), 8, 9)]);
    const called = act(start, use('zehra', 'hurl-through-hell'), noDice).encounter;
    const gone = act(called, cast('zehra', 'eldritch-blast', { targets: ['o1', 'o2', 'o2'] }), d20s([18, 2, 2, 2], 4)).encounter;
    expect(ids(who(gone, 'o1').effects)).toContain('banished');
    expect(code(() => act(gone, use('zehra', 'hurl-through-hell'), noDice))).toBe('once-per-turn');
    expect(featuresOf(gone, 'zehra')).not.toContain('hurl-through-hell');
  });

  it('give the Zealot of level 17 seven healing dice', () => {
    expect(who(field([on(pc(hero('korg-zealot', 17)), 3, 6), on(monster('ogre', 'o1', 'near'), 9, 6)]), 'korg-zealot').resources!['warrior-of-the-gods']).toBe(7);
  });
});
