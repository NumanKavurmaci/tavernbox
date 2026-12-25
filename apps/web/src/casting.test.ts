import { describe, expect, it } from 'vitest';
import type { CombatLogEvent } from '@dnd/shared';
import { castingInText, castingOf, castOf, castPrice, castSummary, choicesOf, firstPlan, namedInText, payWith, planOf, spellInText, storesFor, targetsOf } from './casting.ts';
import type { CastOption, PartyMember, SpellStat } from './model.ts';

const spell = (name: string, level = 1): SpellStat => ({ key: name.toLowerCase().replaceAll(' ', '-'), name, level, concentration: false, ritual: false, ritualOnly: false });
const member = (id: string, name: string, current: number) => ({ id, name, hp: { current, max: 40, temp: 0 } }) as PartyMember;
const party = [member('lira', 'Lira', 30), member('doran', 'Doran', 10), member('mira', 'Mira', 38)];
const cure: CastOption = {
  spell: 'cure-wounds',
  from: null,
  level: 1,
  fightOnly: false,
  slotLevels: [1, 2],
  free: false,
  ritual: false,
  freeFor: null,
  targets: { ids: ['lira', 'doran', 'mira'], useful: ['lira', 'doran', 'mira'], max: 1 },
  choices: [],
  rolls: { 1: { healing: '2d8+3' }, 2: { healing: '4d8+3' } },
};

describe('a spell in what the player writes', () => {
  const spells = [spell('Cure Wounds'), spell('Mass Cure Wounds', 5), spell('Bless'), spell('Aid', 2)];

  it('finds the name in any case, with a Turkish ending after an apostrophe', () => {
    expect(spellInText('Lira’ya cure wounds yapıyorum', spells)?.key).toBe('cure-wounds');
    expect(spellInText('Bless’i herkese yapıyorum', spells)?.key).toBe('bless');
  });

  it('takes the longer name, and the first of several', () => {
    expect(spellInText('Mass Cure Wounds zamanı', spells)?.key).toBe('mass-cure-wounds');
    expect(spellInText('Önce Bless, sonra Aid', spells)?.key).toBe('bless');
  });

  it('does not find a name inside another word', () => {
    expect(spellInText('Blessed kılıcı Aida’ya verdim', spells)).toBeNull();
  });

  it('names the characters in the order of the sentence', () => {
    expect(namedInText('Mira’yla Lira’ya bakıyoruz, doran bekliyor', party)).toEqual(['mira', 'lira', 'doran']);
  });
});

describe('the first plan for a spell', () => {
  it('heals the one who needs it most, unless the player named somebody', () => {
    expect(firstPlan(cure, party, 'mira')).toEqual({ pay: 1, targets: ['doran'] });
    expect(firstPlan(cure, party, 'mira', ['lira'])).toEqual({ pay: 1, targets: ['lira'] });
  });

  it('spends nothing when it does not have to, and asks when it cannot tell who is meant', () => {
    const bless: CastOption = { ...cure, spell: 'bless', free: true, targets: { ids: ['lira', 'doran', 'mira'], useful: ['lira', 'doran', 'mira'], max: 2 }, rolls: {} };
    expect(firstPlan(bless, party, 'mira')).toEqual({ pay: null, targets: [] });
  });

  it('tells the server the slot, or that none is to be spent', () => {
    expect(castOf(cure, { pay: 2, targets: ['lira'] })).toEqual({ spell: 'cure-wounds', slotLevel: 2, targets: ['lira'] });
    expect(castOf(cure, { pay: null, targets: [] })).toEqual({ spell: 'cure-wounds', free: true });
  });

  it('keeps what the player set for as long as it holds', () => {
    const draft = { casterId: 'mira', spell: 'cure-wounds', level: 1, item: null, plan: { pay: 2, targets: ['lira'] } };
    expect(planOf(cure, draft, party, 'mira')).toEqual({ pay: 2, targets: ['lira'] });
    expect(planOf({ ...cure, targets: { ...cure.targets!, useful: ['doran', 'mira'] } }, draft, party, 'mira')).toEqual({ pay: 2, targets: [] });
    expect(planOf({ ...cure, slotLevels: [1] }, draft, party, 'mira')).toEqual({ pay: 1, targets: ['doran'] });
  });

  it('reaches more with a larger slot, and fewer when the player goes back to a smaller one', () => {
    const bless: CastOption = { ...cure, targets: { ids: ['lira', 'doran', 'mira'], useful: ['lira', 'doran', 'mira'], max: 1, perSlot: 1 }, rolls: {} };
    expect([null, 1, 2].map((pay) => targetsOf(bless, pay)?.max)).toEqual([1, 1, 2]);
    expect(payWith(bless, { pay: 2, targets: ['lira', 'doran'] }, 1)).toEqual({ pay: 1, targets: ['lira'] });
  });

  it('pays for somebody else with a slot when the casting without one is for the caster alone', () => {
    const armor: CastOption = { ...cure, free: true, freeFor: 'mira', rolls: {} };
    expect(firstPlan(armor, party, 'mira')).toEqual({ pay: null, targets: ['mira'] });
    expect(firstPlan(armor, party, 'mira', ['lira'])).toEqual({ pay: 1, targets: ['lira'] });
    expect(payWith(armor, { pay: 1, targets: ['lira'] }, null)).toEqual({ pay: null, targets: ['mira'] });
    expect(firstPlan({ ...armor, targets: { ids: ['lira', 'mira'], useful: ['lira'], max: 1 } }, party, 'mira')).toEqual({ pay: 1, targets: ['lira'] });
  });

  it('offers the conditions the target suffers from', () => {
    const restore: CastOption = { ...cure, choices: ['blinded', 'poisoned', 'deafened'] };
    const ill = [{ ...party[0]!, lasting: [{ id: 'poisoned' }, { id: 'prone' }] } as unknown as PartyMember];
    expect(choicesOf(restore, { pay: 1, targets: ['lira'] }, ill)).toEqual(['poisoned']);
    const tired = [{ ...party[0]!, exhaustion: 2 }];
    expect(choicesOf({ ...cure, choices: ['exhaustion', 'charmed', 'petrified'] }, { pay: 1, targets: ['lira'] }, tired)).toEqual(['exhaustion']);
  });
});

