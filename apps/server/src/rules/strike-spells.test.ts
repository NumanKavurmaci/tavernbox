import { turnOptions, type CombatEvent, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, passTo, square, who } from './board-helpers.ts';
import { act, cast, code, d20s, eventsOf, hero, hit, knowing, monster, pc, swing } from './helpers.ts';

/**
 * Stage 4, wave 2: the Player's Handbook spells that strike. The smites and
 * the two shots ride on a weapon hit (`onHit`); the others are spell records
 * on the helpers every damaging spell uses, so each test names the one thing
 * its spell adds.
 */

const captain = (id: string, x: number, y: number): Combatant => on(monster('hobgoblin-captain', id, x < 7 ? 'near' : 'far'), x, y);
const dealt = (events: readonly CombatEvent[]): string[] => eventsOf(events, 'damage').map((event) => `${event.targetId} ${event.parts.map((part) => `${part.label} ${part.dice} ${part.type}`).join(' + ')}`);
const saves = (events: readonly CombatEvent[]): string[] => eventsOf(events, 'save').map((event) => `${event.combatantId} ${event.ability} ${event.success ? 'saved' : 'failed'}`);
const conditions = (enc: Encounter, id: string): string[] => who(enc, id).conditions.map((state) => state.id);
const effects = (enc: Encounter, id: string): string[] => who(enc, id).effects.map((state) => state.id);
const spellOption = (enc: Encounter, id: string, spell: string) => turnOptions(enc, id).spells.find((entry) => entry.spell === spell);

