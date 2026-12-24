import { autoTurn, lastingAreas, seededRng, turnOptions, type CombatCommand, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { describeCombatEvents } from '../describe.ts';
import { act, arena, cast, content, d20s, engaged, eventsOf, hero, hit, knowing, monster, pc, saveOf, stand, turnOf, used } from './helpers.ts';

/**
 * What the strongest stat blocks do besides their attacks: auras that work
 * on whoever starts its turn in them, breaths that weaken, a bow that kills,
 * the Legendary Actions that age and wither.
 */

const special = (actorId: string, action: string, ...targets: string[]): CombatCommand => ({ type: 'special', actorId, action, targets });
const of = (enc: Encounter, id: string): Combatant => enc.combatants[id]!;
const conditions = (enc: Encounter, id: string): string[] => of(enc, id).conditions.map((state) => state.id).sort();
const effects = (enc: Encounter, id: string): string[] => of(enc, id).effects.map((state) => state.id);
const end = (enc: Encounter, id: string, faces: number[] = [], other = 3) => act(enc, { type: 'end_turn', actorId: id }, d20s(faces, other));
/** The same fight with the turns in this order, the first creature about to act. */
const inOrder = (enc: Encounter, ...order: string[]): Encounter => ({ ...structuredClone(enc), order, turnIndex: 0 });

describe('presences', () => {
  it('makes whoever starts its turn in a Stench save, and leaves alone one that made the save', () => {
    const field = inOrder(engaged(arena([pc(hero('lira', 5)), pc(hero('korg', 5)), monster('ghast', 'm', 'near')]), 'm', 'lira'), 'm', 'lira', 'korg');
    stand(field, 'korg', 12, 2);
    // Lira starts her turn next to the ghast and fails: Poisoned until the start of her next turn.
    const reeks = end(field, 'm', [3]);
    expect(used(reeks)).toEqual(['Stench']);
    expect(saveOf(reeks)).toMatchObject({ combatantId: 'lira', ability: 'con', dc: 10, success: false });
    expect(conditions(reeks.encounter, 'lira')).toEqual(['poisoned']);
    expect(lastingAreas(reeks.encounter).find((area) => area.source === 'Stench')).toMatchObject({ who: 'enemies', casterId: 'm' });
    // Korg is far from it: nothing for him.
    const far = end(reeks.encounter, 'lira');
    expect(used(far)).toEqual([]);
    // Round two: the poison is gone as her turn starts, and she saves this time. From then on the stench is nothing to her.
    const again = end(end(far.encounter, 'korg').encounter, 'm', [18]);
    expect(saveOf(again)).toMatchObject({ combatantId: 'lira', success: true });
    expect(conditions(again.encounter, 'lira')).toEqual([]);
    expect(effects(again.encounter, 'lira')).toContain('inured');
    const third = end(end(end(again.encounter, 'lira').encounter, 'korg').encounter, 'm', [3]);
    expect(used(third)).toEqual([]);
  });

  it('frightens the enemies of a Pit Fiend within 20 feet, while the fiend can act', () => {
    // (It comes in from afar: a fight that opens inside the aura asks for the save at once.)
    const field = inOrder(arena([pc(hero('tavi', 17)), monster('pit-fiend', 'm', 'far')]), 'm', 'tavi');
    stand(field, 'm', 6, 4);
    stand(field, 'tavi', 3, 4);
    expect(content.monster('pit-fiend')!.actions!.find((action) => action.name === 'Fear Aura')).toMatchObject({ time: 'presence', inures: true, target: { shape: { kind: 'emanation', feet: 20 } } });
    const fear = end(field, 'm', [2, 2, 2]);
    expect(saveOf(fear)).toMatchObject({ combatantId: 'tavi', ability: 'wis', dc: 21, success: false });
    expect(conditions(fear.encounter, 'tavi')).toEqual(['frightened']);
    expect(describeCombatEvents(fear.events, fear.encounter, 'en').join(' ')).toContain('Fear Aura');
    // Stunned, it gives off nothing.
    const stunned = structuredClone(field);
    of(stunned, 'm').conditions.push({ id: 'stunned', source: 'test' });
    expect(used(end(stunned, 'm', [2, 2, 2]))).toEqual([]);
    // Out of the aura, nothing either.
    stand(field, 'tavi', 14, 4);
    expect(used(end(field, 'm', [2, 2, 2]))).toEqual([]);
  });
});

describe('breaths and bows', () => {
  it('weakens with a gold dragon\'s breath: Disadvantage on Strength, a die off the damage, a save each turn to be rid of it', () => {
    const field = engaged(arena([pc(hero('korg', 9)), pc(hero('tavi', 9)), monster('young-gold-dragon', 'm', 'near')]), 'm', 'korg');
    stand(field, 'tavi', 14, 8);
    const breath = act(turnOf(field, 'm'), special('m', 'Weakening Breath', 'korg'), d20s([2, 2, 2]));
    expect(saveOf(breath)).toMatchObject({ combatantId: 'korg', ability: 'str', dc: 17, success: false });
    expect(of(breath.encounter, 'korg').effects.find((state) => state.id === 'weakened')).toMatchObject({ value: 6, save: { ability: 'str', dc: 17 } });
    // Nobody new to weaken: left to itself the dragon keeps to its claws, and a second breath lays nothing more on him.
    const second = structuredClone(breath.encounter);
    of(second, 'm').turn.actions = 1;
    expect(used(autoTurn(second, seededRng(3)))).not.toContain('Weakening Breath');
    const twice = act(second, special('m', 'Weakening Breath', 'korg'), d20s([2, 2, 2]));
    expect(effects(twice.encounter, 'korg').filter((id) => id === 'weakened')).toHaveLength(1);
    // Korg swings with Disadvantage, and a d6 comes off what he deals.
    const korg = turnOf(breath.encounter, 'korg');
    expect(turnOptions(korg, 'korg').attacks.find((attack) => attack.weapon === 'greataxe')!.targets[0]).toMatchObject({ disadvantage: expect.arrayContaining(['Weakening Breath']) });
    const blow = act(korg, hit('korg', 'm', 'greataxe'), d20s(Array(6).fill(18), 4));
    expect(eventsOf(blow.events, 'damage')[0]).toMatchObject({ adjustments: expect.arrayContaining(['reduced']) });
    // His save at the end of the turn ends it.
    const freed = end(blow.encounter, 'korg', Array(6).fill(19));
    expect(effects(freed.encounter, 'korg')).not.toContain('weakened');
  });

  it('kills with a Slaying Bow a creature of 100 Hit Points or fewer that fails the save, and wounds a stronger one', () => {
    const solar = content.monster('solar')!.actions!.find((action) => action.name === 'Slaying Bow');
    expect(solar).toMatchObject({ dropsAtOrBelow: 100, slays: true, multiattack: 'replaces', target: { max: 1, range: 600 } });
    const field = inOrder(arena([pc(hero('tavi', 15)), pc(hero('korg', 17)), monster('solar', 'm', 'far')]), 'm', 'tavi', 'korg');
    expect(of(field, 'tavi').hp).toBeLessThanOrEqual(100);
    expect(of(field, 'korg').hp).toBeGreaterThan(100);
    const shot = act(field, special('m', 'Slaying Bow', 'tavi'), d20s(Array(4).fill(2)));
    expect(of(shot.encounter, 'tavi')).toMatchObject({ hp: 0, dead: true });
    expect(eventsOf(shot.events, 'damage')).toEqual([]);
    // The stronger one takes the arrow: 4d8 + 6 Piercing and 8d8 Radiant.
    const wound = act(field, special('m', 'Slaying Bow', 'korg'), d20s(Array(4).fill(2), 4));
    expect(of(wound.encounter, 'korg').dead).toBe(false);
    expect(eventsOf(wound.events, 'damage')[0]!.parts.map((part) => `${part.dice} ${part.type}`)).toEqual(['4d8+6 piercing', '8d8 radiant']);
    // A save, and the arrow misses.
    const dodged = act(field, special('m', 'Slaying Bow', 'tavi'), d20s([20]));
    expect(of(dodged.encounter, 'tavi').hp).toBe(of(field, 'tavi').hp);
  });
});

describe('Legendary Actions of the strongest', () => {
  it('ages with the Weight of Years: a level of Exhaustion on a failed save', () => {
    const field = inOrder(arena([pc(hero('tavi', 17)), monster('sphinx-of-valor', 'm', 'far')]), 'tavi', 'm');
    const aged = end(field, 'tavi', [2, 2, 2, 2]);
    expect(used(aged)[0]).toBe('Weight of Years');
    expect(saveOf(aged)).toMatchObject({ combatantId: 'tavi', ability: 'con', dc: 16, success: false });
    expect(of(aged.encounter, 'tavi').exhaustion).toBe(1);
    expect(eventsOf(aged.events, 'exhaustion')).toMatchObject([{ combatantId: 'tavi', level: 1 }]);
  });

  it('withers the living around a lich with Disrupt Life, and leaves the Undead alone', () => {
    expect(content.monster('lich')!.legendary!.actions.find((action) => action.name === 'Disrupt Life')).toMatchObject({
      once: true,
      special: { save: { ability: 'con', dc: 20 }, onSuccess: 'half', target: { notTypes: ['undead'], shape: { kind: 'emanation', feet: 20 } } },
    });
    const field = inOrder(engaged(arena([pc(hero('lira', 17)), monster('lich', 'm', 'near'), monster('zombie', 'z', 'near')]), 'm', 'lira'), 'lira', 'm', 'z');
    const withered = end(field, 'lira', [2, 2, 2, 2]);
    expect(used(withered)[0]).toBe('Disrupt Life');
    expect(eventsOf(withered.events, 'damage').map((event) => [event.targetId, event.parts[0]!.dice, event.parts[0]!.type])).toEqual([['lira', '9d6', 'necrotic']]);
  });

  it('gives a Tarrasque its Thunderous Bellow: a cone of 150 feet that deafens and frightens', () => {
    expect(content.monster('tarrasque')!.actions!.find((action) => action.name === 'Thunderous Bellow')).toMatchObject({
      save: { ability: 'con', dc: 27 },
      onSuccess: 'half',
      recharge: 5,
      damage: [{ dice: '12d12', type: 'thunder' }],
      target: { shape: { kind: 'cone', feet: 150 } },
    });
    const field = inOrder(arena([pc(hero('korg', 20)), monster('tarrasque', 'm', 'far')]), 'm', 'korg');
    const bellow = act(field, special('m', 'Thunderous Bellow', 'korg'), d20s([2, 2, 2], 2));
    expect(conditions(bellow.encounter, 'korg')).toEqual(['deafened', 'frightened']);
  });
});

describe('Reactive', () => {
  it('gives a Marilith a Reaction on every turn of the fight', () => {
    expect(content.monster('marilith')!.passives).toMatchObject({ reactive: true, parry: { bonus: 5 } });
    const field = inOrder(engaged(engaged(arena([pc(hero('lira', 17)), pc(hero('korg', 17)), monster('marilith', 'm', 'near')]), 'm', 'lira'), 'm', 'korg'), 'lira', 'korg', 'm');
    const spent = structuredClone(field);
    of(spent, 'm').reactionUsed = true;
    // Lira's turn ends, Korg's begins: the Reaction is back.
    expect(of(end(spent, 'lira').encounter, 'm').reactionUsed).toBe(false);
    // Another creature keeps a spent Reaction until its own turn.
    of(spent, 'korg').reactionUsed = true;
    const next = end(spent, 'lira').encounter;
    expect(of(next, 'korg').reactionUsed).toBe(false);
    of(next, 'lira').reactionUsed = true;
    expect(of(end(next, 'korg').encounter, 'lira').reactionUsed).toBe(true);
  });
});

describe('teleports of the stat blocks', () => {
  const feet = (enc: Encounter, a: string, b: string): number => Math.max(Math.abs(of(enc, a).at!.x - of(enc, b).at!.x), Math.abs(of(enc, a).at!.y - of(enc, b).at!.y)) * 5;
  /** One hero at the left edge and the monster at the right one: 80 feet and more between them. */
  const apart = (index: string, name: Parameters<typeof hero>[0] = 'lira', level = 17): Encounter => {
    const field = inOrder(arena([pc(hero(name, level)), monster(index, 'm', 'far')]), 'm', name);
    stand(field, name, 1, 6);
    stand(field, 'm', 17, 6);
    return field;
  };

  it('reads a Teleport as a leap to a square the monster sees', () => {
    const leap = (index: string) => content.monster(index)!.actions!.find((action) => action.name === 'Teleport');
    expect(leap('balor')).toMatchObject({ time: 'bonus', leap: { feet: 60 } });
    expect(leap('marilith')).toMatchObject({ time: 'bonus', leap: { feet: 120 } });
    expect(leap('nalfeshnee')).toMatchObject({ time: 'action', leap: { feet: 120 } });
    expect(leap('blink-dog')).toMatchObject({ time: 'bonus', leap: { feet: 40 } });
    const legendary = (index: string, name: string) => content.monster(index)!.legendary!.actions.find((action) => action.name === name);
    expect(legendary('lich', 'Deathly Teleport')).toMatchObject({ special: { leap: { feet: 60 }, damage: [{ dice: '2d10', type: 'necrotic' }], target: { shape: { kind: 'emanation', feet: 10 } } } });
    expect(legendary('solar', 'Radiant Teleport')).toMatchObject({ special: { leap: { feet: 60, strikes: 'after' }, save: { ability: 'dex', dc: 25 }, onSuccess: 'half' } });
    expect(legendary('sphinx-of-valor', 'Arcane Prowl')).toEqual({ name: 'Arcane Prowl', attack: ['Claw'], leap: 30 });
    // A move of a Legendary Action is half the monster's Speed where the stat block says so.
    expect(legendary('adult-red-dragon', 'Pounce')).toMatchObject({ attack: ['Rend'], moves: 'half' });
    expect(legendary('tarrasque', 'Onslaught')).toMatchObject({ moves: 'half' });
  });

  it('brings a Marilith next to an enemy its feet do not reach, with its Bonus Action, and it attacks', () => {
    const field = apart('marilith');
    const turn = autoTurn(field, seededRng(4));
    expect(used(turn)[0]).toBe('Teleport');
    expect(feet(turn.encounter, 'm', 'lira')).toBeLessThanOrEqual(10);
    expect(eventsOf(turn.events, 'attack').length).toBeGreaterThan(0);
    expect(of(turn.encounter, 'm').turn.bonusUsed).toBe(true);
    // Near enough to walk, it keeps the Bonus Action.
    const near = structuredClone(field);
    stand(near, 'm', 6, 6);
    expect(used(autoTurn(near, seededRng(4)))).not.toContain('Teleport');
  });

  it('spends a Nalfeshnee\'s action on its Teleport rather than on a Dash that falls short', () => {
    const turn = autoTurn(apart('nalfeshnee'), seededRng(4));
    expect(used(turn)).toContain('Teleport');
    expect(feet(turn.encounter, 'm', 'lira')).toBeLessThanOrEqual(10);
    expect(eventsOf(turn.events, 'attack')).toEqual([]);
  });

  it('refuses a Teleport to a square that is taken or too far', () => {
    const field = apart('balor');
    expect(() => act(field, { type: 'special', actorId: 'm', action: 'Teleport', targets: [] })).toThrow(/names|teleports/);
    expect(() => act(field, { type: 'special', actorId: 'm', action: 'Teleport', targets: [], at: { x: 1, y: 6 } })).toThrow(/teleports to a free square within 60 feet/);
    const there = act(field, { type: 'special', actorId: 'm', action: 'Teleport', targets: [], at: { x: 8, y: 6 } });
    expect(of(there.encounter, 'm').at).toEqual({ x: 8, y: 6 });
    expect(of(there.encounter, 'm').turn.bonusUsed).toBe(true);
  });

  it('offers the Teleport of a form to the player, with its reach', () => {
    const WIZ = 'tavi-illusionist';
    const enc = arena([pc(knowing(hero(WIZ, 20), 'shapechange')), monster('ogre', 'o1', 'far')]);
    of(enc, WIZ).gp = 2000;
    const shaped = act(enc, cast(WIZ, 'shapechange', { choice: 'balor' }), d20s([])).encounter;
    expect(turnOptions(shaped, WIZ).specials).toContainEqual({ action: 'Teleport', cost: 'bonus', targets: [], teleport: { feet: 60, sight: true } });
    const gone = act(shaped, { type: 'special', actorId: WIZ, action: 'Teleport', targets: [], at: { x: 9, y: 9 } });
    expect(of(gone.encounter, WIZ).at).toEqual({ x: 9, y: 9 });
  });

  it('takes a lich off its enemies with Deathly Teleport, and hurts those around the space it left', () => {
    const field = inOrder(engaged(arena([pc(hero('lira', 17)), monster('lich', 'm', 'near')]), 'm', 'lira'), 'lira', 'm');
    of(field, 'm').legendaryTaken = ['Disrupt Life', 'Frightening Gaze'];
    const before = feet(field, 'm', 'lira');
    const left = end(field, 'lira', [], 4);
    expect(used(left)[0]).toBe('Deathly Teleport');
    expect(eventsOf(left.events, 'damage').map((event) => [event.targetId, event.parts[0]!.dice, event.parts[0]!.type])).toEqual([['lira', '2d10', 'necrotic']]);
    expect(feet(left.encounter, 'm', 'lira')).toBeGreaterThan(before);
    // With nobody around it, it stays and strikes instead.
    const alone = structuredClone(field);
    stand(alone, 'm', 14, 6);
    expect(used(end(alone, 'lira', [], 4))).not.toContain('Deathly Teleport');
  });

  it('sets a solar down by its enemy with Radiant Teleport, and burns whoever is around it there', () => {
    const field = inOrder(apart('solar', 'tavi'), 'tavi', 'm');
    stand(field, 'm', 12, 6);
    of(field, 'm').legendaryTaken = ['Blinding Gaze'];
    const burnt = end(field, 'tavi', [2, 2], 4);
    expect(used(burnt)[0]).toBe('Radiant Teleport');
    expect(feet(burnt.encounter, 'm', 'tavi')).toBeLessThanOrEqual(10);
    expect(saveOf(burnt)).toMatchObject({ combatantId: 'tavi', ability: 'dex', dc: 25, success: false });
    expect(eventsOf(burnt.events, 'damage')[0]!.parts[0]).toMatchObject({ dice: '2d10', type: 'radiant' });
  });

  it('lets a sphinx teleport up to its mark before the Claw of Arcane Prowl', () => {
    const field = inOrder(arena([pc(hero('lira', 17)), monster('sphinx-of-valor', 'm', 'far')]), 'lira', 'm');
    stand(field, 'lira', 3, 6);
    stand(field, 'm', 8, 6);
    of(field, 'm').legendaryTaken = ['Weight of Years'];
    const prowl = end(field, 'lira', [15, 15], 4);
    expect(used(prowl)[0]).toBe('Arcane Prowl');
    expect(feet(prowl.encounter, 'm', 'lira')).toBeLessThanOrEqual(10);
    expect(eventsOf(prowl.events, 'attack')).toMatchObject([{ attackerId: 'm', targetId: 'lira', attack: 'Claw' }]);
  });
});

describe('the last powers', () => {
  it('cloaks a blue dragon between turns: Invisibility on itself, and half its flight toward its enemy', () => {
    expect(content.monster('adult-blue-dragon')!.legendary!.actions[0]).toEqual({ name: 'Cloaked Flight', once: true, spell: 'invisibility', own: true, moves: 'half' });
    const field = inOrder(arena([pc(hero('lira', 17)), monster('adult-blue-dragon', 'm', 'far')]), 'lira', 'm');
    const cloaked = end(field, 'lira', [], 4);
    expect(used(cloaked)[0]).toBe('Cloaked Flight');
    expect(conditions(cloaked.encounter, 'm')).toContain('invisible');
    expect(of(cloaked.encounter, 'm').concentration).toBe('invisibility');
    expect(of(cloaked.encounter, 'm').at).not.toEqual(of(field, 'm').at);
    // Cloaked already, it does something else with the next one.
    const next = inOrder(cloaked.encounter, 'lira', 'm');
    delete of(next, 'm').legendaryTaken;
    expect(used(end(next, 'lira', [10, 10, 10, 10], 4))).not.toContain('Cloaked Flight');
  });

  it('shakes the world as a Tarrasque moves: Concentration is lost, and whoever is Medium or smaller falls', () => {
    const field = inOrder(arena([pc(hero('maren', 17)), pc(hero('korg', 17)), monster('tarrasque', 'm', 'far')]), 'maren', 'korg', 'm');
    const blessed = act(field, cast('maren', 'bless', { targets: ['maren', 'korg'] }), d20s([])).encounter;
    expect(of(blessed, 'maren').concentration).toBe('bless');
    const shaken = end(blessed, 'maren', [], 4);
    expect(used(shaken)).toContain('World-Shaking Movement');
    expect(of(shaken.encounter, 'maren').concentration).toBeUndefined();
    expect(conditions(shaken.encounter, 'maren')).toContain('prone');
    expect(conditions(shaken.encounter, 'korg')).toContain('prone');
    expect(of(shaken.encounter, 'm').at).not.toEqual(of(field, 'm').at);
    expect(eventsOf(shaken.events, 'save')).toEqual([]);
  });

  it('turns ranged spell attacks and Magic Missile off a Reflective Carapace, and one time in six back at the caster', () => {
    expect(content.monster('tarrasque')!.passives).toMatchObject({ reflective: true });
    const field = inOrder(arena([pc(knowing(hero('tavi', 17), 'fire-bolt', 'magic-missile', 'lightning-bolt')), monster('tarrasque', 'm', 'far')]), 'tavi', 'm');
    const hp = (enc: Encounter, id: string): number => of(enc, id).hp + of(enc, id).tempHp;
    // 1 to 5: nothing happens to it, and no attack is rolled.
    const off = act(field, cast('tavi', 'fire-bolt', { targets: ['m'] }), d20s([], 3));
    expect(eventsOf(off.events, 'feature').find((event) => event.feature === 'Reflective Carapace')).toMatchObject({ combatantId: 'm', roll: 3, targets: [] });
    expect(eventsOf(off.events, 'attack')).toEqual([]);
    expect(hp(off.encounter, 'm')).toBe(hp(field, 'm'));
    // A 6: the bolt is rolled against its own caster.
    const back = act(field, cast('tavi', 'fire-bolt', { targets: ['m'] }), d20s([19, 19, 19], 6));
    expect(eventsOf(back.events, 'attack')).toMatchObject([{ attackerId: 'tavi', targetId: 'tavi' }]);
    expect(hp(back.encounter, 'tavi')).toBeLessThan(hp(field, 'tavi'));
    // Magic Missile: one d6 for all its darts.
    const darts = act(field, cast('tavi', 'magic-missile', { targets: ['m', 'm', 'm'] }), d20s([], 6));
    expect(eventsOf(darts.events, 'feature').filter((event) => event.feature === 'Reflective Carapace')).toHaveLength(1);
    expect(eventsOf(darts.events, 'damage').map((event) => event.targetId)).toEqual(['tavi', 'tavi', 'tavi']);
    // A spell that asks for a save is none of the carapace's business.
    const burnt = act(field, cast('tavi', 'lightning-bolt', { targets: ['m'] }), d20s([2, 2, 2], 3));
    expect(used(burnt)).not.toContain('Reflective Carapace');
    expect(hp(burnt.encounter, 'm')).toBeLessThan(hp(field, 'm'));
  });
});

describe('enemies that are shut in or shut out', () => {
  const WIZ = 'tavi';
  /** Tavi casts, she and Lira end their turns, and the monster plays its own. */
  const after = (index: string, spell: string | undefined, extra: Partial<Extract<CombatCommand, { type: 'cast' }>> = {}) => {
    const field = inOrder(arena([pc(knowing(hero(WIZ, 17), 'forcecage', 'levitate')), pc(hero('lira', 17)), monster(index, 'm', 'far')]), WIZ, 'lira', 'm');
    of(field, WIZ).gp = 5000;
    const cast_ = spell ? act(field, cast(WIZ, spell, extra), d20s([])).encounter : field;
    const ready = end(end(cast_, WIZ).encounter, 'lira').encounter;
    return { ready, turn: autoTurn(ready, seededRng(2)) };
  };
  const actions = (events: Parameters<typeof eventsOf>[0]): string[] => eventsOf(events, 'action').map((event) => event.action);

  it('keeps its guard up behind the bars of a Forcecage rather than Dash on the spot', () => {
    const { ready, turn } = after('troll', 'forcecage', { targets: ['m'], choice: 'cage' });
    expect(actions(turn.events)).toEqual(['dodge']);
    expect(of(turn.encounter, 'm').at).toEqual(of(ready, 'm').at);
    // One that has something to throw throws it through the bars.
    expect(eventsOf(after('ogre', 'forcecage', { targets: ['m'], choice: 'cage' }).turn.events, 'attack')).toMatchObject([{ attackerId: 'm', attack: 'Javelin' }]);
  });

  it('teleports out of the cage when its stat block lets it, on a Charisma save', () => {
    const { turn } = after('marilith', 'forcecage', { targets: ['m'], choice: 'cage' });
    expect(used(turn)[0]).toBe('Teleport');
    expect(saveOf(turn)).toMatchObject({ combatantId: 'm', ability: 'cha', source: 'forcecage' });
  });

  it('goes for the enemy a way leads to, not for the nearer one held in the air', () => {
    // Without the spell the troll makes for Tavi; with her 20 feet up, for Lira.
    const plain = after('troll', undefined).turn;
    const lifted = after('troll', 'levitate', { targets: [WIZ] }).turn;
    const goal = (events: Parameters<typeof eventsOf>[0]) => eventsOf(events, 'move').at(-1)!.at;
    expect(actions(lifted.events)).toEqual(['dash']);
    expect(goal(lifted.events)).toEqual(goal(plain.events));
    const wolf = after('wolf', 'levitate', { targets: [WIZ] }).turn;
    expect(eventsOf(wolf.events, 'attack')[0]).toMatchObject({ attackerId: 'm', targetId: 'lira' });
  });

  it('stands under an enemy nothing leads to with its guard up', () => {
    const field = inOrder(arena([pc(knowing(hero(WIZ, 17), 'levitate')), monster('troll', 'm', 'far')]), WIZ, 'm');
    const lifted = end(act(field, cast(WIZ, 'levitate', { targets: [WIZ] }), d20s([])).encounter, WIZ).encounter;
    const turn = autoTurn(lifted, seededRng(2));
    expect(eventsOf(turn.events, 'move')).toHaveLength(1);
    expect(actions(turn.events)).toEqual(['dodge']);
  });
});
