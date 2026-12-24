import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener: () => {} }), addEventListener: () => {}, localStorage: { getItem: () => null } });
vi.stubGlobal('document', { documentElement: { dataset: {}, style: { setProperty: () => {} } }, querySelector: () => null });
const { isSilent, isWanted, lookFrom } = await import('./appearance.ts');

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

  it('starts with everything shown and heard, and keeps what a sensitive player picked', () => {
    expect(lookFrom({})).toMatchObject({ lights: 'full', sounds: 'full' });
    expect(lookFrom({ lights: 'soft', sounds: 'soft' })).toMatchObject({ lights: 'soft', sounds: 'soft' });
    expect(lookFrom({ lights: 'strobe' as never })).toMatchObject({ lights: 'full' });
  });

  it('leaves ending the turn to the player until told otherwise', () => {
    expect(lookFrom({}).endTurn).toBe('press');
    expect(lookFrom({ endTurn: 'auto' }).endTurn).toBe('auto');
  });

  it('shows the pictures of creatures until they are switched off', () => {
    expect(lookFrom({}).creatures).toBe('on');
    expect(lookFrom({ creatures: 'off' }).creatures).toBe('off');
  });

  it('switches the feet off without losing their level', () => {
    const look = lookFrom({ steps: 'off', mix: { step: 40 } as never });
    expect([isWanted(look, 'step'), isWanted(look, 'blow'), look.mix.step]).toEqual([false, true, 40]);
    expect(isWanted(lookFrom({}), 'step')).toBe(true);
  });

  it('gives a kind without a sensible level the usual one', () => {
    expect(lookFrom({ mix: { dice: 30, blow: 900 } as never }).mix).toEqual({ dice: 30, blow: 100, spell: 100, step: 100, event: 100 });
  });
});