describe('Smites of the Player\'s Handbook', () => {
  /** A knight next to one captain, with the smite prepared. */
  const duel = (smite: string, level: number, id: 'aldric' | 'maren' = 'aldric'): Encounter => field([on(pc(knowing(hero(id, level), smite)), 4, 6), captain('h1', 5, 6)]);
  const blow = (enc: Encounter, smite: string, d20: number[], id = 'aldric', weapon = 'longsword') => act(enc, hit(id, 'h1', weapon, { onHit: { spell: smite } }), d20s(d20, 3));

  it('Thunderous Smite adds 2d6 Thunder, and a failed Strength save throws the creature 10 feet back and Prone', () => {
    const thrown = blow(duel('thunderous-smite', 2), 'thunderous-smite', [15, 2]);
    expect(dealt(thrown.events)[0]).toContain('Thunderous Smite 2d6 thunder');
    expect(saves(thrown.events)).toEqual(['h1 str failed']);
    expect(square(thrown.encounter, 'h1')).toEqual({ x: 7, y: 6 });
    expect(conditions(thrown.encounter, 'h1')).toEqual(['prone']);
    const stood = blow(duel('thunderous-smite', 2), 'thunderous-smite', [15, 19]);
    expect([square(stood.encounter, 'h1'), conditions(stood.encounter, 'h1')]).toEqual([{ x: 5, y: 6 }, []]);
  });

  it('Wrathful Smite frightens for a minute on a failed Wisdom save, and the creature saves again as its turns end', () => {
    const struck = blow(duel('wrathful-smite', 2), 'wrathful-smite', [15, 2]);
    expect(dealt(struck.events)[0]).toContain('Wrathful Smite 1d6 necrotic');
    expect(who(struck.encounter, 'h1').conditions[0]).toMatchObject({ id: 'frightened', sourceId: 'aldric', save: { ability: 'wis' } });
    const shaken = act(passTo(struck.encounter, 'h1').encounter, { type: 'end_turn', actorId: 'h1' }, d20s([19]));
    expect(conditions(shaken.encounter, 'h1')).toEqual([]);
  });

  it('Blinding Smite blinds with no save at first; a Constitution save at the end of a turn ends it', () => {
    const struck = blow(duel('blinding-smite', 9), 'blinding-smite', [15]);
    expect(dealt(struck.events)[0]).toContain('Blinding Smite 3d8 radiant');
    expect(saves(struck.events)).toEqual([]);
    expect(who(struck.encounter, 'h1').conditions[0]).toMatchObject({ id: 'blinded', save: { ability: 'con' } });
    const still = act(passTo(struck.encounter, 'h1').encounter, { type: 'end_turn', actorId: 'h1' }, d20s([2]));
    expect(conditions(still.encounter, 'h1')).toEqual(['blinded']);
  });

  it('Staggering Smite stuns until the end of the caster\'s next turn on a failed Wisdom save', () => {
    const struck = blow(duel('staggering-smite', 7, 'maren'), 'staggering-smite', [15, 2], 'maren', 'mace');
    expect(dealt(struck.events)[0]).toContain('Staggering Smite 4d6 psychic');
    expect(who(struck.encounter, 'h1').conditions[0]).toMatchObject({ id: 'stunned', until: { at: 'end', of: 'maren' } });
  });

  it('are offered on the attack with their level and dice, whichever slot pays for them', () => {
    const enc = duel('shining-smite', 9);
    who(enc, 'aldric').slots![0] = 0;
    const offered = turnOptions(enc, 'aldric').attacks.find(({ weapon }) => weapon === 'longsword')?.onHit;
    expect(offered?.find(({ spell }) => spell === 'shining-smite')).toMatchObject({ level: 2, slotLevels: [2, 3], rolls: { 2: { damage: [{ dice: '2d6', type: 'radiant' }] }, 3: { damage: [{ dice: '3d6', type: 'radiant' }] } } });
    // Paladin's Smite: once without a slot, for what the lowest one would deal.
    expect(offered?.find(({ spell }) => spell === 'divine-smite')).toMatchObject({ level: 1, free: true, slotLevels: [2, 3], rolls: { 0: { damage: [{ dice: '2d8', type: 'radiant' }] }, 2: { damage: [{ dice: '3d8', type: 'radiant' }] } } });
  });

  it('Banishing Smite sends away a creature the blow leaves with 50 Hit Points or fewer, while its caster concentrates', () => {
    const fresh = duel('banishing-smite', 9, 'maren');
    who(fresh, 'h1').hp = 120;
    const hale = blow(fresh, 'banishing-smite', [15], 'maren', 'mace');
    expect(dealt(hale.events)[0]).toContain('Banishing Smite 5d10 force');
    expect([saves(hale.events), who(hale.encounter, 'maren').concentration, effects(hale.encounter, 'h1')]).toEqual([[], undefined, []]);
    const worn = duel('banishing-smite', 9, 'maren');
    who(worn, 'h1').hp = 45;
    const gone = blow(worn, 'banishing-smite', [15, 2], 'maren', 'mace');
    expect(saves(gone.events)).toEqual(['h1 cha failed']);
    expect([who(gone.encounter, 'maren').concentration, effects(gone.encounter, 'h1'), conditions(gone.encounter, 'h1')]).toEqual(['banishing-smite', ['banished'], ['incapacitated']]);
  });
});

