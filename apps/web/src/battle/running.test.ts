import { expect, it } from 'vitest';
import type { Creature } from './contract.ts';
import { runningOn } from './running.ts';

const kaan = { id: 'kaan', name: 'Kaan', conditions: ['prone'], effects: ['innate-sorcery', 'rage', 'wild-shape'], states: [{ id: 'innate-sorcery', until: { at: 'start', of: 'kaan', turns: 8 } }] } as unknown as Creature;
const stars = { id: 'yaren', name: 'Yaren', conditions: [], effects: ['starry-form'], states: [{ id: 'starry-form', choice: 'dragon' }] } as unknown as Creature;

it('names what still runs on the player, with the time it has', () => {
  expect(runningOn('kaan', [kaan]).map(({ name, notes }) => [name, ...notes])).toEqual([['Innate Sorcery', 'en çok 8 raunt daha']]);
});

it('says which constellation a Starry Form has', () => {
  expect(runningOn('yaren', [stars]).map(({ name }) => name)).toEqual(['Starry Form (Dragon)']);
  expect(runningOn('nobody', [stars])).toEqual([]);
});
