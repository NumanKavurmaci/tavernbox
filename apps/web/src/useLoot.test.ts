import { expect, it } from 'vitest';
import type { PartyMember } from './model.ts';
import { gained, traded } from './useLoot.ts';

type Bag = NonNullable<PartyMember['equipment']>;
const bag = (gp: number, items: Record<string, number>): Bag => ({ gp, items: Object.entries(items).map(([key, count]) => ({ key, index: key, name: key, count })) }) as unknown as Bag;
const list = (before: Bag, now: Bag) => {
  const { gp, items } = gained(before, now);
  return [gp, items.map(({ key, count }) => `${count} ${key}`)];
};

it('counts what came, not what was there', () => {
  expect(list(bag(10, { dagger: 1, rope: 1 }), bag(25.5, { dagger: 3, rope: 1, lute: 1 }))).toEqual([15.5, ['2 dagger', '1 lute']]);
});

it('says nothing of what was given away or paid', () => {
  expect(list(bag(10, { dagger: 2 }), bag(4, { dagger: 1 }))).toEqual([0, []]);
});

it('knows a trade from a find', () => {
  expect(traded(bag(10, { dagger: 1 }), bag(8, { dagger: 2 }))).toBe(true);
  expect(traded(bag(10, { dagger: 2 }), bag(11, { dagger: 1 }))).toBe(true);
  expect(traded(bag(10, { dagger: 1 }), bag(15, { dagger: 1, rope: 1 }))).toBe(false);
});