describe('Spells that ride on a shot', () => {
  /** A ranger with a longbow, a captain 30 feet off, a second one next to that one and a third 10 feet from it. */
  const range = (spell: string, level: number): Encounter => field([on(pc(knowing(hero('nira', level), spell)), 1, 6), captain('h1', 7, 6), captain('h2', 8, 6), captain('h3', 7, 8)]);

  it('Hail of Thorns bursts from a hit with a Ranged weapon: the creature and those next to it save against 1d10', () => {
    const enc = range('hail-of-thorns', 2);
    const rides = (weapon: string) => turnOptions(enc, 'nira').attacks.find((attack) => attack.weapon === weapon)?.onHit?.find((entry) => entry.spell === 'hail-of-thorns');
    expect(rides('longbow')).toMatchObject({ spell: 'hail-of-thorns', name: 'Hail of Thorns', level: 1, slotLevels: [1], free: false, melee: false, ranged: true });
    expect(rides('shortsword')).toBeUndefined();
    const shot = act(enc, hit('nira', 'h1', 'longbow', { onHit: { spell: 'hail-of-thorns' } }), d20s([15, 2, 19], 4));
    expect(saves(shot.events)).toEqual(['h1 dex failed', 'h2 dex saved']);
    expect(dealt(shot.events).slice(1)).toEqual(['h1 Hail of Thorns 1d10 piercing', 'h2 Hail of Thorns 1d10 piercing']);
    const close = field([on(pc(knowing(hero('nira', 2), 'hail-of-thorns')), 4, 6), captain('h1', 5, 6)]);
    expect(code(() => act(close, hit('nira', 'h1', 'shortsword', { onHit: { spell: 'hail-of-thorns' } }), d20s([15])))).toBe('wrong-attack');
  });

  it('Lightning Arrow deals 4d8 Lightning in place of the weapon\'s damage and arcs to whoever is within 10 feet', () => {
    const shot = act(range('lightning-arrow', 9), hit('nira', 'h1', 'longbow', { onHit: { spell: 'lightning-arrow' } }), d20s([15, 2, 19], 4));
    expect(dealt(shot.events)[0]).toBe('h1 Lightning Arrow 4d8 lightning');
    expect(saves(shot.events)).toEqual(['h2 dex failed', 'h3 dex saved']);
    expect(dealt(shot.events).slice(1)).toEqual(['h2 Lightning Arrow 2d8 lightning', 'h3 Lightning Arrow 2d8 lightning']);
  });
});

describe('Cantrips of the Player\'s Handbook', () => {
  it('Mind Sliver takes 1d4 off the next saving throw of a creature that failed its Intelligence save', () => {
    const enc = field([on(pc(knowing(hero('tavi', 2), 'mind-sliver')), 1, 6), captain('h1', 5, 6)]);
    const cut = act(enc, cast('tavi', 'mind-sliver', { targets: ['h1'] }), d20s([2], 3));
    expect(dealt(cut.events)).toEqual(['h1 Mind Sliver 1d6 psychic']);
    expect(effects(cut.encounter, 'h1')).toEqual(['mind-sliver']);
    // The next save carries the die, and that is the end of it.
    const next = act(passTo(cut.encounter, 'tavi').encounter, cast('tavi', 'mind-sliver', { targets: ['h1'] }), d20s([19], 3));
    expect(eventsOf(next.events, 'save')[0]!.roll!.extra).toEqual([{ label: 'Mind Sliver', value: -3 }]);
    expect(effects(next.encounter, 'h1')).toEqual([]);
    // A creature that saves is not touched.
    const shrugged = act(enc, cast('tavi', 'mind-sliver', { targets: ['h1'] }), d20s([19], 3));
    expect([dealt(shrugged.events), effects(shrugged.encounter, 'h1')]).toEqual([[], []]);
  });

  it('Thorn Whip is a melee spell attack from 30 feet that drags a Large or smaller creature 10 feet closer', () => {
    const enc = field([on(pc(knowing(hero('yaren', 1), 'thorn-whip')), 1, 6), captain('h1', 6, 6)]);
    const lash = act(enc, cast('yaren', 'thorn-whip', { targets: ['h1'] }), d20s([15], 3));
    expect(eventsOf(lash.events, 'attack')[0]).toMatchObject({ hit: true });
    expect(dealt(lash.events)).toEqual(['h1 Thorn Whip 1d6 piercing']);
    expect(square(lash.encounter, 'h1')).toEqual({ x: 4, y: 6 });
    const missed = act(enc, cast('yaren', 'thorn-whip', { targets: ['h1'] }), d20s([2], 3));
    expect(square(missed.encounter, 'h1')).toEqual({ x: 6, y: 6 });
  });

  it('Thunderclap asks everyone next to its caster for a Constitution save, and a success means no damage', () => {
    const enc = field([on(pc(knowing(hero('tavi', 1), 'thunderclap')), 4, 6), captain('h1', 5, 6), captain('h2', 4, 5), captain('h3', 6, 6)]);
    const clap = act(enc, cast('tavi', 'thunderclap'), d20s([2, 19], 3));
    expect(saves(clap.events)).toEqual(['h1 con failed', 'h2 con saved']);
    expect(dealt(clap.events)).toEqual(['h1 Thunderclap 1d6 thunder']);
  });
});

