import { subclassSpells, turnOptions, type Combatant, type EffectState, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { describeCombatEvents } from '../describe.ts';
import { field, on, who } from '../rules/board-helpers.ts';
import { act, cast, d20s, eventsOf, hero, hit, knowing, monster, pc, type Step } from '../rules/helpers.ts';

/**
 * What the three tables of AI players (26 December 2026) were told wrongly, or
 * not at all: numbers without the bonus that runs, blows and spells that did
 * nothing with no word of why, and spells that were simply missing.
 */

const under = (c: Combatant, state: EffectState): Combatant => ({ ...c, effects: [...c.effects, state] });
const beside = (c: Combatant): Encounter => field([on(c, 3, 6), on(monster('ogre', 'o1', 'near'), 4, 6)]);
const weapon = (enc: Encounter, id: string, name: string) => turnOptions(enc, id).attacks.find((attack) => attack.weapon === name)!;
const told = (step: Step): string => describeCombatEvents(step.events, step.encounter, 'tr').join('\n');

describe('the numbers of an attack', () => {
  /** The d20 bonus and the flat damage the panel shows, and what the blow then adds. */
  const shownAndRolled = (c: Combatant, name: string): Array<[number, number]> => {
    const enc = beside(c);
    const { attackBonus, damage } = weapon(enc, c.id, name);
    const step = act(enc, hit(c.id, 'o1', name), d20s([15], 1));
    const roll = eventsOf(step.events, 'attack')[0]!.roll!;
    const [part] = eventsOf(step.events, 'damage')[0]!.parts;
    return [[attackBonus, Number(damage.split('+')[1])], [roll.total - roll.natural, part!.total - part!.rolls.length]];
  };

  it('say what Rage adds', () => {
    const korg = pc(hero('korg', 6));
    const calm = weapon(beside(korg), 'korg', 'greataxe');
    const [shown, rolled] = shownAndRolled(under(korg, { id: 'rage' }), 'greataxe');
    expect(shown).toEqual(rolled);
    expect(shown![1]).toBe(Number(calm.damage.split('+')[1]) + 2);
  });

  it('say what Magic Weapon and Sacred Weapon add', () => {
    const lira = pc(hero('lira', 6));
    const calm = weapon(beside(lira), 'lira', 'greatsword').attackBonus;
    const blessed = under(under(lira, { id: 'magic-weapon', value: 1 }), { id: 'sacred-weapon', value: 3 });
    const [shown, rolled] = shownAndRolled(blessed, 'greatsword');
    expect(shown).toEqual(rolled);
    expect(shown![0]).toBe(calm + 4);
  });
});

it('True Strike reaches as far as the weapon in hand', () => {
  const tavi = pc(knowing(hero('tavi', 6), 'true-strike'));
  const strike = (weapons: Combatant['weapons']) => turnOptions(beside({ ...tavi, weapons: weapons! }), 'tavi').spells.find(({ spell }) => spell === 'true-strike');
  expect(strike(pc(hero('lira', 6)).weapons!.filter(({ def }) => def.index === 'greatsword'))).toMatchObject({ range: 5, targets: ['o1'] });
  // Bare hands and what lies about are no weapon for it.
  expect(strike([])?.targets ?? []).toEqual([]);
});

it('a spell whose components cost too much is named with its price', () => {
  const maren: Combatant = { ...pc(knowing(hero('maren', 6), 'revivify')), gp: 20 };
  expect(turnOptions(beside(maren), 'maren').withheld?.unpaid).toContainEqual({ spell: 'revivify', name: 'Revivify', level: 3, time: 'action', gp: 300 });
  expect(turnOptions(beside({ ...maren, gp: 300 }), 'maren').withheld?.unpaid ?? []).toEqual([]);
});

it('names what a higher level changed about a feature, and the spells of level 17', () => {
  const grown = (id: 'lira' | 'korg', level: number, feature: string) => turnOptions(beside({ ...pc(hero(id, level)), hp: 1 }), id).features.find((entry) => entry.feature === feature)?.grown;
  expect(grown('lira', 4, 'second-wind')).toBeUndefined();
  expect(grown('lira', 5, 'second-wind')).toEqual(['tactical-shift']);
  expect(grown('korg', 15, 'rage')).toContain('persistent-rage');
  const oaths = { 'oath-of-devotion': ['commune', 'flame-strike'], 'oath-of-vengeance': ['hold-monster', 'scrying'], 'oath-of-the-ancients': ['commune-with-nature', 'tree-stride'] };
  for (const [oath, spells] of Object.entries(oaths)) expect(subclassSpells('paladin', 17, oath)).toEqual(expect.arrayContaining(spells));
  expect(subclassSpells('ranger', 17, 'gloom-stalker')).toContain('seeming');
});

describe('the log', () => {
  it('says who is immune to what a failed save would have brought', () => {
    const maren = pc(knowing(hero('maren', 9), 'hold-monster'));
    const wight = { ...on(monster('ogre', 'o1', 'near'), 6, 6), conditionImmunities: ['paralyzed' as const] };
    const step = act(field([on(maren, 3, 6), wight]), cast('maren', 'hold-monster', { targets: ['o1'] }), d20s([1]));
    expect(eventsOf(step.events, 'unaffected')).toEqual([{ type: 'unaffected', targetId: 'o1', by: 'paralyzed', source: 'hold-monster' }]);
    expect(told(step)).toContain('bağışık');
  });

  it('says that nothing heals someone now', () => {
    const lira = under({ ...pc(hero('lira', 5)), hp: 5 }, { id: 'no-healing' });
    const step = act(field([on(pc(knowing(hero('maren', 5), 'cure-wounds')), 3, 6), on(lira, 4, 6), on(monster('ogre', 'o1', 'near'), 9, 6)]), cast('maren', 'cure-wounds', { targets: ['lira'], slotLevel: 1 }), d20s([]));
    expect(who(step.encounter, 'lira').hp).toBe(5);
    expect(told(step)).toContain('iyileşemiyor');
  });

  it('knocks nobody down twice', () => {
    const down = { ...pc(hero('lira', 5)), conditions: [{ id: 'prone' as const, source: 'shove' }] };
    const enc = beside({ ...down, hp: 1 });
    const ogre = act(enc, { type: 'end_turn', actorId: 'lira' }).encounter;
    const step = act(ogre, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: who(ogre, 'o1').attacks![0]!.name }, d20s([19, 19], 8));
    expect(who(step.encounter, 'lira').hp).toBe(0);
    expect(who(step.encounter, 'lira').conditions.filter(({ id }) => id === 'prone')).toHaveLength(1);
  });

  it('leaves out damage that is none, and says that healing found nothing to heal', () => {
    const enc = beside(pc(hero('maren', 6)));
    const lines = describeCombatEvents(
      [
        { type: 'damage', targetId: 'maren', source: 'Tentacle', parts: [], amount: 0, adjustments: [], hp: 10, hpMax: 10 } as never,
        { type: 'heal', targetId: 'maren', source: 'Blessed Healer', amount: 0, hp: 10, hpMax: 10 },
      ],
      enc,
      'tr',
    );
    expect(lines).toEqual(['Maren zaten tam Sağlık Puanında (Blessed Healer).']);
  });
});
