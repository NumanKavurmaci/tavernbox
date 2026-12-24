import type { CombatView, GameEvent } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { beatsOf, before } from './replay.ts';

const one = (id: string, side: 'party' | 'enemy', x: number, more: object = {}) => ({ id, name: id, side, kind: side === 'party' ? 'character' : 'monster', ref: id, zone: 'z', engaged: [], at: { x, y: 0 }, size: 'medium', conditions: [], effects: [], health: 'healthy', ...more });
const start = {
  round: 1,
  currentId: 'lira',
  order: ['lira', 'ogre'],
  combatants: [one('lira', 'party', 0, { hp: 20, hpMax: 20, tempHp: 5 }), one('ogre', 'enemy', 5)],
  zones: [],
  links: [],
  canHide: false,
  options: { combatantId: 'lira' },
} as unknown as CombatView;
const log = (seq: number, ...events: object[]): GameEvent => ({ type: 'combat', seq, at: '', events, lines: [] }) as unknown as GameEvent;
const turn = { type: 'turn_start', round: 1, combatantId: 'ogre' };
const walk = { type: 'move', combatantId: 'ogre', from: 'z', to: 'z', how: 'walk', at: { x: 1, y: 0 }, path: [4, 3, 2, 1].map((x) => ({ x, y: 0 })) };
const swing = (hit: boolean) => ({ type: 'attack', attackerId: 'ogre', targetId: 'lira', attack: 'Greatclub', kind: 'melee', hit, critical: false, opportunity: false });
const hurt = { type: 'damage', targetId: 'lira', source: 'Greatclub', parts: [{ type: 'bludgeoning' }], amount: 12, tempHpLost: 5, hp: 13, hpMax: 20 };
const lira = (combat: CombatView) => combat.combatants.find(({ id }) => id === 'lira')!;

describe('a round, one thing after the other', () => {
  it('walks first, then strikes, and only then takes the Hit Points', () => {
    const beats = beatsOf([log(7, turn, walk, swing(true), hurt, { type: 'turn_end', combatantId: 'ogre' })], start);
    expect(beats.map(({ walk: way, strike, marks }) => [way?.path.length, strike?.to, marks])).toEqual([
      [undefined, undefined, []],
      [4, undefined, []],
      [undefined, 'lira', [{ id: 'lira', kind: 'damage', amount: 12, critical: false }]],
    ]);
    expect(beats.map(({ combat }) => lira(combat).hp)).toEqual([20, 20, 13]);
    expect(lira(beats[2]!.combat)).toMatchObject({ tempHp: 0, health: 'wounded' });
    expect(beats[1]!.walk?.from).toEqual({ x: 5, y: 0 });
    // It is the ogre's turn, so nobody can move meanwhile, and the words come with the last beat.
    expect(beats.every(({ combat }) => combat.currentId === 'ogre' && !combat.options)).toBe(true);
    expect(beats.map(({ told }) => told)).toEqual([6, 6, 7]);
  });

  it('shows a miss, and does not stop for what the map cannot show', () => {
    expect(beatsOf([log(1, swing(false))], start)[0]?.marks).toEqual([{ id: 'lira', kind: 'miss', amount: 0, critical: false }]);
    expect(beatsOf([log(1, turn, { type: 'turn_end', combatantId: 'ogre' }, { ...turn, combatantId: 'lira' })], start)).toEqual([]);
  });

  it('stops where an enemy’s turn begins, though what it does is not known yet', () => {
    expect(beatsOf([log(1, { type: 'turn_end', combatantId: 'lira' }, turn)], start).map(({ combat }) => combat.currentId)).toEqual(['ogre']);
    expect(beatsOf([log(1, { ...turn, combatantId: 'lira' })], start)).toEqual([]);
  });

  it('says who does what, also when a feature comes in between', () => {
    const [blow] = beatsOf([log(1, swing(true), { type: 'feature', combatantId: 'lira', feature: 'Uncanny Dodge' }, hurt)], start);
    expect(blow).toMatchObject({ act: { by: 'ogre', what: 'Greatclub' }, strike: { damage: 'bludgeoning' }, marks: [{ id: 'lira', amount: 12 }] });
    const beats = beatsOf([log(1, { type: 'spell', casterId: 'ogre', name: 'Fireball', targets: ['lira'], area: [{ x: 0, y: 0 }] }, { type: 'feature', combatantId: 'lira', feature: 'Indomitable' }, hurt)], start);
    expect(beats).toHaveLength(1);
    expect(beats[0]).toMatchObject({ act: { by: 'ogre', what: 'Fireball' }, burst: { damage: 'bludgeoning' } });
  });

  it('lets the bead of a Delayed Blast Fireball only fly there, and its whole area go off when it bursts', () => {
    const area = [0, 1, 2].flatMap((x) => [0, 1, 2].map((y) => ({ x, y })));
    const spell = { type: 'spell', casterId: 'ogre', spell: 'delayed-blast-fireball', name: 'Delayed Blast Fireball', targets: ['lira'], area };
    const beats = beatsOf([log(1, spell), log(2, { ...spell, burst: true }, hurt)], start);
    expect(beats.map(({ burst, marks }) => [burst?.cells, marks.length])).toEqual([[[{ x: 1, y: 1 }], 0], [area, 1]]);
  });

  it('never tells an enemy’s Hit Points', () => {
    const [beat] = beatsOf([log(1, { ...hurt, targetId: 'ogre', hp: undefined, hpMax: undefined }, { type: 'death', combatantId: 'ogre' })], start);
    const ogre = beat!.combat.combatants[1]!;
    expect(ogre).toMatchObject({ health: 'dead' });
    expect(ogre.hp).toBeUndefined();
    expect(beat!.marks).toEqual([{ id: 'ogre', kind: 'damage', amount: 12, critical: false }]);
  });

  it('hurries a long round along', () => {
    const beats = beatsOf(Array.from({ length: 30 }, (_, seq) => log(seq, swing(true), hurt)), start);
    expect(Math.round(beats.reduce((sum, { ms }) => sum + ms, 0))).toBe(26000);
  });

  it('goes back to where a fight stood that began with the enemies', () => {
    const now = { ...start, combatants: [one('lira', 'party', 0, { hp: 13, hpMax: 20 }), one('ogre', 'enemy', 1)] } as unknown as CombatView;
    const first = before([log(1, turn, walk, swing(true), hurt)], now);
    expect(first.combatants).toMatchObject([{ hp: 20 }, { at: { x: 4, y: 0 } }]);
    expect(first.options).toBeUndefined();
  });
});