describe('Armor of Agathys', () => {
  it('gives 5 Temporary Hit Points a slot level and deals as much Cold damage to whoever lands a melee attack while they last', () => {
    const enc = field([on(pc(knowing(hero('zehra', 3), 'armor-of-agathys')), 4, 6), captain('h1', 5, 6)]);
    const frost = act(enc, cast('zehra', 'armor-of-agathys', { slotLevel: 2 }));
    expect([who(frost.encounter, 'zehra').tempHp, effects(frost.encounter, 'zehra')]).toEqual([10, ['armor-of-agathys']]);
    expect(who(frost.encounter, 'zehra').turn).toMatchObject({ bonusUsed: true, actions: 1 });
    const struck = act(passTo(frost.encounter, 'h1').encounter, swing(frost.encounter, 'h1', 'zehra'), d20s([15, 15, 15], 6));
    expect(dealt(struck.events)).toContain('h1 Armor of Agathys 10 cold');
    // The blow took the last of the frost: the spell is over.
    expect([who(struck.encounter, 'zehra').tempHp, effects(struck.encounter, 'zehra')]).toEqual([0, []]);
  });
});

describe('Arms of Hadar', () => {
  it('reaches 10 feet around its caster: half damage on a Strength save, and no Reactions for those who fail', () => {
    const enc = field([on(pc(knowing(hero('zehra', 3), 'arms-of-hadar')), 4, 6), captain('h1', 5, 6), captain('h2', 6, 6), captain('h3', 7, 6)]);
    const arms = act(enc, cast('zehra', 'arms-of-hadar', { slotLevel: 2 }), d20s([2, 19], 3));
    expect(saves(arms.events)).toEqual(['h1 str failed', 'h2 str saved']);
    expect(dealt(arms.events)).toEqual(['h1 Arms of Hadar 3d6 necrotic', 'h2 Arms of Hadar 3d6 necrotic']);
    expect(eventsOf(arms.events, 'damage').map((event) => event.amount)).toEqual([9, 4]);
    expect([effects(arms.encounter, 'h1'), effects(arms.encounter, 'h2')]).toEqual([['no-reactions'], []]);
  });
});

describe('Witch Bolt', () => {
  it('holds its arc even on a miss: from the next turn a Bonus Action deals 1d12 with no roll', () => {
    const enc = field([on(pc(knowing(hero('tavi', 3), 'witch-bolt')), 1, 6), captain('h1', 5, 6)]);
    const missed = act(enc, cast('tavi', 'witch-bolt', { slotLevel: 1, targets: ['h1'] }), d20s([2], 5));
    expect(dealt(missed.events)).toEqual([]);
    expect([who(missed.encounter, 'tavi').concentration, effects(missed.encounter, 'h1')]).toEqual(['witch-bolt', ['witch-bolt']]);
    // Not in the turn it was cast.
    expect(spellOption(missed.encounter, 'tavi', 'witch-bolt')).toBeUndefined();
    expect(code(() => act(missed.encounter, cast('tavi', 'witch-bolt', { targets: ['h1'] })))).toBe('too-soon');
    const later = passTo(missed.encounter, 'tavi').encounter;
    expect(spellOption(later, 'tavi', 'witch-bolt')).toMatchObject({ time: 'bonus', targets: ['h1'], slotLevels: [] });
    const arc = act(later, cast('tavi', 'witch-bolt', { targets: ['h1'] }), d20s([], 5));
    expect([dealt(arc.events), eventsOf(arc.events, 'attack')]).toEqual([['h1 Witch Bolt 1d12 lightning'], []]);
    // A hit deals 2d12 and one more d12 a slot level.
    const struck = act(enc, cast('tavi', 'witch-bolt', { slotLevel: 2, targets: ['h1'] }), d20s([15], 5));
    expect(dealt(struck.events)).toEqual(['h1 Witch Bolt 3d12 lightning']);
  });
});

