import { armorClassOf, distanceFeet, effectiveSpeed, resistsType, turnOptions, type Character, type CombatEvent, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { describeCombatEvents } from '../describe.ts';
import { field, on, terrace } from './board-helpers.ts';
import { act, arena, cast, code, d20s, eventsOf, foe, hero, hit, knowing, monster, pc, stand, turnOf } from './helpers.ts';

const who = (enc: Encounter, id: string) => enc.combatants[id]!;
const effectsOf = (enc: Encounter, id: string): string[] => who(enc, id).effects.map((state) => state.id);
const spellOf = (enc: Encounter, id: string, spell: string) => turnOptions(enc, id).spells.find((option) => option.spell === spell);

describe('Spare the Dying', () => {
  it('makes a dying friend Stable without a roll, and the log shows no die', () => {
    const enc = arena([pc(hero('maren', 1)), pc(hero('lira', 1)), monster('ogre', 'o1', 'far')]);
    Object.assign(who(enc, 'lira'), { hp: 0, conditions: [{ id: 'unconscious', source: 'dying' }, { id: 'prone', source: 'dying' }], deathSaves: { successes: 0, failures: 1 } });
    const spared = act(enc, cast('maren', 'spare-the-dying', { targets: ['lira'] }), d20s([]));
    expect(who(spared.encounter, 'lira')).toMatchObject({ hp: 0, stable: true, deathSaves: { successes: 0, failures: 0 } });
    expect(eventsOf(spared.events, 'death_save')).toEqual([]);
    expect(describeCombatEvents(spared.events, spared.encounter, 'tr').at(-1)).toBe('Lira stabil hale geldi: 0 Sağlık Puanı ile Bilinçsiz, artık Ölüm Kurtarma Atışı yapmıyor.');
    expect(describeCombatEvents(spared.events, spared.encounter, 'en').at(-1)).toBe('Lira is now Stable: Unconscious at 0 Hit Points, with no more Death Saving Throws to make.');
  });
});

describe('spells that help a roll', () => {
  it('Guidance: 1d4 on ability checks with the skill chosen, while its caster concentrates', () => {
    const enc = arena([pc(hero('maren', 5)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
    stand(enc, 'o1', 4, 6);
    expect(spellOf(enc, 'maren', 'guidance')).toMatchObject({ choices: expect.arrayContaining(['athletics', 'stealth']), targets: ['maren', 'lira'] });
    expect(code(() => act(enc, cast('maren', 'guidance', { targets: ['lira'], choice: 'cooking' })))).toBe('invalid-choice');
    expect(code(() => act(enc, cast('maren', 'guidance', { targets: ['o1'], choice: 'athletics' })))).toBe('invalid-target');
    const guided = act(enc, cast('maren', 'guidance', { targets: ['lira'], choice: 'athletics' })).encounter;
    expect(who(guided, 'maren').concentration).toBe('guidance');
    expect(who(guided, 'lira').effects).toContainEqual(expect.objectContaining({ id: 'guidance', choice: 'athletics', origin: { spell: 'guidance', level: 0 } }));
    // Held by the Ogre, Lira pulls free with Athletics: the d4 is on the roll.
    who(guided, 'lira').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 12 });
    const out = act(turnOf(guided, 'lira'), { type: 'escape', actorId: 'lira' }, d20s([10], 3));
    const roll = eventsOf(out.events, 'check')[0]!;
    expect(roll.check).toBe('athletics');
    expect(roll.roll.extra).toContainEqual({ label: 'Guidance', value: 3 });
    // Another skill gains nothing from it.
    const other = act(enc, cast('maren', 'guidance', { targets: ['lira'], choice: 'stealth' })).encounter;
    who(other, 'lira').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 12 });
    const plainRoll = eventsOf(act(turnOf(other, 'lira'), { type: 'escape', actorId: 'lira' }, d20s([10], 3)).events, 'check')[0]!;
    expect(plainRoll.roll.extra ?? []).not.toContainEqual(expect.objectContaining({ label: 'Guidance' }));
  });

  it('Enhance Ability: Advantage on checks with one ability, for one creature more with each slot level', () => {
    const maren = knowing(hero('maren', 5), 'enhance-ability');
    const enc = arena([pc(maren), pc(hero('lira', 5)), pc(hero('korg', 5)), monster('ogre', 'o1', 'near')]);
    stand(enc, 'o1', 4, 6);
    expect(spellOf(enc, 'maren', 'enhance-ability')).toMatchObject({ choices: ['str', 'dex', 'int', 'wis', 'cha'] });
    expect(code(() => act(enc, cast('maren', 'enhance-ability', { targets: ['lira', 'korg'], choice: 'str', slotLevel: 2 })))).toBe('too-many-targets');
    const strong = act(enc, cast('maren', 'enhance-ability', { targets: ['lira', 'korg'], choice: 'str', slotLevel: 3 })).encounter;
    expect(effectsOf(strong, 'korg')).toContain('enhance-ability');
    who(strong, 'lira').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 12 });
    const out = act(turnOf(strong, 'lira'), { type: 'escape', actorId: 'lira' }, d20s([3, 15]));
    expect(eventsOf(out.events, 'check')[0]!.roll).toMatchObject({ mode: 'advantage', advantage: ['Enhance Ability'] });
    // It ends with its caster's Concentration.
    const dropped = act(turnOf(turnOf(strong, 'o1'), 'maren'), cast('maren', 'guidance', { targets: ['lira'], choice: 'athletics' })).encounter;
    expect(effectsOf(dropped, 'lira')).toEqual(['guidance']);
    expect(effectsOf(dropped, 'korg')).toEqual([]);
  });
});

