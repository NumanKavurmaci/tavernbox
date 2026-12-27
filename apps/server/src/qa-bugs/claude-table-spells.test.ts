import { currentId, turnOptions, type Combatant, type EffectState, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import type { HeroId } from '../heroes.ts';
import { field, on, passTo, who, walkTo } from '../rules/board-helpers.ts';
import { act, cast, code, d20s, eventsOf, hero, hit, ids, knowing, monster, noDice, pc, use, used, type Step } from '../rules/helpers.ts';

/**
 * Spells and class features that the three tables of AI players (26 December
 * 2026) found at odds with the 2024 books, and that the engine keeps now.
 */

const conditions = (enc: Encounter, id: string): string[] => who(enc, id).conditions.map((state) => state.id);
const effects = (enc: Encounter, id: string): string[] => ids(who(enc, id).effects);
const under = (c: Combatant, state: EffectState): Combatant => ({ ...c, effects: [...c.effects, state] });
const damageTo = (step: Step, id: string): Array<[string, number]> => eventsOf(step.events, 'damage').filter((event) => event.targetId === id).map((event) => [event.source, event.amount]);
const feature = (enc: Encounter, id: string, name: string) => turnOptions(enc, id).features.filter((entry) => entry.feature === name);
const spell = (enc: Encounter, id: string, name: string) => turnOptions(enc, id).spells.find((entry) => entry.spell === name);
const pass = (enc: Encounter, d20: number[] = [], die = 1): Step => act(enc, { type: 'end_turn', actorId: currentId(enc)! }, d20s(d20, die));
const far = (enc: Encounter, a: string, b: string): number => Math.max(Math.abs(who(enc, a).at!.x - who(enc, b).at!.x), Math.abs(who(enc, a).at!.y - who(enc, b).at!.y)) * 5;

/** One caster, who opens the fight, and an ogre so many squares to its right. */
const versus = (caster: Combatant, squares = 4): Encounter => field([on(caster, 3, 6), on(monster('ogre', 'o1', 'near'), 3 + squares, 6)]);

describe('Command', () => {
  const ordered = (choice: string, squares = 4): Step => {
    const told = act(versus(pc(knowing(hero('maren', 5), 'command')), squares), cast('maren', 'command', { targets: ['o1'], choice }), d20s([2])).encounter;
    // Nothing happens before the creature's own turn.
    expect([conditions(told, 'o1'), who(told, 'o1').at]).toEqual([[], { x: 3 + squares, y: 6 }]);
    return pass(told);
  };

  it('is obeyed on the creature\'s own next turn, which it takes up', () => {
    const halted = ordered('halt');
    expect(used(halted)).toEqual(['obeys-halt']);
    expect(who(halted.encounter, 'o1').at).toEqual({ x: 7, y: 6 });
    expect(currentId(halted.encounter)).toBe('maren');
    expect(effects(halted.encounter, 'o1')).not.toContain('commanded');
    expect(conditions(ordered('grovel').encounter, 'o1')).toEqual(['prone']);
  });

  it('sends it away with a Dash, or right up to the caster', () => {
    expect(far(ordered('flee').encounter, 'o1', 'maren')).toBeGreaterThan(40);
    expect(far(ordered('approach').encounter, 'o1', 'maren')).toBe(5);
  });
});

describe('fear and flight at the start of a turn', () => {
  it('drives those panicked by Eyebite, who do nothing else', () => {
    const enc = act(versus(pc(knowing(hero('tavi', 11), 'eyebite'))), cast('tavi', 'eyebite', { targets: ['o1'], choice: 'panicked' }), d20s([2])).encounter;
    expect(who(enc, 'o1').at).toEqual({ x: 7, y: 6 });
    const ran = pass(enc);
    expect(currentId(ran.encounter)).toBe('tavi');
    expect(far(ran.encounter, 'o1', 'tavi')).toBeGreaterThan(20);
  });

  it('leaves whoever withstood an Eyebite alone for the rest of it', () => {
    const enc = act(versus(pc(knowing(hero('tavi', 11), 'eyebite'))), cast('tavi', 'eyebite', { targets: ['o1'], choice: 'sickened' }), d20s([19])).encounter;
    const next = passTo(enc, 'tavi').encounter;
    expect(code(() => act(next, cast('tavi', 'eyebite', { targets: ['o1'], choice: 'sickened' }), d20s([2])))).toBe('invalid-target');
  });

  it('has the Turned run from the Cleric without an Opportunity Attack', () => {
    const enc = field([on(pc(hero('maren', 5)), 3, 6), on(monster('zombie', 'z1', 'near'), 4, 6)]);
    const turned = act(enc, use('maren', 'turn-undead', { targets: ['z1'] }), d20s([2], 1)).encounter;
    const ran = pass(turned);
    expect(far(ran.encounter, 'z1', 'maren')).toBeGreaterThan(5);
    expect(eventsOf(ran.events, 'attack')).toEqual([]);
  });
});

describe('spells that are saved against three times', () => {
  it('Contagion: weighs on one ability, ends after three saves, stays after three failures', () => {
    const start = field([on(pc(knowing(hero('maren', 9), 'contagion')), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    expect(spell(start, 'maren', 'contagion')!.choices).toEqual(['str', 'dex', 'con', 'int', 'wis', 'cha']);
    const sick = act(start, cast('maren', 'contagion', { targets: ['o1'], choice: 'str' }), d20s([2], 1)).encounter;
    expect(who(sick, 'o1').conditions[0]).toMatchObject({ id: 'poisoned', hinders: 'str' });
    const once = passTo(sick, 'maren', 20).encounter;
    expect(who(once, 'o1').conditions[0]).toMatchObject({ id: 'poisoned', tally: { made: 1, failed: 0 } });
    expect(conditions(passTo(passTo(once, 'maren', 20).encounter, 'maren', 20).encounter, 'o1')).toEqual([]);
    const lost = passTo(passTo(passTo(sick, 'maren', 1).encounter, 'maren', 1).encounter, 'maren', 1).encounter;
    expect(who(lost, 'o1').conditions[0]).toMatchObject({ id: 'poisoned' });
    expect(who(lost, 'o1').conditions[0]!.save).toBeUndefined();
  });

  it('Flesh to Stone: turns to stone on the third failure and not on the first', () => {
    const held = act(versus(pc(knowing(hero('tavi', 11), 'flesh-to-stone'))), cast('tavi', 'flesh-to-stone', { targets: ['o1'] }), d20s([2])).encounter;
    let enc = held;
    for (const expected of ['restrained', 'restrained', 'petrified']) {
      enc = passTo(enc, 'tavi', 1).encounter;
      expect(conditions(enc, 'o1')).toContain(expected);
    }
  });
});

describe('damage spells', () => {
  it('Chromatic Orb leaps on doubles, once for each level of the slot, to somebody new', () => {
    const enc = field([on(pc(knowing(hero('kaan', 5), 'chromatic-orb')), 0, 6), ...[5, 7, 9].map((x, n) => on(monster('ogre', `o${n + 1}`, 'near'), x, 6))]);
    // Every d8 shows a 3: doubles each time.
    const thrown = act(enc, cast('kaan', 'chromatic-orb', { targets: ['o1'], choice: 'fire', slotLevel: 1 }), d20s([15, 15, 15], 3));
    expect(eventsOf(thrown.events, 'attack').map((event) => event.targetId)).toEqual(['o1', 'o2']);
    const higher = act(enc, cast('kaan', 'chromatic-orb', { targets: ['o1'], choice: 'fire', slotLevel: 2 }), d20s([15, 15, 15], 3));
    expect(eventsOf(higher.events, 'attack').map((event) => event.targetId)).toEqual(['o1', 'o2', 'o3']);
  });

  it('Cloudkill rolls 10 feet away from its caster each turn, and chokes whoever it comes over', () => {
    const enc = field([on(pc(knowing(hero('tavi', 9), 'cloudkill')), 0, 6), on(monster('ogre', 'o1', 'near'), 10, 6)]);
    const cloud = act(enc, cast('tavi', 'cloudkill', { at: { x: 5, y: 6.5 } }), d20s([])).encounter;
    expect(damageTo({ encounter: cloud, events: [] }, 'o1')).toEqual([]);
    const before = cloud.hazards![0]!.cells!;
    const rolled = passTo(cloud, 'tavi', 2);
    const after = rolled.encounter.hazards![0]!.cells!;
    expect(Math.min(...after.map((cell) => cell.x)) - Math.min(...before.map((cell) => cell.x))).toBe(2);
    expect(damageTo(rolled, 'o1').length).toBeGreaterThan(0);
  });

  it('Harm takes the damage off the Hit Point maximum', () => {
    const enc = versus(pc(knowing(hero('maren', 11), 'harm')));
    const max = who(enc, 'o1').hpMax;
    const hurt = act(enc, cast('maren', 'harm', { targets: ['o1'] }), d20s([2], 2));
    expect(damageTo(hurt, 'o1')).toEqual([['Harm', 28]]);
    expect(who(hurt.encounter, 'o1').hpMax).toBe(max - 28);
    expect(who(act(enc, cast('maren', 'harm', { targets: ['o1'] }), d20s([20], 2)).encounter, 'o1').hpMax).toBe(max);
  });

  it('Flaming Sphere burns nobody as it appears, and rams one creature when it rolls', () => {
    const enc = field([on(pc(knowing(hero('yaren', 5), 'flaming-sphere')), 0, 6), on(monster('ogre', 'o1', 'near'), 6, 6), on(monster('ogre', 'o2', 'near'), 4, 6)]);
    const lit = act(enc, cast('yaren', 'flaming-sphere', { at: { x: 5, y: 5 } }), d20s([1, 1], 3));
    expect(eventsOf(lit.events, 'damage')).toEqual([]);
    // Both ogres stand within 5 feet of where it stops: one of them is rammed.
    const rammed = act(passTo(lit.encounter, 'yaren', 2).encounter, cast('yaren', 'flaming-sphere', { at: { x: 6, y: 6 } }), d20s([2, 2], 3));
    expect(eventsOf(rammed.events, 'damage').map((event) => [event.source, event.amount])).toEqual([['Flaming Sphere', 6]]);
  });

  it('Searing Smite asks for the save right after it burns', () => {
    const enc = field([on(pc(hero('aldric', 2)), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const lit = act(enc, hit('aldric', 'o1', 'longsword', { onHit: { spell: 'searing-smite' } }), d20s([15], 1)).encounter;
    const burnt = pass(lit, [20], 3);
    expect(damageTo(burnt, 'o1')).toEqual([['Searing Smite', 3]]);
    expect(effects(burnt.encounter, 'o1')).not.toContain('searing-smite');
    expect(currentId(burnt.encounter)).toBe('o1');
  });

  it('Phantasmal Force hurts at the start of the caster\'s turn and is seen through at the end of its victim\'s', () => {
    const enc = act(versus(pc(knowing(hero('tavi', 5), 'phantasmal-force'))), cast('tavi', 'phantasmal-force', { targets: ['o1'] }), d20s([2])).encounter;
    const kept = passTo(enc, 'tavi', 1, 3);
    expect(damageTo(kept, 'o1')).toEqual([['Phantasmal Force', 6]]);
    const seen = passTo(enc, 'tavi', 20, 3);
    expect(damageTo(seen, 'o1')).toEqual([]);
    expect(who(seen.encounter, 'tavi').concentration).toBeUndefined();
  });

  it('Conjure Elemental: the spirit stays when its first victim gets out of the way', () => {
    const enc = field([on(pc(knowing(hero('yaren', 9), 'conjure-elemental')), 0, 6), on(monster('ogre', 'o1', 'near'), 6, 6), on(monster('goblin-warrior', 'g1', 'near'), 13, 12)]);
    const called = act(enc, cast('yaren', 'conjure-elemental', { targets: ['o1'], choice: spell(enc, 'yaren', 'conjure-elemental')!.choices![0]! }), d20s([19])).encounter;
    expect(conditions(called, 'o1')).toEqual([]);
    expect(called.hazards?.map((hazard) => hazard.spell)).toEqual(['conjure-elemental']);
    expect(who(called, 'yaren').concentration).toBe('conjure-elemental');
  });
});

it('Hypnotic Pattern ends for everyone when it takes its own caster', () => {
  const enc = field([on(pc(knowing(hero('maren', 9), 'hypnotic-pattern')), 5, 6), on(monster('ogre', 'o1', 'near'), 6, 6), on(monster('ogre', 'o2', 'near'), 5, 8)]);
  const laid = (rolls: number[]): Step => act(enc, cast('maren', 'hypnotic-pattern', { targets: ['maren', 'o1', 'o2'], at: { x: 5, y: 6 } }), d20s(rolls));
  const caught = laid([1, 1, 1]);
  expect(who(caught.encounter, 'maren').concentration).toBeUndefined();
  expect(['maren', 'o1', 'o2'].map((id) => conditions(caught.encounter, id))).toEqual([[], [], []]);
  expect(eventsOf(caught.events, 'concentration')).toHaveLength(1);
  const kept = laid([20, 1, 1]);
  expect(who(kept.encounter, 'maren').concentration).toBe('hypnotic-pattern');
  expect(conditions(kept.encounter, 'o2')).toEqual(['charmed', 'incapacitated']);
});

describe('reach and choice', () => {
  it('Sleep takes in as many as its caster picks, and Entangle leaves its caster out', () => {
    const enc = field([on(pc(knowing(hero('tavi', 5), 'sleep')), 0, 6), on(monster('goblin-warrior', 'g1', 'near'), 8, 6), on(monster('goblin-warrior', 'g2', 'near'), 9, 6)]);
    const slept = act(enc, cast('tavi', 'sleep', { at: { x: 9, y: 7 }, targets: ['g1', 'g2'] }), d20s([2, 2]));
    expect(eventsOf(slept.events, 'save').map((event) => event.combatantId)).toEqual(['g1', 'g2']);
    const druid = field([on(pc(knowing(hero('yaren', 5), 'entangle')), 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
    const roots = act(druid, cast('yaren', 'entangle', { at: { x: 4, y: 7 } }), d20s([2, 2]));
    expect(eventsOf(roots.events, 'save').map((event) => event.combatantId)).toEqual(['o1']);
  });

  it('Spare the Dying reaches farther with the caster\'s level', () => {
    const range = (level: number) => {
      const dying = { ...pc(hero('korg', level)), hp: 0, conditions: [{ id: 'unconscious' as const, source: 'dying' }] };
      return spell(field([on(pc(knowing(hero('maren', level), 'spare-the-dying')), 3, 6), on(dying, 4, 6), on(monster('ogre', 'o1', 'near'), 12, 6)]), 'maren', 'spare-the-dying')?.range;
    };
    expect([1, 5, 11, 17].map((level) => range(level))).toEqual([15, 30, 60, 120]);
  });

  it('Jump lends its creature 20 feet a turn: 30 feet for 10', () => {
    const enc = versus(pc(knowing(hero('tavi', 5), 'jump')));
    const speed = who(enc, 'tavi').turn.movement;
    const up = act(enc, cast('tavi', 'jump', { targets: ['tavi'] }), noDice).encounter;
    expect(who(up, 'tavi').turn.movement).toBe(speed + 20);
    expect(who(passTo(up, 'tavi').encounter, 'tavi').turn.movement).toBe(speed + 20);
  });

  it('Haste is there to run with in the turn it is cast', () => {
    const enc = versus(pc(knowing(hero('kaan', 7), 'haste')));
    const speed = who(enc, 'kaan').turn.movement;
    const quick = act(enc, cast('kaan', 'haste', { targets: ['kaan'] }), noDice).encounter;
    expect(who(quick, 'kaan').turn.movement).toBe(speed * 2);
    // Said once: the next turn has the doubled Speed and no more.
    expect(who(passTo(quick, 'kaan').encounter, 'kaan').turn.movement).toBe(speed * 2);
  });
});

describe('teleports', () => {
  const me = 'suna-shadow';
  it('end in shadow, for a Shadow Step that costs nothing', () => {
    const enc = field([on(pc(hero(me, 6)), 3, 6), on(monster('ogre', 'o1', 'near'), 12, 6)]);
    enc.light = 'dark';
    delete (enc as { canHide?: boolean }).canHide;
    enc.lights = [{ source: 'torch', name: 'Torch', bright: 20, dim: 20, at: { x: 11, y: 6 } } as never];
    const step = feature(enc, me, 'shadow-step')[0]!.teleport!;
    expect(step.only!.some((cell) => cell.x === 10 && cell.y === 6)).toBe(false);
    expect(code(() => act(enc, use(me, 'shadow-step', { at: { x: 10, y: 6 } }), noDice))).toBe('no-shadows');
    expect(who(act(enc, use(me, 'shadow-step', { at: { x: 5, y: 6 } }), noDice).encounter, me).at).toEqual({ x: 5, y: 6 });
  });

  it('are out of a Blinded creature\'s power when they need sight', () => {
    const blind = { ...pc(knowing(hero('tavi', 5), 'misty-step')), conditions: [{ id: 'blinded' as const, source: 'test' }] };
    const enc = versus(blind);
    expect(spell(enc, 'tavi', 'misty-step')).toBeUndefined();
    expect(code(() => act(enc, cast('tavi', 'misty-step', { at: { x: 1, y: 6 } }), noDice))).toBe('out-of-range');
  });
});

describe('a grappler', () => {
  it('steps where the one it holds stands, and drags it behind', () => {
    const held = { ...monster('ogre', 'z1', 'near'), size: 'medium' as const, conditions: [{ id: 'grappled' as const, source: 'grapple', sourceId: 'korg', escapeDc: 10 }] };
    const enc = field([on(pc(hero('korg', 5)), 3, 6), on(held, 4, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6)]);
    const walked = act(enc, walkTo('korg', 4, 6), noDice).encounter;
    expect([who(walked, 'korg').at, who(walked, 'z1').at]).toEqual([{ x: 4, y: 6 }, { x: 3, y: 6 }]);
  });
});

describe('a Druid in the form of a beast', () => {
  it('goes on with a spell it cast before, and casts no new one', () => {
    const enc = versus(pc(knowing(hero('yaren', 5), 'flaming-sphere', 'moonbeam')));
    const lit = act(enc, cast('yaren', 'flaming-sphere', { at: { x: 6, y: 6 } }), noDice).encounter;
    const wolf = act(lit, use('yaren', 'wild-shape', { choice: feature(lit, 'yaren', 'wild-shape')[0]!.choices![0]! }), noDice).encounter;
    const next = passTo(wolf, 'yaren', 10).encounter;
    expect(who(next, 'yaren').form).toBeDefined();
    expect(turnOptions(next, 'yaren').spells.map((entry) => entry.spell)).toEqual(['flaming-sphere']);
    expect(damageTo(act(next, cast('yaren', 'flaming-sphere', { at: { x: 7, y: 6 } }), d20s([2], 2)), 'o1')).toEqual([['Flaming Sphere', 4]]);
  });
});

describe('Druid circles', () => {
  it('Oceanic Gift goes to another friend when it is used again', () => {
    const me = 'yaren-sea';
    const enc = field([on(pc(hero(me, 14)), 3, 6), on(pc(hero('korg', 14)), 4, 6), on(pc(hero('lira', 14)), 5, 6), on(monster('ogre', 'o1', 'near'), 12, 6)]);
    const given = act(enc, use(me, 'wrath-of-the-sea', { choice: 'gift', targets: ['korg'] }), noDice).encounter;
    const next = passTo(given, me).encounter;
    const moved = act(next, use(me, 'wrath-of-the-sea', { choice: 'gift', targets: ['lira'] }), noDice).encounter;
    expect(effects(moved, 'korg')).not.toContain('wrath-of-the-sea');
    expect(effects(moved, 'lira')).toContain('wrath-of-the-sea');
  });

  it('Nature\'s Sanctuary can rise around somebody', () => {
    const me = 'yaren';
    const druid = field([on(pc(hero(me, 14)), 3, 6), on(pc(hero('korg', 14)), 5, 6), on(monster('ogre', 'o1', 'near'), 12, 6)]);
    expect(code(() => act(druid, use(me, 'natures-sanctuary', { at: { x: 5, y: 6 } }), noDice))).toBe('no error');
    expect(code(() => act(druid, use(me, 'natures-sanctuary', { at: { x: 3, y: 6 } }), noDice))).toBe('no error');
  });
});

describe('Monks', () => {
  it('Physician\'s Touch: Hand of Healing is offered for a condition alone', () => {
    const me = 'suna-mercy';
    const sick = { ...pc(hero('korg', 6)), conditions: [{ id: 'poisoned' as const, source: 'test' }] };
    const enc = field([on(pc(hero(me, 6)), 3, 6), on(sick, 4, 6), on(monster('ogre', 'o1', 'near'), 12, 6)]);
    expect(feature(enc, me, 'hand-of-healing')[0]!.targets).toEqual(['korg']);
    expect(conditions(act(enc, use(me, 'hand-of-healing', { targets: ['korg'] }), d20s([], 1)).encounter, 'korg')).toEqual([]);
  });

  it('Destructive Stride strikes those it runs past', () => {
    const me = 'suna-elements';
    const monk = under(under(pc(hero(me, 17)), { id: 'elemental-attunement', sourceId: me, damageType: 'fire' }), { id: 'destructive-stride', sourceId: me });
    const enc = field([on(monk, 1, 6), on(monster('ogre', 'o1', 'near'), 5, 7)]);
    const ran = act(enc, walkTo(me, 8, 6), d20s([1, 1], 3));
    expect(damageTo(ran, 'o1')).toEqual([['Destructive Stride', 3]]);
    expect(far(ran.encounter, me, 'o1')).toBeGreaterThan(5);
  });
});

describe('an Abjurer', () => {
  const me = 'tavi-abjurer';
  it('breaks spells with a Bonus Action and its Proficiency Bonus, and keeps the slot of a failure', () => {
    const cursed = { ...pc(hero('korg', 10)), conditions: [{ id: 'paralyzed' as const, source: 'hold-monster', sourceId: 'o1', origin: { spell: 'hold-monster', level: 5 } }] };
    const enc = field([on(pc(knowing(hero(me, 10), 'dispel-magic')), 3, 6), on(cursed, 5, 6), on(monster('ogre', 'o1', 'near'), 12, 6)]);
    expect(spell(enc, me, 'dispel-magic')).toMatchObject({ time: 'bonus' });
    const slots = who(enc, me).slots;
    const failed = act(enc, cast(me, 'dispel-magic', { targets: ['korg'], slotLevel: 3 }), d20s([1]));
    expect(who(failed.encounter, me)).toMatchObject({ slots, turn: { bonusUsed: true, actions: 1 } });
    // DC 15 against a 7, the modifier of 4 or 5 and the Proficiency Bonus of 4.
    const ended = act(enc, cast(me, 'dispel-magic', { targets: ['korg'], slotLevel: 3 }), d20s([7]));
    expect(conditions(ended.encounter, 'korg')).toEqual([]);
    expect(who(ended.encounter, me).slots![2]).toBe(slots![2]! - 1);
  });

  it('mends its Arcane Ward with a Shield', () => {
    const wizard = pc(knowing(hero(me, 5), 'shield'));
    wizard.resources = { ...wizard.resources, 'arcane-ward': 0 };
    const enc = passTo(field([on(wizard, 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]), 'o1').encounter;
    const ac = who(enc, me).ac;
    const struck = act(enc, hit('o1', me, 'Greatclub'), d20s([ac - 6], 1));
    expect(eventsOf(struck.events, 'spell').map((event) => event.spell)).toEqual(['shield']);
    expect(who(struck.encounter, me).resources!['arcane-ward']).toBe(2);
  });
});

describe('charms and vows', () => {
  it('Fey Step charms for a minute, and for the summoner too', () => {
    const charmed = { ...monster('ogre', 'o1', 'near'), conditions: [{ id: 'charmed' as const, source: 'Fey Step', sourceId: 'spirit' }] };
    const spirit = { ...monster('ogre', 'spirit', 'near'), side: 'party' as const, masterId: 'tavi' };
    const enc = passTo(field([on(pc(hero('tavi', 7)), 3, 6), on(charmed, 4, 6), on(spirit, 3, 8)]), 'o1').encounter;
    expect(code(() => act(enc, hit('o1', 'tavi', 'Greatclub'), d20s([15], 1)))).not.toBe('no error');
  });

  it('Vow of Enmity lasts a minute', () => {
    const me = 'aldric-vengeance';
    const enc = act(versus(pc(hero(me, 5)), 2), use(me, 'vow-of-enmity', { targets: ['o1'] }), noDice).encounter;
    expect(who(enc, 'o1').effects.find((state) => state.id === 'vow-of-enmity')!.until).toMatchObject({ of: me, turns: 10 });
  });

  it('an Umbral Form passes through its enemies as through Difficult Terrain', () => {
    const me = 'kaan-shadow';
    const enc = field([on(under(pc(hero(me, 18)), { id: 'umbral-form', sourceId: me }), 3, 6), on({ ...monster('ogre', 'o1', 'near'), size: 'medium' as const }, 4, 6)]);
    const speed = who(enc, me).turn.movement;
    enc.board!.ground = enc.board!.ground.map((row, y) => (y === 6 ? row : row.replace(/\./g, '#')));
    expect(who(act(enc, walkTo(me, 5, 6), noDice).encounter, me).turn.movement).toBe(speed - 15);
  });
});

it('teleports past a Wall of Force, which hides nothing, but not into it or past a Wall of Stone', () => {
  const tavi = pc(knowing(hero('tavi', 11), 'misty-step'));
  const wall = Array.from({ length: 12 }, (_, y) => ({ x: 5, y }));
  const behind = (kind: 'force' | 'solid'): Encounter => ({ ...versus(tavi, 8), barriers: [{ spell: kind === 'force' ? 'wall-of-force' : 'wall-of-stone', castLevel: 5, name: 'Wall', casterId: 'tavi', kind, cells: wall }] });
  const step = (kind: 'force' | 'solid', x: number) => () => act(behind(kind), cast('tavi', 'misty-step', { slotLevel: 2, at: { x, y: 6 } }));
  expect(step('force', 7)().encounter.combatants.tavi!.at).toEqual({ x: 7, y: 6 });
  expect([code(step('force', 5)), code(step('solid', 7))]).toEqual(['out-of-range', 'out-of-range']);
  const offered = (kind: 'force' | 'solid') => spell(behind(kind), 'tavi', 'misty-step')!.teleport!.only!.filter(({ y }) => y === 6).map(({ x }) => x);
  expect(offered('force')).toEqual([0, 1, 2, 3, 4, 6, 7, 8, 9]);
  expect(offered('solid')).toEqual([0, 1, 2, 3, 4]);
});

describe('an Illusionist', () => {
  const me = 'tavi-illusionist';
  it('calls a creature at half its Hit Points when no spell slot pays for it', () => {
    const enc = versus(pc(hero(me, 6)));
    const hp = (step: Step): number => Object.values(step.encounter.combatants).find((c) => c.summoned)!.hpMax;
    const paid = act(enc, cast(me, 'summon-beast', { slotLevel: 2 }), noDice);
    const free = act(enc, cast(me, 'summon-beast', { free: true }), noDice);
    expect(hp(free)).toBe(Math.floor(hp(paid) / 2));
  });

  it('throws its illusions 60 feet farther', () => {
    const range = (id: HeroId): number => spell(versus(pc(knowing(hero(id, 9), 'phantasmal-force'))), id, 'phantasmal-force')!.range as number;
    expect(range(me)).toBe(range('tavi') + 60);
  });
});

it('Shadow Walk ends in shadow', () => {
  const me = 'kaan-shadow';
  const enc = field([on(pc(hero(me, 14)), 3, 6), on(monster('ogre', 'o1', 'near'), 12, 6)]);
  enc.light = 'dark';
  enc.lights = [{ source: 'torch', name: 'Torch', bright: 20, dim: 20, at: { x: 11, y: 6 } } as never];
  expect(code(() => act(enc, use(me, 'shadow-walk', { at: { x: 10, y: 6 } }), noDice))).toBe('no-shadows');
  expect(who(act(enc, use(me, 'shadow-walk', { at: { x: 5, y: 6 } }), noDice).encounter, me).at).toEqual({ x: 5, y: 6 });
});

it('Hunger of Hadar has no acid for whoever walks in, only for whoever ends a turn there', () => {
  const enc = field([on(pc(knowing(hero('zehra', 5), 'hunger-of-hadar')), 1, 6), on(pc(hero('korg', 5)), 3, 11), on(monster('ogre', 'o1', 'near'), 11, 1)]);
  const laid = act(enc, cast('zehra', 'hunger-of-hadar', { slotLevel: 3, at: { x: 9.5, y: 6.5 } })).encounter;
  const walked = act(passTo(laid, 'korg').encounter, walkTo('korg', 7, 8), noDice);
  expect(laid.hazards![0]!.cells).toContainEqual({ x: 7, y: 8 });
  expect(damageTo(walked, 'korg')).toEqual([]);
  expect(damageTo(act(walked.encounter, { type: 'end_turn', actorId: 'korg' }, d20s([1, 1], 3)), 'korg')).toHaveLength(1);
});

it('Compulsion moves its victims on their own turn', () => {
  const laid = act(versus(pc(knowing(hero('melis', 9), 'compulsion'))), cast('melis', 'compulsion', { targets: ['o1'] }), d20s([1])).encounter;
  expect(who(laid, 'o1').at).toEqual({ x: 7, y: 6 });
  expect(far(pass(laid).encounter, 'o1', 'melis')).toBeGreaterThan(20);
});

it('Shining Smite and Vitriolic Sphere go by their own names', () => {
  const smitten = act(versus(pc(knowing(hero('aldric', 5), 'shining-smite')), 1), hit('aldric', 'o1', 'longsword', { onHit: { spell: 'shining-smite' } }), d20s([15])).encounter;
  expect(effects(smitten, 'o1')).toContain('shining-smite');
  const burnt = act(versus(pc(knowing(hero('tavi', 9), 'vitriolic-sphere'))), cast('tavi', 'vitriolic-sphere', { targets: ['o1'], at: { x: 9, y: 6 } }), d20s([1])).encounter;
  expect(effects(burnt, 'o1')).toContain('vitriolic-sphere');
});

it('Homing Strikes keep their die when a Shield turns the blade after all', () => {
  const me = 'doran-soulknife';
  const enc = field([on(pc(hero(me, 9)), 3, 6), on(monster('mage', 'm1', 'near'), 4, 6)]);
  const strike = (natural: number): Step => act(enc, hit(me, 'm1', 'psychic-blade'), d20s([natural], 3));
  const { modifier } = eventsOf(strike(10).events, 'attack')[0]!.roll;
  const missedByThree = strike(who(enc, 'm1').ac - modifier - 3);
  expect(eventsOf(missedByThree.events, 'spell').map((event) => event.spell)).toEqual(['shield']);
  expect(eventsOf(missedByThree.events, 'attack')[0]!.hit).toBe(false);
  expect(who(missedByThree.encounter, me).resources!['psionic-dice']).toBe(who(enc, me).resources!['psionic-dice']);
});