describe('Cloud of Daggers', () => {
  it('cuts whoever is in its square with no save, as it appears and when a turn ends there', () => {
    const enc = field([on(pc(knowing(hero('tavi', 3), 'cloud-of-daggers')), 1, 6), captain('h1', 5, 6), captain('h2', 6, 6)]);
    const cloud = act(enc, cast('tavi', 'cloud-of-daggers', { slotLevel: 2, at: { x: 5.5, y: 6.5 } }), d20s([], 2));
    expect([dealt(cloud.events), saves(cloud.events)]).toEqual([['h1 Cloud of Daggers 4d4 slashing'], []]);
    expect(cloud.encounter.hazards![0]).toMatchObject({ spell: 'cloud-of-daggers', dice: '4d4', sure: true, cells: [{ x: 5, y: 6 }] });
    const ended = act(passTo(cloud.encounter, 'h1').encounter, { type: 'end_turn', actorId: 'h1' }, d20s([], 2));
    expect([dealt(ended.events), saves(ended.events)]).toEqual([['h1 Cloud of Daggers 4d4 slashing'], []]);
  });
});

describe('Cordon of Arrows', () => {
  it('plants four arrows where its caster stands: each shoots once at an enemy that ends a turn within 30 feet', () => {
    const enc = field([on(pc(knowing(hero('nira', 5), 'cordon-of-arrows')), 1, 6), captain('h1', 5, 6), captain('h2', 12, 6)]);
    const planted = act(enc, cast('nira', 'cordon-of-arrows', { slotLevel: 2 }));
    expect(planted.encounter.hazards![0]).toMatchObject({ spell: 'cordon-of-arrows', dice: '2d4', who: 'enemies', saveNegates: true, shots: 4 });
    expect(who(planted.encounter, 'nira').concentration).toBeUndefined();
    const first = act(planted.encounter, { type: 'end_turn', actorId: 'nira' });
    const shot = act(first.encounter, { type: 'end_turn', actorId: 'h1' }, d20s([2], 3));
    expect([saves(shot.events), dealt(shot.events)]).toEqual([['h1 dex failed'], ['h1 Cordon of Arrows 2d4 piercing']]);
    expect(shot.encounter.hazards![0]!.shots).toBe(3);
    // The far captain is out of their reach, and an arrow is spent on a creature that dodges it too.
    const far = act(shot.encounter, { type: 'end_turn', actorId: 'h2' }, d20s([2], 3));
    expect(saves(far.events)).toEqual([]);
    far.encounter.hazards![0]!.shots = 1;
    const last = act(passTo(far.encounter, 'h1').encounter, { type: 'end_turn', actorId: 'h1' }, d20s([19], 3));
    expect([saves(last.events), dealt(last.events), last.encounter.hazards ?? []]).toEqual([['h1 dex saved'], [], []]);
  });
});

