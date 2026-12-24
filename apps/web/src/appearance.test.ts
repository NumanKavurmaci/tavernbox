import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener: () => {} }), addEventListener: () => {}, localStorage: { getItem: () => null } });
vi.stubGlobal('document', { documentElement: { dataset: {}, style: { setProperty: () => {} } }, querySelector: () => null });
const { isSilent, lookFrom } = await import('./appearance.ts');

describe('lookFrom', () => {
  it('carries over the three levels there used to be', () => {
    expect(lookFrom({ sound: 40 })).toMatchObject({ sound: 40, muted: false });
    expect(lookFrom({ sound: 100 })).toMatchObject({ sound: 100, muted: false });
    expect(lookFrom({ sound: 0 })).toMatchObject({ sound: 100, muted: true });
  });

  it('keeps a level of nothing that was picked with the slider', () => {
    const look = lookFrom({ sound: 0, muted: false });
    expect(look).toMatchObject({ sound: 0, muted: false });
    expect(isSilent(look)).toBe(true);
  });

  it('gives a kind without a sensible level the usual one', () => {
    expect(lookFrom({ mix: { dice: 30, blow: 900 } as never }).mix).toEqual({ dice: 30, blow: 100, spell: 100, event: 100 });
  });
});
