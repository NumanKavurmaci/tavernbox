import { expect, it } from 'vitest';
import type { Creature } from '../contract.ts';
import { NAMED_EFFECTS } from '../effects.ts';
import english from './states.en.json';
import { statesOf } from './states.ts';
import turkish from './states.tr.json';

const CONDITIONS = ['blinded', 'charmed', 'deafened', 'exhaustion', 'frightened', 'grappled', 'incapacitated', 'invisible', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious'];

const creature = (id: string, name: string, more: Partial<Creature> = {}) => ({ id, name, conditions: [], effects: [], ...more }) as unknown as Creature;

it('has a line for every condition and every effect with a name, in both languages', () => {
  const all = [...CONDITIONS, ...NAMED_EFFECTS, 'concentration'].sort();
  for (const file of [turkish, english]) expect(Object.keys(file).sort()).toEqual(all);
});

it('tells what lies on a creature, whose doing it is and when it ends', () => {
  const mira = creature('mira', 'Mira', { concentration: 'bless' });
  const lira = creature('lira', 'Lira', {
    conditions: ['prone'],
    // Whom an attacker had in mind is the rules' own business, and two that slow are one.
    effects: ['bless', 'steady-aim', 'slowed', 'hobbled'],
    states: [{ id: 'bless', by: 'mira', until: { at: 'start', of: 'mira', turns: 8 }, concentration: true }, { id: 'slowed', by: 'gone', until: { at: 'end', of: 'lira', turns: 1 } }],
  });
  expect(statesOf(lira, [mira, lira])).toEqual([
    { id: 'prone', name: 'Prone', notes: [] },
    { id: 'bless', name: 'Bless', notes: ['Kimden: Mira', 'en çok 8 round daha', 'Concentration bozulursa biter'] },
    { id: 'slowed', name: 'Slowed', notes: ['Lira turunu bitirince biter'] },
  ]);
  expect(statesOf(mira, [mira, lira]).map(({ name }) => name)).toEqual(['Concentration: Bless']);
});

it('tells a spell held on oneself once', () => {
  expect(statesOf(creature('a', 'A', { effects: ['blur'], concentration: 'blur' }), []).map(({ name }) => name)).toEqual(['Blur']);
});