describe('Conjure Barrage, Conjure Volley and Destructive Wave', () => {
  it('Conjure Barrage hits only the creatures its caster picks in the 60-foot Cone', () => {
    const enc = field([on(pc(knowing(hero('nira', 9), 'conjure-barrage')), 1, 6), on(pc(hero('lira', 5)), 3, 6), captain('h1', 5, 6), captain('h2', 6, 7)]);
    expect(spellOption(enc, 'nira', 'conjure-barrage')).toMatchObject({ area: { shape: { kind: 'cone', feet: 60 }, choose: 12 } });
    const barrage = act(enc, cast('nira', 'conjure-barrage', { slotLevel: 3, toward: { x: 9.5, y: 6.5 }, targets: ['h1', 'h2'] }), d20s([2, 19], 2));
    expect(saves(barrage.events)).toEqual(['h1 dex failed', 'h2 dex saved']);
    expect(dealt(barrage.events)).toEqual(['h1 Conjure Barrage 5d8 force', 'h2 Conjure Barrage 5d8 force']);
    expect(eventsOf(barrage.events, 'damage').map((event) => event.amount)).toEqual([10, 5]);
  });

  it('Conjure Volley rains 8d8 Force on the picked creatures within 40 feet of a point', () => {
    const enc = field([on(pc(knowing(hero('yaren', 9), 'conjure-volley')), 1, 6), on(pc(hero('lira', 5)), 9, 6), captain('h1', 10, 6)]);
    const volley = act(enc, cast('yaren', 'conjure-volley', { slotLevel: 5, at: { x: 10, y: 6 }, targets: ['h1'] }), d20s([2], 2));
    expect([saves(volley.events), dealt(volley.events)]).toEqual([['h1 dex failed'], ['h1 Conjure Volley 8d8 force']]);
  });

  it('Destructive Wave deals Thunder and the caster\'s pick of Radiant or Necrotic, and knocks Prone those who fail', () => {
    const enc = field([on(pc(knowing(hero('maren', 9), 'destructive-wave')), 4, 6), on(pc(hero('lira', 5)), 4, 5), captain('h1', 5, 6), captain('h2', 9, 6)]);
    expect(spellOption(enc, 'maren', 'destructive-wave')).toMatchObject({ choices: ['radiant', 'necrotic'] });
    const wave = act(enc, cast('maren', 'destructive-wave', { slotLevel: 5, choice: 'necrotic', targets: ['h1', 'h2'] }), d20s([2, 19], 2));
    expect(dealt(wave.events)).toEqual(['h1 Destructive Wave 5d6 thunder + Destructive Wave 5d6 necrotic', 'h2 Destructive Wave 5d6 thunder + Destructive Wave 5d6 necrotic']);
    expect([conditions(wave.encounter, 'h1'), conditions(wave.encounter, 'h2')]).toEqual([['prone'], []]);
  });
});

describe('Jallarzi\'s Storm of Radiance', () => {
  it('deals Radiant and Thunder together as it appears and to whoever ends a turn in it', () => {
    const enc = field([on(pc(knowing(hero('tavi', 9), 'jallarzis-storm-of-radiance')), 1, 6), captain('h1', 9, 6)]);
    const storm = act(enc, cast('tavi', 'jallarzis-storm-of-radiance', { slotLevel: 5, at: { x: 9.5, y: 6.5 } }), d20s([2], 2));
    expect(dealt(storm.events)).toEqual(["h1 Jallarzi's Storm of Radiance 2d10 radiant + Jallarzi's Storm of Radiance 2d10 thunder"]);
    expect(storm.encounter.hazards![0]).toMatchObject({ save: 'con', dice: '2d10', type: 'radiant', also: { dice: '2d10', type: 'thunder' } });
    expect(who(storm.encounter, 'tavi').concentration).toBe('jallarzis-storm-of-radiance');
    const ended = act(passTo(storm.encounter, 'h1').encounter, { type: 'end_turn', actorId: 'h1' }, d20s([19], 2));
    expect(dealt(ended.events)).toEqual(["h1 Jallarzi's Storm of Radiance 2d10 radiant + Jallarzi's Storm of Radiance 2d10 thunder"]);
    expect(eventsOf(ended.events, 'damage')[0]!.amount).toBe(4);
  });
});

