import { turnOptions, type CombatEvent, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, passTo, who } from './board-helpers.ts';
import { act, cast, code, d20s, eventsOf, foe, hero, hit, knowing, monster, pc, swing, turnOf, use } from './helpers.ts';

/**
 * Stage 4, wave 3: the spells that give a creature another form (Polymorph,
 * Gaseous Form), by the road Wild Shape takes, and Blink, which takes its
 * caster off the plane between its turns as Banishment does a victim.
 */

const effects = (enc: Encounter, id: string): string[] => who(enc, id).effects.map((state) => state.id);
const attacks = (enc: Encounter, id: string): string[] => turnOptions(enc, id).attacks.map((option) => option.weapon);
const tempHp = (events: readonly CombatEvent[]): number[] => eventsOf(events, 'temp_hp').map((event) => event.tempHp);

describe('Polymorph', () => {
  /** A Wizard with the spell, a Fighter beside it, and an Ogre 30 feet away. */
  const table = (level = 7): Encounter => field([on(pc(knowing(hero('tavi', level), 'polymorph', 'hold-person')), 2, 6), on(pc(hero('lira', level)), 3, 6), on(monster('ogre', 'o1', 'far'), 8, 6)]);
  const shape = (enc: Encounter, id: string) => who(enc, id).form;

  it('gives a friend the strongest Beast its level allows, with the Beast\'s Hit Points as Temporary Hit Points', () => {
    const enc = table();
    expect(turnOptions(enc, 'tavi').spells.find((option) => option.spell === 'polymorph')).toMatchObject({ targets: ['tavi', 'lira', 'o1'], choices: ['rat', 'wolf', 'black-bear', 'giant-hyena', 'saber-toothed-tiger', 'giant-scorpion', 'hippopotamus', 'triceratops', 'mammoth', 'giant-ape'] });
    const ape = act(enc, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'] }));
    expect(eventsOf(ape.events, 'save')).toEqual([]);
    expect(shape(ape.encounter, 'lira')).toMatchObject({ index: 'giant-ape', name: 'Giant Ape', spell: 'polymorph' });
    expect(tempHp(ape.events)).toEqual([168]);
    const lira = who(ape.encounter, 'lira');
    expect([lira.size, lira.hp, lira.tempHp, lira.abilities.str, lira.abilities.int]).toEqual(['huge', who(enc, 'lira').hp, 168, 23, 5]);
    expect([who(ape.encounter, 'tavi').concentration, effects(ape.encounter, 'lira')]).toEqual(['polymorph', ['polymorph']]);
  });

  it('leaves the creature the Beast\'s attacks and nothing of its own class, gear or spells', () => {
    const own = turnOf(table(), 'lira');
    expect(turnOptions(own, 'lira').features.map((option) => option.feature)).toContain('second-wind');
    const ape = turnOf(act(table(), cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'] })).encounter, 'lira');
    expect(attacks(ape, 'lira')).toEqual(who(ape, 'lira').attacks!.map((attack) => attack.name));
    expect(attacks(ape, 'lira')).not.toEqual(attacks(own, 'lira'));
    expect([turnOptions(ape, 'lira').features, turnOptions(ape, 'lira').items]).toEqual([[], []]);
    // The Wizard that turns itself into a Beast casts nothing while it lasts, and still holds the spell.
    const self = act(table(), cast('tavi', 'polymorph', { slotLevel: 4, targets: ['tavi'] }));
    const later = passTo(self.encounter, 'tavi').encounter;
    expect([turnOptions(later, 'tavi').spells, who(later, 'tavi').concentration]).toEqual([[], 'polymorph']);
    expect(code(() => act(later, cast('tavi', 'fire-bolt', { targets: ['o1'] }), d20s([10], 3)))).toBe('wild-shaped');
  });

  it('takes the Beast the caster names when the target allows it, and refuses one that is stronger than the target', () => {
    const wolf = act(table(), cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'], choice: 'wolf' }));
    expect([shape(wolf.encounter, 'lira')!.index, who(wolf.encounter, 'lira').tempHp]).toEqual(['wolf', 11]);
    // A Fighter of level 7 can be no more than a Beast of Challenge Rating 7. (With none named it gets the strongest it can be.)
    expect(code(() => act(table(7), cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'], choice: 'tyrannosaurus-rex' })))).toBe('invalid-choice');
    const five = field([on(pc(knowing(hero('tavi', 7), 'polymorph')), 2, 6), on(pc(hero('lira', 5)), 3, 6), on(monster('ogre', 'o1', 'far'), 8, 6)]);
    expect(shape(act(five, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'] })).encounter, 'lira')!.index).toBe('triceratops');
    // It is on offer for Tavi, who is of level 7, and not for Lira.
    expect(turnOptions(five, 'tavi').spells.find((option) => option.spell === 'polymorph')!.choices).toContain('giant-ape');
    expect(code(() => act(five, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'], choice: 'giant-ape' })))).toBe('invalid-choice');
    expect(code(() => act(table(), cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'], choice: 'dragon' })))).toBe('invalid-choice');
  });

  it('turns an enemy that fails a Wisdom save into a Rat, until the first blow that takes its 1 Temporary Hit Point', () => {
    const enc = table();
    const saved = act(enc, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['o1'] }), d20s([19]));
    expect([shape(saved.encounter, 'o1'), who(saved.encounter, 'tavi').concentration]).toEqual([undefined, undefined]);
    const rat = act(enc, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['o1'] }), d20s([2]));
    const o1 = who(rat.encounter, 'o1');
    expect([o1.form!.index, o1.size, o1.tempHp, o1.hp, o1.attacks!.map((attack) => attack.name)]).toEqual(['rat', 'tiny', 1, who(enc, 'o1').hp, ['Bite']]);
    // An Ogre is a creature of Challenge Rating 2: no more than a Saber-Toothed Tiger.
    expect(code(() => act(enc, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['o1'], choice: 'mammoth' }), d20s([2])))).toBe('invalid-choice');
    const tiger = act(enc, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['o1'], choice: 'saber-toothed-tiger' }), d20s([2]));
    expect(who(tiger.encounter, 'o1').form!.index).toBe('saber-toothed-tiger');
    // Lira's sword: 1 of the damage is the Rat's, the rest the Ogre's own.
    const near = turnOf(rat.encounter, 'lira');
    who(near, 'o1').at = { x: 4, y: 6 };
    const struck = act(near, hit('lira', 'o1', attacks(near, 'lira')[0]!), d20s([15], 4));
    const back = who(struck.encounter, 'o1');
    const dealt = eventsOf(struck.events, 'damage')[0]!.amount;
    expect([back.form, back.size, back.tempHp, back.hp, back.attacks!.map((attack) => attack.name)]).toEqual([undefined, 'large', 0, who(enc, 'o1').hp - dealt + 1, who(enc, 'o1').attacks!.map((attack) => attack.name)]);
    expect([effects(struck.encounter, 'o1'), who(struck.encounter, 'tavi').concentration]).toEqual([[], undefined]);
  });

  it('ends with the caster\'s Concentration, and the Temporary Hit Points go with it', () => {
    const ape = act(table(), cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'] })).encounter;
    const other = act(passTo(ape, 'tavi').encounter, cast('tavi', 'hold-person', { slotLevel: 2, targets: ['lira'] }), d20s([19]));
    const lira = who(other.encounter, 'lira');
    expect([lira.form, lira.tempHp, lira.size, lira.abilities, lira.saveBonuses, lira.ac]).toEqual([undefined, 0, 'medium', who(table(), 'lira').abilities, who(table(), 'lira').saveBonuses, who(table(), 'lira').ac]);
  });

  it('takes a Mage its spells and its Counterspell, and gives them back', () => {
    const enc = field([on(pc(knowing(hero('tavi', 7), 'polymorph', 'hold-person')), 2, 6), on(pc(hero('lira', 7)), 3, 6), on(monster('mage', 'm1', 'far'), 8, 6)]);
    // The Mage tries to undo the Polymorph (the Wizard's Constitution save holds), then fails its own Wisdom save.
    const rat = act(enc, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['m1'] }), d20s([19, 2]));
    const m1 = who(rat.encounter, 'm1');
    expect([m1.form!.index, m1.spellcasting, m1.actions]).toEqual(['rat', undefined, undefined]);
    const ended = act(passTo(rat.encounter, 'tavi').encounter, cast('tavi', 'hold-person', { slotLevel: 2, targets: ['m1'] }), d20s([19]));
    expect(who(ended.encounter, 'm1').spellcasting).toEqual(who(enc, 'm1').spellcasting);
  });

  it('is ended by Dispel Magic, with a check when the slot is below the 4th level', () => {
    const enc = field([on(pc(knowing(hero('tavi', 7), 'polymorph')), 2, 6), on(pc(hero('lira', 7)), 3, 6), on(foe(knowing(hero('maren', 7), 'dispel-magic')), 8, 6)]);
    const ape = passTo(act(enc, cast('tavi', 'polymorph', { slotLevel: 4, targets: ['lira'] })).encounter, 'maren').encounter;
    const failed = act(ape, cast('maren', 'dispel-magic', { slotLevel: 3, targets: ['lira'] }), d20s([3]));
    expect(eventsOf(failed.events, 'check')).toMatchObject([{ dc: 14, success: false }]);
    expect(who(failed.encounter, 'lira').form?.index).toBe('giant-ape');
    const done = act(ape, cast('maren', 'dispel-magic', { slotLevel: 4, targets: ['lira'] }));
    expect([who(done.encounter, 'lira').form, who(done.encounter, 'lira').tempHp, who(done.encounter, 'tavi').concentration]).toEqual([undefined, 0, undefined]);
  });

  it('puts an end to a Druid\'s Wild Shape first: one form at a time', () => {
    const enc = field([on(pc(hero('yaren', 7)), 3, 6), on(pc(knowing(hero('tavi', 7), 'polymorph')), 2, 6), on(monster('ogre', 'o1', 'far'), 8, 6)]);
    const beast = who(enc, 'yaren').forms![0]!.index;
    const wild = act(enc, use('yaren', 'wild-shape', { choice: beast }));
    const ape = act(turnOf(wild.encounter, 'tavi'), cast('tavi', 'polymorph', { slotLevel: 4, targets: ['yaren'] }));
    expect([who(ape.encounter, 'yaren').form!.index, effects(ape.encounter, 'yaren')]).toEqual(['giant-ape', ['polymorph']]);
    expect(who(ape.encounter, 'yaren').form!.own.abilities).toEqual(who(enc, 'yaren').abilities);
  });
});

describe('Gaseous Form', () => {
  const table = (): Encounter => field([on(pc(knowing(hero('tavi', 7), 'gaseous-form')), 2, 6), on(pc(hero('lira', 7)), 3, 6), on(monster('ogre', 'o1', 'far'), 4, 6)]);
  const mist = (enc = table(), targets = ['lira'], slotLevel = 3) => act(enc, cast('tavi', 'gaseous-form', { slotLevel, targets }));

  it('makes a mist of a friend: it flies 10 feet a turn, strikes at nothing and uses nothing', () => {
    const enc = turnOf(mist().encounter, 'lira');
    const lira = who(enc, 'lira');
    expect([lira.form, lira.speed, lira.flies, lira.abilities, lira.size]).toMatchObject([{ index: 'gaseous-form', spell: 'gaseous-form' }, 10, true, who(table(), 'lira').abilities, 'medium']);
    const options = turnOptions(enc, 'lira');
    expect([options.movement, options.attacks, options.items, options.escapes]).toEqual([10, [], [], ['gaseous-form']]);
  });

  it('halves the damage of weapons, cannot be knocked Prone and has Advantage on Strength, Dexterity and Constitution saves', () => {
    const enc = turnOf(mist().encounter, 'o1');
    const struck = act(enc, swing(enc, 'o1', 'lira'), d20s([15], 4));
    const blow = eventsOf(struck.events, 'damage')[0]!;
    expect(blow.amount).toBe(Math.floor(blow.rolled / 2));
    // An enemy Sorcerer's Fireball: the mist rolls its Dexterity save twice.
    const duel = field([on(pc(knowing(hero('tavi', 7), 'gaseous-form')), 2, 6), on(pc(hero('lira', 7)), 3, 6), on(foe(hero('kaan', 5)), 10, 6)]);
    const burned = act(turnOf(mist(duel).encounter, 'kaan'), cast('kaan', 'fireball', { slotLevel: 3, at: { x: 3.5, y: 6.5 } }), d20s([3, 17, 3, 15], 2));
    expect(eventsOf(burned.events, 'save').find((event) => event.combatantId === 'lira')!.roll).toMatchObject({ mode: 'advantage' });
  });

  it('is left with an action, and the caster lets go when nobody is in the mist', () => {
    const two = turnOf(mist(table(), ['lira', 'tavi'], 4).encounter, 'lira');
    const out = act(two, { type: 'escape', actorId: 'lira', from: 'gaseous-form' });
    expect([who(out.encounter, 'lira').form, who(out.encounter, 'lira').speed, who(out.encounter, 'lira').turn.actions, who(out.encounter, 'tavi').concentration]).toEqual([undefined, who(table(), 'lira').speed, 0, 'gaseous-form']);
    const last = act(turnOf(out.encounter, 'tavi'), { type: 'escape', actorId: 'tavi' });
    expect([who(last.encounter, 'tavi').form, who(last.encounter, 'tavi').concentration]).toEqual([undefined, undefined]);
  });

  it('ends on a creature that drops to 0 Hit Points', () => {
    const enc = turnOf(mist().encounter, 'o1');
    who(enc, 'lira').hp = 1;
    const down = act(enc, swing(enc, 'o1', 'lira'), d20s([15], 4));
    expect([who(down.encounter, 'lira').hp, who(down.encounter, 'lira').form, who(down.encounter, 'lira').speed]).toEqual([0, undefined, who(table(), 'lira').speed]);
  });
});

describe('Blink', () => {
  const table = (): Encounter => field([on(pc(knowing(hero('tavi', 7), 'blink')), 2, 6), on(monster('ogre', 'o1', 'far'), 3, 6), on(pc(hero('lira', 7)), 9, 6)]);
  /** The Wizard has cast the spell and ends its turn with this d6. */
  const blinked = (d6: number) => act(act(table(), cast('tavi', 'blink', { slotLevel: 3 })).encounter, { type: 'end_turn', actorId: 'tavi' }, d20s([], d6));

  it('takes the caster to the Ethereal Plane on a 4 or higher as its turn ends: nothing reaches it there', () => {
    expect(effects(blinked(3).encounter, 'tavi')).toEqual(['blink']);
    expect(effects(blinked(4).encounter, 'tavi')).toEqual(['blink', 'ethereal']);
    const away = turnOf(blinked(4).encounter, 'o1');
    expect(attacks(away, 'o1').length).toBeGreaterThan(0);
    expect(turnOptions(away, 'o1').attacks.flatMap((option) => option.targets)).not.toContain('tavi');
    expect(code(() => act(away, swing(away, 'o1', 'tavi'), d20s([15], 4)))).toBe('invalid-target');
  });

  it('brings it back as its next turn starts', () => {
    const back = passTo(blinked(6).encounter, 'tavi').encounter;
    expect([effects(back, 'tavi'), who(back, 'tavi').at]).toEqual([['blink'], who(table(), 'tavi').at]);
  });
});
