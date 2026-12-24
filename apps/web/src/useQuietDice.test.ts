import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener: () => {} }), localStorage: { getItem: () => null }, addEventListener: () => {} });
vi.stubGlobal('document', { documentElement: { dataset: {}, style: { setProperty: () => {} } }, querySelector: () => null });
const { rollsItself } = await import('./useQuietDice.ts');

type Game = Parameters<typeof rollsItself>[0];
type Request = Parameters<typeof rollsItself>[1];
const game = { combat: {}, party: [{ id: 'lira', mine: true }, { id: 'doran' }], answerRoll: () => {} } as unknown as Game;
const asks = (over: object = {}): Request => ({ kind: 'roll', roll: 'attack', characterId: 'lira', ...over }) as unknown as Request;

describe('a roll without its screen', () => {
  it('is made for the player in a fight, Initiative included', () => {
    expect(rollsItself(game, asks())).toBe(true);
    expect(rollsItself({ ...game, combat: null }, asks({ roll: 'initiative' }))).toBe(true);
  });
  it('is still asked for outside a fight', () => {
    expect(rollsItself({ ...game, combat: null }, asks({ roll: 'check' }))).toBe(false);
  });
  it('leaves Heroic Inspiration, and the dice of others, to those they belong to', () => {
    expect(rollsItself(game, asks({ kind: 'inspiration' }))).toBe(false);
    expect(rollsItself(game, asks({ characterId: 'doran' }))).toBe(false);
  });
});
