import { turnOptions, type CombatEvent, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, passTo, who } from './board-helpers.ts';
import { act, cast, d20s, eventsOf, foe, hero, knowing, monster, pc, turnOf, used } from './helpers.ts';

/**
 * Stage 4, wave 3: the spells that undo other spells. Counterspell is cast by
 * the engine as a Reaction (what it shares with Shield and the others is in
 * reaction-spells.test.ts); Dispel Magic reads the tag every lasting state
 * got from the spell that laid it.
 */

const spells = (events: readonly CombatEvent[]): string[] => eventsOf(events, 'spell').map((event) => `${event.casterId} ${event.spell} ${event.slotLevel}`);
const saves = (events: readonly CombatEvent[]): string[] => eventsOf(events, 'save').map((event) => `${event.combatantId} ${event.ability} ${event.source} ${event.success ? 'saved' : 'failed'}`);
const conditions = (enc: Encounter, id: string): string[] => who(enc, id).conditions.map((state) => state.id);
const effects = (enc: Encounter, id: string): string[] => who(enc, id).effects.map((state) => state.id);

describe('Counterspell', () => {
  /** An enemy Druid 25 feet from a Wizard who knows Counterspell; it is the Druid's turn. */
  const duel = (feet = 25): Encounter => field([on(foe(hero('yaren', 5)), feet / 5, 6), on(pc(knowing(hero('tavi', 5), 'counterspell')), 0, 6)]);
  const moonbeam = (enc: Encounter, d20: number[]) => act(enc, cast('yaren', 'moonbeam', { slotLevel: 2, at: { x: 0.5, y: 6.5 } }), d20s(d20, 4));

  it('undoes the spell of a caster that fails its Constitution save: the action is spent, the slot is not', () => {
    const enc = duel();
    const undone = moonbeam(enc, [2]);
    expect(spells(undone.events)).toEqual(['yaren moonbeam 2', 'tavi counterspell 3']);
    expect(saves(undone.events)).toEqual(['yaren con counterspell failed']);
    expect(used(undone)).toEqual(['counterspell']);
    expect(eventsOf(undone.events, 'damage')).toEqual([]);
    expect([undone.encounter.hazards ?? [], who(undone.encounter, 'yaren').concentration]).toEqual([[], undefined]);
    expect(who(undone.encounter, 'yaren').slots).toEqual(who(enc, 'yaren').slots);
    expect(who(undone.encounter, 'yaren').turn.actions).toBe(0);
    expect(who(undone.encounter, 'tavi').slots![2]).toBe(who(enc, 'tavi').slots![2]! - 1);
  });

  it('is spent for nothing when the caster makes the save', () => {
    const kept = moonbeam(duel(), [19, 2]);
    expect(saves(kept.events)).toEqual(['yaren con counterspell saved', 'tavi con moonbeam failed']);
    expect(used(kept)).toEqual([]);
    expect(who(kept.encounter, 'yaren').concentration).toBe('moonbeam');
    expect(who(kept.encounter, 'tavi').reactionUsed).toBe(true);
  });

  it('is not cast at a cantrip or a spell of the 1st level, nor from more than 60 feet', () => {
    const enc = duel();
    const wave = act(enc, cast('yaren', 'thunderwave', { slotLevel: 1, toward: { x: 0.5, y: 6.5 } }), d20s([2], 4));
    expect(spells(wave.events)).toEqual(['yaren thunderwave 1']);
    expect(spells(moonbeam(duel(65), [2]).events)).toEqual(['yaren moonbeam 2']);
  });

  it('is cast by a monster that has it: a Mage answers a Cleric\'s Hold Person with its Protective Magic', () => {
    const enc = field([on(pc(hero('maren', 5)), 2, 6), on(monster('mage', 'm1', 'far'), 8, 6)]);
    const undone = act(enc, cast('maren', 'hold-person', { slotLevel: 2, targets: ['m1'] }), d20s([2]));
    expect(spells(undone.events)).toEqual(['maren hold-person 2', 'm1 counterspell 0']);
    expect(saves(undone.events)).toEqual(['maren con counterspell failed']);
    expect([conditions(undone.encounter, 'm1'), who(undone.encounter, 'maren').slots]).toEqual([[], who(enc, 'maren').slots]);
    expect(who(undone.encounter, 'm1').resources!['spell:Protective Magic']).toBe(who(enc, 'm1').resources!['spell:Protective Magic']! - 1);
  });

  it('cannot undo a spell cast with Subtle Spell, which shows no casting to answer', () => {
    const enc = field([on(foe(hero('kaan', 5)), 5, 6), on(pc(knowing(hero('tavi', 5), 'counterspell')), 0, 6)]);
    who(enc, 'kaan').sheet!.metamagic = ['subtle-spell'];
    const quiet = act(enc, cast('kaan', 'fireball', { slotLevel: 3, at: { x: 0.5, y: 6.5 }, metamagic: ['subtle-spell'] }), d20s([2], 3));
    expect(spells(quiet.events)).toEqual(['kaan fireball 3']);
    expect(eventsOf(quiet.events, 'damage').map((event) => event.targetId)).toEqual(['tavi']);
  });

  it('is a switch among the character\'s automatics, and no spell to cast on a turn', () => {
    const enc = turnOf(duel(), 'tavi');
    expect(turnOptions(enc, 'tavi').spells.map((entry) => entry.spell)).not.toContain('counterspell');
    expect(who(enc, 'tavi').settings?.reactions?.counterspell).not.toBe(false);
  });
});

