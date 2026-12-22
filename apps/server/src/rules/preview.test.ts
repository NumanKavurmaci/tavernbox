import { turnOptions, type Character, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { act, arena, cast, d20s, engaged, hero, monster, parts, pc } from './helpers.ts';

/** The hero opens a fight against an ogre that stands near and another far off. */
const field = (character: Character): Encounter => arena([pc(character), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'far')]);
const attackOf = (enc: Encounter, id: string, weapon: string) => turnOptions(enc, id).attacks.find((attack) => attack.weapon === weapon)!;
const spellOf = (enc: Encounter, id: string, spell: string) => turnOptions(enc, id).spells.find((option) => option.spell === spell)!;
const itemOf = (enc: Encounter, id: string, item: string) => turnOptions(enc, id).items.find((option) => option.item === item)!;

describe('what the options say about range and dice', () => {
  it('gives a weapon its reach and its range', () => {
    const enc = field(hero('lira', 5));
    expect(attackOf(enc, 'lira', 'greatsword')).toMatchObject({ reach: 5 });
    expect(attackOf(enc, 'lira', 'greatsword').range).toBeUndefined();
    expect(attackOf(enc, 'lira', 'javelin')).toMatchObject({ reach: 5, range: { normal: 30, long: 120 } });
    expect(attackOf(enc, 'lira', 'shortbow')).toMatchObject({ range: { normal: 80, long: 320 } });
    expect(attackOf(enc, 'lira', 'shortbow').reach).toBeUndefined();
    // A grapple or a shove is saved against 8 + Strength modifier + Proficiency Bonus.
    const lira = enc.combatants.lira!;
    expect(attackOf(enc, 'lira', 'unarmed').wrestleDc).toBe(8 + Math.floor((lira.abilities.str - 10) / 2) + lira.proficiencyBonus);
    expect(attackOf(enc, 'lira', 'greatsword').wrestleDc).toBeUndefined();
    // A monster's attacks say the same.
    const ogres = arena([monster('ogre', 'o1', 'near'), pc(hero('lira', 5))]);
    expect(turnOptions(ogres, 'o1').attacks.map((attack) => [attack.name, attack.reach, attack.range])).toEqual([
      ['Greatclub', 5, undefined],
      ['Javelin', 5, { normal: 30, long: 120 }],
    ]);
  });

  it('says how the d20 would be rolled at each target', () => {
    const enc = engaged(field(hero('lira', 5)), 'lira', 'o1');
    const modes = (weapon: string) => Object.fromEntries(attackOf(enc, 'lira', weapon).targets.map((target) => [target.id, target.mode]));
    // A bow with an enemy within 5 feet: Disadvantage at everyone. The sword swings as usual.
    expect(modes('shortbow')).toEqual({ o1: 'disadvantage', o2: 'disadvantage' });
    expect(modes('greatsword')).toEqual({ o1: undefined });
    enc.combatants.o1!.conditions.push({ id: 'prone', source: 'test' });
    expect(modes('greatsword')).toEqual({ o1: 'advantage' });
    // What the option says is what the attack does.
    const swung = act(enc, { type: 'attack', actorId: 'lira', targetId: 'o1', weapon: 'greatsword' }, d20s([3, 4], 2));
    expect(swung.events.find((event) => event.type === 'attack')).toMatchObject({ roll: { advantage: ['target Prone'] } });
  });

  it('previews a spell at each slot level it can be cast with', () => {
    const enc = field(hero('tavi', 5));
    const tavi = enc.combatants.tavi!;
    const bonus = tavi.proficiencyBonus + Math.floor((tavi.abilities.int - 10) / 2);
    expect(spellOf(enc, 'tavi', 'fire-bolt')).toMatchObject({ range: 120, rolls: { 0: { attack: bonus, damage: [{ dice: '2d10', type: 'fire' }] } } });
    expect(spellOf(enc, 'tavi', 'fireball')).toMatchObject({ range: 150, rolls: { 3: { save: { ability: 'dex', dc: 8 + bonus, half: true }, damage: [{ dice: '8d6', type: 'fire' }] } } });
    expect(spellOf(enc, 'tavi', 'burning-hands').rolls).toMatchObject({ 1: { damage: [{ dice: '3d6' }] }, 3: { damage: [{ dice: '5d6' }] } });
    // Starting from the caster: no range to draw.
    expect(spellOf(enc, 'tavi', 'burning-hands').range).toBeUndefined();
    // Rays and darts: the dice of one, whatever the slot.
    expect(spellOf(enc, 'tavi', 'scorching-ray').rolls).toEqual({ 2: { attack: bonus, damage: [{ dice: '2d6', type: 'fire' }] }, 3: { attack: bonus, damage: [{ dice: '2d6', type: 'fire' }] } });
    expect(spellOf(enc, 'tavi', 'magic-missile').rolls![2]).toEqual({ damage: [{ dice: '1d4+1', type: 'force' }] });
    expect(spellOf(enc, 'tavi', 'haste')).toMatchObject({ range: 30 });
    expect(spellOf(enc, 'tavi', 'haste').rolls).toBeUndefined();
    expect(spellOf(enc, 'tavi', 'shocking-grasp').range).toBe(5);
    // The preview and the casting agree.
    const burst = act(enc, cast('tavi', 'fireball', { slotLevel: 3, targets: ['o1'] }), d20s([1], 3));
    expect(parts(burst)).toEqual(['Fireball 8d6 fire']);
  });

  it('adds the spellcasting modifier to healing, and previews a casting without a slot under 0', () => {
    const enc = field(hero('maren', 5));
    const maren = enc.combatants.maren!;
    const wis = Math.floor((maren.abilities.wis - 10) / 2);
    expect(spellOf(enc, 'maren', 'cure-wounds')).toMatchObject({ range: 5, rolls: { 1: { healing: `2d8+${wis}` }, 3: { healing: `6d8+${wis}` } } });
    expect(spellOf(enc, 'maren', 'sacred-flame').rolls).toEqual({ 0: { save: { ability: 'dex', dc: 8 + maren.proficiencyBonus + wis }, damage: [{ dice: '2d8', type: 'radiant' }] } });
    const free = turnOptions(field(hero('yaren', 5)), 'yaren').spells.find((option) => option.free && option.rolls)!;
    expect(Object.keys(free.rolls!)).toContain('0');
  });

  it('previews what an item rolls', () => {
    const carrying = structuredClone(hero('lira', 5));
    carrying.inventory.push({ index: 'acid', count: 1 }, { index: 'potion-of-healing-greater', count: 1 }, { index: 'potion-of-speed', count: 1 });
    const enc = field(carrying);
    const lira = enc.combatants.lira!;
    lira.hp = 10;
    const dc = 8 + Math.floor((lira.abilities.dex - 10) / 2) + lira.proficiencyBonus;
    expect(itemOf(enc, 'lira', 'acid')).toMatchObject({ range: 20, rolls: { save: { ability: 'dex', dc }, damage: [{ dice: '2d6', type: 'acid' }] } });
    expect(itemOf(enc, 'lira', 'potion-of-healing-greater')).toMatchObject({ range: 5, rolls: { healing: '4d4+4' } });
    expect(itemOf(enc, 'lira', 'potion-of-speed').rolls).toBeUndefined();
  });
});
