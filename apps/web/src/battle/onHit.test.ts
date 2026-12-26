import type { TurnOptions } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { cheapest, ridersOf, type OnHit } from './onHit.ts';

const spell = (id: string, level: number, more: Partial<OnHit> = {}): OnHit => ({ spell: id, name: id, level, slotLevels: [level], free: false, melee: true, ...more });
const attack = (weapon: string, hows: Array<'melee' | 'ranged'>, onHit: OnHit[]) => ({ weapon, targets: hows.map((how, index) => ({ id: `e${index}`, how })), onHit }) as unknown as TurnOptions['attacks'][number];
const seen = (attacks: Parameters<typeof ridersOf>[0]) => ridersOf(attacks).map((rider) => [rider.spell.spell, rider.attacks.map(({ weapon }) => weapon)]);

describe('spells cast when an attack hits', () => {
  const divine = spell('divine-smite', 1);
  const shining = spell('shining-smite', 2);

  it('are listed once, by level, with the attacks that can carry them', () => {
    expect(seen([attack('longsword', ['melee'], [shining, divine]), attack('unarmed', ['melee'], [shining, divine])])).toEqual([
      ['divine-smite', ['longsword', 'unarmed']],
      ['shining-smite', ['longsword', 'unarmed']],
    ]);
  });

  it('stay on the list with nobody in reach, and a smite does not follow a weapon that is thrown', () => {
    expect(seen([attack('longsword', [], [divine]), attack('javelin', ['ranged'], [divine])])).toEqual([['divine-smite', []]]);
    const strike = spell('ensnaring-strike', 1, { melee: false });
    expect(seen([attack('javelin', ['ranged'], [strike])])).toEqual([['ensnaring-strike', ['javelin']]]);
  });

  it('take the casting without a slot first, or else the lowest slot', () => {
    expect(cheapest(spell('divine-smite', 1, { free: true }))).toBeNull();
    expect(cheapest(spell('divine-smite', 1, { slotLevels: [2, 3] }))).toBe(2);
  });
});