describe('spells that change where and how big a creature is', () => {
  it('Enlarge/Reduce: a size larger or smaller, Strength rolls that follow, and 1d4 on weapon damage', () => {
    const tavi = knowing(hero('tavi', 5), 'enlarge-reduce');
    const enc = arena([pc(tavi), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
    expect(spellOf(enc, 'tavi', 'enlarge-reduce')).toMatchObject({ choices: ['enlarge', 'reduce'], targets: ['tavi', 'lira', 'o1'] });
    const grown = act(enc, cast('tavi', 'enlarge-reduce', { targets: ['lira'], choice: 'enlarge' })).encounter;
    expect(who(grown, 'lira')).toMatchObject({ size: 'large', effects: [expect.objectContaining({ id: 'enlarged', choice: 'medium' })] });
    // Every die shows a 2: the Greatsword's 2d6 and the d4 of her new size.
    const blade = who(grown, 'lira').weapons!.find((carried) => carried.def.damageType === 'slashing')!.def.index;
    const struck = act(turnOf(grown, 'lira'), hit('lira', 'o1', blade), d20s([18], 2));
    expect(eventsOf(struck.events, 'damage')[0]!.parts.map((part) => `${part.label} ${part.dice}`)).toContain('Enlarge 1d4');
    // Strength checks and Strength saving throws have Advantage.
    stand(grown, 'o1', 5, 6);
    who(grown, 'lira').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 12 });
    expect(eventsOf(act(turnOf(grown, 'lira'), { type: 'escape', actorId: 'lira' }, d20s([3, 15])).events, 'check')[0]!.roll.advantage).toEqual(['Enlarge']);
    // When the caster's Concentration ends she is Medium again.
    const over = act(turnOf(turnOf(grown, 'lira'), 'tavi'), cast('tavi', 'haste', { targets: ['tavi'] })).encounter;
    expect(who(over, 'lira')).toMatchObject({ size: 'medium', effects: [] });
  });

  it('Enlarge/Reduce: an unwilling creature saves with Constitution, and a reduced one hits 1d4 softer', () => {
    const tavi = knowing(hero('tavi', 5), 'enlarge-reduce');
    const enc = arena([pc(tavi), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
    const saved = act(enc, cast('tavi', 'enlarge-reduce', { targets: ['o1'], choice: 'reduce' }), d20s([19]));
    expect(eventsOf(saved.events, 'save')[0]).toMatchObject({ combatantId: 'o1', ability: 'con', success: true });
    expect(who(saved.encounter, 'o1').size).toBe('large');
    const shrunk = act(enc, cast('tavi', 'enlarge-reduce', { targets: ['o1'], choice: 'reduce' }), d20s([2])).encounter;
    expect(who(shrunk, 'o1')).toMatchObject({ size: 'medium', effects: [expect.objectContaining({ id: 'reduced', choice: 'large' })] });
    // The Greatclub: 2d8 + 4 with every die a 2 is 8, and the d4 takes 2 of it.
    stand(shrunk, 'o1', 4, 6);
    const blow = act(turnOf(shrunk, 'o1'), { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: 'Greatclub' }, d20s([18], 2));
    expect(eventsOf(blow.events, 'damage')[0]).toMatchObject({ targetId: 'lira', rolled: 6 });
  });

  it('Levitate: 20 feet up, out of reach of what stands on the ground and unable to walk', () => {
    const tavi = knowing(hero('tavi', 5), 'levitate');
    const enc = arena([pc(tavi), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
    stand(enc, 'o1', 4, 6);
    expect(distanceFeet(enc, who(enc, 'lira'), who(enc, 'o1'))).toBe(5);
    const held = act(enc, cast('tavi', 'levitate', { targets: ['o1'] }), d20s([19])).encounter;
    expect(effectsOf(held, 'o1')).toEqual([]);
    const lifted = act(enc, cast('tavi', 'levitate', { targets: ['o1'] }), d20s([2])).encounter;
    expect(who(lifted, 'o1').effects).toContainEqual(expect.objectContaining({ id: 'levitate', value: 20, concentrationOf: 'tavi' }));
    expect(effectiveSpeed(who(lifted, 'o1'))).toBe(0);
    expect(distanceFeet(lifted, who(lifted, 'lira'), who(lifted, 'o1'))).toBe(20);
    // Neither can strike the other with what it holds; an arrow still flies.
    const hers = turnOf(lifted, 'lira');
    const blade = who(hers, 'lira').weapons!.find((carried) => carried.def.damageType === 'slashing')!.def.index;
    expect(code(() => act(hers, hit('lira', 'o1', blade), d20s([18])))).not.toBe('no error');
    expect(turnOptions(turnOf(lifted, 'o1'), 'o1').attacks.flatMap((attack) => attack.targets ?? []).filter((target) => target.how === 'melee')).toEqual([]);
    expect(turnOptions(turnOf(lifted, 'o1'), 'o1').movement).toBe(0);
    // A friend who is lifted makes no save, and comes down when the caster stops concentrating.
    const up = act(enc, cast('tavi', 'levitate', { targets: ['lira'] }), d20s([])).encounter;
    expect(effectsOf(up, 'lira')).toEqual(['levitate']);
    who(up, 'tavi').hp = 1;
    stand(up, 'tavi', 2, 12);
    stand(up, 'o1', 3, 11);
    const down = act(turnOf(up, 'o1'), { type: 'attack', actorId: 'o1', targetId: 'tavi', weapon: 'Greatclub' }, d20s([18], 2)).encounter;
    expect(effectsOf(down, 'lira')).toEqual([]);
  });
});

describe('Sanctuary', () => {
  const warded = () => {
    const maren = knowing(hero('maren', 5), 'sanctuary');
    const enc = arena([pc(maren), pc(hero('lira', 5)), monster('ogre', 'o1', 'near'), foe(hero('tavi', 5))]);
    stand(enc, 'o1', 4, 6);
    const cast_ = act(enc, cast('maren', 'sanctuary', { targets: ['lira'] }));
    return { enc: cast_.encounter, dc: enc.combatants.maren!.sheet!.spellcasting!.saveDc };
  };

  it('is cast with a Bonus Action and asks a Wisdom save of whoever attacks the warded creature', () => {
    const { enc, dc } = warded();
    expect(who(enc, 'maren').turn).toMatchObject({ bonusUsed: true, actions: 1 });
    expect(who(enc, 'lira').effects).toContainEqual(expect.objectContaining({ id: 'sanctuary', dc, until: { at: 'start', of: 'maren', turns: 10 } }));
    // The Ogre fails the save: the blow is lost, and for the rest of its turn Lira is not among those it can strike.
    const ogres = turnOf(enc, 'o1');
    const lost = act(ogres, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: 'Greatclub' }, d20s([2]));
    expect(eventsOf(lost.events, 'save')[0]).toMatchObject({ combatantId: 'o1', ability: 'wis', dc, success: false, source: 'sanctuary' });
    expect(eventsOf(lost.events, 'attack')).toEqual([]);
    expect(eventsOf(lost.events, 'damage')).toEqual([]);
    expect(who(lost.encounter, 'o1').turn.actions).toBe(0);
    who(lost.encounter, 'o1').turn.actions = 1;
    expect(turnOptions(lost.encounter, 'o1').attacks.flatMap((attack) => (attack.targets ?? []).map((target) => target.id))).not.toContain('lira');
    expect(() => act(lost.encounter, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: 'Greatclub' }, d20s([18]))).toThrow(/warded by Sanctuary/);
    // The log names the ward, not the creature under it, and keeps the engine's own count of the save to itself.
    expect(describeCombatEvents(lost.events, lost.encounter, 'en')).toContain('Sanctuary wards Lira: what Ogre aimed at it is lost.');
    who(lost.encounter, 'o1').turn.actions = 0;
    const over = act(lost.encounter, { type: 'end_turn', actorId: 'o1' }, d20s([10]));
    expect(eventsOf([...lost.events, ...over.events], 'effect').map((event) => event.effect)).not.toContain('sanctuary-save');
    expect(effectsOf(over.encounter, 'o1')).not.toContain('sanctuary-save');
    // On its next turn it tries again, and with the save made it strikes as it would anyone.
    const again = turnOf(turnOf(lost.encounter, 'maren'), 'o1');
    const through = act(again, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: 'Greatclub' }, d20s([19, 18], 2));
    expect(eventsOf(through.events, 'save')[0]).toMatchObject({ success: true });
    expect(eventsOf(through.events, 'damage')[0]).toMatchObject({ targetId: 'lira' });
  });

  it('turns a damaging spell aimed at the creature away, and lets an area through', () => {
    const { enc } = warded();
    const his = turnOf(enc, 'tavi');
    const slots = [...who(his, 'tavi').slots!];
    // Scorching Ray at Lira alone: the save fails, the rays are lost and the slot is spent.
    const rays = act(his, cast('tavi', 'scorching-ray', { targets: ['lira', 'lira', 'lira'] }), d20s([2]));
    expect(eventsOf(rays.events, 'attack')).toEqual([]);
    expect(who(rays.encounter, 'tavi').slots![1]).toBe(slots[1]! - 1);
    // A Fireball asks nobody: Lira burns with the rest.
    const ball = act(his, cast('tavi', 'fireball', { targets: ['lira', 'maren'] }), d20s([10, 10], 2));
    expect(eventsOf(ball.events, 'save').map((event) => event.source)).not.toContain('sanctuary');
    expect(eventsOf(ball.events, 'damage').map((event) => event.targetId)).toContain('lira');
  });

  it('ends when the warded creature attacks, casts a spell or deals damage', () => {
    const { enc } = warded();
    const hers = turnOf(enc, 'lira');
    const blade = who(hers, 'lira').weapons!.find((carried) => carried.def.damageType === 'slashing')!.def.index;
    expect(effectsOf(act(hers, hit('lira', 'o1', blade), d20s([2])).encounter, 'lira')).not.toContain('sanctuary');
    // Maren wards herself and then casts Sacred Flame.
    const self = act(turnOf(turnOf(enc, 'o1'), 'maren'), cast('maren', 'sanctuary', { targets: ['maren'] })).encounter;
    expect(effectsOf(self, 'maren')).toContain('sanctuary');
    expect(effectsOf(act(self, cast('maren', 'sacred-flame', { targets: ['o1'] }), d20s([19])).encounter, 'maren')).not.toContain('sanctuary');
  });
});

describe('Feather Fall', () => {
  const bard = knowing(hero('melis', 5), 'feather-fall');
  /** An enemy Druid on the terrace blows whoever stands at its edge over it with Thunderwave; the Bard watches from below. */
  const blown = (steps: number, melis: Character = bard, ...more: Combatant[]) => {
    const enc = field([on(foe(hero('yaren', 5)), 8, 6), on(pc(hero('lira', 5)), 7, 6), on(pc(melis), 3, 6), ...more], terrace(steps));
    return act(enc, cast('yaren', 'thunderwave', { slotLevel: 1, toward: { x: 5, y: 6.5 } }), d20s([2, 2], 6));
  };
  const sources = (events: readonly CombatEvent[]) => eventsOf(events, 'damage').map((event) => `${event.targetId} ${event.source}`);

  it('is cast by a friend within 60 feet as a Reaction, and the falling creature lands unhurt and on its feet', () => {
    const soft = blown(4);
    expect(eventsOf(soft.events, 'fall')).toMatchObject([{ combatantId: 'lira', feet: 20 }]);
    expect(eventsOf(soft.events, 'spell').map((event) => [event.casterId, event.spell, event.targets])).toEqual([['yaren', 'thunderwave', ['lira']], ['melis', 'feather-fall', ['lira']]]);
    expect(sources(soft.events)).toEqual(['lira Thunderwave']);
    expect(who(soft.encounter, 'lira').conditions).toEqual([]);
    expect(who(soft.encounter, 'melis')).toMatchObject({ reactionUsed: true, slots: expect.arrayContaining([3]) });
    // With the switch off the Bard keeps the slot, and the fall deals its 2d6.
    const off = blown(4, { ...bard, settings: { ...bard.settings, reactions: { 'feather-fall': false } } });
    expect(sources(off.events)).toEqual(['lira Thunderwave', 'lira Fall']);
    expect(eventsOf(off.events, 'damage')[1]!.parts[0]!.dice).toBe('2d6');
    // Ten feet are not worth a spell slot to someone in good health.
    expect(sources(blown(2).events)).toEqual(['lira Thunderwave', 'lira Fall']);
  });

  it('holds everyone who falls in the same moment with one casting, and the caster can be among them', () => {
    const both = blown(4, bard, on(pc(hero('korg', 5)), 7, 7));
    expect(eventsOf(both.events, 'fall').map((event) => event.combatantId).sort()).toEqual(['korg', 'lira']);
    expect(eventsOf(both.events, 'spell').filter((event) => event.spell === 'feather-fall')).toHaveLength(1);
    expect(sources(both.events).filter((line) => line.endsWith('Fall'))).toEqual([]);
    // The Bard herself at the edge.
    const enc = field([on(foe(hero('yaren', 5)), 8, 6), on(pc(bard), 7, 6)], terrace(4));
    const own = act(enc, cast('yaren', 'thunderwave', { slotLevel: 1, toward: { x: 5, y: 6.5 } }), d20s([2], 6));
    expect(eventsOf(own.events, 'spell').map((event) => [event.casterId, event.spell])).toContainEqual(['melis', 'feather-fall']);
    expect(sources(own.events)).toEqual(['melis Thunderwave']);
  });
});

describe('spells that take the edge off damage', () => {
  it('Resistance: 1d4 off damage of the type chosen, once a turn', () => {
    // An enemy Fighter with two attacks a turn and a Greatsword.
    const enc = arena([pc(hero('maren', 5)), pc(hero('korg', 5)), foe(hero('lira', 5), 'near')]);
    const warded = act(enc, cast('maren', 'resistance', { targets: ['korg'], choice: 'slashing' })).encounter;
    expect(who(warded, 'korg').effects).toContainEqual(expect.objectContaining({ id: 'resistance', damageType: 'slashing' }));
    const blade = who(warded, 'lira').weapons!.find((carried) => carried.def.damageType === 'slashing')!.def.index;
    const hers = turnOf(warded, 'lira');
    // Every die shows a 2: the first blow of the turn loses 2 more to the cantrip, the second loses nothing.
    const first = act(hers, hit('lira', 'korg', blade), d20s([18], 2));
    const second = act(first.encounter, hit('lira', 'korg', blade), d20s([18], 2));
    const [softened] = eventsOf(first.events, 'damage');
    const [whole] = eventsOf(second.events, 'damage');
    expect(softened!.adjustments).toEqual(['reduced']);
    expect(whole!.adjustments).toEqual([]);
    expect(softened!.rolled).toBe(whole!.rolled);
    expect(softened!.amount).toBe(whole!.amount - 2);
    // On the next turn it works again.
    const later = act(turnOf(turnOf(second.encounter, 'maren'), 'lira'), hit('lira', 'korg', blade), d20s([18], 2));
    expect(eventsOf(later.events, 'damage')[0]!.amount).toBe(softened!.amount);
  });

  it('Protection from Poison: ends Poisoned, and Resistance to Poison damage after', () => {
    const maren = knowing(hero('maren', 5), 'protection-from-poison');
    const enc = arena([pc(maren), pc(hero('lira', 5)), monster('ogre', 'o1', 'far')]);
    who(enc, 'lira').conditions.push({ id: 'poisoned', source: 'a bite' });
    expect(resistsType(who(enc, 'lira'), 'poison')).toBe(false);
    const cured = act(enc, cast('maren', 'protection-from-poison', { targets: ['lira'] })).encounter;
    expect(who(cured, 'lira').conditions).toEqual([]);
    expect(resistsType(who(cured, 'lira'), 'poison')).toBe(true);
    // It asks no Concentration, and stays.
    expect(who(cured, 'maren').concentration).toBeUndefined();
  });

  it('Warding Bond: +1 to Armor Class and saves and Resistance to all damage, and the warden shares the wounds', () => {
    const maren = knowing(hero('maren', 5), 'warding-bond');
    const enc = arena([pc(maren), pc(hero('lira', 5)), pc(hero('korg', 5)), monster('ogre', 'o1', 'near')]);
    // Not on the caster itself.
    expect(spellOf(enc, 'maren', 'warding-bond')!.targets).toEqual(['lira', 'korg']);
    expect(code(() => act(enc, cast('maren', 'warding-bond', { targets: ['maren'] })))).toBe('invalid-target');
    const ac = armorClassOf(who(enc, 'lira'));
    const bound = act(enc, cast('maren', 'warding-bond', { targets: ['lira'] })).encounter;
    expect(armorClassOf(who(bound, 'lira'))).toBe(ac + 1);
    expect(who(bound, 'maren').concentration).toBeUndefined();
    // The Ogre hits Lira for 8: Resistance halves it, and Maren takes the 4 that Lira took.
    const blow = act(turnOf(bound, 'o1'), { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: 'Greatclub' }, d20s([18], 2));
    const [taken, shared] = eventsOf(blow.events, 'damage');
    expect(taken).toMatchObject({ targetId: 'lira', rolled: 8, amount: 4, adjustments: ['resistance'] });
    expect(shared).toMatchObject({ targetId: 'maren', source: 'Warding Bond', amount: 4 });
    const before = blow.encounter;
    // More than 60 feet apart at the end of a turn, the bond is gone.
    stand(before, 'lira', 18, 6);
    const apart = act(turnOf(before, 'korg'), { type: 'end_turn', actorId: 'korg' }).encounter;
    expect(effectsOf(apart, 'lira')).not.toContain('warding-bond');
    // Cast on another, the first bond ends; when the warden drops, so does the bond.
    const moved = act(turnOf(turnOf(bound, 'o1'), 'maren'), cast('maren', 'warding-bond', { targets: ['korg'] })).encounter;
    expect([effectsOf(moved, 'lira'), effectsOf(moved, 'korg')]).toEqual([[], ['warding-bond']]);
    who(moved, 'maren').hp = 1;
    const felled = act(turnOf(moved, 'o1'), { type: 'attack', actorId: 'o1', targetId: 'maren', weapon: 'Greatclub' }, d20s([18], 2)).encounter;
    expect(who(felled, 'maren').hp).toBe(0);
    expect(effectsOf(felled, 'korg')).toEqual([]);
  });
});