describe('how it was done', () => {
  const cast = (more: object = {}) => ({ type: 'spell', casterId: 'lira', spell: 'x', name: 'Fire Bolt', slotLevel: 0, targets: ['ogre'], narrative: false, ...more });
  const burnt = { type: 'damage', targetId: 'ogre', source: 'Fire Bolt', parts: [{ type: 'fire' }], amount: 6, tempHpLost: 0 };

  it('shows a spell that attacks once, in the colour of its damage', () => {
    const beats = beatsOf([log(1, cast(), { ...swing(true), attackerId: 'lira', targetId: 'ogre', attack: 'Fire Bolt', kind: 'ranged' }, burnt)], start);
    expect(beats.map(({ strike, cast: spell }) => [strike, spell])).toEqual([[{ from: 'lira', to: 'ogre', kind: 'ranged', hit: true, magic: true, damage: 'fire' }, undefined]]);
  });

  it('tells a weapon from a spell, and a spell that needs no attack', () => {
    expect(beatsOf([log(1, swing(true), hurt)], start)[0]?.strike).toMatchObject({ magic: false, damage: 'bludgeoning' });
    expect(beatsOf([log(1, cast(), burnt)], start).map(({ cast: spell }) => spell)).toEqual([{ from: 'lira', to: ['ogre'], damage: 'fire' }]);
  });
});

describe('an enemy nobody sees', () => {
  const ogre = (combat: CombatView | undefined) => combat?.combatants.find(({ id }) => id === 'ogre');
  it('is gone from the map once it walks into the dark, and back when it comes out', () => {
    const { at: _, path: __, ...hidden } = walk;
    const gone = beatsOf([log(7, turn, hidden, swing(false))], start).at(-1);
    expect([gone?.walk, ogre(gone?.combat)?.at, ogre(gone?.combat)?.unseen]).toEqual([undefined, undefined, true]);
    const back = beatsOf([log(8, turn, walk)], gone!.combat).at(-1);
    expect([back?.walk?.path.length, ogre(back?.combat)?.at, ogre(back?.combat)?.unseen]).toEqual([4, { x: 1, y: 0 }, undefined]);
  });
});