describe('Synaptic Static', () => {
  it('dazes those who fail: 1d6 off attack rolls until an Intelligence save at the end of a turn clears it', () => {
    const enc = field([on(pc(knowing(hero('tavi', 9), 'synaptic-static')), 1, 6), captain('h1', 9, 6)]);
    const blast = act(enc, cast('tavi', 'synaptic-static', { slotLevel: 5, at: { x: 9.5, y: 6.5 } }), d20s([2], 2));
    expect(dealt(blast.events)).toEqual(['h1 Synaptic Static 8d6 psychic']);
    expect(who(blast.encounter, 'h1').effects[0]).toMatchObject({ id: 'synaptic-static', save: { ability: 'int' } });
    const his = passTo(blast.encounter, 'h1').encounter;
    const shot = act(his, hit('h1', 'tavi', 'Longbow'), d20s([15], 4));
    expect(eventsOf(shot.events, 'attack')[0]!.roll.extra).toEqual([{ label: 'Synaptic Static', value: -4 }]);
    const cleared = act(shot.encounter, { type: 'end_turn', actorId: 'h1' }, d20s([19], 2));
    expect([saves(cleared.events), effects(cleared.encounter, 'h1')]).toEqual([['h1 int saved'], []]);
  });
});

describe('Yolande\'s Regal Presence', () => {
  it('asks an enemy that ends a turn within 10 feet for a Wisdom save: 4d6 Psychic, and on a failure Prone and 10 feet back', () => {
    const enc = field([on(pc(knowing(hero('tavi', 9), 'yolandes-regal-presence')), 4, 6), captain('h1', 6, 6), captain('h2', 9, 6)]);
    const regal = act(enc, cast('tavi', 'yolandes-regal-presence', { slotLevel: 5 }));
    expect(who(regal.encounter, 'tavi').effects.find((state) => state.id === 'yolandes-regal-presence')).toMatchObject({ value: 4 });
    const awed = act(passTo(regal.encounter, 'h1').encounter, { type: 'end_turn', actorId: 'h1' }, d20s([2], 2));
    expect([saves(awed.events), dealt(awed.events)]).toEqual([['h1 wis failed'], ["h1 Yolande's Regal Presence 4d6 psychic"]]);
    expect([square(awed.encounter, 'h1'), conditions(awed.encounter, 'h1')]).toEqual([{ x: 8, y: 6 }, ['prone']]);
    // The second captain stands outside it.
    expect(saves(act(awed.encounter, { type: 'end_turn', actorId: 'h2' }, d20s([2], 2)).events)).toEqual([]);
  });
});

describe('Grasping Vine', () => {
  it('lashes with a Bonus Action: 4d8, 30 feet closer and Grappled; from the next turn it can strike again, one creature at a time', () => {
    const enc = field([on(pc(knowing(hero('yaren', 7), 'grasping-vine')), 1, 6), captain('h1', 9, 6), captain('h2', 9, 3)]);
    const lash = act(enc, cast('yaren', 'grasping-vine', { slotLevel: 4, targets: ['h1'] }), d20s([15], 2));
    expect(who(lash.encounter, 'yaren').turn).toMatchObject({ bonusUsed: true, actions: 1 });
    expect(dealt(lash.events)).toEqual(['h1 Grasping Vine 4d8 bludgeoning']);
    expect(square(lash.encounter, 'h1')).toEqual({ x: 3, y: 6 });
    expect(who(lash.encounter, 'h1').conditions[0]).toMatchObject({ id: 'grappled', source: 'grasping-vine', sourceId: 'yaren', concentrationOf: 'yaren' });
    expect(who(lash.encounter, 'h1').conditions[0]!.escapeDc).toBeGreaterThan(10);
    const later = passTo(lash.encounter, 'yaren').encounter;
    const second = act(later, cast('yaren', 'grasping-vine', { targets: ['h2'] }), d20s([15], 2));
    expect([conditions(second.encounter, 'h1'), conditions(second.encounter, 'h2')]).toEqual([[], ['grappled']]);
    expect(who(second.encounter, 'yaren').slots).toEqual(who(lash.encounter, 'yaren').slots);
  });
});
