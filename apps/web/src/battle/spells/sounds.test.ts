import { describe, expect, it } from 'vitest';
import icons from '../../guide/icons.json';
import type { Beat } from '../replay.ts';
import { soften } from '../../synth.ts';
import { LOOKS } from './looks.ts';
import { ALL_SOUNDS, OWN_SOUNDS, spellSounds } from './sounds.ts';

const beat = (what: string, more: Partial<Beat>): Beat => ({ key: '1', ms: 1, told: 1, marks: [], act: { by: 'lira', what }, ...more }) as Beat;
const at = (what: string, to = 'ogre') => spellSounds(beat(what, { cast: { from: 'lira', to: [to] } }));
const area = (count: number) => ({ cells: Array.from({ length: count }, (_, x) => ({ x, y: 0 })), damage: 'fire' });

it('has no sudden, no trembling and no louder sound for whoever asks for soft ones', () => {
  for (const [name, recipe] of ALL_SOUNDS) {
    const soft = soften(recipe);
    const [before, after] = [recipe, soft].map(({ tones = [], noises = [] }) => [...tones, ...noises]);
    expect(after!.every(({ rise = 0 }) => rise >= 70), name).toBe(true);
    expect(after!.every(({ gain }, index) => gain < before![index]!.gain), name).toBe(true);
    expect(soft.tones!.every(({ wobble }) => !wobble || wobble[0] <= 6), name).toBe(true);
  }
});

describe('what spells sound like', () => {
  it('has sounds only for spells that exist, and one for every spell with a look', () => {
    expect(OWN_SOUNDS.filter((index) => !(index in icons.spells))).toEqual([]);
    expect(LOOKS.filter((index) => at(index).length === 0)).toEqual([]);
  });

  it('is heard leaving and landing, and only landing where nothing flies', () => {
    expect(at('Fire Bolt').map((sound) => sound.at)).toEqual([0, 380]);
    expect(at('Hold Person')).toHaveLength(1);
    expect(at('Healing Word', 'lira')).toHaveLength(1);
    const missed = beat('Fire Bolt', { strike: { from: 'lira', to: 'ogre', kind: 'ranged', hit: false, magic: true } });
    expect(spellSounds(missed)).toHaveLength(1);
  });

  it('keeps the blast of a Delayed Blast Fireball for when it goes off', () => {
    const [bead] = spellSounds(beat('Delayed Blast Fireball', { burst: area(1) }));
    const [blast] = spellSounds(beat('Delayed Blast Fireball', { burst: area(52) }));
    expect(bead!.recipe).not.toEqual(blast!.recipe);
  });

  it('lets a breath roar first', () => {
    expect(spellSounds(beat('Fire Breath', { burst: area(20) })).map((sound) => sound.at)).toEqual([0, 260]);
  });

  it('never asks for a pitch or a length that cannot be played', () => {
    const wrong = ALL_SOUNDS.filter(([, { tones = [], noises = [] }]) => [...tones, ...noises].some(({ from, to = from, ms, gain }) => !(from > 0 && to > 0 && from < 12000 && to < 12000 && ms > 10 && gain > 0)));
    expect(wrong.map(([name]) => name)).toEqual([]);
  });
});