describe('a creature that is called in', () => {
  const wolf = one('wolf', 'party', 2, { masterId: 'lira', at: { x: 4, y: 0 }, hp: 11, hpMax: 11 });
  const now = { ...start, order: ['lira', 'wolf', 'ogre'], combatants: [...start.combatants, wolf] } as unknown as CombatView;
  const comes = [{ type: 'spell', casterId: 'lira', name: 'Summon Beast', targets: [] }, { type: 'summon', combatantId: 'lira', creatureId: 'wolf' }];
  const runs = { type: 'move', combatantId: 'wolf', from: 'z', to: 'z', how: 'walk', at: { x: 4, y: 0 }, path: [2, 3, 4].map((x) => ({ x, y: 0 })) };
  const here = (combat: CombatView | undefined) => [combat?.order, combat?.combatants.find(({ id }) => id === 'wolf')?.at?.x];
  it('comes where it was called, before it moves', () => {
    const beats = beatsOf([log(1, ...comes, { ...turn, combatantId: 'wolf' }, runs)], start, undefined, now);
    const [came, last] = [beats[0], beats.at(-1)];
    expect([came?.came, here(came?.combat)]).toEqual([{ by: 'lira', ids: ['wolf'] }, [['lira', 'wolf', 'ogre'], 2]]);
    expect([last?.walk?.id, here(last?.combat)]).toEqual(['wolf', [['lira', 'wolf', 'ogre'], 4]]);
  });
  it('is seen to go, dead or vanished, and is not there after that', () => {
    const after = (last: object) => beatsOf([log(1, last, swing(true), hurt)], now, undefined, start).map(({ combat, left, fallen }) => [left ?? fallen, combat.order.includes('wolf')]);
    expect(after({ type: 'vanish', combatantId: 'wolf' })).toEqual([[['wolf'], true], [undefined, false]]);
    expect(after({ type: 'death', combatantId: 'wolf' })).toEqual([[['wolf'], true], [undefined, false]]);
  });
  it('is left out where nothing tells what it looks like', () => {
    expect(beatsOf([log(1, ...comes)], start).at(-1)?.combat.order).toEqual(['lira', 'ogre']);
  });
});

it('sees the blow of one who walks out of sight right after it', () => {
  const [blow] = beatsOf([log(1, swing(false), { type: 'move', combatantId: 'ogre', from: 'z', to: 'z', how: 'walk' })], start);
  expect([blow?.strike?.from, blow?.combat.combatants.find(({ id }) => id === 'ogre')?.at !== undefined]).toEqual(['ogre', true]);
});

it('puts a rider in the saddle, takes it along and lets it off', () => {
  const rider = { id: 'aldric', name: 'Aldric', side: 'party', health: 'healthy', size: 'medium', conditions: [], effects: [], at: { x: 2, y: 6 } };
  const steed = { id: 'steed', name: 'Steed', side: 'party', health: 'healthy', size: 'large', conditions: [], effects: [], at: { x: 3, y: 6 }, masterId: 'aldric' };
  const fight = { combatants: [rider, steed], order: ['aldric', 'steed'], currentId: 'aldric', round: 1 } as unknown as CombatView;
  const events = [
    { type: 'mount', combatantId: 'aldric', mountId: 'steed' },
    { type: 'move', combatantId: 'steed', how: 'walk', path: [{ x: 4, y: 6 }, { x: 5, y: 6 }], at: { x: 5, y: 6 } },
    { type: 'dismount', combatantId: 'aldric', mountId: 'steed', at: { x: 7, y: 6 } },
  ];
  const beats = beatsOf([{ seq: 1, type: 'combat', events } as unknown as GameEvent], fight);
  expect(beats.map(({ walk }) => [walk?.id, walk?.how])).toEqual([['aldric', 'mount'], ['steed', 'walk'], ['aldric', 'dismount']]);
  expect(beats[0]!.walk).toMatchObject({ from: { x: 2, y: 6 }, path: [{ x: 3.5, y: 5.75 }] });
  expect(beats.map(({ combat }) => combat.combatants[0]!.at)).toEqual([{ x: 3, y: 6 }, { x: 5, y: 6 }, { x: 7, y: 6 }]);
  expect(beats.map(({ combat }) => combat.combatants[0]!.riding)).toEqual(['steed', 'steed', undefined]);
});

describe('a creature that is taken over', () => {
  const taken = [{ type: 'dominate', combatantId: 'ogre', targetId: 'lira' }, { type: 'effect', targetId: 'ogre', effect: 'possessing', added: true }, { ...swing(true), attackerId: 'lira', targetId: 'ogre' }];
  const sides = (combat: CombatView | undefined) => [lira(combat!).side, lira(combat!).swayedBy, combat!.combatants[1]!.effects];
  it('changes sides, and what took its body leaves the map', () => {
    const last = beatsOf([log(1, swing(true), ...taken)], start).at(-1);
    expect(sides(last?.combat)).toEqual(['enemy', 'ogre', ['possessing']]);
    const back = beatsOf([log(2, { type: 'free', combatantId: 'lira' }, { type: 'effect', targetId: 'ogre', effect: 'possessing', added: false }, swing(true), hurt)], last!.combat).at(-1);
    expect(sides(back?.combat)).toEqual(['party', undefined, []]);
  });
  it('is on its own side in a fight that is shown from its beginning', () => {
    const now = beatsOf([log(1, swing(true), ...taken)], start).at(-1)!.combat;
    expect(sides(before([log(1, ...taken)], now))).toEqual(['party', undefined, []]);
  });
});