describe('a casting in the story', () => {
  const cast = (targets: string[], ...rest: unknown[]) =>
    ({ events: [{ type: 'spell', casterId: 'mira', spell: 'x', name: 'Cure Wounds', slotLevel: 1, targets, narrative: false }, ...rest], lines: [] }) as unknown as CombatLogEvent;
  const heal = { type: 'heal', targetId: 'lira', source: 'Cure Wounds', amount: 13, hp: 30, hpMax: 40 };

  it('says who cast it, on whom and what it did', () => {
    expect(castSummary(cast(['lira'], heal), party)).toBe('Mira, Cure Wounds yaptı: Lira +13 Sağlık Puanı');
    expect(castSummary(cast(['mira']), party)).toBe('Mira, kendine Cure Wounds yaptı');
    expect(castSummary(cast(['mira'], { ...heal, targetId: 'mira' }), party)).toBe('Mira, kendine Cure Wounds yaptı: +13 Sağlık Puanı');
    expect(castSummary(cast([]), party)).toBe('Mira, Cure Wounds yaptı');
    expect(castSummary(cast(['doran'], { type: 'condition', targetId: 'doran', condition: 'poisoned', added: false, source: 'x' }), party)).toBe('Mira, Cure Wounds yaptı: Doran Poisoned geçti');
  });

  it('leaves attacks and enemies to the full report', () => {
    expect(castSummary(cast(['goblin-1']), party)).toBeNull();
    expect(castSummary(cast(['lira'], { type: 'attack' }), party)).toBeNull();
  });
});

describe('a spell from a magic item', () => {
  const fireball: CastOption = { ...cure, spell: 'fireball', level: 3, slotLevels: [3, 4], targets: null, rolls: {} };
  const wand: CastOption = { ...fireball, from: { key: 'wand-of-fireballs', name: 'Wand of Fireballs', level: 3, charges: { left: 2, cost: 1 } } };
  const circlet: CastOption = { ...fireball, spell: 'scorching-ray', slotLevels: [], free: true, from: { key: 'circlet-of-blasting', name: 'Circlet of Blasting', level: 2, daily: { left: 1 } } };

  it('names the item, and no slot', () => {
    expect(castOf(wand, { pay: 4, targets: [] })).toEqual({ spell: 'fireball', from: 'wand-of-fireballs', slotLevel: 4 });
    expect(castOf(circlet, { pay: null, targets: [] })).toEqual({ spell: 'scorching-ray', from: 'circlet-of-blasting' });
  });

  it('takes one more charge for each level above the lowest', () => {
    expect([3, 4].map((pay) => castPrice(wand, pay))).toEqual(['1 yük harcar', '2 yük harcar']);
    expect(castPrice(circlet, null)).toBe('1 günlük hak harcar');
  });

  it('comes from the item when the sentence names it, or when no slot is left', () => {
    expect(castingInText([fireball, wand], 'fireball', 'Fireball atıyorum')).toBe(fireball);
    expect(castingInText([fireball, wand], 'fireball', 'Wand of Fireballs’la Fireball atıyorum')).toBe(wand);
    expect(castingInText([{ ...fireball, slotLevels: [] }, wand], 'fireball', 'Fireball atıyorum')).toBe(wand);
  });
});

describe('a spell that waits in an item', () => {
  const waiting = (level: number): CastOption => ({ ...cure, slotLevels: [], free: true, from: { key: 'ring', name: 'Ring of Spell Storing', level, stored: true } });

  it('is told apart by its level, and costs no slot', () => {
    const second = castingOf([cure, waiting(1), waiting(2)], { key: 'cure-wounds', level: 2 }, 'ring')!;
    expect(castOf(second, { pay: null, targets: ['lira'] })).toEqual({ spell: 'cure-wounds', from: 'ring', slotLevel: 2, targets: ['lira'] });
    expect(castPrice(second, null)).toBe('1 saklı büyü harcar');
  });

  it('goes in with the slot chosen, or with the lowest that fits', () => {
    const ring = { holder: 'lira', key: 'ring', name: 'Ring of Spell Storing', room: 2, levels: [1, 2] };
    expect(storesFor([ring], [1, 2, 3], 2)).toEqual([{ store: ring, slotLevel: 2 }]);
    expect(storesFor([ring], [1, 2, 3], 3)).toEqual([{ store: ring, slotLevel: 1 }]);
    expect(storesFor([ring], [3], 3)).toEqual([]);
  });

  it('is one line in the story, with the friend who carries the item', () => {
    const event = { events: [{ type: 'spell', casterId: 'mira', spell: 'x', name: 'Cure Wounds', slotLevel: 1, targets: [], narrative: false, into: { name: 'Ring of Spell Storing', holder: 'lira' } }], lines: [] } as unknown as CombatLogEvent;
    expect(castSummary(event, party)).toBe('Mira büyüyü eşyaya koydu: Cure Wounds → Ring of Spell Storing (Lira)');
  });
});