describe('Dispel Magic', () => {
  /** A Wizard with Dispel Magic, a friend, and an enemy Cleric who acts first. */
  const table = (level = 5): Encounter => field([on(foe(knowing(hero('maren', 9), 'hold-person', 'banishment', 'bless')), 9, 6), on(pc(knowing(hero('tavi', level), 'dispel-magic')), 2, 6), on(pc(hero('lira', 5)), 5, 6)]);
  // Whoever acts before the Wizard fails what it rolls on the way.
  const dispel = (enc: Encounter, target: string, slotLevel: number, d20: number[] = []) => act(passTo(enc, 'tavi', 2).encounter, cast('tavi', 'dispel-magic', { slotLevel, targets: [target] }), d20s(d20));

  it('ends a spell of the 3rd level or lower with no roll, and with it the Concentration that has nothing left to hold', () => {
    const held = act(table(), cast('maren', 'hold-person', { slotLevel: 2, targets: ['lira'] }), d20s([2])).encounter;
    expect(conditions(held, 'lira')).toEqual(['paralyzed']);
    expect(turnOptions(passTo(held, 'tavi', 2).encounter, 'tavi').spells.find((entry) => entry.spell === 'dispel-magic')!.targets).toEqual(['maren', 'lira']);
    const freed = dispel(held, 'lira', 3);
    expect(eventsOf(freed.events, 'check')).toEqual([]);
    expect([conditions(freed.encounter, 'lira'), who(freed.encounter, 'maren').concentration]).toEqual([[], undefined]);
  });

  it('asks for a check with the spellcasting ability, DC 10 + the level, against a spell above the slot', () => {
    const gone = act(table(9), cast('maren', 'hold-person', { slotLevel: 4, targets: ['lira'] }), d20s([2])).encounter;
    const failed = dispel(gone, 'lira', 3, [5]);
    expect(eventsOf(failed.events, 'check')).toMatchObject([{ combatantId: 'tavi', check: 'int', dc: 14, success: false, reason: 'dispel-magic' }]);
    expect(conditions(failed.encounter, 'lira')).toEqual(['paralyzed']);
    const done = dispel(gone, 'lira', 3, [15]);
    expect(conditions(done.encounter, 'lira')).toEqual([]);
    // A slot of the spell's own level needs no check.
    const sure = dispel(gone, 'lira', 4);
    expect([eventsOf(sure.events, 'check'), conditions(sure.encounter, 'lira')]).toEqual([[], []]);
  });

  it('ends a spell on the one creature it is cast at: the others keep theirs, and the caster its Concentration', () => {
    const enc = field([on(pc(knowing(hero('maren', 5), 'bless')), 2, 6), on(pc(hero('lira', 5)), 3, 6), on(foe(knowing(hero('tavi', 5), 'dispel-magic')), 9, 6)]);
    const blessed = act(enc, cast('maren', 'bless', { slotLevel: 1, targets: ['maren', 'lira'] })).encounter;
    const stripped = act(turnOf(blessed, 'tavi'), cast('tavi', 'dispel-magic', { slotLevel: 3, targets: ['lira'] }));
    expect([effects(stripped.encounter, 'lira'), effects(stripped.encounter, 'maren'), who(stripped.encounter, 'maren').concentration]).toEqual([[], ['bless'], 'bless']);
  });

  it('cast at the creature that keeps a lasting area up, ends the area', () => {
    const enc = field([on(foe(knowing(hero('yaren', 5), 'spike-growth')), 9, 6), on(pc(knowing(hero('tavi', 5), 'dispel-magic')), 2, 6)]);
    const thorns = act(enc, cast('yaren', 'spike-growth', { slotLevel: 2, at: { x: 5.5, y: 6.5 } })).encounter;
    expect(thorns.hazards).toHaveLength(1);
    const cleared = act(turnOf(thorns, 'tavi'), cast('tavi', 'dispel-magic', { slotLevel: 3, targets: ['yaren'] }));
    expect([cleared.encounter.hazards ?? [], who(cleared.encounter, 'yaren').concentration]).toEqual([[], undefined]);
  });
});
