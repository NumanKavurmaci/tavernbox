import extra from '@dnd/srd-data/data-extra/spells.json';
import { expect, it } from 'vitest';
import icons from '../../guide/icons.json';
import { indexOf, LOOKS, lookOf } from './looks.ts';
import { MOTES } from './motes.ts';

it('gives a look only to spells that exist', () => {
  expect(LOOKS.filter((index) => !(index in icons.spells))).toEqual([]);
});

it('finds a spell by the name the fight tells it by', () => {
  expect(extra.filter(({ index, name }) => indexOf(name) !== index)).toEqual([]);
  expect(lookOf('Hunter’s Mark')).toEqual(lookOf('hunters-mark'));
});

it('takes what it does not know from the damage', () => {
  expect(lookOf('Chromatic Orb', 'cold').mote).toBe('flake');
  expect(lookOf('Fire Breath', 'fire')).toMatchObject({ mote: 'flame', own: true });
  expect(lookOf('Fireball', 'fire').own).toBe(false);
  expect(lookOf('Something New', 'slashing').mote).toBe('shard');
  expect(lookOf(undefined).mote).toBe('shard');
});

it('draws every piece it names', () => {
  expect(LOOKS.filter((index) => [lookOf(index).mote, lookOf(index).mix ?? 'star'].some((name) => !(name in MOTES)))).toEqual([]);
});
